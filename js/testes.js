/* Testes do motor: rodam no navegador e escrevem o resultado em <pre id="resultado">. */
(function () {
  'use strict';
  var M = Escala.motor, linhas = [], nOk = 0, nFalhou = 0;

  /* ---------- mini framework ---------- */
  function mostra(v) { try { return JSON.stringify(v); } catch (e) { return String(v); } }
  function igual(obtido, esperado, rot) {
    if (JSON.stringify(obtido) !== JSON.stringify(esperado)) {
      throw new Error((rot ? rot + ': ' : '') + 'esperado ' + mostra(esperado) + ', obtido ' + mostra(obtido));
    }
  }
  function perto(obtido, esperado, eps, rot) {
    if (typeof obtido !== 'number' || isNaN(obtido) || Math.abs(obtido - esperado) > eps) {
      throw new Error((rot ? rot + ': ' : '') + 'esperado ~' + esperado + ', obtido ' + mostra(obtido));
    }
  }
  function verdade(cond, rot) { if (!cond) throw new Error(rot || 'condição falsa'); }
  function teste(nome, fn) {
    try { fn(); linhas.push('OK ' + nome); nOk++; }
    catch (e) { linhas.push('FALHOU ' + nome + ': ' + e.message); nFalhou++; }
  }

  /* ---------- construção de cenários ---------- */
  function janela(a, b) { return { aberto: true, abre: M.hm(a), fecha: M.hm(b) }; }
  function fechado() { return { aberto: false, abre: 480, fecha: 1080 }; }
  function uteis(a, b) { var j = [janela(a, b), janela(a, b), janela(a, b), janela(a, b), janela(a, b)]; return j; }
  function preset(id) { return M.presets.filter(function (p) { return p.id === id; })[0]; }

  // o.uteis=[abre,fecha]; o.sab=[abre,fecha]|null; o.dom=[abre,fecha]|null; o.funcs=[parcial...]
  function mk(o) {
    var sim = M.novaSim(), fun = uteis(o.uteis[0], o.uteis[1]);
    fun.push(o.sab ? janela(o.sab[0], o.sab[1]) : fechado());
    fun.push(o.dom ? janela(o.dom[0], o.dom[1]) : fechado());
    sim.empresa.funcionamento = fun;
    sim.empresa.ramo = o.ramo || 'comercio';
    sim.empresa.feriados = o.feriados || 'abre';   // os testes antigos valem com a empresa aberta nos feriados
    sim.config.horas = o.horas || 42;
    sim.config.semanas = o.semanas || 4;
    sim.config.acordoColetivo = !!o.acordo;
    if (o.inicio) sim.config.inicio = o.inicio;
    if (o.folgas) sim.config.folgas = o.folgas;
    sim.funcionarios = (o.funcs || [{}]).map(function (p, i) {
      var q = { nome: 'F' + (i + 1) };
      Object.keys(p).forEach(function (k) { q[k] = p[k]; });
      return M.novoFunc(q);
    });
    return sim;
  }
  function repete(s, n) { var r = ''; for (var i = 0; i < n; i++) r += s; return r; }
  function pend(lista, regra, nivel) {
    return lista.filter(function (p) { return p.regra === regra && (!nivel || p.nivel === nivel); });
  }
  function todas(v, id) { return v.porFunc[id].concat(v.geral); }
  function erros(v) {
    var out = [];
    Object.keys(v.porFunc).forEach(function (id) {
      v.porFunc[id].forEach(function (p) { if (p.nivel === 'erro') out.push(p.regra + ':' + p.msg); });
    });
    v.geral.forEach(function (p) { if (p.nivel === 'erro') out.push(p.regra + ':' + p.msg); });
    return out.join(' | ');
  }
  function folgasSem(f, w) { var n = 0; for (var d = 0; d < 7; d++) if (f.escala.charAt(w * 7 + d) !== 'T') n++; return n; }
  var DIA_8H = { e: 480, si: 720, ri: 840, s: 1080 };

  /* ---------- 1. tempo ---------- */
  teste('1 hm/fmt/dur', function () {
    igual(M.hm('08:24'), 504, 'hm 08:24');
    igual(M.hm('8:5'), 485, 'hm 8:5');
    igual(M.hm('25:00'), null, 'hm 25:00');
    igual(M.hm('abc'), null, 'hm abc');
    igual(M.fmt(504), '08:24', 'fmt 504');
    igual(M.fmt(1500), '01:00', 'fmt 1500');
    igual(M.dur(2520), '42h', 'dur 2520');
    igual(M.dur(504), '8h24', 'dur 504');
    igual(M.dur(0), '0h', 'dur 0');
  });

  /* ---------- 2. minutosTurno ---------- */
  teste('2 minutosTurno diurno', function () {
    igual(M.minutosTurno({ e: 480, si: 720, ri: 840, s: 1080 }), { relogio: 480, noturno: 0, computado: 480 });
  });
  teste('2 minutosTurno noturno cruzando a meia-noite', function () {
    igual(M.minutosTurno({ e: 1320, si: null, ri: null, s: 1740 }), { relogio: 420, noturno: 420, computado: 480 });
  });
  teste('2 minutosTurno incompleto = zero', function () {
    igual(M.minutosTurno({ e: 480, si: null, ri: null, s: null }), { relogio: 0, noturno: 0, computado: 0 });
    igual(M.minutosTurno(null), { relogio: 0, noturno: 0, computado: 0 });
  });
  teste('2 minutosTurno intervalo dentro da faixa noturna é descontado', function () {
    // 20:00–02:00 com pausa 23:00–24:00: relógio 5h; noturno = 22–23 (60) + 24–02 (120) = 180
    var r = M.minutosTurno({ e: 1200, si: 1380, ri: 1440, s: 1560 });
    igual(r.relogio, 300); igual(r.noturno, 180); igual(r.computado, 120 + Math.round(180 * 60 / 52.5));
  });

  /* ---------- 3 e 4. seg–sex 08–19, preset 44h ---------- */
  teste('3 caso base 42h: escala, horários, validar e resumo', function () {
    var sim = mk({ uteis: ['08:00', '19:00'], funcs: [{ salario: 2100 }] });
    M.gerar(sim);
    var f = sim.funcionarios[0];
    igual(f.escala, repete('TTTTTFF', 4), 'escala');
    for (var w = 0; w < 4; w++) {
      var s = M.semana(sim, f, w);
      igual(s.minutos, 2520, 'minutos semana ' + w);
      for (var d = 0; d < 5; d++) igual(s.turnos[d], { e: 480, si: 720, ri: 840, s: 1104 }, 'turno ' + w + '/' + d);
      igual(s.turnos[5], null); igual(s.turnos[6], null);
      igual(s.dias, 5); igual(s.folgas, 2);
    }
    igual(M.turnoDoDia(sim, f, 0), { e: 480, si: 720, ri: 840, s: 1104 }, 'turnoDoDia');
    var v = M.validar(sim);
    igual(v.erros, 0, erros(v)); igual(v.ok, true);
    igual(pend(v.geral, 'liminar', 'info').length, 1, 'observação liminar'); igual(v.ok, true); igual(pend(v.porFunc[f.id], 'liminar').length, 0, 'fora de porFunc');
    var r = M.resumo(sim).porFunc[f.id];
    igual(r.atualMin, 2640); igual(r.propostaMin, 2520); igual(r.divAtual, 220); igual(r.divNovo, 210);
    perto(r.horaAtual, 9.5455, 0.001, 'horaAtual'); perto(r.horaNova, 10, 1e-9, 'horaNova');
    perto(r.aumentoPct, 4.7619, 0.001, 'aumentoPct');
    var res = M.resumo(sim);
    igual(res.total.folha, 2100); perto(res.total.aumentoHoraPct, 4.7619, 0.001, 'total aumento');
    igual(res.cobertura.length, 28); igual(res.cobertura[0], 1); igual(res.cobertura[5], 0);
  });

  teste('4 caso base 40h', function () {
    var sim = mk({ uteis: ['08:00', '19:00'], horas: 40, funcs: [{ salario: 2100 }] });
    M.gerar(sim);
    var f = sim.funcionarios[0], s = M.semana(sim, f, 0);
    igual(f.escala, repete('TTTTTFF', 4));
    for (var d = 0; d < 5; d++) igual(s.turnos[d], { e: 480, si: 720, ri: 840, s: 1080 }, 'dia ' + d);
    igual(s.minutos, 2400);
    var v = M.validar(sim);
    igual(v.erros, 0, erros(v));
    igual(pend(v.geral, 'liminar').length, 0, 'sem liminar');
    var r = M.resumo(sim).porFunc[f.id];
    igual(r.divNovo, 200); perto(r.aumentoPct, 10, 1e-6, 'aumentoPct');
  });

  /* ---------- 5. seg–sex + sábado de manhã ---------- */
  // Obs.: o enunciado dizia 08–18, mas 8h24 + 2h de almoço (ou 9h30 com acordo) não cabe até 18h;
  // o teto de fechamento reduziria o dia. Usa-se fechamento às 20:00 para o teto não interferir.
  function cenario5(acordo) {
    return mk({ uteis: ['08:00', '20:00'], sab: ['08:00', '12:00'], acordo: acordo,
      funcs: [{ grupo: 'Vendas' }, { grupo: 'Vendas' }, { grupo: 'Vendas' }] });
  }
  teste('5 sábado sem acordo', function () {
    var sim = cenario5(false); M.gerar(sim);
    var v = M.validar(sim), comSab = 0, semSab = 0, abaixo = 0;
    sim.funcionarios.forEach(function (f) {
      for (var w = 0; w < 4; w++) {
        igual(folgasSem(f, w), 2, 'folgas ' + f.nome + ' sem ' + w);
        igual(f.escala.charAt(w * 7 + 6), 'F', 'domingo');
        var min = M.semana(sim, f, w).minutos;
        if (f.escala.charAt(w * 7 + 5) === 'T') { igual(min, 4 * 504 + 240, 'sábado trabalhado'); comSab++; }
        else { igual(min, 2520, 'sábado de folga'); semSab++; }
      }
      abaixo += pend(v.porFunc[f.id], 'abaixo', 'info').length;
    });
    verdade(comSab > 0 && semSab > 0, 'esperava semanas com e sem sábado (com ' + comSab + ', sem ' + semSab + ')');
    verdade(abaixo > 0, 'esperava info abaixo');
    igual(v.erros, 0, erros(v));
    for (var i = 0; i < 28; i++) {
      if (i % 7 === 6) continue;
      var juntos = sim.funcionarios.filter(function (f) { return f.escala.charAt(i) !== 'T'; }).length;
      verdade(juntos < 3, 'os 3 folgam juntos no dia ' + i);
    }
  });
  teste('5 sábado com acordo coletivo', function () {
    var sim = cenario5(true); M.gerar(sim);
    var v = M.validar(sim), n = 0;
    sim.funcionarios.forEach(function (f) {
      for (var w = 0; w < 4; w++) {
        igual(folgasSem(f, w), 2);
        if (f.escala.charAt(w * 7 + 5) === 'T') { igual(M.semana(sim, f, w).minutos, 4 * 570 + 240, 'semana com sábado'); n++; }
      }
      igual(pend(v.porFunc[f.id], 'diario').length, 0, 'sem erro diario');
    });
    verdade(n > 0, 'sem semanas com sábado');
    igual(v.erros, 0, erros(v));
  });

  /* ---------- 6. comércio aberto 7 dias ---------- */
  function cenario6() {
    var funcs = [];
    for (var i = 0; i < 6; i++) funcs.push({ grupo: 'Loja', mulher: i === 1 || i === 4 });
    return mk({ uteis: ['08:00', '18:00'], sab: ['08:00', '18:00'], dom: ['08:00', '18:00'], semanas: 6, funcs: funcs });
  }
  teste('6 comércio 7 dias, 6 pessoas, 6 semanas', function () {
    var sim = cenario6(); M.gerar(sim);
    var v = M.validar(sim);
    igual(v.erros, 0, erros(v));
    sim.funcionarios.forEach(function (f) {
      var w, i;
      for (w = 0; w < 6; w++) igual(folgasSem(f, w), 2, f.nome + ' semana ' + w);
      f.escala.split('F').forEach(function (seg) { verdade(seg.length <= 6, f.nome + ' com ' + seg.length + ' dias seguidos'); });
      var k = f.mulher ? 2 : 3;
      for (w = 0; w + k <= 6; w++) {
        var tem = false;
        for (i = w; i < w + k; i++) if (f.escala.charAt(i * 7 + 6) === 'F') tem = true;
        verdade(tem, f.nome + ' sem domingo de folga nas semanas ' + w + '..' + (w + k - 1));
      }
    });
    var cob = M.resumo(sim).cobertura;
    cob.forEach(function (n, i) { verdade(n >= 3, 'cobertura ' + n + ' no dia ' + i); });
    igual(Object.keys(M.resumo(sim).coberturaGrupo), ['Loja']);
  });

  /* ---------- 7. travas ---------- */
  teste('7 travas preservadas e semana com 1 folga acusa erro', function () {
    var sim = mk({ uteis: ['08:00', '18:00'], sab: ['08:00', '18:00'], dom: ['08:00', '18:00'], semanas: 2,
      funcs: [{ travas: { 6: 'T', 2: 'F' } }] });
    M.gerar(sim);
    var f = sim.funcionarios[0];
    igual(f.escala.charAt(6), 'T', 'domingo travado em T'); igual(f.escala.charAt(2), 'F', 'quarta travada em F');
    igual(folgasSem(f, 0), 2);

    var sim2 = mk({ uteis: ['08:00', '18:00'], sab: ['08:00', '18:00'], dom: ['08:00', '18:00'], semanas: 1,
      funcs: [{ travas: { 0: 'T', 1: 'T', 2: 'F', 3: 'T', 4: 'T', 5: 'T', 6: 'T' } }] });
    M.gerar(sim2);
    igual(sim2.funcionarios[0].escala, 'TTFTTTT');
    var v = M.validar(sim2);
    igual(pend(v.porFunc[sim2.funcionarios[0].id], 'folgas', 'erro').length, 1, 'erro folgas');
    igual(v.ok, false);
  });

  /* ---------- 8, 9, 10, 11. regras sobre fixos ---------- */
  function simFixos(fixos, opc) {
    opc = opc || {};
    var sim = mk({ uteis: ['06:00', '23:30'], acordo: opc.acordo, semanas: 2,
      funcs: [{ fixos: fixos, menor: !!opc.menor }] });
    sim.funcionarios[0].escala = repete('TTTTTFF', 2);
    return sim;
  }
  teste('8 interjornada', function () {
    var sim = simFixos({ 0: { e: 900, si: 1080, ri: 1140, s: 1380 }, 1: { e: 480, si: 720, ri: 780, s: 1020 } });
    var v = M.validar(sim);
    verdade(pend(v.porFunc[sim.funcionarios[0].id], 'interjornada', 'erro').length >= 1, 'sem erro interjornada: ' + mostra(v.porFunc));
    var p = pend(v.porFunc[sim.funcionarios[0].id], 'interjornada')[0];
    igual(p.msg, 'Menos de 11h de descanso entre seg e ter');
    igual(p.base, 'CLT, art. 66');
  });
  teste('9 intervalo', function () {
    var f7 = simFixos({ 0: { e: 480, si: null, ri: null, s: 900 } });
    verdade(pend(M.validar(f7).porFunc[f7.funcionarios[0].id], 'intervalo', 'erro').length >= 1, '7h corridas deveria dar erro');
    var f5 = simFixos({ 0: { e: 480, si: null, ri: null, s: 780 } });
    verdade(pend(M.validar(f5).porFunc[f5.funcionarios[0].id], 'intervalo', 'erro').length >= 1, '5h sem intervalo deveria dar erro');
    var f3 = simFixos({ 0: { e: 480, si: 660, ri: 840, s: 1080 } });
    var l = M.validar(f3).porFunc[f3.funcionarios[0].id];
    verdade(pend(l, 'intervalo', 'aviso').length >= 1, 'intervalo de 3h deveria dar aviso');
    igual(pend(l, 'intervalo', 'erro').length, 0, 'intervalo de 3h não é erro');
  });
  teste('10 diário', function () {
    var h9 = { e: 480, si: 720, ri: 840, s: 1140 };
    var a = simFixos({ 0: h9 });
    verdade(pend(M.validar(a).porFunc[a.funcionarios[0].id], 'diario', 'erro').length >= 1, '9h sem acordo deveria dar erro');
    var b = simFixos({ 0: h9 }, { acordo: true });
    var vb = M.validar(b);
    igual(pend(vb.porFunc[b.funcionarios[0].id], 'diario').length, 0, '9h com acordo');
    igual(pend(vb.porFunc[b.funcionarios[0].id], 'semanal').length, 0, 'semana dentro do limite');
    var c = simFixos({ 0: { e: 480, si: 720, ri: 840, s: 1260 } }, { acordo: true });
    verdade(pend(M.validar(c).porFunc[c.funcionarios[0].id], 'diario', 'erro').length >= 1, '11h com acordo deveria dar erro');
  });
  teste('11 semanal: 5 fixos de 9h com acordo', function () {
    var h9 = { e: 480, si: 720, ri: 840, s: 1140 };
    var sim = simFixos({ 0: h9, 1: h9, 2: h9, 3: h9, 4: h9 }, { acordo: true });
    var l = M.validar(sim).porFunc[sim.funcionarios[0].id];
    verdade(pend(l, 'semanal', 'erro').length >= 1, 'deveria dar erro semanal');
    igual(pend(l, 'semanal')[0].msg, 'Semana 1 com 45h: o máximo é 42h');
    igual(pend(l, 'diario').length, 0);
  });

  /* ---------- 12. menor ---------- */
  teste('12 menor de idade', function () {
    var sim = mk({ uteis: ['08:00', '18:00'], funcs: [{ menor: true }] });
    M.gerar(sim);
    var f = sim.funcionarios[0], s = M.semana(sim, f, 0);
    igual(s.minutos, 2400);
    for (var d = 0; d < 5; d++) igual(M.minutosTurno(s.turnos[d]).computado, 480);
    var v = M.validar(sim);
    igual(v.erros, 0, erros(v));
    var n = simFixos({ 0: { e: 1320, si: null, ri: null, s: 1740 } }, { menor: true });
    verdade(pend(M.validar(n).porFunc[n.funcionarios[0].id], 'menor', 'erro').length >= 1, 'menor noturno deveria dar erro');
  });

  /* ---------- 13. jornada atual menor ---------- */
  teste('13 jornada atual de 30h não é aumentada', function () {
    var t = { e: 480, si: 660, ri: 675, s: 855 };
    var sim = mk({ uteis: ['08:00', '18:00'], funcs: [{ salario: 1500, atual: [t, t, t, t, t, null, null] }] });
    var f = sim.funcionarios[0];
    igual(M.metaSemanal(sim, f), 1800, 'meta');
    M.gerar(sim);
    var s = M.semana(sim, f, 0);
    for (var d = 0; d < 5; d++) igual(M.minutosTurno(s.turnos[d]).computado, 360, 'dia ' + d);
    var r = M.resumo(sim).porFunc[f.id];
    igual(r.divNovo, 150); igual(r.divAtual, 150); perto(r.aumentoPct, 0, 1e-9, 'aumentoPct');
    igual(M.validar(sim).erros, 0);
  });

  /* ---------- 14. fase ---------- */
  teste('14 fase: 42h após 15/12/2027 é erro geral', function () {
    var sim = mk({ uteis: ['08:00', '19:00'], inicio: '2027-12-20' });
    M.gerar(sim);
    var v = M.validar(sim);
    igual(pend(v.geral, 'fase', 'erro').length, 1); igual(v.ok, false);
    var sim40 = mk({ uteis: ['08:00', '19:00'], inicio: '2027-12-20', horas: 40 });
    M.gerar(sim40);
    igual(pend(M.validar(sim40).geral, 'fase').length, 0, '40h é permitido');
    var simOk = mk({ uteis: ['08:00', '19:00'] }); M.gerar(simOk);
    igual(pend(M.validar(simOk).geral, 'fase').length, 0, '42h em dez/2026');
  });

  /* ---------- 15. sugestao40 ---------- */
  teste('15 sugestao40: fechando às 18h cabe em 40h', function () {
    var sim = mk({ uteis: ['08:00', '18:00'], funcs: [{ salario: 2000 }] });
    sim.config.ajuste = 'nenhum';
    M.gerar(sim);
    var f = sim.funcionarios[0], s = M.semana(sim, f, 0);
    igual(s.minutos, 2400, 'semana limitada pelo fechamento');
    for (var d = 0; d < 5; d++) igual(s.turnos[d], DIA_8H, 'dia ' + d);
    igual(pend(M.validar(sim).porFunc[f.id], 'abaixo', 'info').length, 1);
    igual(M.sugestao40(sim).viavel, true);
    sim.config.ajuste = 'saida';
    var sug = M.sugestao40(sim);
    igual(sug.viavel, true, 'viável mesmo com ajuste saida'); verdade(sug.motivo.length > 0 && sug.motivo.length < 60, 'motivo');
  });
  teste('15 sugestao40: fechando às 19h não cabe', function () {
    var sim = mk({ uteis: ['08:00', '19:00'] });
    M.gerar(sim);
    igual(M.sugestao40(sim).viavel, false);
  });
  teste('15 sugestao40: equipe que já trabalha 40h', function () {
    var sim = mk({ uteis: ['08:00', '19:00'], funcs: [{ atual: preset('s40x5').dias }] });
    M.gerar(sim);
    var sug = M.sugestao40(sim);
    igual(sug.viavel, true); igual(sug.motivo, 'A equipe já trabalha até 40h');
  });

  /* ---------- 16. determinismo, feriados, extras ---------- */
  teste('16 determinismo de gerar', function () {
    var a = cenario6(), b = cenario6();
    M.gerar(a); M.gerar(b); M.gerar(b);
    igual(a.funcionarios.map(function (f) { return f.escala; }), b.funcionarios.map(function (f) { return f.escala; }));
  });
  teste('16 feriado', function () {
    verdade(M.feriado(new Date(2026, 11, 25)) !== null, 'Natal');
    verdade(M.feriado(new Date(2027, 2, 26)) !== null, 'Sexta-feira Santa 2027');
    igual(M.feriado(new Date(2027, 2, 26)), 'Sexta-feira Santa');
    igual(M.feriado(new Date(2026, 11, 16)), null);
  });

  /* ---------- extras ---------- */
  teste('novaSim e novoFunc: padrões', function () {
    var s = M.novaSim();
    igual(s.config, { horas: 42, inicio: '2026-12-14', semanas: 4, folgas: 'rodizio', acordoColetivo: false, ajuste: 'saida', folgasMedia: false, reforco: 'equipe' });
    igual(s.empresa.funcionamento.map(function (d) { return d.aberto; }), [true, true, true, true, true, true, false]);
    igual(s.empresa.funcionamento[5], { aberto: true, abre: 480, fecha: 720 });
    var f1 = M.novoFunc(), f2 = M.novoFunc({ nome: 'Ana' });
    verdade(f1.id !== f2.id, 'ids únicos'); igual(f2.nome, 'Ana');
    igual(f1.base, { e: 480, si: 720, ri: 840 }); igual(f1.fixos, {}); igual(f1.travas, {}); igual(f1.escala, '');
    igual(M.presets.map(function (p) { return p.id; }), ['s44sab4', 's44x6', 's44x5', 's40x5']);
    igual(M.presets.map(function (p) {
      var t = 0; p.dias.forEach(function (d) { t += M.minutosTurno(d).computado; }); return t;
    }), [2640, 2640, 2640, 2400]);
  });
  teste('datas e limites', function () {
    var sim = M.novaSim(), ds = M.datas(sim);
    igual(ds.length, 28); igual(ds[0].getDate(), 14); igual(ds[0].getDay(), 1); igual(ds[27].getDay(), 0);
    igual(M.limites(sim), { semanal: 2520, diario: 504, divisor: 210, folgas: 2 });
    sim.config.horas = 40; igual(M.limites(sim), { semanal: 2400, diario: 480, divisor: 200, folgas: 2 });
    sim.config.acordoColetivo = true; igual(M.limites(sim).diario, 600);
  });
  teste('propostaInicial usa entrada e intervalo mais frequentes', function () {
    var f = M.novoFunc({ atual: preset('s44x6').dias });
    igual(f.base, { e: 480, si: 720, ri: 840 });
    var g = M.novoFunc({ atual: [null, null, null, null, null, null, null] });
    igual(g.base, { e: 480, si: 720, ri: 840 });
    var h = M.novoFunc({ atual: [{ e: 540, si: null, ri: null, s: 780 }, null, null, null, null, null, null] });
    igual(h.base, { e: 540, si: null, ri: null });
  });
  teste('robustez: escala vazia, turnos incompletos, funcionários sem dados', function () {
    var sim = mk({ uteis: ['08:00', '18:00'], funcs: [{ fixos: { 0: { e: 480, s: null } }, atual: [{ e: 480, s: null }, null, null, null, null, null, null] }, {}] });
    var f = sim.funcionarios[0];
    var s = M.semana(sim, f, 0);
    igual(s.dias, 0); igual(s.minutos, 0);
    igual(M.turnoDoDia(sim, f, 3), null);
    var v = M.validar(sim), r = M.resumo(sim);
    igual(pend(v.porFunc[f.id], 'folgas').length, 0, 'sem escala = tudo folga, sem erro de folgas');
    igual(v.erros, 0, erros(v));
    igual(r.total.folha, 0); igual(r.porFunc[f.id].aumentoPct, null);
    igual(M.metaSemanal(sim, f), 2520, 'atual vazia: meta = limite');
    var vazio = M.novaSim();
    igual(M.validar(vazio).erros, 0); igual(M.resumo(vazio).total.aumentoHoraPct, null);
    igual(M.sugestao40(vazio).viavel, false);
  });
  teste('domingo: sem folga em 3 semanas é erro no comércio, aviso nas demais', function () {
    var com = mk({ uteis: ['08:00', '18:00'], sab: ['08:00', '18:00'], dom: ['08:00', '18:00'], semanas: 3, funcs: [{}] });
    com.funcionarios[0].escala = 'TTTTTFT' + 'TTTTTFT' + 'TTTTTFT';
    var p = pend(M.validar(com).porFunc[com.funcionarios[0].id], 'domingo');
    igual(p.length, 1); igual(p[0].nivel, 'erro'); igual(p[0].msg, 'Sem domingo de folga em 3 semanas seguidas');
    var ind = mk({ uteis: ['08:00', '18:00'], sab: ['08:00', '18:00'], dom: ['08:00', '18:00'], semanas: 4, ramo: 'industria', funcs: [{}] });
    ind.funcionarios[0].escala = repete('TTTTTFT', 4);
    var q = pend(M.validar(ind).porFunc[ind.funcionarios[0].id], 'domingo');
    igual(q.length, 1); igual(q[0].nivel, 'aviso');
  });
  teste('consecutivos: erro com mais de 6 dias; aviso só ao emendar o período', function () {
    var s1 = mk({ uteis: ['08:00', '18:00'], sab: ['08:00', '18:00'], dom: ['08:00', '18:00'], semanas: 2, funcs: [{}] });
    s1.funcionarios[0].escala = 'FTTTTTT' + 'TFFTTTT';  // 7 seguidos no meio
    igual(pend(M.validar(s1).porFunc[s1.funcionarios[0].id], 'consecutivos', 'erro').length, 1);
    var s2 = mk({ uteis: ['08:00', '18:00'], sab: ['08:00', '18:00'], dom: ['08:00', '18:00'], semanas: 2, funcs: [{}] });
    s2.funcionarios[0].escala = 'TTTFFTT' + 'TFFTTTT';  // 4 no fim + 3 no início = 7 ao emendar? início 3, fim 4
    var l = pend(M.validar(s2).porFunc[s2.funcionarios[0].id], 'consecutivos');
    igual(l.length, 1); igual(l[0].nivel, 'aviso');
  });
  teste('descanso35: folga isolada com saída tarde e entrada cedo', function () {
    var sim = mk({ uteis: ['00:00', '24:00'], funcs: [{ fixos: { 0: { e: 780, si: null, ri: null, s: 1080 }, 2: { e: 360, si: null, ri: null, s: 600 } } }] });
    sim.config.semanas = 1;
    sim.funcionarios[0].escala = 'TFTTTFF';
    // seg sai 18:00, ter folga, qua entra 06:00 => 36h: ok; com saída 23:00 passa a 31h
    igual(pend(M.validar(sim).porFunc[sim.funcionarios[0].id], 'descanso35').length, 0);
    sim.funcionarios[0].fixos[0] = { e: 840, si: null, ri: null, s: 1380 };
    igual(pend(M.validar(sim).porFunc[sim.funcionarios[0].id], 'descanso35').length, 1);
  });
  teste('cobertura geral: dia aberto sem ninguém do grupo', function () {
    var sim = mk({ uteis: ['08:00', '18:00'], funcs: [{ grupo: 'G' }, { grupo: 'G' }] });
    sim.funcionarios.forEach(function (f) { f.escala = 'FTTTTFF' + repete('TTTTTFF', 3); });
    var g = pend(M.validar(sim).geral, 'cobertura', 'aviso');
    igual(g.length, 1); igual(g[0].idx, 0);
  });
  teste('grupo ignora maiúsculas, acentos e espaços nas pontas', function () {
    var sim = mk({ uteis: ['08:00', '18:00'], sab: ['08:00', '18:00'], dom: ['08:00', '18:00'],
      funcs: [{ grupo: ' Vendas' }, { grupo: 'vendas ' }, { cargo: 'Atendimento' }, { grupo: 'ATENDIMENTO' }, { cargo: 'Vêndas' }] });
    igual(Object.keys(M.resumo(sim).coberturaGrupo).length, 2);
  });
  teste('modo fixa repete os dias de folga; pico é evitado', function () {
    var sim = mk({ uteis: ['08:00', '18:00'], sab: ['08:00', '18:00'], dom: ['08:00', '18:00'], folgas: 'fixa', semanas: 4, funcs: [{ grupo: 'A' }, { grupo: 'A' }] });
    sim.empresa.pico = [5];
    M.gerar(sim);
    sim.funcionarios.forEach(function (f) {
      var dias = [];
      for (var w = 0; w < 4; w++) { var s = ''; for (var d = 0; d < 7; d++) if (f.escala.charAt(w * 7 + d) === 'F' && d !== 6) s += d; dias.push(s); }
      for (var k = 1; k < 4; k++) {
        var comuns = 0;
        for (var c = 0; c < dias[0].length; c++) if (dias[k].indexOf(dias[0].charAt(c)) >= 0) comuns++;
        igual(comuns, Math.min(dias[0].length, dias[k].length), 'semana ' + k + ' repete a folga da semana 0 (' + dias + ')');
      }
      verdade(f.escala.replace(/[^F]/g, '').length === 8 && f.escala.split('').every(function (ch, i) { return !(i % 7 === 5 && ch === 'F'); }), 'folga no sábado de pico: ' + f.escala);
    });
  });


  /* ---------- rodada 2: ajuste ---------- */
  function sim18(modo, extra) {
    var o = { uteis: ['08:00', '18:00'], funcs: [{}] };
    Object.keys(extra || {}).forEach(function (k) { o[k] = extra[k]; });
    var sim = mk(o);
    sim.config.ajuste = modo;
    M.gerar(sim);
    return sim;
  }
  teste('ajuste saida: 08–18 fecha as 42h com saída às 18:24', function () {
    var sim = sim18('saida'), f = sim.funcionarios[0], s = M.semana(sim, f, 0);
    for (var d = 0; d < 5; d++) igual(s.turnos[d], { e: 480, si: 720, ri: 840, s: 1104 }, 'dia ' + d);
    igual(s.minutos, 2520);
    igual(pend(M.validar(sim).porFunc[f.id], 'abaixo').length, 0);
    igual(M.ajuste(sim), { precisa: true, minutos: 24 });
  });
  teste('ajuste entrada', function () {
    var sim = sim18('entrada'), s = M.semana(sim, sim.funcionarios[0], 0);
    for (var d = 0; d < 5; d++) igual(s.turnos[d], { e: 456, si: 720, ri: 840, s: 1080 }, 'dia ' + d);
    igual(s.minutos, 2520); igual(M.ajuste(sim), { precisa: true, minutos: 24 });
  });
  teste('ajuste intervalo', function () {
    var sim = sim18('intervalo'), s = M.semana(sim, sim.funcionarios[0], 0);
    for (var d = 0; d < 5; d++) igual(s.turnos[d], { e: 480, si: 720, ri: 816, s: 1080 }, 'dia ' + d);
    igual(s.minutos, 2520); igual(M.ajuste(sim), { precisa: true, minutos: 24 });
  });
  teste('ajuste nenhum e indefinido', function () {
    var sim = sim18('nenhum'), f = sim.funcionarios[0], s = M.semana(sim, f, 0);
    igual(s.minutos, 2400); igual(s.turnos[0], DIA_8H);
    igual(pend(M.validar(sim).porFunc[f.id], 'abaixo', 'info').length, 1);
    igual(M.ajuste(sim), { precisa: true, minutos: 24 });
    delete sim.config.ajuste;
    igual(M.semana(sim, f, 0).minutos, 2520, 'indefinido = saida');
    igual(M.novaSim().config.ajuste, 'saida');
  });
  teste('ajuste: 08–19 não precisa; sem equipe não precisa', function () {
    var sim = mk({ uteis: ['08:00', '19:00'] }); M.gerar(sim);
    igual(M.ajuste(sim), { precisa: false, minutos: 0 });
    igual(M.ajuste(M.novaSim()), { precisa: false, minutos: 0 });
  });
  teste('ajuste: sábado nunca é estendido', function () {
    var base = { uteis: ['08:00', '18:00'], sab: ['08:00', '12:00'], funcs: [{ grupo: 'V' }, { grupo: 'V' }, { grupo: 'V' }] };
    [false, true].forEach(function (acordo) {
      var sim = mk(Object.assign({ acordo: acordo }, base)); sim.config.ajuste = 'saida'; M.gerar(sim);
      var n = 0;
      sim.funcionarios.forEach(function (f) {
        for (var w = 0; w < 4; w++) {
          if (f.escala.charAt(w * 7 + 5) !== 'T') continue;
          var s = M.semana(sim, f, w); n++;
          igual(s.turnos[5], { e: 480, si: null, ri: null, s: 720 }, 'sábado 08–12');
          igual(s.minutos, acordo ? 4 * 540 + 240 : 4 * 504 + 240, 'acordo=' + acordo);
        }
      });
      verdade(n > 0, 'sem sábado trabalhado');
      var v = M.validar(sim);
      igual(v.erros, 0, erros(v));
      if (acordo) verdade(sim.funcionarios.some(function (f) { return pend(v.porFunc[f.id], 'abaixo').length > 0; }), 'esperava abaixo');
    });
  });

  /* ---------- rodada 2: cobertura e folgas ---------- */
  function lojaGrupos(especs) {
    var funcs = [];
    especs.forEach(function (g) {
      for (var i = 0; i < g.n; i++) funcs.push({ grupo: g.nome, mulher: i < g.mulheres });
    });
    return funcs;
  }
  function regrasDomingo(sim) {
    sim.funcionarios.forEach(function (f) {
      var k = f.mulher ? 2 : 3, W = sim.config.semanas;
      for (var w = 0; w + k <= W; w++) {
        var tem = false;
        for (var i = w; i < w + k; i++) if (f.escala.charAt(i * 7 + 6) === 'F') tem = true;
        verdade(tem, f.nome + ' sem domingo de folga nas semanas ' + w + '..' + (w + k - 1) + ': ' + f.escala);
      }
    });
  }
  teste('cobertura: loja 7 dias com 3 grupos, pico sáb+dom, sem ruído', function () {
    var sim = mk({ uteis: ['08:00', '18:00'], sab: ['08:00', '18:00'], dom: ['08:00', '18:00'], semanas: 6,
      funcs: lojaGrupos([{ nome: 'Vendedor', n: 4, mulheres: 2 }, { nome: 'Caixa', n: 2, mulheres: 1 }, { nome: 'Estoquista', n: 2, mulheres: 1 }]) });
    sim.empresa.pico = [5, 6];
    M.gerar(sim);
    var v = M.validar(sim);
    igual(v.erros, 0, erros(v));
    igual(pend(v.geral, 'cobertura').length, 0, 'cobertura: ' + mostra(pend(v.geral, 'cobertura')));
    sim.funcionarios.forEach(function (f) {
      for (var w = 0; w < 6; w++) igual(folgasSem(f, w), 2, f.nome + ' semana ' + w);
      f.escala.split('F').forEach(function (seg) { verdade(seg.length <= 6, f.nome + ' com ' + seg.length + ' seguidos'); });
    });
    regrasDomingo(sim);
  });
  teste('cobertura: grupo de 1 pessoa não gera pendência', function () {
    var sim = mk({ uteis: ['08:00', '18:00'], sab: ['08:00', '18:00'], dom: ['08:00', '18:00'], funcs: [{}] });
    M.gerar(sim);
    igual(pend(M.validar(sim).geral, 'cobertura').length, 0);
  });
  teste('cobertura: uma pendência por grupo, com datas e base vazia', function () {
    var sim = mk({ uteis: ['08:00', '18:00'], funcs: [{ grupo: 'Caixa' }, { grupo: 'Caixa' }, { grupo: 'Outro' }], semanas: 1 });
    sim.funcionarios.forEach(function (f) { f.escala = 'FTTTTFF'; });
    sim.funcionarios[2].escala = 'TTTTTFF';
    var l = pend(M.validar(sim).geral, 'cobertura');
    igual(l.length, 1); igual(l[0].msg, 'Caixa sem ninguém em 1 dia (14/12)'); igual(l[0].base, ''); igual(l[0].idx, 0);
    sim.funcionarios.forEach(function (f) { f.escala = 'FFFFFFF'; });
    sim.funcionarios[2].escala = 'TTTTTFF';
    var m = pend(M.validar(sim).geral, 'cobertura')[0];
    igual(m.msg, 'Caixa sem ninguém em 5 dias (14/12, 15/12, 16/12, 17/12…)');
    var vazia = mk({ uteis: ['08:00', '18:00'], funcs: [{ grupo: 'Caixa' }, { grupo: 'Outro' }], semanas: 1 });
    vazia.funcionarios.forEach(function (f) { f.escala = 'FFFFFFF'; });
    var l2 = pend(M.validar(vazia).geral, 'cobertura');
    igual(l2.length, 1, 'só a pendência da empresa'); igual(l2[0].msg, 'Ninguém trabalhando em 5 dias (14/12, 15/12, 16/12, 17/12…)'); igual(l2[0].base, '');
  });
  teste('folgas: grupo de 2 (mulher + homem) nunca folga junto no domingo', function () {
    var sim = mk({ uteis: ['08:00', '18:00'], sab: ['08:00', '18:00'], dom: ['08:00', '18:00'], semanas: 6,
      funcs: [{ grupo: 'G', mulher: false }, { grupo: 'G', mulher: true }] });
    M.gerar(sim);
    for (var w = 0; w < 6; w++) {
      verdade(!(sim.funcionarios[0].escala.charAt(w * 7 + 6) === 'F' && sim.funcionarios[1].escala.charAt(w * 7 + 6) === 'F'), 'ambos folgam no domingo da semana ' + w);
    }
    regrasDomingo(sim);
  });
  teste('folgas: grupo de 2 homens no comércio nunca no mesmo domingo', function () {
    var sim = mk({ uteis: ['08:00', '18:00'], sab: ['08:00', '18:00'], dom: ['08:00', '18:00'], semanas: 6, funcs: [{ grupo: 'G' }, { grupo: 'G' }] });
    M.gerar(sim);
    for (var w = 0; w < 6; w++) {
      verdade(!(sim.funcionarios[0].escala.charAt(w * 7 + 6) === 'F' && sim.funcionarios[1].escala.charAt(w * 7 + 6) === 'F'), 'ambos folgam no domingo da semana ' + w);
    }
    regrasDomingo(sim);
    igual(M.validar(sim).erros, 0);
  });
  teste('folgas: grupo de 2 seg–sáb nunca folga junto em dia aberto', function () {
    var sim = mk({ uteis: ['08:00', '18:00'], sab: ['08:00', '18:00'], funcs: [{ grupo: 'G' }, { grupo: 'G' }] });
    M.gerar(sim);
    for (var i = 0; i < 28; i++) {
      if (i % 7 === 6) continue;
      verdade(!(sim.funcionarios[0].escala.charAt(i) === 'F' && sim.funcionarios[1].escala.charAt(i) === 'F'), 'ambos folgam no dia ' + i + ': ' + sim.funcionarios[0].escala + ' / ' + sim.funcionarios[1].escala);
    }
    igual(pend(M.validar(sim).geral, 'cobertura').length, 0);
  });


  /* ---------- rodada 3: robustez (fuzz determinístico, extremos, desempenho) ---------- */
  var SEG = Escala.seguranca;
  function prng(seed) {
    return function () {
      seed = (seed + 0x6D2B79F5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function numerosFinitos(o, caminho, ruins) {
    if (typeof o === 'number') { if (!isFinite(o)) ruins.push(caminho + '=' + o); }
    else if (o && typeof o === 'object') Object.keys(o).forEach(function (k) { numerosFinitos(o[k], caminho + '.' + k, ruins); });
  }
  // Roda todo o motor sobre uma sim já saneada; lança se algo estiver incoerente.
  function bateria(sim, comGerar) {
    if (comGerar) M.gerar(sim);
    var W = sim.config.semanas;
    M.datas(sim); M.limites(sim);
    sim.funcionarios.forEach(function (f, fi) {
      M.metaSemanal(sim, f);
      for (var w = 0; w < W; w++) {
        var s = M.semana(sim, f, w);
        if (!(s.minutos >= 0) || s.turnos.length !== 7) throw new Error('semana incoerente');
      }
      if (fi < 5) { M.turnoDoDia(sim, f, 0); M.turnoDoDia(sim, f, 7 * W - 1); }
    });
    var v = M.validar(sim), n = { erro: 0, aviso: 0 };
    Object.keys(v.porFunc).forEach(function (id) { v.porFunc[id].forEach(function (p) { if (n[p.nivel] !== undefined) n[p.nivel]++; }); });
    v.geral.forEach(function (p) { if (n[p.nivel] !== undefined) n[p.nivel]++; });
    if (v.erros !== n.erro || v.avisos !== n.aviso || v.ok !== (n.erro === 0)) throw new Error('contagens de validar incoerentes');
    var r = M.resumo(sim), ruins = [];
    numerosFinitos(r, 'resumo', ruins);
    if (ruins.length) throw new Error('número inválido: ' + ruins.slice(0, 3).join(', '));
    if (sim.funcionarios.length <= 12) { M.sugestao40(sim); M.ajuste(sim); }
    return v;
  }
  function turnoAleatorio(r) {
    var e = Math.floor(r() * 1440), s = e + 1 + Math.floor(r() * 1440), t = { e: e, si: null, ri: null, s: s };
    if (s - e >= 4 && r() < 0.5) {
      t.si = e + 1 + Math.floor(r() * (s - e - 2));
      t.ri = t.si + 1 + Math.floor(r() * (s - t.si - 1));
    }
    return t;
  }
  function simAleatoria(r, i) {
    var ri = function (a, b) { return a + Math.floor(r() * (b - a + 1)); };
    var tipo = i % 8, fun = [], d, k;
    for (d = 0; d < 7; d++) {
      if (tipo === 0) fun.push({ aberto: false, abre: 480, fecha: 1080 });
      else if (tipo === 1) fun.push({ aberto: true, abre: 0, fecha: 1440 });
      else { var ab = ri(0, 1300); fun.push({ aberto: r() < 0.75, abre: ab, fecha: Math.min(1440, ab + ri(1, 1000)) }); }
    }
    var manual = r() < 0.35, comFixos = false, comTravas = false, semanas = ri(4, 8);
    var nF = i % 40 === 0 ? 40 : ri(0, 8), funcs = [];
    for (k = 0; k < nF; k++) {
      var f = { id: 'f' + k, nome: 'P' + k, grupo: ['A', 'B', 'a ', ''][ri(0, 3)], cargo: 'C', salario: r() < 0.7 ? ri(0, 9000) : 0,
        mulher: r() < 0.3, menor: r() < 0.1, atual: [], fixos: {}, travas: {}, folgaPref: [], escala: '' };
      for (d = 0; d < 7; d++) f.atual.push(r() < 0.25 ? null : (r() < 0.6 ? { e: 480, si: 720, ri: 840, s: 1080 } : turnoAleatorio(r)));
      if (r() < 0.15) f.atual = [null, null, null, null, null, null, null];
      f.base = r() < 0.2 ? { e: ri(1000, 1439), si: null, ri: null } : (r() < 0.3 ? { e: ri(0, 1439), si: 1440, ri: 1500 } : { e: ri(0, 900), si: null, ri: null });
      if (r() < 0.5) f.base = { e: 480, si: 720, ri: 840 };
      if (manual || r() < 0.15) for (d = 0; d < 7; d++) if (r() < 0.6) { f.fixos[d] = turnoAleatorio(r); comFixos = true; }
      if (r() < 0.2) for (d = 0; d < 4; d++) { f.travas[ri(0, 7 * semanas - 1)] = r() < 0.5 ? 'T' : 'F'; comTravas = true; }
      if (r() < 0.2) f.folgaPref = [ri(0, 6), ri(0, 6)];
      if (manual) { for (d = 0; d < 7 * semanas; d++) f.escala += r() < 0.7 ? 'T' : 'F'; }
      funcs.push(f);
    }
    var raw = { empresa: { nome: 'E' + i, ramo: ['comercio', 'servicos', 'industria', 'saude'][ri(0, 3)], funcionamento: fun, pico: r() < 0.3 ? [ri(0, 6)] : [] },
      config: { horas: r() < 0.5 ? 42 : 40, inicio: r() < 0.5 ? '2026-12-14' : '2027-12-13', semanas: semanas, folgas: r() < 0.5 ? 'fixa' : 'rodizio',
        acordoColetivo: r() < 0.3, ajuste: ['saida', 'intervalo', 'entrada', 'nenhum'][ri(0, 3)], modo: manual ? 'manual' : 'auto' },
      funcionarios: funcs };
    return { raw: raw, limpoAuto: !manual && !comFixos && !comTravas };
  }

  teste('fuzz: 300 sims sem exceção, contagens coerentes, sem NaN, 2 folgas por semana', function () {
    var r = prng(20261211), falhas = [], checadas = 0;
    for (var i = 0; i < 300; i++) {
      var g = simAleatoria(r, i), sim = SEG.limpar(g.raw);
      if (!sim) { falhas.push(i + ': limpar devolveu null'); continue; }
      try {
        bateria(sim, sim.config.modo === 'auto');
        if (g.limpoAuto) {
          checadas++;
          sim.funcionarios.forEach(function (f) {
            for (var w = 0; w < sim.config.semanas; w++) {
              if (folgasSem(f, w) < 2) throw new Error('menos de 2 folgas: ' + f.escala);
            }
          });
        }
      } catch (e) { falhas.push(i + ': ' + e.message); }
    }
    igual(falhas.slice(0, 5), [], 'falhas em ' + falhas.length + ' sims');
    verdade(checadas > 50, 'poucas sims auto verificadas: ' + checadas);
  });

  teste('extremos: combinações limite aceitas por limpar', function () {
    var casos = [];
    function sim(o) { return SEG.limpar(o); }
    casos.push([sim({ funcionarios: [] }), true]);
    var tres = []; for (var i = 0; i < 300; i++) tres.push({ nome: 'P' + i, grupo: i % 2 ? 'A' : 'B' });
    casos.push([sim({ config: { semanas: 8 }, funcionarios: tres }), true]);
    var fechados = []; for (i = 0; i < 7; i++) fechados.push({ aberto: false, abre: 480, fecha: 1080 });
    casos.push([sim({ empresa: { funcionamento: fechados }, funcionarios: [{}, {}] }), true]);
    var tudo = []; for (i = 0; i < 7; i++) tudo.push({ aberto: true, abre: 0, fecha: 1440 });
    casos.push([sim({ empresa: { funcionamento: tudo }, funcionarios: [{}, {}, { mulher: true }] }), true]);
    casos.push([sim({ empresa: { funcionamento: tudo }, config: { semanas: 8 }, funcionarios: [{ atual: [] }, { atual: [null, null, null, null, null, null, null] }] }), true]);
    casos.push([sim({ funcionarios: [{ base: { e: 1439 } }, { base: { e: 1439, si: null, ri: null }, menor: true }] }), true]);
    var fx = {}, t = { e: 1380, si: null, ri: null, s: 1500 }; for (i = 0; i < 7; i++) fx[i] = t;
    casos.push([sim({ config: { modo: 'manual', semanas: 4 }, funcionarios: [{ fixos: fx, escala: repete('T', 28) }, { fixos: fx, escala: '' }] }), false]);
    casos.push([sim({ config: { modo: 'manual', semanas: 8, acordoColetivo: true }, funcionarios: [{ fixos: fx, escala: repete('TFTTTTT', 8), menor: true }] }), false]);
    casos.forEach(function (c, k) {
      verdade(c[0], 'caso ' + k + ' nulo');
      [4, 8].forEach(function (W) {
        if (k > 0 && c[0].config.semanas !== W && k > 3) return;
        bateria(JSON.parse(JSON.stringify(c[0])), c[1]);
      });
    });
  });

  var t0 = performance.now();
  var grande = SEG.limpar({ config: { semanas: 8 }, empresa: { funcionamento: [1, 2, 3, 4, 5, 6, 7].map(function () { return { aberto: true, abre: 480, fecha: 1080 }; }) },
    funcionarios: rep300() });
  function rep300() { var a = []; for (var i = 0; i < 300; i++) a.push({ nome: 'P' + i, grupo: ['Vendas', 'Caixa', 'Estoque'][i % 3], mulher: i % 4 === 0, salario: 2000 }); return a; }
  M.gerar(grande); var vg = M.validar(grande); M.resumo(grande);
  var ms = Math.round(performance.now() - t0);
  teste('desempenho: gerar + validar + resumo com 300 funcionários e 8 semanas (' + ms + ' ms)', function () {
    verdade(ms < 15000, 'lento: ' + ms + ' ms');
    igual(grande.funcionarios.length, 300);
    grande.funcionarios.forEach(function (f) { for (var w = 0; w < 8; w++) if (folgasSem(f, w) !== 2) throw new Error('folgas ' + f.nome + ' semana ' + w); });
    igual(vg.erros, 0, erros(vg).slice(0, 300));
  });


  /* ---------- rodada 4: equilíbrio entre grupos, mensagens ---------- */
  function escalaTxt(sim) {
    return sim.funcionarios.map(function (f) {
      return f.escala.replace(/(.{7})/g, '$1 ') + ' ' + f.nome;
    }).join('\n');
  }
  function trabalhandoPorDia(sim) {
    var N = 7 * sim.config.semanas, c = [];
    for (var i = 0; i < N; i++) c.push(sim.funcionarios.filter(function (f) { return f.escala.charAt(i) === 'T'; }).length);
    return c;
  }
  var CARGOS4 = ['Vendedor', 'Operador de Caixa', 'Repositor', 'Gerente'];
  function cenario4Grupos() {
    return mk({ uteis: ['08:00', '18:00'], sab: ['08:00', '12:00'], semanas: 4, funcs: CARGOS4.map(function (c) { return { cargo: c }; }) });
  }
  teste('equilíbrio: 4 cargos diferentes, seg–sáb: ninguém fica sem sábado coberto', function () {
    var sim = cenario4Grupos(); M.gerar(sim);
    var cob = trabalhandoPorDia(sim), v = M.validar(sim), sabFolga = 0, pessoasSab = 0, ate = 0;
    for (var i = 0; i < 28; i++) if (i % 7 !== 6) verdade(cob[i] >= 2, 'dia ' + i + ' com ' + cob[i] + ' pessoas\n' + escalaTxt(sim));
    sim.funcionarios.forEach(function (f) {
      for (var w = 0; w < 4; w++) igual(folgasSem(f, w), 2, f.nome + ' semana ' + w);
      for (w = 0; w < 4; w++) if (f.escala.charAt(w * 7 + 5) === 'F') { sabFolga++; if (f.escala.charAt(w * 7 + 5) === 'F') ate++; }
      verdade(ate <= 3, f.nome + ' folga todos os sábados');
      if (ate > 0) pessoasSab++;
      ate = 0;
    });
    verdade(sabFolga >= 3 && pessoasSab >= 3, 'folgas de sábado mal distribuídas: ' + sabFolga + ' em ' + pessoasSab + ' pessoas\n' + escalaTxt(sim));
    igual(v.erros, 0, erros(v));
    igual(pend(v.geral, 'cobertura').length, 0);
  });
  teste('equilíbrio: 7 pessoas com 7 cargos, cobertura mínima 5', function () {
    var sim = mk({ uteis: ['08:00', '18:00'], sab: ['08:00', '12:00'], semanas: 4,
      funcs: [1, 2, 3, 4, 5, 6, 7].map(function (n) { return { cargo: 'Cargo' + n }; }) });
    M.gerar(sim);
    var cob = trabalhandoPorDia(sim);
    for (var i = 0; i < 28; i++) if (i % 7 !== 6) verdade(cob[i] >= (i % 7 === 5 ? 4 : 5), 'dia ' + i + ' com ' + cob[i] + '\n' + escalaTxt(sim));  // sábado (dia curto): mínimo 4
    igual(M.validar(sim).erros, 0);
  });
  teste('equilíbrio: 2 cargos diferentes seg–sáb nunca folgam juntos', function () {
    var sim = mk({ uteis: ['08:00', '18:00'], sab: ['08:00', '18:00'], funcs: [{ cargo: 'A' }, { cargo: 'B' }] });
    M.gerar(sim);
    var cob = trabalhandoPorDia(sim);
    for (var i = 0; i < 28; i++) if (i % 7 !== 6) verdade(cob[i] >= 1, 'dia ' + i + ' vazio\n' + escalaTxt(sim));
  });
  teste('equilíbrio: 7 dias, 3 grupos de 1, comércio, 6 semanas', function () {
    var sim = mk({ uteis: ['08:00', '18:00'], sab: ['08:00', '18:00'], dom: ['08:00', '18:00'], semanas: 6,
      funcs: [{ cargo: 'A' }, { cargo: 'B' }, { cargo: 'C', mulher: true }] });
    M.gerar(sim);
    trabalhandoPorDia(sim).forEach(function (n, i) { verdade(n >= 1, 'dia ' + i + ' vazio\n' + escalaTxt(sim)); });
    regrasDomingo(sim);
    var v = M.validar(sim);
    igual(v.erros, 0, erros(v)); igual(pend(v.geral, 'cobertura').length, 0, 'sem aviso de cobertura');
  });
  teste('mensagens para leigo', function () {
    var sim = mk({ uteis: ['06:00', '23:30'], funcs: [{ fixos: { 0: { e: 480, si: 720, ri: 840, s: 1140 } } }], semanas: 4 });
    var f = sim.funcionarios[0];
    f.escala = 'TTTTTFF' + 'TFTTTFF' + 'TTTTTFF' + 'TTTTTFF';
    var l = M.validar(sim).porFunc[f.id], m = function (r) { return pend(l, r).map(function (p) { return p.msg; }); };
    igual(m('diario')[0], 'Dia de 9h: o máximo é 8h24; até 10h só com acordo de compensação (individual escrito ou coletivo)');
    f.escala = 'TTTTTFF' + 'TFFFFFF' + 'TTTTTFF' + 'TTTTTFF'; igual(pend(M.validar(sim).porFunc[f.id], 'folgas').length, 0);
    f.escala = 'TTTTTTF' + 'TTTTTTT' + 'TTTTTFF' + 'TTTTTFF';
    var l2 = M.validar(sim).porFunc[f.id];
    igual(pend(l2, 'folgas').map(function (p) { return p.msg; }), ['Só 1 folga na semana 1 (mínimo 2)', 'Nenhuma folga na semana 2 (mínimo 2)']);
    verdade(pend(l2, 'consecutivos').map(function (p) { return p.msg; })[0].indexOf('dias seguidos de trabalho (máximo 6)') > 0, 'consecutivos');
    var ni = mk({ uteis: ['06:00', '23:30'], funcs: [{ fixos: { 0: { e: 1320, si: null, ri: null, s: 1740 } } }], acordo: true });
    ni.funcionarios[0].escala = 'TFFFFFF' + repete('FFFFFFF', 3);
    igual(pend(M.validar(ni).porFunc[ni.funcionarios[0].id], 'noturno')[0].msg, 'Trabalho à noite (22h–5h): adicional de 20%');
    var tr = mk({ uteis: ['08:00', '19:00'] }); M.gerar(tr);
    igual(pend(M.validar(tr).geral, 'liminar')[0].msg, 'Dias de até 8h24 sem acordo de compensação: permitido pelo STF até 15/12/2027');
    var fe = pend(M.validar(tr).porFunc[tr.funcionarios[0].id], 'feriado')[0].msg;
    igual(fe, 'Trabalha no feriado de Natal (25/12): no comércio só com autorização da convenção coletiva');
    igual(M.presets.map(function (p) { return p.nome; }), ['Seg a sex 8h + sábado 4h (44h)', 'Seg a sáb 7h20 (44h)', 'Seg a sex 8h48 (44h)', 'Seg a sex 8h (40h)']);
  });
  teste('cenário dos 4 cargos: imprime a escala', function () {
    var sim = cenario4Grupos(); M.gerar(sim);
    linhas.push('# escala 4 cargos (seg–sáb, 4 semanas):\n# ' + escalaTxt(sim).split('\n').join('\n# '));
  });


  /* ---------- rodada 5: dia curto e mínimo de pessoas ---------- */
  function sabado4(minimoSab, travas) {
    var sim = mk({ uteis: ['08:00', '18:00'], sab: ['08:00', '12:00'], semanas: 4,
      funcs: CARGOS4.map(function (c, i) { return { cargo: c, travas: travas && travas[i] ? travas[i] : {} }; }) });
    if (minimoSab != null) sim.empresa.minimo[5] = minimoSab;
    M.gerar(sim);
    return sim;
  }
  function sabadosTrabalhados(sim) {
    return sim.funcionarios.map(function (f) { var n = 0; for (var w = 0; w < 4; w++) if (f.escala.charAt(w * 7 + 5) === 'T') n++; return n; });
  }
  function porSabado(sim) { var r = []; for (var w = 0; w < 4; w++) r.push(trabalhandoPorDia(sim)[w * 7 + 5]); return r; }
  function semAvisoNemErro(sim, rot) {
    var v = M.validar(sim), todos = v.geral.slice();
    Object.keys(v.porFunc).forEach(function (id) { v.porFunc[id].forEach(function (p) { if (p.nivel !== 'info') todos.push(p); });
    todos = todos.filter(function (p) { return p.regra !== 'liminar' && p.regra !== 'feriado'; }); });
    igual(todos.map(function (p) { return p.regra + ':' + p.msg; }), [], (rot || '') + ' pendências');
  }
  teste('diasCurtos e minimoDia', function () {
    var sim = mk({ uteis: ['08:00', '18:00'], sab: ['08:00', '12:00'], funcs: [{}, {}, {}, {}, {}] });
    igual(M.diasCurtos(sim), [5]);
    igual([0, 4, 5, 6].map(function (d) { return M.minimoDia(sim, d); }), [1, 1, 3, 0], 'ceil(5/2)=3 no sábado, 0 no dia fechado');
    sim.empresa.minimo[5] = 1; sim.empresa.minimo[0] = 4;
    igual([0, 5].map(function (d) { return M.minimoDia(sim, d); }), [4, 1]);
    var um = mk({ uteis: ['08:00', '18:00'], sab: ['08:00', '12:00'], funcs: [{}] });
    igual(M.minimoDia(um, 5), 0); igual(M.minimoDia(um, 0), 0);
    var sete = mk({ uteis: ['08:00', '18:00'], sab: ['08:00', '18:00'], dom: ['08:00', '18:00'], funcs: [{}, {}] });
    igual(M.diasCurtos(sete), []); igual(M.minimoDia(sete, 6), 1);
    igual(M.novaSim().empresa.minimo, [null, null, null, null, null, null, null]);
    igual(M.diasCurtos(M.novaSim()), [5]);
  });
  teste('dia curto: mínimo padrão (2 de 4) — duplas se alternam no sábado', function () {
    var sim = sabado4(null);
    igual(porSabado(sim), [2, 2, 2, 2], escalaTxt(sim));
    igual(sabadosTrabalhados(sim), [2, 2, 2, 2], escalaTxt(sim));
    var cob = trabalhandoPorDia(sim);
    for (var i = 0; i < 28; i++) if (i % 7 < 5) verdade(cob[i] >= 3, 'dia útil ' + i + ' com ' + cob[i] + '\n' + escalaTxt(sim));
    sim.funcionarios.forEach(function (f) { for (var w = 0; w < 4; w++) igual(folgasSem(f, w), 2); });
    verdade(M.resumo(sim).total.propostaMin >= 9540, 'total ' + M.resumo(sim).total.propostaMin);
    semAvisoNemErro(sim, 'padrão');
    linhas.push('# escala padrão (4 pessoas, sáb curto, mínimo 2):\n# ' + escalaTxt(sim).split('\n').join('\n# '));
  });
  teste('dia curto: mínimo 1 no sábado', function () {
    var sim = sabado4(1);
    igual(porSabado(sim), [1, 1, 1, 1], escalaTxt(sim));
    igual(sabadosTrabalhados(sim), [1, 1, 1, 1], escalaTxt(sim));
    verdade(M.resumo(sim).total.propostaMin >= 9780, 'total ' + M.resumo(sim).total.propostaMin);
    semAvisoNemErro(sim, 'min 1');
  });
  teste('dia curto: mínimo 4 no sábado (todos trabalham)', function () {
    var sim = sabado4(4);
    igual(porSabado(sim), [4, 4, 4, 4]); igual(sabadosTrabalhados(sim), [4, 4, 4, 4]);
    var cob = trabalhandoPorDia(sim);
    for (var i = 0; i < 28; i++) if (i % 7 < 5) verdade(cob[i] >= 3, 'dia útil ' + i + ' com ' + cob[i]);
    semAvisoNemErro(sim, 'min 4');
  });
  teste('dia curto: mínimo 3 (cada um folga 1 sábado) e aviso quando inevitável', function () {
    var sim = sabado4(3);
    igual(porSabado(sim), [3, 3, 3, 3]);
    igual(sabadosTrabalhados(sim), [3, 3, 3, 3], escalaTxt(sim));
    semAvisoNemErro(sim, 'min 3');
    // duas pessoas travadas de folga no mesmo sábado (semana 2): só 2 trabalham, mínimo 3
    var t = sabado4(3, { 0: { 12: 'F' }, 1: { 12: 'F' } });
    igual(t.funcionarios[0].escala.charAt(12), 'F'); igual(t.funcionarios[1].escala.charAt(12), 'F');
    var av = pend(M.validar(t).geral, 'cobertura', 'aviso');
    igual(av.length, 1, escalaTxt(t)); igual(av[0].msg, 'Sáb 26/12 com 2 pessoas (mínimo 3)');
  });
  teste('dia curto: 8 pessoas em 3 grupos (4/2/2)', function () {
    var funcs = [];
    [['V', 4], ['C', 2], ['E', 2]].forEach(function (g) { for (var i = 0; i < g[1]; i++) funcs.push({ grupo: g[0], cargo: g[0] }); });
    var sim = mk({ uteis: ['08:00', '18:00'], sab: ['08:00', '12:00'], semanas: 4, funcs: funcs });
    M.gerar(sim);
    var cob = trabalhandoPorDia(sim);
    for (var w = 0; w < 4; w++) igual(cob[w * 7 + 5], 4, 'sábado da semana ' + w + '\n' + escalaTxt(sim));
    var v = M.validar(sim);
    igual(v.erros, 0, erros(v)); igual(pend(v.geral, 'cobertura').length, 0, mostra(v.geral));
    ['C', 'E'].forEach(function (g) {
      var ms = sim.funcionarios.filter(function (f) { return f.grupo === g; });
      for (var i = 0; i < 28; i++) if (i % 7 !== 6) verdade(ms.some(function (f) { return f.escala.charAt(i) === 'T'; }), 'grupo ' + g + ' vazio no dia ' + i);
    });
  });


  /* ---------- rodada 6: matriz de conformidade (independente do validar) ---------- */
  var LEI = Escala.leis;
  function conferir(sim) {
    var out = [], lim = M.limites(sim), W = sim.config.semanas, N = 7 * W, fn = sim.empresa.funcionamento;
    var modo = sim.config.ajuste || 'saida', aj = M.ajuste(sim);
    sim.funcionarios.forEach(function (f) {
      var tn = [], i, w;
      for (w = 0; w < W; w++) {
        var sm = M.semana(sim, f, w), folgas = 0;
        sm.turnos.forEach(function (t, d) { tn.push(t); if (f.escala.charAt(w * 7 + d) !== 'T') folgas++; });
        if (folgas < 2) out.push(f.nome + ' sem ' + (w + 1) + ': só ' + folgas + ' folga(s) [a]');
        if (sm.minutos > lim.semanal) out.push(f.nome + ' sem ' + (w + 1) + ': ' + sm.minutos + ' acima do limite [c]');
        if (sm.minutos > M.metaSemanal(sim, f)) out.push(f.nome + ' sem ' + (w + 1) + ': acima da meta [c]');
      }
      for (i = 0; i < N; i++) {
        var t = tn[i], trab = f.escala.charAt(i) === 'T';
        if (M.feriadoFechado(sim, i) ? (t || false) : trab !== !!t) out.push(f.nome + ' dia ' + i + ': escala x turno inconsistentes [a]');
        if (!t) continue;
        var dia = fn[i % 7];
        if (!dia.aberto) out.push(f.nome + ' dia ' + i + ': turno em dia fechado [h]');
        else {
          if (t.s - dia.fecha > (modo === 'saida' ? aj.minutos : 0)) out.push(f.nome + ' dia ' + i + ': sai ' + t.s + ' após o fecha ' + dia.fecha + ' [h]');
          if (dia.abre - t.e > (modo === 'entrada' ? aj.minutos : 0)) out.push(f.nome + ' dia ' + i + ': entra ' + t.e + ' antes do abre ' + dia.abre + ' [h]');
        }
        var mt = M.minutosTurno(t), gap = (t.si != null && t.ri != null) ? t.ri - t.si : 0;
        if (mt.computado > lim.diario) out.push(f.nome + ' dia ' + i + ': ' + mt.computado + ' acima do limite diário [d]');
        if (f.menor && (mt.computado > 480 || mt.noturno > 0)) out.push(f.nome + ' dia ' + i + ': menor fora da regra [d]');
        if (mt.relogio > LEI.intervalo.longo.acima && (gap < LEI.intervalo.longo.min || gap > LEI.intervalo.longo.max)) out.push(f.nome + ' dia ' + i + ': intervalo ' + gap + ' com ' + mt.relogio + ' [e]');
        if (mt.relogio > LEI.intervalo.curto.acima && mt.relogio <= LEI.intervalo.longo.acima && gap < LEI.intervalo.curto.min) out.push(f.nome + ' dia ' + i + ': sem intervalo de 15 min [e]');
        if (i + 1 < N && tn[i + 1] && tn[i + 1].e + 1440 - t.s < LEI.interjornada) out.push(f.nome + ' dia ' + i + ': interjornada curta [e]');
      }
      // folgas: 24h corridas livres cada; folga isolada com 35h
      for (i = 0; i < N; i++) {
        if (tn[i] || (i > 0 && !tn[i - 1] )) continue;
        var a = i, b = i;
        while (b + 1 < N && !tn[b + 1]) b++;
        if (a > 0 && b + 1 < N) {
          var livre = (b + 1) * 1440 + tn[b + 1].e - ((a - 1) * 1440 + tn[a - 1].s), r = b - a + 1;
          if (livre < 1440 * r) out.push(f.nome + ' dias ' + a + '-' + b + ': folga sem 24h livres [b]');
          if (livre < 1440 * r + LEI.interjornada) out.push(f.nome + ' dias ' + a + '-' + b + ': descanso de ' + livre + ' min com ' + r + ' folga(s) [e]');
        }
      }
      var run = 0;
      for (i = 0; i < N; i++) {
        run = tn[i] ? run + 1 : 0;
        if (run > LEI.maxConsecutivos) { out.push(f.nome + ' dia ' + i + ': ' + run + ' dias seguidos [f]'); break; }
      }
      var k = f.mulher ? LEI.domingo.mulher : (sim.empresa.ramo === 'comercio' ? LEI.domingo.comercio : LEI.domingo.geral);
      if (fn[6].aberto) {
        for (w = 0; w + k <= W; w++) {
          var tem = false;
          for (i = w; i < w + k; i++) if (f.escala.charAt(i * 7 + 6) !== 'T') tem = true;
          if (!tem) { out.push(f.nome + ' sem domingo de folga nas semanas ' + w + '..' + (w + k - 1) + ' [g]'); break; }
        }
      }
    });
    var v = M.validar(sim);
    if (v.erros !== 0) out.push('validar: ' + erros(v).slice(0, 200) + ' [i]');
    return out;
  }

  var J = [480, 1080], FUNC = {
    'seg-sex': [J, J, J, J, J, null, null],
    'sab-12h': [J, J, J, J, J, [480, 720], null],
    'sab-13h': [J, J, J, J, J, [480, 780], null],
    'sab-14h': [J, J, J, J, J, [480, 840], null],
    'sab-integral': [J, J, J, J, J, J, null],
    'seg-dom': [J, J, J, J, J, J, J],
    'sab-dom-curtos': [J, J, J, J, J, [480, 720], [480, 720]],
    'so-dom-curto': [J, J, J, J, J, J, [480, 720]],
    'ter-dom': [null, J, J, J, J, J, J],
    'qua-dom': [null, null, J, J, J, J, J],
    'sex-dom-sem-sab': [J, J, J, J, J, null, J],
    '4-dias': [J, J, J, J, null, null, null],
    '3-dias': [J, J, J, null, null, null, null],
    'noturno-18-02': rep7([1080, 1560]),
    'expediente-07-22': rep7([420, 1320]),
    'curto-08-14': rep7([480, 840])
  };
  function rep7(x) { return [x, x, x, x, x, x, x]; }
  var NOMES_FUNC = Object.keys(FUNC);
  var EQUIPES = ['1', '2', '3-cargos', '5-grupo', '12-em-3-grupos'];
  var PRESETS = ['s44sab4', 's44x6', 's44x5', 's40x5'];
  var RAMOS = ['comercio', 'servicos', 'alimentacao', 'saude', 'industria'];

  function montarEquipe(tipo, noturno) {
    var fs = [], i;
    if (tipo === '1') fs = [{}];
    else if (tipo === '2') fs = [{ grupo: 'A' }, { grupo: 'A' }];
    else if (tipo === '3-cargos') fs = [{ cargo: 'X' }, { cargo: 'Y' }, { cargo: 'Z' }];
    else if (tipo === '5-grupo') for (i = 0; i < 5; i++) fs.push({ grupo: 'G', mulher: i === 1 });
    else for (i = 0; i < 12; i++) fs.push({ grupo: i < 5 ? 'A' : i < 9 ? 'B' : 'C', mulher: i === 1 || i === 2 || i === 6, menor: i === 11 && !noturno });
    return fs;
  }

  function montarMatriz(n) {
    var r = prng(777), out = [], i;
    for (i = 0; i < n; i++) {
      var fnome = NOMES_FUNC[i % NOMES_FUNC.length], eq = EQUIPES[Math.floor(i / NOMES_FUNC.length) % EQUIPES.length];
      var pick = function (a) { return a[Math.floor(r() * a.length)]; };
      out.push({ func: fnome, equipe: eq, ramo: pick(RAMOS), horas: pick([42, 40]), acordo: pick([false, true]), folgas: pick(['rodizio', 'fixa']),
        preset: pick(PRESETS), minimo: pick(['null', '1', 'todos']), ajuste: pick(['saida', 'nenhum']), semanas: pick([4, 6, 8]) });
    }
    return out;
  }
  function simDaCombinacao(c) {
    var sim = M.novaSim(), noturno = c.func === 'noturno-18-02';
    sim.empresa.funcionamento = FUNC[c.func].map(function (j) { return j ? { aberto: true, abre: j[0], fecha: j[1] } : { aberto: false, abre: 480, fecha: 1080 }; });
    sim.empresa.ramo = c.ramo; sim.empresa.feriados = c.semanas % 2 === 0 ? 'abre' : 'fecha';   // os dois valores na matriz
    sim.config.horas = c.horas; sim.config.acordoColetivo = c.acordo; sim.config.folgas = c.folgas;
    sim.config.ajuste = c.ajuste; sim.config.semanas = c.semanas;
    var pre = M.presets.filter(function (p) { return p.id === c.preset; })[0];
    sim.funcionarios = montarEquipe(c.equipe, noturno).map(function (p, i) {
      var q = { nome: 'P' + (i + 1), atual: pre.dias.map(function (t) { return t ? { e: t.e, si: t.si, ri: t.ri, s: t.s } : null; }), salario: 2000 };
      Object.keys(p).forEach(function (k) { q[k] = p[k]; });
      var f = M.novoFunc(q);
      if (noturno) f.base = { e: 1080, si: 1320, ri: 1380 };
      return f;
    });
    var curtos = M.diasCurtos(sim);
    if (curtos.length && c.minimo !== 'null') sim.empresa.minimo[curtos[0]] = c.minimo === '1' ? 1 : sim.funcionarios.length;
    return SEG.limpar(sim) && sim;
  }
  var tM0 = performance.now(), MATRIZ = montarMatriz(780), falhasMatriz = [], contagem = {};
  MATRIZ.forEach(function (c) {
    ['func', 'equipe', 'ramo', 'horas', 'acordo', 'folgas', 'preset', 'minimo', 'ajuste', 'semanas'].forEach(function (e) {
      var k = e + '=' + c[e]; contagem[k] = (contagem[k] || 0) + 1;
    });
    var sim = simDaCombinacao(c);
    try {
      M.gerar(sim);
      var f = conferir(sim);
      if (f.length) falhasMatriz.push(JSON.stringify(c) + '\n   ' + f.slice(0, 3).join('\n   ') + '\n   ' + sim.funcionarios.slice(0, 3).map(function (x) { return x.escala; }).join(' / '));
    } catch (e) { falhasMatriz.push(JSON.stringify(c) + ' EXCEÇÃO ' + e.message); }
  });
  var msMatriz = Math.round(performance.now() - tM0);
  teste('matriz: ' + MATRIZ.length + ' combinações em conformidade (' + msMatriz + ' ms)', function () {
    var poucos = Object.keys(contagem).filter(function (k) { return contagem[k] < 20; });
    igual(poucos, [], 'valores de eixo com menos de 20 ocorrências');
    var pares = {}; MATRIZ.forEach(function (c) { pares[c.func + '|' + c.equipe] = 1; });
    igual(Object.keys(pares).length, NOMES_FUNC.length * EQUIPES.length, 'pares funcionamento × equipe');
    igual(falhasMatriz.length, 0, falhasMatriz.length + ' combinações falharam:\n' + falhasMatriz.slice(0, 4).join('\n'));
  });


  /* ---------- rodada 6: comportamento por tipo de abertura ---------- */
  function simAbertura(dias, nFunc, extra) {
    extra = extra || {};
    var o = { uteis: ['08:00', '18:00'], semanas: extra.semanas || 4, ramo: extra.ramo, funcs: [] };
    for (var i = 0; i < nFunc; i++) o.funcs.push({ cargo: 'Cargo' + i, mulher: !!(extra.mulheres && extra.mulheres.indexOf(i) >= 0) });
    var sim = mk(o);
    sim.empresa.funcionamento = dias.map(function (j) { return j ? { aberto: true, abre: M.hm(j[0]), fecha: M.hm(j[1]) } : fechado(); });
    if (extra.pico) sim.empresa.pico = extra.pico;
    return sim;
  }
  var DU = ['08:00', '18:00'];
  function diasFolga(f, w) { var r = []; for (var d = 0; d < 7; d++) if (f.escala.charAt(w * 7 + d) !== 'T') r.push(d); return r; }

  teste('abertura: fecha sábado e domingo → os 2 descansos são sábado e domingo, 5 × 8h24', function () {
    var sim = simAbertura([DU, DU, DU, DU, DU, null, null], 4); M.gerar(sim);
    sim.funcionarios.forEach(function (f) {
      for (var w = 0; w < 4; w++) {
        igual(diasFolga(f, w), [5, 6], f.nome + ' semana ' + w);
        var sm = M.semana(sim, f, w);
        igual(sm.minutos, 2520); for (var d = 0; d < 5; d++) igual(M.minutosTurno(sm.turnos[d]).computado, 504);
      }
    });
    igual(conferir(sim), []);
  });
  teste('abertura: sábado curto → descansos = domingo + 1 dia; quem trabalha sábado folga num dia útil e vice-versa, rodízio justo', function () {
    var sim = simAbertura([DU, DU, DU, DU, DU, ['08:00', '12:00'], null], 4); M.gerar(sim);
    igual(M.diasCurtos(sim), [5]);
    sim.funcionarios.forEach(function (f) {
      var sabT = 0;
      for (var w = 0; w < 4; w++) {
        var fo = diasFolga(f, w); igual(fo.length, 2, f.nome + ' semana ' + w); verdade(fo.indexOf(6) >= 0, 'domingo é folga');
        if (f.escala.charAt(w * 7 + 5) === 'T') { sabT++; verdade(fo[0] < 5, 'quem trabalha o sábado folga num dia útil'); }
        else { igual(fo, [5, 6], 'quem folga o sábado trabalha seg–sex'); }
      }
      igual(sabT, 2, f.nome + ' trabalha 2 dos 4 sábados');
    });
    igual(conferir(sim), []);
  });
  teste('abertura: sábado integral → não é dia curto; domingo + 1 dia em rodízio seg–sáb, pico respeitado, todos com 5 dias', function () {
    var dias = [DU, DU, DU, DU, DU, DU, null];
    var sim = simAbertura(dias, 4, { semanas: 6, pico: [5] }); M.gerar(sim);
    igual(M.diasCurtos(sim), []);
    sim.funcionarios.forEach(function (f) {
      for (var w = 0; w < 6; w++) {
        var fo = diasFolga(f, w); igual(fo.length, 2); verdade(fo.indexOf(6) >= 0 && fo.indexOf(5) < 0, 'folga fora do sábado de pico: ' + f.escala);
      }
    });
    var livre = simAbertura(dias, 4, { semanas: 6 }); M.gerar(livre);
    livre.funcionarios.forEach(function (f) {
      var dist = {}; for (var w = 0; w < 6; w++) diasFolga(f, w).forEach(function (d) { if (d < 6) dist[d] = 1; });
      verdade(Object.keys(dist).length >= 3, f.nome + ' folga sempre nos mesmos dias: ' + f.escala);
    });
    igual(conferir(livre), []); igual(conferir(sim), []);
  });
  teste('abertura: abre domingo → 2 descansos em rodízio, domingo na frequência legal de cada um', function () {
    var sim = simAbertura(rep7([DU[0], DU[1]]), 4, { semanas: 6, mulheres: [1] }); M.gerar(sim);
    igual(conferir(sim), []);
    sim.funcionarios.forEach(function (f, i) {
      var k = i === 1 ? 2 : 3, dom = [];
      for (var w = 0; w < 6; w++) { igual(diasFolga(f, w).length, 2); dom.push(f.escala.charAt(w * 7 + 6) === 'F'); }
      for (w = 0; w + k <= 6; w++) verdade(dom.slice(w, w + k).some(Boolean), f.nome + ' sem domingo em ' + k + ' semanas');
    });
    // sozinho, a 2ª folga costuma ficar colada ao domingo de folga (sábado ou segunda)
    var solo = simAbertura(rep7([DU[0], DU[1]]), 1, { semanas: 6 }); M.gerar(solo);
    var f = solo.funcionarios[0], comDom = 0, coladas = 0;
    for (var w = 0; w < 6; w++) {
      var fo = diasFolga(f, w); if (fo.indexOf(6) < 0) continue;
      comDom++; var outra = fo.filter(function (d) { return d !== 6; })[0]; if (outra === 5 || outra === 0) coladas++;
    }
    verdade(coladas >= 1 && comDom >= 1, 'nenhuma folga colada ao domingo: ' + f.escala);
  });
  teste('abertura: fecha só um dia que não é domingo (segunda) → esse dia + 1', function () {
    var sim = simAbertura([null, DU, DU, DU, DU, DU, DU], 4, { semanas: 6 }); M.gerar(sim);
    sim.funcionarios.forEach(function (f) {
      for (var w = 0; w < 6; w++) { var fo = diasFolga(f, w); igual(fo.length, 2, f.nome); verdade(fo.indexOf(0) >= 0, 'segunda é folga'); }
    });
    igual(conferir(sim), []);
  });
  teste('abertura: abre até 5 dias → nenhuma folga extra', function () {
    [[DU, DU, DU, DU, null, null, null], [DU, DU, DU, DU, DU, null, null], [null, null, DU, DU, DU, null, null]].forEach(function (dias) {
      var sim = simAbertura(dias, 3); M.gerar(sim);
      var fechados = dias.filter(function (d) { return !d; }).length;
      sim.funcionarios.forEach(function (f) { for (var w = 0; w < 4; w++) igual(diasFolga(f, w).length, fechados, 'só os dias fechados são folga'); });
      igual(conferir(sim), []);
    });
  });
  teste('lei do trabalhador vence a cobertura: mínimo = todos no sábado e no domingo (7 dias)', function () {
    var sim = simAbertura(rep7([DU[0], DU[1]]), 4, { semanas: 6, mulheres: [2] });
    sim.empresa.minimo[5] = 4; sim.empresa.minimo[6] = 4;
    M.gerar(sim);
    igual(conferir(sim), []);
    sim.funcionarios.forEach(function (f) { for (var w = 0; w < 6; w++) igual(diasFolga(f, w).length, 2); });
    var v = M.validar(sim);
    igual(v.erros, 0, erros(v)); verdade(pend(v.geral, 'cobertura', 'aviso').length >= 1, 'deveria avisar a cobertura: ' + mostra(v.geral));
  });


  /* ---------- rodada 7: textos oficiais ---------- */
  teste('transição: parâmetro semAcordo "liminar" × "acordo"', function () {
    var T = Escala.leis.transicao, orig = T.semAcordo;
    try {
      var sim = mk({ uteis: ['08:00', '19:00'], funcs: [{ salario: 2100 }] });
      igual(M.limites(sim).diario, 504); M.gerar(sim);
      igual(M.semana(sim, sim.funcionarios[0], 0).minutos, 2520);
      T.semAcordo = 'acordo';
      igual(M.limites(sim).diario, 480, 'sem acordo coletivo, só 8h');
      var s2 = mk({ uteis: ['08:00', '19:00'], funcs: [{}] }); M.gerar(s2);
      var f = s2.funcionarios[0], sm = M.semana(s2, f, 0);
      igual(sm.minutos, 2400); for (var d = 0; d < 5; d++) igual(M.minutosTurno(sm.turnos[d]).computado, 480);
      var v = M.validar(s2);
      igual(v.erros, 0, erros(v)); igual(pend(v.porFunc[f.id], 'abaixo', 'info').length, 1); igual(pend(v.geral, 'liminar').length, 0);
      s2.config.acordoColetivo = true; igual(M.limites(s2).diario, 600);
    } finally { T.semAcordo = orig; }
    igual(M.limites(sim).diario, 504, 'restaurado');
  });
  teste('liminar: observação geral só quando há dia acima de 8h; não muda ok', function () {
    var sim = mk({ uteis: ['08:00', '19:00'] }); M.gerar(sim);
    var v = M.validar(sim);
    igual(pend(v.geral, 'liminar').length, 1); igual(v.ok, true); igual(pend(v.geral, 'liminar', 'info').length, 1, 'nível info');
    var curto = mk({ uteis: ['08:00', '19:00'], horas: 40 }); M.gerar(curto);
    igual(pend(M.validar(curto).geral, 'liminar').length, 0, '40h: dias de 8h');
    var ac = mk({ uteis: ['08:00', '19:00'], acordo: true }); M.gerar(ac);
    igual(pend(M.validar(ac).geral, 'liminar').length, 0, 'com acordo não precisa da liminar');
    verdade(Escala.leis.base.liminar.indexOf('ADIs 8041, 8042, 8051 e 8052') > 0, 'base da liminar');
  });
  teste('descanso: blocos de folgas (24h × n + 11h) e mensagens', function () {
    var sim = mk({ uteis: ['00:00', '24:00'], sab: ['00:00', '24:00'], dom: ['00:00', '24:00'], semanas: 1,
      funcs: [{ fixos: { 0: { e: 780, si: null, ri: null, s: 1320 }, 1: { e: 540, si: null, ri: null, s: 600 } } }] });
    var f = sim.funcionarios[0];
    f.escala = 'TFTTTTT';           // seg sai 22:00, qua entra (base) → 1 folga
    f.fixos[2] = { e: 480, si: null, ri: null, s: 600 };
    var l = pend(M.validar(sim).porFunc[f.id], 'descanso35');
    igual(l.length, 1); igual(l[0].msg, 'Folga de ter curta demais: só 34h de descanso (mínimo 35h)');
    f.escala = 'TFFTTTT'; f.fixos[3] = { e: 480, si: null, ri: null, s: 600 };
    f.fixos[0] = { e: 1020, si: null, ri: null, s: 1320 };
    l = pend(M.validar(sim).porFunc[f.id], 'descanso35');
    igual(l.length, 1); igual(l[0].msg, 'Folgas de ter e qua curtas demais: só 58h de descanso (mínimo 59h)');
    igual(l[0].base, 'Portaria MTE 2.041/2026, art. 4º, § 2º; CLT, art. 66');
  });
  teste('folgasMedia: exemplo oficial do MTE (mês de 30 dias, 1+3+2+2+1 = 9 folgas)', function () {
    function abril(semana4) {
      var sim = mk({ uteis: ['08:00', '18:00'], sab: ['08:00', '18:00'], dom: ['08:00', '18:00'], acordo: true, semanas: 5, inicio: '2027-03-29', funcs: [{}] });
      sim.config.folgasMedia = true; sim.config.horas = 42;
      sim.funcionarios[0].escala = 'TTTTTTF' + 'TFTTTFF' + 'TTTTTFF' + semana4 + 'TTTTFTT';
      return sim;
    }
    var ok9 = abril('TTTTTFF'), v = M.validar(ok9), f = ok9.funcionarios[0];
    igual(pend(v.porFunc[f.id], 'folgasMes', 'erro').length, 0, 'mês regular');
    igual(pend(v.porFunc[f.id], 'folgas', 'erro').length, 0, 'semana com 1 folga é permitida com acordo');
    igual(pend(v.porFunc[f.id], 'consecutivos', 'erro').length, 0);
    var ir = abril('TTTTTTF'), v2 = M.validar(ir), e = pend(v2.porFunc[ir.funcionarios[0].id], 'folgasMes', 'erro');
    igual(e.length, 1); igual(e[0].msg, 'Abril com 8 folgas (mínimo 9)');
    igual(e[0].base, 'CF, art. 7º, § 2º; Portaria MTE 2.041/2026, art. 4º, §§ 3º e 4º');
    verdade(pend(v.porFunc[f.id], 'folgasMes', 'aviso').length >= 1, 'meses parciais viram aviso');
    ok9.config.folgasMedia = false;
    igual(pend(M.validar(ok9).porFunc[f.id], 'folgas', 'erro').length, 2, 'sem o regime, as semanas de 1 folga são erro');
    igual(pend(M.validar(ok9).porFunc[f.id], 'folgasMes').length, 0);
    ok9.config.folgasMedia = true; ok9.config.acordoColetivo = false;
    igual(pend(M.validar(ok9).porFunc[f.id], 'folgasMes').length, 0, 'sem acordo coletivo o regime não vale');
    var zero = abril('TTTTTFF'); zero.funcionarios[0].escala = 'TTTTTTT' + zero.funcionarios[0].escala.slice(7);
    verdade(pend(M.validar(zero).porFunc[zero.funcionarios[0].id], 'folgas', 'erro').length >= 1, 'semana sem folga segue sendo erro');
  });
  teste('salário alto: informação, sem mudar as folgas', function () {
    var sim = mk({ uteis: ['08:00', '18:00'], funcs: [{ salario: 21189 }, { salario: 21188 }] }); M.gerar(sim);
    var v = M.validar(sim);
    igual(pend(v.porFunc[sim.funcionarios[0].id], 'salarioAlto', 'info')[0].msg, 'Salário alto: com diploma superior, o limite de horas não se aplica (as 2 folgas continuam)');
    igual(pend(v.porFunc[sim.funcionarios[1].id], 'salarioAlto').length, 0);
    igual(pend(v.porFunc[sim.funcionarios[0].id], 'salarioAlto')[0].base, 'EC 141/2026, art. 8º');
  });
  teste('divisor: horas contratuais × 5, limitado a 210/200; 44h só no "antes"', function () {
    var t36 = [0, 1, 2, 3, 4].map(function () { return { e: 480, si: 720, ri: 780, s: 972 }; });  // 36h
    var sim = mk({ uteis: ['08:00', '18:00'], funcs: [{ salario: 1800, atual: t36.concat([null, null]) }, { salario: 2200 }] });
    M.gerar(sim);
    var r = M.resumo(sim).porFunc;
    var a = r[sim.funcionarios[0].id], b = r[sim.funcionarios[1].id];
    igual([a.divAtual, a.divNovo], [180, 180], '36h → 180'); perto(a.aumentoPct, 0, 1e-9);
    igual([b.divAtual, b.divNovo], [220, 210], '44h → 220 antes, 210 depois');
    sim.config.horas = 40; igual(M.resumo(sim).porFunc[sim.funcionarios[1].id].divNovo, 200);
  });
  teste('menor: o turno é antecipado para terminar até 22h', function () {
    var sim = mk({ uteis: ['08:00', '23:30'], funcs: [{ menor: true, base: { e: 840, si: 1020, ri: 1080 } }] });
    sim.config.ajuste = 'nenhum'; M.gerar(sim);
    var f = sim.funcionarios[0], sm = M.semana(sim, f, 0);
    for (var d = 0; d < 5; d++) { igual(sm.turnos[d], { e: 780, si: 960, ri: 1020, s: 1320 }, 'dia ' + d); igual(M.minutosTurno(sm.turnos[d]).noturno, 0); }
    var v = M.validar(sim); igual(pend(v.porFunc[f.id], 'menor').length, 0, erros(v));
    var so = mk({ uteis: ['18:00', '23:59'], funcs: [{ menor: true, base: { e: 1080, si: null, ri: null } }] }); M.gerar(so);
    verdade(pend(M.validar(so).porFunc[so.funcionarios[0].id], 'menor', 'erro').length >= 1, 'empresa só à noite: segue o erro');
  });
  teste('rural: noturno 20h–5h sem hora reduzida, 25%', function () {
    var t = { e: 1200, si: null, ri: null, s: 1500 };   // 20:00–01:00
    igual(M.minutosTurno(t, 'rural'), { relogio: 300, noturno: 300, computado: 300 });
    igual(M.minutosTurno(t), { relogio: 300, noturno: 180, computado: 120 + Math.round(180 * 60 / 52.5) });
    var ru = mk({ ramo: 'rural', uteis: ['06:00', '23:30'], acordo: true, funcs: [{ fixos: { 0: { e: 1200, si: null, ri: null, s: 1500 } } }] });
    igual(M.minutosTurno(t, ru), { relogio: 300, noturno: 300, computado: 300 });
    ru.funcionarios[0].escala = 'TFFFFFF' + repete('FFFFFFF', 3);
    igual(pend(M.validar(ru).porFunc[ru.funcionarios[0].id], 'noturno')[0].msg, 'Trabalho à noite: adicional de 25% (lavoura 21h–5h; pecuária 20h–4h)');
    var mr = mk({ ramo: 'rural', uteis: ['08:00', '23:30'], funcs: [{ menor: true, base: { e: 840, si: 1020, ri: 1080 } }] });
    mr.config.ajuste = 'nenhum'; M.gerar(mr);
    var sm = M.semana(mr, mr.funcionarios[0], 0);
    for (var d = 0; d < 5; d++) { igual(M.minutosTurno(sm.turnos[d], mr).noturno, 0, 'dia ' + d); verdade(sm.turnos[d].s <= 1200, 'termina até 20h dia ' + d); }
    igual(pend(M.validar(mr).porFunc[mr.funcionarios[0].id], 'menor').length, 0);
    var mu = mk({ ramo: 'rural', uteis: ['08:00', '23:30'], funcs: [{ menor: true, fixos: { 0: { e: 1080, si: null, ri: null, s: 1260 } } }] });
    mu.funcionarios[0].escala = 'TFFFFFF' + repete('FFFFFFF', 3);
    verdade(pend(M.validar(mu).porFunc[mu.funcionarios[0].id], 'menor', 'erro').length >= 1, 'menor rural às 21h');
  });
  teste('feriado: aviso no comércio, info nos demais', function () {
    var c = mk({ uteis: ['08:00', '19:00'] }); M.gerar(c);
    var p = pend(M.validar(c).porFunc[c.funcionarios[0].id], 'feriado')[0];
    igual(p.nivel, 'aviso'); igual(p.base, 'Lei 10.101/2000, art. 6º-A; Lei 605/1949, art. 9º');
    var o = mk({ ramo: 'servicos', uteis: ['08:00', '19:00'] }); M.gerar(o);
    var q = pend(M.validar(o).porFunc[o.funcionarios[0].id], 'feriado')[0];
    igual(q.nivel, 'info'); igual(q.msg, 'Trabalha no feriado de Natal (25/12): dar outra folga na mesma semana ou pagar em dobro');
    igual(Escala.leis.base.divisor, 'CLT, art. 64; Decreto 13.173/2026, art. 5º; Portaria MTE 2.041/2026, art. 10');
  });
  teste('feriado: empresa fecha → ninguém trabalha, sem pendência, folgas e resumo iguais', function () {
    function loja(fer, ramo) { return mk({ ramo: ramo || 'comercio', feriados: fer, uteis: ['08:00', '19:00'], sab: ['08:00', '12:00'], semanas: 4, funcs: [{}, {}, {}] }); }
    var a = loja('abre'), b = loja('fecha');
    M.gerar(a); M.gerar(b);
    igual(b.funcionarios.map(function (f) { return f.escala; }), a.funcionarios.map(function (f) { return f.escala; }), 'gerar igual');
    igual(M.feriadosNoPeriodo(b).map(function (x) { return x.data; }), ['25/12', '01/01']);
    igual(M.feriadoFechado(b, 11), true); igual(M.feriadoFechado(a, 11), false); igual(M.feriadoFechado(b, 10), false);
    var v = M.validar(b), va = M.validar(a);
    b.funcionarios.forEach(function (f, fi) {
      [11, 18].forEach(function (i) { igual(M.turnoDoDia(b, f, i), null, 'sem turno dia ' + i); });
      igual(pend(v.porFunc[f.id], 'feriado').length, 0, 'sem feriado');
      igual(pend(v.porFunc[f.id], 'abaixo').filter(function (p) { return p.w === 1 || p.w === 3; }).length <=
            pend(va.porFunc[a.funcionarios[fi].id], 'abaixo').filter(function (p) { return p.w === 1 || p.w === 3; }).length, true, 'abaixo não piora');
      for (var w = 0; w < 4; w++) igual(M.semana(b, f, w).folgas >= 2, true, 'folgas semana ' + w);
    });
    igual(v.erros, 0, erros(v));
    var f0 = b.funcionarios[0], s1 = M.semana(b, f0, 1), s1a = M.semana(a, a.funcionarios[0], 1);
    if (f0.escala.charAt(11) === 'T') {
      igual(s1.feriados, [4]); igual(s1.planejado, s1a.minutos); verdade(s1.minutos < s1.planejado, 'minutos já sem o feriado');
      igual(s1.dias, s1a.dias - 1);
    }
    igual(M.resumo(b).total.propostaMin, M.resumo(a).total.propostaMin, 'resumo igual de igual');
    igual(M.resumo(b).cobertura[11], 0); verdade(M.resumo(a).cobertura[11] > 0, 'abre: tem gente');
    var vc = pend(M.validar(a).porFunc[a.funcionarios[0].id], 'feriado');
    verdade(vc.length > 0 && vc.every(function (p) { return p.nivel === 'aviso'; }), 'abre + comércio: aviso');
    var o = loja('abre', 'servicos'); M.gerar(o);
    verdade(pend(M.validar(o).porFunc[o.funcionarios[0].id], 'feriado').every(function (p) { return p.nivel === 'info'; }), 'abre + serviços: info');
    igual(M.validar(b).geral.filter(function (p) { return p.regra === 'cobertura'; }).length, 0, 'sem cobertura no feriado');
  });
  teste('feriado em dia que a empresa já não abre: nada muda', function () {
    function emp(fer) { var s = mk({ feriados: fer, uteis: ['08:00', '18:00'], funcs: [{}, {}] }); s.empresa.funcionamento[4] = { aberto: false, abre: 480, fecha: 1080 }; return s; }
    var a = emp('abre'), b = emp('fecha'); M.gerar(a); M.gerar(b);
    igual(b.funcionarios.map(function (f) { return f.escala; }), a.funcionarios.map(function (f) { return f.escala; }));
    igual(M.feriadoFechado(b, 11), false);
    igual(M.feriadosNoPeriodo(b).map(function (x) { return x.data; }), ['25/12', '01/01'].filter(function () { return false; }));
    igual(M.semana(b, b.funcionarios[0], 1), M.semana(a, a.funcionarios[0], 1));
    // sexta (fechada) travada como 'T': trabalho de fato no feriado → pendência
    b.funcionarios[0].travas[11] = 'T'; M.gerar(b);
    verdade(pend(M.validar(b).porFunc[b.funcionarios[0].id], 'feriado').length >= 1, 'trabalho real em feriado');
  });
  teste('feriado: novaSim e limpar', function () {
    igual(M.novaSim().empresa.feriados, 'fecha');
    var s = M.novaSim(); s.empresa.feriados = 'xx'; igual(Escala.seguranca.limpar(s).empresa.feriados, 'fecha');
    s.empresa.feriados = 'abre'; igual(Escala.seguranca.limpar(s).empresa.feriados, 'abre');
    delete s.empresa.feriados; igual(Escala.seguranca.limpar(s).empresa.feriados, 'fecha');
  });
  teste('leis: fontes e parâmetro pendente', function () {
    var L2 = Escala.leis;
    igual(L2.fontes.length, 10); verdade(L2.fontes.every(function (x) { return /^https:\/\//.test(x.url) && (x.lido === '11/12/2026' || x.lido === '14/12/2026' || x.lido === '17/12/2026') && x.nome; }), 'fontes');
    igual(L2.compensacao.individual, true); verdade(/art\. 59/.test(L2.compensacao.base)); igual(L2.rotuloAcordo(), 'acordo de compensação');
    igual(L2.pendente, '');
    igual(L2.tetoRGPS, 8475.55); igual(L2.transicao, { fim: '2027-12-15', diario: 504, semAcordo: 'liminar' });
    igual(L2.base.folgas, 'CF, art. 7º, XV (EC 141/2026); Portaria MTE 2.041/2026, art. 4º');
    igual(L2.base.fase, 'EC 141/2026, art. 6º, II');
  });

  /* ---------- turnos e reforço ---------- */
  var TT = { e: 480, si: 720, ri: 780, s: 1000 };
  function diasTurno(n) { var a = []; for (var i = 0; i < 7; i++) a.push(i < n ? TT : null); return a; }

  teste('reforço: loja seg–sáb, 4 vendedores hoje 6 dias → 24 ÷ 5 = 4,8 → precisa 5, falta 1', function () {
    var sim = mk({ uteis: ['08:00', '18:00'], sab: ['08:00', '18:00'], funcs: [1, 2, 3, 4].map(function () { return { grupo: 'Vendas', salario: 2000, atual: diasTurno(6) }; }) });
    sim.config.reforco = 'cargo';
    var r = M.reforco(sim);
    igual(r.porGrupo.length, 1); igual(r.porGrupo[0].hoje, 4); igual(r.porGrupo[0].precisa, 5);
    igual(r.faltam, 1); igual(r.custoMes, 2000);
  });
  teste('reforço: equipe seg–sex 5 dias → faltam 0; atual vazia → faltam 0', function () {
    var sim = mk({ uteis: ['08:00', '18:00'], funcs: [1, 2, 3].map(function () { return { grupo: 'A', atual: diasTurno(5) }; }) });
    sim.config.reforco = 'cargo';
    igual(M.reforco(sim).faltam, 0);
    sim.funcionarios.forEach(function (f) { f.atual = [null, null, null, null, null, null, null]; });
    igual(M.reforco(sim).faltam, 0);
  });
  teste('reforcoDias: loja seg–sáb, 4 vendedores → n=1, hoje=4, com ≥ sem, original intacta', function () {
    var sim = mk({ uteis: ['08:00', '18:00'], sab: ['08:00', '18:00'], funcs: [1, 2, 3, 4].map(function () { return { grupo: 'Vendas', salario: 2000, atual: diasTurno(6) }; }) });
    sim.config.reforco = 'cargo';
    M.gerar(sim);
    var antes = JSON.stringify(sim), r = M.reforcoDias(sim);
    igual(JSON.stringify(sim), antes);
    igual(r.n, 1); igual(r.dias.length, 7);
    var maior = false;
    r.dias.forEach(function (d, i) {
      igual(d.dow, i);
      if (i < 6) { igual(d.aberto, true); igual(d.hoje, 4); verdade(d.com >= d.sem, 'com < sem no dia ' + i); if (d.com > d.sem) maior = true; }
      else { igual(d.aberto, false); igual(d.hoje, 0); }
    });
    verdade(maior, 'com não ficou maior em nenhum dia');
  });
  teste('reforcoDias: equipe seg–sex → n=0 e com = sem', function () {
    var sim = mk({ uteis: ['08:00', '18:00'], funcs: [1, 2, 3].map(function () { return { grupo: 'A', atual: diasTurno(5) }; }) });
    sim.config.reforco = 'cargo';
    M.gerar(sim);
    var r = M.reforcoDias(sim);
    igual(r.n, 0);
    r.dias.forEach(function (d) { igual(d.com, d.sem); });
  });
  teste('reforço por equipe: 12 cargos de 1 pessoa → cargo +12; equipe precisa 15, falta 3', function () {
    var funcs = []; for (var i = 0; i < 12; i++) funcs.push({ cargo: 'C' + i, grupo: 'C' + i, salario: 2000, atual: diasTurno(6) });
    var sim = mk({ uteis: ['08:00', '18:00'], sab: ['08:00', '18:00'], funcs: funcs });
    M.gerar(sim);
    igual(sim.config.reforco, 'equipe'); sim.config.reforco = 'cargo'; igual(M.reforco(sim).faltam, 12);
    sim.config.reforco = 'equipe';
    var r = M.reforco(sim);
    igual(r.porGrupo.length, 1); igual(r.porGrupo[0].grupo, 'Equipe'); igual(r.porGrupo[0].hoje, 12); igual(r.porGrupo[0].precisa, 15); igual(r.faltam, 3);
    var md = M.reforcoModelos(sim)[0]; igual(md.length, 3); igual(md[0].cargo === md[1].cargo, false);
    var antes = JSON.stringify(sim), rd = M.reforcoDias(sim);
    igual(JSON.stringify(sim), antes); igual(rd.n, 3);
    rd.dias.forEach(function (d) { if (d.aberto) verdade(d.com >= d.sem, 'com < sem no dia ' + d.dow); });
    var l = Escala.seguranca.limpar(JSON.parse(JSON.stringify(sim))); igual(l.config.reforco, 'equipe');
    sim.config.reforco = 'xyz'; igual(Escala.seguranca.limpar(JSON.parse(JSON.stringify(sim))).config.reforco, 'equipe');
    sim.config.reforco = 'cargo'; igual(Escala.seguranca.limpar(JSON.parse(JSON.stringify(sim))).config.reforco, 'cargo');
    delete sim.config.reforco; igual(Escala.seguranca.limpar(JSON.parse(JSON.stringify(sim))).config.reforco, 'equipe');
  });
  function lojaCurta(o) {
    o = o || {};
    var sim = mk({ uteis: ['08:00', '18:00'], sab: o.integral ? ['08:00', '18:00'] : ['08:00', '12:00'], horas: o.horas || 40, acordo: !!o.acordo,
      funcs: [1, 2, 3, 4, 5, 6, 7, 8].map(function () { return { grupo: 'V', atual: diasTurno(6) }; }) });
    M.gerar(sim); return sim;
  }
  teste('semanasCurtas: sábado 4h, 40h sem acordo → 36h; com acordo, sábado integral e manual → 0', function () {
    var sim = lojaCurta(), r = M.semanasCurtas(sim);
    verdade(r.casos > 0, 'casos'); igual(r.minutos, 2160); igual(r.falta, 240); igual(r.dows, [5]); igual(r.comAcordo, true);
    verdade(r.pessoasPorSemana > 0 && r.pessoasPorSemana <= 8);
    var antes = JSON.stringify(sim); M.semanasCurtas(sim); igual(JSON.stringify(sim), antes);
    igual(M.semanasCurtas(lojaCurta({ acordo: true })).casos, 0);
    igual(M.semanasCurtas(lojaCurta({ integral: true })).casos, 0);
    sim.config.modo = 'manual'; igual(M.semanasCurtas(sim).casos, 0);
  });
  teste('semanasCurtas: 42h sem acordo → 37h36; mínimo 0 no sábado → menos casos', function () {
    var r = M.semanasCurtas(lojaCurta({ horas: 42 }));
    verdade(r.casos > 0); igual(r.minutos, 2256);
    var sim = lojaCurta(), antes = M.semanasCurtas(sim).casos; sim.empresa.minimo[5] = 0; M.gerar(sim);
    // o passo de reparo ainda põe 1 pessoa por semana no sábado (dia aberto não fica vazio)
    var depois = M.semanasCurtas(sim); verdade(depois.casos < antes, 'não diminuiu'); verdade(depois.pessoasPorSemana <= 1);
  });
  teste('turnos: padrões, limpar saneia e turno inexistente vira vazio', function () {
    var s = M.novaSim(); igual(s.empresa.turnos, []); igual(M.novoFunc({}).turno, '');
    s.empresa.turnos = [{ id: 'T 1!', nome: 'Manhã', dias: diasTurno(5) }, { id: 'x', nome: 'N'.repeat(50), dias: [{ e: 5, s: 1 }] }];
    s.funcionarios = [M.novoFunc({ turno: 't1' }), M.novoFunc({ turno: 'zzz' })];
    var l = Escala.seguranca.limpar(JSON.parse(JSON.stringify(s)));
    igual(l.empresa.turnos[0].id, 't1'); igual(l.empresa.turnos[1].nome.length, 30);
    igual(l.empresa.turnos[1].dias.length, 7); igual(l.empresa.turnos[1].dias[0], null);
    igual(l.funcionarios[0].turno, 't1'); igual(l.funcionarios[1].turno, '');
  });
  teste('turnos: dois turnos de 3 pessoas → folgas equilibradas dentro de cada turno', function () {
    var funcs = [];
    ['t1', 't2'].forEach(function (t) { for (var i = 0; i < 3; i++) funcs.push({ grupo: 'Caixa', turno: t, atual: diasTurno(6) }); });
    var sim = mk({ uteis: ['08:00', '18:00'], sab: ['08:00', '18:00'], semanas: 4, funcs: funcs });
    sim.empresa.turnos = [{ id: 't1', nome: 'Manhã', dias: diasTurno(6) }, { id: 't2', nome: 'Tarde', dias: diasTurno(6) }];
    M.gerar(sim);
    var cob = M.resumo(sim).coberturaTurno;
    ['t1', 't2'].forEach(function (t) {
      igual(cob[t].length, 28);
      for (var i = 0; i < 28; i++) if (i % 7 < 6) verdade(cob[t][i] >= 1, t + ' sem ninguém no dia ' + i);
    });
    igual(M.resumo(sim).coberturaTurno === undefined, false);
    // sem turnos, não há coberturaTurno
    sim.empresa.turnos = []; sim.funcionarios.forEach(function (f) { f.turno = ''; });
    igual(M.resumo(sim).coberturaTurno, undefined);
  });

  /* ---------- saída ---------- */
  linhas.push('TOTAL: ' + nOk + ' ok, ' + nFalhou + ' falharam');
  var el = document.getElementById('resultado');
  el.textContent = linhas.join('\n') + (el.textContent.indexOf('ERRO DE SCRIPT') >= 0 ? '' : '');
})();
