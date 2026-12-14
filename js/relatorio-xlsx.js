/* Escala.relatorioXlsx — escreve o relatório no formato do modelo padrão de simulação 5x2 do escritório.
   O .xlsx é montado direto em OOXML (o SheetJS da pasta vendor/ não grava estilos): mesmas abas, estilos (atributo s),
   larguras, mesclagens, validações, formatação condicional e fórmulas do modelo, repetindo o bloco por funcionário/grupo.
   Partes fixas (estilos, tema, logo) vêm de js/relatorio-modelo.js. Carregado por <script> dinâmico só na hora de exportar. */
(function () {
  'use strict';
  var E = window.Escala = window.Escala || {};
  var NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  var NSR = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  var REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
  var RODAPE = '<headerFooter><oddFooter>&amp;L&amp;8 &amp;K08267BCHAGAS ASSESSORIA E CONSULTORIA CONTÁBIL LTDA – Itabaiana/SE&amp;R&amp;8 Página &amp;P de &amp;N</oddFooter></headerFooter>';
  var DIAS_LONGO = ['Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado', 'Domingo'];
  var DIAS_CAP = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

  /* ---------- utilidades ---------- */
  function x(s) {   // escapa para XML e tira caracteres inválidos
    return String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  // texto vindo do usuário: nunca começa como fórmula (= + - @ ganham apóstrofo)
  function usr(v) {
    var s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
    return /^[=+\-@]/.test(s) ? "'" + s : s;
  }
  function col(n) {   // 1 → A
    var s = '';
    while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
    return s;
  }
  function serial(d) { return Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(1899, 11, 30)) / 86400000); }
  function p2(n) { return ('0' + n).slice(-2); }
  function durTxt(min) {
    var h = Math.floor(min / 60), m = Math.round(min % 60);
    return h + 'h' + (m ? p2(m) : '');
  }
  function fracMin(m) { return (((m % 1440) + 1440) % 1440) / 1440; }
  function num(v) { return String(v); }

  /* ---------- textos compartilhados ---------- */
  function Sst() { this.m = {}; this.l = []; this.n = 0; }
  Sst.prototype.i = function (s) {
    s = String(s);
    this.n++;
    if (this.m[s] == null) { this.m[s] = this.l.length; this.l.push(s); }
    return this.m[s];
  };
  Sst.prototype.xml = function () {
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<sst xmlns="' + NS + '" count="' + this.n + '" uniqueCount="' + this.l.length + '">' +
      this.l.map(function (s) { return '<si><t xml:space="preserve">' + x(s) + '</t></si>'; }).join('') + '</sst>';
  };

  /* ---------- folha (linhas e células) ---------- */
  function Folha(sst) { this.sst = sst; this.rows = {}; this.merges = []; this.maxR = 1; this.maxC = 1; }
  Folha.prototype.lin = function (r) {
    if (r > this.maxR) this.maxR = r;
    return this.rows[r] || (this.rows[r] = { ht: null, cells: {} });
  };
  Folha.prototype.alt = function (r, ht) { this.lin(r).ht = ht; };
  Folha.prototype.put = function (r, c, xml) {
    this.lin(r).cells[c] = xml;
    if (c > this.maxC) this.maxC = c;
  };
  Folha.prototype.ref = function (r, c) { return col(c) + r; };
  Folha.prototype.e = function (r, c, s) { this.put(r, c, '<c r="' + this.ref(r, c) + '" s="' + s + '"/>'); };            // vazia (só estilo)
  Folha.prototype.t = function (r, c, s, txt) {                                                                           // texto
    if (txt == null || txt === '') return this.e(r, c, s);
    this.put(r, c, '<c r="' + this.ref(r, c) + '" s="' + s + '" t="s"><v>' + this.sst.i(txt) + '</v></c>');
  };
  Folha.prototype.u = function (r, c, s, txt) { this.t(r, c, s, usr(txt)); };                                             // texto do usuário
  Folha.prototype.n = function (r, c, s, v) {                                                                             // número
    if (v == null || v === '' || !isFinite(v)) return this.e(r, c, s);
    this.put(r, c, '<c r="' + this.ref(r, c) + '" s="' + s + '"><v>' + num(v) + '</v></c>');
  };
  Folha.prototype.f = function (r, c, s, formula, v) {                                                                    // fórmula com valor em cache
    var txt = typeof v === 'string' || v == null;
    this.put(r, c, '<c r="' + this.ref(r, c) + '" s="' + s + '"' + (txt ? ' t="str"' : '') + '><f>' + x(formula) + '</f><v>' + (txt ? x(v == null ? '' : v) : num(v)) + '</v></c>');
  };
  Folha.prototype.m = function (a) { this.merges.push(a); };
  Folha.prototype.dados = function () {
    var self = this, ks = Object.keys(this.rows).map(Number).sort(function (a, b) { return a - b; });
    return '<sheetData>' + ks.map(function (r) {
      var L = self.rows[r], cs = Object.keys(L.cells).map(Number).sort(function (a, b) { return a - b; });
      return '<row r="' + r + '"' + (L.ht != null ? ' ht="' + L.ht + '" customHeight="1"' : '') + '>' + cs.map(function (c) { return L.cells[c]; }).join('') + '</row>';
    }).join('') + '</sheetData>';
  };
  Folha.prototype.mesclas = function () {
    return this.merges.length ? '<mergeCells count="' + this.merges.length + '">' + this.merges.map(function (a) { return '<mergeCell ref="' + a + '"/>'; }).join('') + '</mergeCells>' : '';
  };
  Folha.prototype.dim = function () { return '<dimension ref="A1:' + col(this.maxC) + this.maxR + '"/>'; };

  function larguras(arr) {   // [[min,max,width], …]
    return '<cols>' + arr.map(function (a) { return '<col min="' + a[0] + '" max="' + a[1] + '" width="' + a[2] + '" customWidth="1"/>'; }).join('') + '</cols>';
  }
  function cabecalhoSheet(tab, extraPr) {
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="' + NS + '" xmlns:r="' + NSR + '"><sheetPr><tabColor rgb="' + tab + '"/><pageSetUpPr fitToPage="1"/></sheetPr>';
  }
  function pagina(paisagem, ate) {
    return '<pageMargins left="0.75" right="0.75" top="1" bottom="1" header="0.5" footer="0.5"/><pageSetup paperSize="9" fitToHeight="0"' + (paisagem ? ' orientation="landscape"' : '') + '/>' + RODAPE + (ate || '');
  }

  /* ---------- zip (deflate quando o navegador sabe; senão só armazena) ---------- */
  var TAB = null;
  function crc32(d) {
    if (!TAB) { TAB = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; TAB[n] = c >>> 0; } }
    var crc = 0xFFFFFFFF;
    for (var i = 0; i < d.length; i++) crc = TAB[(crc ^ d[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }
  function deflar(d) {
    if (typeof CompressionStream === 'undefined' || d.length < 200) return Promise.resolve(null);
    try {
      var cs = new CompressionStream('deflate-raw'), w = cs.writable.getWriter();
      w.write(d); w.close();
      return new Response(cs.readable).arrayBuffer().then(function (b) { return new Uint8Array(b); }, function () { return null; });
    } catch (e) { return Promise.resolve(null); }
  }
  function zipar(arquivos) {
    var enc = new TextEncoder();
    return Promise.all(arquivos.map(function (a) {
      var d = typeof a.d === 'string' ? enc.encode(a.d) : a.d;
      return deflar(d).then(function (z) {
        var usa = z && z.length < d.length;
        return { nome: enc.encode(a.n), d: d, z: usa ? z : d, met: usa ? 8 : 0, crc: crc32(d) };
      });
    })).then(function (L) {
      var tam = 22, off = 0, i;
      L.forEach(function (f) { tam += 30 + f.nome.length + f.z.length + 46 + f.nome.length; });
      var out = new Uint8Array(tam), v = new DataView(out.buffer), pos = 0;
      function u16(n) { v.setUint16(pos, n, true); pos += 2; }
      function u32(n) { v.setUint32(pos, n, true); pos += 4; }
      var offs = [];
      L.forEach(function (f) {
        offs.push(pos);
        u32(0x04034b50); u16(20); u16(0x0800); u16(f.met); u16(0); u16(0x21); u32(f.crc); u32(f.z.length); u32(f.d.length); u16(f.nome.length); u16(0);
        out.set(f.nome, pos); pos += f.nome.length; out.set(f.z, pos); pos += f.z.length;
      });
      var ini = pos;
      L.forEach(function (f, k) {
        u32(0x02014b50); u16(20); u16(20); u16(0x0800); u16(f.met); u16(0); u16(0x21); u32(f.crc); u32(f.z.length); u32(f.d.length); u16(f.nome.length); u16(0); u16(0); u16(0); u16(0); u32(0); u32(offs[k]);
        out.set(f.nome, pos); pos += f.nome.length;
      });
      var cdTam = pos - ini;
      u32(0x06054b50); u16(0); u16(0); u16(L.length); u16(L.length); u32(cdTam); u32(ini); u16(0);
      return out;
    });
  }
  function b64(s) {
    var bin = atob(s), d = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) d[i] = bin.charCodeAt(i);
    return d;
  }

  /* ---------- abas ---------- */
  function leiaMe(F, rel) {
    var par = rel.par;
    var L = [
      ['t', 'SIMULAÇÃO DE ESCALA 5x2 – CHAGAS CONTÁBIL'],
      ['v'],
      ['s', 'COMO USAR'],
      ['p', '1. Aba PARAMETROS: confira empresa, CNPJ e o limite semanal da fase (44h / 42h / 40h).'],
      ['p', '2. Aba SIMULACAO 5x2: cada bloco é um funcionário ou grupo com o mesmo horário. À esquerda, a jornada ATUAL; à direita, a PROPOSTA 5x2.'],
      ['p', '   Digite os horários no formato hh:mm (ex.: 07:00). Para dia de folga, deixe a Entrada em branco (ou escreva FOLGA).'],
      ['p', "   Se não houver intervalo (jornada até 4h), deixe 'Saída p/ Intervalo' e 'Retorno' em branco."],
      ['p', '3. As colunas Horas/Dia, totais, divisor, valor-hora e a coluna VERIFICAÇÃO são automáticas – não digitar nelas.'],
      ['p', '4. Aba REVEZAMENTO: T (trabalho) ou F (folga) por dia; a planilha conta as folgas de cada semana, os domingos de folga no período e quantas pessoas trabalham em cada dia (cobertura). FER = feriado com a empresa fechada (não conta como folga).'],
      ['p', '5. Aba FUNCIONARIOS: lista da equipe e o bloco de cada um. Aba CONTABILIDADE: resumo das jornadas para enviar à contabilidade. Aba CONFERENCIA: pendências apontadas pelo sistema.'],
      ['b'],
      ['s', 'LEGENDA'],
      ['p', 'Células amarelas com texto azul = digitar.   Demais células = fórmulas.   Vermelho = ponto a revisar.   Verde = conforme.'],
      ['p', 'Relatório gerado pelo sistema Escala Mais+ com os dados informados. Ao alterar um horário aqui, os totais, o divisor e o valor da hora se recalculam.'],
      ['b'],
      ['s', 'REGRAS VERIFICADAS (base: EC 141/2026, promulgada em 16/10/2026, e CLT)'],
      ['p', '• Limite semanal: 42h de 16/12/2026 a 15/12/2027 e 40h a partir de 16/12/2027 (art. 6º da EC 141/2026). Até 15/12/2026, 44h. Os dois repousos semanais também valem a partir de 16/12/2026.'],
      ['p', '• Limite diário: 8h (art. 7º, XIII, CF). Acima disso só com acordo de compensação de horas, individual escrito ou coletivo (até 10h/dia, CLT art. 59, §§ 2º e 6º); a decisão provisória do STF (ADIs 8041/8042) admite 8h24 sem acordo até 15/12/2027, enquanto não houver julgamento do mérito.'],
      ['p', '• Observação: 5 dias x 8h = 40h. Para chegar a 42h em 5 dias seriam 8h24/dia. O padrão sugerido é 42h na transição e 40h a partir de 16/12/2027.'],
      ['p', '• Repouso: 2 dias de repouso semanal remunerado, um deles preferencialmente aos domingos (EC 141/2026).'],
      ['p', '• Intervalo intrajornada: mínimo 1h para jornada acima de 6h; 15 min para jornada acima de 4h até 6h (art. 71 CLT).'],
      ['p', '• Interjornada: mínimo 11h entre o fim de uma jornada e o início da seguinte (art. 66 CLT).'],
      ['p', '• Divisor do salário-hora = horas semanais x 5 (44h→220; 42h→210; 40h→200). A EC proíbe redução de salário, então o valor-hora sobe.'],
      ['p', '• Comércio: domingo de folga pelo menos a cada 3 semanas (Lei 10.101/2000); mulheres: revezamento quinzenal (CLT art. 386) – conferir também a convenção coletiva.'],
      ['p', '• Cláusulas de acordos/convenções incompatíveis com a EC perdem efeito em 16/12/2026 (art. 3º da EC 141/2026) – revisar a norma coletiva de cada categoria.'],
      ['b'],
      ['p', 'Fontes: EC 141/2026 e Decreto 13.173/2026 (planalto.gov.br); Portaria MTE 2.041/2026 (gov.br/trabalho-e-emprego).']
    ];
    F.alt(1, 40.05);
    var r = 2;
    L.forEach(function (l) {
      if (l[0] === 't') { F.alt(r, 24); F.t(r, 1, 26, l[1]); }
      else if (l[0] === 'v') { F.alt(r, 4.95); F.e(r, 1, 27); }
      else if (l[0] === 's') F.t(r, 1, 28, l[1]);
      else if (l[0] === 'p') { if (l[1].length > 112) F.alt(r, 26.4); F.t(r, 1, 29, l[1]); }
      else F.e(r, 1, 1);
      r++;
    });
    return cabecalhoSheet('FF8AE57C') + F.dim() + '<sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="14.4"/>' + larguras([[1, 1, 110]]) + F.dados() +
      pagina(false, '<drawing r:id="rId1"/>') + '</worksheet>';
  }

  function parametros(F, rel) {
    var p = rel.par;
    F.alt(1, 37.95); F.t(1, 1, 30, 'PARÂMETROS DA SIMULAÇÃO');
    F.alt(2, 4.95); F.e(2, 1, 31); F.e(2, 2, 31); F.e(2, 3, 31);
    function lin(r, rot, sB, vB, nota) { F.t(r, 1, 2, rot); if (typeof vB === 'number') F.n(r, 2, sB, vB); else F.u(r, 2, sB, vB); F.t(r, 3, 4, nota); }
    lin(3, 'Empresa', 3, p.nome, 'Razão social do cliente');
    lin(4, 'CNPJ', 3, p.cnpj, '');
    lin(5, 'Atividade / ramo', 3, p.ramo, 'Ex.: comércio, posto, fazenda, serviços');
    lin(6, 'Início da escala', 5, serial(p.inicio), '');
    lin(7, 'Responsável', 3, p.responsavel, '');
    lin(9, 'Limite semanal da fase (horas)', 6, p.horas, '44 até 15/12/2026 | 42 a partir de 16/12/2026 | 40 a partir de 16/12/2027');
    lin(10, 'Limite diário (horas)', 6, p.limDia, p.limDia > 8 && !p.acordo ? 'Art. 7º, XIII, CF; decisão provisória do STF (ADIs 8041/8042): até 8h24 sem acordo de compensação até 15/12/2027' : (p.acordo ? 'Art. 7º, XIII, CF; com acordo de compensação: até 10h/dia (CLT art. 59, § 2º)' : 'Art. 7º, XIII, CF'));
    lin(11, 'Intervalo mínimo p/ jornada > 6h (horas)', 6, 1, 'Art. 71 CLT');
    lin(12, 'Intervalo mínimo p/ jornada > 4h até 6h (minutos)', 6, 15, 'Art. 71, §1º CLT');
    lin(13, 'Interjornada mínima (horas)', 6, 11, 'Art. 66 CLT');
    lin(14, 'Folgas semanais mínimas (dias)', 6, 2, 'EC 141/2026');
    lin(15, 'Meta final de horas semanais', 6, 40, 'Teto a partir de 16/12/2027');
    lin(16, 'Fator mensal do divisor (semanal x fator)', 6, 5, 'Prática CLT: 44h x 5 = 220');
    lin(17, 'Acordo de compensação de horas? (SIM/NÃO)', 3, p.acordo ? 'SIM' : 'NÃO', ((window.Escala && Escala.leis && Escala.leis.compensacao && Escala.leis.compensacao.base) || 'CLT, art. 59, §§ 2º e 6º') + ' (individual escrito ou coletivo)');
    lin(18, 'Limite diário com o acordo (horas)', 3, p.limAmp, p.acordo ? 'Com acordo de compensação: até 10h por dia (CLT art. 59, § 2º)' : '42h ÷ 5 dias = 8,4h (8h24). Com acordo de compensação, até 10h');
    var dv = '<dataValidations count="2"><dataValidation type="list" sqref="B9"><formula1>"44,42,40"</formula1></dataValidation><dataValidation type="list" allowBlank="1" sqref="B17"><formula1>"SIM,NÃO"</formula1></dataValidation></dataValidations>';
    return cabecalhoSheet('FF08267B') + F.dim() + '<sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="14.4"/>' + larguras([[1, 1, 48], [2, 2, 34], [3, 3, 60]]) + F.dados() + dv +
      pagina(false, '<drawing r:id="rId1"/><legacyDrawing r:id="rId2"/>') + '</worksheet>';
  }

  function simulacao(F, rel) {
    var p = rel.par, ni = 0, cfs = [], breaks = [], prio = 0;
    F.alt(1, 37.95); F.t(1, 1, 32, 'SIMULAÇÃO DE ESCALA 5x2');
    F.f(2, 1, 2, '"Empresa: "&PARAMETROS!B3&"   |   CNPJ: "&PARAMETROS!B4&"   |   Limite semanal da fase: "&PARAMETROS!B9&"h"',
      'Empresa: ' + usr(p.nome) + '   |   CNPJ: ' + usr(p.cnpj) + '   |   Limite semanal da fase: ' + p.horas + 'h');
    var d = p.inicio;
    F.f(3, 1, 4, '"Escala a partir de "&TEXT(DAY(PARAMETROS!B6),"00")&"/"&TEXT(MONTH(PARAMETROS!B6),"00")&"/"&YEAR(PARAMETROS!B6)&" – "&PARAMETROS!B7',
      'Escala a partir de ' + p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + '/' + d.getFullYear() + ' – ' + p.responsavel);
    F.alt(4, 4.95);
    for (var c = 1; c <= 14; c++) F.e(4, c, 31);

    rel.blocos.forEach(function (b, k) {
      var r0 = 5 + 22 * k, cc = b.calc, i, c;
      var d0 = r0 + 5, tot = r0 + 12, dias = r0 + 13, folg = r0 + 14, dom = r0 + 15, div = r0 + 16, hora = r0 + 17, red = r0 + 19, sal = '$M$' + (r0 + 1);
      // título
      F.t(r0, 1, 46, 'BLOCO ' + b.n + ' – FUNCIONÁRIO(S) / GRUPO COM O MESMO HORÁRIO');
      for (c = 2; c <= 14; c++) F.e(r0, c, 40);
      F.m('A' + r0 + ':N' + r0);
      // identificação
      var r = r0 + 1;
      F.t(r, 1, 2, 'Funcionário(s)'); F.u(r, 2, 45, b.nomesTxt); F.e(r, 3, 42); F.e(r, 4, 42); F.e(r, 5, 42); F.e(r, 6, 43); F.m('B' + r + ':F' + r);
      F.t(r, 8, 2, 'Cargo/Função'); F.u(r, 9, 45, b.cargoTxt); F.e(r, 10, 42); F.e(r, 11, 43); F.m('I' + r + ':K' + r);
      F.t(r, 12, 2, 'Salário (R$)'); F.n(r, 13, 7, b.salario);
      // títulos das tabelas
      r = r0 + 3;
      F.t(r, 1, 44, 'JORNADA ATUAL'); for (c = 2; c <= 6; c++) F.e(r, c, 40); F.m('A' + r + ':F' + r);
      F.t(r, 8, 44, 'PROPOSTA 5x2'); for (c = 9; c <= 14; c++) F.e(r, c, 40); F.m('H' + r + ':N' + r);
      r = r0 + 4; F.alt(r, 28.05);
      ['Dia', 'Entrada', 'Saída p/ Intervalo', 'Retorno', 'Saída', 'Horas/Dia'].forEach(function (t, j) { F.t(r, 1 + j, 33, t); F.t(r, 8 + j, 33, t); });
      F.t(r, 14, 33, 'Verificação');
      // dias
      function horas(r, c0, dd) {
        F.n(r, c0, 9, dd.t ? dd.e : null); F.n(r, c0 + 1, 9, dd.t ? dd.si : null); F.n(r, c0 + 2, 9, dd.t ? dd.ri : null); F.n(r, c0 + 3, 9, dd.t ? dd.s : null);
        var a = col(c0), bb = col(c0 + 1), cc2 = col(c0 + 2), dd2 = col(c0 + 3);
        F.f(r, c0 + 4, 10, 'IF(ISNUMBER(' + a + r + '),IF(AND(ISNUMBER(' + bb + r + '),ISNUMBER(' + cc2 + r + ')),MOD(' + bb + r + '-' + a + r + ',1)+MOD(' + dd2 + r + '-' + cc2 + r + ',1),MOD(' + dd2 + r + '-' + a + r + ',1)),0)', dd.h);
      }
      for (i = 0; i < 7; i++) {
        r = d0 + i; var pr = d0 + (i + 6) % 7;
        F.t(r, 1, 8, DIAS_LONGO[i]); F.t(r, 8, 8, DIAS_LONGO[i]);
        horas(r, 2, cc.A[i]); horas(r, 9, cc.P[i]);
        var fN = 'IF(NOT(ISNUMBER(I' + r + ')),"FOLGA",IF(M' + r + '>IF(PARAMETROS!$B$17="SIM",PARAMETROS!$B$18,PARAMETROS!$B$10)/24+0.0001,IF(AND(PARAMETROS!$B$17<>"SIM",M' + r + '<=PARAMETROS!$B$18/24+0.0001),"DEPENDE DE ACORDO","ACIMA DO LIMITE DIÁRIO"),' +
          'IF(AND(M' + r + '>6/24+0.0001,IF(AND(ISNUMBER(J' + r + '),ISNUMBER(K' + r + ')),MOD(K' + r + '-J' + r + ',1),0)<PARAMETROS!$B$11/24-0.0001),"INTERVALO MENOR QUE 1h",' +
          'IF(AND(M' + r + '>4/24+0.0001,M' + r + '<=6/24+0.0001,IF(AND(ISNUMBER(J' + r + '),ISNUMBER(K' + r + ')),MOD(K' + r + '-J' + r + ',1),0)<PARAMETROS!$B$12/1440-0.0001),"INTERVALO MENOR QUE 15min",' +
          'IF(AND(ISNUMBER(I' + pr + '),ISNUMBER(L' + pr + ')),IF(MOD(I' + r + '-L' + pr + ',1)<PARAMETROS!$B$13/24-0.0001,"INTERJORNADA MENOR QUE 11h","OK"),"OK")))))';
        F.f(r, 14, 11, fN, cc.ver[i]);
      }
      // resumo
      function rot(r, txt, ate) {   // rótulo mesclado à esquerda (A:E) e à direita (H:L)
        F.t(r, 1, 41, txt); F.e(r, 2, 42); F.e(r, 3, 42); F.e(r, 4, 42); F.e(r, 5, 43); F.m('A' + r + ':E' + r);
        F.t(r, 8, 41, txt); F.e(r, 9, 42); F.e(r, 10, 42); F.e(r, 11, 42); F.e(r, 12, 43); F.m('H' + r + ':L' + r);
      }
      var dd = d0, df = d0 + 6;
      F.alt(tot, 26.4);
      rot(tot, 'Total semanal'); F.f(tot, 6, 12, 'SUM(F' + dd + ':F' + df + ')', cc.la.tot); F.f(tot, 13, 12, 'SUM(M' + dd + ':M' + df + ')', cc.lp.tot); F.t(tot, 14, 34, 'SITUAÇÃO DA PROPOSTA');
      rot(dias, 'Dias trabalhados'); F.f(dias, 6, 13, 'SUMPRODUCT(--ISNUMBER(B' + dd + ':B' + df + '))', cc.la.dias); F.f(dias, 13, 13, 'SUMPRODUCT(--ISNUMBER(I' + dd + ':I' + df + '))', cc.lp.dias);
      F.f(dias, 14, 14, 'IF(M' + tot + '=0,"",IF(AND(M' + tot + '*24<=PARAMETROS!$B$9+0.001,M' + folg + '>=PARAMETROS!$B$14,COUNTIF(N' + dd + ':N' + df + ',"OK")+COUNTIF(N' + dd + ':N' + df + ',"FOLGA")=7),"CONFORME","VERIFICAR"))', cc.sit.conf);
      rot(folg, 'Folgas na semana'); F.f(folg, 6, 13, '7-F' + dias, cc.la.folgas); F.f(folg, 13, 13, '7-M' + dias, cc.lp.folgas);
      F.f(folg, 14, 15, 'IF(M' + tot + '=0,"",IF(M' + tot + '*24<=PARAMETROS!$B$15+0.001,"Já atende 40h (2027)","Ajustar até 16/12/2027"))', cc.sit.meta);
      rot(dom, 'Domingo é folga?'); F.f(dom, 6, 16, 'IF(ISNUMBER(B' + df + '),"NÃO","SIM")', cc.la.dom); F.f(dom, 13, 16, 'IF(ISNUMBER(I' + df + '),"NÃO","SIM")', cc.lp.dom);
      F.f(dom, 14, 17, 'IF(M' + tot + '=0,"",IF(M' + folg + '<PARAMETROS!$B$14,"Menos de "&PARAMETROS!$B$14&" folgas",IF(M' + tot + '*24>PARAMETROS!$B$9+0.001,"Acima de "&PARAMETROS!$B$9&"h semanais","")))', cc.sit.alerta);
      rot(div, 'Divisor mensal (h)'); F.f(div, 6, 18, 'ROUND(F' + tot + '*24*PARAMETROS!$B$16,2)', cc.la.div); F.f(div, 13, 18, 'ROUND(M' + tot + '*24*PARAMETROS!$B$16,2)', cc.lp.div);
      rot(hora, 'Valor da hora (R$)'); F.f(hora, 6, 19, 'IF(OR(' + sal + '="",F' + div + '=0),"-",' + sal + '/F' + div + ')', cc.la.hora); F.f(hora, 13, 19, 'IF(OR(' + sal + '="",M' + div + '=0),"-",' + sal + '/M' + div + ')', cc.lp.hora);
      F.t(red, 1, 39, 'Redução semanal de horas (atual – proposta)'); for (c = 2; c <= 5; c++) F.e(red, c, 40); F.m('A' + red + ':E' + red);
      F.f(red, 6, 20, 'IF(F' + tot + '>M' + tot + ',F' + tot + '-M' + tot + ',0)', cc.reducao);
      F.t(red, 8, 39, 'Aumento do valor da hora (%)'); for (c = 9; c <= 12; c++) F.e(red, c, 40); F.m('H' + red + ':L' + red);
      F.f(red, 13, 21, 'IF(OR(ISTEXT(F' + hora + '),ISTEXT(M' + hora + ')),"-",M' + hora + '/F' + hora + '-1)', cc.aumento);
      if (b.nota) F.u(r0 + 20, 1, 4, b.nota);
      // formatação condicional e quebra de página
      cfs.push('<conditionalFormatting sqref="N' + d0 + ':N' + df + '"><cfRule type="expression" dxfId="47" priority="' + (++prio) + '"><formula>AND(N' + d0 + '&lt;&gt;"OK",N' + d0 + '&lt;&gt;"FOLGA")</formula></cfRule><cfRule type="expression" dxfId="46" priority="' + (++prio) + '"><formula>N' + d0 + '="OK"</formula></cfRule></conditionalFormatting>');
      cfs.push('<conditionalFormatting sqref="N' + dias + '"><cfRule type="expression" dxfId="45" priority="' + (++prio) + '"><formula>N' + dias + '="CONFORME"</formula></cfRule><cfRule type="expression" dxfId="44" priority="' + (++prio) + '"><formula>N' + dias + '="VERIFICAR"</formula></cfRule></conditionalFormatting>');
      breaks.push(r0 + 21);
      ni++;
    });
    var cols = larguras([[1, 1, 15], [2, 2, 10], [3, 3, 11], [4, 5, 10], [6, 6, 11], [7, 7, 3], [8, 8, 15], [9, 9, 10], [10, 10, 11], [11, 12, 10], [13, 13, 11], [14, 14, 24]]);
    var rb = breaks.length ? '<rowBreaks count="' + breaks.length + '" manualBreakCount="' + breaks.length + '">' + breaks.map(function (b) { return '<brk id="' + b + '" max="16383" man="1"/>'; }).join('') + '</rowBreaks>' : '';
    return cabecalhoSheet('FF08267B') + F.dim() +
      '<sheetViews><sheetView tabSelected="1" workbookViewId="0"><pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A5" sqref="A5"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="14.4"/>' +
      cols + F.dados() + F.mesclas() + cfs.join('') + pagina(true, rb + '<drawing r:id="rId1"/>') + '</worksheet>';
  }

  function revezamento(F, rel) {
    var p = rel.par, rv = rel.revez, n = p.semanas, nd = n * 7, N = rv.linhas.length, last = Math.max(7, 6 + N), cobR = last + 1;
    var cD0 = 3, cDn = 2 + nd, cW0 = cDn + 1, cDom = cW0 + n, cSit = cDom + 1, c, w, j;
    var rD = col(cD0) + '5', ultD = col(cDn);
    F.alt(1, 37.95); F.t(1, 1, 30, 'REVEZAMENTO DE FOLGAS 5x2 – ' + n + ' SEMANAS (empresas que funcionam 6 ou 7 dias)');
    F.f(2, 1, 2, '"Empresa: "&PARAMETROS!B3', 'Empresa: ' + usr(p.nome));
    F.t(3, 1, 2, 'Início da escala:'); F.f(3, 4, 5, 'PARAMETROS!B6', serial(p.inicio)); F.e(3, 5, 5); F.e(3, 6, 5); F.m('D3:F3'); F.t(3, 8, 4, 'Marque T = trabalho | F = folga | FER = feriado com a empresa fechada');
    F.alt(4, 4.95); for (c = 1; c <= cSit; c++) F.e(4, c, 31);
    F.t(5, 1, 35, 'Funcionário'); F.t(5, 2, 35, 'Cargo'); F.e(6, 1, 35); F.e(6, 2, 35);
    var nomes = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];
    for (j = 0; j < nd; j++) {
      var dt = rv.datas[j] || p.inicio;
      F.f(5, cD0 + j, 36, '$D$3+' + j, serial(dt) );
      F.f(6, cD0 + j, 37, 'CHOOSE(WEEKDAY(' + col(cD0 + j) + '5),"DOM","SEG","TER","QUA","QUI","SEX","SÁB")', nomes[dt.getDay()]);
    }
    for (w = 0; w < n; w++) { F.t(5, cW0 + w, 47, 'Folgas S' + (w + 1)); F.e(6, cW0 + w, 48); F.m(col(cW0 + w) + '5:' + col(cW0 + w) + '6'); }
    F.t(5, cDom, 47, 'Domingos de folga'); F.e(6, cDom, 48); F.m(col(cDom) + '5:' + col(cDom) + '6');
    F.t(5, cSit, 47, 'Situação'); F.e(6, cSit, 48); F.m(col(cSit) + '5:' + col(cSit) + '6');
    for (var i = 0; i < Math.max(N, 1); i++) {
      var r = 7 + i, l = rv.linhas[i];
      if (l) { F.u(r, 1, 3, l.nome); F.u(r, 2, 3, l.cargo); } else { F.e(r, 1, 3); F.e(r, 2, 3); }
      for (j = 0; j < nd; j++) F.t(r, cD0 + j, l ? 22 : 22, l ? l.cel[j] : '');
      for (w = 0; w < n; w++) {
        var rg = col(cD0 + w * 7) + r + ':' + col(cD0 + w * 7 + 6) + r;
        F.f(r, cW0 + w, 23, 'IF(COUNTA(' + rg + ')=0,"",COUNTIF(' + rg + ',"F"))', l ? l.sem[w] : '');
      }
      var tr = col(cD0) + r + ':' + ultD + r;
      F.f(r, cDom, 23, 'IF(COUNTA(' + tr + ')=0,"",SUMPRODUCT((WEEKDAY($' + col(cD0) + '$5:$' + ultD + '$5)=1)*(' + tr + '="F")))', l ? l.dom : '');
      F.f(r, cSit, 11, 'IF(COUNTA(' + tr + ')=0,"",IF(COUNTIF(' + tr + ',"T")+COUNTIF(' + tr + ',"F")+COUNTIF(' + tr + ',"FER")<' + nd + ',"INCOMPLETO",IF(AND(MIN(' + col(cW0) + r + ':' + col(cW0 + n - 1) + r + ')>=PARAMETROS!$B$14,' + col(cDom) + r + '>=1),"CONFORME","VERIFICAR")))', l ? l.sit : '');
    }
    F.t(cobR, 1, 24, 'Cobertura (pessoas trabalhando)'); F.e(cobR, 2, 25);
    for (j = 0; j < nd; j++) F.f(cobR, cD0 + j, 16, 'COUNTIF(' + col(cD0 + j) + '7:' + col(cD0 + j) + last + ',"T")', rv.contT[j]);
    F.t(cobR + 2, 1, 4, 'Regras: mínimo de 2 folgas em cada semana (EC 141/2026), uma preferencialmente no domingo.');
    F.t(cobR + 3, 1, 4, "Comércio: domingo de folga pelo menos 1 vez a cada 3 semanas (Lei 10.101/2000, art. 6º, parágrafo único) – a coluna 'Domingos de folga' ajuda a conferir; veja também a convenção coletiva.");
    F.t(cobR + 4, 1, 4, 'Uma linha por funcionário (T = trabalho, F = folga). O período de ' + n + ' semanas começa na data de início (segunda-feira); cada semana vai de segunda a domingo. Os horários de cada um estão na aba SIMULACAO 5x2.');
    var rng = col(cD0) + '7:' + ultD + last;
    var sitR = col(cSit) + '7:' + col(cSit) + last;
    var cf = '<conditionalFormatting sqref="' + rng + '"><cfRule type="expression" dxfId="3" priority="1"><formula>' + col(cD0) + '7="F"</formula></cfRule></conditionalFormatting>' +
      '<conditionalFormatting sqref="' + sitR + '"><cfRule type="expression" dxfId="1" priority="2"><formula>' + col(cSit) + '7="CONFORME"</formula></cfRule><cfRule type="expression" dxfId="0" priority="3"><formula>OR(' + col(cSit) + '7="VERIFICAR",' + col(cSit) + '7="INCOMPLETO")</formula></cfRule></conditionalFormatting>';
    var dv = '<dataValidations count="1"><dataValidation type="list" allowBlank="1" sqref="' + rng + '"><formula1>"T,F,FER"</formula1></dataValidation></dataValidations>';
    var wr = col(cW0) + '7:' + col(cW0 + n - 1) + last;
    var ext = '<extLst><ext uri="{78C0D931-6437-407d-A8EE-F0AAD7539E65}" xmlns:x14="http://schemas.microsoft.com/office/spreadsheetml/2009/9/main"><x14:conditionalFormattings><x14:conditionalFormatting xmlns:xm="http://schemas.microsoft.com/office/excel/2006/main"><x14:cfRule type="expression" priority="4" id="{00000000-000E-0000-0300-000004000000}"><xm:f>AND(' + col(cW0) + '7&lt;&gt;"",' + col(cW0) + '7&lt;PARAMETROS!$B$14)</xm:f><x14:dxf><fill><patternFill patternType="solid"><fgColor rgb="FFF8CBAD"/></patternFill></fill></x14:dxf></x14:cfRule><xm:sqref>' + wr + '</xm:sqref></x14:conditionalFormatting></x14:conditionalFormattings></ext></extLst>';
    var cols = larguras([[1, 1, 26], [2, 2, 16], [3, cDn, 5.21875], [cW0, cDom, 10], [cSit, cSit, 14]]);
    return cabecalhoSheet('FF08267B') + F.dim() +
      '<sheetViews><sheetView workbookViewId="0"><pane xSplit="2" ySplit="6" topLeftCell="C7" activePane="bottomRight" state="frozen"/><selection pane="topRight"/><selection pane="bottomLeft"/><selection pane="bottomRight"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="14.4"/>' +
      cols + F.dados() + F.mesclas() + cf + dv + pagina(true, '<drawing r:id="rId1"/>' + ext) + '</worksheet>';
  }

  function funcionarios(F, rel) {
    var p = rel.par, N = rel.funcs.length;
    F.alt(1, 37.95); F.t(1, 1, 30, 'FUNCIONÁRIOS – QUADRO DE HORÁRIO DE TRABALHO');
    F.f(2, 1, 2, '"Empresa: "&PARAMETROS!B3&"   |   CNPJ: "&PARAMETROS!B4', 'Empresa: ' + usr(p.nome) + '   |   CNPJ: ' + usr(p.cnpj));
    F.t(3, 1, 2, 'Gerado pelo sistema Escala Mais+. Jornada atual e proposta de cada funcionário: um bloco por funcionário ou grupo na aba SIMULACAO 5x2. Preencha a admissão, se quiser.');
    F.alt(5, 26.4);
    ['Código', 'Nome', 'Cargo', 'Admissão', 'Salário (R$)', 'Horas/mês', 'Bloco'].forEach(function (t, j) { F.t(5, 1 + j, 33, t); });
    rel.funcs.forEach(function (f, i) {
      var r = 6 + i;
      F.n(r, 1, 8, f.cod); F.u(r, 2, 8, f.nome); F.u(r, 3, 8, f.cargo); F.e(r, 4, 8); F.n(r, 5, 38, f.salario); F.n(r, 6, 8, f.horasMes); F.n(r, 7, 8, f.bloco);
    });
    var last = Math.max(6, 5 + N);
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="' + NS + '" xmlns:r="' + NSR + '"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' + F.dim() +
      '<sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane ySplit="5" topLeftCell="A6" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="14.4"/>' +
      larguras([[1, 1, 9], [2, 2, 42], [3, 3, 28], [4, 4, 12], [5, 5, 14], [6, 6, 12], [7, 7, 8]]) + F.dados() + '<autoFilter ref="A5:G' + last + '"/>' +
      '<pageMargins left="0.5" right="0.5" top="0.75" bottom="0.75" header="0.3" footer="0.3"/><pageSetup paperSize="9" fitToHeight="0" orientation="landscape"/></worksheet>';
  }

  // aba DOMINIO: o Domínio não importa planilha (cadastro manual) — quadro de horários + quadro por funcionário
  function dominio(F, rel, isolada) {
    var p = rel.par, dm = rel.dominio, c, i, r;
    F.alt(1, 37.95); F.t(1, 1, 30, 'JORNADAS PARA A CONTABILIDADE');
    F.u(2, 1, 2, 'Empresa: ' + p.nome + '   |   CNPJ: ' + p.cnpj + '   |   Limite semanal da fase: ' + p.horas + 'h');
    F.t(3, 1, 4, 'Resumo das jornadas para a contabilidade: os horários usados (quadro 1) e o horário de cada funcionário em cada dia (quadro 2).');
    F.alt(4, 4.95); for (c = 1; c <= 13; c++) F.e(4, c, 31);
    F.t(5, 1, 46, '1. HORÁRIOS A CADASTRAR'); for (c = 2; c <= 13; c++) F.e(5, c, 40); F.m('A5:M5');
    F.alt(6, 28.05);
    ['Código', 'Entrada', 'Saída p/ intervalo', 'Retorno', 'Saída', 'Horas/dia'].forEach(function (t, j) { F.t(6, 1 + j, 33, t); });
    F.t(6, 7, 33, 'Onde é usado'); for (c = 8; c <= 13; c++) F.e(6, c, 33); F.m('G6:M6');
    r = 7;
    dm.horarios.forEach(function (h) {
      var t = h.t;
      F.t(r, 1, 23, h.cod); F.n(r, 2, 50, fracMin(t.e)); F.n(r, 3, 50, typeof t.si === 'number' ? fracMin(t.si) : null); F.n(r, 4, 50, typeof t.ri === 'number' ? fracMin(t.ri) : null); F.n(r, 5, 50, fracMin(t.s));
      F.f(r, 6, 10, 'IF(ISNUMBER(B' + r + '),IF(AND(ISNUMBER(C' + r + '),ISNUMBER(D' + r + ')),MOD(C' + r + '-B' + r + ',1)+MOD(E' + r + '-D' + r + ',1),MOD(E' + r + '-B' + r + ',1)),0)', h.d.h);
      F.t(r, 7, 49, h.onde); for (c = 8; c <= 13; c++) F.e(r, c, 49); F.m('G' + r + ':M' + r);
      r++;
    });
    if (!dm.horarios.length) { F.t(r, 1, 49, 'Nenhum horário (sem funcionários).'); F.m('A' + r + ':M' + r); for (c = 2; c <= 13; c++) F.e(r, c, 49); r++; }
    r++;
    F.t(r, 1, 46, '2. FUNCIONÁRIOS'); for (c = 2; c <= 13; c++) F.e(r, c, 40); F.m('A' + r + ':M' + r);
    var rh = ++r; F.alt(rh, 28.05);
    ['Nome', 'Cargo', 'Turno', 'Jornada semanal', 'Horas/mês'].forEach(function (t, j) { F.t(rh, 1 + j, 33, t); });
    DIAS_CAP.forEach(function (t, j) { F.t(rh, 6 + j, 33, t); });
    F.t(rh, 13, 33, 'Folgas');
    var r1 = rh + 1;
    r = r1;
    dm.funcs.forEach(function (f) {
      F.u(r, 1, 8, f.nome); F.u(r, 2, 8, f.cargo); F.u(r, 3, 23, f.turno); F.t(r, 4, 23, f.jornada != null ? durTxt(f.jornada) : ''); F.n(r, 5, 23, f.horasMes);
      f.dias.forEach(function (t, j) { F.t(r, 6 + j, 23, t); });
      F.t(r, 13, 49, f.folgas);
      r++;
    });
    var r2 = Math.max(r1, r - 1);
    var cf = '<conditionalFormatting sqref="F' + r1 + ':L' + r2 + '"><cfRule type="expression" dxfId="3" priority="1"><formula>F' + r1 + '="Folga"</formula></cfRule></conditionalFormatting>';
    return cabecalhoSheet('FF08267B') + F.dim() +
      '<sheetViews><sheetView workbookViewId="0"><pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="14.4"/>' +
      larguras([[1, 1, 28], [2, 2, 22], [3, 3, 13], [4, 5, 12], [6, 6, 10.5], [7, 12, 9], [13, 13, 46]]) + F.dados() + F.mesclas() + cf + pagina(true, '<drawing r:id="rId1"/>') + '</worksheet>';
  }

  function conferencia(F, rel) {
    var p = rel.par, cf = rel.conf, r = 6;
    F.alt(1, 37.95); F.t(1, 1, 30, 'CONFERÊNCIA – PENDÊNCIAS DA ESCALA');
    F.u(2, 1, 2, 'Empresa: ' + p.nome + '   |   CNPJ: ' + p.cnpj);
    F.t(3, 1, 4, 'Situação: ' + (rel.ok ? 'Conforme' : 'Com pendências') + '. Pendências apontadas pelo sistema, com a base legal.');
    F.alt(5, 26.4);
    ['Quadro', 'Funcionário', 'Pendência', 'Base legal'].forEach(function (t, j) { F.t(5, 1 + j, 33, t); });
    function lin(q, nome, txt, base, s) { F.t(r, 1, s, q); F.u(r, 2, s, nome); F.u(r, 3, s, txt); F.u(r, 4, s, base); r++; }
    if (cf.atencao) lin('Atenção', 'Equipe', cf.atencao.texto.trim(), cf.atencao.base, 49);
    cf.avisos.forEach(function (it) { lin('Atenção', it.nome, it.texto, it.base, 49); });
    cf.corrigir.forEach(function (it) { lin('A corrigir', it.nome, it.texto, it.base, 51); });
    cf.obs.forEach(function (it) { lin('Observações', it.nome, it.texto, it.base, 49); });
    if (r === 6) lin('', '', 'Nenhuma pendência.', '', 49);
    return cabecalhoSheet('FF8AE57C') + F.dim() +
      '<sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane ySplit="5" topLeftCell="A6" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="14.4"/>' +
      larguras([[1, 1, 16], [2, 2, 28], [3, 3, 78], [4, 4, 36]]) + F.dados() + pagina(true, '<drawing r:id="rId1"/>') + '</worksheet>';
  }

  /* ---------- pacote ---------- */
  function desenho(colIni, off) {
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><xdr:oneCellAnchor><xdr:from><xdr:col>' + colIni + '</xdr:col><xdr:colOff>' + off + '</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>38100</xdr:rowOff></xdr:from><xdr:ext cx="1809750" cy="400050"/>' +
      '<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="Logo Chagas" descr="Chagas Assessoria Contábil"/><xdr:cNvPicPr/></xdr:nvPicPr><xdr:blipFill><a:blip xmlns:r="' + NSR + '" r:embed="rId1" cstate="print"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>';
  }
  function relsXml(lista) {
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      lista.map(function (a) { return '<Relationship Id="' + a[0] + '" Type="' + REL + a[1] + '" Target="' + a[2] + '"/>'; }).join('') + '</Relationships>';
  }

  function gerar(rel, opts) {
    opts = opts || {};
    var Mo = E.relatorioModelo;
    if (!Mo) return Promise.reject(new Error('Modelo do relatório não carregado'));
    var sst = new Sst(), abas = [], n = rel.par.semanas;
    function add(nome, fn, logo, extra) { abas.push({ nome: nome, xml: fn(new Folha(sst), rel), logo: logo, extra: extra || null }); }
    if (opts.soDominio) {
      add('CONTABILIDADE', function (F, r) { return dominio(F, r, true); }, [8, 0]);
    } else {
      add('LEIA-ME', leiaMe, [0, 0]);
      add('PARAMETROS', parametros, [2, 2190750], 'comentario');
      add('SIMULACAO 5x2', simulacao, [11, 809625]);
      add('REVEZAMENTO', revezamento, [7 * n + 4, 381000]);
      add('FUNCIONARIOS', funcionarios, null);
      add('CONTABILIDADE', function (F, r) { return dominio(F, r, false); }, [8, 0]);
      add('CONFERENCIA', conferencia, [3, 0]);
    }
    var arq = [], ct = [], wbRels = [], sheets = [], dn = 0, def = '';
    ct.push('<Default Extension="png" ContentType="image/png"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="vml" ContentType="application/vnd.openxmlformats-officedocument.vmlDrawing"/><Default Extension="xml" ContentType="application/xml"/>');
    ct.push('<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>');
    abas.forEach(function (a, i) {
      var k = i + 1, srel = [];
      arq.push({ n: 'xl/worksheets/sheet' + k + '.xml', d: a.xml });
      ct.push('<Override PartName="/xl/worksheets/sheet' + k + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>');
      wbRels.push(['rId' + k, 'worksheet', 'worksheets/sheet' + k + '.xml']);
      sheets.push('<sheet name="' + x(a.nome) + '" sheetId="' + k + '" r:id="rId' + k + '"/>');
      if (a.logo) {
        dn++;
        arq.push({ n: 'xl/drawings/drawing' + dn + '.xml', d: desenho(a.logo[0], a.logo[1]) });
        arq.push({ n: 'xl/drawings/_rels/drawing' + dn + '.xml.rels', d: relsXml([['rId1', 'image', '../media/image1.png']]) });
        ct.push('<Override PartName="/xl/drawings/drawing' + dn + '.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>');
        srel.push(['rId1', 'drawing', '../drawings/drawing' + dn + '.xml']);
      }
      if (a.extra === 'comentario') {
        srel.push(['rId2', 'vmlDrawing', '../drawings/vmlDrawing1.vml'], ['rId3', 'comments', '../comments1.xml']);
        arq.push({ n: 'xl/drawings/vmlDrawing1.vml', d: Mo.vml });
        arq.push({ n: 'xl/comments1.xml', d: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<comments xmlns="' + NS + '"><authors><author>Escala Mais+</author></authors><commentList><comment ref="B9" authorId="0"><text><r><rPr><sz val="9"/><rFont val="Tahoma"/></rPr><t>Escolha a fase: 44h (até 15/12/2026), 42h (de 16/12/2026 a 15/12/2027), 40h (a partir de 16/12/2027). Fonte: art. 6º EC 141/2026.</t></r></text></comment></commentList></comments>' });
        ct.push('<Override PartName="/xl/comments1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.comments+xml"/>');
      }
      if (srel.length) arq.push({ n: 'xl/worksheets/_rels/sheet' + k + '.xml.rels', d: relsXml(srel) });
      if (a.nome === 'FUNCIONARIOS') def = '<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="' + i + '" hidden="1">FUNCIONARIOS!$A$5:$G$' + Math.max(6, 5 + rel.funcs.length) + '</definedName></definedNames>';
    });
    var nS = abas.length;
    wbRels.push(['rId' + (nS + 1), 'theme', 'theme/theme1.xml'], ['rId' + (nS + 2), 'styles', 'styles.xml'], ['rId' + (nS + 3), 'sharedStrings', 'sharedStrings.xml']);
    ct.push('<Override PartName="/xl/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>');
    var ativa = opts.soDominio ? 0 : 2;
    var wb = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="' + NS + '" xmlns:r="' + NSR + '"><workbookPr/><bookViews><workbookView xWindow="-108" yWindow="-108" windowWidth="23256" windowHeight="12456" activeTab="' + ativa + '"/></bookViews><sheets>' + sheets.join('') + '</sheets>' + def + '<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>';
    var lista = [
      { n: '[Content_Types].xml', d: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' + ct.join('') + '</Types>' },
      { n: '_rels/.rels', d: relsXml([['rId1', 'officeDocument', 'xl/workbook.xml']]) },
      { n: 'xl/workbook.xml', d: wb },
      { n: 'xl/_rels/workbook.xml.rels', d: relsXml(wbRels) },
      { n: 'xl/styles.xml', d: Mo.estilos },
      { n: 'xl/theme/theme1.xml', d: Mo.tema },
      { n: 'xl/sharedStrings.xml', d: sst.xml() },
      { n: 'xl/media/image1.png', d: b64(Mo.logo) }
    ].concat(arq);
    return zipar(lista);
  }

  E.relatorioXlsx = { gerar: gerar, _crc32: crc32 };
})();
