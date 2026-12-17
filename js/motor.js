/* Motor de cálculo do simulador de escalas. Funções puras, sem DOM.
   Semana segunda→domingo (dow 0..6), horas em minutos desde 00:00. Todos os números da lei vêm de Escala.leis. */
(function () {
  'use strict';
  var E = (window.Escala = window.Escala || {});
  var L = E.leis;
  var DIAS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];
  var seqId = 0;

  /* ---------- tempo ---------- */

  function p2(n) { return (n < 10 ? '0' : '') + n; }

  function hm(s) {
    var m = /^\s*(\d{1,2}):(\d{1,2})\s*$/.exec(String(s == null ? '' : s));
    if (!m) return null;
    var h = +m[1], mi = +m[2];
    if (mi > 59) return null;
    if (h > 23 && !(h === 24 && mi === 0)) return null;
    return h * 60 + mi;
  }

  function fmt(min) {
    if (min == null || isNaN(min)) return '';
    var m = ((Math.round(min) % 1440) + 1440) % 1440;
    return p2(Math.floor(m / 60)) + ':' + p2(m % 60);
  }

  function dur(min) {
    var m = Math.round(min || 0), h = Math.floor(m / 60), r = m % 60;
    return r ? h + 'h' + p2(r) : h + 'h';
  }

  function parseISO(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
  }

  function dataBR(d) { return p2(d.getDate()) + '/' + p2(d.getMonth() + 1); }

  function isoBR(iso) { var d = parseISO(iso); return d ? p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + '/' + d.getFullYear() : String(iso); }

  function datas(sim) {
    var d0 = parseISO(sim.config.inicio) || new Date(2026, 11, 14);
    var out = [], n = 7 * (sim.config.semanas || 0);
    for (var i = 0; i < n; i++) out.push(new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + i));
    return out;
  }

  // Páscoa (algoritmo gregoriano anônimo).
  function pascoa(ano) {
    var a = ano % 19, b = Math.floor(ano / 100), c = ano % 100;
    var d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
    var g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
    var i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
    var m = Math.floor((a + 11 * h + 22 * l) / 451);
    var mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(ano, mes - 1, dia);
  }

  var cachePascoa = {};
  function feriado(date) {
    var m = date.getMonth() + 1, d = date.getDate(), y = date.getFullYear(), i;
    for (i = 0; i < L.feriados.length; i++) {
      if (L.feriados[i].m === m && L.feriados[i].d === d) return L.feriados[i].nome;
    }
    var p = cachePascoa[y] || (cachePascoa[y] = pascoa(y)), sx = new Date(y, p.getMonth(), p.getDate() - 2);
    return sx.getMonth() + 1 === m && sx.getDate() === d ? L.sextaSanta : null;
  }

  // Feriado nacional em dia que a empresa abriria e que ela fecha (empresa.feriados !== 'abre').
  function feriadoFechado(sim, idx) {
    if (!sim || !sim.empresa || sim.empresa.feriados === 'abre') return false;
    var d0 = parseISO(sim.config.inicio) || new Date(2026, 11, 14);
    var fn = diaEmp(sim, ((idx % 7) + 7) % 7);
    if (!fn.aberto) return false;
    return !!feriado(new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + idx));
  }

  // Feriados do período que caem em dia de funcionamento: a interface usa para decidir se pergunta.
  function feriadosNoPeriodo(sim) {
    var ds = datas(sim), out = [];
    ds.forEach(function (d, idx) {
      var nome = feriado(d);
      if (nome && diaEmp(sim, idx % 7).aberto) out.push({ idx: idx, data: dataBR(d), nome: nome });
    });
    return out;
  }

  /* ---------- turnos ---------- */

  function valido(t) {
    return !!t && typeof t.e === 'number' && typeof t.s === 'number' && t.s > t.e;
  }

  function intervaloDe(t) {
    return (t.si != null && t.ri != null && t.ri > t.si) ? t.ri - t.si : 0;
  }

  function sobrepor(a, b, c, d) { return Math.max(0, Math.min(b, d) - Math.max(a, c)); }

  // Regra de trabalho noturno do ramo (ctx = sim ou nome do ramo); sem ctx vale a urbana.
  function regraNoturna(ctx) {
    var ramo = typeof ctx === 'string' ? ctx : (ctx && ctx.empresa ? ctx.empresa.ramo : null);
    return ramo === 'rural' ? L.noturno.rural : L.noturno;
  }

  function noturnos(a, b, n) {
    var bandas = [[n.fim - 1440, n.fim], [n.ini, n.fim + 1440], [n.ini + 1440, n.fim + 2880]], tot = 0;
    bandas.forEach(function (x) { tot += sobrepor(a, b, x[0], x[1]); });
    return tot;
  }

  function minutosTurno(t, ctx) {
    var rn = regraNoturna(ctx);
    if (!valido(t)) return { relogio: 0, noturno: 0, computado: 0 };
    var gap = intervaloDe(t);
    var relogio = t.s - t.e - gap;
    var noturno = noturnos(t.e, t.s, rn) - (gap ? noturnos(t.si, t.ri, rn) : 0);
    noturno = Math.max(0, Math.min(relogio, noturno));
    return { relogio: relogio, noturno: noturno, computado: relogio - noturno + Math.round(noturno * (rn.reduzida ? rn.fator : 1)) };
  }

  function copiaTurno(t) { return t ? { e: t.e, si: t.si, ri: t.ri, s: t.s } : null; }
  function copiaDias(dias) { return (dias || []).map(copiaTurno); }

  /* ---------- presets, padrões ---------- */

  function turno(e, si, ri, s) { return { e: e, si: si, ri: ri, s: s }; }
  function diaUtil(s) { return turno(480, 720, 840, s); }
  function rep(n, fn) { var a = []; for (var i = 0; i < n; i++) a.push(fn(i)); return a; }

  var presets = [
    { id: 's44sab4', nome: 'Seg a sex 8h + sábado 4h (44h)',
      dias: rep(5, function () { return diaUtil(1080); }).concat([turno(480, null, null, 720), null]) },
    { id: 's44x6', nome: 'Seg a sáb 7h20 (44h)',
      dias: rep(6, function () { return diaUtil(1040); }).concat([null]) },
    { id: 's44x5', nome: 'Seg a sex 8h48 (44h)',
      dias: rep(5, function () { return diaUtil(1128); }).concat([null, null]) },
    { id: 's40x5', nome: 'Seg a sex 8h (40h)',
      dias: rep(5, function () { return diaUtil(1080); }).concat([null, null]) }
  ];

  function novaSim() {
    var fun = rep(5, function () { return { aberto: true, abre: 480, fecha: 1080 }; });
    fun.push({ aberto: true, abre: 480, fecha: 720 });
    fun.push({ aberto: false, abre: 480, fecha: 1080 });
    return {
      versao: 1,
      empresa: { nome: '', cnpj: '', ramo: 'comercio', feriados: 'fecha', funcionamento: fun, pico: [], minimo: [null, null, null, null, null, null, null], turnos: [] },
      config: { horas: 42, inicio: '2026-12-14', semanas: 4, folgas: 'rodizio', acordoColetivo: false, ajuste: 'saida', folgasMedia: false, reforco: 'equipe' },
      funcionarios: []
    };
  }

  function novoFunc(parcial) {
    parcial = parcial || {};
    var f = {
      id: 'f' + Date.now().toString(36) + (seqId++),
      nome: '', cargo: '', grupo: '', turno: '', salario: 0, mulher: false, menor: false,
      atual: copiaDias(presets[0].dias),
      base: null, fixos: {}, folgaPref: [], escala: '', travas: {}
    };
    Object.keys(parcial).forEach(function (k) { f[k] = parcial[k]; });
    if (!f.base) propostaInicial(null, f);
    return f;
  }

  // Entrada e intervalo mais frequentes da jornada atual.
  function propostaInicial(sim, f) {
    var ce = {}, ci = {}, oe = [], oi = [];
    (f.atual || []).forEach(function (t) {
      if (!valido(t)) return;
      if (!(t.e in ce)) { ce[t.e] = 0; oe.push(t.e); }
      ce[t.e]++;
      var g = intervaloDe(t);
      if (g) {
        var k = t.si + '|' + t.ri;
        if (!(k in ci)) { ci[k] = 0; oi.push(k); }
        ci[k]++;
      }
    });
    function maior(cont, ordem) {
      var best = null;
      ordem.forEach(function (k) { if (best === null || cont[k] > cont[best]) best = k; });
      return best;
    }
    var e = maior(ce, oe), i = maior(ci, oi);
    if (e === null) f.base = { e: 480, si: 720, ri: 840 };
    else if (i === null) f.base = { e: +e, si: null, ri: null };
    else { var p = i.split('|'); f.base = { e: +e, si: +p[0], ri: +p[1] }; }
    return f.base;
  }

  /* ---------- limites e meta ---------- */

  function limites(sim) {
    var c = sim.config;
    return {
      semanal: c.horas * 60,
      diario: c.acordoColetivo ? L.diario.acordo : (c.horas === 42 && L.transicao.semAcordo === 'liminar' ? L.transicao.diario : L.diario.normal),
      divisor: c.horas * L.divisorPorHora,
      folgas: L.folgasSemana
    };
  }

  function totalAtual(f, sim) {
    var t = 0;
    (f.atual || []).forEach(function (x) { t += minutosTurno(x, sim).computado; });
    return t;
  }

  function metaSemanal(sim, f) {
    var lim = limites(sim).semanal, a = totalAtual(f, sim);
    return a > 0 ? Math.min(lim, a) : lim;
  }

  /* ---------- semana ---------- */

  function baseDe(f) {
    return (f.base && typeof f.base.e === 'number') ? f.base : { e: 480, si: 720, ri: 840 };
  }

  // Intervalo que o motor insere num dia flexível de m minutos.
  function intervaloPara(base, m) {
    var e = base.e, li = L.intervalo.longo, cu = L.intervalo.curto;
    if (m > li.acima) {
      var g = (base.si != null && base.ri != null) ? base.ri - base.si : 0;
      return { gap: g >= li.min ? g : li.min, ini: base.si != null ? base.si : e + 240 };
    }
    if (m > cu.acima) return { gap: cu.min, ini: e + 180 };
    return { gap: 0, ini: 0 };
  }

  function montar(base, m) {
    var iv = intervaloPara(base, m), e = base.e;
    return iv.gap > 0 ? turno(e, iv.ini, iv.ini + iv.gap, e + m + iv.gap) : turno(e, null, null, e + m);
  }

  // Monta o turno cujo tempo computado não passa de `alvo` (importa só com entrada em faixa noturna).
  function turnoComputado(base, alvo, sim) {
    var t = montar(base, alvo);
    for (var r = alvo - 1; r > 0 && minutosTurno(t, sim).computado > alvo; r--) t = montar(base, r);
    return t;
  }

  function diaEmp(sim, d) {
    return (sim.empresa && sim.empresa.funcionamento && sim.empresa.funcionamento[d]) || { aberto: false };
  }

  // Maior duração do dia sem passar do fechamento; dia fechado ou entrada após o fechamento: sem teto de fechamento.
  function capDia(sim, base, d, teto) {
    var fn = diaEmp(sim, d);
    if (!fn.aberto || teto < 1) return teto;
    function cabe(m) { return base.e + m + intervaloPara(base, m).gap <= fn.fecha; }
    if (!cabe(1)) return teto;
    var lo = 1, hi = teto;
    while (lo < hi) {
      var mid = Math.ceil((lo + hi) / 2);
      if (cabe(mid)) lo = mid; else hi = mid - 1;
    }
    return lo;
  }

  // Divide `total` igualmente respeitando tetos; a sobra vai para os primeiros dias.
  function distribuir(total, caps) {
    var res = caps.map(function () { return 0; });
    var ativos = caps.map(function (_, i) { return i; }), R = total;
    while (ativos.length && R > 0) {
      var share = R / ativos.length;
      var lim = ativos.filter(function (i) { return caps[i] < share; });
      if (lim.length) {
        lim.forEach(function (i) { res[i] = caps[i]; R -= caps[i]; });
        ativos = ativos.filter(function (i) { return lim.indexOf(i) < 0; });
        continue;
      }
      var q = Math.floor(R / ativos.length), r = R - q * ativos.length;
      ativos.forEach(function (i, k) { res[i] = q + (k < r ? 1 : 0); });
      break;
    }
    return res;
  }

  // Maior acréscimo (min) que o ajuste aguenta num dia cheio sem quebrar o intervalo legal nem passar do
  // fechamento além do permitido; o intervalo exigido muda com a duração (15 min acima de 4h, 1h acima de 6h).
  function extraMax(modo, base, nat, m, teto, fecha) {
    var I = L.intervalo, gap = (nat.si != null && nat.ri != null) ? nat.ri - nat.si : 0;
    function legal(rel, g) { return rel > I.longo.acima ? g >= I.longo.min : (rel > I.curto.acima ? g >= I.curto.min : true); }
    for (var x = Math.min(L.ajuste.maxExtra, teto - m); x > 0; x--) {
      if (modo === 'saida') { if (montar(base, m + x).s <= fecha + L.ajuste.maxExtra) return x; }
      else if (modo === 'entrada') { if (x <= nat.e && legal(m + x, gap)) return x; }
      else if (gap - x >= I.longo.min && legal(m, gap - x)) return x;
    }
    return 0;
  }

  // Menor não trabalha à noite: antecipa o turno para terminar até 22h, se o horário da empresa permitir.
  function recuaMenor(sim, d, t) {
    var rn = regraNoturna(sim), sobra = t.s - rn.ini;
    if (sobra <= 0 || minutosTurno(t, sim).noturno <= 0) return t;
    var fn = diaEmp(sim, d);
    if (t.e - sobra < Math.max(fn.aberto ? fn.abre : 0, rn.fim)) return t;
    var novo = turno(t.e - sobra, t.si == null ? null : t.si - sobra, t.ri == null ? null : t.ri - sobra, t.s - sobra);
    return minutosTurno(novo, sim).noturno > 0 ? t : novo;
  }

  function trabalha(f, idx) { return (f.escala || '').charAt(idx) === 'T'; }
  // trabalho de fato: descontado o feriado em que a empresa fecha
  function trabalhaReal(sim, f, idx) { return trabalha(f, idx) && !feriadoFechado(sim, idx); }

  function semana(sim, f, w) {
    var lim = limites(sim), meta = metaSemanal(sim, f), base = baseDe(f);
    var turnos = [null, null, null, null, null, null, null], dias = 0, fixosMin = 0, flex = [], d;
    for (d = 0; d < 7; d++) {
      if (!trabalha(f, w * 7 + d)) continue;
      dias++;
      var fx = f.fixos && f.fixos[d];
      if (valido(fx)) { turnos[d] = fx; fixosMin += minutosTurno(fx, sim).computado; }
      else flex.push(d);
    }
    var teto = f.menor ? Math.min(lim.diario, L.menor.diario) : lim.diario;
    var caps = flex.map(function (x) { return capDia(sim, base, x, teto); });
    var restante = Math.max(0, meta - fixosMin);
    var alvos = distribuir(restante, caps);
    var nat = flex.map(function (x, i) {
      if (!(alvos[i] > 0)) return null;
      if (f.menor) {   // menor: antecipa o turno inteiro para sair até 22h, em vez de encurtá-lo
        var r = recuaMenor(sim, x, montar(base, alvos[i]));
        if (minutosTurno(r, sim).noturno === 0 && minutosTurno(r, sim).computado <= alvos[i]) return r;
      }
      return turnoComputado(base, alvos[i], sim);
    });
    var R = restante - alvos.reduce(function (a, b) { return a + b; }, 0);
    var modo = sim.config.ajuste || 'saida';
    var final = nat.slice();

    // Fase 2: o déficit que o fechamento impede é diluído nos "dias cheios" (saída, entrada ou intervalo).
    if (R > 0 && modo !== 'nenhum' && flex.length) {
      var maxc = Math.max.apply(null, caps);
      var caps2 = flex.map(function (x, i) {
        if (!nat[i] || caps[i] < maxc - L.ajuste.janelaDiaCheio || alvos[i] < caps[i]) return 0;
        return extraMax(modo, base, nat[i], alvos[i], teto, diaEmp(sim, x).fecha);
      });
      var ext = distribuir(R, caps2);
      flex.forEach(function (x, i) {
        var n = nat[i], q = ext[i];
        if (!(q > 0)) return;
        if (modo === 'saida') final[i] = turnoComputado(base, alvos[i] + q, sim);
        else if (modo === 'entrada') final[i] = turno(n.e - q, n.si, n.ri, n.s);
        else final[i] = turno(n.e, n.si, n.ri - q, n.s);
      });
    }
    flex.forEach(function (x, i) { turnos[x] = f.menor && final[i] ? recuaMenor(sim, x, final[i]) : final[i]; });
    var minutos = 0;
    turnos.forEach(function (t) { minutos += minutosTurno(t, sim).computado; });
    // Feriado em que a empresa fecha: dia sem trabalho a mais (não é uma das 2 folgas e as horas não são redistribuídas)
    var planejado = minutos, feriados = [], diasPlan = dias;
    for (d = 0; d < 7; d++) {
      if (!feriadoFechado(sim, w * 7 + d)) continue;
      feriados.push(d);
      if (turnos[d]) { minutos -= minutosTurno(turnos[d], sim).computado; turnos[d] = null; dias--; }
    }
    return { turnos: turnos, minutos: minutos, dias: dias, folgas: 7 - diasPlan, planejado: planejado, feriados: feriados };
  }

  function turnoDoDia(sim, f, idx) {
    return semana(sim, f, Math.floor(idx / 7)).turnos[idx % 7];
  }

  /* ---------- grupos ---------- */

  function norm(s) {
    return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
  }
  function nomeGrupo(f) {
    return String(f.grupo || '').trim() || String(f.cargo || '').trim() || 'Equipe';
  }
  function chaveGrupo(f) { return norm(nomeGrupo(f)); }

  function nomeTurno(sim, f) {
    var ts = (sim.empresa && sim.empresa.turnos) || [];
    if (!f.turno) return '';
    for (var i = 0; i < ts.length; i++) if (ts[i].id === f.turno) return ts[i].nome || ('Turno ' + (i + 1));
    return '';
  }

  function agrupar(sim) {
    var mapa = {}, ordem = [];
    sim.funcionarios.forEach(function (f) {
      var tn = nomeTurno(sim, f);
      var k = chaveGrupo(f) + '\u0001' + (tn ? f.turno : '');
      if (!mapa[k]) { mapa[k] = { nome: nomeGrupo(f), turno: tn ? f.turno : '', turnoNome: tn, rotulo: nomeGrupo(f) + (tn ? ' (' + tn + ')' : ''), membros: [] }; ordem.push(k); }
      mapa[k].membros.push(f);
    });
    return ordem.map(function (k) { return mapa[k]; });
  }

  // Grupos do reforço: 'cargo' = como em agrupar(); 'equipe' (padrão, também quando ausente) = só por turno (todos os cargos juntos).
  function agruparReforco(sim) {
    if (sim.config && sim.config.reforco === 'cargo') return agrupar(sim);
    var mapa = {}, ordem = [];
    sim.funcionarios.forEach(function (f) {
      var tn = nomeTurno(sim, f), k = tn ? f.turno : '';
      if (!mapa[k]) { mapa[k] = { nome: 'Equipe', turno: k, turnoNome: tn, membros: [] }; ordem.push(k); }
      mapa[k].membros.push(f);
    });
    return ordem.map(function (k) { return mapa[k]; });
  }

  function cicloDomingo(sim, f) {
    return f.mulher ? L.domingo.mulher : (sim.empresa.ramo === 'comercio' ? L.domingo.comercio : L.domingo.geral);
  }

  /* ---------- gerar ---------- */

  function combos(arr, k) {
    if (k === 0) return [[]];
    var out = [];
    for (var i = 0; i <= arr.length - k; i++) {
      combos(arr.slice(i + 1), k - 1).forEach(function (c) { out.push([arr[i]].concat(c)); });
    }
    return out;
  }

  function cmpArr(a, b) {
    for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
    return 0;
  }

  // Dias abertos com janela de funcionamento menor que 60% da maior janela.
  function diasCurtos(sim) {
    var maior = 0, out = [], d;
    for (d = 0; d < 7; d++) { var f = diaEmp(sim, d); if (f.aberto) maior = Math.max(maior, f.fecha - f.abre); }
    for (d = 0; d < 7; d++) { var g = diaEmp(sim, d); if (g.aberto && g.fecha - g.abre < L.diaCurto * maior) out.push(d); }
    return out;
  }

  // Mínimo de pessoas (empresa inteira) trabalhando no dia.
  function minimoDia(sim, dow) {
    var n = sim.funcionarios.length;
    if (n < 2 || !diaEmp(sim, dow).aberto) return 0;
    var m = sim.empresa.minimo && sim.empresa.minimo[dow];
    if (typeof m === 'number' && isFinite(m) && m >= 0) return Math.floor(m);
    return diasCurtos(sim).indexOf(dow) >= 0 ? Math.ceil(n / 2) : 1;
  }

  // Gera as folgas de toda a empresa, semana a semana, para o estado (quem já está de folga) ser comum aos grupos.
  function gerar(sim) {
    var W = sim.config.semanas, fixa = sim.config.folgas === 'fixa';
    var pico = sim.empresa.pico || [], maxC = L.maxConsecutivos, fer = rep(7, function () { return false; });
    function aberto(d) { return !!diaEmp(sim, d).aberto; }
    function trava(f, idx) { return f.travas ? f.travas[idx] : undefined; }
    function zeros(n) { return rep(n, function () { return 0; }); }

    var pessoas = [];
    var grupos = agrupar(sim).map(function (g, gx) {
      var P = g.membros.map(function (f, gi) {
        var p = { f: f, gx: gx, gi: gi, ciclo: cicloDomingo(sim, f), domOff: null, esc: [], extras0: [],
          extras: [], forc: null, offs: null, run: 0, hist: zeros(7), pre: [], cap: zeros(7), capMax: 0, ix: pessoas.length };
        var teto = f.menor ? Math.min(limites(sim).diario, L.menor.diario) : limites(sim).diario;
        for (var dc = 0; dc < 7; dc++) {
          if (!aberto(dc)) continue;
          var fx = f.fixos && f.fixos[dc];
          p.cap[dc] = valido(fx) ? minutosTurno(fx, sim).computado : capDia(sim, baseDe(f), dc, teto);
          p.capMax = Math.max(p.capMax, p.cap[dc]);
        }
        pessoas.push(p);
        return p;
      });
      return { P: P, cont: zeros(7) };
    });
    var NT = pessoas.length, histAll = zeros(7), w, d;
    var minimos = rep(7, function (dd) { return minimoDia(sim, dd); });
    // No dia curto quem manda é o mínimo de pessoas (minimoDia); 'dia de maior movimento' não se aplica a ele.
    var curtos = diasCurtos(sim);
    pico = pico.filter(function (dd) { return curtos.indexOf(dd) < 0; });

    // Domingos de folga: cada pessoa recebe um padrão (k', deslocamento) com 2 <= k' <= ciclo legal.
    if (aberto(6)) {
      var cntAll = zeros(W), feitosAll = 0;
      grupos.forEach(function (g) {
        var n = g.P.length, cnt = zeros(W), feitos = 0;
        g.P.slice().sort(function (a, b) { return a.ciclo - b.ciclo || a.gi - b.gi; }).forEach(function (p) {
          var melhor = null;
          for (var kp = 2; kp <= p.ciclo; kp++) {
            for (var off = 0; off < kp; off++) {
              var sems = [], zeroG = 0, zeroE = 0, col = 0, outros = 0, ww;
              for (ww = 0; ww < W; ww++) if ((ww + off) % kp === 0) sems.push(ww);
              sems.forEach(function (x) {
                col += cnt[x]; outros += cntAll[x] - cnt[x];
                if (n >= 2 && feitos === n - 1 && cnt[x] === n - 1) zeroG++;
                if (NT >= 2 && feitosAll === NT - 1 && cntAll[x] === NT - 1) zeroE++;
              });
              var c = { kp: kp, off: off, sems: sems, custo: 1000 * zeroG + 500 * zeroE + 10 * col + 2 * outros + 3 * sems.length,
                desl: (((off - p.gi) % kp) + kp) % kp };
              if (!melhor || c.custo < melhor.custo || (c.custo === melhor.custo && (c.desl < melhor.desl ||
                (c.desl === melhor.desl && c.off < melhor.off)))) melhor = c;
            }
          }
          p.domOff = zeros(W).map(function () { return false; });
          melhor.sems.forEach(function (x) { p.domOff[x] = true; cnt[x]++; cntAll[x]++; });
          feitos++; feitosAll++;
        });
      });
    }

    function offCount(lista, dd) { var c = 0; lista.forEach(function (p) { if (p.offs[dd]) c++; }); return c; }

    // Dia aberto abaixo do necessário (grupo: ninguém; empresa: abaixo do mínimo): move uma folga não travada e
    // fora do ciclo para outro dia, sem criar nova falta.
    function reparar(lista, w, empresa) {
      if (lista.length < 2) return;
      function minD(dd) { return empresa ? minimos[dd] : 1; }
      for (var iter = 0; iter < 30; iter++) {
        var feito = false;
        for (var dz = 0; dz < 7 && !feito; dz++) {
          if (!aberto(dz) || fer[dz] || lista.length - offCount(lista, dz) >= minD(dz)) continue;
          var best = null;
          lista.forEach(function (p) {
            if (p.extras.indexOf(dz) < 0 || p.pre.indexOf(dz) >= 0) return;
            var gr = grupos[p.gx], pref = p.f.folgaPref || [];
            for (var d2 = 0; d2 < 7; d2++) {
              if (d2 === dz || p.offs[d2] || !aberto(d2) || trava(p.f, w * 7 + d2) === 'T') continue;
              if (!fer[d2]) {
                if (lista.length - offCount(lista, d2) - 1 < minD(d2)) continue;
                if (gr.P.length >= 2 && gr.P.length - offCount(gr.P, d2) - 1 < 1) continue;
                if (NT >= 2 && NT - offCount(pessoas, d2) - 1 < minimos[d2]) continue;
              }
              var no = p.offs.slice(); no[dz] = false; no[d2] = true;
              var lead = 0;
              while (lead < 7 && !no[lead]) lead++;
              if (lead + p.run > maxC) continue;
              var cg = offCount(gr.P, d2), ce = offCount(pessoas, d2);
              var custo = 12 * cg + 4 * (ce - cg) + (pico.indexOf(d2) >= 0 ? 25 : 0) + (d2 === 6 ? 8 : 0) -
                (pref.indexOf(d2) >= 0 ? 30 : 0) + Math.abs(d2 - dz) / 10;
              if (!best || custo < best.custo) best = { p: p, d2: d2, custo: custo };
            }
          });
          if (best) {
            var q = best.p;
            q.offs[dz] = false; q.offs[best.d2] = true;
            q.extras[q.extras.indexOf(dz)] = best.d2;
            q.extras.sort(function (a, b) { return a - b; });
            feito = true;
          }
        }
        if (!feito) break;
      }
    }

    for (w = 0; w < W; w++) {
      for (d = 0; d < 7; d++) fer[d] = feriadoFechado(sim, w * 7 + d);   // feriado fechado: sem exigência de cobertura
      // 1) folgas já decididas: travas, dias fechados e domingo do ciclo
      var contAll = zeros(7);
      grupos.forEach(function (g) { g.cont = zeros(7); });
      pessoas.forEach(function (p) {
        var s = [false, false, false, false, false, false, false], fech = s.slice();
        for (var dd = 0; dd < 7; dd++) {
          var tv = trava(p.f, w * 7 + dd);
          if (tv === 'F') s[dd] = true;
          else if (tv === 'T') continue;
          else if (!aberto(dd)) { s[dd] = true; fech[dd] = true; }
          else if (dd === 6 && p.domOff && p.domOff[w]) s[dd] = true;
        }
        p.forc = s; p.fech = fech; p.extras = []; p.pre = [];
        p.run = 0;
        for (var j = p.esc.length - 1; j >= 0 && p.esc[j] === 'T'; j--) p.run++;
        s.forEach(function (x, dd) { if (x) { contAll[dd]++; grupos[p.gx].cont[dd]++; } });
      });

      // 1b) dia curto: as folgas dele vão, em rodízio, para quem tem menos folgas acumuladas ali,
      // até o limite que mantém o mínimo de pessoas trabalhando
      function plano(p) {
        var cand = [], dd;
        for (dd = 0; dd < 7; dd++) if (!p.forc[dd] && aberto(dd) && trava(p.f, w * 7 + dd) !== 'T') cand.push(dd);
        var nn = Math.min(Math.max(0, L.folgasSemana - p.forc.filter(Boolean).length), cand.length);
        return { cand: cand, nn: nn };
      }
      curtos.forEach(function (ds) {
        var permitido = NT - contAll[ds] - minimos[ds];
        if (permitido <= 0 || fer[ds]) return;
        var gOff = grupos.map(function (g) { return offCount2(g.P, ds); });
        var elig = pessoas.filter(function (p) {
          var pl = plano(p);
          if (p.forc[ds] || pl.cand.indexOf(ds) < 0 || p.pre.length >= pl.nn) return false;
          var off = p.forc.slice();
          p.pre.concat([ds]).forEach(function (x) { off[x] = true; });
          var lead = 0;
          while (lead < 7 && !off[lead]) lead++;
          return lead + p.run <= maxC || pl.nn - p.pre.length - 1 >= 1;
        });
        elig.sort(function (a, b) {
          var pa = (a.f.folgaPref || []).indexOf(ds) >= 0 ? 0 : 1, pb = (b.f.folgaPref || []).indexOf(ds) >= 0 ? 0 : 1;
          if (pa !== pb) return pa - pb;
          var ha = fixa ? (a.extras0.indexOf(ds) >= 0 ? 0 : 1) : a.hist[ds];
          var hb = fixa ? (b.extras0.indexOf(ds) >= 0 ? 0 : 1) : b.hist[ds];
          if (ha !== hb) return ha - hb;
          var ka = (a.ix + (fixa ? 0 : w)) % NT, kb = (b.ix + (fixa ? 0 : w)) % NT;
          return ka - kb || a.ix - b.ix;
        });
        for (var k = 0; k < elig.length && permitido > 0; k++) {
          var p = elig[k], g = grupos[p.gx];
          if (g.P.length >= 2 && gOff[p.gx] + 1 >= g.P.length) continue;
          p.pre.push(ds); gOff[p.gx]++; permitido--;
          contAll[ds]++; g.cont[ds]++;
        }
      });
      function offCount2(lista, dd) { var c = 0; lista.forEach(function (p) { if (p.forc[dd]) c++; }); return c; }

      // 2) demais folgas, grupo a grupo; quem vem com mais dias seguidos de trabalho escolhe primeiro
      // a ordem dos grupos gira a cada semana: quem escolhe primeiro muda
      grupos.map(function (_, i) { return grupos[(i + w) % grupos.length]; }).forEach(function (g) {
        var n = g.P.length, cont = g.cont;
        g.P.slice().sort(function (a, b) {
          return (b.run - a.run) || (((a.gi + w) % n) - ((b.gi + w) % n)) || (a.gi - b.gi);
        }).forEach(function (p) {
          var f = p.f, off0 = p.forc, nForc = off0.filter(Boolean).length, cand = [], dd;
          for (dd = 0; dd < 7; dd++) if (!off0[dd] && aberto(dd) && trava(f, w * 7 + dd) !== 'T') cand.push(dd);
          var nn = Math.min(Math.max(0, L.folgasSemana - nForc), cand.length);
          // "colado" só conta folga de verdade (não o dia em que a empresa fecha)
          var ant = w > 0 && p.esc[w * 7 - 1] === 'F' && aberto(6);
          var proxF = w < W - 1 && trava(f, (w + 1) * 7) === 'F';
          var start = (fixa ? p.gi : p.gi + w) % 7, pref = f.folgaPref || [], melhor = null;

          var todas = combos(cand, nn);
          if (p.pre.length) {
            var com = todas.filter(function (c) { return p.pre.every(function (x) { return c.indexOf(x) >= 0; }); });
            if (com.length) todas = com;
          }
          todas.forEach(function (c) {
            var off = off0.slice();
            c.forEach(function (x) { off[x] = true; });
            var lead = 0;
            while (lead < 7 && !off[lead]) lead++;
            var viol = Math.max(0, lead + p.run - maxC);
            var custo = 0, rod = 0, colado = false;
            c.forEach(function (x) {
              custo += 12 * cont[x] + 4 * (contAll[x] - cont[x]);
              if (n >= 2 && cont[x] >= n - 1 && !fer[x]) custo += 200;
              if (NT - contAll[x] - 1 < minimos[x] && p.pre.indexOf(x) < 0 && !fer[x]) custo += 150;
              custo += p.capMax > 0 ? 20 * p.cap[x] / p.capMax : 0;
              custo += histAll[x] + 2 * p.hist[x];
              if (pico.indexOf(x) >= 0) custo += 25;
              if (x === 6) custo += 8;
              if (pref.indexOf(x) >= 0) custo -= 30;
              if ((x > 0 ? (off[x - 1] && !p.fech[x - 1]) : ant) || (x < 6 ? (off[x + 1] && !p.fech[x + 1]) : proxF)) colado = true;
              if (fixa && w > 0 && p.extras0.indexOf(x) >= 0) custo -= 40;
              rod += (x - start + 7) % 7;
            });
            if (colado) custo -= 4;
            if (!melhor || viol < melhor.viol ||
                (viol === melhor.viol && (custo < melhor.custo ||
                (custo === melhor.custo && (rod < melhor.rod ||
                (rod === melhor.rod && cmpArr(c, melhor.c) < 0)))))) melhor = { c: c, viol: viol, custo: custo, rod: rod };
          });
          p.extras = melhor ? melhor.c : [];
          p.extras.forEach(function (x) { if (p.pre.indexOf(x) >= 0) return; cont[x]++; contAll[x]++; });
        });
      });

      pessoas.forEach(function (p) {
        p.offs = p.forc.slice();
        p.extras.forEach(function (x) { p.offs[x] = true; });
      });

      // 3) reparo: primeiro dentro de cada grupo, depois na empresa inteira
      grupos.forEach(function (g) { reparar(g.P, w, false); });
      reparar(pessoas, w, true);

      pessoas.forEach(function (p) {
        if (w === 0) p.extras0 = p.extras.slice();
        p.extras.forEach(function (x) { p.hist[x]++; histAll[x]++; });
        for (var dd = 0; dd < 7; dd++) p.esc.push(p.offs[dd] ? 'F' : 'T');
      });
    }
    pessoas.forEach(function (p) { p.f.escala = p.esc.join(''); });
    return sim;
  }

  /* ---------- validar ---------- */

  function faseHoras(iso) {
    for (var i = 0; i < L.fases.length; i++) {
      var f = L.fases[i];
      if ((f.de == null || iso >= f.de) && (f.ate == null || iso <= f.ate)) return f.horas;
    }
    return null;
  }

  var RANK = { erro: 0, aviso: 1, info: 2 };
  var MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

  function validar(sim) {
    var lim = limites(sim), cfg = sim.config, W = cfg.semanas, N = 7 * W, ds = datas(sim);
    var acordo = !!cfg.acordoColetivo, I = L.intervalo;
    var porFunc = {}, geral = [], erros = 0, avisos = 0;

    function nova(lista, nivel, regra, msg, pos, base) {
      var p = { nivel: nivel, regra: regra };
      if (pos && pos.w != null) p.w = pos.w;
      if (pos && pos.idx != null) p.idx = pos.idx;
      p.msg = msg;
      p.base = base !== undefined ? base : (L.base[regra] || '');
      lista.push(p);
      if (nivel === 'erro') erros++; else if (nivel === 'aviso') avisos++;
    }

    var media = acordo && cfg.folgasMedia === true, liminar = false;
    sim.funcionarios.forEach(function (f) {
      var lista = []; porFunc[f.id] = lista;
      var meta = metaSemanal(sim, f), tn = [], trab = [], w, i;
      var nAbaixo = 0, abaixo = null;

      for (w = 0; w < W; w++) {
        var sem = semana(sim, f, w);
        for (i = 0; i < 7; i++) { tn.push(sem.turnos[i]); trab.push(trabalhaReal(sim, f, w * 7 + i)); }
        if (sem.minutos > lim.semanal) {
          nova(lista, 'erro', 'semanal', 'Semana ' + (w + 1) + ' com ' + dur(sem.minutos) + ': o máximo é ' + dur(lim.semanal), { w: w });
        }
        if (sem.folgas < L.folgasSemana && !(media && sem.folgas === 1)) {
          nova(lista, 'erro', 'folgas', (sem.folgas === 0 ? 'Nenhuma folga' : 'Só ' + sem.folgas + ' folga') + ' na semana ' + (w + 1) + ' (mínimo ' + L.folgasSemana + ')', { w: w });
        }
        if (sem.planejado < meta) { nAbaixo++; if (!abaixo) abaixo = { w: w, min: sem.planejado }; }
      }
      if (abaixo) {
        nova(lista, 'info', 'abaixo', 'Semana ' + (abaixo.w + 1) + ' com ' + dur(abaixo.min) + ' — abaixo das ' + dur(meta) +
          ' (o horário da empresa não comporta)' + (nAbaixo > 1 ? ' (e mais ' + (nAbaixo - 1) + ')' : ''), { w: abaixo.w });
      }

      var noturno = false;
      for (i = 0; i < N; i++) {
        var t = tn[i];
        if (!t) continue;
        var mt = minutosTurno(t, sim), gap = intervaloDe(t), pos = { idx: i }, dia = DIAS[i % 7];

        if (mt.computado > lim.diario) {
          var msg = mt.computado > L.diario.acordo
            ? 'Dia de ' + dur(mt.computado) + ': o máximo permitido é ' + dur(L.diario.acordo)
            : 'Dia de ' + dur(mt.computado) + ': o máximo é ' + dur(lim.diario) + '; até ' + dur(L.diario.acordo) + ' só com ' + L.rotuloAcordo(true);
          nova(lista, 'erro', 'diario', msg, pos);
        }
        if (cfg.horas === 42 && !acordo && L.transicao.semAcordo === 'liminar' && mt.computado > L.diario.normal) liminar = true;
        if (mt.relogio > I.longo.acima && gap < I.longo.min) {
          nova(lista, 'erro', 'intervalo', 'Dia de ' + dur(mt.relogio) + ' sem ' + dur(I.longo.min) + ' de intervalo', pos);
        } else if (mt.relogio > I.curto.acima && mt.relogio <= I.longo.acima && gap < I.curto.min) {
          nova(lista, 'erro', 'intervalo', 'Dia de ' + dur(mt.relogio) + ' sem ' + I.curto.min + ' min de intervalo', pos);
        } else if (gap > I.longo.max) {
          nova(lista, 'aviso', 'intervalo', 'Intervalo de ' + dur(gap) + ': o máximo é ' + dur(I.longo.max), pos);
        }
        if (f.menor) {
          if (mt.computado > L.menor.diario) {
            nova(lista, 'erro', 'menor', 'Menor de 18 com dia de ' + dur(mt.computado) + ' (máx. ' + dur(L.menor.diario) + ')', pos);
          }
          if (mt.noturno > 0) nova(lista, 'erro', 'menor', 'Menor de 18 não pode trabalhar à noite', pos);
        }
        if (mt.noturno > 0 && !noturno) {
          noturno = true;
          var rn2 = regraNoturna(sim);
          nova(lista, 'info', 'noturno', sim.empresa.ramo === 'rural'
            ? 'Trabalho à noite: adicional de ' + rn2.adicional + '% (lavoura 21h–5h; pecuária 20h–4h)'
            : 'Trabalho à noite (' + rn2.ini / 60 + 'h–' + rn2.fim / 60 + 'h): adicional de ' + rn2.adicional + '%', pos, rn2.base);
        }
        var fer = feriado(ds[i]);
        if (fer) {
          if (sim.empresa.ramo === 'comercio') {
            nova(lista, 'aviso', 'feriado', 'Trabalha no feriado de ' + fer + ' (' + dataBR(ds[i]) + '): no comércio só com autorização da convenção coletiva', pos, L.baseFeriadoComercio);
          } else {
            nova(lista, 'info', 'feriado', 'Trabalha no feriado de ' + fer + ' (' + dataBR(ds[i]) + '): dar outra folga na mesma semana ou pagar em dobro', pos);
          }
        }

        if (i + 1 < N && tn[i + 1]) {
          var desc = tn[i + 1].e + 1440 - t.s;
          if (desc < L.interjornada) {
            nova(lista, 'erro', 'interjornada', 'Menos de ' + dur(L.interjornada) + ' de descanso entre ' + dia + ' e ' + DIAS[(i + 1) % 7], { idx: i + 1 });
          }
        }
      }

      // bloco de n folgas seguidas (inclusive dias fechados): entre a saída anterior e a próxima entrada, 24h × n + 11h
      for (i = 1; i < N - 1; i++) {
        if (tn[i] || !tn[i - 1]) continue;
        var j = i;
        while (j + 1 < N && !tn[j + 1]) j++;
        if (j + 1 >= N) break;
        var n = j - i + 1, livre = (j + 1) * 1440 + tn[j + 1].e - ((i - 1) * 1440 + tn[i - 1].s), minimo = 1440 * n + L.interjornada;
        if (livre < minimo) {
          nova(lista, 'erro', 'descanso35', (n === 1 ? 'Folga de ' + DIAS[i % 7] : 'Folgas de ' + DIAS[i % 7] + (n === 2 ? ' e ' : ' a ') + DIAS[j % 7]) +
            ' curta' + (n === 1 ? '' : 's') + ' demais: só ' + dur(livre) + ' de descanso (mínimo ' + dur(minimo) + ')', { idx: i });
        }
        i = j;
      }

      // dias seguidos de trabalho
      var runs = [], ini = -1;
      for (i = 0; i <= N; i++) {
        if (i < N && trab[i]) { if (ini < 0) ini = i; }
        else if (ini >= 0) { runs.push({ ini: ini, len: i - ini }); ini = -1; }
      }
      var maxC = L.maxConsecutivos;
      runs.forEach(function (r) {
        if (r.len > maxC) nova(lista, 'erro', 'consecutivos', r.len + ' dias seguidos de trabalho (máximo ' + maxC + ')', { idx: r.ini + maxC });
      });
      if (runs.length > 1) {
        var a = runs[0], b = runs[runs.length - 1];
        if (a.ini === 0 && b.ini + b.len === N && a.len + b.len > maxC && a.len <= maxC && b.len <= maxC) {
          nova(lista, 'aviso', 'consecutivos', 'Ao repetir a escala, ' + (a.len + b.len) + ' dias seguidos de trabalho (máximo ' + maxC + ')', { idx: b.ini });
        }
      }

      // domingo de folga
      var trabPlan = function (idx) { return trabalha(f, idx); };
      var k = cicloDomingo(sim, f), obrig = f.mulher || sim.empresa.ramo === 'comercio';
      var baseDom = f.mulher ? L.baseDomingo.mulher : (sim.empresa.ramo === 'comercio' ? L.baseDomingo.comercio : L.baseDomingo.geral);
      var seq = 0, iniSeq = 0;
      for (w = 0; w <= W; w++) {
        if (w < W && trabPlan(w * 7 + 6)) { if (seq === 0) iniSeq = w; seq++; continue; }
        if (seq >= k) {
          nova(lista, obrig ? 'erro' : 'aviso', 'domingo', 'Sem domingo de folga em ' + seq + ' semanas seguidas', { w: iniSeq }, baseDom);
        }
        seq = 0;
      }

      // regime compensatório de folgas (norma coletiva): folgas no mês-calendário >= teto(2 × dias ÷ 7)
      if (media) {
        var meses = {}, ordemM = [];
        for (i = 0; i < N; i++) {
          var chave = ds[i].getFullYear() * 100 + ds[i].getMonth();
          if (!meses[chave]) { meses[chave] = { a: ds[i].getFullYear(), m: ds[i].getMonth(), dias: 0, folgas: 0, ini: i }; ordemM.push(chave); }
          meses[chave].dias++;
          // feriado fechado não é repouso: só contam as folgas da escala (ou dia sem turno que não seja feriado)
          if (!trabPlan(i) || (!tn[i] && !feriadoFechado(sim, i))) meses[chave].folgas++;
        }
        ordemM.forEach(function (ch) {
          var x = meses[ch], total = new Date(x.a, x.m + 1, 0).getDate(), pedido = Math.ceil(L.folgasSemana * x.dias / 7);
          if (x.folgas >= pedido) return;
          var nomeM = MESES[x.m];
          if (x.dias === total) nova(lista, 'erro', 'folgasMes', nomeM + ' com ' + x.folgas + ' folgas (mínimo ' + pedido + ')', { idx: x.ini });
          else nova(lista, 'aviso', 'folgasMes', nomeM + ' (parte): ' + x.folgas + ' folgas em ' + x.dias + ' dias (mínimo ' + pedido + ')', { idx: x.ini });
        });
      }

      if (+f.salario >= L.salarioAltoVezes * L.tetoRGPS) {
        nova(lista, 'info', 'salarioAlto', 'Salário alto: com diploma superior, o limite de horas não se aplica (as 2 folgas continuam)');
      }

      lista.sort(function (x, y) { return RANK[x.nivel] - RANK[y.nivel]; });
    });

    // cobertura: empresa inteira sem ninguém e, separadamente, grupo sem ninguém (só em dias em que a empresa tem alguém)
    var semEmpresa = {};
    function listaDatas(dias) {
      return dias.slice(0, 4).map(function (i) { return dataBR(ds[i]); }).join(', ') + (dias.length > 4 ? '…' : '');
    }
    if (sim.funcionarios.length >= 2) {
      var diasE = [], diasM = [];
      for (var ie = 0; ie < N; ie++) {
        if (!diaEmp(sim, ie % 7).aberto) continue;
        if (feriadoFechado(sim, ie)) continue;
        var tot = sim.funcionarios.filter(function (f) { return trabalha(f, ie); }).length;
        if (tot === 0) { diasE.push(ie); semEmpresa[ie] = true; }
        else if (tot < minimoDia(sim, ie % 7)) diasM.push({ i: ie, n: tot });
      }
      if (diasE.length) {
        nova(geral, 'aviso', 'cobertura', 'Ninguém trabalhando em ' + diasE.length + (diasE.length === 1 ? ' dia (' : ' dias (') + listaDatas(diasE) + ')', { idx: diasE[0] }, '');
      }
      if (diasM.length === 1) {
        var um = diasM[0], nome = DIAS[um.i % 7];
        nova(geral, 'aviso', 'cobertura', nome.charAt(0).toUpperCase() + nome.slice(1) + ' ' + dataBR(ds[um.i]) + ' com ' + um.n +
          (um.n === 1 ? ' pessoa' : ' pessoas') + ' (mínimo ' + minimoDia(sim, um.i % 7) + ')', { idx: um.i }, '');
      } else if (diasM.length > 1) {
        nova(geral, 'aviso', 'cobertura', 'Menos gente que o mínimo em ' + diasM.length + ' dias (' +
          listaDatas(diasM.map(function (x) { return x.i; })) + ')', { idx: diasM[0].i }, '');
      }
    }
    agrupar(sim).forEach(function (g) {
      if (g.membros.length < 2) return;
      var dias = [];
      for (var i = 0; i < N; i++) {
        if (!diaEmp(sim, i % 7).aberto || semEmpresa[i] || feriadoFechado(sim, i)) continue;
        if (!g.membros.some(function (f) { return trabalha(f, i); })) dias.push(i);
      }
      if (!dias.length) return;
      nova(geral, 'aviso', 'cobertura', g.rotulo + ' sem ninguém em ' + dias.length + (dias.length === 1 ? ' dia (' : ' dias (') + listaDatas(dias) + ')', { idx: dias[0] }, '');
    });

    if (liminar) {
      nova(geral, 'info', 'liminar', 'Dias de até 8h24 sem ' + L.rotuloAcordo() + ': permitido pelo STF até ' + L.transicao.fim.split('-').reverse().join('/'));
    }

    var fh = faseHoras(cfg.inicio);
    if (fh != null && cfg.horas > fh) {
      nova(geral, 'erro', 'fase', 'Em ' + (parseISO(cfg.inicio) ? parseISO(cfg.inicio).toLocaleDateString('pt-BR') : cfg.inicio) +
        ' o limite é de ' + fh + 'h, não ' + cfg.horas + 'h');
    }

    return { ok: erros === 0, erros: erros, avisos: avisos, porFunc: porFunc, geral: geral };
  }

  /* ---------- resumo ---------- */

  function resumo(sim) {
    var W = sim.config.semanas, N = 7 * W;
    var porFunc = {}, cobertura = rep(N, function () { return 0; }), coberturaGrupo = {}, coberturaTurno = {};
    var tAtual = 0, tProp = 0, folha = 0, somaPesos = 0, somaPond = 0, somaSimples = 0, nSimples = 0;

    sim.funcionarios.forEach(function (f) {
      var meta = metaSemanal(sim, f);
      var atualMin = totalAtual(f, sim) || meta;
      var tot = 0, w;
      for (w = 0; w < W; w++) tot += semana(sim, f, w).planejado;
      var propostaMin = W ? Math.round(tot / W) : 0;
      var divAtual = Math.round(atualMin / 60 * L.divisorPorHora);
      var divNovo = Math.round(meta / 60 * L.divisorPorHora);
      var sal = +f.salario || 0;
      var horaAtual = sal > 0 && divAtual > 0 ? sal / divAtual : null;
      var horaNova = sal > 0 && divNovo > 0 ? sal / divNovo : null;
      var aumentoPct = horaAtual && horaNova ? (horaNova / horaAtual - 1) * 100 : null;
      porFunc[f.id] = { atualMin: atualMin, propostaMin: propostaMin, divAtual: divAtual, divNovo: divNovo,
        horaAtual: horaAtual, horaNova: horaNova, aumentoPct: aumentoPct };
      tAtual += atualMin; tProp += propostaMin; folha += sal;
      if (aumentoPct != null) { somaPesos += sal; somaPond += sal * aumentoPct; }
      if (divNovo > 0) { somaSimples += (divAtual / divNovo - 1) * 100; nSimples++; }
    });

    agrupar(sim).forEach(function (g) {
      var arr = rep(N, function () { return 0; });
      g.membros.forEach(function (f) {
        for (var i = 0; i < N; i++) if (trabalhaReal(sim, f, i)) { arr[i]++; cobertura[i]++; }
      });
      coberturaGrupo[g.turno ? g.rotulo : g.nome] = arr;
      if (g.turno) {
        if (!coberturaTurno[g.turno]) coberturaTurno[g.turno] = rep(N, function () { return 0; });
        for (var j = 0; j < N; j++) coberturaTurno[g.turno][j] += arr[j];
      }
    });
    var temTurnos = ((sim.empresa && sim.empresa.turnos) || []).length > 0;

    return {
      coberturaTurno: temTurnos ? coberturaTurno : undefined,
      porFunc: porFunc,
      total: {
        atualMin: tAtual, propostaMin: tProp, reducaoMin: tAtual - tProp,
        reducaoPct: tAtual ? (tAtual - tProp) / tAtual * 100 : 0,
        aumentoHoraPct: somaPesos > 0 ? somaPond / somaPesos : (nSimples ? somaSimples / nSimples : null),
        folha: folha
      },
      cobertura: cobertura,
      coberturaGrupo: coberturaGrupo
    };
  }

  /* ---------- reforço de equipe ---------- */

  function reforco(sim) {
    var fechados = 0, d;
    for (d = 0; d < 7; d++) if (!diaEmp(sim, d).aberto) fechados++;
    var diasTrab = 7 - Math.max(2, fechados);
    var semanal = limites(sim).semanal;
    var faltamTot = 0, custo = 0;
    var porGrupo = agruparReforco(sim).map(function (g) {
      var dp = 0, minHoje = 0, ss = 0, ns = 0;
      g.membros.forEach(function (f) {
        for (var k = 0; k < 7; k++) {
          var t = (f.atual || [])[k];
          if (!valido(t)) continue;
          minHoje += minutosTurno(t, sim).computado;
          if (diaEmp(sim, k).aberto) dp++;
        }
        if (+f.salario > 0) { ss += +f.salario; ns++; }
      });
      var hoje = g.membros.length, precisa = hoje, faltam = 0;
      if (dp > 0 && diasTrab > 0) {
        precisa = Math.max(Math.ceil(dp / diasTrab), semanal > 0 ? Math.ceil(minHoje / semanal) : 0);
        faltam = Math.max(0, precisa - hoje);
      }
      var sm = ns ? ss / ns : 0;
      faltamTot += faltam; custo += faltam * sm;
      return { grupo: g.nome, turno: g.turno, hoje: hoje, precisa: precisa, faltam: faltam, salarioMedio: sm };
    });
    return { faltam: faltamTot, custoMes: custo, porGrupo: porGrupo };
  }

  /* Semanas 'curtas': quem trabalha num dia curto e fecha a semana abaixo da meta (ex.: 36h em vez de 40h). Só no modo automático.
     casos = pessoa-semanas; pessoasPorSemana = máx. numa mesma semana; minutos = total mais comum; comAcordo = fecharia a meta com acordoColetivo. */
  function semanasCurtas(sim) {
    var vazio = { casos: 0, pessoasPorSemana: 0, minutos: 0, falta: 0, dows: [], comAcordo: false };
    if (!sim || !sim.config || sim.config.modo === 'manual') return vazio;
    var dc = diasCurtos(sim);
    if (!dc.length) return vazio;
    var N = sim.config.semanas, casos = [], porSem = {}, freq = {}, dows = {}, w, d;
    sim.funcionarios.forEach(function (f) {
      if (!f.escala || f.escala.length < N * 7) return;
      for (w = 0; w < N; w++) {
        var meta = metaSemanal(sim, f), sm = semana(sim, f, w), toca = null;
        dc.forEach(function (x) { if (f.escala.charAt(w * 7 + x) === 'T') toca = toca == null ? [x] : toca.concat(x); });
        if (!toca || !(sm.planejado < meta)) continue;
        casos.push({ f: f, w: w, meta: meta, min: sm.planejado });
        porSem[w] = (porSem[w] || 0) + 1;
        freq[sm.planejado] = (freq[sm.planejado] || 0) + 1;
        toca.forEach(function (x) { dows[x] = 1; });
      }
    });
    if (!casos.length) return vazio;
    var best = null, bestN = 0, k;
    for (k in freq) if (freq[k] > bestN) { best = +k; bestN = freq[k]; }
    var rep = casos.filter(function (c) { return c.min === best; })[0];
    var comAcordo = false;
    if (!sim.config.acordoColetivo) {
      var c2 = { empresa: sim.empresa, funcionarios: sim.funcionarios, config: JSON.parse(JSON.stringify(sim.config)) };
      c2.config.acordoColetivo = true;
      comAcordo = casos.every(function (c) { return semana(c2, c.f, c.w).planejado >= c.meta; });
    }
    return {
      casos: casos.length,
      pessoasPorSemana: Math.max.apply(null, Object.keys(porSem).map(function (x) { return porSem[x]; })),
      minutos: best, falta: rep.meta - best,
      dows: Object.keys(dows).map(Number).sort(function (a, b) { return a - b; }), comAcordo: comAcordo
    };
  }

  /* Para cada item de reforco(sim).porGrupo, a lista (tamanho 'faltam') de funcionários-modelo a clonar.
     Modo 'cargo': o 1º membro do grupo. Modo 'equipe': rodízio pelos cargos do turno, dos que têm MENOS pessoas para os que têm mais. */
  function reforcoModelos(sim) {
    var r = reforco(sim), gs = agruparReforco(sim);
    return r.porGrupo.map(function (g, gi) {
      var mb = gs[gi] ? gs[gi].membros : [], out = [], k;
      if (!mb.length) return out;
      if (sim.config && sim.config.reforco === 'cargo') { for (k = 0; k < g.faltam; k++) out.push(mb[0]); return out; }
      var cs = {}, ordem = [];
      mb.forEach(function (f) { var c = chaveGrupo(f); if (!cs[c]) { cs[c] = []; ordem.push(c); } cs[c].push(f); });
      ordem = ordem.map(function (c, i) { return { c: c, i: i }; }).sort(function (a, b) { return cs[a.c].length - cs[b.c].length || a.i - b.i; }).map(function (x) { return x.c; });
      for (k = 0; k < g.faltam; k++) out.push(cs[ordem[k % ordem.length]][0]);
      return out;
    });
  }

  /* Pessoas trabalhando por dia da semana: hoje (f.atual), na escala atual (sem) e com o reforço (com).
     sem/com = MENOR nº de pessoas naquele dia ao longo das semanas (feriado fechado ignorado); 'com' roda gerar() numa cópia. */
  function reforcoDias(sim) {
    var r = reforco(sim), n = r.faltam, d, i;
    function minimos(s) {
      var cob = resumo(s).cobertura || [], m = [null, null, null, null, null, null, null];
      for (i = 0; i < cob.length; i++) {
        if (feriadoFechado(s, i)) continue;
        d = i % 7;
        if (m[d] == null || cob[i] < m[d]) m[d] = cob[i];
      }
      return m.map(function (v) { return v == null ? 0 : v; });
    }
    var sem = minimos(sim), com = sem;
    if (n > 0 && !(sim.config && sim.config.modo === 'manual')) {
      var c = JSON.parse(JSON.stringify(sim)), md = reforcoModelos(c), seq = 0;
      r.porGrupo.forEach(function (g, gi) {
        if (!(g.faltam > 0)) return;
        for (var k = 0; k < md[gi].length; k++) {
          var modelo = md[gi][k];
          c.funcionarios.push({
            id: 'r' + (++seq), nome: 'Reforço ' + seq, cargo: modelo.cargo, grupo: modelo.grupo, turno: modelo.turno || '',
            salario: g.salarioMedio, mulher: false, menor: false,
            atual: JSON.parse(JSON.stringify(modelo.atual || [])), base: modelo.base ? JSON.parse(JSON.stringify(modelo.base)) : null,
            fixos: {}, folgaPref: [], escala: '', travas: {}
          });
        }
      });
      gerar(c);
      com = minimos(c);
    }
    var dias = [];
    for (d = 0; d < 7; d++) {
      var hoje = 0;
      sim.funcionarios.forEach(function (f) { if (valido((f.atual || [])[d])) hoje++; });
      dias.push({ dow: d, aberto: !!diaEmp(sim, d).aberto, hoje: hoje, sem: sem[d], com: com[d] });
    }
    return { n: n, dias: dias };
  }

  /* ---------- sugestão de 40h ---------- */

  function sugestao40(sim) {
    if (!sim.funcionarios.length) return { viavel: false, motivo: 'Cadastre a equipe primeiro' };
    var s42 = JSON.parse(JSON.stringify(sim)), s40 = JSON.parse(JSON.stringify(sim));
    s42.config.horas = 42; s40.config.horas = 40;
    s42.config.ajuste = 'nenhum'; s40.config.ajuste = 'nenhum';
    gerar(s42); gerar(s40);

    function total(s) {
      var t = 0;
      s.funcionarios.forEach(function (f) { for (var w = 0; w < s.config.semanas; w++) t += semana(s, f, w).planejado; });
      return t;
    }
    var limite40 = 40 * 60;
    var jaAte40 = s42.funcionarios.every(function (f) { return metaSemanal(s42, f) <= limite40; });
    var t42 = total(s42), t40 = total(s40);
    var semGanho = t42 - t40 < 0.01 * t42;
    var erros40 = validar(s40).erros;

    if (erros40 > 0) return { viavel: false, motivo: 'Com 40h aparecem pendências' };
    if (jaAte40) return { viavel: true, motivo: 'A equipe já trabalha até 40h' };
    if (semGanho) return { viavel: true, motivo: 'O horário da empresa já cabe em 40h' };
    return { viavel: false, motivo: 'A equipe aproveita as 42h' };
  }

  // Há déficit que a saída/entrada/intervalo ajustados resolveriam? `minutos` = maior extra diário do modo 'saida'.
  function ajuste(sim) {
    if (!sim.funcionarios.length) return { precisa: false, minutos: 0 };
    var c = JSON.parse(JSON.stringify(sim)), W = c.config.semanas, precisa = false, max = 0;
    if (c.funcionarios.some(function (f) { return (f.escala || '').length < 7 * W; })) gerar(c);
    c.config.ajuste = 'nenhum';
    var sN = c.funcionarios.map(function (f) { var r = []; for (var w = 0; w < W; w++) r.push(semana(c, f, w)); return r; });
    ['saida', 'entrada', 'intervalo'].forEach(function (modo) {
      c.config.ajuste = modo;
      c.funcionarios.forEach(function (f, fi) {
        for (var w = 0; w < W; w++) {
          var sm = semana(c, f, w), sn = sN[fi][w];
          if (sm.planejado > sn.planejado) precisa = true;
          if (modo === 'saida') {
            for (var d = 0; d < 7; d++) max = Math.max(max, minutosTurno(sm.turnos[d], c).computado - minutosTurno(sn.turnos[d], c).computado);
          }
        }
      });
    });
    return { precisa: precisa, minutos: precisa ? max : 0 };
  }

  E.motor = {
    hm: hm, fmt: fmt, dur: dur,
    novaSim: novaSim, novoFunc: novoFunc, presets: presets,
    datas: datas, feriado: feriado, limites: limites, minutosTurno: minutosTurno,
    metaSemanal: metaSemanal, semana: semana, turnoDoDia: turnoDoDia, propostaInicial: propostaInicial,
    reforco: reforco, reforcoDias: reforcoDias, semanasCurtas: semanasCurtas, reforcoModelos: reforcoModelos, gerar: gerar, validar: validar, resumo: resumo, sugestao40: sugestao40, ajuste: ajuste, diasCurtos: diasCurtos, minimoDia: minimoDia,
    nomeGrupo: nomeGrupo, chaveGrupo: chaveGrupo, feriadoFechado: feriadoFechado, feriadosNoPeriodo: feriadosNoPeriodo
  };
})();
