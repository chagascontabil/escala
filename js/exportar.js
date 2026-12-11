/* Escala.exportar — Excel, impressão/PDF, salvar/abrir simulação (.json) */
(function () {
  'use strict';
  var E = window.Escala = window.Escala || {};
  var DIAS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];
  var URL_XLSX = 'vendor/xlsx.full.min.js';   // embutido no projeto; sem internet
  var MAX_JSON_MB = 5;
  var LOGO = 'assets/escala-logo.png';
  // pré-carrega o logo na abertura da página: assim ele já está pronto (e decodificado) quando a impressão é montada
  try { var logoPre = new Image(); logoPre.src = LOGO; if (logoPre.decode) logoPre.decode().catch(function () {}); } catch (e) { /* sem pré-carga */ }

  /* ---------- utilidades ---------- */
  function T(v, max) {
    if (E.seguranca && E.seguranca.texto) return E.seguranca.texto(v, max);
    var s = v == null ? '' : String(v);
    s = s.replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g, '').replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim();
    return max ? s.slice(0, max) : s;
  }
  var promXlsx = null;
  function carregarXlsx() {
    if (window.XLSX) return Promise.resolve();
    if (promXlsx) return promXlsx;
    promXlsx = new Promise(function (ok, err) {
      var sc = document.createElement('script');
      sc.src = URL_XLSX; sc.async = true;
      sc.onload = function () { ok(); };
      sc.onerror = function () { sc.remove(); promXlsx = null; err(new Error('Não consegui carregar o gerador de Excel')); };
      document.head.appendChild(sc);
    });
    return promXlsx;
  }
  function M() { return E.motor || {}; }
  function baixar(nome, blob) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = nome;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  // nome de arquivo: só [a-z0-9-], sem acentos, até 40 caracteres
  function arquivoSeguro(s) {
    s = String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
    return s || 'simulacao';
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function p2(n) { return ('0' + n).slice(-2); }
  function fmtData(d) { return p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + '/' + d.getFullYear(); }
  function fmtCurto(d) { return p2(d.getDate()) + '/' + p2(d.getMonth() + 1); }
  function fmtHora(min) {
    var f = M().fmt;
    if (f) return f(min);
    min = ((min % 1440) + 1440) % 1440;
    return p2(Math.floor(min / 60)) + ':' + p2(min % 60);
  }
  function fmtDur(min) {
    var f = M().dur;
    if (f) return f(min);
    var h = Math.floor(min / 60), m = Math.round(min % 60);
    return h + 'h' + (m ? p2(m) : '');
  }
  function num1(n) { return (Math.round(n * 10) / 10).toString().replace('.', ','); }
  function semanasDe(sim) { return (sim.config && sim.config.semanas) || 4; }
  function datasDe(sim) {
    var d = null;
    try { d = M().datas ? M().datas(sim) : null; } catch (e) { d = null; }
    if (d && d.length) return d;
    // fallback: calcula a partir de config.inicio
    var ini = sim.config && sim.config.inicio ? String(sim.config.inicio).split('-') : null;
    var base = ini ? new Date(+ini[0], +ini[1] - 1, +ini[2], 12) : new Date();
    var out = [];
    for (var i = 0; i < semanasDe(sim) * 7; i++) out.push(new Date(base.getFullYear(), base.getMonth(), base.getDate() + i, 12));
    return out;
  }
  function ferFechado(sim, i) {
    try { return !!(M().feriadoFechado && M().feriadoFechado(sim, i)); } catch (e) { return false; }
  }
  function feriadoDe(d) {
    try { return M().feriado ? M().feriado(d) : null; } catch (e) { return null; }
  }
  function validarSafe(sim) {
    try { if (M().validar) return M().validar(sim) || {}; } catch (e) { /* segue */ }
    return {};
  }
  function resumoSafe(sim) {
    try { if (M().resumo) return M().resumo(sim) || {}; } catch (e) { /* segue */ }
    return {};
  }
  function semanaSafe(sim, f, w) {
    try { if (M().semana) return M().semana(sim, f, w) || {}; } catch (e) { /* segue */ }
    return {};
  }
  function funcs(sim) { return (sim && sim.funcionarios) || []; }
  function empresaNome(sim) { return (sim.empresa && sim.empresa.nome) || ''; }
  function conforme(sim, val) {
    val = val || validarSafe(sim);
    return val.ok !== false && !(val.erros && val.erros.length);
  }

  function textoTurno(t) {
    if (!t) return 'Folga';
    if (t.si != null && t.ri != null) return fmtHora(t.e) + '–' + fmtHora(t.si) + ' ' + fmtHora(t.ri) + '–' + fmtHora(t.s);
    return fmtHora(t.e) + '–' + fmtHora(t.s);
  }
  function textosSemana(sim, f, w) {
    var sm = semanaSafe(sim, f, w), tt = sm.turnos || [];
    var dias = [];
    var ef = f.escala || '';
    for (var i = 0; i < 7; i++) dias.push(!tt[i] && ef.charAt(w * 7 + i) === 'T' && ferFechado(sim, w * 7 + i) ? 'Feriado' : textoTurno(tt[i] || null));
    return { dias: dias, total: sm.minutos != null ? fmtDur(sm.minutos) : '' };
  }
  function periodo(sim) {
    var d = datasDe(sim);
    return d.length ? { ini: d[0], fim: d[d.length - 1] } : null;
  }

  // pendências separadas: "A corrigir" (erros e avisos) e "Observações" (info); repetições viram "e mais N"
  function listaPendencias(sim, val) {
    var fs = funcs(sim), todas = [];
    function juntar(nome, lista) { (lista || []).forEach(function (p) { if (p) todas.push({ nome: nome, p: p }); }); }
    juntar('Equipe', val.geral);
    fs.forEach(function (f) { juntar(f.nome, val.porFunc && val.porFunc[f.id]); });
    var vistos = {}, corrigir = [], avisos = [], obs = [], atencao = null;
    todas.forEach(function (x) {
      if (x.p.regra === 'liminar') { if (!atencao) atencao = x.p; return; }   // vira bloco próprio "Atenção"
      var niv = x.p.nivel === 'info' ? 'i' : (x.p.nivel === 'aviso' ? 'a' : 'e'), k = niv + '|' + x.nome + '|' + x.p.regra;
      if (vistos[k]) { vistos[k].n++; return; }
      vistos[k] = { nome: x.nome, p: x.p, n: 1 };
      (niv === 'i' ? obs : niv === 'a' ? avisos : corrigir).push(vistos[k]);
    });
    return { corrigir: corrigir, avisos: avisos, obs: obs, atencao: atencao ? { texto: (atencao.msg || '') + '. ' + ((window.Escala && Escala.leis && Escala.leis.pendente) || ''), base: atencao.base || '' } : null };
  }
  function textoPend(it) {
    var p = it.p, t = p.msg || '';
    if (it.n > 1) t += ' (e mais ' + (it.n - 1) + (it.n > 2 ? ' ocorrências' : ' ocorrência') + ')';
    else if (p.w != null && !/semana/i.test(p.msg || '')) t += ' (semana ' + (p.w + 1) + ')';
    return t;
  }
  function diaAberto(sim, dow) {
    var fu = sim.empresa && sim.empresa.funcionamento;
    return !(fu && fu[dow] && fu[dow].aberto === false);
  }

  /* ---------- salvar / abrir ---------- */
  function salvar(sim, senha) {
    var S = E.seguranca;
    var limpa = S && S.limpar ? S.limpar(sim) : sim;
    if (!limpa) return Promise.reject(new Error('Não consegui salvar esta simulação'));
    var nome = 'escala-' + arquivoSeguro(empresaNome(limpa)) + '.json';
    function grava(texto) {
      baixar(nome, new Blob([texto], { type: 'application/json' }));
    }
    if (senha) {
      if (!S || !S.cifrar) return Promise.reject(new Error('Proteção por senha indisponível'));
      return S.cifrar(limpa, senha).then(function (t) { grava(typeof t === 'string' ? t : JSON.stringify(t)); });
    }
    try { grava(JSON.stringify(limpa, null, 2)); } catch (e) { return Promise.reject(new Error('Não consegui salvar esta simulação')); }
    return Promise.resolve();
  }
  function erroSenha(msg) { var e = new Error(msg); e.codigo = 'senha'; return e; }
  function abrir(file, senha) {
    return new Promise(function (ok, err) {
      if (!file || !file.size || file.size > MAX_JSON_MB * 1024 * 1024) { err(new Error(file && file.size ? 'Arquivo grande demais' : 'Arquivo inválido')); return; }
      var fr = new FileReader();
      fr.onerror = function () { err(new Error('Arquivo inválido')); };
      fr.onload = function () {
        var obj;
        try {
          obj = JSON.parse(String(fr.result).replace(/^\uFEFF/, ''), function (k, v) {
            return (k === '__proto__' || k === 'constructor' || k === 'prototype') ? undefined : v;
          });
        } catch (e) { err(new Error('Arquivo inválido')); return; }
        var S = E.seguranca;
        try {
          if (S && S.cifrado && S.cifrado(obj)) {
            if (!senha) { err(erroSenha('Senha necessária')); return; }
            S.decifrar(obj, senha).then(function (sim) {
              var l = S.limpar ? S.limpar(sim) : sim;
              if (!l) err(new Error('Arquivo inválido')); else ok(l);
            }, function (e) { if (!e.codigo) e.codigo = 'senha'; err(e); });
            return;
          }
          var s = S && S.limpar ? S.limpar(obj) : obj;
          if (!s || typeof s !== 'object' || s.versao == null || !s.empresa || typeof s.empresa !== 'object' || !Array.isArray(s.funcionarios)) {
            err(new Error('Arquivo inválido')); return;
          }
          ok(s);
        } catch (e) { err(new Error('Arquivo inválido')); }
      };
      fr.readAsText(file);
    });
  }

  /* ---------- Excel ---------- */
  function planilhas(sim) {
    var fs = funcs(sim), nSem = semanasDe(sim), datas = datasDe(sim);
    var val = validarSafe(sim), res = resumoSafe(sim), pf = res.porFunc || {};
    var per = periodo(sim);
    var ini = sim.config && sim.config.inicio ? fmtData(datas[0] || new Date()) : (per ? fmtData(per.ini) : '');

    var r1 = [
      ['Simulação de escala'],
      ['Empresa', empresaNome(sim)],
      ['CNPJ', (sim.empresa && sim.empresa.cnpj) || ''],
      ['Jornada simulada', ((sim.config && sim.config.horas) || '') + 'h semanais'],
      ['Início', ini],
      ['Situação', conforme(sim, val) ? 'Conforme' : 'Com pendências'],
      [],
      ['Nome', 'Cargo', 'Salário', 'Horas/semana hoje', 'Horas/semana proposta', 'Divisor hoje', 'Divisor novo', 'Valor-hora hoje', 'Valor-hora novo', 'Aumento %']
    ];
    function r2(n) { return n == null || isNaN(n) ? '' : Math.round(n * 100) / 100; }
    fs.forEach(function (f) {
      var x = pf[f.id] || {};
      r1.push([f.nome || '', f.cargo || '', f.salario || 0,
        x.atualMin != null ? r2(x.atualMin / 60) : '', x.propostaMin != null ? r2(x.propostaMin / 60) : '',
        x.divAtual != null ? x.divAtual : '', x.divNovo != null ? x.divNovo : '',
        r2(x.horaAtual), r2(x.horaNova), r2(x.aumentoPct)]);
    });

    var pl = listaPendencias(sim, val);
    var blocoAt = [];
    if (pl.atencao) blocoAt.push(['Atenção', pl.atencao.texto.trim(), pl.atencao.base]);
    pl.avisos.forEach(function (it, ix) { blocoAt.push([!pl.atencao && ix === 0 ? 'Atenção' : '', it.nome + ' — ' + textoPend(it), it.p.base || '']); });
    if (blocoAt.length) r1.splice.apply(r1, [6, 0].concat(blocoAt));
    [['A corrigir', pl.corrigir], ['Observações', pl.obs]].forEach(function (g) {
      if (!g[1].length) return;
      r1.push([]); r1.push([g[0]]);
      g[1].forEach(function (it) { r1.push([it.nome, textoPend(it), it.p.base || '']); });
    });

    var cab = ['Funcionário'];
    for (var i = 0; i < nSem * 7; i++) {
      var d = datas[i];
      cab.push(DIAS[i % 7] + (d ? ' ' + fmtCurto(d) : ''));
    }
    var r3 = [cab];
    fs.forEach(function (f) {
      var linha = [f.nome || ''], esc_ = f.escala || '';
      for (var j = 0; j < nSem * 7; j++) linha.push(esc_.charAt(j) === 'T' ? (ferFechado(sim, j) ? 'Fer' : 'T') : 'F');
      r3.push(linha);
    });
    var cob = ['Cobertura'], cv = res.cobertura || [];
    for (var k = 0; k < nSem * 7; k++) cob.push(!diaAberto(sim, k % 7) || ferFechado(sim, k) ? '–' : (cv[k] != null ? cv[k] : ''));
    r3.push(cob);

    var r4 = [['Semana', 'Nome'].concat(DIAS).concat(['Total'])];
    for (var w = 0; w < nSem; w++) {
      fs.forEach(function (f) {
        var t = textosSemana(sim, f, w);
        r4.push([w + 1, f.nome || ''].concat(t.dias).concat([t.total]));
      });
    }

    var lar2 = [{ wch: 14 }];
    for (var c = 0; c < nSem * 7; c++) lar2.push({ wch: 10 });
    return [
      { nome: 'Resumo', linhas: r1, larguras: [{ wch: 28 }, { wch: 20 }, { wch: 12 }, { wch: 18 }, { wch: 20 }, { wch: 13 }, { wch: 12 }, { wch: 15 }, { wch: 14 }, { wch: 11 }] },
      { nome: 'Escala', linhas: r3, larguras: [{ wch: 28 }].concat(lar2.slice(1)) },
      { nome: 'Horários', linhas: r4, larguras: [{ wch: 8 }, { wch: 28 }, { wch: 24 }, { wch: 24 }, { wch: 24 }, { wch: 24 }, { wch: 24 }, { wch: 24 }, { wch: 24 }, { wch: 9 }] }
    ];
  }
  // texto sempre como célula de texto; início de fórmula ganha apóstrofo; números continuam números
  function celula(v) {
    if (typeof v === 'number') return isFinite(v) ? { t: 'n', v: v } : { t: 's', v: '' };
    if (v == null || v === '') return { t: 's', v: '' };
    var s = T(v, 500);
    if (/^[=+\-@\t\r]/.test(String(v)) || /^[=+\-@]/.test(s)) s = "'" + s;
    return { t: 's', v: s };
  }
  function workbook(sim) {
    return carregarXlsx().then(function () {
      var X = window.XLSX;
      if (!X) throw new Error('Não consegui carregar o gerador de Excel');
      var wb = X.utils.book_new();
      planilhas(sim).forEach(function (a) {
        var ws = X.utils.aoa_to_sheet(a.linhas.map(function (l) { return l.map(celula); }));
        ws['!cols'] = a.larguras;
        X.utils.book_append_sheet(wb, ws, a.nome);
      });
      return wb;
    });
  }
  function excel(sim) {
    return workbook(sim).then(function (wb) {
      var buf = window.XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
      baixar('escala-' + arquivoSeguro(empresaNome(sim)) + '.xlsx',
        new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    });
  }

  /* ---------- Impressão / PDF ---------- */
  // o CSS de impressão vive em css/impressao.css (carregado pelo index.html); aqui só um cache de leitura para testes
  var cssTexto = '';
  try {
    if (/^https?:$/.test(location.protocol) && window.fetch) {
      fetch('css/impressao.css').then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) { cssTexto = t; }, function () {});
    }
  } catch (e) { /* sem cache */ }
  function htmlImpressao(sim) {
    var fs = funcs(sim), nSem = semanasDe(sim), datas = datasDe(sim);
    var val = validarSafe(sim), res = resumoSafe(sim), tot = res.total || {};
    var per = periodo(sim), horas = (sim.config && sim.config.horas) || '';
    var ok = conforme(sim, val);
    var h = [];

    h.push('<div class="ei-topo"><img class="ei-logo" src="assets/escala-logo.png" alt="Escala Mais+"><img class="ei-chagas" src="assets/CHAGAS_logo_horizontal_colorida.png" alt="Chagas Contábil"></div>');
    h.push('<h1>Simulação de escala — ' + esc(empresaNome(sim) || 'sem nome') + '</h1>');
    var meta = [];
    if (sim.empresa && sim.empresa.cnpj) meta.push('CNPJ ' + esc(sim.empresa.cnpj));
    meta.push(esc(horas) + 'h semanais');
    if (per) meta.push(fmtData(per.ini) + ' a ' + fmtData(per.fim));
    meta.push('<span class="ei-ok">' + (ok ? 'Conforme' : 'Com pendências') + '</span>');
    h.push('<p class="ei-meta">' + meta.join(' · ') + '</p>');

    var q = [];
    if (tot.atualMin != null && tot.propostaMin != null) {
      q.push('<div><small>Horas da equipe por semana</small><strong>' + esc(fmtDur(tot.atualMin)) + ' → ' + esc(fmtDur(tot.propostaMin)) + '</strong></div>');
    }
    if (tot.aumentoHoraPct != null && !isNaN(tot.aumentoHoraPct)) {
      q.push('<div><small>Valor da hora de trabalho</small><strong>+' + num1(tot.aumentoHoraPct) + '%</strong></div>');
    }
    q.push('<div><small>Funcionários</small><strong>' + fs.length + '</strong></div>');
    h.push('<div class="ei-quadro">' + q.join('') + '</div>');
    var plX = listaPendencias(sim, val), plA = plX.atencao;
    if (plA || plX.avisos.length) {
      h.push('<div class="ei-atencao"><b>Atenção</b>' + (plA ? ' ' + esc(plA.texto.trim()) + (plA.base ? ' <small>' + esc(plA.base) + '</small>' : '') : ''));
      if (plX.avisos.length) {
        h.push('<ul class="ei-pend">');
        plX.avisos.slice(0, 40).forEach(function (it) {
          h.push('<li><b>' + esc(it.nome) + '</b> — ' + esc(textoPend(it)) + (it.p.base ? ' <em>· ' + esc(it.p.base) + '</em>' : '') + '</li>');
        });
        if (plX.avisos.length > 40) h.push('<li>… e mais ' + (plX.avisos.length - 40) + '.</li>');
        h.push('</ul>');
      }
      h.push('</div>');
    }

    // grade da escala, até 4 semanas por tabela
    h.push('<h2>Escala do período</h2>');
    var cob = res.cobertura || [], temFer = false;
    for (var b = 0; b < nSem; b += 4) {
      var fim = Math.min(nSem, b + 4);
      var t = ['<table><thead><tr><th rowspan="2" class="ei-esq">Funcionário</th>'];
      var row2 = ['<tr>'];
      var esp = [];
      for (var w = b; w < fim; w++) {
        t.push('<th class="ei-sem" colspan="7">Semana ' + (w + 1) + '</th>');
        for (var d = 0; d < 7; d++) {
          var dt = datas[w * 7 + d], fer = dt ? feriadoDe(dt) : null;
          var ehEsp = d === 6 || !!fer;
          esp.push(ehEsp);
          row2.push('<th class="' + (ehEsp ? 'ei-esp' : '') + '"' + '>' + DIAS[d] + '<br>' + (dt ? fmtCurto(dt) : '') + '</th>');
        }
      }
      t.push('</tr>'); row2.push('</tr>');
      t.push(row2.join('') + '</thead><tbody>');
      fs.forEach(function (f) {
        var e = f.escala || '';
        t.push('<tr><td class="ei-nome">' + esc(f.nome) + '</td>');
        for (var i = b * 7, k = 0; i < fim * 7; i++, k++) {
          var tr = e.charAt(i) === 'T', fch = tr && ferFechado(sim, i);
          if (fch) temFer = true;
          t.push('<td class="' + (fch ? 'ei-fer' : tr ? 'ei-t' : 'ei-f') + (esp[k] ? ' ei-esp' : '') + '">' + (fch ? 'Fer' : tr ? '' : 'F') + '</td>');
        }
        t.push('</tr>');
      });
      t.push('<tr class="ei-cob"><td class="ei-nome">Cobertura</td>');
      for (var c = b * 7; c < fim * 7; c++) t.push('<td>' + (!diaAberto(sim, c % 7) || ferFechado(sim, c) ? '–' : (cob[c] != null ? cob[c] : '')) + '</td>');
      t.push('</tr></tbody></table>');
      h.push(t.join(''));
    }

    h.push('<p class="ei-legenda"><span class="ei-amostra"></span> dia de trabalho &nbsp;·&nbsp; <b>F</b> folga &nbsp;·&nbsp; ' + (temFer ? '<b>Fer</b> feriado (empresa fechada) &nbsp;·&nbsp; ' : '') + 'cobertura = quantas pessoas trabalham no dia (– = fechado)</p>');

    // horários por funcionário
    h.push('<div class="ei-quebra"></div><h2>Horários por funcionário</h2>');
    var th = '<table class="ei-hor"><thead><tr><th class="ei-esq">Funcionário</th><th>Semana</th>' +
      DIAS.map(function (x) { return '<th>' + x + '</th>'; }).join('') + '<th>Total</th></tr></thead><tbody>';
    var linhasH = [];
    fs.forEach(function (f) {
      var grupos = [], idx = {};
      for (var w = 0; w < nSem; w++) {
        var ts = textosSemana(sim, f, w), chave = ts.dias.join('|') + '#' + ts.total;
        if (idx[chave] == null) { idx[chave] = grupos.length; grupos.push({ ts: ts, sem: [] }); }
        grupos[idx[chave]].sem.push(w + 1);
      }
      // mesmo horário em todos os dias de trabalho de todas as semanas: uma linha só (as folgas estão na grade)
      var textos = {}, totais = {};
      grupos.forEach(function (g) { g.ts.dias.forEach(function (x) { if (x !== 'Folga') textos[x] = 1; }); totais[g.ts.total] = 1; });
      var chavesT = Object.keys(textos);
      if (grupos.length > 1 && chavesT.length === 1) {
        var tt = Object.keys(totais);
        linhasH.push('<tr><td class="ei-nome">' + esc(f.nome) + '</td><td>' + (nSem === 1 ? 'Semana 1' : 'Todas as semanas') + '</td>' +
          '<td colspan="7">' + esc(chavesT[0]) + ' nos dias de trabalho (as folgas estão na escala acima)</td>' +
          '<td><b>' + esc(tt.length === 1 ? tt[0] : 'varia') + '</b></td></tr>');
        return;
      }
      grupos.forEach(function (g, gi) {
        var rot = grupos.length === 1 ? (nSem === 1 ? 'Semana 1' : 'Todas as semanas')
          : (g.sem.length === 1 ? 'Semana ' + g.sem[0] : 'Semanas ' + g.sem.slice(0, -1).join(', ') + ' e ' + g.sem[g.sem.length - 1]);
        linhasH.push('<tr><td class="ei-nome">' + (gi === 0 ? esc(f.nome) : '') + '</td><td>' + esc(rot) + '</td>' +
          g.ts.dias.map(function (x) { return '<td class="' + (x === 'Folga' ? 'ei-folga' : '') + '">' + esc(x) + '</td>'; }).join('') +
          '<td><b>' + esc(g.ts.total) + '</b></td></tr>');
      });
    });
    h.push(th + linhasH.join('') + '</tbody></table>');

    // pendências: "A corrigir" e "Observações" (seção vazia não aparece)
    var pl = listaPendencias(sim, val);
    [['A corrigir', pl.corrigir], ['Observações', pl.obs]].forEach(function (g) {
      if (!g[1].length) return;
      h.push('<h2>' + g[0] + '</h2><ul class="ei-pend">');
      g[1].slice(0, 40).forEach(function (it) {
        h.push('<li><b>' + esc(it.nome) + '</b> — ' + esc(textoPend(it)) + (it.p.base ? ' <em>· ' + esc(it.p.base) + '</em>' : '') + '</li>');
      });
      if (g[1].length > 40) h.push('<li>… e mais ' + (g[1].length - 40) + '.</li>');
      h.push('</ul>');
    });

    h.push('<div class="ei-rodape">Simulação gerada em ' + fmtData(new Date()) + ' — Chagas Contábil. Confira a convenção coletiva da categoria.</div>');
    return '<div id="escala-impressao">' + h.join('') + '</div>';
  }

  function imprimir(sim) {
    var velho = document.getElementById('escala-impressao');
    if (velho) velho.remove();
    var holder = document.createElement('div');
    holder.innerHTML = htmlImpressao(sim);
    var div = holder.firstChild;
    document.body.appendChild(div);

    var limpo = false;
    function limpar() {
      if (limpo) return;
      limpo = true;
      window.removeEventListener('afterprint', limpar);
      if (div.parentNode) div.remove();
    }
    window.addEventListener('afterprint', limpar);

    var img = div.querySelector('img'), disparou = false;
    function imprime() {
      if (disparou) return;
      disparou = true;
      window.print();
    }
    // espera o logo carregar e decodificar (no máximo ~1,5 s) para ele sair no PDF
    var espera = new Promise(function (ok) { setTimeout(ok, 1500); });
    var imgs = Array.prototype.slice.call(div.querySelectorAll('img'));
    var pronto = Promise.all(imgs.map(function (im) {
      return im.decode ? im.decode().catch(function () {}) : new Promise(function (ok) {
        if (im.complete) ok(); else { im.addEventListener('load', ok); im.addEventListener('error', ok); }
      });
    }));
    Promise.race([pronto, espera]).then(function () { setTimeout(imprime, 30); });
  }

  E.exportar = {
    salvar: salvar,
    abrir: abrir,
    excel: excel,
    imprimir: imprimir,
    _planilhas: planilhas,
    _workbook: workbook,
    _htmlImpressao: htmlImpressao,
    _css: function () { return cssTexto; }
  };
})();
