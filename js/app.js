/* Escala — interface (estado, telas, eventos). Toda regra e cálculo vêm de Escala.motor. */
(function () {
'use strict';

var E = window.Escala || {};
var M = E.motor;
var LIM = { funcionarios: 300, nome: 80, texto: 60, empresa: 100, salarioMax: 1000000 };
var S = E.seguranca;   // sem Escala.seguranca o app não inicia (falha fechada; ver init)
if (S && S.limites) { LIM.funcionarios = S.limites.funcionarios || 300; LIM.salarioMax = S.limites.salarioMax || 1000000; }
function T(v, max) { return S.texto(v, max); }

/* ============================== utilitários ============================== */
function $(s, r) { return (r || document).querySelector(s); }
function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ESC[c]; }); }
function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
function pad2(n) { return (n < 10 ? '0' : '') + n; }
function dd(d) { return d ? pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1) : ''; }
function num2(v) {
  v = Number(v) || 0;
  var s = Math.abs(v).toFixed(2).split('.');
  s[0] = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (v < 0 ? '-' : '') + s[0] + ',' + s[1];
}
function brl(v) { return 'R$ ' + num2(v); }
function pct(v) { return (Math.round((Number(v) || 0) * 10) / 10).toString().replace('.', ',') + '%'; }
function plural(n, a, b) { return n + ' ' + (n === 1 ? a : b); }
function dur(m) { return M.dur(Math.round(Number(m) || 0)); }
function fmt(m) { return M.fmt(m); }
function maskCnpj(v) {
  var d = String(v).replace(/\D/g, '').slice(0, 14), s = d;
  if (d.length > 12) s = d.slice(0, 2) + '.' + d.slice(2, 5) + '.' + d.slice(5, 8) + '/' + d.slice(8, 12) + '-' + d.slice(12);
  else if (d.length > 8) s = d.slice(0, 2) + '.' + d.slice(2, 5) + '.' + d.slice(5, 8) + '/' + d.slice(8);
  else if (d.length > 5) s = d.slice(0, 2) + '.' + d.slice(2, 5) + '.' + d.slice(5);
  else if (d.length > 2) s = d.slice(0, 2) + '.' + d.slice(2);
  return s;
}
function debounce(fn, ms) {
  var t;
  var f = function () { clearTimeout(t); t = setTimeout(fn, ms); };
  f.cancel = function () { clearTimeout(t); };
  return f;
}
function turnoStr(t) {
  if (!t) return '';
  if (t.si == null || t.ri == null) return fmt(t.e) + '–' + fmt(t.s);
  return fmt(t.e) + '–' + fmt(t.si) + ' · ' + fmt(t.ri) + '–' + fmt(t.s);
}

var toastT;
function toast(msg, ms) {
  var t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(function () { t.hidden = true; }, ms || 3800);
}
function seguro(fn, msg) {
  try {
    var r = fn();
    if (r && typeof r.then === 'function') r.then(null, function (e) { console.error(e); toast(msg); });
  } catch (e) { console.error(e); toast(msg); }
}

var DIAS_LETRA = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'];
var DIAS_NOME = ['Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado', 'Domingo'];
var DIAS_CURTO = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
var RAMOS = [['comercio', 'Comércio'], ['servicos', 'Serviços'], ['industria', 'Indústria'], ['alimentacao', 'Restaurante/Bar'], ['saude', 'Saúde'], ['rural', 'Rural'], ['outro', 'Outro']];

var DEMO = [
  { nome: 'Ana Souza', cargo: 'Vendedor', salario: 1950, mulher: true },
  { nome: 'Bruno Lima', cargo: 'Vendedor', salario: 1950 },
  { nome: 'Carla Dias', cargo: 'Vendedor', salario: 2100, mulher: true },
  { nome: 'Diego Alves', cargo: 'Vendedor', salario: 2100 },
  { nome: 'Eliane Costa', cargo: 'Caixa', salario: 1850, mulher: true },
  { nome: 'Fábio Rocha', cargo: 'Caixa', salario: 1850 },
  { nome: 'Gabriel Nunes', cargo: 'Estoquista', salario: 1800 },
  { nome: 'Helena Prado', cargo: 'Estoquista', salario: 1800, mulher: true }
];

/* ============================== estado ============================== */
var sim;
var ext = { passo: 1, max: 1, presetId: null, presetManual: false, sujo: true, sig: '', gerou: false };
var ui = { sec: {}, lendo: false, horDiff: false, painel: null, semPainel: 0, editDia: null, mostraInfo: false, dlgFn: null, ultimoId: 0 };
var cache = { val: null, res: null, s40: null };

var ultSalvo = null;
var salvarAgora = function () {
  if (!sim || ui.semGravar) return;
  // simulação vazia: não guarda nada (e remove o que houver)
  if (!sim.funcionarios.length && !(sim.empresa && sim.empresa.nome)) { ultSalvo = null; lsDel('escala.sim'); return; }
  var corpo = JSON.stringify({ sim: sim, ext: ext });
  if (corpo === ultSalvo) return; // nada mudou desde o último salvamento (evita regravar ao sair da página)
  ultSalvo = corpo;
  var ok = lsSet('escala.sim', '{"ts":' + Date.now() + ',' + corpo.slice(1));
  if (!ok && !ui.avisouArmaz) { ui.avisouArmaz = true; toast('Seu navegador não guarda dados. Use Salvar arquivo para continuar depois.', 8000); }
  if (ok) histGuardar();
};

/* ---- histórico local: uma simulação por empresa (nome + CNPJ), até 20 ---- */
var hist = { lista: null };
var HIST_MAX = 20, HIST_DIAS = 30 * 86400000, DIAS_GUARDA = Math.round(HIST_DIAS / 86400000);
function histChave(s) {
  var e = s.empresa || {};
  return T(String(e.nome || '').toLowerCase(), 100) + '|' + String(e.cnpj || '').replace(/\D/g, '');
}
function histLer() {
  if (hist.lista) return hist.lista;
  var out = [];
  try {
    var raw = lsGet('escala.historico');
    if (raw && raw.length < 20000000) {
      var arr = JSON.parse(raw);
      if (Array.isArray(arr)) arr.slice(0, HIST_MAX).forEach(function (h) {
        if (!h || typeof h !== 'object') return;
        var q = +h.quando;
        if (!isFinite(q) || Date.now() - q > HIST_DIAS) return;
        var l = S.limpar(h.sim);
        if (!l || !l.funcionarios.length) return;
        out.push({ id: T(h.id, 140), nome: T(h.nome, 100), quando: q, sim: l, ext: limparExt(h.ext) });
      });
    }
  } catch (e) { console.error(e); out = []; }
  hist.lista = out;
  return out;
}
/* tira do aparelho, já ao abrir a página, os itens do histórico vencidos (30 dias) */
function expirarHist() {
  try {
    var raw = lsGet('escala.historico'); if (raw == null) return;
    var n = 0; try { var arr = JSON.parse(raw); n = Array.isArray(arr) ? Math.min(arr.length, HIST_MAX) : -1; } catch (e) { n = -1; }
    var l = histLer();
    if (!l.length) lsDel('escala.historico');
    else if (n !== l.length) histEscrever();
  } catch (e) { /* ok */ }
}
function histEscrever() {
  var l = hist.lista || [];
  while (true) {
    var ok = false;
    try { ok = lsSet('escala.historico', JSON.stringify(l)); } catch (e) { ok = false; }
    if (ok || !l.length) return ok;
    l.pop();   // sem espaço: descarta a mais antiga e tenta de novo
  }
}
function histGuardar(forcar) {
  try {
    if (ui.semHist || (!ext.gerou && !forcar) || !sim.funcionarios.some(temNome)) return;
    var l = histLer(), id = histChave(sim), antigo = ui.histId;
    if (antigo && antigo !== id) l = hist.lista = l.filter(function (h) { return h.id !== antigo; });
    ui.histId = id;
    var item = { id: id, nome: T(sim.empresa.nome || 'Sem nome', 100), quando: Date.now(), sim: JSON.parse(JSON.stringify(sim)), ext: JSON.parse(JSON.stringify(ext)) };
    l = hist.lista = l.filter(function (h) { return h.id !== id; });
    l.unshift(item);
    if (l.length > HIST_MAX) l.length = HIST_MAX;
    histEscrever();
  } catch (e) { console.error(e); }
}
function histRemover(id) {
  hist.lista = histLer().filter(function (h) { return h.id !== id; });
  if (ui.histId === id) ui.histId = null;
  histEscrever();
}
function histData(q) { var d = new Date(q); return pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1) + '/' + d.getFullYear(); }
function histListaHTML() {
  return '<ul class="hist">' + histLer().map(function (h) {
    var n = h.sim.funcionarios.filter(temNome).length;
    return '<li><button type="button" class="hist-abrir" data-act="hist-abrir" data-id="' + esc(h.id) + '"><b>' + esc(h.nome) + '</b><small>' + plural(n, 'pessoa', 'pessoas') + ' · ' + histData(h.quando) + '</small></button>' +
      '<button type="button" class="x" data-act="hist-rem" data-id="' + esc(h.id) + '" aria-label="Remover ' + esc(h.nome) + '">×</button></li>';
  }).join('') + '</ul>';
}
function histAbrir(id) {
  var h = null;
  histLer().forEach(function (x) { if (x.id === id) h = x; });
  if (!h) return;
  var l = S.limpar(JSON.parse(JSON.stringify(h.sim)));
  if (!l) { toast('Não consegui abrir essa simulação.'); return; }
  fecharDlg();
  sim = l;
  ext = { passo: 3, max: 3, presetId: null, presetManual: false, sujo: false, sig: '', gerou: true };
  for (var k in h.ext) ext[k] = h.ext[k];
  ext.passo = 3; ext.max = 3; ext.gerou = true; ext.sujo = false; ext.jorOk = true;
  if (pendSusp().length) ext.passo = 1;
  ui.painel = null; ui.reforcoN = 0; ui.histOculto = false; ui.histId = h.id; cache = { val: null, res: null, s40: null };
  ext.sig = calcSig();
  if (precisaGerar()) { sincGrupos(); aplicarJornada(); gerarSim(); }
  ui.horDiff = horariosDiferem();
  render(false); window.scrollTo(0, 0); salvarAgora();
}
function abrirHistDlg() {
  var d = $('#dlg');
  if (!histLer().length) { fecharDlg(); toast('Nenhuma simulação guardada.'); return; }
  d.innerHTML = '<div class="dlg base" role="dialog" aria-modal="true" aria-labelledby="dlg-t"><div class="conf-cab"><h2 id="dlg-t">Minhas simulações</h2><button type="button" class="x" data-act="dlg-nao" aria-label="Fechar">×</button></div>' + histListaHTML() + '</div>';
  d.hidden = false; ui.dlgFn = null; ui.histDlg = true;
}
var agendarSalvar = debounce(function () { salvarAgora(); }, 350);

function numIn(v, a, b) { v = +v; return isFinite(v) ? Math.max(a, Math.min(b, Math.round(v))) : null; }
function limparExt(e) {
  var o = {};
  if (!e || typeof e !== 'object') return o;
  var n;
  if ((n = numIn(e.passo, 1, 3)) != null) o.passo = n;
  if ((n = numIn(e.max, 1, 3)) != null) o.max = n;
  if ((n = numIn(e.curtoOculto, 0, 100000)) != null) o.curtoOculto = n;
  if (typeof e.presetId === 'string') o.presetId = T(e.presetId, 60);
  ['presetManual', 'sujo', 'gerou', 'avisouAcordo', 'jorOk'].forEach(function (k) { if (typeof e[k] === 'boolean') o[k] = e[k]; });
  if (typeof e.sig === 'string' && e.sig.length < 200000) o.sig = e.sig;
  if (Array.isArray(e.outra) && e.outra.length === 7) {
    o.outra = e.outra.map(function (t) {
      if (!t || typeof t !== 'object') return null;
      var tt = { e: numIn(t.e, 0, 2880), si: t.si == null ? null : numIn(t.si, 0, 2880), ri: t.ri == null ? null : numIn(t.ri, 0, 2880), s: numIn(t.s, 0, 2880) };
      return tt.e == null || tt.s == null ? null : tt;
    });
  }
  return o;
}
function carregar() {
  var raw = lsGet('escala.sim');
  if (!raw) return false;
  try {
    if (raw.length > 8000000) throw new Error('grande');
    var o = JSON.parse(raw);
    if (!o || typeof o !== 'object' || !o.sim) throw new Error('formato');
    if (typeof o.ts === 'number' && Date.now() - o.ts > HIST_DIAS) { lsDel('escala.sim'); return false; }
    var l = S.limpar(o.sim);
    if (!l) throw new Error('irrecuperável');
    sim = l;
    var x = limparExt(o.ext);
    for (var k in x) ext[k] = x[k];
    if (ext.max >= 3 || ext.presetManual) ext.jorOk = true;   // já escolheu como a equipe trabalha hoje
    return true;
  } catch (e) { console.error(e); lsDel('escala.sim'); ui.avisoRec = true; return false; }
}

function byId(id) {
  for (var i = 0; i < sim.funcionarios.length; i++) if (sim.funcionarios[i].id === id) return sim.funcionarios[i];
  return null;
}
function temNome(f) { return !!(f.nome && f.nome.trim()); }
function novoId() {
  var n = sim.funcionarios.length + 1, id;
  do { id = 'f' + (n++) + Math.random().toString(36).slice(2, 5); } while (byId(id));
  return id;
}
function criarFunc(p) {
  var f = M.novoFunc(p || {});
  if (!f.id || byId(f.id)) f.id = novoId();
  return f;
}

/* ============================== regras de fluxo (usam o motor) ============================== */
function abreDomingo() { return !!sim.empresa.funcionamento[6].aberto; }
function diasAbertos() { return sim.empresa.funcionamento.filter(function (d) { return d.aberto; }).length; }
function semanasAuto() {
  sim.config.semanas = (sim.empresa.ramo === 'comercio' && abreDomingo()) ? 6 : 4;
}
function sincGrupos() {
  sim.funcionarios.forEach(function (f) { if (!f._gManual) f.grupo = (f.cargo || '').trim(); });
}
function listaTurnos() { return (sim.empresa && Array.isArray(sim.empresa.turnos)) ? sim.empresa.turnos : []; }
function turnoDe(f) {
  var ts = listaTurnos();
  for (var i = 0; i < ts.length; i++) if (ts[i].id === f.turno) return ts[i];
  return null;
}
function presetAtual() {
  if (ext.presetId === 'turnos' && listaTurnos().length) return { id: 'turnos', nome: 'Turnos diferentes', dias: listaTurnos()[0].dias };
  if (ext.presetId === 'outra') return { id: 'outra', nome: 'Outra', dias: ext.outra || [null, null, null, null, null, null, null] };
  var ps = M.presets, p = null;
  for (var i = 0; i < ps.length; i++) if (ps[i].id === ext.presetId) p = ps[i];
  return p || ps[0];
}
function calcSig() {
  return JSON.stringify([presetAtual().id, ext.presetManual, sim.empresa.funcionamento,
    sim.funcionarios.map(function (f) { return [f.id, f._turno || null, !!f._atualManual, f.turno || '']; }), listaTurnos(), ext.presetId === 'outra' ? ext.outra : null]);
}
/* horário da lista num dia curto (ex.: sábado até 12h): corta na hora em que a empresa fecha.
   Nos demais dias o horário da lista vale inteiro — quem trabalha à tarde/noite não pode ser cortado pelo horário padrão da empresa. */
function turnoNoDia(t, d) {
  if (!t || !d || !d.aberto) return null;
  var r = { e: t.e, si: t.si, ri: t.ri, s: t.s };
  if (t.s > 1440 || !(d.fecha > t.e) || d.fecha >= t.s) return r;
  var ns = d.fecha;
  if (t.si != null && t.ri != null) {
    if (ns <= t.si) { r.si = null; r.ri = null; r.s = ns; }
    else if (ns <= t.ri) { r.s = t.si; r.si = null; r.ri = null; }
    else r.s = ns;
  } else r.s = ns;
  return r.s - r.e > 0 ? r : null;
}
function diasDaLista(t) {
  var ct = [];
  try { ct = (typeof M.diasCurtos === 'function' && M.diasCurtos(sim)) || []; } catch (e) { ct = []; }
  return sim.empresa.funcionamento.map(function (d, i) {
    if (!d.aberto) return null;
    return ct.indexOf(i) >= 0 ? turnoNoDia(t, d) : { e: t.e, si: t.si, ri: t.ri, s: t.s };
  });
}
/* jornada de hoje que o passo 2 vai aplicar à pessoa (mesma regra de aplicarJornada, sem mexer no estado) */
function jornadaDe(f) {
  if (f._atualManual && Array.isArray(f.atual)) return f.atual;
  var tn = listaTurnos().length ? (turnoDe(f) || listaTurnos()[0]) : null;
  if (tn) return clone(tn.dias);
  if (f._turno && !ext.presetManual) return diasDaLista(f._turno);
  return clone(presetAtual().dias);
}
function aplicarJornada() {
  var sig = calcSig();
  if (sig === ext.sig) return;
  ext.sig = sig;
  var p = presetAtual();
  ext.presetId = p.id;
  sim.funcionarios.forEach(function (f) {
    if (f._atualManual) return;
    var tn = listaTurnos().length ? (turnoDe(f) || listaTurnos()[0]) : null;
    if (tn) f.turno = tn.id;
    f.atual = jornadaDe(f);
    M.propostaInicial(sim, f);
  });
}
function precisaGerar() {
  var n = sim.config.semanas * 7;
  return sim.funcionarios.some(function (f) { return !f.escala || f.escala.length !== n; });
}
function manual() { return sim.config.modo === 'manual'; }
/* modo manual: nunca chama gerar; só garante o tamanho de f.escala */
function padraoSemana(f) {
  var r = '';
  for (var d = 0; d < 7; d++) r += (f.fixos && f.fixos[d]) ? 'T' : 'F';
  return r;
}
function ajustarSemanasManual() {
  var n = sim.config.semanas * 7;
  sim.funcionarios.forEach(function (f) {
    var e = f.escala || '';
    if (e.length === n) return;
    var base = e.length >= 7 ? e.slice(0, 7) : padraoSemana(f);
    if (e.length > n) e = e.slice(0, n);
    while (e.length < n) e += base.charAt(e.length % 7);
    f.escala = e;
  });
}
function setEscalaDia(f, d, ch) {
  var a = (f.escala || '').split('');
  for (var i = d; i < a.length; i += 7) a[i] = ch;
  f.escala = a.join('');
  if (f.travas) for (var k in f.travas) if (+k % 7 === d) delete f.travas[k];
}
function entrarManual() {
  sim.funcionarios.forEach(function (f) {
    var s = M.semana(sim, f, 0);
    f.fixos = {};
    for (var d = 0; d < 7; d++) if (s.turnos[d]) f.fixos[d] = clone(s.turnos[d]);
    f.escala = '';
    f.travas = {};
  });
  sim.config.modo = 'manual';
  ajustarSemanasManual();
}
function voltarAuto() {
  sim.funcionarios.forEach(function (f) { f.fixos = {}; f.travas = {}; });
  sim.config.modo = 'auto';
  gerarSim();
  recalc3({ topo: true, full: true });
  toast('Escala refeita.');
}
function gerarSim() {
  if (manual()) ajustarSemanasManual(); else sim = M.gerar(sim) || sim;
  cache.s40 = null;
}
function prepararEscala() {
  if (ext.sujo || precisaGerar()) {
    sincGrupos();
    aplicarJornada();
    gerarSim();
    ext.sujo = false;
  }
  ext.gerou = true;
}
/* ---- nomes que não parecem de pessoa (rede de segurança; Escala.importar.nomeSuspeito) ---- */
function suspeito(t) {
  try { return E.importar && typeof E.importar.nomeSuspeito === 'function' ? (E.importar.nomeSuspeito(String(t == null ? '' : t)) || '') : ''; } catch (e) { return ''; }
}
function pendSusp() {
  var c = ui.certos || (ui.certos = {});
  return sim.funcionarios.filter(function (f) { return temNome(f) && suspeito(f.nome) && c[f.id] !== f.nome; });
}
function suspHTML() {
  var n = pendSusp().length;
  return n ? '<div class="faixa susp" role="alert"><span class="fx-t">' + (n === 1 ? '1 nome não parece de pessoa.' : n + ' nomes não parecem de pessoas.') + '</span><div class="chips"><button type="button" class="btn mini" data-act="susp-rem">Remover</button><button type="button" class="btn mini" data-act="susp-ok">Estão certos</button></div></div>' : '';
}
function avisaSusp() {
  var b = $('#susp-box'); if (!b) return;
  b.scrollIntoView({ block: 'center', behavior: 'smooth' });
  var f = b.firstChild; if (f) { f.classList.add('pisca'); setTimeout(function () { f.classList.remove('pisca'); }, 1800); }
}
/* ---- rede de segurança da jornada de hoje (passo 2): passa de 44h na semana ou não bate com as horas da lista ---- */
function totalSemana(dias) {
  var n = 0;
  (dias || []).forEach(function (t) { if (t) { try { n += M.minutosTurno(t, sim).relogio; } catch (e) { /* ok */ } } });
  return n;
}
function pendJorn() {
  var a = [], b = [];
  sim.funcionarios.forEach(function (f) {
    if (!temNome(f)) return;
    var tot = totalSemana(jornadaDe(f));
    if (!tot) return;
    if (tot > 2640) a.push({ f: f, tot: tot });
    if (f._horas > 0 && Math.abs(tot - f._horas * 60) > 60) b.push({ f: f, tot: tot });
  });
  var sig = JSON.stringify([a.map(function (x) { return [x.f.id, x.tot]; }), b.map(function (x) { return [x.f.id, x.tot, x.f._horas]; })]);
  return { a: a, b: b, sig: sig, pend: (a.length || b.length) && sig !== ui.jornOk };
}
function jornHTML() {
  if (!ext.jorOk) return '';
  var p = pendJorn();
  if (!p.pend) return '';
  var t = [], naB = {};
  p.b.forEach(function (x) { naB[x.f.id] = 1; });
  var a = p.a.filter(function (x) { return !naB[x.f.id]; });   // quem já aparece na frase da lista não é repetido
  if (a.length) {
    var mx = Math.max.apply(null, a.map(function (x) { return x.tot; }));
    t.push('A jornada de hoje de ' + (a.length === 1 ? esc(T(a[0].f.nome, 40)) : a.length + ' pessoas') + ' passa de 44h na semana (' + M.dur(mx) + ').');
  }
  if (p.b.length) {
    t.push('A lista diz ' + M.dur(Math.round(p.b[0].f._horas * 60)) + ' por semana, mas os horários somam ' + M.dur(p.b[0].tot) + ' (' + plural(p.b.length, 'pessoa', 'pessoas') + ').');
  }
  return '<div class="faixa susp" role="alert"><span class="fx-t">' + t.join(' ') + '</span><div class="chips"><button type="button" class="btn mini" data-act="jorn-ok">Está certo</button></div></div>';
}
function avisaJorn() {
  var b = $('#jorn-box'); if (!b || !b.firstChild) return;
  b.scrollIntoView({ block: 'center', behavior: 'smooth' });
  var f = b.firstChild; f.classList.add('pisca'); setTimeout(function () { f.classList.remove('pisca'); }, 1800);
}
function avisaJorOk() {
  var b = $('.bloco.jor-bloco'); if (!b) return;
  b.scrollIntoView({ block: 'center', behavior: 'smooth' });
  b.classList.add('pisca'); setTimeout(function () { b.classList.remove('pisca'); }, 1800);
  toast('Escolha como a equipe trabalha hoje.');
}
function limparEquipe() {
  sim.funcionarios = sim.funcionarios.filter(temNome);
}

/* ============================== navegação ============================== */
function podeIr(p) {
  if (p === 1) return true;
  var tem = sim.funcionarios.some(temNome);
  if (p === 2) return tem && ext.max >= 2;
  return tem && ext.max >= 3;
}
function ir(p) {
  if (ext.passo === 1 && p !== 1 && pendSusp().length) { avisaSusp(); return; }
  if (ext.passo === 1 && p !== 1) limparEquipe();
  if (p !== 1 && !sim.funcionarios.length) { toast('Adicione ao menos uma pessoa.'); return; }
  if (p === 3 && ext.passo !== 3) {
    if (!ext.jorOk) { if (ext.passo === 2) { avisaJorOk(); return; } p = 2; }
    else if (pendJorn().pend) { if (ext.passo === 2) { avisaJorn(); return; } p = 2; }
  }
  if (p === 2) ui.horDiff = horariosDiferem();
  if (p === 3) {
    try { prepararEscala(); } catch (e) { console.error(e); toast('Não foi possível gerar a escala.'); return; }
  }
  ui.painel = null; ui.editDia = null;
  ext.passo = p;
  ext.max = Math.max(ext.max, p);
  render(false);
  window.scrollTo(0, 0);
  salvarAgora();
  navBuf();
}
function horariosDiferem() {
  var ab = sim.empresa.funcionamento.filter(function (d, i) { return d.aberto && i < 5; });
  return ab.some(function (d) { return d.abre !== ab[0].abre || d.fecha !== ab[0].fecha; });
}

/* ============================== render geral ============================== */
function renderPassos() {
  var nomes = ['Equipe', 'Empresa', 'Escala'], h = '';
  for (var i = 1; i <= 3; i++) {
    var atual = ext.passo === i, alc = !atual && podeIr(i);
    h += '<button type="button" class="passo' + (atual ? ' atual' : alc ? ' ok' : '') + '" data-act="passo" data-p="' + i + '"' +
      (atual ? ' aria-current="step"' : '') + (!atual && !alc ? ' disabled' : '') + '><span class="n">' + i + '</span><span class="t">' + nomes[i - 1] + '</span></button>';
    if (i < 3) h += '<span class="sep" aria-hidden="true"></span>';
  }
  $('#passos').innerHTML = h;
}
function render(manterScroll) {
  try { ui.emRender = true; renderInterno(manterScroll); }
  catch (e) { console.error(e); mostrarRecuperacao(); }
  finally { ui.emRender = false; }
}
function renderInterno(manterScroll) {
  if (ext.passo !== 1 && !sim.funcionarios.some(temNome)) { ext.passo = 1; ext.max = 1; }
  var y = window.scrollY, main = $('#main');
  renderPassos();
  var h = ext.passo === 1 ? render1() : ext.passo === 2 ? render2() : render3();
  main.innerHTML = h;
  document.body.classList.toggle('p3', ext.passo === 3);
  if (ext.passo === 3) recalc3({ topo: true, full: true });
  else renderPainel();
  tabTotais();
  acoesBase();
  if (ext.passo === 3) setTimeout(iniciarDicas, 600);
  if (manterScroll !== false) window.scrollTo(0, y);
  agendarSalvar();
}

/* ============================== passo 1 — Equipe ============================== */
function toque() { try { return window.matchMedia('(pointer: coarse)').matches; } catch (e) { return false; } }
var ICONE_UP = '<svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg>';

var IC = {
  mais: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  pessoa: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M19 7v6M16 10h6"/></svg>',
  baixar: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>',
  clipe: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11.5l-8 8a5 5 0 0 1-7-7l9-9a3.3 3.3 0 0 1 4.7 4.7l-9 9a1.7 1.7 0 0 1-2.4-2.4l8-8"/></svg>',
  lixo: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>',
  cadeado: '<svg width="12" height="14" viewBox="0 0 12 14" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="1.5" y="6" width="9" height="7" rx="1.5"/><path d="M3.5 6V4a2.5 2.5 0 0 1 5 0v2"/></svg>'
};
/* ---- ajuda "?" (um só componente; todos os textos aqui) ---- */
var AJUDA = {
  acordo: function () {
    var c = sim.config, lim = c.horas === 42 && E.leis && E.leis.transicao && E.leis.transicao.semAcordo === 'liminar';
    return { t: 'Acordo de compensação de horas', l: [
      'É um combinado por escrito para trabalhar um pouco mais em alguns dias e menos em outros, sem hora extra. Pode ser feito com cada funcionário ou com o sindicato.',
      'Sim: o sistema pode usar dias de até 10h para fechar a semana (ex.: 4 dias de 9h + sábado de 4h).',
      'Não: nenhum dia passa de 8h' + (lim ? ' (8h24 nas 42h, por decisão do STF, até 15/12/2027)' : '') + '.',
      'Não vale para atividade insalubre nem para menor de 18.',
      'Se a convenção da sua categoria proibir o acordo individual, vale a convenção.'] };
  },
  folgasmedia: function () { return { t: 'Compensar folgas', l: [
    'Só vale se a convenção ou o acordo coletivo da categoria permitir.',
    'Sim: uma semana pode ter 1 folga, desde que o mês feche com a média de 2 por semana e ninguém trabalhe mais de 6 dias seguidos.'] }; },
  feriados: function () { return { t: 'Abre nos feriados?', l: [
    'Fecha: ninguém trabalha e o dia não conta como folga da semana.',
    'Abre: quem trabalhar recebe em dobro ou ganha outro dia de folga. No comércio, só com autorização na convenção coletiva.'] }; },
  horas: function () { return { t: '42h ou 40h', l: [
    '42h: limite da lei de 16/12/2026 a 15/12/2027.',
    '40h: obrigatório a partir de 16/12/2027; a empresa pode adotar antes.'] }; },
  folgas: function () { return { t: 'Folgas', l: [
    'Rodízio: as folgas mudam de uma semana para outra, e o sistema reveza entre a equipe.',
    'Fixas: cada pessoa folga sempre nos mesmos dias da semana.'] }; },
  pico: function () { return { t: 'Dias de maior movimento', l: [
    'Marque os dias em que a empresa vende ou atende mais.',
    'O sistema evita dar folga a muita gente nesses dias.'] }; },
  minimo: function () { return { t: 'Quantas pessoas no dia curto?', l: [
    'É o mínimo de gente que precisa trabalhar nesse dia.',
    'Quanto menos gente no dia, mais pessoas folgam nele e mais horas sobram para os outros dias.'] }; },
  turnos: function () { return { t: 'Turnos diferentes', l: [
    'Use quando a equipe não entra e sai no mesmo horário (ex.: Manhã e Tarde).',
    'Cada turno tem seu horário, e as folgas são divididas dentro de cada turno para não faltar gente.'] }; },
  cobre: function () { return { t: 'Quem cobre a folga?', l: [
    'Qualquer colega: a conta de reforço considera a equipe toda.',
    'Só o mesmo cargo: cada cargo precisa ter gente suficiente para cobrir os seus.'] }; },
  modo: function () { return { t: 'Automática ou Manual', l: [
    'Automática: o sistema monta as folgas e os horários.',
    'Manual: você monta tudo; o sistema só confere a lei e faz as contas.'] }; }
};
function ajudaBtn(k) {
  return '<button type="button" class="aj-q" data-act="ajuda" data-v="' + k + '" aria-label="O que é isso?"><span aria-hidden="true">?</span></button>';
}
function abrirAjuda(k) {
  var f = AJUDA[k]; if (!f) return;
  var o = f(), d = $('#dlg'), volta = !d.hidden && d.querySelector('.dlg.ref') ? 'reforco' : null;
  d.classList.remove('grande');
  d.innerHTML = '<div class="dlg ajuda" role="dialog" aria-modal="true" aria-labelledby="dlg-t"><h2 id="dlg-t">' + esc(o.t) + '</h2>' +
    o.l.map(function (x) { return '<p>' + esc(x) + '</p>'; }).join('') +
    '<div class="dlg-ac"><button type="button" class="btn pri" data-act="dlg-nao">Entendi</button></div></div>';
  d.classList.add('sheet'); d.hidden = false; ui.dlgFn = null; ui.aposAjuda = volta;
  var b = d.querySelector('[data-act="dlg-nao"]'); if (b) b.focus();
}
function parNS(act, on, extra) {
  return '<div class="seg peq" role="group" aria-label="' + esc(extra) + '"><button type="button" data-act="' + act + '" data-v="nao" aria-pressed="' + !on + '">Não</button><button type="button" data-act="' + act + '" data-v="sim" aria-pressed="' + !!on + '">Sim</button></div>';
}
function perguntaNS(rot, ajk, act, on) {
  return '<div class="perg"><span class="perg-t">' + esc(rot) + ajudaBtn(ajk) + '</span>' + parNS(act, on, rot) + '</div>';
}
/* lista colada: 'nome', 'nome<TAB>cargo<TAB>salário', uma pessoa por linha */
function salarioTexto(t) {
  var s = String(t || '').replace(/[^\d,.]/g, '');
  if (!s) return 0;
  if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  var n = parseFloat(s);
  return isFinite(n) ? Math.max(0, Math.min(LIM.salarioMax, n)) : 0;
}
function colarPessoas(texto, linAtual) {
  var ls = String(texto || '').split(/\r?\n/).map(function (x) { return x.replace(/\s+$/, ''); }).filter(function (x) { return x.trim(); });
  if (!ls.length) return;
  var novos = [], f, cap;
  ls.forEach(function (x) {
    var c = x.split('\t');
    var nome = T(c[0], LIM.nome); if (!nome) return;
    novos.push({ nome: nome, cargo: T(c[1] || '', LIM.texto), salario: salarioTexto(c[2]) });
  });
  if (!novos.length) return;
  var atual = linAtual ? byId(linAtual.dataset.id) : null;
  if (atual && !atual.nome) { var p = novos.shift(); atual.nome = p.nome; if (p.cargo) atual.cargo = p.cargo; if (p.salario) atual.salario = p.salario; }
  cap = Math.max(0, LIM.funcionarios - sim.funcionarios.length);
  if (novos.length > cap) { toast('Máximo de ' + LIM.funcionarios + ' pessoas.'); novos = novos.slice(0, cap); }
  novos.forEach(function (p) { sim.funcionarios.push(criarFunc({ nome: p.nome, cargo: p.cargo, salario: p.salario })); });
  var lp = S.limpar(sim); if (lp) sim = lp;
  ext.sujo = true; render(true);
}

function render1() {
  var fs = sim.funcionarios;
  if (ui.lendo) {
    return '<section class="estreito"><div class="card centro"><div class="spin" aria-hidden="true"></div><strong>Lendo…</strong></div></section>';
  }
  if (!fs.length) {
    var temH = histLer().length > 0;
    return '<section class="estreito ini" data-drop><h1 class="tit">Quem trabalha na empresa?</h1><div class="ini-col">' +
      '<button type="button" class="ini-pri" data-act="add">' + IC.pessoa + '<span><b>Digitar a equipe</b><small>Nome, cargo e salário. Leva poucos minutos.</small></span></button>' +
      '<small class="ini-rot">Prefere usar planilha?</small><div class="ini-par">' +
      '<button type="button" class="ini-sec" data-act="modelo">' + IC.baixar + '<span><b>Baixar modelo</b><small>Planilha para preencher</small></span></button>' +
      '<button type="button" class="ini-sec ini-anexo" id="drop" data-act="importar">' + IC.clipe + '<span><b>Anexar lista</b><small>Excel, CSV, PDF ou Word</small></span></button></div>' +
      '<button type="button" class="link ini-ex" data-act="exemplo">Ver exemplo</button>' +
      '<em class="priv">' + IC.cadeado + 'Seus dados ficam só neste aparelho. <button type="button" class="link" data-act="m-priv">Saiba mais</button></em></div>' +
      (temH ? '<div class="card hist-card"><div class="hist-cab"><h2>Continuar</h2></div>' + histListaHTML() + '</div>' : '') + '</section>';
  }
  var h = '<section class="estreito"><div class="lista-topo"><h1 class="tit">Equipe</h1><span class="cont" id="cont">' + contador() + '</span></div>' +
    '<div class="links-linha"><button type="button" class="btn mini" data-act="importar">' + IC.clipe + ' Anexar lista</button>' +
    '<button type="button" class="btn mini" data-act="modelo">' + IC.baixar + ' Baixar modelo</button>' +
    (ui.ultimo && ui.ultimo.bruto ? '<button type="button" class="link" data-act="conf-abrir">Colunas erradas? Ajustar</button>' : '') + '</div>' +
    '<div id="susp-box">' + suspHTML() + '</div><div class="card lista" data-drop><div class="lin cab" aria-hidden="true"><span>Nome</span><span>Cargo</span><span class="dir">Salário</span><span></span></div>' +
    '<div id="lista">' + fs.map(linha1).join('') + '</div>' +
    (fs.length >= LIM.funcionarios ? '<button type="button" class="add" disabled>máx. ' + LIM.funcionarios + '</button>' : '<button type="button" class="add" data-act="add">+ Adicionar pessoa</button>') + '</div>' +
    '<datalist id="cargos">' + cargosDigitados().map(function (c) { return '<option value="' + esc(c) + '">'; }).join('') + '</datalist>' +
    '<div class="acao-fim"><p class="falta" id="falta"' + (fs.some(temNome) ? ' hidden' : '') + '>Adicione ao menos 1 pessoa</p><button type="button" class="btn pri grande" id="continuar" data-act="continuar"' + (fs.some(temNome) ? '' : ' disabled') + '>Continuar: Empresa</button></div></section>';
  return h;
}
function cargosDigitados() {
  var v = {}, r = [];
  sim.funcionarios.forEach(function (f) { var c = f.cargo; if (c && !v[c.toLowerCase()]) { v[c.toLowerCase()] = 1; r.push(c); } });
  return r.slice(0, 40);
}
function contador() {
  var n = sim.funcionarios.filter(temNome).length;
  return plural(n, 'pessoa', 'pessoas');
}
function linha1(f) {
  return '<div class="lin" data-id="' + esc(f.id) + '">' +
    '<input class="in nome' + (temNome(f) && suspeito(f.nome) && !(ui.certos && ui.certos[f.id] === f.nome) ? ' susp' : '') + '" data-k="nome" maxlength="80" value="' + esc(f.nome) + '" placeholder="Nome" aria-label="Nome" autocomplete="off" autocapitalize="words" enterkeyhint="next">' +
    '<input class="in cargo" data-k="cargo" maxlength="60" value="' + esc(f.cargo) + '" placeholder="Cargo" aria-label="Cargo" list="cargos" autocomplete="off" autocapitalize="words" enterkeyhint="next">' +
    '<label class="salw"><span aria-hidden="true">R$</span><input class="in sal" data-k="salario" inputmode="decimal" enterkeyhint="done" autocomplete="off" value="' + (f.salario > 0 ? num2(f.salario) : '') + '" placeholder="opcional" aria-label="Salário em reais"></label>' +
    '<button type="button" class="x" data-act="rem" aria-label="Remover ' + esc(f.nome || 'pessoa') + '">×</button></div>';
}
function atualizaEstado1() {
  var c = $('#cont'); if (c) c.textContent = contador();
  var tn = sim.funcionarios.some(temNome);
  var b = $('#continuar'); if (b) b.disabled = !tn;
  var fl = $('#falta'); if (fl) fl.hidden = tn;
  var sb = $('#susp-box'); if (sb) {
    sb.innerHTML = suspHTML();
    $$('.lin[data-id]').forEach(function (l) {
      var f = byId(l.dataset.id), nm = l.querySelector('.nome');
      if (f && nm) nm.classList.toggle('susp', temNome(f) && !!suspeito(f.nome) && !(ui.certos && ui.certos[f.id] === f.nome));
    });
  }
  acoesBase();
}
/* linha de ações logo acima do rodapé: só aparece quando há algo guardado */
function algoGuardado() { return sim.funcionarios.some(temNome) || histLer().length > 0; }
function acoesBase() {
  var el = $('#acoes-base'); if (!el) return;
  var on = algoGuardado();
  el.hidden = !on;
  el.innerHTML = on ? '<button type="button" class="btn mini" data-act="m-nova">' + IC.mais + ' Nova simulação</button>' +
    '<button type="button" class="btn mini perigo-s" data-act="m-apagar">' + IC.lixo + ' Apagar meus dados</button>' : '';
}
function adicionarVazio() {
  if (sim.funcionarios.length >= LIM.funcionarios) { toast('Máximo de ' + LIM.funcionarios + ' pessoas.'); return; }
  var f = criarFunc({ nome: '' });
  sim.funcionarios.push(f);
  ext.sujo = true;
  render(true);
  if (!sim.funcionarios.some(temNome) && sim.funcionarios.length === 1) window.scrollTo(0, 0);
  var el = $('.lin[data-id="' + f.id + '"] .nome');
  if (el) el.focus();
}
function adicionarLinhas(linhas, lote) {
  if (lote) sim.funcionarios = sim.funcionarios.filter(function (f) { return f._lote !== lote; });
  var cap = Math.max(0, LIM.funcionarios - sim.funcionarios.length);
  if (linhas.length > cap) { ui.nota = 'Limite de ' + LIM.funcionarios + ' pessoas.'; linhas = linhas.slice(0, cap); }
  linhas.forEach(function (l) {
    var f = criarFunc({ nome: T(l.nome, LIM.nome), cargo: T(l.cargo, LIM.texto), grupo: T(l.grupo, LIM.texto), salario: Math.max(0, Math.min(LIM.salarioMax, +l.salario || 0)), mulher: !!l.mulher, menor: !!l.menor });
    if (l.turno) f._turno = l.turno;
    if (+l.horasSemanais > 0 && +l.horasSemanais <= 168) f._horas = +l.horasSemanais;
    if (l.grupo) f._gManual = true;
    if (lote) f._lote = lote;
    sim.funcionarios.push(f);
  });
  var lp = S.limpar(sim); if (lp) sim = lp;
  ext.sujo = true;
  turnosDosImportados();
}
/* lista com horários diferentes por pessoa: vira 'Turnos diferentes' (até 4 horários distintos) */
function turnosDosImportados() {
  if (listaTurnos().length) return;
  var chaves = [], mapa = {};
  sim.funcionarios.forEach(function (f) {
    if (!f._turno) return;
    var k = JSON.stringify([f._turno.e, f._turno.si, f._turno.ri, f._turno.s]);
    if (!mapa[k]) { mapa[k] = f._turno; chaves.push(k); }
  });
  if (chaves.length < 2 || chaves.length > 4) return;
  chaves.sort(function (a, b) { return mapa[a].e - mapa[b].e; });
  var usados = {}, ts = [];
  chaves.forEach(function (k, i) {
    var t = mapa[k], h = (t.e % 1440) / 60, nome = h < 12 ? 'Manhã' : h < 18 ? 'Tarde' : 'Noite';
    if (usados[nome]) nome += ' ' + (usados[nome] + 1);
    usados[nome.split(' ')[0]] = (usados[nome.split(' ')[0]] || 0) + 1;
    mapa[k].id = 't' + (i + 1);
    ts.push({ id: 't' + (i + 1), nome: nome, dias: diasDaLista(t) });
  });
  sim.empresa.turnos = ts;
  sim.funcionarios.forEach(function (f) {
    if (!f._turno) return;
    var k = JSON.stringify([f._turno.e, f._turno.si, f._turno.ri, f._turno.s]);
    f.turno = mapa[k].id;
  });
  ext.presetId = 'turnos'; ext.presetManual = true;
}
function receberArquivos(fl, itens) {
  if (!fl || !fl.length) return;
  try {
    var en = itens && itens[0] && itens[0].webkitGetAsEntry && itens[0].webkitGetAsEntry();
    if (en && en.isDirectory) { toast('Pastas não servem. Solte um arquivo.'); return; }
  } catch (e) { /* ok */ }
  var f = fl[0];
  if (f.type && /^(image|video|audio)\//.test(f.type)) { toast('Isso não é uma lista. Use Excel, CSV ou PDF.'); return; }
  if (fl.length > 1) ui.nota = 'Só um arquivo por vez; usei o primeiro.';
  importarArquivo(f);
}
function importarArquivo(file) {
  if (!file) return;
  // arquivo salvo pelo próprio sistema (simulação .json) solto na área da lista: abre a simulação
  if (/\.json$/i.test(file.name || '') || file.type === 'application/json') { abrirJson(file); return; }
  if (!E.importar || !E.importar.arquivo) { toast('Leitura de arquivos indisponível.'); return; }
  ui.lendo = true; render(false);
  var p;
  try { p = E.importar.arquivo(file); } catch (e) { p = Promise.reject(e); }
  Promise.resolve(p).then(function (r) {
    ui.lendo = false;
    var linhas = (r && r.linhas) || [], av = (r && r.avisos) || [], br = r && r.bruto;
    ui.lote = (ui.lote || 0) + 1;
    ui.ultimo = br ? { bruto: br, lote: ui.lote } : null; ui.confSalvo = null;
    render(false);
    if (!linhas.length) {
      if (br) { abrirConf(); return; }
      toast('Não encontrei ninguém nesse arquivo.' + (av[0] ? ' ' + av[0] : ''), 5000); return;
    }
    ui.imp = { linhas: linhas.slice(), susp: ((r && r.suspeitas) || []).slice(), lote: ui.lote, ver: false, tem: !!br };
    abrirImp();
  }, function (e) {
    console.error(e);
    ui.lendo = false; render(false);
    toast(T((e && e.message) || 'Não consegui ler esse arquivo.', 160), 6000);
  });
}

/* ---- confirmação da importação: "Estes são os funcionários?" ---- */
function impSusp(l) { return !String(l.nome == null ? '' : l.nome).trim() || !!suspeito(l.nome); }
function impBtn() {
  var m = ui.imp, b = $('#dlg [data-act="imp-sim"]'); if (!m || !b) return;
  var n = m.linhas.length;
  b.textContent = 'Sim, importar ' + n; b.disabled = !n;
}
function abrirImp() {
  var m = ui.imp, d = $('#dlg'); if (!m) return;
  var rol = 0, cp = d.querySelector('.imp-corpo'); if (cp) rol = cp.scrollTop;
  var n = m.linhas.length, h = '<div class="dlg imp" role="dialog" aria-modal="true" aria-labelledby="dlg-t"><h2 id="dlg-t">Estes são os funcionários?</h2><p class="imp-sub">Corrija o nome ou toque em × para tirar.</p><div class="imp-corpo"><ul class="imp-lista imp-edit">';
  m.linhas.forEach(function (l, i) {
    h += '<li class="imp-lin"><input class="in imp-nome' + (impSusp(l) ? ' susp' : '') + '" data-imp-i="' + i + '" maxlength="' + LIM.nome + '" value="' + esc(l.nome) + '" aria-label="Nome" autocomplete="off">' +
      (l.cargo ? '<small>' + esc(T(l.cargo, LIM.texto)) + '</small>' : '') +
      '<button type="button" class="x" data-act="imp-rem" data-i="' + i + '" aria-label="Remover ' + esc(T(l.nome || 'linha', 40)) + '">×</button></li>';
  });
  h += '</ul>';
  if (m.susp.length) {
    h += '<div class="imp-susp"><span>' + (m.susp.length === 1 ? '1 linha ficou de fora (não parece nome).' : m.susp.length + ' linhas ficaram de fora (não parecem nomes).') + '</span> <button type="button" class="link" data-act="imp-ver">' + (m.ver ? 'ocultar' : 'ver') + '</button>';
    if (m.ver) {
      h += '<ul class="imp-fora">' + m.susp.slice(0, 30).map(function (s, i) {
        var tx = [s.nome, s.cargo, s.grupo].filter(function (x) { return x != null && String(x) !== ''; }).join(' · ');
        return '<li><span>' + esc(T(tx, 60)) + '</span><button type="button" class="btn mini" data-act="imp-inc" data-i="' + i + '">incluir</button></li>';
      }).join('') + '</ul>';
    }
    h += '</div>';
  }
  h += '</div><p class="imp-aviso" id="imp-aviso" role="alert" hidden></p>' +
    (m.linhas.some(function (l) { return l.turno; }) ? '' : '<p class="imp-sem">Não achei horários na lista. Você informa no próximo passo.</p>');
  h += '<div class="dlg-ac">' + (m.tem ? '<button type="button" class="btn" data-act="imp-ajustar">Não, ajustar</button>' : '<button type="button" class="btn" data-act="dlg-nao">Cancelar</button>') +
    '<button type="button" class="btn pri" data-act="imp-sim"' + (n ? '' : ' disabled') + '>Sim, importar ' + n + '</button></div></div>';
  d.innerHTML = h; d.classList.add('sheet'); d.hidden = false; ui.dlgFn = null;
  var c2 = d.querySelector('.imp-corpo'); if (c2) c2.scrollTop = rol;
}
/* "Sim": nome vazio sai; nome que não parece de pessoa avisa uma vez (e rola até ele); no segundo toque segue
   (e o passo 1 ainda mostra a faixa "N nomes não parecem de pessoas") */
function importarConfirmado() {
  var m = ui.imp; if (!m) return;
  m.linhas = m.linhas.filter(function (l) { return String(l.nome == null ? '' : l.nome).trim(); });
  var ruins = m.linhas.filter(impSusp), sig = JSON.stringify(ruins.map(function (l) { return l.nome; }));
  if (ruins.length && m.avisou !== sig) {
    m.avisou = sig;
    var av = $('#imp-aviso');
    if (av) { av.textContent = (ruins.length === 1 ? '1 nome não parece de pessoa.' : ruins.length + ' nomes não parecem de pessoas.') + ' Corrija, toque em × ou toque em Sim de novo.'; av.hidden = false; }
    var ins = $$('#dlg .imp-nome'), alvo = null;
    ins.forEach(function (x) { var l = m.linhas[+x.dataset.impI]; if (l && impSusp(l)) { x.classList.add('susp'); if (!alvo) alvo = x; } });
    if (alvo) { try { alvo.scrollIntoView({ block: 'center' }); } catch (e) { /* ok */ } alvo.focus(); }
    return;
  }
  if (!m.linhas.length) { impBtn(); return; }
  ui.imp = null;
  fecharDlg();
  concluirImport(m.linhas, m.lote);
}
function gravarImport(linhas, lote) {
  adicionarLinhas(linhas, lote); render(false);
  var nt = ui.nota ? ui.nota + ' ' : ''; ui.nota = '';
  toast(nt + plural(linhas.length, 'pessoa importada', 'pessoas importadas') + '.'); agendarSalvar();
}
/* depois de confirmar as pessoas: se a lista trouxe horários, confirma os horários também */
function concluirImport(linhas, lote) {
  if (linhas.some(function (l) { return l && l.turno; })) { ui.hor = { linhas: linhas.slice(), lote: lote, ver: false, inc: {} }; abrirHor(); return; }
  gravarImport(linhas, lote);
}

/* ---- confirmação dos horários da lista: "Os horários estão certos?" ---- */
function horSusp(t) {
  try { return E.importar && typeof E.importar.horarioSuspeito === 'function' ? (E.importar.horarioSuspeito(t) || '') : ''; } catch (e) { return ''; }
}
function trabTurno(t) { return t.s - t.e - (t.si != null && t.ri != null ? t.ri - t.si : 0); }
function horGrupos(m) {
  var mapa = {}, gs = [];
  m.linhas.forEach(function (l) {
    if (!l || !l.turno) return;
    var k = JSON.stringify([l.turno.e, l.turno.si, l.turno.ri, l.turno.s]);
    if (!mapa[k]) { mapa[k] = { k: k, t: l.turno, ls: [], mot: horSusp(l.turno) }; gs.push(mapa[k]); }
    mapa[k].ls.push(l);
  });
  gs.sort(function (a, b) { return a.t.e - b.t.e; });
  return gs;
}
function horMotivo(g) {
  return g.mot === 'longo' ? M.dur(Math.max(0, trabTurno(g.t))) + ' no dia' : g.mot === 'curto' ? 'menos de 1h' : g.mot === 'ordem' ? 'horas fora de ordem' : 'intervalo estranho';
}
function abrirHor() {
  var m = ui.hor, d = $('#dlg'); if (!m) return;
  var gs = horGrupos(m), ok = gs.filter(function (g) { return !g.mot || m.inc[g.k]; }), fora = gs.filter(function (g) { return g.mot && !m.inc[g.k]; });
  var cobertas = 0; ok.forEach(function (g) { cobertas += g.ls.length; });
  var sem = m.linhas.length - cobertas;
  var h = '<div class="dlg imp" role="dialog" aria-modal="true" aria-labelledby="dlg-t"><h2 id="dlg-t">Os horários estão certos?</h2>';
  if (ok.length) {
    h += '<ul class="imp-lista hor">';
    ok.slice(0, 6).forEach(function (g) {
      h += '<li><b>' + esc(turnoStr(g.t)) + '</b><small>' + esc(M.dur(Math.max(0, trabTurno(g.t)))) + ' por dia · ' + (g.ls.length === 1 ? esc(T(g.ls[0].nome, LIM.nome)) : g.ls.length + ' pessoas') + '</small></li>';
    });
    h += '</ul>' + (ok.length > 6 ? '<p class="imp-mais">e mais ' + (ok.length - 6) + (ok.length - 6 === 1 ? ' horário' : ' horários') + '</p>' : '');
  }
  if (fora.length) {
    h += '<div class="imp-susp"><span>' + (fora.length === 1 ? '1 horário ficou de fora (' + esc(horMotivo(fora[0])) + ').' : fora.length + ' horários ficaram de fora.') + '</span> <button type="button" class="link" data-act="hor-ver">' + (m.ver ? 'ocultar' : 'ver') + '</button>';
    if (m.ver) {
      h += '<ul class="imp-fora">' + fora.slice(0, 30).map(function (g) {
        return '<li><span>' + esc(turnoStr(g.t)) + ' · ' + esc(horMotivo(g)) + '</span><button type="button" class="btn mini" data-act="hor-inc" data-k="' + esc(g.k) + '">incluir</button></li>';
      }).join('') + '</ul>';
    }
    h += '</div>';
  }
  if (sem > 0 && ok.length) h += '<p class="imp-sem">' + (sem === 1 ? '1 pessoa sem horário' : sem + ' pessoas sem horário') + ': você escolhe no próximo passo.</p>';
  h += '<div class="dlg-ac">' + (ok.length ? '<button type="button" class="btn" data-act="hor-nao">Não, informo depois</button><button type="button" class="btn pri" data-act="hor-sim">Sim, usar</button>' :
    '<button type="button" class="btn pri" data-act="hor-nao">Continuar sem horários</button>') + '</div></div>';
  d.innerHTML = h; d.classList.add('sheet'); d.hidden = false; ui.dlgFn = null;
  var b = d.querySelector('.dlg-ac .pri'); if (b) b.focus();
}
function horConcluir(usar) {
  var m = ui.hor; ui.hor = null; if (!m) return;
  var aceitos = {};
  if (usar) horGrupos(m).forEach(function (g) { if (!g.mot || m.inc[g.k]) aceitos[g.k] = 1; });
  if (Object.keys(aceitos).length) ext.jorOk = true;
  var linhas = m.linhas.map(function (l) {
    if (!l || !l.turno) return l;
    if (usar && aceitos[JSON.stringify([l.turno.e, l.turno.si, l.turno.ri, l.turno.s])]) return l;
    var c = {}; for (var k in l) c[k] = l[k];
    c.turno = null; c.horasSemanais = null;
    return c;
  });
  fecharDlg();
  gravarImport(linhas, m.lote);
}

/* ---- conferência de colunas ---- */
function camposImp() {
  return (E.importar && E.importar.campos) || [{ id: 'nome', rotulo: 'Nome' }, { id: 'cargo', rotulo: 'Cargo' }, { id: 'grupo', rotulo: 'Setor' }, { id: 'salario', rotulo: 'Salário' }, { id: 'sexo', rotulo: 'Sexo' }, { id: 'nascimento', rotulo: 'Nascimento' }, { id: 'horas', rotulo: 'Horas' }, { id: 'horario', rotulo: 'Horário' }];
}
function abrirConf(salvo) {
  var u = ui.ultimo; if (!u || !u.bruto) return;
  var br = u.bruto, mp = br.mapa ? clone(br.mapa) : { cabecalho: 0, colunas: {} };
  if (salvo && salvo.mapa) mp = clone(salvo.mapa);   // volta da lista editável com as mesmas colunas
  mp.colunas = mp.colunas || {};
  ui.conf = { aba: salvo && salvo.aba != null ? salvo.aba : (br.aba || 0), mapa: mp, lote: u.lote };
  renderConf();
}
function confMatriz() { var b = ui.ultimo.bruto; return (b.abas[ui.conf.aba] || b.abas[0]).matriz || []; }
function renderConf() {
  var c = ui.conf, d = $('#dlg'), br = ui.ultimo.bruto, mz = confMatriz(), campos = camposImp();
  var res = { linhas: [] };
  try { res = E.importar.tabela(mz, c.mapa) || res; } catch (e) { console.error(e); }
  c.n = (res.linhas || []).length; c.res = res; c.fora = (res.suspeitas || []).length;
  var cab = c.mapa.cabecalho, ini = Math.max(0, (cab >= 0 ? cab : 0) - 2), fim = Math.min(mz.length, ini + 12), ncol = 0, i, j;
  for (i = ini; i < fim; i++) ncol = Math.max(ncol, (mz[i] || []).length);
  ncol = Math.min(ncol, 16);
  var h = '<div class="dlg conf" role="dialog" aria-modal="true" aria-labelledby="dlg-t"><div class="conf-cab"><h2 id="dlg-t">Confira as colunas</h2><button type="button" class="x" data-act="conf-cancel" aria-label="Fechar">×</button></div>';
  if (br.abas && br.abas.length > 1) {
    h += '<div class="chips conf-abas">' + br.abas.map(function (a, k) { return '<button type="button" class="chip peq" data-act="conf-aba" data-v="' + k + '" aria-pressed="' + (k === c.aba) + '">' + esc(a.nome || 'Aba ' + (k + 1)) + '</button>'; }).join('') + '</div>';
  }
  h += '<div class="conf-dica"><div><strong>Escolha, acima de cada coluna, o que ela contém.</strong><small>Se a planilha tem uma linha de títulos, toque nela.</small></div><label class="sw-l"><input type="checkbox" data-act="conf-sem"' + (cab === -1 ? ' checked' : '') + '><span>Não tem linha de títulos</span></label></div>';
  h += '<div class="conf-tab"><table><thead><tr>';
  for (j = 0; j < ncol; j++) {
    var at = null;
    campos.forEach(function (f) { if (c.mapa.colunas[f.id] === j) at = f.id; });
    h += '<th><select data-conf-col="' + j + '" aria-label="Coluna ' + (j + 1) + '"><option value="">—</option>' + campos.map(function (f) { return '<option value="' + esc(f.id) + '"' + (f.id === at ? ' selected' : '') + '>' + esc(f.rotulo) + '</option>'; }).join('') + '</select></th>';
  }
  h += '</tr></thead><tbody>';
  for (i = ini; i < fim; i++) {
    h += '<tr data-conf-lin="' + i + '"' + (i === cab ? ' class="cab"' : '') + '>';
    for (j = 0; j < ncol; j++) h += '<td' + (j === c.mapa.colunas.nome && i > cab && String((mz[i] || [])[j] == null ? '' : (mz[i] || [])[j]).trim() && suspeito((mz[i] || [])[j]) ? ' class="susp"' : '') + ' title="' + esc((mz[i] || [])[j]) + '">' + esc((mz[i] || [])[j]) + '</td>';
    h += '</tr>';
  }
  h += '</tbody></table></div>';
  var ruim = c.mapa.colunas.nome != null && c.n === 0;   // só trava quando não há nenhum nome válido; com 1 ou mais, a lista editável deixa tirar o que sobrou
  var ok = c.mapa.colunas.nome != null && c.n > 0;
  h += '<div class="conf-rod"><span class="conf-n' + (ruim ? ' susp' : '') + '">' + (ruim ? 'Esta coluna não tem nomes de pessoas. Toque na coluna dos nomes.' : plural(c.n, 'pessoa', 'pessoas') + (c.fora ? ' · ' + plural(c.fora, 'linha', 'linhas') + ' de fora' : '')) + '</span><div class="dlg-ac"><button type="button" class="btn" data-act="conf-cancel">Cancelar</button>' +
    '<button type="button" class="btn pri" data-act="conf-ok"' + (ok ? '' : ' disabled') + '>Continuar' + (c.n ? ' com ' + c.n : '') + '</button></div></div></div>';
  var rolX = 0, rolY = 0, tb = $('.conf-tab', d); if (tb) { rolX = tb.scrollLeft; rolY = tb.scrollTop; }
  d.innerHTML = h; d.hidden = false; ui.dlgFn = null; d.classList.add('grande');
  tb = $('.conf-tab', d); if (tb) { tb.scrollLeft = rolX; tb.scrollTop = rolY; }
}
function fecharConf() { var d = $('#dlg'); d.hidden = true; d.classList.remove('grande'); ui.conf = null; }
function confSelecionar(j, id) {
  var cs = ui.conf.mapa.colunas;
  Object.keys(cs).forEach(function (k) { if (cs[k] === j || k === id) delete cs[k]; });
  if (id) cs[id] = j;
  renderConf();
}

/* ============================== passo 2 — Empresa ============================== */
/* ---- mínimo de pessoas em dia curto (motor: diasCurtos / minimoDia) ---- */
function curtos() {
  if (typeof M.diasCurtos !== 'function' || typeof M.minimoDia !== 'function') return [];
  var np = sim.funcionarios.filter(temNome).length, e = sim.empresa, r = [];
  try { r = np >= 2 ? (M.diasCurtos(sim) || []) : []; } catch (x) { r = []; }
  if (Array.isArray(e.minimo)) { for (var d = 0; d < 7; d++) if (r.indexOf(d) < 0 && e.minimo[d] != null) e.minimo[d] = null; }
  return r;
}
function minimoHTML(d, compacto) {
  var np = sim.funcionarios.filter(temNome).length, v = 1;
  try { v = M.minimoDia(sim, d); } catch (x) { v = 1; }
  v = Math.max(1, Math.min(np, +v || 1));
  var nome = DIAS_NOME[d].toLowerCase().replace('-feira', '');
  var ctl = '<div class="ctrl-esq"><button type="button" class="mais" data-act="minimo" data-d="' + d + '" data-v="-1" aria-label="Menos uma pessoa no ' + nome + '"' + (v <= 1 ? ' disabled' : '') + '>−</button>' +
    '<b class="nsem">' + v + '</b><button type="button" class="mais" data-act="minimo" data-d="' + d + '" data-v="1" aria-label="Mais uma pessoa no ' + nome + '"' + (v >= np ? ' disabled' : '') + '>+</button></div>';
  if (compacto) return '<div class="aj-sec"><small>Pessoas no ' + nome + ajudaBtn('minimo') + '</small>' + ctl + '</div>';
  return bloco('Quantas pessoas no ' + nome + '?' + ajudaBtn('minimo'), ctl + '<p class="dica-min">Menos gente no ' + nome + ' = mais horas na semana.</p>', 'min');
}
/* textos do acordo de compensação de horas (um só lugar; seguem leis.compensacao.individual) */
function indiv() { return !!(E.leis && E.leis.compensacao && E.leis.compensacao.individual); }
function rotAcordo() { return E.leis && E.leis.rotuloAcordo ? E.leis.rotuloAcordo() : 'acordo coletivo'; }
function avisoAcordo() {
  if (!indiv() || ext.avisouAcordo) return;
  ext.avisouAcordo = true;
  toast('Faça o acordo por escrito. Não vale para atividade insalubre nem para menor de 18.', 6000);
}
function acordoHTML() {
  var c = sim.config, h = perguntaNS(indiv() ? 'Tem acordo de compensação de horas?' : 'Tem acordo ou convenção coletiva (sindicato) de compensação de horas?', 'acordo', 'acordo', !!c.acordoColetivo);
  if (c.acordoColetivo) h += '<div class="sub">' + perguntaNS('Convenção ou acordo coletivo permite compensar folgas?', 'folgasmedia', 'folgasmedia', !!c.folgasMedia) + '</div>';
  return h;
}
/* ---- feriados (motor: feriadosNoPeriodo / feriadoFechado) ---- */
function feriadosPer() {
  if (typeof M.feriadosNoPeriodo !== 'function') return [];
  try { return M.feriadosNoPeriodo(sim) || []; } catch (x) { return []; }
}
function feriadoFech(i) {
  if (typeof M.feriadoFechado !== 'function') return false;
  try { return !!M.feriadoFechado(sim, i); } catch (x) { return false; }
}
function feriadosSeg() {
  var ab = sim.empresa.feriados === 'abre';
  return '<div class="seg peq" role="group" aria-label="Abre nos feriados"><button type="button" data-act="feriados" data-v="fecha" aria-pressed="' + !ab + '">Não</button><button type="button" data-act="feriados" data-v="abre" aria-pressed="' + ab + '">Sim</button></div>';
}
function feriadosAjHTML() {
  return feriadosPer().length ? '<div class="aj-sec"><small>Abre nos feriados' + ajudaBtn('feriados') + '</small>' + feriadosSeg() + '</div>' : '';
}
function bloco(t, corpo, extra) {
  return '<section class="card bloco' + (extra ? ' ' + extra : '') + '"><h2>' + t + '</h2>' + corpo + '</section>';
}
function render2() {
  var e = sim.empresa, fn = e.funcionamento, nab = diasAbertos();
  var h = '<section class="estreito"><h1 class="tit">Empresa</h1>';

  h += bloco('Nome da empresa',
    '<div class="campos"><input class="in" data-e="nome" maxlength="100" value="' + esc(e.nome) + '" placeholder="Nome" aria-label="Nome da empresa" autocomplete="organization" autocapitalize="words" enterkeyhint="next">' +
    '<input class="in cnpj" data-e="cnpj" maxlength="18" value="' + esc(e.cnpj) + '" placeholder="CNPJ (opcional)" inputmode="numeric" aria-label="CNPJ" autocomplete="off" enterkeyhint="done"></div>');

  h += bloco('Ramo', '<div class="chips">' + RAMOS.map(function (r) {
    return '<button type="button" class="chip" data-act="ramo" data-v="' + r[0] + '" aria-pressed="' + (e.ramo === r[0]) + '">' + r[1] + '</button>';
  }).join('') + '</div>');

  var dias = '<div class="dias">' + fn.map(function (d, i) {
    return '<button type="button" class="dia" data-act="dia" data-d="' + i + '" aria-pressed="' + !!d.aberto + '" title="' + DIAS_NOME[i] + '">' + DIAS_LETRA[i] + '</button>';
  }).join('') + '</div>';
  var hor = '';
  if (nab) {
    var util = [], k;
    for (k = 0; k < 5; k++) if (fn[k].aberto) util.push(k);
    function par(attr, id, d, rot) {
      return '<input type="time" data-' + attr + '="' + id + '" value="' + fmt(d.abre) + '" aria-label="Abre ' + rot + '"> às <input type="time" data-' + attr + '="' + id.replace('abre', 'fecha') + '" value="' + fmt(d.fecha) + '" aria-label="Fecha ' + rot + '">';
    }
    if (!ui.horDiff) {
      hor = '<div class="hor-dias">';
      if (util.length) {
        var gl = util.length === 5 ? 'Seg a sex' : util.map(function (x) { return DIAS_CURTO[x]; }).join(', ');
        hor += '<div class="hor-dia"><span class="gl">' + gl + '</span>' + par('hg', 'u:abre', fn[util[0]], gl) + '</div>';
      }
      [5, 6].forEach(function (x) { if (fn[x].aberto) hor += '<div class="hor-dia"><span class="gl">' + DIAS_CURTO[x] + '</span>' + par('hd', x + ':abre', fn[x], DIAS_NOME[x]) + '</div>'; });
      hor += '</div>' + (util.length > 1 ? '<button type="button" class="link" data-act="difhor">horários diferentes por dia</button>' : '');
    } else {
      hor = '<div class="hor-dias">' + fn.map(function (d, i) {
        if (!d.aberto) return '';
        return '<div class="hor-dia"><span class="gl">' + DIAS_CURTO[i] + '</span>' + par('hd', i + ':abre', d, DIAS_NOME[i]) + '</div>';
      }).join('') + '</div><button type="button" class="link" data-act="difhor">agrupar de seg a sex</button>';
    }
  } else hor = '<p class="dica-aviso">Marque ao menos um dia.</p>';
  h += bloco('Quando abre?', dias + hor);
  curtos().forEach(function (d) { h += minimoHTML(d, false); });
  var fp = feriadosPer();
  if (fp.length) h += bloco('Abre nos feriados? <small class="etq">' + esc(fp.map(function (x) { return x.data; }).join(' e ')) + '</small>' + ajudaBtn('feriados'), feriadosSeg(), 'feri');

  var temLista = sim.funcionarios.some(function (f) { return temNome(f) && f._turno; });
  var jo = !!ext.jorOk, listaOn = jo && temLista && !listaTurnos().length && !ext.presetManual;
  h += bloco('Como a equipe trabalha hoje?' + ajudaBtn('turnos'), '<div class="chips jor">' +
    (temLista ? '<button type="button" class="chip" data-act="preset" data-v="lista" aria-pressed="' + listaOn + '">Da lista</button>' : '') +
    M.presets.map(function (p) {
    return '<button type="button" class="chip" data-act="preset" data-v="' + esc(p.id) + '" aria-pressed="' + (jo && !listaOn && ext.presetId !== 'turnos' && presetAtual().id === p.id) + '">' + esc(p.nome) + '</button>';
  }).join('') + '<button type="button" class="chip" data-act="preset" data-v="outra" aria-pressed="' + (jo && ext.presetId === 'outra') + '">Outra</button>' +
    '<button type="button" class="chip" data-act="preset" data-v="turnos" aria-pressed="' + (jo && ext.presetId === 'turnos') + '">Turnos diferentes</button></div>' +
    (listaOn ? listaResumoHTML() : '') +
    (ext.presetId === 'outra' ? '<div class="outra">' + tabSem('pre', null) + '</div>' : '') +
    (ext.presetId === 'turnos' ? turnosHTML() : ''), 'jor-bloco');
  h += '<div id="jorn-box">' + jornHTML() + '</div>';

  if (nab >= 6) {
    var dcs = curtos();
    h += bloco('Dias de maior movimento <small class="etq">evitamos folgas nesses dias</small>' + ajudaBtn('pico'), '<div class="chips">' + fn.map(function (d, i) {
      if (!d.aberto || dcs.indexOf(i) >= 0) return '';   // no dia curto vale a pergunta 'Quantas pessoas…'
      return '<button type="button" class="chip" data-act="pico" data-d="' + i + '" aria-pressed="' + (e.pico.indexOf(i) >= 0) + '" title="' + DIAS_NOME[i] + '">' + DIAS_CURTO[i] + '</button>';
    }).join('') + '</div>');
    var fx = sim.config.folgas === 'fixa';
    h += bloco('Folgas' + ajudaBtn('folgas'), '<div class="opcoes"><button type="button" class="opc" data-act="folgas" data-v="rodizio" aria-pressed="' + !fx + '"><b>Rodízio</b><span>As folgas mudam toda semana</span></button>' +
      '<button type="button" class="opc" data-act="folgas" data-v="fixa" aria-pressed="' + fx + '"><b>Fixas</b><span>Cada um folga sempre nos mesmos dias</span></button></div>');
  }

  if (abreDomingo()) {
    h += bloco('Quem é mulher? <small class="etq">domingo de folga a cada 2 semanas</small>', '<div class="chips">' +
      sim.funcionarios.filter(temNome).map(function (f) {
        return '<button type="button" class="chip" data-act="mulher" data-id="' + esc(f.id) + '" aria-pressed="' + !!f.mulher + '">' + esc(f.nome) + '</button>';
      }).join('') + '</div>');
  }

  h += '<section class="card bloco bloco-perg">' + acordoHTML() + '</section>';

  h += '<div class="acao-fim"><button type="button" class="btn pri grande" data-act="gerar"' + (nab ? '' : ' disabled') + '>Ver a escala</button></div></section>';
  return h;
}

/* resumo do horário da lista em uso: 'seg a sex 08:00–18:00 · sáb 08:00–12:00 · 44h na semana' (um por horário distinto, até 3) */
function resumoLista(t) {
  var dias = diasDaLista(t), runs = [], i;
  function hr(x) { return x ? fmt(x.e) + '–' + fmt(x.s) : ''; }
  for (i = 0; i < 7; i++) {
    if (!dias[i]) continue;
    var ult = runs[runs.length - 1];
    if (ult && ult.fim === i - 1 && ult.h === hr(dias[i])) ult.fim = i;
    else runs.push({ ini: i, fim: i, h: hr(dias[i]) });
  }
  var nm = DIAS_CURTO.map(function (x) { return x.toLowerCase(); });
  var txt = runs.map(function (r) {
    var d = r.ini === r.fim ? nm[r.ini] : (r.fim === r.ini + 1 ? nm[r.ini] + ' e ' + nm[r.fim] : nm[r.ini] + ' a ' + nm[r.fim]);
    return d + ' ' + r.h;
  });
  return txt.join(' · ') + (txt.length ? ' · ' : '') + M.dur(totalSemana(dias)) + ' na semana';
}
function listaResumoHTML() {
  var mapa = {}, ks = [];
  sim.funcionarios.forEach(function (f) {
    if (!temNome(f) || !f._turno) return;
    var k = JSON.stringify([f._turno.e, f._turno.si, f._turno.ri, f._turno.s]);
    if (!mapa[k]) { mapa[k] = { t: f._turno, n: 0 }; ks.push(k); }
    mapa[k].n++;
  });
  ks.sort(function (a, b) { return mapa[a].t.e - mapa[b].t.e; });
  var h = '<ul class="lista-res">' + ks.slice(0, 3).map(function (k) {
    return '<li>' + esc(resumoLista(mapa[k].t)) + (ks.length > 1 ? ' <small>' + plural(mapa[k].n, 'pessoa', 'pessoas') + '</small>' : '') + '</li>';
  }).join('') + '</ul>';
  return h + (ks.length > 3 ? '<p class="imp-mais">e mais ' + (ks.length - 3) + (ks.length - 3 === 1 ? ' horário' : ' horários') + '</p>' : '');
}

/* ---- turnos diferentes ---- */
function novoTurnoId() {
  for (var n = 1; n <= 9; n++) { var id = 't' + n; if (!listaTurnos().some(function (t) { return t.id === id; })) return id; }
  return 't' + Date.now();
}
function diasDoPreset(id) {
  var ps = M.presets;
  for (var i = 0; i < ps.length; i++) if (ps[i].id === id) return clone(ps[i].dias);
  return null;
}
function ativarTurnos() {
  if (!Array.isArray(sim.empresa.turnos)) sim.empresa.turnos = [];
  if (!sim.empresa.turnos.length) {
    var base = presetAtual().dias || [null, null, null, null, null, null, null];
    // 2º turno: mesma carga, intervalo de 1h, terminando quando a empresa fecha
    var tarde = base.map(function (t, dow) {
      if (!t) return null;
      var iv = t.si == null ? 0 : Math.min(60, t.ri - t.si), dur = t.s - t.e - (t.si == null ? 0 : t.ri - t.si);
      var fn = sim.empresa.funcionamento[dow] || {}, s = fn.aberto && fn.fecha > t.s ? fn.fecha : t.s + 360, e = s - dur - iv;
      if (!(fn.aberto && fn.fecha > t.s) || e <= t.e) return clone(t);   // não cabe outro turno no horário da empresa: começa igual e o usuário ajusta
      return iv ? { e: e, si: e + 240, ri: e + 240 + iv, s: s } : { e: e, si: null, ri: null, s: s };
    });
    sim.empresa.turnos = [{ id: 't1', nome: 'Manhã', dias: clone(base) }, { id: 't2', nome: 'Tarde', dias: tarde }];
  }
  ext.presetId = 'turnos'; ext.presetManual = true;
  sim.funcionarios.forEach(function (f) { if (!turnoDe(f)) f.turno = sim.empresa.turnos[0].id; });
}
function desativarTurnos() {
  sim.empresa.turnos = [];
  sim.funcionarios.forEach(function (f) { f.turno = ''; delete f._atualManual; });
}
function atribuirTurno(f, id) {
  var t = null;
  listaTurnos().forEach(function (x) { if (x.id === id) t = x; });
  if (!t) return;
  f.turno = id; delete f._atualManual;
  f.atual = clone(t.dias);
  M.propostaInicial(sim, f);
}
function resumoTurno(t) {
  var n = 0, p = null;
  (t.dias || []).forEach(function (x) { if (x) { n++; if (!p) p = x; } });
  return n ? plural(n, 'dia', 'dias') + ' · ' + turnoStr(p) : 'sem horário';
}
function turnosHTML() {
  var ts = listaTurnos(), h = '<div class="turnos">';
  ts.forEach(function (t, i) {
    h += '<div class="turno"><div class="turno-cab"><input class="in" data-tn-nome="' + i + '" maxlength="30" value="' + esc(t.nome) + '" placeholder="Nome do turno" aria-label="Nome do turno ' + (i + 1) + '">' +
      '<select class="sel-tn" data-tn-pre="' + i + '" aria-label="Modelo de horário"><option value="">Modelo…</option>' + M.presets.map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.nome) + '</option>'; }).join('') + '</select>' +
      (ts.length > 2 ? '<button type="button" class="x" data-act="tn-rem" data-d="' + i + '" aria-label="Remover ' + esc(t.nome) + '">×</button>' : '') + '</div>' +
      '<details data-sec="tn' + i + '"' + (ui.sec['tn' + i] ? ' open' : '') + '><summary><span data-tn-sum="' + i + '">' + esc(resumoTurno(t)) + '</span></summary>' + tabSem('tn' + i, null) + '</details></div>';
  });
  if (ts.length < 4) h += '<button type="button" class="link" data-act="tn-add">+ turno</button>';
  var cargos = [], mapa = {};
  sim.funcionarios.filter(temNome).forEach(function (f) {
    var c = (f.cargo || '').trim() || 'Equipe';
    if (!mapa[c]) { mapa[c] = []; cargos.push(c); }
    mapa[c].push(f);
  });
  h += '<h3 class="tn-sub">Quem trabalha em cada turno?</h3>';
  cargos.forEach(function (c, ci) {
    var todos = mapa[c].length > 1 ? '<span class="tn-todos"><small>todos:</small>' + ts.map(function (t) { return '<button type="button" class="chip peq" data-act="tn-todos" data-g="' + ci + '" data-v="' + esc(t.id) + '">' + esc(t.nome) + '</button>'; }).join('') + '</span>' : '';
    h += '<div class="tn-grupo"><div class="tn-gcab"><b>' + esc(c) + '</b>' + todos + '</div>' +
      mapa[c].map(function (f) {
        return '<div class="tn-pessoa"><span class="tn-nome">' + esc(f.nome) + '</span><div class="chips">' + ts.map(function (t) {
          return '<button type="button" class="chip peq" data-act="tn-set" data-id="' + esc(f.id) + '" data-v="' + esc(t.id) + '" aria-pressed="' + (f.turno === t.id) + '">' + esc(t.nome) + '</button>';
        }).join('') + '</div></div>';
      }).join('') + '</div>';
  });
  ui.tnCargos = cargos.map(function (c) { return mapa[c].map(function (f) { return f.id; }); });
  return h + '</div>';
}

/* ============================== passo 3 — Escala ============================== */
function render3() {
  return '<section class="largo">' +
    '<div id="s3-topo" class="topo3"></div>' +
    '<div id="s3-faixas"></div>' +
    '<div id="s3-selo" class="selo-linha"></div>' +
    '<div class="card grade-card"><div class="grade-wrap" id="grade-wrap"><table class="grade" id="grade"></table></div>' +
    '<div class="leg"><span><i class="lg t"></i>Trabalho</span><span><i class="lg f">F</i>Folga</span><span><i class="lg fe"></i>Feriado</span><span><i class="lg tr"></i>Mudou à mão</span></div></div>' +
    '<div id="s3-reforco"></div>' +
    '<div id="s3-pend"></div>' +
    '<div class="acoes" id="acoes"><button type="button" class="btn pri" data-act="imprimir">Imprimir / PDF</button>' +
    '<button type="button" class="btn" data-act="excel">Excel</button>' +
    (typeof (E.exportar || {}).arquivoExcel === 'function' ? '<button type="button" class="btn so-desk" data-act="enviar">Enviar ao escritório</button>' : '') +
    '<button type="button" class="btn-ico" data-act="menu" aria-label="Mais opções" aria-haspopup="true">⋯</button></div></section>';
}

function todasPend() {
  var out = [], v = cache.val;
  if (!v) return out;
  sim.funcionarios.forEach(function (f) {
    ((v.porFunc && v.porFunc[f.id]) || []).forEach(function (p) { out.push({ f: f, p: p }); });
  });
  (v.geral || []).forEach(function (p) { out.push({ f: null, p: p }); });
  return out;
}
function contar() {
  var c = { erro: 0, aviso: 0, info: 0 };
  todasPend().forEach(function (x) { if (c[x.p.nivel] != null) c[x.p.nivel]++; });
  return c;
}

var ICONE_AJ = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2.2"/><circle cx="8" cy="17" r="2.2"/></svg>';
function topo3() {
  var c = sim.config, h = '<h1>' + esc(sim.empresa.nome || 'Sua empresa') + '</h1><div class="topo3-dir">';
  h += '<div class="seg" role="group" aria-label="Jornada semanal">' +
    '<button type="button" data-act="horas" data-v="42" aria-pressed="' + (c.horas === 42) + '"><b>42h</b><small><span class="l">regra a partir de 16/12/2026</span><span class="cu">desde 16/12/26</span></small></button>' +
    '<button type="button" data-act="horas" data-v="40" aria-pressed="' + (c.horas === 40) + '"><b>40h</b><small><span class="l">regra a partir de 16/12/2027</span><span class="cu">desde 16/12/27</span></small></button></div>' + ajudaBtn('horas') +
    '<button type="button" class="btn mini aj-btn" data-act="ajustes" aria-haspopup="true" aria-label="Ajustes">' + ICONE_AJ + '<span>Ajustes</span></button>';
  return h + '</div>';
}
/* faixas finas: pergunta de ajuste e dica de 40h (só quando se aplicam) */
function faixas3() {
  var h = '', c = sim.config;
  if (typeof M.ajuste === 'function' && !manual()) {
    var r = null; try { r = M.ajuste(sim); } catch (e) { r = null; }
    if (r && r.precisa) {
      var cur = c.ajuste || 'saida';
      var ops = [['saida', 'Sair mais tarde'], ['intervalo', 'Almoço menor'], ['entrada', 'Entrar mais cedo'], ['nenhum', 'Não completar']];
      h += '<div class="faixa"><span class="fx-t">Faltam ' + esc(r.minutos) + ' min por dia para fechar ' + c.horas + 'h. Onde colocar?</span><div class="chips rol">' +
        ops.map(function (o) { return '<button type="button" class="chip peq" data-act="ajuste" data-v="' + o[0] + '" aria-pressed="' + (cur === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div></div>';
    }
  }
  h += faixaCurta();
  if (c.horas === 42 && !manual()) {
    if (cache.s40 == null) { try { cache.s40 = M.sugestao40(sim) || false; } catch (e2) { cache.s40 = false; } }
    if (cache.s40 && cache.s40.viavel) {
      h += '<div class="faixa f40"><span class="fx-t" title="' + esc(cache.s40.motivo || '') + '"><b>40h também cabe aqui</b>' + (cache.s40.motivo ? '<span class="fx-m"> · ' + esc(cache.s40.motivo) + '</span>' : '') + '</span><button type="button" class="link" data-act="sim40">Simular</button></div>';
    }
  }
  return h;
}
/* semana curta: quem trabalha no dia curto fecha a semana abaixo da meta */
function nomeDia(d) { return DIAS_NOME[d].toLowerCase().replace('-feira', ''); }
function faixaCurta() {
  if (typeof M.semanasCurtas !== 'function') return '';
  var r = null; try { r = M.semanasCurtas(sim); } catch (e) { r = null; }
  if (!r || !(r.casos > 0)) { ui.curtoMin = false; return ''; }
  if (ext.curtoOculto != null && r.casos <= ext.curtoOculto) return '';
  var fn = sim.empresa.funcionamento, ds = r.dows, lim = 480;
  try { lim = M.limites(sim).diario; } catch (e2) { /* ok */ }
  var nomes = ds.map(nomeDia).join(' e no ');
  var h = '<div class="faixa curta"><div class="fx-t2"><b>Quem trabalha no ' + esc(nomes) + ' fica com ' + esc(dur(r.minutos)) + ' na semana.</b>' +
    '<small>' + (ds.length === 1 ? 'O ' + nomeDia(ds[0]) + ' tem só ' + esc(dur(fn[ds[0]].fecha - fn[ds[0]].abre)) : 'Os dias curtos têm poucas horas') +
    (sim.config.acordoColetivo ? ' e o horário da empresa não comporta o resto nos outros dias.' : ' e, sem ' + rotAcordo() + ', o dia não passa de ' + esc(dur(lim)) + '.') + '</small></div>' +
    '<div class="chips rol">' +
    (r.comAcordo ? '<button type="button" class="chip peq" data-act="acordo">Tenho ' + esc(rotAcordo()) + '</button>' : '') +
    '<button type="button" class="chip peq" data-act="curto-menos" aria-pressed="' + !!ui.curtoMin + '">Menos gente no ' + esc(nomeDia(ds[0])) + '</button>' +
    '<button type="button" class="chip peq" data-act="curto-ok">Deixar assim</button></div>';
  if (ui.curtoMin) {
    var np = sim.funcionarios.filter(temNome).length, v = 1;
    try { v = M.minimoDia(sim, ds[0]); } catch (e3) { v = 1; }
    h += '<div class="curta-min"><div class="ctrl-esq"><button type="button" class="mais" data-act="curto-min" data-v="-1" aria-label="Menos uma pessoa"' + (v <= 0 ? ' disabled' : '') + '>−</button>' +
      '<b class="nsem">' + v + '</b><button type="button" class="mais" data-act="curto-min" data-v="1" aria-label="Mais uma pessoa"' + (v >= np ? ' disabled' : '') + '>+</button></div>' +
      '<span>pessoas no ' + esc(nomeDia(ds[0])) + '. A cada semana, ' + esc(plural(r.pessoasPorSemana, 'pessoa fica', 'pessoas ficam')) + ' com ' + esc(dur(r.minutos)) + '.</span></div>';
  }
  return h + '</div>';
}
function acordoAjHTML() {
  var c = sim.config;
  return '<div class="aj-sec"><small>' + (indiv() ? 'Acordo de compensação' : 'Acordo coletivo') + ajudaBtn('acordo') + '</small>' + parNS('acordo', !!c.acordoColetivo, 'Tem acordo de compensação de horas') + '</div>' +
    (c.acordoColetivo ? '<div class="aj-sec"><small>Compensar folgas' + ajudaBtn('folgasmedia') + '</small>' + parNS('folgasmedia', !!c.folgasMedia, 'Compensar folgas') + '</div>' : '');
}
function ajustesHTML() {
  var n = sim.config.semanas;
  return '<div class="aj-sec"><small>Modo' + ajudaBtn('modo') + '</small><div class="seg peq" role="group" aria-label="Modo">' +
    '<button type="button" data-act="modo" data-v="auto" aria-pressed="' + !manual() + '">Automática</button>' +
    '<button type="button" data-act="modo" data-v="manual" aria-pressed="' + manual() + '">Manual</button></div></div>' +
    '<div class="aj-sec"><small>Semanas</small><div class="ctrl-esq"><button type="button" class="mais" data-act="semanas" data-v="-1" aria-label="Menos uma semana"' + (n <= 4 ? ' disabled' : '') + '>−</button>' +
    '<b class="nsem">' + n + '</b><button type="button" class="mais" data-act="semanas" data-v="1" aria-label="Mais uma semana"' + (n >= 8 ? ' disabled' : '') + '>+</button></div></div>' +
    acordoAjHTML() + feriadosAjHTML() +
    (manual() ? '<p class="dica-man">Você monta os horários.</p>' : curtos().map(function (d) { return minimoHTML(d, true); }).join('') + '<button type="button" class="link" data-act="refazer">Refazer folgas</button>');
}
function selo3() {
  var v = cache.val, r = cache.res, t = (r && r.total) || {}, cnt = contar();
  var nerr = cnt.erro || (!v.ok && typeof v.erros === 'number' ? v.erros : 0) || (!v.ok ? 1 : 0);
  var h = v.ok
    ? '<div class="selo ok"><span class="chk" aria-hidden="true">✓</span>Conforme a lei</div>'
    : '<button type="button" class="selo bad" data-act="irpend">' + nerr + ' a corrigir</button>';
  if (cnt.aviso) h += '<button type="button" class="selo-av" data-act="iratn">' + plural(cnt.aviso, 'aviso', 'avisos') + '</button>';
  var cob = (r && r.cobertura) || [], fn = sim.empresa.funcionamento, min = null, minI = -1;
  cob.forEach(function (n, i) { if (fn[i % 7] && fn[i % 7].aberto && !feriadoFech(i) && (min == null || n < min)) { min = n; minI = i; } });
  var dsx = M.datas(sim), zero = min === 0 && minI >= 0;
  var cartaoMin = zero
    ? '<div class="num zero"><small>Menor equipe no dia</small><b>Ninguém trabalhando</b><em>' + DIAS_CURTO[minI % 7].toLowerCase() + ' ' + dd(dsx[minI]) + '</em></div>'
    : '<div class="num"><small>Menor equipe no dia</small><b>' + (min == null ? '–' : plural(min, 'pessoa', 'pessoas')) + '</b><em>trabalhando</em></div>';
  var reduc = t.reducaoMin > 0 ? '−' + dur(t.reducaoMin) + (t.reducaoPct ? ' (' + pct(t.reducaoPct) + ')' : '') : 'sem mudança';
  h += '<div class="nums">' +
    '<div class="num"><small>Horas da equipe/semana</small><b>' + dur(t.atualMin) + ' → ' + dur(t.propostaMin) + '</b><em>' + reduc + '</em></div>' +
    '<div class="num"><small>Valor da hora</small><b>' + (t.aumentoHoraPct > 0 ? '+' : '') + pct(t.aumentoHoraPct) + '</b><em>com o mesmo salário</em></div>' +
    cartaoMin + '</div>';
  return h;
}

/* ---- reforço de equipe ---- */
function reforcoBruto() {
  if (typeof M.reforco !== 'function' || manual()) return null;
  var r = null;
  try { r = M.reforco(sim); } catch (e) { r = null; }
  return r && Array.isArray(r.porGrupo) ? r : null;
}
function reforcoDados() {
  if (ui.reforcoN && sim.funcionarios.length >= ui.reforcoN) return null;   // já simulado
  var r = reforcoBruto();
  return r && r.faltam > 0 ? r : null;
}
function modoEquipe() { return sim.config.reforco !== 'cargo'; }
function reforcoModo(modo) {
  var ant = sim.config.reforco, r = null;
  sim.config.reforco = modo;
  try { r = reforcoBruto(); } finally { sim.config.reforco = ant; }
  return r;
}
function rfSeg() {
  return '<div class="rf-modo"><small>Quem cobre a folga?' + ajudaBtn('cobre') + '</small><div class="seg peq" role="group" aria-label="Quem cobre a folga">' +
    '<button type="button" data-act="rf-modo" data-v="equipe" aria-pressed="' + modoEquipe() + '">Qualquer colega</button>' +
    '<button type="button" data-act="rf-modo" data-v="cargo" aria-pressed="' + !modoEquipe() + '">Só o mesmo cargo</button></div></div>';
}
function nomeTurnoId(id) { var n = ''; listaTurnos().forEach(function (t) { if (t.id === id) n = t.nome; }); return n; }
function rotGrupo(g, chip) {
  var tn = g.turno ? nomeTurnoId(g.turno) : '';
  if (modoEquipe()) return chip && tn ? tn : 'Qualquer cargo' + (tn ? ' · ' + tn : '');
  return g.grupo + (tn ? ' · ' + tn : '');
}
function custoTxt(v) { return '≈ ' + brl(Math.round(v / 10) * 10).replace(/,00$/, '') + '/mês'; }
function reforcoHTML() {
  if (ui.reforcoN && sim.funcionarios.length >= ui.reforcoN) return '';
  var r = reforcoBruto();
  if (!r) return '';
  var o = reforcoModo(modoEquipe() ? 'cargo' : 'equipe');
  if (r.faltam <= 0 && !(o && o.faltam > 0)) return '';
  var h = '<div class="reforco"><div class="rf-l1"><span class="rf-rot">Para manter a equipe de hoje em todos os dias</span>' + rfSeg() + '</div>';
  if (r.faltam <= 0) {
    return h + '<div class="rf-l2"><span class="rf-n"><b>Equipe suficiente</b></span><button type="button" class="link" data-act="rf-info">entenda</button></div></div>';
  }
  var gs = r.porGrupo.filter(function (g) { return g.faltam > 0; }), MAXC = 6;
  var chips = (gs.length > MAXC ? gs.slice(0, MAXC - 1) : gs).map(function (g) {
    return '<span class="rf-chip">' + esc(rotGrupo(g, true)) + ' <b>+' + g.faltam + '</b></span>';
  }).join('');
  if (gs.length > MAXC) chips += '<button type="button" class="rf-chip rf-mais" data-act="rf-info">+' + (gs.length - MAXC + 1) + ' cargos</button>';
  return h + '<div class="rf-l2"><span class="rf-n"><b>+' + plural(r.faltam, 'pessoa', 'pessoas') + '</b>' + (r.custoMes > 0 ? ' · ' + esc(custoTxt(r.custoMes)) : '') + '</span>' +
    '<button type="button" class="link" data-act="rf-info">entenda</button></div><div class="rf-chips">' + chips + '</div></div>';
}
function abrirReforco() {
  var r = reforcoBruto(); if (!r) return;
  var rd = null;
  if (r.faltam > 0) { try { rd = M.reforcoDias(sim); } catch (e) { console.error(e); } }
  var gs = r.porGrupo.filter(function (g) { return g.faltam > 0; });
  var h = '<div class="dlg ref" role="dialog" aria-modal="true" aria-labelledby="dlg-t"><div class="conf-cab"><h2 id="dlg-t">Reforço de equipe</h2><button type="button" class="x" data-act="dlg-nao" aria-label="Fechar">×</button></div><div class="ref-corpo">' +
    '<p>Hoje cada pessoa trabalha mais dias; na nova escala, no máximo 5. Veja quantas pessoas ficam trabalhando em cada dia:</p>' + rfSeg();
  if (r.faltam <= 0) h += '<p class="ref-nota">Nenhuma contratação necessária.</p></div><div class="dlg-ac"><button type="button" class="btn pri" data-act="dlg-nao">Fechar</button></div></div>';
  else {
  if (rd) {
    h += '<h3>Por dia</h3><table class="ref-tab"><thead><tr><th>Dia</th><th>Hoje</th><th>Nova escala</th><th class="com">Com +' + r.faltam + '</th></tr></thead><tbody>' +
      rd.dias.filter(function (d) { return d.aberto; }).map(function (d) {
        return '<tr><th>' + DIAS_CURTO[d.dow] + '</th><td>' + d.hoje + '</td><td' + (d.sem < d.hoje ? ' class="baixo"' : '') + '>' + d.sem + '</td><td class="com">' + d.com + '</td></tr>';
      }).join('') + '</tbody></table><small class="ref-leg">Menor nº de pessoas no dia, ao longo das semanas.</small>';
  }
  var th = 0, tp = 0;
  h += '<h3>Quem contratar</h3><table class="ref-tab"><thead><tr><th>Cargo</th><th>Hoje</th><th>Precisa</th><th class="com">Contratar</th></tr></thead><tbody>' +
    gs.map(function (g) { th += g.hoje; tp += g.precisa; return '<tr><th>' + esc(rotGrupo(g)) + '</th><td>' + g.hoje + '</td><td>' + g.precisa + '</td><td class="com">+' + g.faltam + '</td></tr>'; }).join('') +
    '</tbody><tfoot><tr><th>Total</th><td>' + th + '</td><td>' + tp + '</td><td class="com">+' + r.faltam + '</td></tr></tfoot></table>' +
    (r.custoMes > 0 ? '<small class="ref-leg">' + esc(custoTxt(r.custoMes)) + ' em salários.</small>' : '') +
    '<p class="ref-nota">Alternativa: manter a equipe e aceitar menos gente em alguns dias, como a escala já faz.' + '</p></div>' +
    '<div class="dlg-ac"><button type="button" class="btn" data-act="dlg-nao">Fechar</button><button type="button" class="btn pri" data-act="rf-sim">Simular com +' + r.faltam + '</button></div></div>';
  }
  var d = $('#dlg');
  d.innerHTML = h; d.hidden = false; ui.dlgFn = null;
}
function simularReforco() {
  var r = reforcoDados(); if (!r) return;
  fecharDlg();
  var antes = clone(sim), antesExt = clone(ext), n = 0;
  var md = M.reforcoModelos ? M.reforcoModelos(sim) : [], cont = {};
  r.porGrupo.forEach(function (g, gi) {
    if (!(g.faltam > 0)) return;
    (md[gi] || []).forEach(function (modelo) {
      if (sim.funcionarios.length >= LIM.funcionarios) return;
      var cg = modelo.cargo || g.grupo; cont[cg] = (cont[cg] || 0) + 1;
      var nf = criarFunc({ nome: 'Novo ' + cg + ' ' + cont[cg], cargo: modelo.cargo, grupo: modelo.grupo, salario: Math.round(g.salarioMedio * 100) / 100 });
      nf.turno = modelo.turno || ''; nf.atual = clone(modelo.atual); nf.base = clone(modelo.base);
      if (modelo._gManual) nf._gManual = true;
      sim.funcionarios.push(nf); n++;
    });
  });
  if (!n) return;
  ext.sujo = true; ui.reforcoN = sim.funcionarios.length;
  try { sincGrupos(); gerarSim(); } catch (e) { console.error(e); ui.reforcoN = 0; sim = antes; toast('Não foi possível simular.'); return; }
  recalc3({ topo: true, full: true });
  ui.desfazer = function () { ui.reforcoN = 0; sim = antes; ext = antesExt; cache = { val: null, res: null, s40: null }; ui.painel = null; render(true); };
  toastAcao('Simulação com +' + n + ' pessoas.', 'Desfazer', 'desfazer');
}
function toastAcao(msg, rotulo, act) {
  var t = $('#toast');
  t.textContent = msg + ' ';
  var b = document.createElement('button');
  b.type = 'button'; b.className = 'toast-ac'; b.dataset.act = act; b.textContent = rotulo;
  t.appendChild(b); t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(function () { t.hidden = true; }, 9000);
}

/* ---- enviar ao escritório (só pelo app de e-mail / compartilhar do aparelho; nada sai por conta própria) ---- */
function escritorio() { var o = (E.leis && E.leis.escritorio) || {}; return { nome: T(o.nome || 'Chagas Contábil', 80), email: /^[^\s@<>"'?&]+@[^\s@<>"'?&]+$/.test(o.email || '') ? o.email : '' }; }
function pedirEnvio() {
  if (typeof (E.exportar || {}).arquivoExcel !== 'function') return;
  confirmar('Enviar ao escritório?', 'O arquivo com nomes e salários será enviado ao escritório ' + escritorio().nome + '.', 'Enviar', enviarEscritorio);
}
function enviarEscritorio() {
  var of = escritorio(), emp = sim.empresa.nome || 'Sua empresa', assunto = 'Escala 5x2 — ' + emp;
  var corpo = 'Segue a simulação da escala 5x2 de ' + emp + '.';
  toast('Preparando o arquivo…', 2500);
  var p;
  try { p = E.exportar.arquivoExcel(sim); } catch (e) { p = Promise.reject(e); }
  Promise.resolve(p).then(function (arq) {
    if (!arq) throw new Error('sem arquivo');
    var pode = false;
    try { pode = !!(navigator.canShare && navigator.share && navigator.canShare({ files: [arq] })); } catch (x) { pode = false; }
    var baixar = function () {
      var url = URL.createObjectURL(arq), a = document.createElement('a');
      a.href = url; a.download = arq.name || 'escala.xlsx';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      var m = document.createElement('a');
      m.href = 'mailto:' + of.email + '?subject=' + encodeURIComponent(assunto) + '&body=' + encodeURIComponent(corpo);
      document.body.appendChild(m); m.click(); m.remove();
      toast('Anexe o arquivo baixado ao e-mail.', 7000);
    };
    if (!pode) { baixar(); return; }
    return navigator.share({ files: [arq], title: assunto, text: corpo }).then(null, function (e) {
      if (e && e.name === 'AbortError') return;
      baixar();
    });
  }).then(null, function (e) { console.error(e); toast('Não foi possível preparar o envio.'); });
}

var tabFeito = false;
function gradeHTML() {
  tabFeito = false;
  var c = sim.config, N = c.semanas, tot = N * 7, ds = M.datas(sim), fn = sim.empresa.funcionamento, i, w;
  var fer = [];
  for (i = 0; i < tot; i++) fer[i] = ds[i] ? M.feriado(ds[i]) : null;
  var h = '<thead><tr><th class="nm" rowspan="3"><div class="nmc"><span>Equipe</span></div></th>';
  for (w = 0; w < N; w++) h += '<th colspan="7" class="sem ws">Semana ' + (w + 1) + ' <small>' + dd(ds[w * 7]) + '</small></th>';
  h += '</tr><tr>';
  for (i = 0; i < tot; i++) h += '<th class="dl' + (i % 7 === 6 ? ' dom' : '') + (i % 7 === 0 ? ' ws' : '') + '" title="' + DIAS_NOME[i % 7] + '">' + DIAS_LETRA[i % 7] + '</th>';
  h += '</tr><tr>';
  for (i = 0; i < tot; i++) {
    h += '<th class="dn' + (i % 7 === 6 ? ' dom' : '') + (i % 7 === 0 ? ' ws' : '') + '"' + (fer[i] ? ' title="Feriado: ' + esc(fer[i]) + '"' : '') + '>' +
      (ds[i] ? ds[i].getDate() : '') + (fer[i] ? '<i class="fer"></i>' : '') + '</th>';
  }
  h += '</tr></thead><tbody>';
  var ordem = [], mapa = {};
  var rot = {}, temTn = listaTurnos().length > 0;
  sim.funcionarios.forEach(function (f) {
    var g = f.grupo || 'Equipe', tu = temTn ? turnoDe(f) : null, k = g + (tu ? '\u0001' + tu.id : '');
    if (!Object.prototype.hasOwnProperty.call(mapa, k)) { mapa[k] = []; ordem.push(k); rot[k] = g + (tu ? ' · ' + tu.nome : ''); }
    mapa[k].push(f);
  });
  var comGrupos = ordem.length > 1 && (temTn || ordem.some(function (g) { return mapa[g].length >= 2; }));
  ui.comGrupos = comGrupos;
  ordem.forEach(function (g) {
    if (comGrupos) h += '<tr class="grp"><th class="nm"><div class="nmc">' + esc(rot[g]) + '</div></th><td colspan="' + tot + '"></td></tr>';
    mapa[g].forEach(function (f) { h += linhaGrade(f, N, tot, fn, fer); });
  });
  var cob = (cache.res && cache.res.cobertura) || [], cobT = temTn && cache.res && cache.res.coberturaTurno;
  function celCob(arr, cls) {
    var r = '';
    for (var j = 0; j < tot; j++) {
      var ab = fn[j % 7].aberto && !(fer[j] && feriadoFech(j)), n = arr[j] == null ? 0 : arr[j];
      r += '<td class="cv' + (j % 7 === 0 ? ' ws' : '') + (ab && n === 0 && !cls ? ' zero' : '') + (!ab ? ' fech' : '') + '">' + (ab ? n : '–') + '</td>';
    }
    return r;
  }
  h += '</tbody><tfoot>';
  if (cobT && ui.cobTurno) listaTurnos().forEach(function (t) {
    if (cobT[t.id]) h += '<tr class="cvt"><th class="nm"><div class="nmc"><span>' + esc(t.nome) + '</span></div></th>' + celCob(cobT[t.id], true) + '</tr>';
  });
  h += '<tr><th class="nm"><div class="nmc"><span>Trabalhando</span>' + (cobT ? '<button type="button" class="link tg-turno" data-act="cob-turno" aria-expanded="' + !!ui.cobTurno + '" aria-label="Ver por turno">' + (ui.cobTurno ? '▴' : '▾') + '</button>' : '') + '</div></th>' + celCob(cob, false);
  return h + '</tr></tfoot>';
}
function linhaGrade(f, N, tot, fn, fer) {
  var sems = [], w, i;
  for (w = 0; w < N; w++) sems.push(M.semana(sim, f, w));
  var pend = (cache.val.porFunc && cache.val.porFunc[f.id]) || [], err = {}, ne = 0, na = 0;
  var wk = {};
  pend.forEach(function (p) {
    if (p.nivel === 'erro') { ne++; if (p.idx != null) err[p.idx] = 1; }
    else if (p.nivel === 'aviso') na++;
    if (p.idx == null && p.w != null && (p.nivel === 'erro' || p.nivel === 'aviso') && wk[p.w] !== 'erro') wk[p.w] = p.nivel;
  });
  var ds = M.datas(sim);
  var ind = ne ? '<span class="ind erro" title="' + plural(ne, 'erro', 'erros') + '">' + ne + '</span>'
    : na ? '<span class="ind aviso" title="' + plural(na, 'aviso', 'avisos') + '">' + na + '</span>'
    : '<span class="ind ok" title="Tudo certo">✓</span>';
  var h = '<tr><th class="nm" scope="row"><div class="nmc"><span class="nbw"><button type="button" class="nome-btn" data-act="painel" data-id="' + esc(f.id) + '" title="' + esc(f.nome + (f.cargo ? ' · ' + f.cargo : '')) + '"><span class="nn">' + esc(f.nome || 'Sem nome') + '</span>' + (!ui.comGrupos && f.cargo ? '<small class="cg">' + esc(f.cargo) + '</small>' : '') + '</button></span>' + ind + '</div></th>';
  for (i = 0; i < tot; i++) {
    var dow = i % 7, aberto = fn[dow].aberto, ch = f.escala.charAt(i) === 'T' ? 'T' : 'F';
    var ferF = aberto && ch === 'T' && fer[i] && feriadoFech(i);
    if (ferF) aberto = false;
    var cls = 'c ' + ch + (dow === 6 ? ' dom' : '') + (dow === 0 ? ' ws' : '') + (!aberto ? ' fech' : '') + (ferF ? ' fc' : '') + (f.travas && f.travas[i] ? ' trv' : '') + (err[i] ? ' err' : '') + (fer[i] ? ' fe' : '');
    var wn = wk[(i / 7) | 0];
    if (wn) cls += ' wk ' + (wn === 'erro' ? 'wke' : 'wka') + (dow === 0 ? ' wks' : '') + (dow === 6 ? ' wkf' : '');
    var tit;
    if (ferF) tit = 'Feriado: ' + fer[i] + ' · fechado';
    else if (!aberto) tit = 'Fechado';
    else if (ch === 'F') tit = 'Folga';
    else { var t = sems[(i / 7) | 0].turnos[dow]; tit = t ? turnoStr(t) : 'Trabalho'; }
    if (fer[i] && !ferF) tit += ' · Feriado: ' + fer[i];
    var tab = '';
    if (aberto) {
      var foco = ui.foco && byId(ui.foco.f) ? (ui.foco.f === f.id && ui.foco.i === i) : !tabFeito;
      if (foco) tabFeito = true;
      tab = ' tabindex="' + (foco ? 0 : -1) + '"';
    }
    var rot = f.nome + ', ' + DIAS_CURTO[dow].toLowerCase() + ' ' + dd(ds[i]) + ', ' + (!aberto ? 'fechado' : ch === 'F' ? 'folga' : 'trabalho');
    h += '<td class="' + cls + '"' + tab + (aberto ? ' role="button"' : '') + ' aria-label="' + esc(rot) + '" data-f="' + esc(f.id) + '" data-i="' + i + '" title="' + esc(tit) + '"><span class="l">' + (ch === 'F' && aberto ? 'F' : '') + '</span></td>';
  }
  return h + '</tr>';
}

function pendItemHTML(x, ds) {
  var p = x.p, ic = p.nivel === 'erro' ? '✕' : p.nivel === 'aviso' ? '!' : 'i';
  var quando = p.idx != null && ds[p.idx] ? '<span class="dt">' + dd(ds[p.idx]) + '</span>' : p.w != null ? '<span class="dt">Sem. ' + (p.w + 1) + '</span>' : '';
  var quem = x.f ? '<button type="button" class="lnk-nome" data-act="painel" data-id="' + esc(x.f.id) + '">' + esc(x.f.nome || 'Sem nome') + '</button>' : '<span class="lnk-nome geral">Equipe</span>';
  return '<li class="p ' + p.nivel + '"><span class="ic" aria-hidden="true">' + ic + '</span><div>' + quem + quando + '<span class="msg">' + esc(p.msg) + '</span>' +
    (p.base ? '<span class="base">' + esc(p.base) + '</span>' : '') + '</div></li>';
}
function pend3() {
  var all = todasPend(), ds = M.datas(sim);
  var er = all.filter(function (x) { return x.p.nivel === 'erro'; }), av = all.filter(function (x) { return x.p.nivel === 'aviso'; }), inf = all.filter(function (x) { return x.p.nivel === 'info'; });
  if (!all.length) return '';
  var h = '<section class="card pend" id="pendencias">';
  if (er.length) h += '<h2 id="pend-erro">A corrigir <span class="n">' + er.length + '</span></h2><ul class="lp">' + er.map(function (x) { return pendItemHTML(x, ds); }).join('') + '</ul>';
  if (av.length) h += '<h2 id="pend-atn" class="atn">Atenção <span class="n av">' + av.length + '</span></h2><ul class="lp">' + av.map(function (x) { return pendItemHTML(x, ds); }).join('') + '</ul>';
  if (inf.length) {
    h += '<button type="button" class="link" data-act="info" aria-expanded="' + ui.mostraInfo + '">' + plural(inf.length, 'observação', 'observações') + '</button>';
    if (ui.mostraInfo) h += '<ul class="lp">' + inf.map(function (x) { return pendItemHTML(x, ds); }).join('') + '</ul>';
  }
  return h + '</section>';
}

/* recalcula e atualiza só as partes afetadas (preserva rolagem) */
function recalc3(o) {
  o = o || {};
  if (ext.passo !== 3 || !$('#grade')) return;
  try {
    cache.val = M.validar(sim);
    cache.res = M.resumo(sim);
    if (o.topo) {
      $('#s3-topo').innerHTML = topo3();
      var mm = $('#menu'); if (!mm.hidden && mm.classList.contains('aj')) mm.innerHTML = ajustesHTML();
    }
    $('#s3-faixas').innerHTML = faixas3();
    $('#s3-selo').innerHTML = selo3();
    $('#grade').innerHTML = gradeHTML();
    $('#s3-reforco').innerHTML = reforcoHTML();
    $('#s3-pend').innerHTML = pend3();
  } catch (err) { console.error(err); mostrarRecuperacao(); return; }
  if (ui.painel) { if (o.full) renderPainel(); else painelDin(); }
  agendarSalvar();
}
function gerarTudo(o) {
  try { sincGrupos(); gerarSim(); ext.gerou = true; } catch (e) { console.error(e); toast('Não foi possível gerar a escala.'); return; }
  recalc3({ topo: true, full: !(o && o.leve) });
}
function alternarCelula(fid, i) {
  var f = byId(fid); if (!f) return;
  if (!sim.empresa.funcionamento[i % 7].aberto) return;
  if (feriadoFech(i) && f.escala.charAt(i) === 'T') return;
  var ch = f.escala.charAt(i) === 'T' ? 'F' : 'T';
  f.escala = f.escala.substr(0, i) + ch + f.escala.substr(i + 1);
  f.travas = f.travas || {};
  f.travas[i] = ch;
  ui.foco = { f: fid, i: i };
  var tinha = document.activeElement && document.activeElement.matches && document.activeElement.matches('td.c');
  recalc3({});
  if (tinha) focarCelula($('td.c[data-f="' + fid + '"][data-i="' + i + '"]'));
}
function focarCelula(td) {
  if (!td) return;
  var velho = $('#grade td.c[tabindex="0"]');
  if (velho) velho.tabIndex = -1;
  td.tabIndex = 0;
  ui.foco = { f: td.dataset.f, i: +td.dataset.i };
  td.focus();
}
function teclaGrade(ev, td) {
  var k = ev.key;
  if (k === 'Enter' || k === ' ') { ev.preventDefault(); alternarCelula(td.dataset.f, +td.dataset.i); return; }
  var dx = k === 'ArrowRight' ? 1 : k === 'ArrowLeft' ? -1 : 0, dy = k === 'ArrowDown' ? 1 : k === 'ArrowUp' ? -1 : 0;
  if (!dx && !dy) return;
  ev.preventDefault();
  var i = +td.dataset.i, alvo = null, tr = td.parentNode;
  if (dx) alvo = tr.querySelector('td.c[tabindex][data-i="' + (i + dx) + '"]');
  else {
    do { tr = dy > 0 ? tr.nextElementSibling : tr.previousElementSibling; } while (tr && !tr.querySelector('td.c'));
    if (tr) alvo = tr.querySelector('td.c[data-i="' + i + '"]');
  }
  if (alvo) focarCelula(alvo);
}

/* ============================== painel do funcionário ============================== */
function abrirPainel(id) {
  ui.painel = id; ui.semPainel = 0; ui.editDia = null;
  renderPainel();
  var b = $('#painel .pn-fechar'); if (b) b.focus();
}
function fecharPainel() {
  ui.painel = null; ui.editDia = null;
  renderPainel();
}
function switchHTML(act, on, txt, fk) {
  return '<button type="button" class="linha-sw peq" role="switch" data-act="' + act + '" data-fk="' + fk + '" aria-checked="' + !!on + '"><span>' + txt + '</span><i class="sw" aria-hidden="true"></i></button>';
}
function sec(key, titulo, resumo, corpo, aberto) {
  var ab = ui.sec[key] !== undefined ? ui.sec[key] : aberto;
  return '<details class="sec" data-sec="' + key + '"' + (ab ? ' open' : '') + '><summary><span class="st">' + titulo + '</span><span class="sr" id="sum-' + key + '">' + resumo + '</span></summary><div class="sc">' + corpo + '</div></details>';
}
function resumoComp(f) {
  var r = cache.res && cache.res.porFunc && cache.res.porFunc[f.id];
  return r ? dur(r.atualMin) + ' → ' + dur(r.propostaMin) : '';
}
function resumoHorario(f) { try { return dur(M.semana(sim, f, 0).minutos) + '/sem'; } catch (e) { return ''; } }
function renderPainel() {
  var p = $('#painel');
  var f = ui.painel ? byId(ui.painel) : null;
  if (!f || ext.passo !== 3) {
    ui.painel = null; p.hidden = true; p.innerHTML = '';
    document.body.classList.remove('pn-aberto');
    return;
  }
  var ae = document.activeElement, fk = ae && ae.dataset && ae.dataset.fk;
  var N = sim.config.semanas; if (ui.semPainel >= N) ui.semPainel = N - 1;
  var b = f.base || {};
  var grupos = [];
  sim.funcionarios.forEach(function (g) { var n = g.grupo || 'Equipe'; if (grupos.indexOf(n) < 0) grupos.push(n); });
  var pf0 = (cache.val && cache.val.porFunc && cache.val.porFunc[f.id]) || [];
  var npend = pf0.filter(function (x) { return x.nivel === 'erro'; }).length, natn = pf0.filter(function (x) { return x.nivel === 'aviso'; }).length, nobs = pf0.filter(function (x) { return x.nivel === 'info'; }).length;
  p.hidden = false;
  document.body.classList.add('pn-aberto');
  var horario = manual()
    ? '<div id="pn-fx">' + tabSem('fx', f) + '</div>'
    : '<div class="g3">' +
      '<label class="rot-in">Entrada<input type="time" class="in" data-b="e" value="' + (b.e != null ? fmt(b.e) : '') + '" data-fk="b-e"></label>' +
      '<label class="rot-in">Intervalo<input type="time" class="in" data-b="si" value="' + (b.si != null ? fmt(b.si) : '') + '" data-fk="b-si"></label>' +
      '<label class="rot-in">Volta<input type="time" class="in" data-b="ri" value="' + (b.ri != null ? fmt(b.ri) : '') + '" data-fk="b-ri"></label></div>' +
      '<div class="sem-nav"><button type="button" class="mais" data-act="pn-sem" data-v="-1" aria-label="Semana anterior">‹</button><b id="pn-semn"></b><button type="button" class="mais" data-act="pn-sem" data-v="1" aria-label="Próxima semana">›</button></div>' +
      '<div id="pn-sem"></div>';
  var comp = '<div id="pn-comp"></div><button type="button" class="link ed-at" data-act="pn-atual" aria-expanded="' + !!ui.atualAberto + '">' + (ui.atualAberto ? 'fechar jornada de hoje' : 'editar jornada de hoje') + '</button>' +
    (ui.atualAberto ? '<div id="pn-atual">' + tabSem('at', f) + '</div>' : '');
  var pref = (f.folgaPref || []).slice().sort().map(function (i) { return DIAS_CURTO[i].toLowerCase(); }).join(', ') || '—';
  p.innerHTML =
    '<div class="pn-cab"><div class="pn-id"><input class="in tit-in" data-pf="nome" autocapitalize="words" autocomplete="off" enterkeyhint="next" maxlength="80" value="' + esc(f.nome) + '" aria-label="Nome" data-fk="nome"></div>' +
    '<button type="button" class="x pn-fechar" data-act="fechar" aria-label="Fechar">×</button></div>' +
    '<div class="pn-corpo">' +
    '<div class="g2"><label class="rot-in">Cargo<input class="in" data-pf="cargo" maxlength="60" value="' + esc(f.cargo) + '" data-fk="cargo" autocomplete="off" autocapitalize="words" enterkeyhint="next"></label>' +
    '<label class="rot-in">Salário<input class="in dir" data-pf="salario" inputmode="decimal" enterkeyhint="done" autocomplete="off" value="' + (f.salario > 0 ? num2(f.salario) : '') + '" placeholder="0,00" data-fk="sal"></label></div>' +
    sec('horario', 'Horário', resumoHorario(f), horario, true) +
    sec('pend', 'A corrigir', npend ? String(npend) : 'nada', '<div id="pn-pend"></div>', npend > 0) +
    sec('atn', 'Atenção', String(natn), '<div id="pn-atn"></div>', natn > 0) +
    sec('obs', 'Observações', String(nobs), '<div id="pn-obs"></div>', false) +
    sec('comp', 'Hoje × Proposta', resumoComp(f), comp, false) +
    (manual() ? '' : sec('pref', 'Folga preferida', pref, '<div class="chips">' + DIAS_CURTO.map(function (n, i) {
      return '<button type="button" class="chip peq" data-act="pn-pref" data-d="' + i + '" data-fk="pref' + i + '" aria-pressed="' + ((f.folgaPref || []).indexOf(i) >= 0) + '" title="' + DIAS_NOME[i] + '">' + n + '</button>';
    }).join('') + '</div>', false)) +
    sec('grupo', 'Equipe', esc(f.grupo || 'Equipe'), '<input class="in" list="pn-grupos" data-pf="grupo" autocapitalize="words" enterkeyhint="done" maxlength="60" value="' + esc(f.grupo || '') + '" placeholder="Equipe" data-fk="grupo" autocomplete="off" aria-label="Equipe"><datalist id="pn-grupos">' + grupos.map(function (g) { return '<option value="' + esc(g) + '">'; }).join('') + '</datalist>', false) +
    sec('perfil', 'Perfil', (f.mulher ? 'mulher' : '') + (f.mulher && f.menor ? ', ' : '') + (f.menor ? 'menor de 18' : '') || '—',
      '<div class="sws">' + switchHTML('pn-mulher', f.mulher, 'Mulher', 'mulher') + switchHTML('pn-menor', f.menor, 'Menor de 18', 'menor') + '</div>', false) +
    '</div>';
  painelDin();
  if (fk) { var el = p.querySelector('[data-fk="' + fk + '"]'); if (el) el.focus(); }
}
function semHTML(f) {
  var w = ui.semPainel, s = M.semana(sim, f, w), fn = sim.empresa.funcionamento, ds = M.datas(sim);
  var h = '<ul class="dias-sem">';
  for (var d = 0; d < 7; d++) {
    var t = s.turnos[d], aberto = fn[d].aberto, fixo = f.fixos && f.fixos[d];
    var dt = ds[w * 7 + d];
    h += '<li class="dsl' + (t ? '' : ' folga') + '"><span class="dn">' + DIAS_CURTO[d] + ' <small>' + dd(dt) + '</small></span>' +
      '<span class="dv">' + (t ? turnoStr(t) : (aberto ? (feriadoFech(w * 7 + d) && ds[w * 7 + d] && M.feriado(ds[w * 7 + d]) ? 'Feriado' : 'Folga') : 'Fechado')) + (fixo ? ' <em class="fixo">fixo</em>' : '') + '</span>' +
      '<span class="dt">' + (t ? dur(M.minutosTurno(t).relogio) : '') + '</span>' +
      (t || fixo ? '<button type="button" class="lapis" data-act="pn-edit" data-d="' + d + '" aria-label="Fixar horário de ' + DIAS_NOME[d] + '" title="Fixar horário">✎</button>' : '<span></span>') + '</li>';
    if (ui.editDia === d) {
      var base = fixo || t || { e: f.base.e, si: f.base.si, ri: f.base.ri, s: null };
      h += '<li class="edit" data-d="' + d + '"><div class="g4">' +
        '<label class="rot-in">Entra<input type="time" class="in" data-x="e" value="' + (base.e != null ? fmt(base.e) : '') + '"></label>' +
        '<label class="rot-in">Intervalo<input type="time" class="in" data-x="si" value="' + (base.si != null ? fmt(base.si) : '') + '"></label>' +
        '<label class="rot-in">Volta<input type="time" class="in" data-x="ri" value="' + (base.ri != null ? fmt(base.ri) : '') + '"></label>' +
        '<label class="rot-in">Sai<input type="time" class="in" data-x="s" value="' + (base.s != null ? fmt(base.s) : '') + '"></label></div>' +
        '<div class="edit-ac"><button type="button" class="btn pri mini" data-act="pn-ok" data-d="' + d + '">OK</button>' +
        (fixo ? '<button type="button" class="link" data-act="pn-auto" data-d="' + d + '">voltar ao automático</button>' : '') +
        '<button type="button" class="link" data-act="pn-cancel">cancelar</button></div></li>';
    }
  }
  return h + '</ul><div class="tot-sem"><span>Total da semana</span><b>' + dur(s.minutos) + '</b></div>';
}
function compHTML(f) {
  var r = cache.res && cache.res.porFunc && cache.res.porFunc[f.id];
  if (!r) return '<p class="mudo">–</p>';
  return '<div class="comp"><div class="cl"><span></span><span>Hoje</span><span>Proposta</span></div>' +
    '<div class="cl"><span>Horas/semana</span><span>' + dur(r.atualMin) + '</span><b>' + dur(r.propostaMin) + '</b></div>' +
    '<div class="cl"><span>Divisor</span><span>' + esc(r.divAtual) + '</span><b>' + esc(r.divNovo) + '</b></div>' +
    '<div class="cl"><span>Valor da hora</span><span>' + (f.salario > 0 ? brl(r.horaAtual) : '–') + '</span><b>' + (f.salario > 0 ? brl(r.horaNova) : '–') + '</b></div>' +
    '<div class="cl"><span>Aumento</span><span></span><b class="aum">' + (r.aumentoPct > 0 ? '+' : '') + pct(r.aumentoPct) + '</b></div></div>';
}
/* ---- tabela semanal única (proposta manual 'fx', jornada de hoje 'at', preset 'Outra' 'pre') ---- */
var CAMPOS_T = ['e', 'si', 'ri', 's'], ROT_T = ['Entrada', 'Saída int.', 'Volta', 'Saída'];
function getT(ctx, f, d) {
  if (ctx === 'fx') return (f.fixos && f.fixos[d]) || null;
  if (ctx === 'at') return (f.atual && f.atual[d]) || null;
  if (ctx.indexOf('tn') === 0) { var tt = listaTurnos()[+ctx.slice(2)]; return (tt && tt.dias && tt.dias[d]) || null; }
  return (ext.outra && ext.outra[d]) || null;
}
function setT(ctx, f, d, t) {
  if (ctx === 'fx') {
    f.fixos = f.fixos || {};
    if (t) f.fixos[d] = t; else delete f.fixos[d];
    setEscalaDia(f, d, t ? 'T' : 'F');
  } else if (ctx === 'at') {
    if (!f.atual) f.atual = [null, null, null, null, null, null, null];
    f.atual[d] = t; f._atualManual = true;
  } else if (ctx.indexOf('tn') === 0) {
    var tt = listaTurnos()[+ctx.slice(2)];
    if (tt) { if (!tt.dias) tt.dias = [null, null, null, null, null, null, null]; tt.dias[d] = t; var sm = $('[data-tn-sum="' + ctx.slice(2) + '"]'); if (sm) sm.textContent = resumoTurno(tt); }
  } else {
    if (!ext.outra) ext.outra = [null, null, null, null, null, null, null];
    ext.outra[d] = t;
  }
}
function tabSem(ctx, f) {
  var h = '<div class="tsem" data-ctx="' + ctx + '"' + (f ? ' data-id="' + esc(f.id) + '"' : '') + '><div class="ts-lin ts-cab"><span></span>' +
    ROT_T.map(function (r) { return '<span>' + r + '</span>'; }).join('') + '<span></span></div>';
  for (var d = 0; d < 7; d++) {
    var t = getT(ctx, f, d);
    h += '<div class="ts-lin" data-d="' + d + '"><b class="ts-d" title="' + DIAS_NOME[d] + '">' + DIAS_CURTO[d] + '</b>' +
      CAMPOS_T.map(function (k, j) {
        return '<label class="ts-l"><small>' + ROT_T[j] + '</small><input type="time" class="ts-in" data-ts="' + ctx + '" data-x="' + k + '" data-fk="ts' + ctx + d + k + '" aria-label="' + DIAS_NOME[d] + ' — ' + ROT_T[j] + '" value="' + (t && t[k] != null ? fmt(t[k]) : '') + '"></label>';
      }).join('') + '<span class="ts-t"><i class="ts-v"></i><i class="ts-ok"></i></span></div>';
  }
  return h + '<div class="ts-rod"><span>Total da semana</span><b class="ts-sem"></b></div>' +
    '<div class="ts-ac"><button type="button" class="link" data-act="ts-copia" data-ctx="' + ctx + '">Copiar para os outros dias</button>' +
    '<button type="button" class="link" data-act="ts-limpa" data-ctx="' + ctx + '">Limpar</button></div></div>';
}
function tabTotais() {
  $$('.tsem').forEach(function (box) {
    var ctx = box.dataset.ctx, f = box.dataset.id ? byId(box.dataset.id) : null, soma = 0;
    if (ctx !== 'pre' && ctx.indexOf('tn') !== 0 && !f) return;
    var pend = (ctx === 'fx' && cache.val && cache.val.porFunc && cache.val.porFunc[f.id]) || [];
    $$('.ts-lin[data-d]', box).forEach(function (row) {
      var d = +row.dataset.d, t = getT(ctx, f, d), v = row.querySelector('.ts-v'), ok = row.querySelector('.ts-ok');
      var m = t ? M.minutosTurno(t).relogio : 0; soma += m;
      v.textContent = t ? dur(m) : '';
      var er = null;
      pend.forEach(function (p) { if (!er && p.nivel === 'erro' && p.idx != null && p.idx % 7 === d) er = p; });
      ok.className = 'ts-ok' + (er ? ' bad' : t && ctx === 'fx' ? ' good' : '');
      ok.textContent = er ? '!' : t && ctx === 'fx' ? '✓' : '';
      ok.title = er ? er.msg + (er.base ? ' (' + er.base + ')' : '') : '';
    });
    box.querySelector('.ts-sem').textContent = dur(soma);
  });
}
function lerLinha(row) {
  var v = {};
  CAMPOS_T.forEach(function (k) { v[k] = M.hm(row.querySelector('[data-x="' + k + '"]').value); });
  return v;
}
/* devolve: undefined = incompleto (não mexe), null = folga, objeto = turno */
function turnoDaLinha(v) {
  if (v.e == null) return null;
  if (v.s == null) return undefined;
  if ((v.si == null) !== (v.ri == null)) return undefined;
  var e = v.e, s = v.s, si = v.si, ri = v.ri;
  if (s <= e) s += 1440;
  if (si != null) { if (si < e) si += 1440; if (ri <= si) ri += 1440; }
  return { e: e, si: si, ri: ri, s: s };
}
function aoEditarTabela(el) {
  var box = el.closest('.tsem'), ctx = box.dataset.ctx, f = box.dataset.id ? byId(box.dataset.id) : null;
  var row = el.closest('.ts-lin'), d = +row.dataset.d;
  var t = turnoDaLinha(lerLinha(row));
  if (t === undefined) return;
  if (t === null) CAMPOS_T.forEach(function (k) { row.querySelector('[data-x="' + k + '"]').value = ''; });
  depoisDeTabela(ctx, f, [d], [t]);
}
function depoisDeTabela(ctx, f, dias, turnos) {
  dias.forEach(function (d, i) { setT(ctx, f, d, turnos[i]); });
  if (ctx === 'pre' || ctx.indexOf('tn') === 0) { ext.sujo = true; tabTotais(); agendarSalvar(); return; }
  if (ctx === 'at') {
    M.propostaInicial(sim, f);
    if (manual()) recalc3({}); else gerarTudo({ leve: true });
    return;
  }
  recalc3({});
}
function copiarLinha(ctx, f) {
  var src = null;
  for (var d = 0; d < 7 && !src; d++) src = getT(ctx, f, d);
  if (!src) { toast('Preencha um dia primeiro.'); return; }
  var dias = [0, 1, 2, 3, 4];
  depoisDeTabela(ctx, f, dias, dias.map(function () { return clone(src); }));
}
function limparTabela(ctx, f) {
  var dias = [0, 1, 2, 3, 4, 5, 6];
  depoisDeTabela(ctx, f, dias, dias.map(function () { return null; }));
}
function repintarTabela(ctx, f) {
  if (ctx === 'pre' || ctx.indexOf('tn') === 0) { render(true); return; }
  renderPainel();
}

function painelDin() {
  var f = ui.painel ? byId(ui.painel) : null;
  if (!f || !$('#pn-comp')) return;
  var n = $('#pn-semn'); if (n) n.textContent = 'Semana ' + (ui.semPainel + 1);
  if ($('#pn-sem')) $('#pn-sem').innerHTML = semHTML(f);
  $('#pn-comp').innerHTML = compHTML(f);
  var sc = $('#sum-comp'); if (sc) sc.textContent = resumoComp(f);
  var sh = $('#sum-horario'); if (sh) sh.textContent = resumoHorario(f);
  tabTotais();
  var tds = (cache.val && cache.val.porFunc && cache.val.porFunc[f.id]) || [], ds = M.datas(sim);
  var o = { erro: 0, aviso: 1, info: 2 };
  tds = tds.slice().sort(function (x, y) { return o[x.nivel] - o[y.nivel]; });
  var ps = tds.filter(function (x) { return x.nivel === 'erro'; }), at = tds.filter(function (x) { return x.nivel === 'aviso'; }), ob = tds.filter(function (x) { return x.nivel === 'info'; });
  var lis = function (arr) { return '<ul class="lp">' + arr.map(function (p) { return pendItemHTML({ f: null, p: p }, ds).replace('<span class="lnk-nome geral">Equipe</span>', ''); }).join('') + '</ul>'; };
  var sp = $('#sum-pend'); if (sp) sp.textContent = ps.length ? String(ps.length) : 'nada';
  $('#pn-pend').innerHTML = ps.length ? lis(ps) : '<p class="tudo-ok"><span class="chk">✓</span> Nada a corrigir</p>';
  [['atn', at], ['obs', ob]].forEach(function (k) {
    var box = $('#pn-' + k[0]), sm = $('#sum-' + k[0]); if (!box) return;
    box.innerHTML = k[1].length ? lis(k[1]) : ''; if (sm) sm.textContent = String(k[1].length);
    var det = box.closest('details'); if (det) det.hidden = !k[1].length;
  });
}

/* ============================== menu, diálogo, arquivos ============================== */
function posMenu(anchor) {
  var m = $('#menu');
  m.hidden = false;
  var r = anchor.getBoundingClientRect(), w = m.offsetWidth, hh = m.offsetHeight;
  var left = Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w));
  var top = r.bottom + 6;
  if (top + hh > window.innerHeight - 8) top = Math.max(8, r.top - hh - 6);
  m.style.left = left + 'px'; m.style.top = top + 'px';
}
function abrirMenu(anchor) {
  var m = $('#menu');
  if (!m.hidden) { m.hidden = true; return; }
  m.className = 'menu';
  m.innerHTML = '<button type="button" role="menuitem" class="m-nova" data-act="m-nova">' + IC.mais + ' Nova simulação</button>' + (histLer().length ? '<button type="button" role="menuitem" data-act="m-hist">Minhas simulações</button>' : '') + '<button type="button" role="menuitem" data-act="m-abrir">Abrir arquivo</button><button type="button" role="menuitem" data-act="m-salvar">Salvar arquivo</button>' +
    (ext.passo === 3 && typeof (E.exportar || {}).arquivoExcel === 'function' ? '<button type="button" role="menuitem" class="so-cel" data-act="enviar">Enviar ao escritório</button>' : '') +
    (ext.passo === 3 && typeof (E.exportar || {}).dominio === 'function' ? '<button type="button" role="menuitem" data-act="m-dominio">Planilha para a contabilidade</button>' : '') + '<button type="button" role="menuitem" data-act="m-ajuda">Como usar</button><button type="button" role="menuitem" data-act="m-priv">Privacidade</button><button type="button" role="menuitem" data-act="m-base">Base legal</button><hr class="m-sep"><button type="button" role="menuitem" class="m-apagar" data-act="m-apagar">' + IC.lixo + ' Apagar meus dados</button>';
  posMenu(anchor);
  var b = m.querySelector('button'); if (b) b.focus();
}
function abrirAjustes(anchor) {
  var m = $('#menu');
  if (!m.hidden && m.classList.contains('aj')) { m.hidden = true; return; }
  m.className = 'menu aj';
  m.innerHTML = ajustesHTML();
  posMenu(anchor);
}
function fecharMenu() { var m = $('#menu'); m.hidden = true; m.innerHTML = ''; }
function confirmar(titulo, texto, ok, fn, perigo) {
  var d = $('#dlg');
  d.innerHTML = '<div class="dlg" role="dialog" aria-modal="true" aria-labelledby="dlg-t"><h2 id="dlg-t">' + esc(titulo) + '</h2><p>' + esc(texto) + '</p>' +
    '<div class="dlg-ac"><button type="button" class="btn" data-act="dlg-nao">Cancelar</button><button type="button" class="btn pri' + (perigo ? ' perigo' : '') + '" data-act="dlg-sim">' + esc(ok) + '</button></div></div>';
  d.hidden = false; ui.dlgFn = fn;
  var b = d.querySelector('[data-act="dlg-nao"]'); if (b) b.focus();
}
function fecharDlg() {
  ui.imp = null; ui.hor = null;
  var d = $('#dlg'), volta = ui.aposAjuda; ui.aposAjuda = null;
  d.hidden = true; d.innerHTML = ''; d.classList.remove('grande'); d.classList.remove('sheet'); ui.dlgFn = null; ui.histDlg = false;
  if (volta === 'reforco') abrirReforco();
}
function abrirBase() {
  var fs = (E.leis && Array.isArray(E.leis.fontes)) ? E.leis.fontes : [], pend = (E.leis && typeof E.leis.pendente === 'string') ? E.leis.pendente : '';
  var d = $('#dlg');
  d.innerHTML = '<div class="dlg base" role="dialog" aria-modal="true" aria-labelledby="dlg-t"><div class="conf-cab"><h2 id="dlg-t">Base legal</h2><button type="button" class="x" data-act="dlg-nao" aria-label="Fechar">×</button></div>' +
    (E.leis && E.leis.compensacao ? '<p class="comp-base"><b>Compensação de horas:</b> ' + esc(E.leis.compensacao.base) + '</p>' : '') + '<ul class="fontes">' + fs.map(function (f) {
      var u = String((f && f.url) || ''), ok = /^https:\/\//i.test(u);
      return '<li>' + (ok ? '<a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + esc(f.nome) + '</a>' : '<span>' + esc(f && f.nome) + '</span>') + (f && f.lido ? ' <small>lido em ' + esc(f.lido) + '</small>' : '') + '</li>';
    }).join('') + '</ul>' + (pend ? '<p class="pendente">' + esc(pend) + '</p>' : '') + '</div>';
  d.hidden = false; ui.dlgFn = null;
  var b = d.querySelector('.x'); if (b) b.focus();
}
/* ---- Privacidade (LGPD, Lei 13.709/2018, arts. 6º, 9º, 18 e 41) ---- */
function abrirPrivacidade() {
  var of = escritorio(), d = $('#dlg');
  var itens = [
    ['O que você informa', 'nomes, cargos, horários e, se quiser, salários; e se a pessoa é mulher ou menor de 18 anos, porque a lei muda a escala nesses casos.'],
    ['Para quê', 'só para montar e conferir a escala.'],
    ['Onde fica', 'só neste aparelho, no seu navegador. Nada é enviado à Chagas Contábil nem a terceiros.'],
    ['Por quanto tempo', 'até você apagar. Some sozinho após ' + DIAS_GUARDA + ' dias sem uso.'],
    ['Compartilhamento', 'só se você mesmo enviar o relatório (por e-mail, por exemplo).'],
    ['Seus direitos', 'você consulta, corrige e apaga tudo aqui mesmo, a qualquer momento (LGPD, art. 18).'],
    ['Acesso ao site', 'a hospedagem registra dados técnicos de conexão, como o endereço IP, como em qualquer site.']
  ];
  var cont = '<li><b>Contato</b> ' + esc(of.nome) + (of.email ? ' · <a href="mailto:' + esc(of.email) + '">' + esc(of.email) + '</a>' : '') + '</li>';
  d.innerHTML = '<div class="dlg base priv-dlg" role="dialog" aria-modal="true" aria-labelledby="dlg-t"><div class="conf-cab"><h2 id="dlg-t">Privacidade</h2><button type="button" class="x" data-act="dlg-nao" aria-label="Fechar">×</button></div>' +
    '<ul class="priv-lista">' + itens.map(function (i) { return '<li><b>' + esc(i[0]) + '</b> ' + esc(i[1]) + '</li>'; }).join('') + cont + '</ul>' +
    '<div class="priv-rod"><button type="button" class="btn pri perigo" data-act="m-apagar">' + IC.lixo + ' Apagar meus dados</button>' +
    '<a class="link" href="https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm" target="_blank" rel="noopener noreferrer">Lei 13.709/2018 (LGPD)</a></div></div>';
  d.classList.add('sheet'); d.hidden = false; ui.dlgFn = null;
  var b = d.querySelector('.x'); if (b) b.focus();
}
function novaSimulacao() {
  histGuardar(true);
  agendarSalvar.cancel(); ultSalvo = null; lsDel('escala.sim');
  sim = M.novaSim(); ui.histId = null; ui.reforcoN = 0; ui.histOculto = false;
  ext = { passo: 1, max: 1, presetId: null, presetManual: false, sujo: true, sig: '', gerou: false };
  ui.painel = null; ui.horDiff = false; ui.mostraInfo = false; cache = { val: null, res: null, s40: null };
  render(false); window.scrollTo(0, 0); salvarAgora();
  toast('Nova simulação.');
}
function abrirJson(file, senha) {
  if (!file) return;
  if (!E.exportar || !E.exportar.abrir) { toast('Abrir arquivo indisponível.'); return; }
  var p;
  try { p = E.exportar.abrir(file, senha); } catch (e) { p = Promise.reject(e); }
  senha = null;
  Promise.resolve(p).then(function (r) {
    var l = S.limpar(r);
    if (!l) throw new Error('arquivo inválido');
    ui.pfile = null; ui.tent = 0;
    sim = l; ui.reforcoN = 0;
    ui.painel = null; cache = { val: null, res: null, s40: null };
    var tem = sim.funcionarios.some(temNome);
    ext.sujo = false; ext.sig = calcSig();
    if (precisaGerar()) { sincGrupos(); aplicarJornada(); gerarSim(); }
    ext.gerou = tem; ext.max = tem ? 3 : 1; ext.passo = tem ? 3 : 1; ext.jorOk = tem;
    if (pendSusp().length) ext.passo = 1;
    ui.horDiff = horariosDiferem();
    render(false); window.scrollTo(0, 0); salvarAgora();
    toast('Arquivo aberto.');
  }).then(null, function (e) {
    if (e && e.codigo === 'senha') { pedirSenha(file, ui.pfile === file); return; }
    console.error(e); toast('Não consegui abrir esse arquivo.', 5000);
  });
}
function pedirSenha(file, errou) {
  ui.tent = errou ? (ui.tent || 0) + 1 : 0;
  if (ui.tent >= 5) { ui.pfile = null; ui.tent = 0; fecharDlg(); toast('Muitas tentativas. Tente de novo mais tarde.', 5000); return; }
  ui.pfile = file;
  var d = $('#dlg');
  d.innerHTML = '<div class="dlg" role="dialog" aria-modal="true" aria-labelledby="dlg-t"><h2 id="dlg-t">Arquivo protegido</h2>' +
    '<input type="password" id="pw" class="in" maxlength="100" autocomplete="off" aria-label="Senha">' +
    (errou ? '<p class="erro-txt" role="alert">Senha incorreta</p>' : '') +
    '<div class="dlg-ac"><button type="button" class="btn" data-act="pw-cancel">Cancelar</button><button type="button" class="btn pri" data-act="pw-ok">Abrir</button></div></div>';
  d.hidden = false;
  var i = $('#pw'); if (i) i.focus();
}
function pedirSalvar(erro) {
  var d = $('#dlg');
  d.innerHTML = '<div class="dlg" role="dialog" aria-modal="true" aria-labelledby="dlg-t"><h2 id="dlg-t">Salvar arquivo</h2>' +
    '<label class="rot-in">Senha (opcional, mín. 8 caracteres)<input type="password" id="sv-senha" class="in" maxlength="100" autocomplete="new-password"></label>' +
    (erro ? '<p class="erro-txt" role="alert">Use 8 ou mais caracteres.</p>' : '') +
    '<div class="dlg-ac"><button type="button" class="btn" data-act="dlg-nao">Cancelar</button><button type="button" class="btn pri" data-act="sv-ok">Salvar</button></div></div>';
  d.hidden = false;
  var i = $('#sv-senha'); if (i) i.focus();
}
function apagarTudo() {
  agendarSalvar.cancel(); ultSalvo = null;
  lsLimparTudo();
  sim = M.novaSim();
  ext = { passo: 1, max: 1, presetId: null, presetManual: false, sujo: true, sig: '', gerou: false };
  ui.painel = null; ui.horDiff = false; ui.mostraInfo = false; ui.ultimo = null; ui.sec = {}; cache = { val: null, res: null, s40: null };
  render(false); window.scrollTo(0, 0); agendarSalvar.cancel();
  toast('Dados apagados.');
}

/* ---- tela de recuperação ---- */
function mostrarRecuperacao() {
  try {
    ui.painel = null; ui.dica = null; ui.tut = null; ui.conf = null;
    ['#painel', '#menu', '#dlg', '#tut'].forEach(function (q) { var e = $(q); if (e) { e.hidden = true; e.innerHTML = ''; } });
    var dc = $('#dica'); if (dc) dc.remove();
    document.body.classList.remove('pn-aberto');
    $('#main').innerHTML = '<section class="estreito"><div class="card centro rec"><strong>Algo deu errado</strong><span>Seu trabalho está guardado neste aparelho.</span>' +
      '<div class="rec-ac"><button type="button" class="btn pri" data-act="rec-retry">Tentar de novo</button><button type="button" class="btn" data-act="rec-zero">Começar do zero</button></div>' +
      '<button type="button" class="link" data-act="rec-baixar">Baixar cópia dos dados</button></div></section>';
  } catch (e) { console.error(e); }
}
function baixarCopia() {
  try {
    var l = S.limpar(JSON.parse(JSON.stringify(sim)));
    var blob = new Blob([JSON.stringify(l || {}, null, 1)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'escala-copia.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  } catch (e) { console.error(e); toast('Não foi possível baixar a cópia.'); }
}

/* ============================== exemplo / desenvolvimento ============================== */
function carregarExemplo() {
  sim.funcionarios = DEMO.map(function (d) { return criarFunc(d); });
  if (!sim.empresa.nome) sim.empresa.nome = 'Loja Exemplo';
  ext.sujo = true;
}
function demo(n, passo, painel) {
  sim = M.novaSim();
  ext = { passo: 3, max: 3, presetId: M.presets[0].id, presetManual: false, sujo: true, sig: '', gerou: false, jorOk: true };
  carregarExemplo();
  sim.empresa.nome = 'Loja Exemplo'; sim.empresa.ramo = 'comercio';
  sim.empresa.funcionamento = [0, 1, 2, 3, 4, 5, 6].map(function (d) { return { aberto: n === 7 ? true : d <= 5, abre: 480, fecha: 1080 }; });
  sim.empresa.pico = n === 7 ? [5, 6] : [5];
  semanasAuto();
  ui.horDiff = false;
  if (passo === '1' || passo === '2') { ext.passo = +passo; return; }
  prepararEscala();
  if (painel) setTimeout(function () { abrirPainel(sim.funcionarios[0].id); }, 0);
}

/* ============================== eventos ============================== */
function onClick(ev) {
  var t = ev.target;
  var rc = t.closest && t.closest('[data-act^="rec-"]');
  if (rc) {
    var ra = rc.dataset.act;
    if (ra === 'rec-baixar') baixarCopia();
    else if (ra === 'rec-zero') { lsDel('escala.sim'); try { sim = M.novaSim(); } catch (e0) { /* ok */ } ext = { passo: 1, max: 1, presetId: null, presetManual: false, sujo: true, sig: '', gerou: false }; cache = { val: null, res: null, s40: null }; render(false); }
    else { ui.painel = null; render(false); }
    return;
  }
  if (t.id === 'dlg' && !t.hidden) { if (ui.conf) fecharConf(); else { ui.pfile = null; fecharDlg(); } return; }
  var m = $('#menu');
  if (!m.hidden && !t.closest('#menu') && !t.closest('[data-act="menu"]') && !t.closest('[data-act="ajustes"]') && !t.closest('.dlg.ajuda')) m.hidden = true;
  if (t.closest('#drop')) { $('#arq').click(); return; }
  var cl = t.closest('tr[data-conf-lin]');
  if (cl && ui.conf) { ui.conf.mapa.cabecalho = +cl.dataset.confLin; renderConf(); return; }
  var td = t.closest('td.c');
  if (td && td.closest('#grade')) { alternarCelula(td.dataset.f, +td.dataset.i); return; }
  var el = t.closest('[data-act]');
  if (!el || el.disabled) return;
  var a = el.dataset.act, d = +el.dataset.d, v = el.dataset.v, id = el.dataset.id;
  var f, i;
  switch (a) {
    case 'menu': abrirMenu(el); break;
    case 'ajustes': abrirAjustes(el); break;
    case 'tut-prox': tutIr(1); break;
    case 'tut-volta': tutIr(-1); break;
    case 'tut-fim': fecharTut(); break;
    case 'cob-turno': ui.cobTurno = !ui.cobTurno; recalc3({}); break;
    case 'dica-prox': dicaProx(); break;
    case 'dica-fim': dicaFim(); break;
    case 'm-ajuda': fecharMenu(); abrirTutorial(); break;
    case 'm-hist': fecharMenu(); abrirHistDlg(); break;
    case 'hist-abrir': histAbrir(id); break;
    case 'hist-rem': {
      var voltar = ui.histDlg, nm = '';
      histLer().forEach(function (h) { if (h.id === id) nm = h.nome; });
      confirmar('Remover simulação?', nm, 'Remover', function () { histRemover(id); if (voltar) abrirHistDlg(); else render(true); });
      break;
    }
    case 'm-nova': fecharMenu(); confirmar('Começar outra?', sim.funcionarios.some(temNome) ? 'A atual fica guardada em Minhas simulações.' : 'A tela será limpa.', 'Começar outra', novaSimulacao); break;
    case 'm-abrir': fecharMenu(); $('#arq-json').click(); break;
    case 'm-salvar': fecharMenu(); pedirSalvar(false); break;
    case 'm-apagar': fecharMenu(); confirmar('Apagar meus dados?', 'Apaga tudo deste aparelho. Não dá para desfazer.', 'Apagar', apagarTudo, true); break;
    case 'sv-ok': {
      var sv = $('#sv-senha'), sn = sv ? sv.value : '';
      if (sv) sv.value = '';
      if (sn && sn.length < 8) { sn = ''; pedirSalvar(true); break; }
      fecharDlg();
      var snh = sn; sn = '';
      if (snh && E.exportar.salvar.length < 2) { toast('Proteção por senha indisponível nesta versão.'); break; }
      seguro(function () { return E.exportar.salvar(sim, snh || undefined); }, 'Não foi possível salvar o arquivo.');
      snh = null; break;
    }
    case 'pw-cancel': ui.pfile = null; ui.tent = 0; fecharDlg(); break;
    case 'pw-ok': {
      var pw = $('#pw'), pv = pw ? pw.value : '';
      if (pw) pw.value = '';
      fecharDlg();
      if (ui.pfile) abrirJson(ui.pfile, pv);
      pv = ''; break;
    }
    case 'dlg-nao': fecharDlg(); break;
    case 'dlg-sim': var fn = ui.dlgFn; fecharDlg(); if (fn) fn(); break;
    case 'passo': ir(+el.dataset.p); break;

    // passo 1
    case 'add': adicionarVazio(); break;
    case 'rem':
      id = el.closest('.lin').dataset.id;
      sim.funcionarios = sim.funcionarios.filter(function (x) { return x.id !== id; });
      ext.sujo = true; render(true); break;
    case 'modelo': seguro(function () { return E.importar.modelo(); }, 'Não foi possível baixar o modelo.'); break;
    case 'exemplo': carregarExemplo(); render(false); toast('Exemplo carregado.'); break;
    case 'importar': $('#arq').click(); break;
    case 'ajuda': abrirAjuda(el.dataset.v); break;
    case 'continuar': if (sim.funcionarios.some(temNome)) { sim.funcionarios = sim.funcionarios.filter(temNome); ir(2); } break;

    // passo 2
    case 'ramo': sim.empresa.ramo = v; semanasAuto(); ext.sujo = true; render(true); break;
    case 'dia':
      var fnc = sim.empresa.funcionamento, dia = fnc[d];
      dia.aberto = !dia.aberto;
      if (dia.aberto) {
        var ref = fnc.filter(function (x, k) { return x.aberto && k !== d; })[0];
        if (ref) { dia.abre = ref.abre; dia.fecha = ref.fecha; }
      } else sim.empresa.pico = sim.empresa.pico.filter(function (x) { return x !== d; });
      semanasAuto(); ext.sujo = true; render(true); break;
    case 'difhor':
      if (ui.horDiff) {
        var a0 = sim.empresa.funcionamento.filter(function (x, k) { return x.aberto && k < 5; })[0];
        if (a0) sim.empresa.funcionamento.forEach(function (x, k) { if (k < 5) { x.abre = a0.abre; x.fecha = a0.fecha; } });
      }
      ui.horDiff = !ui.horDiff; ext.sujo = true; render(true); break;
    case 'preset':
      ext.jorOk = true;
      if (v === 'lista') { if (listaTurnos().length) desativarTurnos(); ext.presetId = null; ext.presetManual = false; ext.sujo = true; render(true); break; }
      if (v === 'turnos') ativarTurnos();
      else { if (listaTurnos().length) desativarTurnos(); ext.presetId = v; }
      ext.presetManual = true; ext.sujo = true; render(true); break;
    case 'tn-add':
      if (listaTurnos().length < 4) {
        var nt = listaTurnos().length + 1, cp = clone(listaTurnos()[listaTurnos().length - 1].dias);
        sim.empresa.turnos.push({ id: novoTurnoId(), nome: 'Turno ' + nt, dias: cp }); ext.sujo = true; render(true);
      }
      break;
    case 'tn-rem':
      if (listaTurnos().length > 2) {
        var rt = listaTurnos().splice(d, 1)[0];
        sim.funcionarios.forEach(function (x) { if (x.turno === rt.id) atribuirTurno(x, listaTurnos()[0].id); });
        ext.sujo = true; render(true);
      }
      break;
    case 'tn-set': f = byId(id); if (f) { atribuirTurno(f, v); ext.sujo = true; render(true); } break;
    case 'tn-todos':
      ((ui.tnCargos || [])[+el.dataset.g] || []).forEach(function (fid) { var x = byId(fid); if (x) atribuirTurno(x, v); });
      ext.sujo = true; render(true); break;
    case 'pico':
      i = sim.empresa.pico.indexOf(d);
      if (i >= 0) sim.empresa.pico.splice(i, 1); else sim.empresa.pico.push(d);
      ext.sujo = true; render(true); break;
    case 'folgas': sim.config.folgas = v; ext.sujo = true; render(true); break;
    case 'mulher': f = byId(id); if (f) { f.mulher = !f.mulher; ext.sujo = true; render(true); } break;
    case 'minimo': {
      var np2 = sim.funcionarios.filter(temNome).length, cur = 1;
      try { cur = M.minimoDia(sim, d); } catch (x) { cur = 1; }
      var nv = Math.max(1, Math.min(np2, (+cur || 1) + (+v)));
      if (!Array.isArray(sim.empresa.minimo) || sim.empresa.minimo.length !== 7) sim.empresa.minimo = [null, null, null, null, null, null, null];
      sim.empresa.minimo[d] = nv; ext.sujo = true;
      if (ext.passo === 3) { if (!manual()) gerarTudo({ leve: true }); else recalc3({ topo: true }); } else render(true);
      break;
    }
    case 'feriados':
      sim.empresa.feriados = v === 'abre' ? 'abre' : 'fecha'; ext.sujo = true;
      if (ext.passo === 3) { if (!manual()) gerarTudo({ leve: true }); else recalc3({ topo: true }); } else render(true); break;
    case 'acordo':
      sim.config.acordoColetivo = v ? v === 'sim' : !sim.config.acordoColetivo; if (!sim.config.acordoColetivo) sim.config.folgasMedia = false;
      if (sim.config.acordoColetivo) avisoAcordo();
      ext.sujo = true; if (ext.passo === 3) gerarTudo({ leve: true }); else render(true); break;
    case 'folgasmedia':
      sim.config.folgasMedia = v ? v === 'sim' : !sim.config.folgasMedia; ext.sujo = true;
      if (ext.passo === 3) gerarTudo({ leve: true }); else render(true); break;
    case 'm-base': fecharMenu(); abrirBase(); break;
    case 'm-priv': fecharMenu(); abrirPrivacidade(); break;
    case 'gerar': if (diasAbertos()) ir(3); break;

    // passo 3
    case 'horas': if (+v !== sim.config.horas) { sim.config.horas = +v; gerarTudo(); } break;
    case 'modo':
      fecharMenu();
      if (v === 'manual' && !manual()) { try { entrarManual(); } catch (e2) { console.error(e2); toast('Não foi possível mudar para manual.'); break; } cache.s40 = null; recalc3({ topo: true, full: true }); }
      else if (v === 'auto' && manual()) confirmar('Refazer a escala automaticamente?', 'Os horários digitados serão descartados.', 'Refazer', voltarAuto);
      break;
    case 'conf-abrir': abrirConf(); break;
    case 'imp-ver': if (ui.imp) { ui.imp.ver = !ui.imp.ver; abrirImp(); } break;
    case 'imp-inc': if (ui.imp) { var sx = ui.imp.susp.splice(+el.dataset.i, 1)[0]; if (sx) { delete sx.motivo; ui.imp.linhas.push(sx); } abrirImp(); } break;
    case 'imp-sim': importarConfirmado(); break;
    case 'hor-ver': if (ui.hor) { ui.hor.ver = !ui.hor.ver; abrirHor(); } break;
    case 'hor-inc': if (ui.hor) { ui.hor.inc[el.dataset.k] = true; abrirHor(); } break;
    case 'hor-sim': horConcluir(true); break;
    case 'hor-nao': horConcluir(false); break;
    case 'jorn-ok': { var pj = pendJorn(); ui.jornOk = pj.sig; var jb = $('#jorn-box'); if (jb) jb.innerHTML = jornHTML(); break; }
    case 'imp-ajustar': ui.imp = null; fecharDlg(); abrirConf(ui.confSalvo); break;
    case 'imp-rem': if (ui.imp) { ui.imp.linhas.splice(+el.dataset.i, 1); ui.imp.avisou = null; abrirImp(); } break;
    case 'susp-rem': { var ps = pendSusp(); sim.funcionarios = sim.funcionarios.filter(function (f) { return ps.indexOf(f) < 0; }); ext.sujo = true; render(true); agendarSalvar(); break; }
    case 'susp-ok': { var cz = ui.certos || (ui.certos = {}); pendSusp().forEach(function (f) { cz[f.id] = f.nome; }); atualizaEstado1(); break; }
    case 'conf-cancel': fecharConf(); break;
    case 'conf-aba':
      ui.conf.aba = +v;
      try { var rr = E.importar.tabela(confMatriz()); ui.conf.mapa = rr && rr.mapa ? clone(rr.mapa) : { cabecalho: 0, colunas: {} }; ui.conf.mapa.colunas = ui.conf.mapa.colunas || {}; } catch (e3) { ui.conf.mapa = { cabecalho: 0, colunas: {} }; }
      renderConf(); break;
    case 'conf-sem': { var m0 = ui.ultimo.bruto.mapa; ui.conf.mapa.cabecalho = ui.conf.mapa.cabecalho === -1 ? (m0 && m0.cabecalho >= 0 ? m0.cabecalho : 0) : -1; renderConf(); break; }
    case 'conf-ok':
      if (ui.conf && ui.conf.n > 0 && ui.conf.mapa.colunas.nome != null) {
        var rs = ui.conf.res, lt = ui.conf.lote;
        ui.confSalvo = { mapa: clone(ui.conf.mapa), aba: ui.conf.aba };
        fecharConf();
        ui.imp = { linhas: (rs.linhas || []).slice(), susp: (rs.suspeitas || []).slice(), lote: lt, ver: false, tem: true };
        abrirImp();
      }
      break;
    case 'ts-copia': { var bx = el.closest('.tsem'); copiarLinha(el.dataset.ctx, bx.dataset.id ? byId(bx.dataset.id) : null); repintarTabela(el.dataset.ctx); break; }
    case 'ts-limpa': { var bx2 = el.closest('.tsem'); limparTabela(el.dataset.ctx, bx2.dataset.id ? byId(bx2.dataset.id) : null); repintarTabela(el.dataset.ctx); break; }
    case 'pn-atual': ui.atualAberto = !ui.atualAberto; renderPainel(); break;
    case 'curto-menos': ui.curtoMin = !ui.curtoMin; recalc3({}); break;
    case 'curto-ok': {
      var rc = null; try { rc = M.semanasCurtas(sim); } catch (e5) { rc = null; }
      ext.curtoOculto = rc ? rc.casos : 0; ui.curtoMin = false; recalc3({}); break;
    }
    case 'curto-min': {
      var rc2 = null; try { rc2 = M.semanasCurtas(sim); } catch (e6) { rc2 = null; }
      var dw = rc2 && rc2.dows.length ? rc2.dows[0] : ui.curtoDow;
      if (dw == null) break;
      ui.curtoDow = dw;
      var np3 = sim.funcionarios.filter(temNome).length, cur3 = 1;
      try { cur3 = M.minimoDia(sim, dw); } catch (x3) { cur3 = 1; }
      if (!Array.isArray(sim.empresa.minimo) || sim.empresa.minimo.length !== 7) sim.empresa.minimo = [null, null, null, null, null, null, null];
      sim.empresa.minimo[dw] = Math.max(0, Math.min(np3, cur3 + (+v)));
      ext.sujo = true; gerarTudo({ leve: true }); break;
    }
    case 'ajuste': sim.config.ajuste = v; recalc3({}); break;
    case 'sim40': sim.config.horas = 40; gerarTudo(); break;
    case 'semanas':
      i = Math.max(4, Math.min(8, sim.config.semanas + (+v)));
      if (i !== sim.config.semanas) { sim.config.semanas = i; gerarTudo(); }
      break;
    case 'refazer': sim.funcionarios.forEach(function (x) { x.travas = {}; }); gerarTudo(); toast('Folgas refeitas.'); break;
    case 'iratn': { var pa = $('#pend-atn'); if (pa) { pa.scrollIntoView({ behavior: 'smooth', block: 'start' }); var l1 = pa.nextElementSibling && pa.nextElementSibling.querySelector('li.p'); if (l1) { l1.classList.add('dest'); setTimeout(function () { l1.classList.remove('dest'); }, 1000); } } break; }
    case 'irpend':
      var pe = $('#pendencias');
      if (pe) {
        pe.scrollIntoView({ behavior: 'smooth', block: 'start' });
        var p1 = $('#pendencias li.p.erro') || $('#pendencias li.p'); if (p1) { p1.classList.add('dest'); setTimeout(function () { p1.classList.remove('dest'); }, 1000); }
      }
      break;
    case 'info': ui.mostraInfo = !ui.mostraInfo; $('#s3-pend').innerHTML = pend3(); break;
    case 'imprimir': seguro(function () { return E.exportar.imprimir(sim); }, 'Não foi possível imprimir.'); break;
    case 'enviar': fecharMenu(); pedirEnvio(); break;
    case 'm-dominio': fecharMenu(); seguro(function () { return E.exportar.dominio(sim); }, 'Não foi possível gerar a planilha.'); break;
    case 'rf-info': abrirReforco(); break;
    case 'rf-sim': simularReforco(); break;
    case 'rf-modo':
      if (v === 'cargo' || v === 'equipe') { sim.config.reforco = v; ui.reforcoN = 0; recalc3({}); var dr = $('#dlg .dlg.ref'); if (dr && !$('#dlg').hidden) abrirReforco(); agendarSalvar(); }
      break;
    case 'desfazer': if (ui.desfazer) { var df = ui.desfazer; ui.desfazer = null; $('#toast').hidden = true; df(); } break;
    case 'excel': toast('Gerando Excel…', 2000); seguro(function () { return E.exportar.excel(sim); }, 'Não foi possível gerar o Excel.'); break;

    // painel
    case 'painel': abrirPainel(id); break;
    case 'fechar': fecharPainel(); break;
    case 'pn-sem': i = ui.semPainel + (+v); if (i >= 0 && i < sim.config.semanas) { ui.semPainel = i; ui.editDia = null; painelDin(); } break;
    case 'pn-edit': ui.editDia = ui.editDia === d ? null : d; painelDin(); break;
    case 'pn-cancel': ui.editDia = null; painelDin(); break;
    case 'pn-auto': f = byId(ui.painel); if (f) { delete f.fixos[d]; ui.editDia = null; recalc3({}); } break;
    case 'pn-ok':
      f = byId(ui.painel); if (!f) break;
      var box = el.closest('.edit'), g = function (k) { return M.hm(box.querySelector('[data-x="' + k + '"]').value); };
      var e = g('e'), s = g('s'), si = g('si'), ri = g('ri');
      if (e == null || s == null) { toast('Preencha entrada e saída.'); break; }
      if (s <= e) s += 1440;
      if (si != null && ri != null) { if (si < e) si += 1440; if (ri <= si) ri += 1440; } else { si = null; ri = null; }
      f.fixos = f.fixos || {};
      f.fixos[d] = { e: e, si: si, ri: ri, s: s };
      ui.editDia = null; recalc3({}); break;
    case 'pn-pref':
      f = byId(ui.painel); if (!f) break;
      f.folgaPref = f.folgaPref || [];
      i = f.folgaPref.indexOf(d);
      if (i >= 0) f.folgaPref.splice(i, 1); else f.folgaPref.push(d);
      gerarTudo(); break;
    case 'pn-mulher': f = byId(ui.painel); if (f) { f.mulher = !f.mulher; gerarTudo(); } break;
    case 'pn-menor': f = byId(ui.painel); if (f) { f.menor = !f.menor; recalc3({ full: true }); } break;
  }
}

function onInput(ev) {
  var el = ev.target, f;
  if (el.dataset && el.dataset.impI != null) {   // lista editável da importação: atualiza a linha sem redesenhar
    var il = ui.imp && ui.imp.linhas[+el.dataset.impI];
    if (il) { il.nome = T(el.value, LIM.nome); ui.imp.avisou = null; var av0 = $('#imp-aviso'); if (av0) av0.hidden = true; }
    return;
  }
  if (ext.passo === 1) {
    var lin = el.closest('.lin');
    if (lin && el.dataset.k) {
      f = byId(lin.dataset.id); if (!f) return;
      if (el.dataset.k === 'salario') {
        var dg = el.value.replace(/[^\d.,]/g, '').slice(0, 12);
        if (dg !== el.value) el.value = dg;
        f.salario = lerSalario(dg);
      } else if (el.dataset.k === 'nome' || el.dataset.k === 'cargo') f[el.dataset.k] = T(el.value, el.dataset.k === 'nome' ? LIM.nome : LIM.texto);
      ext.sujo = true; atualizaEstado1(); agendarSalvar();
    }
  } else if (ext.passo === 2) {
    if (el.dataset.tnNome != null) {
      var tq = listaTurnos()[+el.dataset.tnNome];
      if (tq) { tq.nome = T(el.value, 30); ext.sujo = true; agendarSalvar(); }
    } else if (el.dataset.e) {
      if (el.dataset.e === 'cnpj') el.value = maskCnpj(el.value);
      sim.empresa[el.dataset.e] = el.dataset.e === 'cnpj' ? T(el.value, 18) : T(el.value, LIM.empresa);
      ext.sujo = true; agendarSalvar();
    } else if (el.dataset.hg) {
      var hv = M.hm(el.value), cmp = el.dataset.hg.split(':')[1];
      if (hv != null) { sim.empresa.funcionamento.forEach(function (d, k) { if (k < 5 && d.aberto) d[cmp] = hv; }); ext.sujo = true; agendarSalvar(); }
    } else if (el.dataset.hd) {
      var pr = el.dataset.hd.split(':'), hv2 = M.hm(el.value);
      if (hv2 != null) { sim.empresa.funcionamento[+pr[0]][pr[1]] = hv2; ext.sujo = true; agendarSalvar(); }
    }
  } else if (ext.passo === 3 && el.dataset.pf) {
    f = byId(ui.painel); if (!f) return;
    if (el.dataset.pf === 'salario') {
      var dg2 = el.value.replace(/[^\d.,]/g, '').slice(0, 12);
      if (dg2 !== el.value) el.value = dg2;
      f.salario = lerSalario(dg2);
    } else if (el.dataset.pf === 'nome' || el.dataset.pf === 'cargo') f[el.dataset.pf] = T(el.value, el.dataset.pf === 'nome' ? LIM.nome : LIM.texto);
    agendarSalvar();
  }
}
// Salário digitado do jeito natural: "2000" = R$ 2.000,00; "2000,50" ou "2.000,50" = R$ 2.000,50 (formata ao sair do campo)
function lerSalario(txt) {
  var s = String(txt == null ? '' : txt).replace(/[^\d.,]/g, '');
  if (s.indexOf(',') >= 0) { var pv = s.lastIndexOf(','); s = s.slice(0, pv).replace(/[.,]/g, '') + '.' + s.slice(pv + 1).replace(/[.,]/g, ''); }
  else if (!/^\d+\.\d{1,2}$/.test(s)) s = s.replace(/\./g, '');
  var v = parseFloat(s);
  return isFinite(v) && v > 0 ? Math.min(LIM.salarioMax, Math.round(v * 100) / 100) : 0;
}
function onChange(ev) {
  var el = ev.target, f;
  if (el.dataset && el.dataset.impI != null) {
    var cl2 = ui.imp && ui.imp.linhas[+el.dataset.impI];
    if (cl2) el.classList.toggle('susp', impSusp(cl2));
    return;
  }
  if (el.dataset && (el.dataset.k === 'salario' || el.dataset.pf === 'salario')) { var vs = lerSalario(el.value); el.value = vs > 0 ? num2(vs) : ''; return; }
  if (el.dataset && el.dataset.ts) { aoEditarTabela(el); return; }
  if (el.dataset && el.dataset.tnPre != null) {
    var tp = listaTurnos()[+el.dataset.tnPre], dp = diasDoPreset(el.value);
    if (tp && dp) { tp.dias = dp; ext.sujo = true; render(true); }
    return;
  }
  if (el.dataset && el.dataset.tnNome != null) { render(true); return; }
  if (el.dataset && el.dataset.confCol != null && ui.conf) { confSelecionar(+el.dataset.confCol, el.value); return; }
  if (ext.passo === 2 && el.dataset && (el.dataset.hd || el.dataset.hg)) { render(true); return; }
  if (el.id === 'arq') { var fls = el.files; var cp = fls ? [].slice.call(fls) : []; el.value = ''; receberArquivos(cp, null); return; }
  if (el.id === 'arq-json') { var fj = el.files && el.files[0]; el.value = ''; ui.pfile = null; ui.tent = 0; abrirJson(fj); return; }
  if (ext.passo !== 3 || !ui.painel) return;
  f = byId(ui.painel); if (!f) return;
  if (el.dataset.b) {
    var p = $('#painel'), val = function (k) { return M.hm(p.querySelector('[data-b="' + k + '"]').value); };
    var e = val('e'), si = val('si'), ri = val('ri');
    if (e != null) f.base.e = e;
    if (si != null && ri != null && ri > si) { f.base.si = si; f.base.ri = ri; } else { f.base.si = null; f.base.ri = null; }
    recalc3({});
  } else if (el.dataset.pf === 'grupo') {
    var g = T(el.value, LIM.texto);
    f._gManual = !!g; f.grupo = g || (f.cargo || '').trim();
    gerarTudo();
  } else if (el.dataset.pf) {
    if (el.dataset.pf === 'cargo' && !f._gManual) f.grupo = (f.cargo || '').trim();
    if (el.dataset.pf === 'cargo' && !f._gManual) gerarTudo(); else recalc3({});
  }
}
function onKey(ev) {
  if (ui.tut) {
    if (ev.key === 'Escape') fecharTut();
    else if (ev.key === 'ArrowRight') tutIr(1);
    else if (ev.key === 'ArrowLeft') tutIr(-1);
    else prenderFoco(ev, $('#tut'));
    return;
  }
  if (ui.dica) {
    if (ev.key === 'Escape') dicaFim(); else prenderFoco(ev, $('#dica'));
    return;
  }
  if (ev.key === 'Escape') {
    if (ui.conf) fecharConf();
    else if (!$('#dlg').hidden) fecharDlg();
    else if (!$('#menu').hidden) fecharMenu();
    else if (ui.painel) fecharPainel();
    return;
  }
  if (ev.key === 'Enter' && ev.target.id === 'pw') { ev.preventDefault(); $('[data-act="pw-ok"]').click(); return; }
  if (ev.key === 'Enter' && ev.target.id === 'sv-senha') { ev.preventDefault(); $('[data-act="sv-ok"]').click(); return; }
  if (ev.key === 'Enter' && ext.passo === 1 && ev.target.dataset && ev.target.dataset.k && !ev.isComposing) {
    ev.preventDefault(); enterLinha(ev.target); return;
  }
  var cel = ev.target.closest && ev.target.closest('#grade td.c');
  if (cel) { teclaGrade(ev, cel); return; }
  var dr = ev.target.closest && ev.target.closest('#drop');
  if (dr && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); $('#arq').click(); }
}
function enterLinha(el) {
  var lin = el.closest('.lin'), k = el.dataset.k;
  if (k === 'nome') { var c = lin.querySelector('.cargo'); if (c) c.focus(); return; }
  if (k === 'cargo') { var s = lin.querySelector('.sal'); if (s) s.focus(); return; }
  var prox = lin.nextElementSibling;
  if (prox && prox.classList.contains('lin')) { var n = prox.querySelector('.nome'); if (n) n.focus(); return; }
  var f = byId(lin.dataset.id);
  if (f && temNome(f)) adicionarVazio();
}
function onPaste(ev) {
  var el = ev.target;
  if (ext.passo !== 1 || !el.dataset || el.dataset.k !== 'nome') return;
  var t = ev.clipboardData ? ev.clipboardData.getData('text') : '';
  if (!t || !/[\n\t]/.test(t.replace(/[\r\n]+$/, ''))) return;
  ev.preventDefault();
  colarPessoas(t, el.closest('.lin'));
}
function zonaDrop(ev) { return ev.target.closest && ev.target.closest('[data-drop]'); }
function onDragOver(ev) {
  var z = zonaDrop(ev);
  if (!z || ext.passo !== 1) return;
  ev.preventDefault(); z.classList.add('sobre');
}
function onDragLeave(ev) { var z = zonaDrop(ev); if (z) z.classList.remove('sobre'); }
function onDrop(ev) {
  var z = zonaDrop(ev);
  if (!z || ext.passo !== 1) return;
  ev.preventDefault(); z.classList.remove('sobre');
  var dt = ev.dataTransfer;
  receberArquivos(dt && dt.files ? [].slice.call(dt.files) : [], dt && dt.items);
}

/* ============================== tutorial e dicas ============================== */
function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function lsDel(k) { if (ui.semGravar) return; try { localStorage.removeItem(k); } catch (e) { /* ok */ } }
/* apagar meus dados: tira tudo de 'escala.*', menos as marcas de "já vi" (não são dados pessoais) */
function lsLimparTudo() {
  try {
    for (var i = localStorage.length - 1; i >= 0; i--) {
      var k = localStorage.key(i);
      if (k && k.indexOf('escala.') === 0 && k !== 'escala.tutorial' && k !== 'escala.dicas') localStorage.removeItem(k);
    }
  } catch (e) { /* ok */ }
  hist.lista = null; ui.histId = null; ui.reforcoN = 0;
}
function lsSet(k, v) { if (ui.semGravar) return false; try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
/* marca de "já vi": localStorage e, como reserva, sessionStorage (navegador sem armazenamento local) */
function vistoGet(k) {
  if (lsGet(k)) return true;
  try { return !!sessionStorage.getItem(k); } catch (e) { return false; }
}
function vistoSet(k) { lsSet(k, '1'); try { sessionStorage.setItem(k, '1'); } catch (e) { /* ok */ } }
var SV = 'viewBox="0 0 240 130" xmlns="http://www.w3.org/2000/svg" role="img" aria-hidden="true" font-family="Montserrat,Arial,sans-serif"';
var SLIDES = [
  { t: 'Monte a escala da sua equipe', p: 'Em 3 passos o sistema monta uma escala dentro da nova lei.',
    svg: '<svg ' + SV + '><line x1="40" y1="50" x2="200" y2="50" stroke="#CAF1CE" stroke-width="5"/>' +
      '<circle cx="40" cy="50" r="24" fill="#052460"/><text x="40" y="58" text-anchor="middle" fill="#fff" font-size="22" font-weight="700">1</text>' +
      '<circle cx="120" cy="50" r="24" fill="#052460"/><text x="120" y="58" text-anchor="middle" fill="#fff" font-size="22" font-weight="700">2</text>' +
      '<circle cx="200" cy="50" r="24" fill="#CAF1CE" stroke="#052460" stroke-width="3"/><text x="200" y="58" text-anchor="middle" fill="#052460" font-size="22" font-weight="700">3</text>' +
      '<g fill="#08267B" font-size="13" font-weight="600" text-anchor="middle"><text x="40" y="105">Equipe</text><text x="120" y="105">Empresa</text><text x="200" y="105">Escala</text></g></svg>' },
  { t: '1 · Envie a equipe', p: 'Digite a equipe aqui mesmo ou anexe uma lista pronta (Excel, PDF). Seus dados ficam só neste aparelho.',
    svg: '<svg ' + SV + '><rect x="36" y="64" width="168" height="56" rx="14" fill="#fff" stroke="#71C7D8" stroke-width="3" stroke-dasharray="8 6"/>' +
      '<rect x="98" y="6" width="44" height="56" rx="6" fill="#fff" stroke="#052460" stroke-width="3"/><path d="M128 6v14h14" fill="#CAF1CE" stroke="#052460" stroke-width="3" stroke-linejoin="round"/>' +
      '<g stroke="#48778B" stroke-width="3" stroke-linecap="round"><path d="M106 34h28M106 44h28M106 54h18"/></g>' +
      '<path d="M120 78v22m-9-9l9 9 9-9" fill="none" stroke="#052460" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>' },
  { t: '2 · Responda poucas perguntas', p: 'Diga o ramo, quando a empresa abre e como é a jornada hoje.',
    svg: '<svg ' + SV + '><rect x="20" y="10" width="92" height="30" rx="15" fill="#CAF1CE" stroke="#052460" stroke-width="2.5"/><text x="66" y="30" text-anchor="middle" fill="#052460" font-size="13" font-weight="700">Comércio</text>' +
      '<rect x="120" y="10" width="86" height="30" rx="15" fill="#fff" stroke="#DCE5EE" stroke-width="2.5"/><text x="163" y="30" text-anchor="middle" fill="#48778B" font-size="13" font-weight="600">Serviços</text>' +
      '<g font-size="12" font-weight="700" text-anchor="middle">' + [0, 1, 2, 3, 4, 5, 6].map(function (i) { var on = i < 6; return '<circle cx="' + (34 + i * 28) + '" cy="68" r="12" fill="' + (on ? '#CAF1CE' : '#fff') + '" stroke="' + (on ? '#052460' : '#DCE5EE') + '" stroke-width="2.5"/><text x="' + (34 + i * 28) + '" y="72" fill="' + (on ? '#052460' : '#48778B') + '">' + DIAS_LETRA[i] + '</text>'; }).join('') + '</g>' +
      '<rect x="40" y="94" width="160" height="28" rx="10" fill="#fff" stroke="#DCE5EE" stroke-width="2.5"/><text x="120" y="113" text-anchor="middle" fill="#052460" font-size="13" font-weight="600">das 08:00 às 18:00</text></svg>' },
  { t: '3 · Veja e ajuste', p: 'A escala sai pronta. Toque num dia para trocar trabalho por folga.',
    svg: '<svg ' + SV + '>' + [0, 1, 2].map(function (r) { return [0, 1, 2, 3, 4, 5].map(function (c) { var f = (c + r * 2) % 6 === 0; return '<rect x="' + (28 + c * 32) + '" y="' + (8 + r * 28) + '" width="26" height="22" rx="6" fill="' + (f ? '#fff' : '#CAF1CE') + '" stroke="' + (f ? '#DCE5EE' : 'none') + '" stroke-width="2"/>' + (f ? '<text x="' + (41 + c * 32) + '" y="' + (24 + r * 28) + '" text-anchor="middle" fill="#48778B" font-size="11" font-weight="700">F</text>' : ''); }).join(''); }).join('') +
      '<circle cx="109" cy="47" r="19" fill="none" stroke="#71C7D8" stroke-width="3.5"/>' +
      '<rect x="62" y="94" width="116" height="28" rx="14" fill="#CAF1CE"/><circle cx="80" cy="108" r="9" fill="#8AE57C"/><path d="M76 108l3 3 5-6" fill="none" stroke="#052460" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<text x="134" y="112" text-anchor="middle" fill="#052460" font-size="11" font-weight="700">Conforme a lei</text></svg>' }
];
var focoAntes = null;
function abrirTutorial() {
  vistoSet('escala.tutorial');   // visto assim que aparece: sair de qualquer jeito (fechar a aba, recarregar) não o traz de volta
  var box = $('#tut');
  focoAntes = document.activeElement;
  ui.tut = { i: 0 };
  box.hidden = false;
  renderTut();
}
function renderTut() {
  var box = $('#tut'), i = ui.tut.i, sl = SLIDES[i], ult = i === SLIDES.length - 1;
  box.innerHTML = '<div class="dlg tut" role="dialog" aria-modal="true" aria-labelledby="tut-t">' +
    '<button type="button" class="link tut-pular" data-act="tut-fim">Pular</button>' +
    (i === 0 ? '<img class="tut-logo" src="assets/escala-logo-p.png" alt="Escala Mais+">' : '') +
    '<div class="tut-ilu">' + sl.svg + '</div><h2 id="tut-t">' + esc(sl.t) + '</h2><p>' + esc(sl.p) + '</p>' +
    '<div class="tut-dots" aria-hidden="true">' + SLIDES.map(function (x, k) { return '<span' + (k === i ? ' class="on"' : '') + '></span>'; }).join('') + '</div>' +
    '<div class="tut-ac"><button type="button" class="btn' + (i === 0 ? ' oculto' : '') + '" data-act="tut-volta">Voltar</button>' +
    '<button type="button" class="btn pri" data-act="tut-prox">' + (ult ? 'Começar' : 'Próximo') + '</button></div></div>';
  var b = $('[data-act="tut-prox"]', box); if (b) b.focus();
}
function tutIr(d) {
  var n = ui.tut.i + d;
  if (n < 0) return;
  if (n >= SLIDES.length) { fecharTut(); return; }
  ui.tut.i = n; renderTut();
}
function fecharTut() {
  vistoSet('escala.tutorial');
  $('#tut').hidden = true; $('#tut').innerHTML = ''; ui.tut = null;
  if (focoAntes && focoAntes.focus) try { focoAntes.focus(); } catch (e) { /* ok */ }
  if (ext.passo === 3) setTimeout(iniciarDicas, 300);
}
function prenderFoco(ev, raiz) {
  if (ev.key !== 'Tab') return;
  var fs = $$('button, [href], input, select', raiz).filter(function (e) { return !e.disabled && e.offsetParent !== null && e.style.visibility !== 'hidden'; });
  if (!fs.length) return;
  var a = document.activeElement, i = fs.indexOf(a);
  if (ev.shiftKey && i <= 0) { ev.preventDefault(); fs[fs.length - 1].focus(); }
  else if (!ev.shiftKey && (i === fs.length - 1 || i < 0)) { ev.preventDefault(); fs[0].focus(); }
}

var DICAS = [
  { sel: '#s3-selo .selo', t: 'Verde = dentro da lei. Vermelho = toque para ver o que corrigir.' },
  { sel: '#grade td.c.T', t: 'Toque num dia para trocar trabalho ↔ folga.' },
  { sel: '#grade .nome-btn', t: 'Toque no nome para ver e mudar os horários.' },
  { sel: '.aj-btn', t: 'Prefere digitar os horários? Abra Ajustes e escolha Manual.' },
  { sel: '[data-act="imprimir"]', t: 'Pronto? Imprima ou salve em PDF.' }
];
function iniciarDicas() {
  if (ui.dica || ui.semTut || ui.dicasFeitas || vistoGet('escala.dicas') || ext.passo !== 3 || ui.tut || ui.painel) return;
  vistoSet('escala.dicas'); ui.dicasFeitas = true;   // uma única vez por navegador, qualquer que seja o jeito de fechar
  var d = document.createElement('div');
  d.id = 'dica'; d.className = 'dica';
  d.innerHTML = '<div class="dica-anel"></div><div class="dica-bal" role="dialog" aria-modal="true" aria-label="Dica"><p></p><div class="dica-ac"><button type="button" class="link" data-act="dica-fim">Pular</button><button type="button" class="btn pri mini" data-act="dica-prox">Entendi</button></div></div>';
  document.body.appendChild(d);
  ui.dica = { i: -1, el: null };
  dicaProx();
}
function dicaProx() {
  var d = ui.dica; if (!d) return;
  var i = d.i + 1, el = null;
  while (i < DICAS.length && !(el = $(DICAS[i].sel))) i++;
  if (i >= DICAS.length) { dicaFim(); return; }
  d.i = i; d.el = el;
  try { el.scrollIntoView({ block: 'center', inline: 'center' }); } catch (e) { /* ok */ }
  $('#dica .dica-bal p').textContent = DICAS[i].t;
  $('#dica [data-act="dica-prox"]').textContent = 'Entendi';
  dicaPos();
  var b = $('#dica [data-act="dica-prox"]'); if (b) b.focus();
}
function dicaPos() {
  var d = ui.dica; if (!d || !d.el || !document.body.contains(d.el)) return;
  var r = d.el.getBoundingClientRect(), pad = 6, vw = window.innerWidth, vh = window.innerHeight;
  var anel = $('#dica .dica-anel'), bal = $('#dica .dica-bal');
  var big = r.width > vw * 0.6 || r.height > vh * 0.5;
  anel.style.left = (r.left - pad) + 'px'; anel.style.top = (r.top - pad) + 'px';
  anel.style.width = (r.width + pad * 2) + 'px'; anel.style.height = (r.height + pad * 2) + 'px';
  anel.style.borderRadius = Math.min(16, r.height / 2 + pad) + 'px';
  var w = Math.min(300, vw - 24); bal.style.width = w + 'px';
  var bh = bal.offsetHeight, top;
  if (r.bottom + pad + 12 + bh <= vh - 8) top = r.bottom + pad + 12;
  else if (r.top - pad - 12 - bh >= 8) top = r.top - pad - 12 - bh;
  else top = Math.max(8, vh - bh - 12);
  var left = Math.max(12, Math.min(vw - w - 12, r.left + r.width / 2 - w / 2));
  bal.style.left = left + 'px'; bal.style.top = top + 'px';
}
function dicaFim() {
  vistoSet('escala.dicas'); ui.dicasFeitas = true; ui.dica = null;
  var d = $('#dica'); if (d) d.remove();
}

/* ============================== início ============================== */
/* ---- botão Voltar do aparelho: fecha o que está aberto; sem nada aberto, volta um passo ---- */
var nav = { pilha: 0, ignora: 0, buf: false };
var CAMADAS = [['dlg', '#dlg'], ['menu', '#menu'], ['tut', '#tut'], ['painel', '#painel']];
function navAbertas() {
  return CAMADAS.filter(function (c) { var e = $(c[1]); return e && !e.hidden; }).length;
}
function navPush() { try { history.pushState({ esc: 1 }, ''); return true; } catch (e) { return false; } }
function navBuf() {
  if (ext.passo > 1 && !nav.buf && !nav.pilha && !nav.ignora) { if (navPush()) nav.buf = true; }
}
function navSync() {
  if (nav.ignora) return;
  var n = navAbertas(), d = n - nav.pilha;
  if (d > 0) { for (var i = 0; i < d; i++) navPush(); nav.pilha = n; }
  else if (d < 0 && !nav.viaPop) { nav.pilha = n; nav.ignora++; try { history.go(d); } catch (e) { nav.ignora--; } }
  else if (d < 0) nav.pilha = n;
}
function navFecharTopo() {
  var q = $('#dlg'), m = $('#menu'), t = $('#tut'), pn = $('#painel');
  nav.viaPop = true;
  try {
    if (q && !q.hidden) { ui.conf ? fecharConf() : (ui.pfile = null, fecharDlg()); }
    else if (m && !m.hidden) fecharMenu();
    else if (t && !t.hidden) fecharTut();
    else if (pn && !pn.hidden) fecharPainel();
  } finally { nav.viaPop = false; }
}
function iniciarNavegacao() {
  try { history.replaceState({ esc: 0 }, ''); } catch (e) { return; }
  var mo = new MutationObserver(function () { navSync(); });
  CAMADAS.forEach(function (c) { var e = $(c[1]); if (e) mo.observe(e, { attributes: true, attributeFilter: ['hidden'] }); });
  window.addEventListener('popstate', function () {
    if (nav.ignora) { nav.ignora--; if (!nav.ignora) navSync(); return; }
    if (nav.pilha > 0) { nav.pilha--; navFecharTopo(); navSync(); return; }
    nav.buf = false;
    if (ui.dica) { dicaFim(); navBuf(); return; }
    if (ext.passo > 1) { guard(function () { ir(ext.passo - 1); })(); navBuf(); }
  });
  // ao focar um campo, leva-o para a vista (longe da barra fixa e do teclado)
  document.addEventListener('focusin', function (e) {
    var el = e.target;
    if (!el.matches || !el.matches('input:not([type=checkbox]), select, textarea')) return;
    setTimeout(function () { try { if (document.activeElement === el) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (x) { /* ok */ } }, 320);
  });
  navBuf();
}
function guard(fn) {
  return function (ev) {
    try { fn(ev); } catch (e) { console.error(e); mostrarRecuperacao(); }
  };
}
function init() {
  if (E.bloqueado) return;   // página dentro de moldura de outro site (ver erros.js)
  if (!M || !M.novaSim || !M.gerar || !M.validar || !S || typeof S.limpar !== 'function' || typeof S.texto !== 'function') {
    $('#main').innerHTML = '<section class="estreito"><div class="card centro"><strong>Não foi possível carregar o simulador.</strong><span>Atualize a página. Se continuar, avise o escritório.</span></div></section>';
    return;
  }
  window.__aoErro = function () { if (ui.emRender) mostrarRecuperacao(); };
  if (!carregar()) sim = M.novaSim();
  expirarHist();
  document.addEventListener('click', guard(onClick));
  document.addEventListener('toggle', function (e) { var d = e.target; if (d.dataset && d.dataset.sec) ui.sec[d.dataset.sec] = d.open; }, true);
  document.addEventListener('input', guard(onInput));
  document.addEventListener('change', guard(onChange));
  document.addEventListener('keydown', guard(onKey));
  document.addEventListener('paste', guard(onPaste));
  document.addEventListener('dragover', guard(onDragOver));
  document.addEventListener('dragleave', guard(onDragLeave));
  document.addEventListener('drop', guard(onDrop));
  window.addEventListener('beforeunload', salvarAgora);
  window.addEventListener('pagehide', salvarAgora);
  // arrastar arquivo fora da zona não deve abrir o arquivo no navegador
  window.addEventListener('dragover', function (e) { e.preventDefault(); });
  window.addEventListener('drop', function (e) { e.preventDefault(); });

  // parâmetros de URL: só os conhecidos, valores por lista branca (nunca vão para o DOM)
  var q = new URLSearchParams(location.search);
  var pDemo = q.get('demo'); pDemo = (pDemo === '1' || pDemo === '7') ? pDemo : null;
  var pPasso = q.get('passo'); pPasso = (pPasso === '1' || pPasso === '2') ? pPasso : null;
  var pPainel = q.get('painel') === '1' ? '1' : null;
  var forcaTut = q.get('tutorial') === '1';
  ui.semTut = !!pDemo && !forcaTut;
  ui.semHist = !!pDemo;
  ui.semGravar = !!pDemo;   // modo demonstração: nada é gravado no aparelho
  var tc = $('#tut');
  tc.addEventListener('touchstart', function (e) { ui.tx = e.changedTouches[0].clientX; }, { passive: true });
  tc.addEventListener('touchend', function (e) { var dx = e.changedTouches[0].clientX - (ui.tx || 0); if (Math.abs(dx) > 50 && ui.tut) tutIr(dx < 0 ? 1 : -1); }, { passive: true });
  window.addEventListener('resize', dicaPos);
  window.addEventListener('scroll', dicaPos, true);
  try {
    if (pDemo) { demo(pDemo === '7' ? 7 : 1, pPasso, pPainel); }
    else {
      if (!sim.funcionarios.some(temNome)) { ext.passo = 1; ext.max = 1; }
      else if (ext.passo === 3 && !ext.gerou) ext.passo = 2;
      if (ext.passo === 2) ui.horDiff = horariosDiferem();
      if (ext.passo === 3) prepararEscala();
    }
  } catch (e) { console.error(e); ext.passo = 1; }
  render(false);
  iniciarNavegacao();
  if (ui.avisoRec) { ui.avisoRec = false; toast('Não consegui recuperar a simulação anterior.', 5000); }
  if (!ui.semTut && (forcaTut || !vistoGet('escala.tutorial'))) abrirTutorial();
  if (q.get('imprimir') === '1' && pDemo) {
    window.print = function () { };
    setTimeout(function () { try { E.exportar.imprimir(sim); } catch (e) { console.error(e); } }, 0);
  }
}
init();
})();
