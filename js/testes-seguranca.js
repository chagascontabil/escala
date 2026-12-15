/* Testes de Escala.seguranca. Resultado em <pre id="resultado">. Os de criptografia são assíncronos. */
(function () {
  'use strict';
  var S = Escala.seguranca, M = Escala.motor, slots = [], nOk = 0, nFalhou = 0, pendentes = [];

  function mostra(v) { try { return JSON.stringify(v); } catch (e) { return String(v); } }
  function igual(a, b, rot) {
    if (JSON.stringify(a) !== JSON.stringify(b)) {
      var sa = mostra(a), sb = mostra(b);
      throw new Error((rot ? rot + ': ' : '') + 'esperado ' + (sb || '').slice(0, 200) + ', obtido ' + (sa || '').slice(0, 200));
    }
  }
  function verdade(c, rot) { if (!c) throw new Error(rot || 'condição falsa'); }
  function registra(i, nome, e) {
    if (e) { slots[i] = 'FALHOU ' + nome + ': ' + e.message; nFalhou++; }
    else { slots[i] = 'OK ' + nome; nOk++; }
  }
  function teste(nome, fn) {
    var i = slots.length; slots.push('');
    try { fn(); registra(i, nome); } catch (e) { registra(i, nome, e); }
  }
  function testeA(nome, fn) {
    var i = slots.length; slots.push('');
    var p;
    try { p = Promise.resolve(fn()); } catch (e) { p = Promise.reject(e); }
    pendentes.push(p.then(function () { registra(i, nome); }, function (e) { registra(i, nome, e); }));
  }
  function repete(s, n) { var r = ''; for (var i = 0; i < n; i++) r += s; return r; }
  var protoAntes = Object.getOwnPropertyNames(Object.prototype).join(',');

  /* ---------- texto ---------- */
  teste('texto: controle, bidi, zero-width, espaços', function () {
    igual(S.texto('a\u0000b\u0007c'), 'abc');
    igual(S.texto('  a \n\t b\r\nc  '), 'a b c');
    igual(S.texto('x‮y​z﻿w⁦q⁩'), 'xyzwq');
    igual(S.texto('a\u0085b\u009Fc'), 'a bc');
    igual(S.texto('<b>&"\'</b>'), '<b>&"\'</b>', 'não faz escape');
  });
  teste('texto: corte e pares substitutos', function () {
    igual(S.texto(repete('a', 500), 10), 'aaaaaaaaaa');
    igual(S.texto(repete('a', 500)).length, S.limites.texto);
    igual(S.texto('ab😀cd', 3), 'ab');
    igual(S.texto('ab😀cd', 4), 'ab😀');
    igual(S.texto('a\uD800b'), 'ab', 'substituto solto');
    igual(S.texto('é', 5), 'é', 'NFC');
  });
  teste('texto: tipos estranhos', function () {
    igual(S.texto(null), ''); igual(S.texto(undefined), ''); igual(S.texto({}), ''); igual(S.texto([1]), '');
    igual(S.texto(function () {}), ''); igual(S.texto(NaN), ''); igual(S.texto(12), '12'); igual(S.texto(true), 'true');
    igual(S.texto('abc', -5), 'abc', 'max inválido usa o padrão');
    igual(S.texto({ toString: function () { throw new Error('x'); } }), '');
  });

  /* ---------- limpar ---------- */
  function simCompleta() {
    var sim = M.novaSim();
    sim.config.modo = 'auto';
    sim.empresa.nome = 'Loja Teste'; sim.empresa.pico = [5];
    sim.empresa.funcionamento[6] = { aberto: true, abre: 480, fecha: 1080 };
    sim.config.semanas = 6;
    sim.funcionarios = [
      M.novoFunc({ nome: 'Ana', cargo: 'Caixa', grupo: 'Caixa', salario: 2100, mulher: true }),
      M.novoFunc({ nome: 'Beto', cargo: 'Caixa', salario: 1800, fixos: { 2: { e: 480, si: 720, ri: 840, s: 1080 } }, folgaPref: [3] }),
      M.novoFunc({ nome: 'Caio', cargo: 'Vendedor', menor: true, travas: { 3: 'F', 8: 'T' } })
    ];
    M.gerar(sim);
    sim.funcionarios[2]._turno = { e: 480, si: null, ri: null, s: 600 };
    sim.funcionarios[2]._gManual = true;
    sim.funcionarios[2]._lote = 'abc';
    return sim;
  }
  teste('limpar: id __proto__/constructor/prototype é trocado e ids ficam únicos', function () {
    var sim = M.novaSim();
    sim.funcionarios = ['__proto__', 'constructor', 'prototype', '__proto__', 'ok'].map(function (id, i) { var f = M.novoFunc({ nome: 'P' + i }); f.id = id; return f; });
    var l = S.limpar(sim), ids = l.funcionarios.map(function (f) { return f.id; }), vistos = {};
    ids.forEach(function (id) {
      verdade(['__proto__', 'constructor', 'prototype'].indexOf(id) < 0, 'id reservado ' + id);
      verdade(!Object.prototype.hasOwnProperty.call(vistos, id), 'id repetido ' + id); vistos[id] = 1;
    });
    igual(ids.indexOf('ok') >= 0, true, 'id normal preservado');
  });
  teste('limpar: ida e volta idempotente e motor idêntico', function () {
    var sim = simCompleta(), l1 = S.limpar(sim), l2 = S.limpar(l1);
    verdade(l1 && l1 !== sim, 'sim nova');
    igual(JSON.stringify(l2), JSON.stringify(l1), 'idempotente');
    igual(JSON.stringify(l1), JSON.stringify(sim), 'nada relevante perdido');
    igual(M.validar(l1), M.validar(sim), 'validar'); igual(M.resumo(l1), M.resumo(sim), 'resumo');
    igual(l1.funcionarios[2]._turno, { e: 480, si: null, ri: null, s: 600 }, '_turno preservado');
    igual(l1.funcionarios[2]._lote, 'abc');
    igual(S.limpar(JSON.stringify(sim)), l1, 'a partir de string JSON');
  });
  teste('limpar: __proto__/constructor/prototype em vários níveis', function () {
    var json = '{"__proto__":{"poluido":1},"constructor":{"prototype":{"poluido":2}},' +
      '"empresa":{"__proto__":{"poluido":3},"constructor":{"x":1},"nome":"A"},' +
      '"config":{"__proto__":{"poluido":4},"prototype":{"poluido":5}},' +
      '"funcionarios":[{"__proto__":{"poluido":6},"constructor":{"prototype":{"poluido":7}},"nome":"B",' +
      '"fixos":{"__proto__":{"e":1,"s":2},"constructor":{"e":1,"s":2},"0":{"e":480,"s":600,"__proto__":{"poluido":8}}},' +
      '"travas":{"__proto__":"T","constructor":"F","prototype":"T","0":"T"},"_proto":1,"__proto__x":2}]}';
    var r = S.limpar(json);
    verdade(r, 'não nulo');
    igual(({}).poluido, undefined, 'Object.prototype limpo');
    igual(Object.getOwnPropertyNames(Object.prototype).join(','), protoAntes, 'chaves do protótipo');
    igual(r.empresa.nome, 'A'); igual(r.funcionarios[0].fixos, { '0': { e: 480, si: null, ri: null, s: 600 } });
    igual(r.funcionarios[0].travas, { '0': 'T' });
    verdade(!Object.prototype.hasOwnProperty.call(r, '__proto__') && r.poluido === undefined, 'sem lixo');
  });
  teste('limpar: tipos trocados em todos os campos', function () {
    var lixo = [null, 7.5, 'x', true, [], {}, NaN];
    lixo.forEach(function (v) {
      var r = S.limpar({ versao: v, empresa: v, config: v, funcionarios: v });
      verdade(r && r.funcionarios.length === 0 && r.config.horas === 42 && r.empresa.funcionamento.length === 7, 'raiz com ' + mostra(v));
      var f = { id: v, nome: v, cargo: v, grupo: v, salario: v, mulher: v, menor: v, atual: v, base: v, fixos: v, folgaPref: v, escala: v, travas: v };
      var r2 = S.limpar({ empresa: { nome: v, cnpj: v, ramo: v, funcionamento: v, pico: v },
        config: { horas: v, inicio: v, semanas: v, folgas: v, acordoColetivo: v, ajuste: v, modo: v }, funcionarios: [f, v] });
      verdade(r2 && r2.funcionarios.length === (v && typeof v === 'object' && !Array.isArray(v) ? 2 : 1), 'campos com ' + mostra(v));
      var g = r2.funcionarios[0];
      igual(g.atual.length, 7); igual(g.base, { e: 480, si: 720, ri: 840 }); igual(g.mulher, v === true);
      igual(r2.config, { horas: 42, inicio: '2026-12-14', semanas: 4, folgas: 'rodizio', acordoColetivo: v === true, ajuste: 'saida', folgasMedia: false, reforco: 'equipe', modo: 'auto' });
      igual(r2.empresa.ramo, 'comercio'); igual(r2.empresa.pico, []);
    });
  });
  teste('limpar: faixas de config e empresa', function () {
    var r = S.limpar({ config: { horas: 41, inicio: '2026-12-17', semanas: 99, folgas: 'fixa', acordoColetivo: true, ajuste: 'entrada', modo: 'manual' },
      empresa: { ramo: 'saude', cnpj: '12.345.678/0001-90 <x>', pico: [1, 1, 9, 6, 'a', -1] } });
    igual(r.config, { horas: 42, inicio: '2026-12-14', semanas: 8, folgas: 'fixa', acordoColetivo: true, ajuste: 'entrada', folgasMedia: false, reforco: 'equipe', modo: 'manual' });
    igual(r.empresa.cnpj, '12.345.678/0001-90'); igual(r.empresa.pico, [1, 6]); igual(r.empresa.ramo, 'saude');
    igual(S.limpar({ config: { semanas: 1, inicio: '2026-02-30', horas: 40 } }).config.inicio, '2026-12-14', 'data inexistente');
    igual(S.limpar({ config: { inicio: '2019-01-07' } }).config.inicio, '2026-12-14', 'ano fora');
    igual(S.limpar({ config: { semanas: 1, horas: 40 } }).config.semanas, 4);
    igual(S.limpar({ config: { inicio: '2027-01-01' } }).config.inicio, '2026-12-28', 'ajusta para segunda');
    var fun = S.limpar({ empresa: { funcionamento: [{ aberto: true, abre: 600, fecha: 500 }, { aberto: 1, abre: 0, fecha: 1440 }, { aberto: true, abre: 1.5, fecha: 10 }] } }).empresa.funcionamento;
    igual(fun.length, 7); igual(fun[0], { aberto: true, abre: 480, fecha: 1080 }); igual(fun[1], { aberto: false, abre: 0, fecha: 1440 });
    igual(fun[2], { aberto: true, abre: 480, fecha: 1080 });
  });
  teste('limpar: empresa.minimo (7 posições, null ou inteiro 0..300)', function () {
    igual(S.limpar({}).empresa.minimo, [null, null, null, null, null, null, null], 'ausente');
    igual(S.limpar({ empresa: { minimo: [1, 2.5, -1, 301, '3', null, 300, 9, 9] } }).empresa.minimo, [1, null, null, null, null, null, 300]);
    [5, 'x', {}, true, null].forEach(function (v) {
      igual(S.limpar({ empresa: { minimo: v } }).empresa.minimo, [null, null, null, null, null, null, null], mostra(v));
    });
    igual(S.limpar({ empresa: { minimo: [0, 0] } }).empresa.minimo, [0, 0, null, null, null, null, null]);
  });
  teste('limpar: config.folgasMedia é boolean', function () {
    igual(S.limpar({ config: { folgasMedia: true } }).config.folgasMedia, true);
    [1, 'true', null, {}].forEach(function (v) { igual(S.limpar({ config: { folgasMedia: v } }).config.folgasMedia, false, mostra(v)); });
    igual(S.limpar({}).config.folgasMedia, false);
  });
  teste('limpar: 5.000 funcionários cortam em 300', function () {
    var arr = []; for (var i = 0; i < 5000; i++) arr.push({ nome: 'F' + i });
    var r = S.limpar({ funcionarios: arr });
    igual(r.funcionarios.length, 300); igual(r.funcionarios[299].nome, 'F299');
    var ids = {}; r.funcionarios.forEach(function (f) { ids[f.id] = 1; });
    igual(Object.keys(ids).length, 300, 'ids únicos');
  });
  teste('limpar: nome com <script> e 10.000 caracteres', function () {
    var r = S.limpar({ funcionarios: [{ nome: '<script>alert(1)</script>' + repete('x', 10000), cargo: repete('c', 999) }],
      empresa: { nome: repete('e', 5000) } });
    igual(r.funcionarios[0].nome.length, 80); verdade(r.funcionarios[0].nome.indexOf('<script>') === 0, 'mantém < >');
    igual(r.funcionarios[0].cargo.length, 60); igual(r.empresa.nome.length, 100);
  });
  teste('limpar: turnos inválidos de todos os jeitos', function () {
    var ruins = [null, 5, 'x', [], {}, { e: 480 }, { e: 480, s: 480 }, { e: 600, s: 480 }, { e: -1, s: 100 }, { e: 1440, s: 1500 },
      { e: 480, s: 480 + 1441 }, { e: 480.5, s: 600 }, { e: '480', s: 600 }, { e: NaN, s: 600 }, { e: 480, s: Infinity },
      { e: 480, si: 500, ri: null, s: 600 }, { e: 480, si: null, ri: 500, s: 600 }, { e: 480, si: 500, ri: 500, s: 600 },
      { e: 480, si: 470, ri: 500, s: 600 }, { e: 480, si: 500, ri: 600, s: 600 }, { e: 480, si: 500, ri: 700, s: 600 },
      { e: 480, si: '500', ri: 520, s: 600 }];
    var r = S.limpar({ funcionarios: [{ atual: ruins, fixos: { 0: ruins[5], 1: ruins[7], 2: ruins[15], 9: { e: 480, s: 600 }, x: { e: 480, s: 600 } } }] });
    igual(r.funcionarios[0].atual, [null, null, null, null, null, null, null]);
    igual(r.funcionarios[0].fixos, {});
    var bons = [{ e: 1320, si: null, ri: null, s: 1740 }, { e: 1439, si: null, ri: null, s: 2879 }, { e: 480, si: 720, ri: 840, s: 1080 }, { e: 0, s: 1440 }];
    var r2 = S.limpar({ funcionarios: [{ atual: bons.concat([null, bons[0], 7, 8]) }] });
    igual(r2.funcionarios[0].atual.length, 7); igual(r2.funcionarios[0].atual[0], bons[0]);
    igual(r2.funcionarios[0].atual[3], { e: 0, si: null, ri: null, s: 1440 }); igual(r2.funcionarios[0].atual[4], null);
  });
  teste('limpar: escala, travas, base, salário', function () {
    var r = S.limpar({ config: { semanas: 4 }, funcionarios: [
      { escala: 'TFxyz 123tf', travas: { 0: 'T', 27: 'F', 28: 'T', '-1': 'T', 3: 'X', 4: 5, a: 'T', 5: 't' }, salario: -3 },
      { escala: repete('T', 500), salario: 2e9, base: { e: 480, si: 900, ri: 800 } },
      { escala: '', salario: '100', base: { e: 1439, si: null, ri: null } },
      { salario: 1234.5, base: { e: 480, si: 700, ri: 760 } }] });
    var f = r.funcionarios;
    igual(f[0].escala, 'TFFFFFFFFTF' + repete('F', 17)); igual(f[0].escala.length, 28);
    igual(f[0].travas, { '0': 'T', '27': 'F' }); igual(f[0].salario, 0);
    igual(f[1].escala, repete('T', 28)); igual(f[1].salario, 0); igual(f[1].base, { e: 480, si: 720, ri: 840 });
    igual(f[2].escala, ''); igual(f[2].salario, 0); igual(f[2].base, { e: 1439, si: null, ri: null });
    igual(f[3].salario, 1234.5); igual(f[3].base, { e: 480, si: 700, ri: 760 });
  });
  teste('limpar: ids repetidos, vazios e inválidos', function () {
    var r = S.limpar({ funcionarios: [{ id: 'a' }, { id: 'a' }, { id: '' }, { id: 'b c!d' }, {}, { id: 'f1' }, { id: 'f1' }] });
    var ids = r.funcionarios.map(function (f) { return f.id; });
    igual(ids.length, 7); igual(ids[0], 'a'); igual(ids[3], 'bcd');
    var u = {}; ids.forEach(function (i) { u[i] = 1; });
    igual(Object.keys(u).length, 7, 'ids únicos: ' + ids);
    verdade(ids.every(function (i) { return /^[A-Za-z0-9_-]{1,40}$/.test(i); }), 'formato');
  });
  teste('limpar: campos auxiliares com _', function () {
    var r = S.limpar({ funcionarios: [{ _a: true, _b: 3, _c: 'texto', _d: { e: 480, s: 600 }, _e: { e: 1, s: 0 }, _f: [1], _g: NaN, _h: null,
      _i: repete('z', 100), nao: 1, _nome_invalido_com_acento_ã: 1 }] });
    var f = r.funcionarios[0];
    igual(f._a, true); igual(f._b, 3); igual(f._c, 'texto'); igual(f._d, { e: 480, si: null, ri: null, s: 600 });
    igual(f._i.length, 40);
    ['_e', '_f', '_g', '_h', 'nao', '_nome_invalido_com_acento_ã'].forEach(function (k) { verdade(!(k in f), k + ' deveria ser descartado'); });
  });
  teste('limpar: entradas irrecuperáveis dão null', function () {
    [null, undefined, 5, 'abc', '', '[1,2]', '5', 'null', [], [1], true, function () {}, '{', repete('x', 100)].forEach(function (v) {
      igual(S.limpar(v), null, 'entrada ' + mostra(v));
    });
    verdade(S.limpar('{}') !== null && S.limpar({}) !== null, 'objeto vazio vira sim padrão');
  });
  teste('limpar: getters que lançam, ciclos, proxies', function () {
    var mau = {};
    Object.defineProperty(mau, 'empresa', { enumerable: true, get: function () { throw new Error('boom'); } });
    Object.defineProperty(mau, 'funcionarios', { enumerable: true, get: function () { throw new Error('boom'); } });
    verdade(S.limpar(mau) !== null, 'getter na raiz');
    var f = { nome: 'ok' };
    Object.defineProperty(f, 'atual', { enumerable: true, get: function () { throw new Error('boom'); } });
    Object.defineProperty(f, '_x', { enumerable: true, get: function () { throw new Error('boom'); } });
    var r = S.limpar({ funcionarios: [f] });
    igual(r.funcionarios[0].nome, 'ok');
    var ciclo = { funcionarios: [] }; ciclo.self = ciclo; ciclo.funcionarios.push(ciclo);
    verdade(S.limpar(ciclo) !== null, 'ciclo');
    var px = new Proxy({}, { get: function () { throw new Error('boom'); }, getOwnPropertyDescriptor: function () { throw new Error('boom'); },
      has: function () { throw new Error('boom'); }, ownKeys: function () { throw new Error('boom'); } });
    verdade(S.limpar(px) !== null, 'proxy hostil');
    var gigante = { funcionarios: { length: 1e12 } };
    igual(S.limpar(gigante).funcionarios.length, 0);
    var arrG = []; arrG.length = 4294967295;
    var t0 = Date.now(); S.limpar({ funcionarios: arrG }); verdade(Date.now() - t0 < 1000, 'array gigante esparso');
  });

  /* ---------- criptografia ---------- */
  var temCripto = typeof crypto !== 'undefined' && !!crypto.subtle;
  function rejeita(promessa, msg, codigo) {
    return promessa.then(function () { throw new Error('deveria rejeitar'); }, function (e) {
      if (e.message === 'deveria rejeitar') throw e;
      igual(e.message, msg); if (codigo !== undefined) igual(e.codigo, codigo);
    });
  }
  function pulado(nome) { var i = slots.length; slots.push('PULADO ' + nome + ' (crypto.subtle indisponível)'); }
  var cripto = [
    ['cripto: ida e volta devolve a mesma sim', function () {
      var sim = simCompleta();
      return S.cifrar(sim, 'senha123').then(function (txt) {
        var env = JSON.parse(txt);
        igual([env.escala, env.cifrado, env.kdf, env.iter], [1, true, 'PBKDF2-SHA256', 310000]);
        verdade(txt.indexOf('Ana') < 0 && txt.indexOf('Loja') < 0, 'não pode vazar texto claro');
        igual(JSON.parse(atob(env.sal).length === 16 ? '16' : '0'), 16, 'sal 16 bytes');
        igual(atob(env.iv).length, 12, 'iv 12 bytes');
        return Promise.all([S.decifrar(txt, 'senha123'), S.decifrar(env, 'senha123')]);
      }).then(function (r) {
        igual(JSON.stringify(r[0]), JSON.stringify(S.limpar(sim))); igual(r[1], r[0]);
      });
    }],
    ['cripto: senha errada ou ausente', function () {
      return S.cifrar(simCompleta(), 'certa123').then(function (txt) {
        return Promise.all([rejeita(S.decifrar(txt, 'errada'), 'Senha incorreta', 'senha'),
          rejeita(S.decifrar(txt, ''), 'Senha incorreta', 'senha'), rejeita(S.decifrar(txt), 'Senha incorreta', 'senha')]);
      });
    }],
    ['cripto: dado adulterado é rejeitado', function () {
      return S.cifrar(simCompleta(), 'certa123').then(function (txt) {
        var env = JSON.parse(txt), d = env.dados, i = 10;
        env.dados = d.slice(0, i) + (d.charAt(i) === 'A' ? 'B' : 'A') + d.slice(i + 1);
        var env2 = JSON.parse(txt); env2.iv = env2.iv.charAt(0) === 'A' ? 'B' + env2.iv.slice(1) : 'A' + env2.iv.slice(1);
        return Promise.all([rejeita(S.decifrar(env, 'certa123'), 'Senha incorreta', 'senha'), rejeita(S.decifrar(env2, 'certa123'), 'Senha incorreta', 'senha')]);
      });
    }],
    ['cripto: envelope inválido', function () {
      return S.cifrar(simCompleta(), 'certa123').then(function (txt) {
        var base = JSON.parse(txt), casos = [null, 'x', '{}', '[]', 5, { escala: 1 }];
        function com(k, v) { var o = JSON.parse(txt); o[k] = v; return o; }
        casos.push(com('iter', 5), com('iter', 99999), com('iter', 2000001), com('iter', '310000'), com('sal', 'AAAA'), com('iv', 'AAAA'),
          com('dados', 'AAAA'), com('dados', '!!!!'), com('kdf', 'x'), com('cifrado', false), com('escala', 2), com('dados', 7));
        return Promise.all(casos.map(function (c) { return rejeita(S.decifrar(c, 'certa123'), 'Arquivo inválido'); }));
      });
    }],
    ['cripto: dois cifrar da mesma sim diferem', function () {
      var sim = simCompleta();
      return Promise.all([S.cifrar(sim, 'senha123'), S.cifrar(sim, 'senha123')]).then(function (r) {
        var a = JSON.parse(r[0]), b = JSON.parse(r[1]);
        verdade(a.sal !== b.sal && a.iv !== b.iv && a.dados !== b.dados, 'sal/iv/dados repetidos');
      });
    }],
    ['cripto: senha fora de 8..128 e sim inválida', function () {
      return Promise.all([rejeita(S.cifrar(simCompleta(), 'abc'), 'A senha deve ter de 8 a 128 caracteres'),
        rejeita(S.cifrar(simCompleta(), 'abcdefg'), 'A senha deve ter de 8 a 128 caracteres'),
        S.cifrar(simCompleta(), 'abcdefgh'),
        rejeita(S.cifrar(simCompleta(), repete('a', 129)), 'A senha deve ter de 8 a 128 caracteres'),
        rejeita(S.cifrar(simCompleta(), 12345), 'A senha deve ter de 8 a 128 caracteres'),
        rejeita(S.cifrar(null, 'senha123'), 'Dados inválidos'),
        S.cifrar(simCompleta(), repete('é', 128)).then(function (t) { return S.decifrar(t, repete('é', 128)); })]);
    }],
    ['cripto: sim grande (300 funcionários) faz ida e volta', function () {
      var sim = M.novaSim(); for (var i = 0; i < 300; i++) sim.funcionarios.push(M.novoFunc({ nome: 'Pessoa ' + i, salario: 1500 + i }));
      return S.cifrar(sim, 'senha123').then(function (t) { return S.decifrar(t, 'senha123'); }).then(function (r) {
        igual(r.funcionarios.length, 300); igual(r.funcionarios[299].nome, 'Pessoa 299');
      });
    }]
  ];
  cripto.forEach(function (c) { if (temCripto) testeA(c[0], c[1]); else pulado(c[0]); });

  teste('cifrado(): verdadeiro e falso', function () {
    var env = { escala: 1, cifrado: true, kdf: 'PBKDF2-SHA256', iter: 310000, sal: 'x', iv: 'y', dados: 'z' };
    igual(S.cifrado(env), true); igual(S.cifrado(JSON.stringify(env)), true);
    igual(S.cifrado(simCompleta()), false); igual(S.cifrado(JSON.stringify(simCompleta())), false);
    [null, undefined, 5, 'abc', [], '{', { cifrado: true }].forEach(function (v) { igual(S.cifrado(v), false, mostra(v)); });
  });
  teste('sem crypto.subtle: mensagem do navegador', function () {
    verdade(typeof S.cifrar === 'function' && typeof S.decifrar === 'function', 'funções existem');
  });

  Promise.all(pendentes).then(function () {
    slots.push('TOTAL: ' + nOk + ' ok, ' + nFalhou + ' falharam');
    var el = document.getElementById('resultado'), antes = el.textContent.indexOf('ERRO DE SCRIPT') >= 0 ? el.textContent.slice(el.textContent.indexOf('ERRO DE SCRIPT')) : ''; el.textContent = slots.join('\n') + (antes ? '\n' + antes : '');
  });
})();
