/* Segurança: saneamento de dados por lista branca e proteção do arquivo por senha.
   Sem DOM e sem dependências. Nada aqui lança exceção em `texto`/`limpar`/`cifrado`; as funções
   de criptografia rejeitam a Promise com mensagens curtas. Escape de HTML é tarefa da interface. */
(function () {
  'use strict';
  var E = (window.Escala = window.Escala || {});

  var limites = { funcionarios: 300, nome: 80, texto: 60, empresa: 100, semanasMin: 4, semanasMax: 8,
    arquivoMB: 15, linhas: 5000, colunas: 80, salarioMax: 1000000 };

  var RAMOS = ['comercio', 'servicos', 'industria', 'alimentacao', 'saude', 'rural', 'outro'];
  var AJUSTES = ['saida', 'intervalo', 'entrada', 'nenhum'];
  var ITER = 310000, ITER_MIN = 100000, ITER_MAX = 2000000;

  /* ---------- leitura segura ---------- */

  function ehObj(o) {
    try { return o !== null && typeof o === 'object' && !Array.isArray(o); } catch (e) { return false; }
  }
  function ehArr(o) { try { return Array.isArray(o); } catch (e) { return false; } }

  // Lê uma propriedade própria; getter malicioso, proxy e chaves perigosas viram undefined.
  function ler(o, k) {
    try {
      if (o === null || typeof o !== 'object') return undefined;
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') return undefined;
      if (!Object.prototype.hasOwnProperty.call(o, k)) return undefined;
      return o[k];
    } catch (e) { return undefined; }
  }

  // Primeiros `max` itens de um array (corta antes de iterar).
  function itens(a, max) {
    var out = [];
    try {
      var n = Math.min(a.length >>> 0, max);
      for (var i = 0; i < n; i++) out.push(a[i]);
    } catch (e) { /* devolve o que deu */ }
    return out;
  }

  function inteiro(v) { return typeof v === 'number' && isFinite(v) && Math.floor(v) === v; }

  /* ---------- texto ---------- */

  var RE_ESPACOS = /[\t\n\v\f\r\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]/g;
  var RE_INVISIVEL = /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;
  var RE_SUBST_SOLTO = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

  function texto(v, max) {
    try {
      if (typeof max !== 'number' || !isFinite(max) || max < 0) max = limites.texto;
      max = Math.floor(max);
      var s;
      if (typeof v === 'string') s = v;
      else if ((typeof v === 'number' && isFinite(v)) || typeof v === 'boolean') s = String(v);
      else return '';
      s = s.slice(0, max * 4 + 64);                 // limite grosseiro antes de processar
      s = s.normalize('NFC').replace(RE_ESPACOS, ' ').replace(RE_INVISIVEL, '').replace(RE_SUBST_SOLTO, '');
      s = s.replace(/\s+/g, ' ').trim();
      if (s.length > max) {
        s = s.slice(0, max);
        var c = s.charCodeAt(s.length - 1);
        if (c >= 0xD800 && c <= 0xDBFF) s = s.slice(0, -1);   // não parte par substituto
        s = s.trim();
      }
      return s;
    } catch (e) { return ''; }
  }

  /* ---------- turnos e datas ---------- */

  function turno(t) {
    if (!ehObj(t)) return null;
    var e = ler(t, 'e'), s = ler(t, 's'), si = ler(t, 'si'), ri = ler(t, 'ri');
    if (!inteiro(e) || !inteiro(s) || e < 0 || e >= 1440 || s <= e || s > e + 1440) return null;
    var semI = (si === null || si === undefined) && (ri === null || ri === undefined);
    if (semI) return { e: e, si: null, ri: null, s: s };
    if (!inteiro(si) || !inteiro(ri) || !(e < si && si < ri && ri < s)) return null;
    return { e: e, si: si, ri: ri, s: s };
  }

  function p2(n) { return (n < 10 ? '0' : '') + n; }

  function segundaISO(v) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof v === 'string' ? v : '');
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    if (y < 2020 || y > 2100) return null;
    var dt = new Date(y, mo - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
    var seg = new Date(y, mo - 1, d - ((dt.getDay() + 6) % 7));
    return seg.getFullYear() + '-' + p2(seg.getMonth() + 1) + '-' + p2(seg.getDate());
  }

  function dows(v) {
    var out = [];
    if (!ehArr(v)) return out;
    itens(v, 50).forEach(function (x) { if (inteiro(x) && x >= 0 && x <= 6 && out.indexOf(x) < 0) out.push(x); });
    return out;
  }

  function minimos(v) {
    var a = ehArr(v) ? itens(v, 7) : [], out = [];
    for (var i = 0; i < 7; i++) out.push(inteiro(a[i]) && a[i] >= 0 && a[i] <= limites.funcionarios ? a[i] : null);
    return out;
  }

  /* ---------- limpar ---------- */

  function funcionamentoPadrao(i) {
    return i < 5 ? { aberto: true, abre: 480, fecha: 1080 } :
      i === 5 ? { aberto: true, abre: 480, fecha: 720 } : { aberto: false, abre: 480, fecha: 1080 };
  }

  function limparFunc(f, W, usados, contador) {
    var N = 7 * W, i;
    var id = texto(ler(f, 'id'), 40).replace(/[^A-Za-z0-9_-]/g, '');
    if (!id || id === '__proto__' || id === 'constructor' || id === 'prototype' || usados[id] === 1) {
      do { contador.n++; id = 'f' + contador.n; } while (usados[id] === 1);
    }
    usados[id] = 1;

    var atualIn = ler(f, 'atual'), atual = [];
    var ai = ehArr(atualIn) ? itens(atualIn, 7) : [];
    for (i = 0; i < 7; i++) atual.push(turno(ai[i]));

    var bIn = ler(f, 'base'), base = { e: 480, si: 720, ri: 840 };
    if (ehObj(bIn)) {
      var be = ler(bIn, 'e'), bsi = ler(bIn, 'si'), bri = ler(bIn, 'ri');
      if (inteiro(be) && be >= 0 && be < 1440) {
        if ((bsi === null || bsi === undefined) && (bri === null || bri === undefined)) base = { e: be, si: null, ri: null };
        else if (inteiro(bsi) && inteiro(bri) && be < bsi && bsi < bri && bri < be + 1440) base = { e: be, si: bsi, ri: bri };
      }
    }

    var fxIn = ler(f, 'fixos'), fixos = {};
    for (i = 0; i < 7; i++) {
      var t = turno(ler(fxIn, String(i)));
      if (t) fixos[String(i)] = t;
    }

    var esc = ler(f, 'escala'), escala = '';
    if (typeof esc === 'string' && esc.length) {
      esc = esc.slice(0, N).toUpperCase();
      for (i = 0; i < N; i++) escala += esc.charAt(i) === 'T' ? 'T' : 'F';
    }

    var tvIn = ler(f, 'travas'), travas = {};
    for (i = 0; i < N; i++) {
      var tv = ler(tvIn, String(i));
      if (tv === 'T' || tv === 'F') travas[String(i)] = tv;
    }

    var sal = ler(f, 'salario');
    var out = {
      id: id,
      nome: texto(ler(f, 'nome'), limites.nome),
      cargo: texto(ler(f, 'cargo'), limites.texto),
      grupo: texto(ler(f, 'grupo'), limites.texto),
      turno: texto(ler(f, 'turno'), 12).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8),
      salario: (typeof sal === 'number' && isFinite(sal) && sal >= 0 && sal <= limites.salarioMax) ? sal : 0,
      mulher: ler(f, 'mulher') === true,
      menor: ler(f, 'menor') === true,
      atual: atual, base: base, fixos: fixos,
      folgaPref: dows(ler(f, 'folgaPref')),
      escala: escala, travas: travas
    };

    // campos auxiliares da interface: _nome (boolean, número, texto curto ou turno válido)
    var chaves = [];
    try { chaves = Object.keys(f).slice(0, 200); } catch (e) { chaves = []; }
    chaves.forEach(function (k) {
      if (!/^_[A-Za-z0-9_]{0,38}$/.test(k) || k === '__proto__') return;
      var v = ler(f, k);
      if (typeof v === 'boolean' || (typeof v === 'number' && isFinite(v))) out[k] = v;
      else if (typeof v === 'string') out[k] = texto(v, 40);
      else { var tt = turno(v); if (tt) out[k] = tt; }
    });
    return out;
  }

  function limparObj(raw) {
    var emp = ler(raw, 'empresa'), cfg = ler(raw, 'config'), i;

    var fIn = ler(emp, 'funcionamento'), fi = ehArr(fIn) ? itens(fIn, 7) : [];
    var fun = [];
    for (i = 0; i < 7; i++) {
      var d = fi[i], p = funcionamentoPadrao(i), ab = ler(d, 'abre'), fe = ler(d, 'fecha');
      var ok = inteiro(ab) && inteiro(fe) && ab >= 0 && ab <= 1440 && fe >= 0 && fe <= 1440 && fe > ab;
      fun.push({ aberto: ehObj(d) ? ler(d, 'aberto') === true : p.aberto, abre: ok ? ab : 480, fecha: ok ? fe : 1080 });
    }
    var ramo = ler(emp, 'ramo');
    var cnpj = texto(ler(emp, 'cnpj'), 20).replace(/[^0-9.\/-]/g, '');

    var horas = ler(cfg, 'horas'), semanas = ler(cfg, 'semanas');
    semanas = inteiro(semanas) ? Math.max(limites.semanasMin, Math.min(limites.semanasMax, semanas)) : limites.semanasMin;
    var folgas = ler(cfg, 'folgas'), ajuste = ler(cfg, 'ajuste'), modo = ler(cfg, 'modo');

    var tIn = ler(emp, 'turnos'), turnos = [], idsT = {};
    if (ehArr(tIn)) {
      itens(tIn, 4).forEach(function (t) {
        if (!ehObj(t)) return;
        var tid = texto(ler(t, 'id'), 12).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8);
        if (!tid || idsT[tid]) { var n = 1; while (idsT['t' + n]) n++; tid = 't' + n; }
        idsT[tid] = 1;
        var dIn = ler(t, 'dias'), da = ehArr(dIn) ? itens(dIn, 7) : [], dias = [];
        for (var q = 0; q < 7; q++) dias.push(turno(da[q]));
        turnos.push({ id: tid, nome: texto(ler(t, 'nome'), 30), dias: dias });
      });
    }

    var fl = ler(raw, 'funcionarios'), lista = [], usados = Object.create(null), contador = { n: 0 };
    if (ehArr(fl)) {
      itens(fl, limites.funcionarios).forEach(function (f) {
        if (ehObj(f)) {
          var lf = limparFunc(f, semanas, usados, contador);
          if (lf.turno && !idsT[lf.turno]) lf.turno = '';
          lista.push(lf);
        }
      });
    }

    return {
      versao: 1,
      empresa: {
        nome: texto(ler(emp, 'nome'), limites.empresa),
        cnpj: cnpj,
        ramo: RAMOS.indexOf(ramo) >= 0 ? ramo : 'comercio',
        feriados: ler(emp, 'feriados') === 'abre' ? 'abre' : 'fecha',
        funcionamento: fun,
        pico: dows(ler(emp, 'pico')),
        minimo: minimos(ler(emp, 'minimo')),
        turnos: turnos
      },
      config: {
        horas: (horas === 40 || horas === 42) ? horas : 42,
        inicio: segundaISO(ler(cfg, 'inicio')) || '2026-12-14',
        semanas: semanas,
        folgas: folgas === 'fixa' ? 'fixa' : 'rodizio',
        acordoColetivo: ler(cfg, 'acordoColetivo') === true,
        ajuste: AJUSTES.indexOf(ajuste) >= 0 ? ajuste : 'saida',
        folgasMedia: ler(cfg, 'folgasMedia') === true,
        reforco: ler(cfg, 'reforco') === 'cargo' ? 'cargo' : 'equipe',
        modo: modo === 'manual' ? 'manual' : 'auto'
      },
      funcionarios: lista
    };
  }

  function parseSeguro(v) {
    if (typeof v !== 'string') return v;
    if (v.length > limites.arquivoMB * 1024 * 1024) return null;
    try { return JSON.parse(v); } catch (e) { return null; }
  }

  function limpar(obj) {
    try {
      var raw = parseSeguro(obj);
      if (!ehObj(raw)) return null;
      return limparObj(raw);
    } catch (e) { return null; }
  }

  /* ---------- base64 ---------- */

  function paraB64(bytes) {
    var s = '', passo = 0x8000;
    for (var i = 0; i < bytes.length; i += passo) s += String.fromCharCode.apply(null, bytes.subarray(i, i + passo));
    return btoa(s);
  }
  function deB64(b64) {
    var bin = atob(b64), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function b64Valido(s, minLen, maxLen) {
    return typeof s === 'string' && s.length >= minLen && s.length <= maxLen && s.length % 4 === 0 &&
      /^[A-Za-z0-9+\/]*={0,2}$/.test(s);
  }

  /* ---------- criptografia ---------- */

  function erro(msg, codigo) { var e = new Error(msg); if (codigo) e.codigo = codigo; return e; }

  function temCripto() {
    try { return typeof crypto !== 'undefined' && !!crypto.subtle && typeof crypto.getRandomValues === 'function'; }
    catch (e) { return false; }
  }

  var SENHA_MIN = 8;   // só para cifrar; arquivo antigo com senha curta continua abrindo
  function senhaOk(s) { return typeof s === 'string' && s.length >= SENHA_MIN && s.length <= 128; }
  function senhaAbre(s) { return typeof s === 'string' && s.length >= 1 && s.length <= 128; }

  function derivar(senha, sal, iter) {
    var enc = new TextEncoder().encode(senha.normalize('NFC'));
    return crypto.subtle.importKey('raw', enc, 'PBKDF2', false, ['deriveKey']).then(function (base) {
      return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: sal, iterations: iter, hash: 'SHA-256' },
        base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    });
  }

  function cifrar(sim, senha) {
    return Promise.resolve().then(function () {
      if (!temCripto()) throw erro('Este navegador não permite proteger com senha');
      if (!senhaOk(senha)) throw erro('A senha deve ter de 8 a 128 caracteres', 'senha-invalida');
      var limpa = limpar(sim);
      if (!limpa) throw erro('Dados inválidos');
      var sal = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
      var dados = new TextEncoder().encode(JSON.stringify(limpa));
      return derivar(senha, sal, ITER).then(function (chave) {
        return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, chave, dados);
      }).then(function (cifra) {
        return JSON.stringify({ escala: 1, cifrado: true, kdf: 'PBKDF2-SHA256', iter: ITER,
          sal: paraB64(sal), iv: paraB64(iv), dados: paraB64(new Uint8Array(cifra)) });
      });
    });
  }

  function envelope(v) {
    var o = parseSeguro(v);
    if (!ehObj(o)) return null;
    if (ler(o, 'escala') !== 1 || ler(o, 'cifrado') !== true || ler(o, 'kdf') !== 'PBKDF2-SHA256') return null;
    var iter = ler(o, 'iter'), sal = ler(o, 'sal'), iv = ler(o, 'iv'), dados = ler(o, 'dados');
    var maxDados = Math.ceil(limites.arquivoMB * 1024 * 1024 * 4 / 3) + 64;
    if (!inteiro(iter) || iter < ITER_MIN || iter > ITER_MAX) return null;
    if (!b64Valido(sal, 24, 24) || !b64Valido(iv, 16, 16) || !b64Valido(dados, 24, maxDados)) return null;
    var bs = deB64(sal), bi = deB64(iv), bd = deB64(dados);
    if (bs.length !== 16 || bi.length !== 12 || bd.length < 16) return null;
    return { iter: iter, sal: bs, iv: bi, dados: bd };
  }

  function decifrar(textoOuObj, senha) {
    return Promise.resolve().then(function () {
      var env = null;
      try { env = envelope(textoOuObj); } catch (e) { env = null; }
      if (!env) throw erro('Arquivo inválido');
      if (!temCripto()) throw erro('Este navegador não permite proteger com senha');
      if (!senhaAbre(senha)) throw erro('Senha incorreta', 'senha');
      return derivar(senha, env.sal, env.iter).then(function (chave) {
        return crypto.subtle.decrypt({ name: 'AES-GCM', iv: env.iv }, chave, env.dados);
      }).then(function (claro) {
        return claro;
      }, function () { throw erro('Senha incorreta', 'senha'); }).then(function (claro) {
        var sim = null;
        try { sim = limpar(new TextDecoder('utf-8', { fatal: true }).decode(claro)); } catch (e) { sim = null; }
        if (!sim) throw erro('Arquivo inválido');
        return sim;
      });
    });
  }

  function cifrado(v) {
    try {
      var o = parseSeguro(v);
      return ehObj(o) && ler(o, 'cifrado') === true && ler(o, 'escala') === 1 && typeof ler(o, 'dados') === 'string';
    } catch (e) { return false; }
  }

  E.seguranca = { limites: limites, texto: texto, limpar: limpar, cifrar: cifrar, decifrar: decifrar, cifrado: cifrado };
})();
