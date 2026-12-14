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

  /* ---------- Relatório: dados comuns ao Excel e ao PDF (modelo padrão de simulação 5x2 do escritório) ---------- */
  var RAMOS = { comercio: 'Comércio', servicos: 'Serviços', industria: 'Indústria', alimentacao: 'Alimentação', saude: 'Saúde', rural: 'Rural', outro: 'Outro' };
  var DIAS_LONGO = ['Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado', 'Domingo'];
  var DIAS_CAP = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
  var INT_MIN = 1, INT_CURTO_MIN = 15, INTERJ_H = 11, FOLGAS_MIN = 2, META_FINAL = 40, FATOR = 5;   // = aba PARAMETROS do modelo

  function ehNum(x) { return typeof x === 'number' && isFinite(x); }
  function turnoOk(t) { return t && typeof t === 'object' && ehNum(t.e) && ehNum(t.s) ? t : null; }
  function f1(m) { return (((m % 1440) + 1440) % 1440) / 1440; }      // minutos → fração do dia (hora de relógio)
  function mod1(x) { return x - Math.floor(x); }
  function r2(n) { return n == null || isNaN(n) ? '' : Math.round(n * 100) / 100; }

  // uma linha do quadro (turno → frações do dia e horas do dia, como as fórmulas do modelo)
  function diaCalc(t) {
    t = turnoOk(t);
    if (!t) return { t: null, h: 0 };
    var e = f1(t.e), s = f1(t.s), si = ehNum(t.si) ? f1(t.si) : null, ri = ehNum(t.ri) ? f1(t.ri) : null;
    return { t: t, e: e, si: si, ri: ri, s: s, h: si != null && ri != null ? mod1(si - e) + mod1(s - ri) : mod1(s - e) };
  }
  // coluna Verificação (mesma lógica da fórmula do modelo)
  function verifDia(par, d, ant) {
    if (!d.t) return 'FOLGA';
    var lim = par.acordo ? par.limAmp : par.limDia;
    var interv = d.si != null && d.ri != null ? mod1(d.ri - d.si) : 0;
    if (d.h > lim / 24 + 0.0001) return (!par.acordo && d.h <= par.limAmp / 24 + 0.0001) ? 'DEPENDE DE ACT/CCT' : 'ACIMA DO LIMITE DIÁRIO';
    if (d.h > 6 / 24 + 0.0001 && interv < INT_MIN / 24 - 0.0001) return 'INTERVALO MENOR QUE 1h';
    if (d.h > 4 / 24 + 0.0001 && d.h <= 6 / 24 + 0.0001 && interv < INT_CURTO_MIN / 1440 - 0.0001) return 'INTERVALO MENOR QUE 15min';
    if (ant.t) return mod1(d.e - ant.s) < INTERJ_H / 24 - 0.0001 ? 'INTERJORNADA MENOR QUE 11h' : 'OK';
    return 'OK';
  }
  function lado(L, salario) {
    var tot = 0, dias = 0;
    L.forEach(function (d) { tot += d.h; if (d.t) dias++; });
    var div = r2(tot * 24 * FATOR);
    return { tot: tot, dias: dias, folgas: 7 - dias, dom: L[6].t ? 'NÃO' : 'SIM', div: div, hora: salario > 0 && div > 0 ? salario / div : '-' };
  }
  function calcBloco(par, atual, prop, salario) {
    var A = atual.map(diaCalc), P = prop.map(diaCalc);
    var ver = P.map(function (d, i) { return verifDia(par, d, P[(i + 6) % 7]); });
    var la = lado(A, salario), lp = lado(P, salario), nOk = 0;
    ver.forEach(function (v) { if (v === 'OK' || v === 'FOLGA') nOk++; });
    var tp = lp.tot, sit = { conf: '', meta: '', alerta: '' };
    if (tp !== 0) {
      sit.conf = (tp * 24 <= par.horas + 0.001 && lp.folgas >= FOLGAS_MIN && nOk === 7) ? 'CONFORME' : 'VERIFICAR';
      sit.meta = tp * 24 <= META_FINAL + 0.001 ? 'Já atende 40h (2027)' : 'Ajustar até 16/12/2027';
      sit.alerta = lp.folgas < FOLGAS_MIN ? 'Menos de ' + FOLGAS_MIN + ' folgas' : (tp * 24 > par.horas + 0.001 ? 'Acima de ' + par.horas + 'h semanais' : '');
    }
    return {
      A: A, P: P, ver: ver, la: la, lp: lp, sit: sit,
      reducao: la.tot > lp.tot ? la.tot - lp.tot : 0,
      aumento: (typeof la.hora === 'string' || typeof lp.hora === 'string') ? '-' : lp.hora / la.hora - 1
    };
  }

  // proposta = semana 1 do motor; dia de feriado fechado (sem turno na semana) pega o turno da mesma posição noutra semana
  function propostaSemana(sim, f) {
    var tt = (semanaSafe(sim, f, 0).turnos || []).slice(0, 7), ef = f.escala || '';
    for (var d = 0; d < 7; d++) {
      if (!tt[d] && ef.charAt(d) === 'T' && ferFechado(sim, d)) {
        for (var w = 1; w < semanasDe(sim); w++) { var s = semanaSafe(sim, f, w).turnos; if (s && s[d]) { tt[d] = s[d]; break; } }
      }
    }
    while (tt.length < 7) tt.push(null);
    return tt.map(turnoOk);
  }
  function atualDe(f) {
    var a = (f.atual || []).slice(0, 7);
    while (a.length < 7) a.push(null);
    return a.map(turnoOk);
  }
  // folgas iguais em todas as semanas = dias fixos; senão rodízio
  function padraoFolgas(f, nSem) {
    var ef = f.escala || '', base = ef.slice(0, 7), fixo = true, minF = 7, maxF = 0, dows = [];
    for (var w = 0; w < nSem; w++) {
      var s = ef.slice(w * 7, w * 7 + 7);
      if (s !== base) fixo = false;
      var n = (s.match(/F/g) || []).length;
      if (n < minF) minF = n;
      if (n > maxF) maxF = n;
    }
    for (var d = 0; d < 7; d++) if (base.charAt(d) === 'F') dows.push(d);
    return { fixo: fixo && ef.length >= 7, dows: dows, n: minF === maxF ? minF : minF };
  }
  function listaE(arr) {
    if (arr.length < 2) return arr.join('');
    return arr.slice(0, -1).join(', ') + ' e ' + arr[arr.length - 1];
  }
  // {0,1,2,3,4} → 'seg a sex'; {5} → 'sáb'
  function diasTexto(set) {
    var nomes = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'], partes = [], i = 0;
    while (i < 7) {
      if (!set[i]) { i++; continue; }
      var j = i;
      while (j + 1 < 7 && set[j + 1]) j++;
      if (j - i >= 2) partes.push(nomes[i] + ' a ' + nomes[j]);
      else for (var k = i; k <= j; k++) partes.push(nomes[k]);
      i = j + 1;
    }
    return listaE(partes);
  }
  function chaveTurno(t) { return [t.e, t.si, t.ri, t.s].join(','); }

  function relatorio(sim) {
    var fs = funcs(sim), nSem = semanasDe(sim), datas = datasDe(sim), emp = sim.empresa || {}, cfg = sim.config || {};
    var lim = {}; try { lim = M().limites ? M().limites(sim) || {} : {}; } catch (e) { lim = {}; }
    var acordo = !!cfg.acordoColetivo, res = resumoSafe(sim), pf = res.porFunc || {}, val = validarSafe(sim);
    var par = {
      nome: T(emp.nome, 100), cnpj: T(emp.cnpj, 30), ramo: RAMOS[emp.ramo] || '', inicio: datas[0] || new Date(),
      responsavel: (E.leis && E.leis.escritorio && E.leis.escritorio.nome) || 'Chagas Contábil',
      horas: cfg.horas || 42, limDia: lim.diario ? lim.diario / 60 : 8, limAmp: acordo ? 10 : 8.4, acordo: acordo, semanas: nSem
    };
    var turnoNome = {};
    (emp.turnos || []).forEach(function (t) { if (t && t.id) turnoNome[t.id] = T(t.nome, 40); });

    // blocos: mesma jornada atual, mesma proposta e mesmo salário no mesmo bloco (nomes juntos só se couberem)
    var grupos = [], idx = {};
    fs.forEach(function (f) {
      var at = atualDe(f), pr = propostaSemana(sim, f), sal = f.salario > 0 ? f.salario : 0;
      var k = JSON.stringify([at, pr, sal]);
      if (idx[k] == null) { idx[k] = grupos.length; grupos.push({ at: at, pr: pr, sal: sal, fs: [] }); }
      grupos[idx[k]].fs.push(f);
    });
    var blocos = [], blocoDe = {};
    grupos.forEach(function (g) {
      var cur = null;
      g.fs.forEach(function (f) {
        var nome = T(f.nome, 80), cargo = T(f.cargo, 60);
        if (cur) {
          var nn = cur.nomes.concat([nome]).join(' / '), cc = cur.cargos.indexOf(cargo) >= 0 ? cur.cargos : cur.cargos.concat([cargo]);
          if (nn.length <= 48 && cc.join(' / ').length <= 30) { cur.nomes.push(nome); cur.cargos = cc; cur.fs.push(f); blocoDe[f.id] = cur.n; return; }
        }
        cur = { n: blocos.length + 1, nomes: [nome], cargos: cargo ? [cargo] : [], fs: [f], g: g };
        blocos.push(cur); blocoDe[f.id] = cur.n;
      });
    });
    blocos.forEach(function (b) {
      var rod = b.fs.some(function (f) { return !padraoFolgas(f, nSem).fixo; });
      var tn = {}, ts = [];
      b.fs.forEach(function (f) { var n = f.turno && turnoNome[f.turno]; if (n && !tn[n]) { tn[n] = 1; ts.push(n); } });
      b.nomesTxt = b.nomes.join(' / ');
      b.cargoTxt = b.cargos.join(' / ');
      b.salario = b.g.sal > 0 ? b.g.sal : null;
      b.nota = (ts.length ? 'Turno: ' + ts.join(' / ') + '. ' : '') + (rod ? 'Folgas em rodízio — ver REVEZAMENTO.' : '');
      b.calc = calcBloco(par, b.g.at, b.g.pr, b.g.sal);
    });

    // revezamento
    var rv = { linhas: [], cob: [], contT: [], datas: datas.slice(0, nSem * 7) }, cv = res.cobertura || [], j;
    fs.forEach(function (f) {
      var ef = f.escala || '', cel = [], sem = [], dom = 0, nT = 0, nF = 0, nFer = 0, w;
      for (j = 0; j < nSem * 7; j++) {
        var c = ef.charAt(j) === 'T' ? (ferFechado(sim, j) ? 'FER' : 'T') : 'F';
        cel.push(c);
        if (c === 'T') nT++; else if (c === 'F') nF++; else nFer++;
        if (c === 'F' && datas[j] && datas[j].getDay() === 0) dom++;
      }
      for (w = 0; w < nSem; w++) sem.push(cel.slice(w * 7, w * 7 + 7).filter(function (x) { return x === 'F'; }).length);
      var sit = 'VERIFICAR';
      if (nT + nF + nFer === 0) sit = '';
      else if (nT + nF + nFer < nSem * 7) sit = 'INCOMPLETO';
      else if (Math.min.apply(null, sem) >= FOLGAS_MIN && dom >= 1) sit = 'CONFORME';
      rv.linhas.push({ nome: T(f.nome, 80), cargo: T(f.cargo, 60), cel: cel, sem: sem, dom: dom, sit: sit });
    });
    for (j = 0; j < nSem * 7; j++) {
      var n = 0;
      rv.linhas.forEach(function (l) { if (l.cel[j] === 'T') n++; });
      rv.contT.push(n);
      rv.cob.push(!diaAberto(sim, j % 7) || ferFechado(sim, j) ? '–' : (cv[j] != null ? cv[j] : n));
    }

    // funcionários
    var flist = fs.map(function (f, i) {
      var x = pf[f.id] || {}, sm = semanaSafe(sim, f, 0);
      var horasMes = x.divNovo != null ? x.divNovo : x.divAtual != null ? x.divAtual : r2(lado(atualDe(f).map(diaCalc), 0).tot * 24 * FATOR);
      return { cod: i + 1, nome: T(f.nome, 80), cargo: T(f.cargo, 60), salario: f.salario > 0 ? f.salario : null, horasMes: horasMes, bloco: blocoDe[f.id] || '', _f: f, _sm: sm, _x: x };
    });

    // Domínio: horários distintos de toda a simulação + uma linha por funcionário
    var hmap = {}, horarios = [];
    flist.forEach(function (fl) {
      for (var w = 0; w < nSem; w++) {
        var tt = semanaSafe(sim, fl._f, w).turnos || [];
        for (var d = 0; d < 7; d++) {
          var t = turnoOk(tt[d]);
          if (!t) continue;
          var k = chaveTurno(t);
          if (!hmap[k]) { hmap[k] = { cod: 'H' + (horarios.length + 1), t: t, dows: {}, d: diaCalc(t) }; horarios.push(hmap[k]); }
          hmap[k].dows[d] = true;
        }
      }
    });
    horarios.forEach(function (h) { h.onde = diasTexto(h.dows); });
    var dfuncs = flist.map(function (fl) {
      var f = fl._f, conta = [{}, {}, {}, {}, {}, {}, {}], ordem = [[], [], [], [], [], [], []];
      for (var w = 0; w < nSem; w++) {
        var tt = semanaSafe(sim, f, w).turnos || [];
        for (var d = 0; d < 7; d++) {
          var t = turnoOk(tt[d]);
          if (!t) continue;
          var cod = hmap[chaveTurno(t)].cod;
          if (!conta[d][cod]) { conta[d][cod] = 0; ordem[d].push(cod); }
          conta[d][cod]++;
        }
      }
      var dias = ordem.map(function (o, d) {
        if (!o.length) return 'Folga';
        o.sort(function (a, b) { return conta[d][b] - conta[d][a]; });
        return o.join('/');
      });
      var pad = padraoFolgas(f, nSem), folgas;
      if (pad.fixo) folgas = pad.dows.length ? listaE(pad.dows.map(function (d) { return DIAS_CAP[d]; })) : 'Sem folga fixa';
      else folgas = pad.n + ' por semana, em rodízio — ver REVEZAMENTO';
      var plan = fl._sm.planejado != null ? fl._sm.planejado : fl._sm.minutos;
      return { nome: fl.nome, cargo: fl.cargo, turno: (f.turno && turnoNome[f.turno]) || '', jornada: plan != null ? plan : null,
        horasMes: fl._x.divNovo != null ? fl._x.divNovo : (plan != null ? r2(plan / 60 * FATOR) : ''), dias: dias, folgas: folgas };
    });

    var pl = listaPendencias(sim, val);
    function conv(l) { return l.map(function (it) { return { nome: T(it.nome, 80), texto: textoPend(it), base: it.p.base || '' }; }); }
    return {
      par: par, datas: datas, ok: conforme(sim, val),
      blocos: blocos, revez: rv,
      funcs: flist.map(function (x) { return { cod: x.cod, nome: x.nome, cargo: x.cargo, salario: x.salario, horasMes: x.horasMes, bloco: x.bloco }; }),
      dominio: { horarios: horarios, funcs: dfuncs },
      conf: { atencao: pl.atencao, corrigir: conv(pl.corrigir), avisos: conv(pl.avisos), obs: conv(pl.obs) },
      total: res.total || {}
    };
  }

  /* ---------- Impressão / PDF (mesmo relatório do Excel, no visual do modelo) ---------- */
  // o CSS de impressão vive em css/impressao.css (carregado pelo index.html); aqui só um cache de leitura para testes
  var cssTexto = '';
  try {
    if (/^https?:$/.test(location.protocol) && window.fetch) {
      fetch('css/impressao.css').then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) { cssTexto = t; }, function () {});
    }
  } catch (e) { /* sem cache */ }
  function horaDias(x) {   // fração do dia → '08:24' / '44:00'
    var m = Math.round(x * 1440);
    return p2(Math.floor(m / 60)) + ':' + p2(m % 60);
  }
  function brl(n) {
    var s = (Math.round(n * 100) / 100).toFixed(2).split('.');
    return s[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + s[1];
  }
  function celH(d, k) { return d.t && d[k] != null ? fmtHora(Math.round(d[k] * 1440)) : ''; }
  function classeVerif(v) { return v === 'OK' ? 'ei-ok' : (v === 'FOLGA' ? 'ei-folga' : 'ei-ruim'); }
  function htmlBloco(b) {
    var c = b.calc, h = [];
    h.push('<section class="ei-bloco"><div class="ei-barra">BLOCO ' + b.n + ' – FUNCIONÁRIO(S) / GRUPO COM O MESMO HORÁRIO</div>');
    h.push('<div class="ei-ident"><span><b>Funcionário(s)</b> ' + esc(b.nomesTxt) + '</span><span><b>Cargo/Função</b> ' + esc(b.cargoTxt) + '</span><span><b>Salário (R$)</b> ' + (b.salario ? brl(b.salario) : '') + '</span></div>');
    function tabela(L, prop) {
      var t = ['<table class="ei-bl"><thead><tr><th>Dia</th><th>Entrada</th><th>Saída p/ Intervalo</th><th>Retorno</th><th>Saída</th><th>Horas/Dia</th>' + (prop ? '<th class="ei-vr">Verificação</th>' : '') + '</tr></thead><tbody>'];
      L.forEach(function (d, i) {
        t.push('<tr><td class="ei-dia">' + DIAS_LONGO[i] + '</td><td>' + celH(d, 'e') + '</td><td>' + celH(d, 'si') + '</td><td>' + celH(d, 'ri') + '</td><td>' + celH(d, 's') + '</td><td>' + (d.t ? horaDias(d.h) : '') + '</td>' +
          (prop ? '<td class="ei-vr ' + classeVerif(c.ver[i]) + '">' + c.ver[i] + '</td>' : '') + '</tr>');
      });
      var l = prop ? c.lp : c.la;
      function lin(rot, val, extra) { t.push('<tr><td class="ei-rot" colspan="5">' + rot + '</td><td class="ei-res">' + val + '</td>' + (prop ? (extra || '<td class="ei-vr ei-vazio"></td>') : '') + '</tr>'); }
      lin('Total semanal', horaDias(l.tot), prop ? '<td class="ei-vr ei-sitt">SITUAÇÃO DA PROPOSTA</td>' : '');
      lin('Dias trabalhados', l.dias, prop ? '<td class="ei-vr ' + (c.sit.conf === 'CONFORME' ? 'ei-ok' : (c.sit.conf ? 'ei-ruim' : 'ei-vazio')) + '">' + esc(c.sit.conf) + '</td>' : '');
      lin('Folgas na semana', l.folgas, prop ? '<td class="ei-vr ei-meta">' + esc(c.sit.meta) + '</td>' : '');
      lin('Domingo é folga?', l.dom, prop ? '<td class="ei-vr ei-alerta">' + esc(c.sit.alerta) + '</td>' : '');
      lin('Divisor mensal (h)', String(l.div).replace('.', ','));
      lin('Valor da hora (R$)', typeof l.hora === 'string' ? '-' : brl(l.hora));
      if (prop) t.push('<tr><td class="ei-rot" colspan="5">Aumento do valor da hora (%)</td><td class="ei-res">' + (typeof c.aumento === 'string' ? '-' : num1(c.aumento * 100) + '%') + '</td><td class="ei-vr ei-vazio"></td></tr>');
      else t.push('<tr><td class="ei-rot" colspan="5">Redução semanal de horas (atual – proposta)</td><td class="ei-res">' + horaDias(c.reducao) + '</td></tr>');
      t.push('</tbody></table>');
      return t.join('');
    }
    h.push('<div class="ei-lados"><div class="ei-lado ei-lado-a"><div class="ei-sub">JORNADA ATUAL</div>' + tabela(c.A, false) + '</div><div class="ei-lado ei-lado-p"><div class="ei-sub">PROPOSTA 5x2</div>' + tabela(c.P, true) + '</div></div>');
    if (b.nota) h.push('<p class="ei-nota">' + esc(b.nota) + '</p>');
    h.push('</section>');
    return h.join('');
  }
  function htmlImpressao(sim) {
    var rel = relatorio(sim), par = rel.par, fs = rel.funcs, nSem = par.semanas, datas = rel.datas;
    var tot = rel.total || {}, h = [];

    h.push('<div class="ei-topo"><img class="ei-logo" src="assets/escala-logo.png" alt="Escala Mais+"><img class="ei-chagas" src="assets/CHAGAS_logo_horizontal_colorida.png" alt="Chagas Contábil"></div>');
    h.push('<h1>SIMULAÇÃO DE ESCALA 5x2' + (par.nome ? ' — ' + esc(par.nome) : '') + '</h1>');
    h.push('<p class="ei-meta"><b>Empresa:</b> ' + esc(par.nome) + ' &nbsp;|&nbsp; <b>CNPJ:</b> ' + esc(par.cnpj) + ' &nbsp;|&nbsp; <b>Limite semanal da fase:</b> ' + esc(par.horas) + 'h' +
      (par.ramo ? ' &nbsp;|&nbsp; ' + esc(par.ramo) : '') + ' &nbsp;|&nbsp; <span class="ei-ok-t">' + (rel.ok ? 'Conforme' : 'Com pendências') + '</span></p>');
    h.push('<p class="ei-meta">Escala a partir de ' + fmtData(par.inicio) + ' – ' + esc(par.responsavel) + '</p><div class="ei-faixa"></div>');

    var q = [];
    if (tot.atualMin != null && tot.propostaMin != null) q.push('<div><small>Horas da equipe por semana</small><strong>' + esc(fmtDur(tot.atualMin)) + ' → ' + esc(fmtDur(tot.propostaMin)) + '</strong></div>');
    if (tot.aumentoHoraPct != null && !isNaN(tot.aumentoHoraPct)) q.push('<div><small>Valor da hora de trabalho</small><strong>+' + num1(tot.aumentoHoraPct) + '%</strong></div>');
    q.push('<div><small>Funcionários</small><strong>' + fs.length + '</strong></div>');
    h.push('<div class="ei-quadro">' + q.join('') + '</div>');
    var cf = rel.conf, plA = cf.atencao;
    if (plA || cf.avisos.length) {
      h.push('<div class="ei-atencao"><b>Atenção</b>' + (plA ? ' ' + esc(plA.texto.trim()) + (plA.base ? ' <small>' + esc(plA.base) + '</small>' : '') : ''));
      if (cf.avisos.length) {
        h.push('<ul class="ei-pend">');
        cf.avisos.slice(0, 40).forEach(function (it) { h.push('<li><b>' + esc(it.nome) + '</b> — ' + esc(it.texto) + (it.base ? ' <em>· ' + esc(it.base) + '</em>' : '') + '</li>'); });
        if (cf.avisos.length > 40) h.push('<li>… e mais ' + (cf.avisos.length - 40) + '.</li>');
        h.push('</ul>');
      }
      h.push('</div>');
    }

    // blocos: jornada atual × proposta 5x2
    rel.blocos.forEach(function (b) { h.push(htmlBloco(b)); });

    // revezamento (até 4 semanas por tabela)
    h.push('<div class="ei-quebra"></div><div class="ei-barra">REVEZAMENTO DE FOLGAS 5x2 – ' + nSem + ' SEMANAS</div>');
    var temFer = false, rv = rel.revez;
    for (var b = 0; b < nSem; b += 4) {
      var fim = Math.min(nSem, b + 4), ultimo = fim >= nSem, w, d, i;
      var t = ['<table class="ei-rev"><thead><tr><th rowspan="2" class="ei-esq">Funcionário</th><th rowspan="2" class="ei-esq">Cargo</th>'];
      var row2 = ['<tr>'], esp = [];
      for (w = b; w < fim; w++) {
        t.push('<th class="ei-sem" colspan="7">Semana ' + (w + 1) + '</th>');
        for (d = 0; d < 7; d++) {
          var dt = datas[w * 7 + d], fer = dt ? feriadoDe(dt) : null, ehEsp = d === 6 || !!fer;
          esp.push(ehEsp);
          row2.push('<th class="' + (ehEsp ? 'ei-esp' : '') + '">' + DIAS[d] + '<br>' + (dt ? fmtCurto(dt) : '') + '</th>');
        }
      }
      for (w = b; w < fim; w++) t.push('<th rowspan="2">Folgas S' + (w + 1) + '</th>');
      if (ultimo) t.push('<th rowspan="2">Domingos de folga</th><th rowspan="2">Situação</th>');
      t.push('</tr>'); row2.push('</tr>');
      t.push(row2.join('') + '</thead><tbody>');
      rv.linhas.forEach(function (l) {
        t.push('<tr><td class="ei-nome">' + esc(l.nome) + '</td><td class="ei-cargo">' + esc(l.cargo) + '</td>');
        for (i = b * 7; i < fim * 7; i++) {
          var cl = l.cel[i], fch = cl === 'FER';
          if (fch) temFer = true;
          t.push('<td class="' + (fch ? 'ei-fer' : cl === 'T' ? 'ei-t' : 'ei-f') + (esp[i - b * 7] ? ' ei-esp' : '') + '">' + (fch ? 'Fer' : cl) + '</td>');
        }
        for (w = b; w < fim; w++) t.push('<td class="' + (l.sem[w] < FOLGAS_MIN ? 'ei-ruim' : '') + '">' + l.sem[w] + '</td>');
        if (ultimo) t.push('<td>' + l.dom + '</td><td class="' + (l.sit === 'CONFORME' ? 'ei-ok' : (l.sit ? 'ei-ruim' : '')) + '">' + esc(l.sit) + '</td>');
        t.push('</tr>');
      });
      t.push('<tr class="ei-cob"><td class="ei-nome" colspan="2">Cobertura (pessoas trabalhando)</td>');
      for (i = b * 7; i < fim * 7; i++) t.push('<td>' + rv.cob[i] + '</td>');
      t.push('<td colspan="' + ((fim - b) + (ultimo ? 2 : 0)) + '"></td></tr></tbody></table>');
      h.push(t.join(''));
    }
    h.push('<p class="ei-legenda"><span class="ei-amostra"></span> T trabalho &nbsp;·&nbsp; <b>F</b> folga &nbsp;·&nbsp; ' + (temFer ? '<b>Fer</b> feriado (empresa fechada) &nbsp;·&nbsp; ' : '') +
      'cobertura = quantas pessoas trabalham no dia (– = fechado). Regras: mínimo de 2 folgas em cada semana (EC 141/2026), uma preferencialmente no domingo. Comércio: domingo de folga pelo menos 1 vez a cada 3 semanas (Lei 10.101/2000, art. 6º, parágrafo único) — veja também a convenção coletiva. Semana de segunda a domingo.</p>');

    // funcionários
    h.push('<div class="ei-barra">FUNCIONÁRIOS – QUADRO DE HORÁRIO DE TRABALHO</div>');
    h.push('<table class="ei-fun"><thead><tr><th>Código</th><th class="ei-esq">Nome</th><th class="ei-esq">Cargo</th><th>Admissão</th><th>Salário (R$)</th><th>Horas/mês</th><th>Bloco</th></tr></thead><tbody>' +
      fs.map(function (x) { return '<tr><td>' + x.cod + '</td><td class="ei-nome">' + esc(x.nome) + '</td><td class="ei-esq">' + esc(x.cargo) + '</td><td></td><td>' + (x.salario ? brl(x.salario) : '') + '</td><td>' + esc(x.horasMes) + '</td><td>' + esc(x.bloco) + '</td></tr>'; }).join('') +
      '</tbody></table>');

    // Domínio
    h.push('<div class="ei-quebra"></div>' + htmlDominio(rel));

    // pendências: "A corrigir" e "Observações" (seção vazia não aparece)
    [['A corrigir', cf.corrigir], ['Observações', cf.obs]].forEach(function (g) {
      if (!g[1].length) return;
      h.push('<h2>' + g[0] + '</h2><ul class="ei-pend">');
      g[1].slice(0, 40).forEach(function (it) { h.push('<li><b>' + esc(it.nome) + '</b> — ' + esc(it.texto) + (it.base ? ' <em>· ' + esc(it.base) + '</em>' : '') + '</li>'); });
      if (g[1].length > 40) h.push('<li>… e mais ' + (g[1].length - 40) + '.</li>');
      h.push('</ul>');
    });

    h.push('<div class="ei-rodape">Simulação gerada em ' + fmtData(new Date()) + ' — ' + esc(par.responsavel) + '. Confira a convenção coletiva da categoria.</div>');
    return '<div id="escala-impressao">' + h.join('') + '</div>';
  }
  function htmlDominio(rel) {
    var dm = rel.dominio, h = [];
    h.push('<div class="ei-barra">JORNADAS PARA A CONTABILIDADE</div><p class="ei-nota">Resumo das jornadas para a contabilidade: os horários usados (quadro 1) e o horário de cada funcionário em cada dia (quadro 2).</p>');
    h.push('<div class="ei-sub ei-sub-l">1. HORÁRIOS A CADASTRAR</div><table class="ei-dom1"><thead><tr><th>Código</th><th>Entrada</th><th>Saída p/ intervalo</th><th>Retorno</th><th>Saída</th><th>Horas/dia</th><th class="ei-esq">Onde é usado</th></tr></thead><tbody>' +
      dm.horarios.map(function (x) {
        return '<tr><td><b>' + x.cod + '</b></td><td>' + fmtHora(x.t.e) + '</td><td>' + (ehNum(x.t.si) ? fmtHora(x.t.si) : '') + '</td><td>' + (ehNum(x.t.ri) ? fmtHora(x.t.ri) : '') + '</td><td>' + fmtHora(x.t.s) + '</td><td>' + horaDias(x.d.h) + '</td><td class="ei-esq">' + esc(x.onde) + '</td></tr>';
      }).join('') + '</tbody></table>');
    h.push('<div class="ei-sub ei-sub-l">2. FUNCIONÁRIOS</div><table class="ei-dom2"><thead><tr><th class="ei-esq">Nome</th><th class="ei-esq">Cargo</th><th>Turno</th><th>Jornada semanal</th><th>Horas/mês</th>' +
      DIAS_CAP.map(function (x) { return '<th>' + x + '</th>'; }).join('') + '<th class="ei-esq">Folgas</th></tr></thead><tbody>' +
      dm.funcs.map(function (x) {
        return '<tr><td class="ei-nome">' + esc(x.nome) + '</td><td class="ei-esq">' + esc(x.cargo) + '</td><td>' + esc(x.turno) + '</td><td>' + (x.jornada != null ? esc(fmtDur(x.jornada)) : '') + '</td><td>' + esc(x.horasMes) + '</td>' +
          x.dias.map(function (c) { return '<td class="' + (c === 'Folga' ? 'ei-f' : '') + '">' + esc(c) + '</td>'; }).join('') + '<td class="ei-esq">' + esc(x.folgas) + '</td></tr>';
      }).join('') + '</tbody></table>');
    return '<div class="ei-dominio">' + h.join('') + '</div>';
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

    var disparou = false;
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

  /* ---------- Excel: .xlsx escrito direto em OOXML (js/relatorio-xlsx.js + js/relatorio-modelo.js, carregados só aqui) ---------- */
  var promRel = null;
  function carregarScript(src) {
    return new Promise(function (ok, err) {
      var sc = document.createElement('script');
      sc.src = src; sc.async = true;
      sc.onload = function () { ok(); };
      sc.onerror = function () { sc.remove(); err(new Error('Não consegui carregar o gerador de Excel')); };
      document.head.appendChild(sc);
    });
  }
  function carregarRelatorio() {
    if (E.relatorioXlsx && E.relatorioModelo) return Promise.resolve();
    if (promRel) return promRel;
    promRel = carregarScript('js/relatorio-modelo.js').then(function () { return carregarScript('js/relatorio-xlsx.js'); })
      .then(function () { if (!E.relatorioXlsx || !E.relatorioModelo) throw new Error('Não consegui carregar o gerador de Excel'); }, function (e) { promRel = null; throw e; });
    return promRel;
  }
  var MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  function arquivoExcel(sim) {
    return carregarRelatorio().then(function () { return E.relatorioXlsx.gerar(relatorio(sim), {}); }).then(function (bytes) {
      return new File([bytes], 'escala-' + arquivoSeguro(empresaNome(sim)) + '.xlsx', { type: MIME_XLSX });
    });
  }
  function excel(sim) {
    return arquivoExcel(sim).then(function (file) { baixar(file.name, file); });
  }
  function dominio(sim) {
    return carregarRelatorio().then(function () { return E.relatorioXlsx.gerar(relatorio(sim), { soDominio: true }); }).then(function (bytes) {
      baixar('Jornadas para a contabilidade.xlsx', new Blob([bytes], { type: MIME_XLSX }));
    });
  }

  E.exportar = {
    salvar: salvar,
    abrir: abrir,
    excel: excel,
    arquivoExcel: arquivoExcel,
    dominio: dominio,
    imprimir: imprimir,
    _relatorio: relatorio,
    _htmlImpressao: htmlImpressao,
    _css: function () { return cssTexto; }
  };
})();
