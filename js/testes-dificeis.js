/* Bateria de planilhas problemáticas (importação). Roda dentro de testes-importar.html (ou testes-dificeis.html).
   Resultado esperado por caso: A = lista correta; B = confiança baixa + conferência de colunas com prévia usável
   (e tabela(matriz, mapa) devolvendo as pessoas certas); C = recusa curta e clara (ou lista vazia + aviso). */
window.rodarDificeis = async function (ctx) {
  var I = Escala.importar, eq = ctx.eq, veri = ctx.veri, log = ctx.log;
  var tabelaA = { A: 0, B: 0, C: 0 };
  var XL = window.XLSX;

  /* ---------- utilitários ---------- */
  function bytes(s, enc) {
    var out;
    if (enc === 'latin1') { out = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 255; return out; }
    if (enc === 'utf16') {
      out = new Uint8Array(2 + s.length * 2); out[0] = 255; out[1] = 254;
      for (var j = 0; j < s.length; j++) { out[2 + j * 2] = s.charCodeAt(j) & 255; out[3 + j * 2] = s.charCodeAt(j) >> 8; }
      return out;
    }
    var u = new TextEncoder().encode(s);
    if (enc === 'bom') { var o2 = new Uint8Array(u.length + 3); o2.set([239, 187, 191]); o2.set(u, 3); return o2; }
    return u;
  }
  function F(conteudo, nome, enc) { return new File([typeof conteudo === 'string' ? bytes(conteudo, enc) : conteudo], nome); }
  function csvDe(mat, sep, fim) {
    return mat.map(function (r) {
      return r.map(function (c) {
        c = c == null ? '' : String(c);
        return (c.indexOf(sep) >= 0 || /["\r\n]/.test(c)) ? '"' + c.replace(/"/g, '""') + '"' : c;
      }).join(sep);
    }).join(fim || '\r\n') + (fim || '\r\n');
  }
  // folhas: [{ n, a (matriz), merges:[{s:{r,c},e:{r,c}}], hidden }]
  function xl(folhas, tipo, ext) {
    var wb = XL.utils.book_new();
    folhas.forEach(function (f) {
      var ws = XL.utils.aoa_to_sheet(f.a);
      if (f.merges) ws['!merges'] = f.merges;
      XL.utils.book_append_sheet(wb, ws, f.n || 'Plan1');
    });
    var vis = folhas.map(function (f) { return { Hidden: f.hidden ? 1 : 0 }; });
    wb.Workbook = { Sheets: vis };
    var b = XL.write(wb, { bookType: tipo || 'xlsx', type: 'array' });
    return new File([b], 'planilha.' + (ext || tipo || 'xlsx'));
  }
  function um(a, n, ext, tipo) { return xl([{ n: n || 'Plan1', a: a }], tipo, ext); }
  async function ler(file) {
    var tm;
    var lim = new Promise(function (res) { tm = setTimeout(function () { res({ pendurou: true }); }, 60000); });
    var p = I.arquivo(file).then(function (r) { return { r: r }; }, function (e) { return { e: e }; });
    var x = await Promise.race([p, lim]);
    clearTimeout(tm);
    return x;
  }
  function campos(l, cs) { return cs.map(function (c) { return l[c] === undefined ? null : l[c]; }); }

  // A: exp = [{nome, cargo?, salario?, mulher?, menor?, horasSemanais?, turno?}]; opc.av = regex que deve aparecer nos avisos
  async function A(nome, file, exp, opc) {
    opc = opc || {};
    tabelaA.A++;
    var x = await ler(file);
    if (x.pendurou) return veri('A ' + nome, false, 'pendurou');
    if (x.e) return veri('A ' + nome, false, 'recusou: ' + x.e.message);
    var got = x.r.linhas.map(function (l) {
      var o = { nome: l.nome };
      exp.forEach(function (e0) { Object.keys(e0).forEach(function (k) { if (k !== 'nome') o[k] = l[k]; }); });
      return o;
    });
    var ok1 = JSON.stringify(got.map(function (g) { return g.nome; })) === JSON.stringify(exp.map(function (e0) { return e0.nome; }));
    var ok2 = true;
    if (ok1) exp.forEach(function (e0, i) { Object.keys(e0).forEach(function (k) { if (JSON.stringify(got[i][k]) !== JSON.stringify(e0[k])) ok2 = false; }); });
    var okAv = !opc.av || x.r.avisos.some(function (a) { return opc.av.test(a); });
    var okAvNao = !opc.semAv || !x.r.avisos.some(function (a) { return opc.semAv.test(a); });
    var okConf = !opc.alta || x.r.confianca === 'alta';
    veri('A ' + nome, ok1 && ok2 && okAv && okAvNao && okConf,
      JSON.stringify(got).slice(0, 700) + ' | avisos=' + JSON.stringify(x.r.avisos) + ' | conf=' + x.r.confianca + ' | bruto=' + (/^P/.test(nome) ? JSON.stringify(x.r.bruto.abas[0].matriz.slice(0, 8)) : '') + (okAv ? '' : ' (faltou aviso)'));
  }
  // B: confiança baixa, prévia utilizável, e tabela(matriz, mapa) devolve os nomes certos
  async function B(nome, file, mapa, nomesEsp) {
    tabelaA.B++;
    var x = await ler(file);
    if (x.pendurou) return veri('B ' + nome, false, 'pendurou');
    if (x.e) return veri('B ' + nome, false, 'recusou: ' + x.e.message);
    var b = x.r.bruto, prev = b && b.abas && b.abas[b.aba || 0], mat = prev && prev.matriz;
    var okPrev = !!(mat && mat.length && mat.some(function (r) { return r.some(function (c) { return String(c).trim(); }); }));
    var r2 = okPrev ? I.tabela(mat, mapa) : { linhas: [] };
    var got = r2.linhas.map(function (l) { return l.nome; });
    veri('B ' + nome, x.r.confianca === 'baixa' && okPrev && JSON.stringify(got) === JSON.stringify(nomesEsp),
      'conf=' + x.r.confianca + ' prev=' + okPrev + ' got=' + JSON.stringify(got).slice(0, 300));
  }
  // C: recusa (reject) com mensagem curta em português, ou resolve vazio com aviso
  async function C(nome, file, re) {
    tabelaA.C++;
    var x = await ler(file);
    if (x.pendurou) return veri('C ' + nome, false, 'pendurou');
    var msg = x.e ? x.e.message : (x.r.linhas.length === 0 ? (x.r.avisos[0] || '') : null);
    veri('C ' + nome, msg != null && msg.length > 5 && msg.length < 120 && (!re || re.test(msg)), 'msg=' + JSON.stringify(msg) + (x.r ? ' n=' + x.r.linhas.length : ''));
  }

  var CAB = ['Nome', 'Cargo', 'Salário'];
  var P3 = [['Maria da Silva', 'Vendedora', 1850], ['João Pereira', 'Caixa', 1700.5], ['Ana Lima', 'Gerente', 3200]];
  var E3 = [{ nome: 'Maria da Silva', cargo: 'Vendedora', salario: 1850 }, { nome: 'João Pereira', cargo: 'Caixa', salario: 1700.5 }, { nome: 'Ana Lima', cargo: 'Gerente', salario: 3200 }];
  function tab3(extra) { return [CAB].concat(P3).concat(extra || []); }

  /* ===================== 1. ESTRUTURA ===================== */
  var emp = [['EMPRESA EXEMPLO COMERCIO LTDA'], ['CNPJ: 12.345.678/0001-90'], ['Rua das Flores, 123 - Centro'], ['Itabaiana - SE'], [''], ['RELAÇÃO DE EMPREGADOS'], ['Competência: 11/2026'], ['Emitido em 10/12/2026 às 08:31'], ['Página 1'], [''], ['Filial 001'], ['']];
  await A('S01 bloco de empresa com 12 linhas antes da tabela', um(emp.concat(tab3())), E3);

  var a2 = [['Dados pessoais', '', 'Remuneração'], ['Nome', 'Cargo', 'Salário']].concat(P3);
  await A('S02 títulos em 2 linhas mescladas', um(a2, 'Plan1', 'xlsx'), E3);
  var mg = xl([{ a: [['Dados do empregado', '', 'Valores'], ['Nome', 'Função', 'Salário Base']].concat(P3), merges: [{ s: { r: 0, c: 0 }, e: { r: 0, c: 1 } }, { s: { r: 0, c: 2 }, e: { r: 0, c: 2 } }] }]);
  await A('S02b células mescladas no título', mg, E3);

  await A('S03 linhas em branco no meio', um([CAB, P3[0], [], [], P3[1], [''], P3[2]]), E3);
  await A('S04 subtotal, total e "Total de funcionários: 12"', um(tab3([['Subtotal', '', 6750.5], ['Total de funcionários: 3'], ['Total geral', '', 6750.5]])), E3);
  await A('S05 rodapé com data, página e assinatura', um(tab3([[''], ['Emitido em 10/12/2026'], ['Página 1 de 1'], ['_______________________'], ['Assinatura do responsável']])), E3);
  await A('S06 cabeçalho repetido por página', um([CAB, P3[0], P3[1], ['Página 1'], CAB, P3[2]]), E3);
  await A('S07 colunas vazias intercaladas', um([['Nome', '', 'Cargo', '', '', 'Salário'], ['Maria da Silva', '', 'Vendedora', '', '', 1850], ['João Pereira', '', 'Caixa', '', '', 1700.5], ['Ana Lima', '', 'Gerente', '', '', 3200]]), E3);
  await A('S08 tabela começando na coluna D', um([['', '', '', 'Nome', 'Cargo', 'Salário']].concat(P3.map(function (p) { return ['', '', ''].concat(p); }))), E3);
  // pessoa em 2 linhas: nome em cima, cargo/salário embaixo
  await A('S09 funcionário em 2 linhas (nome em cima, cargo e salário embaixo)',
    um([CAB, ['Maria da Silva', '', ''], ['', 'Vendedora', 1850], ['João Pereira', '', ''], ['', 'Caixa', 1700.5], ['Ana Lima', '', ''], ['', 'Gerente', 3200]]), E3);
  // transposto: uma pessoa por coluna
  await A('S10 uma pessoa por coluna (transposto)', um([['Nome', 'Maria da Silva', 'João Pereira', 'Ana Lima'], ['Cargo', 'Vendedora', 'Caixa', 'Gerente'], ['Salário', 1850, 1700.5, 3200]]), E3);
  await A('S11 várias abas: 1ª é capa/resumo, funcionários na 3ª',
    xl([{ n: 'Capa', a: [['Relatório mensal'], ['Empresa X'], ['Competência 11/2026']] }, { n: 'Resumo', a: [['Setor', 'Qtde'], ['Loja', 3], ['Total', 3]] }, { n: 'Equipe', a: tab3() }]), E3);
  await A('S12 aba oculta com lista antiga: usa a visível',
    xl([{ n: 'Antigos', hidden: true, a: [CAB, ['Pedro Antigo', 'Auxiliar', 1500], ['Paulo Antigo', 'Auxiliar', 1500], ['Rita Antiga', 'Auxiliar', 1500], ['Rui Antigo', 'Auxiliar', 1500], ['Sara Antiga', 'Auxiliar', 1500]] }, { n: 'Equipe', a: tab3() }]), E3);
  await A('S13 duas tabelas na mesma aba: ativos e demitidos',
    um([['FUNCIONÁRIOS ATIVOS'], CAB, P3[0], P3[1], P3[2], [''], ['FUNCIONÁRIOS DEMITIDOS'], CAB, ['Pedro Antigo', 'Auxiliar', 1500], ['Paulo Antigo', 'Auxiliar', 1500]]), E3, { av: /demitid|desligad|ignorad/i });
  await A('S14 coluna Situação: demitido sai, afastado e férias ficam',
    um([['Nome', 'Cargo', 'Salário', 'Situação'], ['Maria da Silva', 'Vendedora', 1850, 'Ativo'], ['Pedro Antigo', 'Auxiliar', 1500, 'Demitido'], ['João Pereira', 'Caixa', 1700.5, 'Afastado'], ['Ana Lima', 'Gerente', 3200, 'Férias']]), E3, { av: /ignorad/i });
  await A('S15 nomes duplicados', um(tab3([['Maria da Silva', 'Vendedora', 1850]])), E3, { av: /ignorad/i });
  await A('S16 matrícula, código, CPF, PIS, CBO e admissão misturados',
    um([['Matrícula', 'Nome', 'CPF', 'PIS', 'CBO', 'Cargo', 'Admissão', 'Salário'], ['0001', 'Maria da Silva', '123.456.789-09', '123.45678.90-1', '5211-10', 'Vendedora', '01/02/2019', 1850], ['0002', 'João Pereira', '987.654.321-00', '123.45678.91-9', '4110-05', 'Caixa', '15/03/2020', 1700.5], ['0003', 'Ana Lima', '111.222.333-44', '123.45678.92-7', '1210-05', 'Gerente', '10/01/2018', 3200]]), E3, { alta: true });
  await A('S17 salário base + total proventos + líquido + descontos',
    um([['Nome', 'Cargo', 'Descontos', 'Total Proventos', 'Líquido', 'Salário Base'], ['Maria da Silva', 'Vendedora', 190, 2100, 1910, 1850], ['João Pereira', 'Caixa', 170, 1900.5, 1730.5, 1700.5], ['Ana Lima', 'Gerente', 400, 3500, 3100, 3200]]), E3);
  await A('S18 horista "R$ 8,50/h" com 220 horas mensais',
    um([['Nome', 'Cargo', 'Salário', 'Horas mensais'], ['Maria da Silva', 'Vendedora', 'R$ 8,50/h', 220]]),
    [{ nome: 'Maria da Silva', salario: 1870, horasSemanais: 44 }], { av: /hora/i });
  await A('S19 horista sem salário', um([['Nome', 'Cargo', 'Tipo'], ['Maria da Silva', 'Vendedora', 'Horista']]), [{ nome: 'Maria da Silva', salario: null }], { av: /sal[aá]rio/i });
  await A('S20 colunas na ordem bagunçada com extras',
    um([['Obs', 'Salário', 'Matrícula', 'Setor', 'Cargo', 'Nome'], ['x', 1850, 1, 'Loja', 'Vendedora', 'Maria da Silva'], ['', 1700.5, 2, 'Loja', 'Caixa', 'João Pereira'], ['', 3200, 3, 'Adm', 'Gerente', 'Ana Lima']]), E3);

  /* ===================== 2. VALORES ===================== */
  var SAL = [['R$ 1.850,00', 1850], ['1850', 1850], ['1850.00', 1850], ['1,850.00', 1850], ['1.850', 1850], ['1850,5', 1850.5], ['R$1.850', 1850], [' 1 850,00 ', 1850], ['1.850,00 CR', 1850], ["'1850,00", 1850], [1850, 1850]];
  for (var si = 0; si < SAL.length; si++) {
    await A('V01.' + si + ' salário ' + JSON.stringify(SAL[si][0]), um([CAB, ['Maria da Silva', 'Vendedora', SAL[si][0]], ['João Pereira', 'Caixa', 1700.5]]),
      [{ nome: 'Maria da Silva', salario: SAL[si][1] }, { nome: 'João Pereira', salario: 1700.5 }]);
  }
  // fórmula (usa valor calculado)
  (function () {
    var ws = XL.utils.aoa_to_sheet([CAB, ['Maria da Silva', 'Vendedora', 0], ['João Pereira', 'Caixa', 1700.5]]);
    ws.C2 = { t: 'n', v: 1850, f: '925*2' };
    var wb = XL.utils.book_new(); XL.utils.book_append_sheet(wb, ws, 'P');
    window._fx = new File([XL.write(wb, { bookType: 'xlsx', type: 'array' })], 'f.xlsx');
  })();
  await A('V02 célula com fórmula (valor calculado)', window._fx, [{ nome: 'Maria da Silva', salario: 1850 }, { nome: 'João Pereira', salario: 1700.5 }]);
  var ruins = [['#REF!', null], ['#N/D', null], [-1850, null], [0, null], ['', null], ['a combinar', null], [99999999, null]];
  for (var ri = 0; ri < ruins.length; ri++) {
    await A('V03.' + ri + ' salário inválido ' + JSON.stringify(ruins[ri][0]), um([CAB, ['Maria da Silva', 'Vendedora', ruins[ri][0]], ['João Pereira', 'Caixa', 1700.5]]),
      [{ nome: 'Maria da Silva', salario: null }, { nome: 'João Pereira', salario: 1700.5 }], { av: /sal[aá]rio/i });
  }
  // datas de nascimento (menor = nasceu em 2010)
  var NASC = [[30000, false], [new Date(Date.UTC(2010, 2, 5, 12)), true], ['05/03/2010', true], ['2010-03-05', true], ['5-mar-10', true], ['05.03.2010', true], ['05/03/1990', false], ['5/3/2010', true]];
  for (var ni = 0; ni < NASC.length; ni++) {
    var fil = (function (v) {
      var ws = XL.utils.aoa_to_sheet([['Nome', 'Nascimento'], ['Maria da Silva', v], ['João Pereira', '01/01/1980']], { cellDates: true });
      var wb = XL.utils.book_new(); XL.utils.book_append_sheet(wb, ws, 'P');
      return new File([XL.write(wb, { bookType: 'xlsx', type: 'array', cellDates: true })], 'n.xlsx');
    })(NASC[ni][0]);
    await A('V04.' + ni + ' nascimento ' + (NASC[ni][0] instanceof Date ? 'data real' : JSON.stringify(NASC[ni][0])), fil, [{ nome: 'Maria da Silva', menor: NASC[ni][1] }, { nome: 'João Pereira', menor: false }]);
  }
  var SEXO = [['F', true], ['M', false], ['Fem.', true], ['Feminino', true], ['MASC', false], ['mulher', true], ['H', false], ['homem', false], ['Masculino', false], ['X', null]];
  for (var xi = 0; xi < SEXO.length; xi++) {
    await A('V05.' + xi + ' sexo ' + SEXO[xi][0], um([['Nome', 'Sexo'], ['Maria da Silva', SEXO[xi][0]], ['João Pereira', 'M']]), [{ nome: 'Maria da Silva', mulher: SEXO[xi][1] }, { nome: 'João Pereira', mulher: false }]);
  }
  var HORAS = [['44', 44], ['44:00', 44], ['44h', 44], [220, 44], [180, 36], ['8:48', null], ['42', 42], ['40,0', 40]];
  for (var hi = 0; hi < HORAS.length; hi++) {
    await A('V06.' + hi + ' horas ' + JSON.stringify(HORAS[hi][0]), um([['Nome', 'Horas semanais'], ['Maria da Silva', HORAS[hi][0]], ['João Pereira', 44]]), [{ nome: 'Maria da Silva', horasSemanais: HORAS[hi][1] }, { nome: 'João Pereira', horasSemanais: 44 }]);
  }
  var T4 = { e: 480, si: 720, ri: 840, s: 1080 }, T2 = { e: 480, si: null, ri: null, s: 1080 };
  var HOR = [['08:00 12:00 14:00 18:00', T4], ['08h às 18h', T2], ['8-12/14-18', T4], ['0800 1200 1400 1800', T4], ['22:00 às 06:00', { e: 1320, si: null, ri: null, s: 1800 }], ['seg a sex 08:00-17:48', { e: 480, si: null, ri: null, s: 1068 }], ['08:00-12:00 14:00-18:00', T4], ['depende do dia', null], ['???', null]];
  for (var ti = 0; ti < HOR.length; ti++) {
    await A('V07.' + ti + ' horário ' + JSON.stringify(HOR[ti][0]), um([['Nome', 'Horário'], ['Maria da Silva', HOR[ti][0]], ['João Pereira', '08:00 12:00 14:00 18:00']]), [{ nome: 'Maria da Silva', turno: HOR[ti][1] }, { nome: 'João Pereira', turno: T4 }]);
  }

  /* ===================== 3. NOMES E TEXTO ===================== */
  function nomeUm(n, esp, extra) { return A('N ' + JSON.stringify(n).slice(0, 40), um([['Nome', 'Cargo', 'Salário'], [n, 'Caixa', 1700], ['Ana Lima', 'Gerente', 3200]]), [{ nome: esp, salario: 1700 }, { nome: 'Ana Lima' }], extra); }
  await nomeUm('MARIA DA SILVA', 'Maria da Silva');
  await nomeUm('maria da silva', 'Maria da Silva');
  await nomeUm('JOÃO D\'ÁVILA', 'João D\'Ávila');
  await nomeUm('ANA-LÚCIA DOS SANTOS', 'Ana-Lúcia dos Santos');
  await nomeUm('CARLOS MENDES JR.', 'Carlos Mendes Jr.');
  await nomeUm('Pedro Alves Filho', 'Pedro Alves Filho');
  await nomeUm('José 2', 'José 2');
  await nomeUm('Pelé', 'Pelé');
  await nomeUm('Maria   da   Silva', 'Maria da Silva');
  await nomeUm('Maria da Silva', 'Maria da Silva');
  await nomeUm('Maria\tda Silva', 'Maria da Silva');
  await nomeUm('Maria\nda Silva', 'Maria da Silva');
  await nomeUm('Ma​ria da‮ Silva', 'Maria da Silva');
  await nomeUm('Ana Salário', 'Ana Salário');
  await nomeUm('João Total', 'João Total');
  await nomeUm('Carlos Lima Ltda', 'Carlos Lima Ltda');
  // nome de 120 caracteres: cortado em 80 sem quebrar
  (function () { })();
  tabelaA.A++;
  var xg120 = await ler(um([['Nome', 'Salário'], [new Array(30).join('Abcdef ').trim().slice(0, 120), 1700], ['Ana Lima', 3200]]));
  veri('A N nome com 120 caracteres vai para suspeitas (longo), cortado em 80', !!xg120.r && xg120.r.linhas.length === 1 && xg120.r.linhas[0].nome === 'Ana Lima' && xg120.r.suspeitas.length === 1 && xg120.r.suspeitas[0].motivo === 'longo' && xg120.r.suspeitas[0].nome.length <= 80, xg120.e ? xg120.e.message : '');
  // perigosos: não podem quebrar nem virar fórmula/HTML ativo; aparecem como texto
  var PERIG = ['=CMD|\' /C calc\'!A0 Silva', '+SUM(1) Costa', '@x Souza', '<script>alert(1)</script> Silva', '"><img src=x onerror=alert(1)> Lima', 'Maria 😀 Silva'];
  for (var pi = 0; pi < PERIG.length; pi++) {
    tabelaA.A++;
    var xr = await ler(um([['Nome', 'Cargo', 'Salário'], [PERIG[pi], 'Caixa', 1700], ['Ana Lima', 'Gerente', 3200]]));
    veri('A N perigoso ' + JSON.stringify(PERIG[pi]).slice(0, 36) + ' (não quebra; Ana Lima intacta)', !!xr.r && xr.r.linhas.some(function (l) { return l.nome === 'Ana Lima' && l.salario === 3200; }) && xr.r.linhas.every(function (l) { return typeof l.nome === 'string' && !/[\u0000-\u001f​-‏‪-‮]/.test(l.nome); }), xr.e ? xr.e.message : JSON.stringify(xr.r && xr.r.linhas.map(function (l) { return l.nome; })));
  }

  /* ===================== 4. FORMATOS E BYTES ===================== */
  var M3 = tab3();
  await A('F01 .xlsx', um(M3, 'Plan1', 'xlsx', 'xlsx'), E3);
  await A('F02 .xls BIFF8', um(M3, 'Plan1', 'xls', 'biff8'), E3);
  await A('F03 .xls que na verdade é HTML (<table>)', F('<html><head><meta charset="utf-8"></head><body><h3>Empresa Exemplo</h3><table border=1><tr><th>Nome</th><th>Cargo</th><th>Salário</th></tr>' + P3.map(function (p) { return '<tr><td>' + p[0] + '</td><td>' + p[1] + '</td><td>' + String(p[2]).replace('.', ',') + '</td></tr>'; }).join('') + '</table></body></html>', 'relatorio.xls'), E3);
  await A('F04 XML Spreadsheet 2003', um(M3, 'Plan1', 'xls', 'xlml'), E3);
  await A('F05 .ods', um(M3, 'Plan1', 'ods', 'ods'), E3);
  await A('F06 .xlsb', um(M3, 'Plan1', 'xlsb', 'xlsb'), E3);
  var CS = [[';', 'F07 CSV ;'], [',', 'F08 CSV ,'], ['\t', 'F09 CSV TAB'], ['|', 'F10 CSV |']];
  var Mtxt = [CAB].concat(P3.map(function (p) { return [p[0], p[1], String(p[2]).replace('.', ',')]; }));
  for (var ci = 0; ci < CS.length; ci++) {
    var mm = CS[ci][0] === ',' ? [CAB].concat(P3.map(function (p) { return [p[0], p[1], String(p[2])]; })) : Mtxt;
    await A(CS[ci][1], F(csvDe(mm, CS[ci][0]), 'e.csv', 'bom'), E3);
  }
  var ENC = [['latin1', 'F11 CSV Windows-1252'], ['utf8', 'F12 CSV UTF-8 sem BOM'], ['bom', 'F13 CSV UTF-8 com BOM'], ['utf16', 'F14 CSV UTF-16']];
  var Macc = [['Nome', 'Cargo', 'Salário'], ['José Conceição', 'Auxiliar', '1.850,00'], ['Luíza Ângela', 'Vendedora', '1.700,50']];
  for (var ei = 0; ei < ENC.length; ei++) {
    await A(ENC[ei][1], F(csvDe(Macc, ';'), 'e.csv', ENC[ei][0]), [{ nome: 'José Conceição', cargo: 'Auxiliar', salario: 1850 }, { nome: 'Luíza Ângela', salario: 1700.5 }]);
  }
  await A('F15 aspas com ; e quebra de linha dentro do campo', F('Nome;Cargo;Salário\r\n"Silva; Maria";"Vendedora\r\nde loja";1.850,00\r\nJoão Pereira;Caixa;1.700,50\r\n', 'e.csv', 'bom'),
    [{ nome: 'Silva; Maria', cargo: 'Vendedora de loja', salario: 1850 }, { nome: 'João Pereira' }]);
  var CSVLF = csvDe(Mtxt, ';', '\n'), CSVCR = csvDe(Mtxt, ';', '\r');
  await A('F16 fim de linha LF', F(CSVLF, 'e.csv', 'bom'), E3);
  await A('F17 fim de linha CR', F(CSVCR, 'e.csv', 'bom'), E3);
  await A('F18 TXT largura fixa (relatório matricial)',
    F('EMPRESA EXEMPLO LTDA                              PAG 1\n' +
      'RELACAO DE EMPREGADOS\n\n' +
      'NOME                       CARGO            SALARIO\n' +
      '-------------------------- ---------------- ----------\n' +
      'MARIA DA SILVA             VENDEDORA        1.850,00\n' +
      'JOAO PEREIRA               CAIXA            1.700,50\n' +
      'ANA LIMA                   GERENTE          3.200,00\n' +
      '-------------------------- ---------------- ----------\n' +
      'TOTAL                                       6.750,50\n', 'folha.txt'), [{ nome: 'Maria da Silva', cargo: 'Vendedora', salario: 1850 }, { nome: 'Joao Pereira', salario: 1700.5 }, { nome: 'Ana Lima', salario: 3200 }]);
  // extensões trocadas
  await A('F19 xlsx com extensão .csv', new File([um(M3).slice()], 'e.csv'), E3);
  await A('F20 csv com extensão .xlsx', F(csvDe(Mtxt, ';'), 'e.xlsx', 'bom'), E3);
  var pdfBytes = null;
  // arquivos que não são planilhas
  var PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 10, 73, 68, 65, 84, 120, 156, 99, 0, 1, 0, 0, 5, 0, 1, 13, 10, 45, 180, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130]);
  await C('F22 PNG com extensão .xlsx', new File([PNG], 'foto.xlsx'), /imagem|Excel|CSV|ler/i);
  var zip = new Uint8Array(await um(M3).arrayBuffer());
  await C('F23 zip truncado/corrompido', new File([zip.slice(0, Math.floor(zip.length / 2))], 'e.xlsx'), /ler|Excel|CSV|corromp/i);
  var lixo = new Uint8Array(zip); for (var zi = 200; zi < Math.min(lixo.length, 900); zi++) lixo[zi] = (zi * 37) & 255;
  await C('F24 zip com miolo corrompido', new File([lixo], 'e.xlsx'), /ler|Excel|CSV|corromp|vazio/i);
  // zip sintético em memória: 1 entrada com tamanhos declarados (sem dados reais; o limite é checado antes de abrir)
  function zipFalso(entradas) {
    var nomes = entradas.map(function (e, i) { return 'x' + i + '.xml'; }), cdLen = 0, i;
    nomes.forEach(function (nm) { cdLen += 46 + nm.length; });
    var out = new Uint8Array(4 + cdLen + 22), dv = new DataView(out.buffer), o = 4;
    out.set([0x50, 0x4B, 3, 4]);
    entradas.forEach(function (e, ix) {
      dv.setUint32(o, 0x02014b50, true); dv.setUint32(o + 20, e.c, true); dv.setUint32(o + 24, e.u, true);
      dv.setUint16(o + 28, nomes[ix].length, true);
      for (i = 0; i < nomes[ix].length; i++) out[o + 46 + i] = nomes[ix].charCodeAt(i);
      o += 46 + nomes[ix].length;
    });
    dv.setUint32(o, 0x06054b50, true); dv.setUint16(o + 8, entradas.length, true); dv.setUint16(o + 10, entradas.length, true);
    dv.setUint32(o + 12, cdLen, true); dv.setUint32(o + 16, 4, true);
    return out;
  }
  var MB = 1048576;
  await C('F23b zip com razão de compressão absurda', new File([zipFalso([{ c: 1000, u: 50 * MB }])], 'bomba.xlsx'), /grande demais/i);
  await C('F23c zip com soma acima de 60 MB', new File([zipFalso([{ c: 30 * MB, u: 40 * MB }, { c: 30 * MB, u: 40 * MB }])], 'soma.xlsx'), /grande demais/i);
  await C('F23d zip com mais de 2.000 entradas', new File([zipFalso(Array.apply(null, Array(2001)).map(function () { return { c: 10, u: 10 }; }))], 'muitas.xlsx'), /grande demais/i);
  var docx = xl([{ a: [['x']] }]);
  await C('F25 outro tipo de zip (ex.: .docx) renomeado .xlsx', new File([new Uint8Array([80, 75, 3, 4, 20, 0, 0, 0, 8, 0, 0, 0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30])], 'e.xlsx'), /ler|Excel|CSV|vazio/i);
  // protegido por senha (container OLE/CFB cifrado ou xlsx "EncryptedPackage"): assinatura OLE com conteúdo inválido
  var ole = new Uint8Array(2048); ole.set([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1]);
  await C('F26 protegido por senha / formato antigo ilegível', new File([ole], 'e.xlsx'), /senha|ler|Excel|CSV/i);
  await C('F27 arquivo de 0 byte', new File([], 'e.xlsx'), /vazio/i);
  await C('F28 só espaços', F('   \r\n  \r\n   ', 'e.csv'), /vazio|nomes|encontrei/i);
  await C('F29 só o cabeçalho', F('Nome;Cargo;Salário\r\n', 'e.csv'), /nomes|encontrei|vazio/i);
  await A('F30 uma coluna só (lista de nomes)', um([['Maria da Silva'], ['João Pereira'], ['Ana Lima']]), [{ nome: 'Maria da Silva' }, { nome: 'João Pereira' }, { nome: 'Ana Lima' }]);
  await A('F30b uma coluna com título "Nome"', um([['Nome'], ['Maria da Silva'], ['João Pereira'], ['Ana Lima']]), [{ nome: 'Maria da Silva' }, { nome: 'João Pereira' }, { nome: 'Ana Lima' }]);
  await A('F31 uma linha só (um funcionário)', um([CAB, P3[0]]), [E3[0]]);
  // grandes
  var many = [CAB];
  for (var gi = 0; gi < 5100; gi++) many.push(['Pessoa Numero' + String.fromCharCode(65 + gi % 26) + String.fromCharCode(65 + (gi / 26 | 0) % 26) + String.fromCharCode(65 + (gi / 676 | 0) % 26) + ' Sobrenome', 'Caixa', 1700]);
  var rg = await ler(F(csvDe(many, ';'), 'g.csv', 'bom'));
  tabelaA.A++;
  veri('A F32 5.001+ linhas: corta em 300 pessoas com aviso, sem travar', !!rg.r && rg.r.linhas.length === 300 && rg.r.avisos.some(function (a) { return /300|primeiras|muito grande/i.test(a); }), rg.e ? rg.e.message : JSON.stringify(rg.r && rg.r.avisos));
  var wide = [], wh = [], wr = [];
  for (var wi = 0; wi < 95; wi++) { wh.push(wi === 0 ? 'Nome' : wi === 1 ? 'Cargo' : wi === 2 ? 'Salário' : 'Col' + wi); wr.push(wi === 0 ? 'Maria da Silva' : wi === 1 ? 'Caixa' : wi === 2 ? 1700 : 'x'); }
  await A('F33 81+ colunas', um([wh, wr, wr.slice().map(function (v, i) { return i === 0 ? 'Ana Lima' : v; })]), [{ nome: 'Maria da Silva', salario: 1700 }, { nome: 'Ana Lima', salario: 1700 }]);
  var m301 = [CAB];
  for (var qi = 0; qi < 320; qi++) m301.push(['Fulano' + String.fromCharCode(65 + qi % 26) + String.fromCharCode(65 + (qi / 26 | 0)) + ' de Tal', 'Caixa', 1700]);
  var r301 = await ler(um(m301));
  tabelaA.A++;
  veri('A F34 301+ pessoas: 300 com aviso', !!r301.r && r301.r.linhas.length === 300 && r301.r.avisos.some(function (a) { return /300/.test(a); }), r301.e ? r301.e.message : String(r301.r && r301.r.linhas.length));
  await C('F35 maior que 15 MB: recusa sem ler', new File([new Uint8Array(15 * 1024 * 1024 + 10)], 'g.xlsx'), /grande|15/i);

  /* ===================== 5. PDF ===================== */
  if (pdfBytes) {
    var rp1 = await ler(new File([pdfBytes], 'relatorio-exemplo.pdf'));
    tabelaA.A++;
    veri('A P01 PDF de exemplo (relatório de folha)', !!rp1.r && rp1.r.linhas.length >= 3 && rp1.r.linhas.every(function (l) { return l.nome && /^[A-ZÀ-Ý]/.test(l.nome); }), rp1.e ? rp1.e.message : JSON.stringify(rp1.r.linhas.length));
    try {
      var rp2b = await (await fetch('exemplos/relatorio-exemplo2.pdf')).arrayBuffer();
      var rp2 = await ler(new File([rp2b], 'relatorio-exemplo2.pdf'));
      tabelaA.A++;
      veri('A P02 PDF de exemplo 2', !!rp2.r && rp2.r.linhas.length >= 3, rp2.e ? rp2.e.message : '');
    } catch (e) { log('PULADO P02'); }
  } else log('PULADO P01/P02 (sem http)');
  // PDFs escritos à mão (texto simples, Helvetica): relatório de 3 páginas com cabeçalho repetido; colunas coladas; sem texto
  function pdfTexto(paginas) {
    // paginas: array de arrays de {x,y,s}
    var objs = [], off = [], out = '%PDF-1.4\n';
    function add(s) { objs.push(s); }
    add('<< /Type /Catalog /Pages 2 0 R >>');
    var kids = paginas.map(function (_, i) { return (5 + i * 2) + ' 0 R'; }).join(' ');
    add('<< /Type /Pages /Kids [' + kids + '] /Count ' + paginas.length + ' >>');
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    add('<< >>');
    paginas.forEach(function (itens, i) {
      var cont = 'BT /F1 10 Tf\n' + itens.map(function (t) { return '1 0 0 1 ' + t.x + ' ' + t.y + ' Tm (' + t.s.replace(/([()\\])/g, '\\$1') + ') Tj'; }).join('\n') + '\nET';
      add('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ' + (6 + i * 2) + ' 0 R >>');
      add('<< /Length ' + cont.length + ' >>\nstream\n' + cont + '\nendstream');
    });
    objs.forEach(function (o, i) { off.push(out.length); out += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
    var xr0 = out.length;
    out += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + off.map(function (o) { return ('0000000000' + o).slice(-10) + ' 00000 n \n'; }).join('');
    out += 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xr0 + '\n%%EOF';
    return bytes(out, 'latin1');
  }
  function pagLinhas(cab, linhas, colx, y0) {
    var it = [], y = y0 || 780;
    it.push({ x: 40, y: y + 30, s: 'RELACAO DE EMPREGADOS' });
    cab.forEach(function (c, i) { it.push({ x: colx[i], y: y, s: c }); });
    linhas.forEach(function (l) { y -= 16; l.forEach(function (c, i) { it.push({ x: colx[i], y: y, s: String(c) }); }); });
    return it;
  }
  var pg = [
    pagLinhas(['Nome', 'Cargo', 'Salario'], [['MARIA DA SILVA', 'VENDEDORA', '1.850,00'], ['JOAO PEREIRA', 'CAIXA', '1.700,50']], [40, 230, 400]),
    pagLinhas(['Nome', 'Cargo', 'Salario'], [['ANA LIMA', 'GERENTE', '3.200,00'], ['CARLOS NUNES', 'ESTOQUISTA', '1.600,00']], [40, 230, 400]),
    pagLinhas(['Nome', 'Cargo', 'Salario'], [['BEATRIZ ROCHA', 'CAIXA', '1.700,00']], [40, 230, 400]).concat([{ x: 40, y: 700, s: 'Total de empregados: 5' }])
  ];
  await A('P03 PDF de 3 páginas com cabeçalho repetido', new File([pdfTexto(pg)], 'folha.pdf'),
    [{ nome: 'Maria Da Silva'.replace('Da', 'da'), salario: 1850 }, { nome: 'Joao Pereira', salario: 1700.5 }, { nome: 'Ana Lima', salario: 3200 }, { nome: 'Carlos Nunes', salario: 1600 }, { nome: 'Beatriz Rocha', salario: 1700 }]);
  var pg2 = [pagLinhas(['Nome', 'Cargo', 'Salario'], [['MARIA DA SILVA', 'VENDEDORA', '1.850,00'], ['JOAO PEREIRA', 'CAIXA', '1.700,50'], ['ANA LIMA', 'GERENTE', '3.200,00']], [40, 168, 238])];
  await A('P04 PDF com colunas muito próximas', new File([pdfTexto(pg2)], 'folha.pdf'), [{ nome: 'Maria da Silva', salario: 1850 }, { nome: 'Joao Pereira', salario: 1700.5 }, { nome: 'Ana Lima', salario: 3200 }]);
  var rA = await ler(new File([pdfTexto(pg)], 'a.pdf')), rB = await ler(new File([pdfTexto(pg)], 'a.xls'));
  tabelaA.A++;
  veri('A F21 PDF com extensão .xls dá o mesmo resultado do .pdf', !!rA.r && !!rB.r && rA.r.linhas.length === 5 && JSON.stringify(rA.r.linhas) === JSON.stringify(rB.r.linhas), rB.e ? rB.e.message : '');
  var vazioPdf = pdfTexto([[]]);
  await C('P05 PDF sem texto (imagem/escaneado)', new File([vazioPdf], 'scan.pdf'), /imagem|sem texto|Excel/i);
  await C('P06 PDF truncado', new File([pdfTexto(pg).slice(0, 300)], 'folha.pdf'), /ler|PDF|imagem|Excel|CSV/i);

  /* ===================== B: conferência de colunas ===================== */
  await B('B01 planilha sem pista nenhuma de nomes/colunas (códigos)', um([['001', 'XQ-12', '45'], ['002', 'XQ-13', '46'], ['003', 'XQ-14', '47']]), { cabecalho: -1, colunas: { nome: 1 } }, []);   // códigos 'XQ-12' não são nome nem com a coluna apontada: viram suspeitas

  /* ===================== GERADOR PSEUDOALEATÓRIO (semente fixa) ===================== */
  var seed = 20261216;
  function rnd() { seed |= 0; seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
  function pick(a) { return a[Math.floor(rnd() * a.length)]; }
  function chance(p) { return rnd() < p; }
  var NOMES = ['Maria da Silva', 'João Pereira', 'Ana Lima', 'Carlos Eduardo Santos', 'Beatriz Rocha', 'Luíza Ângela Souza', 'José Conceição', 'Fernanda Oliveira', 'Rafael Gomes', 'Juliana Martins', 'Paulo Ricardo Alves', 'Camila Ferreira', 'Thiago Araújo', 'Patrícia Barbosa'];
  var CARGOS = ['Vendedor', 'Caixa', 'Gerente', 'Estoquista', 'Auxiliar Administrativo', 'Atendente'];
  var TIT = {
    nome: ['Nome', 'Empregado', 'Funcionário', 'Colaborador', 'NOME DO FUNCIONÁRIO'],
    cargo: ['Cargo', 'Função', 'Ocupação', 'CARGO'],
    salario: ['Salário', 'Salário Base', 'Remuneração', 'Vencimento', 'SALÁRIO BASE'],
    sexo: ['Sexo', 'Gênero'],
    nasc: ['Nascimento', 'Data Nasc.', 'Dt. Nascimento']
  };
  var EXTRAS = [['Matrícula', function (i) { return String(1000 + i); }], ['CPF', function (i) { return '123.456.78' + (i % 10) + '-0' + (i % 10); }], ['Admissão', function () { return '01/03/2019'; }], ['CBO', function () { return '5211-10'; }], ['PIS', function (i) { return '123.45678.9' + (i % 10) + '-1'; }]];
  var geradas = 0, falhaGer = 0, detalhes = [];
  var N_GER = 260;
  for (var g = 0; g < N_GER; g++) {
    var n = 2 + Math.floor(rnd() * 5), pes = [], usados = {};
    while (pes.length < n) {
      var nm = pick(NOMES); if (usados[nm]) continue; usados[nm] = 1;
      pes.push({ nome: nm, cargo: pick(CARGOS), sal: 1518 + Math.floor(rnd() * 3000) * 1 + (chance(0.4) ? 0.5 : 0), mulher: chance(0.5), nasc: pick(['05/03/1985', '12/11/1992', '20/07/2010', '03/01/1978']) });
    }
    var defeitos = [];
    var cols = ['nome', 'cargo', 'salario'];
    if (chance(0.5)) cols.push('sexo');
    if (chance(0.4)) cols.push('nasc');
    var tit = {}; cols.forEach(function (c) { tit[c] = pick(TIT[c]); });
    var cabs = cols.map(function (c) { return { id: c, t: tit[c] }; });
    if (chance(0.5)) { EXTRAS.forEach(function (e) { if (chance(0.4)) cabs.splice(Math.floor(rnd() * (cabs.length + 1)), 0, { id: 'x', t: e[0], f: e[1] }); }); defeitos.push('extras'); }
    if (chance(0.3)) { cabs.sort(function () { return rnd() - 0.5; }); defeitos.push('embaralhada'); }
    var salFmt = pick(['num', 'rs', 'br', 'brsimples', 'ponto']);
    var caps = pick(['normal', 'upper', 'upper', 'normal']);
    function val(c, p, i) {
      if (c.id === 'nome') return caps === 'upper' ? p.nome.toUpperCase() : p.nome;
      if (c.id === 'cargo') return caps === 'upper' ? p.cargo.toUpperCase() : p.cargo;
      if (c.id === 'salario') {
        var s2 = p.sal;
        var br = s2.toFixed(2).replace('.', ','), milhar = br.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
        var br2 = String(Math.floor(s2)).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + s2.toFixed(2).split('.')[1];
        return salFmt === 'num' ? s2 : salFmt === 'rs' ? 'R$ ' + br2 : salFmt === 'br' ? br2 : salFmt === 'brsimples' ? br : s2.toFixed(2);
      }
      if (c.id === 'sexo') return p.mulher ? pick(['F', 'Feminino', 'Fem.']) : pick(['M', 'Masculino', 'MASC']);
      if (c.id === 'nasc') return p.nasc;
      return c.f(i);
    }
    var mat = cabs.map(function () { return null; }) && [];
    var prel = chance(0.6) ? Math.floor(rnd() * 12) : 0;
    for (var k = 0; k < prel; k++) mat.push([pick(['EMPRESA TESTE LTDA', 'CNPJ: 12.345.678/0001-90', 'Relação de empregados', 'Competência 11/2026', 'Emitido em 10/12/2026', 'Filial 001', '', 'Rua A, 10'])]);
    if (prel) defeitos.push('prelúdio' + prel);
    var desloc = chance(0.25) ? 1 + Math.floor(rnd() * 3) : 0;
    var vazias = chance(0.25);
    function linhaDe(vs) { var r = []; for (var z = 0; z < desloc; z++) r.push(''); vs.forEach(function (v) { r.push(v); if (vazias) r.push(''); }); return r; }
    if (desloc) defeitos.push('desloc' + desloc); if (vazias) defeitos.push('colvazias');
    mat.push(linhaDe(cabs.map(function (c) { return c.t; })));
    var cabLinha = linhaDe(cabs.map(function (c) { return c.t; }));
    pes.forEach(function (p, i) {
      mat.push(linhaDe(cabs.map(function (c) { return val(c, p, i); })));
      if (chance(0.12)) { mat.push([]); defeitos.push('branco'); }
      if (i === Math.floor(n / 2) && chance(0.2)) { mat.push(['Página 2']); mat.push(cabLinha); defeitos.push('cabrep'); }
    });
    if (chance(0.5)) { mat.push([]); mat.push(['Total de funcionários: ' + n]); defeitos.push('total'); }
    if (chance(0.3)) { mat.push(['Total', '', '', 12345.67]); defeitos.push('total2'); }
    if (chance(0.4)) { mat.push([]); mat.push(['Emitido em 10/12/2026 — Página 1 de 1']); mat.push(['_______________']); mat.push(['Assinatura']); defeitos.push('rodapé'); }
    var cont = pick(['xlsx', 'xlsx', 'xls', 'xml', 'ods', 'csv;', 'csv,', 'csvtab', 'csvlatin', 'html', 'csv16']);
    defeitos.push(cont);
    var file;
    var ms = mat.map(function (r) { return r.map(function (c) { return typeof c === 'number' && !/^xlsx|xls|xml|ods$/.test(cont) ? String(c).replace('.', cont === 'csv,' ? '.' : ',') : c; }); });
    if (cont === 'xlsx') file = um(mat, 'Plan1', 'xlsx', 'xlsx');
    else if (cont === 'xls') file = um(mat, 'Plan1', 'xls', 'biff8');
    else if (cont === 'xml') file = um(mat, 'Plan1', 'xls', 'xlml');
    else if (cont === 'ods') file = um(mat, 'Plan1', 'ods', 'ods');
    else if (cont === 'csv;') file = F(csvDe(ms, ';'), 'g.csv', 'bom');
    else if (cont === 'csv,') file = F(csvDe(ms, ','), 'g.csv', 'utf8');
    else if (cont === 'csvtab') file = F(csvDe(ms, '\t'), 'g.csv', 'bom');
    else if (cont === 'csvlatin') file = F(csvDe(ms, ';'), 'g.csv', 'latin1');
    else if (cont === 'csv16') file = F(csvDe(ms, ';'), 'g.csv', 'utf16');
    else file = F('<html><body><table>' + mat.map(function (r) { return '<tr>' + r.map(function (c) { return '<td>' + String(c).replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</td>'; }).join('') + '</tr>'; }).join('') + '</table></body></html>', 'g.xls', 'utf8');
    if (cont === 'csv,' && salFmt !== 'num' && salFmt !== 'ponto') { /* vírgula decimal em CSV de vírgula vem entre aspas pelo csvDe: ok */ }
    var xg = await ler(file);
    geradas++;
    var oks = false, info = '';
    if (xg.r) {
      var gotMap = {};
      xg.r.linhas.forEach(function (l) { gotMap[l.nome.toLowerCase()] = l; });
      oks = xg.r.linhas.length === pes.length;
      // csv latin1/utf16 e demais: acentos preservados; HTML/CSV sem BOM também
      pes.forEach(function (p) {
        var l = gotMap[p.nome.toLowerCase()];
        if (!l) { oks = false; info += ' falta:' + p.nome; return; }
        if (l.cargo !== p.cargo) { oks = false; info += ' cargo:' + p.nome + '=' + l.cargo; }
        if (Math.abs((l.salario || 0) - p.sal) > 0.01) { oks = false; info += ' sal:' + p.nome + '=' + l.salario + '/' + p.sal; }
        if (cols.indexOf('sexo') >= 0 && l.mulher !== p.mulher) { oks = false; info += ' sexo:' + p.nome; }
        if (cols.indexOf('nasc') >= 0 && l.menor !== (p.nasc === '20/07/2010')) { oks = false; info += ' menor:' + p.nome; }
      });
      if (!oks) info += ' got=' + xg.r.linhas.map(function (l) { return l.nome; }).join('|');
    } else info = xg.pendurou ? 'pendurou' : 'recusou: ' + xg.e.message;
    if (!oks) { falhaGer++; if (detalhes.length < 40) detalhes.push('#' + g + ' [' + defeitos.join(',') + '] ' + info.slice(0, 260) + ' MAT=' + JSON.stringify(mat.slice(0, 22))); }
  }
  tabelaA.A += geradas;
  veri('A GERADOR: ' + geradas + ' combinações aleatórias (semente fixa) todas corretas', falhaGer === 0, falhaGer + ' falharam');
  detalhes.forEach(function (d) { log('   ' + d); });

  /* ===================== 4. O QUE NÃO É PESSOA NÃO ENTRA COMO FUNCIONÁRIO (nomeSuspeito + suspeitas) ===================== */
  var NS = I.nomeSuspeito;
  ['Domingos Sávio', 'Maria Domingos', 'José Segundo', 'Ana Abril', 'Júlio César', 'Augusto Lima', 'Marco Antônio', 'Rosa Maio', 'Sebastião Março', 'Carlos Dias',
    'Zé', 'Ana', "D'Ávila", 'Maria das Graças', 'João Paulo II', 'MARIA APARECIDA DA SILVA', 'Sr. João', '000123 - MARIA SOUZA', 'Maria Santos', 'Pedro Costa Lima', 'Marco', 'Dias', 'João Sexta'].forEach(function (n) {
    tabelaA.A++;
    veri('N nome válido: ' + n, NS(n) === '', NS(n));
  });
  [['14/12/2026', 'data'], ['14/12', 'data'], ['2026-12-14', 'data'], ['14 de dezembro', 'data'], ['dez/26', 'data'], ['Segunda-feira', 'data'], ['Seg a Sex', 'data'], ['Dezembro', 'data'],
    ['08:00', 'hora'], ['8h24', 'hora'], ['07:00-16:00', 'hora'], ['08:00 às 18:00', 'hora'], ['44h', 'hora'], ['220 horas', 'hora'],
    ['1.850,00', 'numero'], ['R$ 1850', 'numero'], ['123.456.789-09', 'numero'], ['12345678', 'numero'],
    ['Total', 'titulo'], ['Subtotal', 'titulo'], ['Página 1 de 2', 'titulo'], ['CNPJ: 12.345.678/0001-90', 'titulo'], ['Funcionário(s)', 'titulo'], ['Nome', 'titulo'], ['Cargo/Função', 'titulo'],
    ['Salário', 'titulo'], ['Horário de Almoço', 'titulo'], ['Folga', 'titulo'], ['Observação:', 'titulo'], ['Assinatura', 'titulo'], ['Relatório de empregados', 'titulo'],
    ['A', 'curto'], ['-', 'curto'], ['', 'curto'], ['x'.repeat(81), 'longo'], ['um dois tres quatro cinco seis sete oito nove', 'longo']].forEach(function (p) {
    tabelaA.A++;
    veri('N suspeito (' + p[1] + '): ' + p[0].slice(0, 30), NS(p[0]) === p[1], 'obtido ' + NS(p[0]));
  });
  // horários da lista: plausível x suspeito (I.horarioSuspeito)
  var HS = I.horarioSuspeito;
  [[{ e: 480, si: 720, ri: 840, s: 1080 }, ''], [{ e: 420, si: 660, ri: 720, s: 920 }, ''], [{ e: 480, si: null, ri: null, s: 720 }, ''], [{ e: 820, si: 1050, ri: 1110, s: 1320 }, ''],
    [{ e: 1320, si: null, ri: null, s: 1800 }, ''], [null, ''], [undefined, ''],
    [{ e: 360, si: 720, ri: 780, s: 1200 }, 'longo'], [{ e: 480, si: null, ri: null, s: 1260 }, 'longo'], [{ e: 480, si: null, ri: null, s: 510 }, 'curto'],
    [{ e: 600, si: null, ri: null, s: 540 }, 'ordem'], [{ e: 480, si: 900, ri: 840, s: 1080 }, 'ordem'], [{ e: 480, si: 720, ri: 1200, s: 1080 }, 'ordem'], [{ e: 480.5, si: null, ri: null, s: 900 }, 'ordem'], [{ e: 1500, si: null, ri: null, s: 1800 }, 'ordem'],
    [{ e: 480, si: 720, ri: 725, s: 1080 }, 'intervalo'], [{ e: 360, si: 480, ri: 840, s: 1000 }, 'intervalo']].forEach(function (p, k) {
    tabelaA.A++;
    veri('H horarioSuspeito #' + k + ' (' + (p[1] || 'ok') + ')', HS(p[0]) === p[1], 'obtido ' + HS(p[0]));
  });
  // coluna apontada como nome é a de horários: tudo vira suspeita, nenhuma linha, confiança baixa
  var matH = [['Nome', 'Cargo', 'Horário'], ['Ana Lima', '08:00 às 18:00', '08:00 às 18:00'], ['Bia Souza', '08:00 às 18:00', '07:00-16:00'], ['Caio Dias', '09:00 às 17:00', '08:00 às 18:00']];
  var rH = I.tabela(matH, { cabecalho: 0, colunas: { nome: 2, cargo: 1 } });
  tabelaA.A++;
  veri('A suspeitas: coluna de horários como nome', rH.linhas.length === 0 && rH.suspeitas.length === 3 && rH.suspeitas.every(function (x) { return x.motivo === 'hora'; }) && rH.confianca === 'baixa', JSON.stringify(rH).slice(0, 300));
  // planilha mista: 10 pessoas + Total + data + Página
  var mix = [['Nome', 'Cargo', 'Salário']];
  ['Ana Lima', 'Bia Souza', 'Caio Dias', 'Duda Rocha', 'Eli Nunes', 'Fábio Costa', 'Gil Alves', 'Hugo Maia', 'Ivo Neri', 'Jana Reis'].forEach(function (n, k) { mix.push([n, 'Caixa', 1600 + k]); });
  mix.push(['Total', '', 16045], ['14/12/2026', '', ''], ['Página 1 de 2', '', '']);
  var rM = I.tabela(mix);
  tabelaA.A++;
  veri('A suspeitas: planilha mista (10 pessoas, 3 suspeitas, confiança alta)', rM.linhas.length === 10 && rM.suspeitas.length === 3 && rM.confianca === 'alta' && rM.suspeitas.every(function (x) { return x.nome && x.motivo; }), rM.linhas.length + '/' + rM.suspeitas.length + ' ' + rM.confianca);
  veri('A suspeitas: sempre array', Array.isArray(I.tabela([['x']]).suspeitas) && Array.isArray(I.texto('Nome;Cargo\nAna Lima;Caixa\nBia Souza;Caixa\n').suspeitas));
  // metade da lista é lixo: confiança baixa pela regra de 30%
  var mix2 = [['Nome', 'Cargo'], ['Ana Lima', 'x'], ['Bia Souza', 'x'], ['Caio Dias', 'x'], ['08:00', 'x'], ['09:00', 'x'], ['10:00', 'x']];
  var rM2 = I.tabela(mix2);
  tabelaA.A++;
  veri('A suspeitas: ≥30% suspeitas => baixa', rM2.linhas.length === 3 && rM2.suspeitas.length === 3 && rM2.confianca === 'baixa', rM2.confianca);
  // grade/blocos do próprio sistema continuam sem suspeitas
  var rG = I.tabela([['Funcionário', 'Cargo', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'], ['Ana Teste', 'Caixa', 'T', 'T', 'F', 'T', 'T', 'T', 'F'], ['Bia Teste', 'Vendedora', 'T', 'F', 'T', 'T', 'T', 'F', 'T']]);
  tabelaA.A++;
  veri('A suspeitas: grade semanal sem suspeitas', rG.linhas.length === 2 && rG.suspeitas.length === 0, JSON.stringify(rG.suspeitas));
  /* ===================== 7. ESCALA EM GRADE, PDF DO PRÓPRIO SISTEMA, TÍTULOS (17/12/2026) ===================== */
  await (async function () {
    function it(s, x, y) { return { s: s, x: x, y: y, w: String(s).length * 3.6 }; }
    function ord(r) { return r.linhas.map(function (l) { return l.nome; }).sort(); }
    function suspNomes(r) { return (r.suspeitas || []).map(function (x) { return x.nome; }); }

    // detector: o que os dois casos reais mostraram
    var NAO = ['Turnos por dia', 'Revezamento dos domingos', 'Mês Data', 'Dezembro/2026', 'Janeiro 2027', 'Saída p/ Intervalo', 'Retorno', 'Entrada', 'Horas/Dia', 'Ana e Bruno folgam', 'Ciclo quinzenal',
      'Carla e Diego juntas', 'Trabalham aos sábados', 'Escala 5x2', 'Folgas da semana', 'Plantão', 'Fechado', 'LOJA EXEMPLO JOIAS', 'Ótica Aurora', 'Supermercado Bom Preço', 'CASA AURORA LTDA'];
    var SIM = ['Domingos Silva', 'Segundo Santos', 'Abril Dias', 'Júlio Maio', 'Maio Souza', 'Tonho da Padaria', 'Carlos Lima Ltda', 'Artur da Costa e Silva', 'Maria de Sá e Souza'];
    NAO.forEach(function (t) { tabelaA.A++; veri('A NS suspeito: ' + t, NS(t) !== '', NS(t)); });
    SIM.forEach(function (t) { tabelaA.A++; veri('A NS pessoa: ' + t, NS(t) === '', NS(t)); });

    // caso 1: escala em grade (PDF desenhado, "Turnos por dia", frases com nomes)
    function pgGrade(semana, folgas) {
      var p = [it('CASA AURORA', 51, 550), it('Escala 5x2 - Vendedoras', 51, 530), it('Ciclo quinzenal | Semana ' + semana, 51, 517), it('Turnos por dia', 51, 490),
        it('DIA', 115, 469), it('TURNO 09h40-18h00', 192, 469), it('TURNO 13h40-22h00 / DOMINGO', 356, 469), it('FOLGAS / COBERTURA', 555, 469)];
      var dias = ['Segunda', 'Terca', 'Quarta', 'Quinta', 'Sexta', 'Sabado'], y = 448;
      dias.forEach(function (d, i) {
        p.push(it('Bruno', 192, y), it('ANA SOUZA', 356, y));
        p.push(it(d, 115, y - 5)); if (folgas[i]) p.push(it(folgas[i], 555, y - 5));
        p.push(it('09h40-18h00', 192, y - 10), it('13h40-22h00', 356, y - 10));
        y -= 32;
      });
      p.push(it('Folgas da semana: Ana: quarta e domingo | Bruno: segunda e terca', 51, 220));
      return p;
    }
    var rg1 = I._pdfItens([pgGrade(1, ['ANA SOUZA e Carla folgam', 'ANA SOUZA e Carla folgam', 'Bruno e Diego folgam', '4 vendedoras', '4 vendedoras', 'Carla e ANA SOUZA juntas']),
      pgGrade(2, ['Bruno e ANA SOUZA folgam', 'Carla e Diego folgam', 'Carla e ANA SOUZA', '4 vendedoras', 'Diego e Bruno', '4 vendedoras'])]);
    tabelaA.A++;
    eq('A GRADE1 escala em grade: só as pessoas (cada uma uma vez)', ord(rg1), ['Ana Souza', 'Bruno', 'Carla', 'Diego']);
    tabelaA.A++;
    veri('A GRADE1 título e frases nunca em linhas', rg1.linhas.every(function (l) { return NS(l.nome) === ''; }) && suspNomes(rg1).indexOf('Turnos por dia') >= 0 && suspNomes(rg1).some(function (n) { return /CASA AURORA/i.test(n); }), JSON.stringify(suspNomes(rg1)));
    tabelaA.A++;
    veri('A GRADE1 avisa que leu nomes de frases', rg1.avisos.some(function (a) { return /frases/i.test(a); }), JSON.stringify(rg1.avisos));

    // a mesma ideia em planilha (matriz): "A e B", "Folga: A", "Manhã: A, B"; sobrenome com "e" não é combinação
    var rg2 = I.tabela([['Segunda', 'Ana Lima e Bia Souza folgam'], ['Terça', 'Bia Souza e Caio Dias'], ['Quarta', 'Folga: Ana Lima'], ['Quinta', 'Manhã: Caio Dias, Bia Souza'], ['Sexta', 'Ana Lima e Caio Dias juntos']], { cabecalho: -1, colunas: { nome: 1 } });
    tabelaA.A++;
    eq('A GRADE2 frases em planilha → pessoas distintas', ord(rg2), ['Ana Lima', 'Bia Souza', 'Caio Dias']);
    var rg3 = I.tabela([['Nome', 'Cargo'], ['Artur da Costa e Silva', 'Caixa'], ['Maria de Sá e Souza', 'Caixa'], ['Ana Lima', 'Gerente']]);
    tabelaA.A++;
    eq('A GRADE3 sobrenome com "e" continua pessoa', rg3.linhas.map(function (l) { return l.nome; }), ['Artur da Costa e Silva', 'Maria de Sá e Souza', 'Ana Lima']);
    var rg4 = I.tabela([['Nome', 'Cargo'], ['Ana Lima', 'Caixa'], ['Bia Souza', 'Caixa'], ['Ana Lima e Bia Souza', 'Caixa'], ['Caio Dias', 'Gerente']]);
    tabelaA.A++;
    veri('A GRADE4 "A e B" com A e B já na lista é combinação (não pessoa)', rg4.linhas.every(function (l) { return !/ e /.test(l.nome); }) && rg4.linhas.length >= 3, JSON.stringify(rg4.linhas.map(function (l) { return l.nome; })));

    // nome da empresa = nome do arquivo
    var fo = await ler(new File([await um([['Nome', 'Cargo'], ['Casa Aurora', 'Caixa'], ['Ana Lima', 'Caixa'], ['Bia Souza', 'Caixa']]).arrayBuffer()], 'Escala 5x2 - Casa Aurora.xlsx'));
    tabelaA.A++;
    veri('A GRADE5 texto igual ao nome do arquivo não é pessoa', !!fo.r && fo.r.linhas.length === 2 && suspNomes(fo.r).indexOf('Casa Aurora') >= 0, fo.e ? fo.e.message : JSON.stringify(fo.r && fo.r.linhas.map(function (l) { return l.nome; })));

    // caso 2: PDF do próprio sistema (layout antigo, blocos por horário)
    function bloco(y0, nomes, cargo, sal) {
      var p = [it('BLOCO - FUNCIONÁRIO(S) / GRUPO COM O MESMO HORÁRIO', 41, y0 + 22), it('Funcionário(s)', 40, y0), it(nomes, 104, y0), it('Cargo/Função', 372, y0)];
      if (cargo) p.push(it(cargo, 440, y0));
      p.push(it('Salário (R$)', 520, y0));
      if (sal) p.push(it(sal, 600, y0));
      p.push(it('JORNADA ATUAL', 169, y0 - 20), it('PROPOSTA 5x2', 565, y0 - 20));
      var h = y0 - 35;
      [['Dia', 68], ['Entrada', 121], ['Saída p/ Intervalo', 171], ['Retorno', 253], ['Saída', 296], ['Horas/Dia', 332], ['Dia', 413], ['Entrada', 462], ['Saída p/ Intervalo', 506], ['Retorno', 582], ['Saída', 622], ['Horas/Dia', 654], ['Verificação', 733]].forEach(function (c) { p.push(it(c[0], c[1], h)); });
      ['Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira'].forEach(function (d, i) {
        var y = h - 13 * (i + 1);
        p.push(it(d, 37, y), it('08:00', 124, y), it('12:00', 191, y), it('14:00', 256, y), it('18:00', 295, y), it('08:00', 337, y), it(d, 385, y), it('08:00', 464, y), it('12:00', 526, y), it('14:00', 586, y), it('18:24', 622, y), it('08:24', 660, y), it('OK', 746, y));
      });
      return p;
    }
    var rs1 = I._pdfItens([bloco(540, 'Ana / Bruno / Revezamento dos domingos / Mês Data', '', ''), bloco(540, 'Carla / Domingos / Dezembro/2026 06/12 – domingo', '', '')]);
    tabelaA.A++;
    eq('A SIS1 PDF do sistema: só as pessoas', ord(rs1), ['Ana', 'Bruno', 'Carla', 'Domingos']);
    tabelaA.A++;
    veri('A SIS1 sem cargo e sem salário inventados (título de coluna nunca vira cargo)', rs1.linhas.every(function (l) { return !l.cargo && l.salario == null; }), JSON.stringify(rs1.linhas.map(function (l) { return [l.nome, l.cargo, l.salario]; })));
    tabelaA.A++;
    veri('A SIS1 horário de cada pessoa lido', rs1.linhas.every(function (l) { return l.turno && l.turno.e === 480 && l.turno.si === 720 && l.turno.ri === 840 && l.turno.s === 1080; }), JSON.stringify(rs1.linhas.map(function (l) { return l.turno; })));
    tabelaA.A++;
    veri('A SIS1 tabela de domingos/revezamento vai para as suspeitas', suspNomes(rs1).indexOf('Revezamento dos domingos') >= 0 && suspNomes(rs1).indexOf('Mês Data') >= 0 && suspNomes(rs1).some(function (n) { return /Dezembro\/2026/.test(n); }), JSON.stringify(suspNomes(rs1)));
    var rs2 = I._pdfItens([bloco(540, 'Ana / Bruno', 'Vendedora', '1.850,00')]);
    tabelaA.A++;
    veri('A SIS2 cargo e salário que existem de verdade continuam lidos', rs2.linhas.length === 2 && rs2.linhas.every(function (l) { return l.cargo === 'Vendedora' && l.salario === 1850; }), JSON.stringify(rs2.linhas.map(function (l) { return [l.nome, l.cargo, l.salario]; })));

    // planilha do sistema com um bloco por pessoa e semana: "Nome – Semana 2 (28/12 a 03/01)"
    function blocoXl(nome, ent) {
      return [['BLOCO – FUNCIONÁRIO(S) / GRUPO COM O MESMO HORÁRIO'], ['Funcionário(s)', nome, '', '', '', '', '', 'Cargo/Função', '', '', '', 'Salário (R$)', ''], [''],
        ['JORNADA ATUAL', '', '', '', '', '', '', 'PROPOSTA 5x2'], ['Dia', 'Entrada', 'Saída p/ Intervalo', 'Retorno', 'Saída', 'Horas/Dia'],
        ['Segunda-feira', ent, '11:00', '12:00', '15:20', '07:20'], ['Terça-feira', ent, '11:00', '12:00', '15:20', '07:20'], ['Quarta-feira', ent, '11:00', '12:00', '15:20', '07:20'], ['Total semanal'], ['']];
    }
    var rx = I.tabela([].concat(blocoXl('Ana Souza – Semana 1 (21/12 a 27/12)', '07:00'), blocoXl('Ana Souza – Semana 2 (28/12 a 03/01)', '07:00'), blocoXl('Bruno Lima – Semana 1 (21/12 a 27/12)', '13:00')));
    tabelaA.A++;
    eq('A SIS3 planilha com bloco por pessoa e semana: nome sem a semana, uma vez só', rx.linhas.map(function (l) { return l.nome; }), ['Ana Souza', 'Bruno Lima']);
    tabelaA.A++;
    veri('A SIS3 horário lido, sem cargo/salário inventados', rx.linhas[0].turno && rx.linhas[0].turno.e === 420 && rx.linhas.every(function (l) { return !l.cargo && l.salario == null; }), JSON.stringify(rx.linhas));

    // quadro de horário em cartões: nome que quebra em 2 ou 3 linhas vira UMA pessoa
    function cartao(y0, n1, n2) {
      var p = [], x = [187, 270, 354, 438, 521];
      x.forEach(function (xx) { p.push(it('08:00 às 18:24', xx, y0)); });
      p.push(it(n1, 40, y0 - 5));
      x.forEach(function (xx) { p.push(it('Intervalo', xx + 11, y0 - 11)); }); p.push(it('FOLGA', 618, y0 - 11), it('FOLGA', 701, y0 - 11), it('42h', 775, y0 - 11));
      if (n2) p.push(it(n2, 40, y0 - 17));
      x.forEach(function (xx) { p.push(it('12:00 às 14:00', xx + 4, y0 - 21)); });
      return p;
    }
    var pgC = [it('QUADRO DE HORÁRIO DE TRABALHO', 222, 548), it('Segunda', 192, 483), it('Terça', 285, 483), it('Quarta', 365, 483), it('Quinta', 449, 483), it('Sexta', 536, 483), it('Sábado', 614, 483), it('Domingo', 693, 483), it('Funcionária', 71, 477), it('Total', 770, 477)];
    pgC = pgC.concat(cartao(448, 'ANA MARIA', 'SOUZA'), cartao(398, 'BRUNO LIMA DOS', 'SANTOS'), cartao(348, 'CARLA DIAS', ''), cartao(298, 'DIEGO', ''));
    var rc = I._pdfItens([pgC]);
    tabelaA.A++;
    eq('A CARTAO1 nomes em 2 linhas viram uma pessoa (e nenhuma "pessoa" de sobrenome solto)', ord(rc), ['Ana Maria Souza', 'Bruno Lima dos Santos', 'Carla Dias', 'Diego']);
  })();

  // arquivos da pasta exemplos/ (precisa de http): mesmas contagens de antes, nenhuma suspeita real
  if (location.protocol.indexOf('http') === 0) {
    var ex = [['equipe-exemplo.csv', 8, 0], ['relatorio-exemplo.pdf', 4, 0], ['relatorio-exemplo2.pdf', 4, 0], ['dificeis/01-relatorio-folha-com-cabecalho-e-totais.csv', 3, 0], ['dificeis/02-tabela-html-disfarcada-de-xls.xls', 3, 0],
      ['dificeis/03-uma-pessoa-por-coluna.csv', 3, 0], ['dificeis/04-registro-em-duas-linhas.csv', 3, 0], ['dificeis/05-relatorio-matricial-largura-fixa.txt', 3, 1], ['dificeis/06-horista-salario-por-hora.csv', 3, 0],
      ['dificeis/07-so-uma-lista-de-nomes.txt', 4, 0], ['dificeis/08-excel-xml-2003-com-ativos-e-demitidos.xls', 2, 0]];
    for (var ei = 0; ei < ex.length; ei++) {
      tabelaA.A++;
      try {
        var bl = await (await fetch('exemplos/' + ex[ei][0])).blob();
        var re = await I.arquivo(new File([bl], ex[ei][0].split('/').pop()));
        veri('A exemplos/' + ex[ei][0] + ': ' + ex[ei][1] + ' pessoas, ' + ex[ei][2] + ' suspeitas', re.linhas.length === ex[ei][1] && re.suspeitas.length === ex[ei][2] && re.linhas.every(function (l) { return NS(l.nome) === ''; }),
          re.linhas.length + '/' + re.suspeitas.length + ' ' + re.suspeitas.map(function (x) { return x.nome; }).join('|'));
      } catch (e) { veri('A exemplos/' + ex[ei][0], false, e.message); }
    }
  } else log('PULADO exemplos/ (sem http)');

  log('RESUMO por resultado esperado: A=' + tabelaA.A + ' B=' + tabelaA.B + ' C=' + tabelaA.C);
};
