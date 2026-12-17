/* Escala.importar — leitura do relatório da equipe (xlsx/xls/ods/csv/txt/html/pdf), de qualquer sistema */
(function () {
  'use strict';
  var E = window.Escala = window.Escala || {};

  // bibliotecas embutidas no projeto (lista fixa; nunca uma URL qualquer, nunca internet)
  var LIB = {
    xlsx: 'vendor/xlsx.full.min.js',
    pdf: 'vendor/pdf.min.js',
    pdfw: 'vendor/pdf.worker.min.js'
  };
  var MAX_LINHAS_BRUTO = 2000;   // linhas devolvidas em bruto.abas[].matriz
  var MAX_CEL = 500, CFG = { espera: 15000 };
  function lim() {
    var l = (E.seguranca && E.seguranca.limites) || {};
    return {
      linhas: l.linhas || 5000, colunas: l.colunas || 80, funcionarios: l.funcionarios || 300,
      arquivoMB: l.arquivoMB || 15, nome: l.nome || 80, texto: l.texto || 60
    };
  }
  // texto seguro: usa Escala.seguranca.texto quando existe; senão limpeza mínima equivalente
  function T(v, max) {
    if (E.seguranca && E.seguranca.texto) return E.seguranca.texto(v, max);
    var s = v == null ? '' : String(v);
    s = s.replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g, '').replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim();
    return max ? s.slice(0, max) : s;
  }

  var cacheLib = {};
  function carregar(nome) {
    var url = LIB[nome];
    if (!url) return Promise.reject(new Error('Biblioteca desconhecida'));
    if ((nome === 'xlsx' && window.XLSX) || (nome === 'pdf' && window.pdfjsLib) || (nome === 'pdfw' && window.pdfjsWorker)) return Promise.resolve();
    if (cacheLib[nome]) return cacheLib[nome];
    cacheLib[nome] = new Promise(function (ok, err) {
      var sc = document.createElement('script');
      sc.src = url; sc.async = true;
      sc.onload = function () { ok(); };
      sc.onerror = function () { sc.remove(); delete cacheLib[nome]; err(new Error('Não consegui carregar o leitor deste tipo de arquivo')); };
      document.head.appendChild(sc);
    });
    return cacheLib[nome];
  }

  var CAMPOS = [
    { id: 'nome', rotulo: 'Nome' }, { id: 'cargo', rotulo: 'Cargo' }, { id: 'grupo', rotulo: 'Setor' },
    { id: 'salario', rotulo: 'Salário' }, { id: 'sexo', rotulo: 'Sexo' }, { id: 'nascimento', rotulo: 'Nascimento' },
    { id: 'horas', rotulo: 'Horas' }, { id: 'horario', rotulo: 'Horário' }
  ];

  /* ---------- utilidades de texto ---------- */
  function txt(c) {
    if (c == null) return '';
    if (c instanceof Date) {
      if (isNaN(c.getTime())) return '';
      return c.getFullYear() + '-' + ('0' + (c.getMonth() + 1)).slice(-2) + '-' + ('0' + c.getDate()).slice(-2);
    }
    return String(c).replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g, '').replace(/\u00a0/g, ' ').trim();
  }
  function sem(s) { return txt(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
  function norm(s) { return sem(s).replace(/[^a-z0-9]+/g, ' ').trim(); }
  // minúsculas sem acento preservando o comprimento (para achar posições no texto original)
  function fold(s) {
    return String(s).split('').map(function (ch) { return ch.normalize('NFD').charAt(0); }).join('').toLowerCase();
  }
  function vazia(r) { for (var i = 0; i < r.length; i++) if (txt(r[i]) !== '') return false; return true; }
  function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  var MIN = { da: 1, de: 1, do: 1, dos: 1, das: 1, e: 1 };
  function bonito(s) {
    s = txt(s).replace(/\s+/g, ' ');
    if (!s) return s;
    if (s !== s.toUpperCase() && s !== s.toLowerCase()) return s;
    if (s === s.toLowerCase() && !RE_NOME.test(s)) return s;
    return s.toLowerCase().split(' ').map(function (w, i) {
      if (i > 0 && MIN[w]) return w;
      return w.replace(/(^|[-'’\/(])([a-zà-ÿ])/g, function (_, a, b) { return a + b.toUpperCase(); });
    }).join(' ');
  }

  // cargo/setor: tudo minúsculo ganha só a 1ª maiúscula; MAIÚSCULAS viram Title Case
  function bonitoTexto(s) {
    s = txt(s).replace(/\s+/g, ' ');
    if (s && s === s.toLowerCase() && s !== s.toUpperCase()) return s.charAt(0).toUpperCase() + s.slice(1);
    return bonito(s);
  }
  var LET = 'A-Za-zÀ-ÖØ-öø-ÿ';
  var RE_NOME = new RegExp('^[' + LET + "][" + LET + "'’.,\\- ]*$");
  var RE_ALNUM = new RegExp('[0-9' + LET + ']');
  var RE_NAOLETRA = new RegExp('[^' + LET + ']', 'g');
  function nomeValido(s, minPalavras) {
    s = txt(s);
    if (!s || !RE_NOME.test(s)) return false;
    if (s.replace(RE_NAOLETRA, '').length < 2) return false;
    var pal = s.replace(/[.,]/g, ' ').split(/\s+/).filter(function (p) { return p.replace(RE_NAOLETRA, '').length >= 1; });
    return pal.length >= (minPalavras || 1);
  }
  // nome aceito quando a coluna foi apontada (por título ou pelo usuário): qualquer texto que não seja lixo
  function nomeFrouxo(s) {
    s = txt(s);
    if (!s || s.length > 200) return false;
    if (!new RegExp('[' + LET + ']').test(s)) return false;
    if (/^[\d.\-\/\s,:]+$/.test(s) || s.indexOf('@') >= 0) return false;
    if (parseData(s)) return false;
    return true;
  }

  /* ---------- detector de "isto não é nome de pessoa" ---------- */
  var MESES_DET = 'janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez';
  var RE_DATA1 = /(^|[^\d])\d{1,2}[\/.]\d{1,2}([\/.]\d{2,4})?($|[^\d])/;
  var RE_DATA2 = /(^|[^\d])\d{4}-\d{2}-\d{2}($|[^\d])/;
  var RE_DATA3 = new RegExp('(^|[^\\d])\\d{1,2} de (' + MESES_DET + ')($|[^a-z])');
  var RE_DATA4 = new RegExp('(^|[^a-z])(' + MESES_DET + ')[\\/.\\- ]\\d{2,4}($|[^\\d])');
  var RE_HORA = /(^|[^\d])(\d{1,2}:\d{2}|\d{1,2} ?h( ?\d{2}( ?min)?)?|\d{1,3} ?(horas?|hrs?|hs))($|[^a-z\d])/;
  var DIAS_DET = { seg: 1, segunda: 1, ter: 1, terca: 1, qua: 1, quarta: 1, qui: 1, quinta: 1, sex: 1, sexta: 1, sab: 1, sabado: 1, dom: 1, domingo: 1, feira: 1 };
  var MES_SET = {}; MESES_DET.split('|').forEach(function (x) { MES_SET[x] = 1; });
  delete MES_SET.marco;   // 'Marco' é nome; só 'março' com acento é mês
  var LIGA_DET = { s: 1, de: 1, da: 1, do: 1, das: 1, dos: 1, e: 1, a: 1, o: 1, ate: 1, para: 1, por: 1, em: 1, ao: 1, na: 1, no: 1 };
  var FORTES_DET = {};
  ('total subtotal pagina pag cnpj cpf empresa razao relatorio emitido emissao assinatura observacao observacoes sistema listagem folha funcionarios colaboradores empregados totais resumo legenda').split(' ').forEach(function (w) { FORTES_DET[w] = 1; });
  var ROTULOS_DET = {};
  ('total subtotal pagina pag cnpj cpf empresa razao social funcionario funcionarios colaborador colaboradores empregado empregados nome completo cargo funcao setor departamento salario admissao horario entrada saida intervalo almoco retorno folga folgas jornada escala turno periodo assinatura observacao observacoes data dia semana mes relatorio emitido emissao sistema rg matricula codigo cod sexo nascimento ltda me epp eireli dsr repouso feriado trabalho lista listagem relacao quadro horas hora').split(' ').forEach(function (w) { ROTULOS_DET[w] = 1; });
  // palavras que só aparecem em escala/relatório (verbos de folga, títulos de coluna de horário...) e nunca em nome de pessoa
  var ESCALA_DET = {};
  ('folga folgas folgam folgando trabalha trabalham trabalhando juntas juntos revezamento revezamentos escala escalas plantao plantoes quinzenal turno turnos cobertura rodizio fechado fechada aberto aberta descanso').split(' ').forEach(function (w) { ESCALA_DET[w] = 1; });
  // palavras de razão social / nome fantasia: o nome da empresa no alto do documento não é pessoa
  var EMPRESA_DET = {};
  ('joias joalheria otica oticas supermercado supermercados mercearia loja lojas comercio industria distribuidora distribuidoras baterias posto farmacia drogaria restaurante lanchonete padaria clinica laboratorio engenharia construtora transportadora autopecas oficina pousada confeccoes magazine atacado atacadista variedades calcados modas').split(' ').forEach(function (w) { EMPRESA_DET[w] = 1; });
  function n0q(t) { return String(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim(); }
  var SOCIETARIO_DET = { ltda: 1, eireli: 1, epp: 1, me: 1 };   // 'FIA LTDA' é empresa; 'Carlos Lima Ltda' (MEI) pode ser gente
  var APELIDO_DET = { padaria: 1, mercearia: 1, farmacia: 1, drogaria: 1, oficina: 1, mercado: 1, loja: 1 };   // 'Tonho da Padaria'
  function nomeSuspeito(texto) {
    var s0 = txt(texto), s = txt(limpaCodigo(s0));
    if (!s) return 'curto';
    if (s.length > 80 || s.split(/\s+/).length > 8) return 'longo';
    var n = s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''), temMarco = /março/i.test(s);
    var tokens = n.split(/[^a-z0-9]+/).filter(Boolean), i, soDia = tokens.length > 0, achouDia = false;
    if (/^\d{1,3}\s+(vendedor\w*|pessoas?|funcionari\w*|colaborador\w*|atendente\w*|caixas?|operador\w*|auxiliar\w*|equipe)$/.test(n0q(s0))) return 'numero';   // '4 vendedoras' (quantidade de gente, não gente)
    for (i = 0; i < tokens.length; i++) if (ESCALA_DET[tokens[i]]) return 'titulo';
    for (i = 0; i < tokens.length; i++) {
      if (EMPRESA_DET[tokens[i]] && !(i > 0 && /^(da|do)$/.test(tokens[i - 1]) && APELIDO_DET[tokens[i]])) return 'titulo';
      if (SOCIETARIO_DET[tokens[i]] && tokens.length > 1 && s === s.toUpperCase()) return 'titulo';
    }
    // títulos de coluna de horário: 'Saída p/ Intervalo', 'Retorno', 'Entrada', 'Horas/Dia', 'Verificação'
    if (/(^| )(saida p|saida para|retorno|entrada|horas dia|horas por dia|verificacao|intervalo)( |$)/.test(tokens.join(' '))) return 'titulo';
    // limpaCodigo come o 8 de '8h24' e o 44 de '44h': data e hora também se testam no texto original
    var n0 = s0.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    if (n0 !== n && RE_HORA.test(n0)) return 'hora';
    // data
    if (RE_DATA1.test(n) || RE_DATA2.test(n) || RE_DATA3.test(n) || RE_DATA4.test(n)) return 'data';
    for (i = 0; i < tokens.length; i++) {
      var t = tokens[i];
      if (DIAS_DET[t] || MES_SET[t] || (t === 'marco' && temMarco)) achouDia = true;
      else if (!LIGA_DET[t]) { soDia = false; break; }
    }
    if (soDia && achouDia) return 'data';
    if (RE_HORA.test(n)) return 'hora';
    // título / rótulo
    if (s.indexOf('@') >= 0) return 'titulo';
    if (/:\s*$/.test(s) || /^[^:]{1,40}:\s*\S/.test(s)) return 'titulo';
    var util = tokens.filter(function (x) { return !LIGA_DET[x] && !/^\d+$/.test(x); });
    if (tokens.length && FORTES_DET[tokens[0]]) return 'titulo';
    if (util.length && util.every(function (x) { return ROTULOS_DET[x] || DIAS_DET[x] || MES_SET[x]; })) return 'titulo';
    // número: 2+ dígitos (CPF, CNPJ, valor) ou R$
    var dig = n.replace(/\D/g, '');
    if (dig.length >= 2 || /r\$/.test(n)) return 'numero';
    var letras = s.match(new RegExp('[' + LET + ']', 'g'));
    if (!letras || letras.length < 2) return 'curto';
    return '';
  }
  /* horário lido da lista que não parece jornada de gente: '' (plausível) | 'ordem' | 'longo' | 'curto' | 'intervalo' */
  function horarioSuspeito(t) {
    if (!t || typeof t !== 'object') return '';
    var e = t.e, s = t.s, si = t.si, ri = t.ri, tem = si != null || ri != null;
    function int(x) { return typeof x === 'number' && isFinite(x) && Math.floor(x) === x; }
    if (!int(e) || !int(s) || e < 0 || e > 1439 || s <= e) return 'ordem';
    if (tem) {
      if (!int(si) || !int(ri) || si <= e || ri <= si || ri >= s) return 'ordem';
    }
    var iv = tem ? ri - si : 0, trab = s - e - iv;
    if (tem && (iv < 10 || iv > 300)) return 'intervalo';
    if (trab > 600 || s - e > 840) return 'longo';
    if (trab < 60) return 'curto';
    return '';
  }
  // tira código/matrícula/CBO embutido: '000123 - MARIA', '5211-10 - Vendedor', 'MARIA (123)'
  function limpaCodigo(s) {
    s = txt(s);
    s = s.replace(new RegExp('^\\s*\\d[\\d.\\-\\/]*\\s*[-–:)]?\\s*(?=[' + LET + '])'), '');
    s = s.replace(/\s*[(\[]\s*[\d.\-\/]+\s*[)\]]\s*$/, '');
    return s.trim();
  }

  /* ---------- valores ---------- */
  function dinheiro(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : null;
    var s = String(v).trim().replace(/^['’`]+/, '').replace(/\s*cr$/i, '').replace(/R\$|\s| /gi, '');
    if (!/^[\d.,]+$/.test(s)) return null;
    var lc = s.lastIndexOf(','), lp = s.lastIndexOf('.');
    if (lc >= 0 && lp >= 0) {
      if (lc > lp) s = s.replace(/\./g, '').replace(',', '.');
      else s = s.replace(/,/g, '');
    } else if (lc >= 0) {
      if (/^\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, '');
      else s = s.replace(/,(?=.*,)/g, '').replace(',', '.');
    } else if (lp >= 0) {
      if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
      else s = s.replace(/\.(?=.*\.)/g, '');
    }
    var n = parseFloat(s);
    return isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
  }
  function salarioValido(v) { return v != null && v >= 100 && v <= 200000 ? v : null; }

  function sexo(v) {
    var s = sem(v);
    if (!s) return null;
    if (/^(f|mulher|femea)/.test(s)) return true;
    if (/^(m|h$|homem)/.test(s)) return false;
    return null;
  }

  var MESES = { jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12, feb: 2, apr: 4, may: 5, aug: 8, sep: 9, oct: 10, dec: 12 };
  function parseData(v) {
    if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
    if (typeof v === 'number') {
      if (v >= 10000 && v < 60000) return new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000 + 12 * 3600000);
      return null;
    }
    var s = txt(v), m;
    if (!s) return null;
    if (/^\d{5}$/.test(s)) return parseData(parseInt(s, 10));
    if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s))) return mk(+m[1], +m[2], +m[3]);
    if ((m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/.exec(s))) {
      var y = +m[3];
      if (m[3].length === 2) y = y > (new Date().getFullYear() % 100) ? 1900 + y : 2000 + y;
      return mk(y, +m[2], +m[1]);
    }
    if ((m = /^(\d{1,2})[\/.\- ]+([a-z]{3,9})\.?[\/.\- ]+(\d{2,4})/.exec(sem(s)))) {
      var mo = MESES[m[2].slice(0, 3)];
      if (mo) {
        var y2 = +m[3];
        if (m[3].length === 2) y2 = y2 > (new Date().getFullYear() % 100) ? 1900 + y2 : 2000 + y2;
        return mk(y2, mo, +m[1]);
      }
    }
    return null;
    function mk(y, mo, d) {
      if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1900) return null;
      return new Date(y, mo - 1, d, 12);
    }
  }
  function menorDeIdade(v) {
    var d = parseData(v);
    if (!d) return null;
    var y, mo, dia;
    if (typeof v === 'number' || /^\d{5}$/.test(txt(v))) { y = d.getUTCFullYear(); mo = d.getUTCMonth(); dia = d.getUTCDate(); }
    else { y = d.getFullYear(); mo = d.getMonth(); dia = d.getDate(); }
    var h = new Date();
    var idade = h.getFullYear() - y;
    if (h.getMonth() < mo || (h.getMonth() === mo && h.getDate() < dia)) idade--;
    if (idade < 0 || idade > 110) return null;
    return idade < 18;
  }

  var MAPA_HORAS = { 220: 44, 210: 42, 200: 40, 180: 36, 150: 30 };
  function normHoras(v) {
    if (!(v > 0)) return null;
    if (v > 60) v = MAPA_HORAS[Math.round(v)] || Math.round(v / 5 * 10) / 10;
    return v > 12 && v <= 60 ? v : null;   // até 12 = jornada diária: ignora
  }
  function horas(c) {
    var m = /\d+(?:[.,]\d+)?/.exec(txt(c));
    if (!m) return null;
    return normHoras(parseFloat(m[0].replace(',', '.')));
  }

  // horários: '08:00', '8h', '8h30', '08h00min', '0800-1200/1400-1800'
  function temposDe(s) {
    s = txt(s);
    var mm = /^\D*(\d{1,2})\s*[-–]\s*(\d{1,2})\s*(?:[\/ ]\s*(\d{1,2})\s*[-–]\s*(\d{1,2}))?\D*$/.exec(s);
    if (mm && !/[:hH]/.test(s)) {
      var vv = mm.slice(1).filter(function (x) { return x != null; }).map(function (x) { return +x * 60; });
      if (vv.every(function (x) { return x <= 1440; })) return vv;
    }
    var re = /(\d{1,2})\s*(?:[:hH]\s*(\d{2})(?:\s*min)?|[hH](?![a-zA-Z0-9]))/g, m, v = [];
    while ((m = re.exec(s))) {
      var h = +m[1], mi = m[2] != null ? +m[2] : 0;
      if (h > 24 || mi > 59) continue;
      v.push(h * 60 + mi);
    }
    if (v.length === 2 || v.length === 4) return v;
    var re2 = /(?:^|[^\d:.,])([01]\d|2[0-4])([0-5]\d)(?!\d)/g;
    var w = [];
    while ((m = re2.exec(s))) w.push(+m[1] * 60 + +m[2]);
    return (w.length === 2 || w.length === 4) ? w : v;
  }
  function montaTurno(v) {
    if (v.length !== 2 && v.length !== 4) return null;
    v = v.slice();
    for (var i = 1; i < v.length; i++) while (v[i] < v[i - 1]) v[i] += 1440;
    if (v.length === 2) return { e: v[0], si: null, ri: null, s: v[1] };
    return { e: v[0], si: v[1], ri: v[2], s: v[3] };
  }
  function turno(c) { return montaTurno(temposDe(c)); }
  function umTempo(c) {
    var v = temposDe(txt(c) + ' ' + txt(c));
    var m = /(\d{1,2})\s*[:hH]\s*(\d{2})/.exec(txt(c)) || /^(\d{1,2})\s*[hH]$/.exec(txt(c));
    if (m) return +m[1] * 60 + (m[2] ? +m[2] : 0);
    var m2 = /^(\d{2})(\d{2})$/.exec(txt(c));
    if (m2) return +m2[1] * 60 + +m2[2];
    return v.length ? null : null;
  }

  /* ---------- sinônimos de títulos ---------- */
  var SINS = [];
  function S(f, lista, w) { lista.forEach(function (s) { SINS.push({ f: f, s: s, w: w || s.length }); }); }
  S('nome', ['nome', 'nome completo', 'nome do funcionario', 'nome funcionario', 'nome do colaborador', 'nome colaborador', 'nome empregado', 'nome do empregado', 'razao nome',
    'funcionario', 'funcionaria', 'funcionario a', 'funcionarios', 'colaborador', 'colaboradora', 'colaboradores', 'empregado', 'empregada', 'empregados', 'servidor', 'servidora', 'contratado', 'trabalhador', 'trabalhadores']);
  S('sobrenome', ['sobrenome', 'ultimo nome']);
  S('cargo', ['cargo', 'funcao', 'ocupacao', 'descricao do cargo', 'desc cargo', 'descricao cargo', 'cbo descricao', 'titulo do cargo', 'titulo cargo', 'atividade', 'profissao']);
  S('grupo', ['setor', 'departamento', 'depto', 'dpto', 'dep', 'area', 'lotacao', 'secao', 'centro de custo', 'c custo', 'centro custo', 'custo', 'filial', 'unidade', 'equipe', 'local de trabalho', 'local trabalho']);
  S('salario', ['salario base', 'salario contratual', 'sal base', 'salario mensal', 'salario atual', 'salario nominal'], 300);
  S('salario', ['salario', 'sal'], 200);
  S('salario', ['vlr salario', 'valor salario', 'remuneracao', 'vencimento', 'vencimentos', 'ordenado'], 150);
  S('salario', ['valor'], 50);
  S('salario', ['salario bruto'], 40);
  S('salhora', ['salario hora', 'valor hora', 'vlr hora', 'salario por hora', 'valor da hora', 'sal hora', 'valor hora normal'], 100);
  S('tipo', ['tipo salario', 'tipo de salario', 'tipo pagamento', 'tipo de pagamento', 'forma de pagamento', 'tp salario', 'tipo de remuneracao']);
  S('sexo', ['sexo', 'genero']);
  S('nascimento', ['nascimento', 'nasc', 'data nasc', 'dt nasc', 'data de nascimento', 'dt nascimento', 'data nascimento']);
  S('horas', ['horas por semana', 'horas p semana', 'hs por semana', 'horas na semana', 'carga horaria semanal', 'jornada semanal', 'horas semanais', 'horas', 'hrs', 'horas mes', 'horas mensais', 'h mensais', 'carga horaria', 'carga hor', 'jornada', 'horas semana', 'hs semanais', 'hs mensais', 'hs mes']);
  S('horario', ['horario', 'horario de trabalho', 'horario trabalho', 'jornada de trabalho', 'turno', 'escala', 'expediente']);
  S('ent', ['entrada', 'hora entrada', 'entrada 1', 'ent', 'hora de entrada', '1 entrada', 'entrada manha']);
  S('si', ['saida almoco', 'saida intervalo', 'intervalo saida', 'inicio intervalo', 'saida 1', '1 saida', 'saida para almoco', 'saida refeicao', 'inicio almoco', 'almoco saida']);
  S('ri', ['retorno', 'volta', 'retorno almoco', 'volta almoco', 'retorno intervalo', 'entrada 2', 'fim intervalo', '2 entrada', 'fim almoco', 'retorno do almoco', 'volta intervalo', 'almoco retorno', 'intervalo retorno', 'entrada tarde']);
  S('sai', ['saida', 'hora saida', 'saida final', 'saida 2', '2 saida', 'hora de saida', 'saida fim', 'termino']);
  S('sit', ['situacao', 'status', 'situacao atual']);
  S('dem', ['demissao', 'data demissao', 'dt demissao', 'rescisao', 'data rescisao', 'desligamento', 'data desligamento', 'dt desligamento', 'data de demissao']);
  var PALAVRAS = {};
  SINS.forEach(function (e) { e.s.split(' ').forEach(function (w) { PALAVRAS[w] = 1; }); });
  var SO_EXATO = { horas: 1, hrs: 1, ent: 1, dep: 1, custo: 1, sal: 1, termino: 1 };
  var CAMPOS_CONTA = ['nome', 'cargo', 'grupo', 'salario', 'sexo', 'nascimento', 'horas', 'horario'];
  var RE_BLOQ_SAL = /(^| )(liquido|desconto|descontos|inss|fgts|irrf|total|hora|horas|hr|13|ferias|familia|adicional|periculosidade|insalubridade|extra|extras|comissao|bonus)( |$)/;
  var RE_BLOQ_NOME = /(^| )(empresa|mae|pai|social|fantasia|conjuge|dependente|filho)( |$)/;
  var RE_COD = /(^| )(cod|codigo|cd|id|numero|num|n)( |$)/;

  function mapa(row) {
    var res = {};
    for (var j = 0; j < row.length; j++) {
      var c = norm(row[j]);
      if (!c || c.length > 60) continue;
      if (!c.split(' ').some(function (w) { return PALAVRAS[w] === 1; })) continue;
      if (RE_BLOQ_NOME.test(c)) continue;
      var best = null;
      // 'Horário (entrada / intervalo / saída)': um título só, com o horário inteiro
      if (/(^| )(horario|jornada|expediente)( |$)/.test(c) && (c.match(/(^| )(entrada|saida|intervalo|retorno|almoco)( |$)/g) || []).length >= 2) {
        var cu = res.horario;
        if (!cu || 5000 > cu.sc) res.horario = { col: j, sc: 5000, ex: false };
        continue;
      }
      for (var k = 0; k < SINS.length; k++) {
        var e = SINS[k], ex = c === e.s;
        var ct = !SO_EXATO[e.s] && (' ' + c + ' ').indexOf(' ' + e.s + ' ') >= 0;
        if (!ex && !ct) continue;
        if ((e.f === 'nome' || e.f === 'cargo' || e.f === 'grupo') && RE_COD.test(c) && !/(^| )(desc|descricao)( |$)/.test(c)) continue;
        if (e.f === 'salario' && RE_BLOQ_SAL.test(c)) continue;
        var sc = (ex ? 1000 : 0) + e.w;
        if (!best || sc > best.sc) best = { f: e.f, sc: sc, ex: ex };
      }
      if (best) {
        var cur = res[best.f];
        if (!cur || best.sc > cur.sc) res[best.f] = { col: j, sc: best.sc, ex: best.ex };
      }
    }
    return res;
  }
  function pontos(mp) {
    var n = 0;
    CAMPOS_CONTA.forEach(function (f) { if (mp[f]) n++; });
    if (!mp.horario && mp.ent && mp.sai) n++;
    return n;
  }
  function pareceTitulo(r) {
    var n = 0;
    for (var i = 0; i < r.length; i++) {
      var t = txt(r[i]);
      if (!t) continue;
      n++;
      if (/^[\d.,\/:\-\sR$%]+$/.test(t) || parseData(t)) return false;
    }
    return n > 0;
  }
  function juntaLinhas(a, b) {
    var n = Math.max(a.length, b.length), r = [];
    for (var i = 0; i < n; i++) r.push((txt(a[i]) + ' ' + txt(b[i])).trim());
    return r;
  }
  function colsDe(mp) {
    var col = {}, ext = {};
    Object.keys(mp).forEach(function (f) {
      if (CAMPOS_CONTA.indexOf(f) >= 0) col[f] = mp[f].col; else ext[f] = mp[f].col;
    });
    return { col: col, ext: ext };
  }
  function achaCab(m) {
    var melhor = null;
    for (var i = 0; i < m.length && i < 60; i++) {
      var mp = mapa(m[i]), p = pontos(mp), idx = i, hdr = m[i];
      if (i + 1 < m.length && pareceTitulo(m[i + 1])) {
        var h2 = juntaLinhas(m[i], m[i + 1]), mp2 = mapa(h2), p2 = pontos(mp2), p1 = pontos(mapa(m[i + 1]));
        if (p2 > p && p2 > p1) { mp = mp2; p = p2; idx = i + 1; hdr = h2; }
      }
      var temNome = !!mp.nome;
      if (!((temNome && (p >= 2 || mp.nome.ex)) || (!temNome && p >= 2))) continue;
      var chave = p + (temNome ? 0.5 : 0);
      if (!melhor || chave > melhor.chave) { var cx = colsDe(mp); melhor = { i: idx, mp: mp, p: p, chave: chave, hdr: hdr, col: cx.col, ext: cx.ext }; }
    }
    return melhor;
  }

  /* ---------- rótulos "ficha" (Nome: X) ---------- */
  var ROT = {
    nome: ['nome', 'nome completo', 'nome do funcionario', 'nome do empregado', 'nome do colaborador', 'funcionario', 'funcionaria', 'empregado', 'empregada', 'colaborador', 'colaboradora', 'servidor', 'trabalhador'],
    cargo: ['cargo', 'funcao', 'ocupacao', 'descricao do cargo', 'atividade'],
    grupo: ['setor', 'departamento', 'depto', 'lotacao', 'secao', 'area', 'centro de custo', 'filial', 'unidade'],
    salario: ['salario', 'salario base', 'salario contratual', 'salario mensal', 'remuneracao', 'vencimento', 'ordenado'],
    sexo: ['sexo', 'genero'],
    nascimento: ['nascimento', 'data de nascimento', 'data nasc', 'dt nasc', 'dt nascimento', 'data nascimento'],
    horario: ['horario', 'horario de trabalho', 'jornada de trabalho', 'expediente', 'turno'],
    horas: ['horas semanais', 'carga horaria', 'jornada', 'horas', 'horas mensais'],
    dem: ['demissao', 'data demissao', 'rescisao', 'desligamento'],
    sit: ['situacao', 'status']
  };
  var ROT_MAPA = {}, ROT_ALT;
  (function () {
    var todos = [];
    Object.keys(ROT).forEach(function (f) { ROT[f].forEach(function (l) { ROT_MAPA[l] = f; todos.push(l); }); });
    todos.sort(function (a, b) { return b.length - a.length; });
    ROT_ALT = todos.map(function (l) { return escRe(l).replace(/ /g, '\\s+'); }).join('|');
  })();
  function paresDe(texto) {
    var t = txt(texto), f = fold(t);
    var re = new RegExp('(^|[^a-z0-9])(' + ROT_ALT + ')\\s*:', 'g'), m, achados = [];
    while ((m = re.exec(f))) {
      achados.push({ campo: ROT_MAPA[m[2].replace(/\s+/g, ' ')], ini: m.index + m[0].length, rotIni: m.index + m[1].length });
    }
    return achados.map(function (a, i) {
      var fim = i + 1 < achados.length ? achados[i + 1].rotIni : t.length;
      return { campo: a.campo, valor: t.slice(a.ini, fim).replace(/[;|,]\s*$/, '').trim() };
    });
  }
  function rotuloExato(s) { return ROT_MAPA[norm(s)] || null; }
  var RE_GRUPO_LIN = /^(setor|departamento|depto|dpto|secao|lotacao|centro de custo|area|filial|unidade)\s*[:\-]?\s*(.+)$/;
  function grupoLinha(t) {
    t = txt(t);
    var f = fold(t), m = RE_GRUPO_LIN.exec(f);
    if (!m) return null;
    var rest = t.slice(t.length - m[2].length).trim();
    rest = limpaCodigo(rest).replace(/^[-–:]\s*/, '').trim();
    if (!rest || !/[A-Za-zÀ-ÿ]/.test(rest)) return null;
    // só aceita "Setor: X"/"Departamento 001 - X" (com dois-pontos, código ou hífen) para não confundir com cargos
    if (!/[:\-–]|\d/.test(t.slice(0, t.length - m[2].length + 0) + t)) return null;
    return rest;
  }

  /* ---------- escala em grade: frases com nomes ("A e B folgam", "Folga: A", "Manhã: A, B") ---------- */
  var ROT_FRASE = { folga: 1, folgas: 1, folgam: 1, trabalha: 1, trabalham: 1, manha: 1, tarde: 1, noite: 1, abertura: 1, fechamento: 1, descanso: 1, descansam: 1, cobertura: 1, plantao: 1, ferias: 1 };
  var NAO_PESSOA = { manha: 1, tarde: 1, noite: 1, abertura: 1, fechamento: 1, todos: 1, todas: 1, ninguem: 1, equipe: 1, vendedora: 1, vendedoras: 1, vendedor: 1, vendedores: 1 };
  var RE_VERBO_ESC = /\s+(folgam|folga|folgas|juntas|juntos|trabalham|trabalha|descansam|descansa|cobrem|cobre|fecham|fecha|abrem|abre|ficam|fica)(\s.*)?$/;
  var arquivoAtual = '';   // nome do arquivo em leitura (o nome da empresa costuma estar nele)
  function parteNome(p) {
    p = txt(p);
    if (!p || !nomeValido(p, 1) || p.split(/\s+/).length > 4) return false;
    if (nomeSuspeito(p)) return false;
    return !NAO_PESSOA[norm(p)];
  }
  // "FULANA e Beltrana folgam" → { partes: ['FULANA', 'Beltrana'], marcada: true }; null se não for frase com nomes
  function parseFrase(t0) {
    var t = txt(t0), marcada = false, m, f;
    if (!t || t.length > 90 || !/[ :(,;&\/]/.test(t)) return null;
    m = /^([^:]{1,30}):\s*(.+)$/.exec(t);
    if (m) {
      if (!ROT_FRASE[norm(m[1]).split(' ')[0]]) return null;
      t = m[2]; marcada = true;
    }
    f = RE_VERBO_ESC.exec(fold(t));
    if (f) { t = t.slice(0, f.index); marcada = true; }
    var mp = /^(.+?)\s*\(([^)]*)\)\s*$/.exec(t);
    if (mp && norm(mp[2]).split(' ').some(function (w) { return DIAS_DET[w]; }) && norm(mp[2]).split(' ').every(function (w) { return DIAS_DET[w] || LIGA_DET[w] || /^\d+$/.test(w); })) { t = mp[1]; marcada = true; }
    var partes = (marcada ? t.split(/\s+e\s+|\s*[,;&\/]\s*/i) : t.split(/\s+e\s+|\s*&\s*/i)).map(txt).filter(Boolean);
    if (!partes.length || partes.length > 6 || (!marcada && partes.length < 2)) return null;
    for (var i = 0; i < partes.length; i++) if (!parteNome(partes[i])) return null;
    return { partes: partes, marcada: marcada };
  }
  // Nas linhas da coluna de nomes, acha as que são combinações de pessoas. { sem(texto): { partes } }
  function acharFrases(textos) {
    var vistos = {}, cont = {}, prim = {}, cand = [];
    textos.forEach(function (t0) {
      var t = txt(t0), k = sem(t);
      if (!t || vistos[k]) return;
      vistos[k] = 1;
      var fr = parseFrase(t);
      if (fr) {
        cand.push({ k: k, fr: fr });
        fr.partes.forEach(function (p) { var q = norm(p); cont[q] = (cont[q] || 0) + 1; });
      } else if (nomeValido(limpaCodigo(t), 1) && !nomeSuspeito(t)) {
        var q2 = norm(limpaCodigo(t)); cont[q2] = (cont[q2] || 0) + 1;
        var ws = q2.split(' '); if (ws.length >= 2) prim[ws[0]] = 1;
      }
    });
    var out = {}, n = 0;
    cand.forEach(function (c) {
      var ok = c.fr.marcada || c.fr.partes.every(function (p) { var q = norm(p); return cont[q] >= 2 || prim[q]; });
      if (ok) { out[c.k] = c.fr; n++; }
    });
    // com evidência de escala em grade (2+ frases), as demais frases "A e B" de nomes curtos também são combinações
    if (n >= 2) cand.forEach(function (c) {
      if (!out[c.k] && c.fr.partes.length >= 2 && c.fr.partes.every(function (p) { return p.split(/\s+/).length <= 2; })) out[c.k] = c.fr;
    });
    return out;
  }
  function ehNomeDoArquivo(nome) {
    if (!arquivoAtual) return false;
    var a = norm(arquivoAtual).split(' '), t = norm(nome).split(' '), set = {};
    a.forEach(function (w) { if (w) set[w] = 1; });
    if (!t.length || !t[0]) return false;
    if (!t.every(function (w) { return set[w]; })) return false;
    return t.length >= 2 || t[0].length >= 5;
  }
  var RE_TITULO_POS = /(escala|turnos? por dia|folga|revezamento|ciclo|quinzenal|plantao)/;

  /* ---------- núcleo: linhas de dados -> pessoas ---------- */
  var RE_RUIDO = /^(pagina\b|pag\b|folha\b|emitido|emissao|impresso|data\/?hora|hora:|cnpj|c\.n\.p\.j|inscricao|sistema\b|relatorio|relacao de|assinatura|visto|_{3,}|-{3,}|={3,}|\*{3,}|total\b|subtotal|sub-total|sub total|empresa\b)/;
  var RE_DESLIG = /demit|deslig|rescis|inativ/;

  function preenche(p, campo, v) {
    v = txt(v);
    if (!v) return;
    if (campo === 'cargo' && p.cargo == null) p.cargo = bonitoTexto(limpaCodigo(v)) || null;
    else if (campo === 'grupo' && p.grupo == null) p.grupo = bonitoTexto(limpaCodigo(v)) || null;
    else if (campo === 'salario' && p.salario == null) p.salario = salarioValido(dinheiro(v));
    else if (campo === 'sexo' && p.mulher == null) p.mulher = sexo(v);
    else if (campo === 'nascimento' && p.menor == null) p.menor = menorDeIdade(v);
    else if (campo === 'horario' && p.turno == null) p.turno = turno(v);
    else if (campo === 'horas' && p.horasSemanais == null) p.horasSemanais = horas(v);
  }

  function processa(m, ini, col, ext, o) {
    o = o || {};
    var minPal = o.minPal || 1, hdr = o.hdr || null;
    var linhas = [], susp = [], c = { ign: 0, deslig: 0, cand: 0, ok: 0, horista: 0 }, vistos = {}, grupoAtual = null, secDem = false, ultimaPessoa = -1;
    var nomeCab = hdr && col.nome != null ? sem(hdr[col.nome]) : null;
    var horasCab = null;
    if (hdr && col.horas != null) {
      var mh = /(?:^|[^\d])(\d{2,3})(?:[^\d]|$)/.exec(norm(hdr[col.horas]));
      if (mh) horasCab = normHoras(+mh[1]);
    }
    var temGrupoCol = col.grupo != null;
    var frases = {}, extras = [], extrasVistos = {};
    if (col.nome != null) {
      var tn0 = [];
      for (var i0 = ini; i0 < m.length; i0++) if (m[i0] && txt(m[i0][col.nome]) !== '' && cheio(m[i0]) <= 3) tn0.push(m[i0][col.nome]);
      frases = acharFrases(tn0);
    }
    for (var i = ini; i < m.length; i++) {
      var r = m[i];
      if (vazia(r)) continue;
      var ne = r.filter(function (x) { return txt(x) !== ''; });
      var texto = ne.map(txt).join('  ');
      if (ne.length === 1) {
        var g = grupoLinha(txt(ne[0]));
        if (g != null) { grupoAtual = g; continue; }
      }
      var primeira = sem(ne[0]);
      if (ne.length === 1) {
        var tl = norm(ne[0]);
        if (/^(funcionarios?|empregados?|colaboradores?|relacao de|lista de)?\s*(demitid|desligad|rescindid|inativ)/.test(tl) && tl.length < 60) { secDem = true; continue; }
        if (secDem && /^(funcionarios?|empregados?|colaboradores?|relacao de|lista de)?\s*(ativ|em atividade)/.test(tl)) { secDem = false; continue; }
      }
      var nomeRaw = col.nome != null ? txt(r[col.nome]) : '';
      if (RE_RUIDO.test(primeira)) {
        // rodapé/total/título dentro da área de dados: não é pessoa, mas fica registrado como suspeita
        if ((o.frouxo || o.explicito) && nomeRaw && RE_ALNUM.test(nomeRaw)) susp.push({ nome: nomeRaw, cargo: null, grupo: null, salario: null, mulher: null, menor: null, horasSemanais: null, turno: null, motivo: nomeSuspeito(nomeRaw) || 'titulo' });
        continue;
      }
      if (ext.sobrenome != null && nomeRaw && txt(r[ext.sobrenome])) nomeRaw += ' ' + txt(r[ext.sobrenome]);
      // registro em duas linhas: "Cargo: X  Salário: Y" logo abaixo da pessoa
      var pares = paresDe(texto);
      if (pares.length && linhas.length && (!nomeRaw || nomeRaw.indexOf(':') >= 0) && !pares.some(function (p) { return p.campo === 'nome'; })) {
        pares.forEach(function (p) { preenche(linhas[linhas.length - 1], p.campo, p.valor); });
        continue;
      }
      if (!nomeRaw) {
        // continuação do registro de duas linhas (nome em cima; cargo/salário embaixo)
        if (linhas.length && ultimaPessoa === i - 1 - (o.gap || 0) && !secDem) {
          ['cargo', 'grupo', 'salario', 'sexo', 'nascimento', 'horario', 'horas'].forEach(function (f) { if (col[f] != null) preenche(linhas[linhas.length - 1], f, r[col[f]]); });
          ultimaPessoa = i;
        }
        continue;
      }
      var nn = sem(nomeRaw);
      if (nomeCab && nn === nomeCab) continue;
      if (!o.explicito && pontos(mapa(r)) >= 3 && mapa(r).nome) continue;
      var frs = frases[sem(nomeRaw)];
      if (frs && !secDem && cheio(r) <= 3) {   // frase com nomes: vale cada pessoa, uma vez só
        frs.partes.forEach(function (p) { var q = norm(p); if (!extrasVistos[q]) { extrasVistos[q] = 1; extras.push(p); } });
        c.fraseNomes = (c.fraseNomes || 0) + 1;
        continue;
      }
      var nomeOrig = nomeRaw;
      nomeRaw = limpaCodigo(nomeRaw);
      if (secDem) { if (nomeFrouxo(nomeRaw)) { c.deslig++; c.ok++; } continue; }
      c.cand++;
      var mot = RE_ALNUM.test(nomeRaw) ? nomeSuspeito(nomeOrig) : '';
      if (!mot && RE_ALNUM.test(nomeRaw) && (o.frouxo || o.explicito || o.heur !== false) && ehNomeDoArquivo(nomeRaw)) mot = 'titulo';   // nome da empresa = nome do arquivo
      if (mot === 'titulo' && linhas.length === 1 && linhas[0]._solo && i - linhas[0]._i <= 4 && RE_TITULO_POS.test(norm(nomeRaw))) {   // o título da empresa vinha logo antes de "Escala"/"Turnos por dia"
        var p0 = linhas.shift(); p0.motivo = 'titulo'; susp.push(p0); c.ok--;
      }   // só traços/pontuação (separador de relatório): ignora sem alarde
      if (mot && !(o.frouxo || o.explicito) && !nomeValido(nomeRaw, minPal)) mot = '';   // sem coluna apontada: o que não parece nome é só ignorado, como antes
      if (!mot && (!(o.frouxo ? nomeFrouxo(nomeRaw) : nomeValido(nomeRaw, minPal)) || (o.heur && RE_EMP.test(norm(nomeRaw))))) { c.ign++; continue; }

      var dem = false;
      if (ext.dem != null) {
        var d = txt(r[ext.dem]);
        if (d && !/^[-–0\/\s.:]+$/.test(d)) dem = true;
      }
      if (ext.sit != null && RE_DESLIG.test(sem(r[ext.sit]))) dem = true;
      if (dem) { c.deslig++; c.ok++; continue; }

      var cargo = col.cargo != null && txt(r[col.cargo]) ? (bonitoTexto(limpaCodigo(r[col.cargo])) || null) : null;
      var chave = sem(bonito(nomeRaw)).replace(/\s+/g, ' ') + '|' + sem(cargo || '');
      if (vistos[chave]) { c.ign++; c.ok++; continue; }
      vistos[chave] = 1;

      var hs = col.horas != null ? horas(r[col.horas]) : null;
      if (hs == null && horasCab != null && col.horas != null && txt(r[col.horas]) === '') hs = horasCab;
      var tn = null;
      if (col.horario != null) {
        tn = turno(r[col.horario]);
        if (!tn && hs == null && /^\d+([.,]\d+)?\s*h?$/i.test(txt(r[col.horario]))) hs = horas(r[col.horario]);
      }
      if (!tn && col.horas != null && temposDe(r[col.horas]).length >= 2) { tn = turno(r[col.horas]); hs = null; }
      if (!tn && ext.ent != null && ext.sai != null) {
        var te = umTempo(r[ext.ent]), ts = umTempo(r[ext.sai]);
        if (te != null && ts != null) {
          var ti = ext.si != null ? umTempo(r[ext.si]) : null, tr = ext.ri != null ? umTempo(r[ext.ri]) : null;
          tn = (ti != null && tr != null) ? montaTurno([te, ti, tr, ts]) : montaTurno([te, ts]);
        }
      }
      var sal = null, horista = false;
      if (col.salario != null) {
        var rawS = txt(r[col.salario]);
        if (/\/\s*h\b|\bpor hora\b|\bhora\b/i.test(rawS)) {
          var taxa = dinheiro(rawS.replace(/\/\s*h\b.*$/i, '').replace(/por hora|hora/gi, ''));
          var rawH = col.horas != null ? parseFloat(txt(r[col.horas]).replace(',', '.')) : NaN;
          if (taxa && rawH > 60) { sal = salarioValido(Math.round(taxa * rawH * 100) / 100); c.conv = (c.conv || 0) + 1; }
          else horista = true;
        } else sal = salarioValido(dinheiro(r[col.salario]));
      }
      if (ext.tipo != null && /^h$|horista|hora/.test(sem(r[ext.tipo]))) { sal = null; horista = true; }
      if (horista) c.horista++;
      var grp = col.grupo != null && txt(r[col.grupo]) ? (bonitoTexto(limpaCodigo(r[col.grupo])) || null) : null;
      if (!grp && !temGrupoCol && grupoAtual) grp = bonitoTexto(grupoAtual);
      else if (!grp && grupoAtual) grp = bonitoTexto(grupoAtual);
      var pessoa = {
        nome: mot ? nomeRaw : bonito(nomeRaw),
        cargo: cargo,
        grupo: grp,
        salario: sal,
        mulher: col.sexo != null ? sexo(r[col.sexo]) : null,
        menor: col.nascimento != null ? menorDeIdade(r[col.nascimento]) : null,
        horasSemanais: hs,
        turno: tn
      };
      // rótulos embutidos na própria linha (ex.: "Cargo: X" em outra célula)
      pares.forEach(function (p) { if (p.campo !== 'nome') preenche(pessoa, p.campo, p.valor); });
      if (mot) { pessoa.motivo = mot; susp.push(pessoa); continue; }
      pessoa._i = i; pessoa._solo = ne.length === 1 && !cargo && !tn;
      linhas.push(pessoa);
      ultimaPessoa = i;
      c.ok++;
    }
    if (extras.length) {   // pessoas lidas das frases: acrescenta as que ainda não estão na lista
      var ja = {};
      linhas.forEach(function (p) { ja[norm(p.nome)] = 1; });
      extras.forEach(function (nm) {
        var q = norm(nm);
        if (ja[q]) return;
        ja[q] = 1;
        linhas.push({ nome: bonito(nm), cargo: null, grupo: null, salario: null, mulher: null, menor: null, horasSemanais: null, turno: null });
        c.ok++; c.cand++;
      });
    }
    linhas.forEach(function (p) { delete p._i; delete p._solo; });
    return { linhas: linhas, susp: susp, c: c };
  }

  function finaliza(m, ini, col, ext, o, mp, explicito, extraAviso) {
    o.explicito = explicito;
    var r = processa(m, ini, col, ext, o), c = r.c, linhas = r.linhas, avisos = [], L = lim();
    var susp = r.susp.slice(0, 200).map(function (p) {
      p.nome = T(p.nome, L.nome); p.cargo = p.cargo ? (T(p.cargo, L.texto) || null) : null; p.grupo = p.grupo ? (T(p.grupo, L.texto) || null) : null;
      return p;
    });
    if (extraAviso) avisos.push(extraAviso);
    if (!linhas.length) {
      return { linhas: [], suspeitas: susp, avisos: ['Não encontrei os nomes neste arquivo'], mapa: mp, confianca: 'baixa' };
    }
    if (linhas.length > L.funcionarios) { linhas = linhas.slice(0, L.funcionarios); avisos.push('Mais de ' + L.funcionarios + ' pessoas — importei as ' + L.funcionarios + ' primeiras'); }
    linhas.forEach(function (p) {
      p.nome = T(p.nome, L.nome);
      p.cargo = p.cargo ? (T(p.cargo, L.texto) || null) : null;
      p.grupo = p.grupo ? (T(p.grupo, L.texto) || null) : null;
    });
    linhas = linhas.filter(function (p) { return p.nome; });
    if (c.conv) avisos.push('Salário por hora convertido para mensal — confira');
    if (c.horista || (col.salario == null && ext.salhora != null)) avisos.push('Salário por hora — informe o mensal');
    else if (col.salario == null) avisos.push('Salário não encontrado — preencha na tabela');
    else {
      var sem$ = linhas.filter(function (l) { return l.salario == null; }).length;
      if (sem$) avisos.push(sem$ + ' sem salário — preencha na tabela');
    }
    if (c.fraseNomes) avisos.push('Li os nomes das frases da escala (ex.: "A e B folgam") — confira');
    if (c.deslig) avisos.push(c.deslig + ' ' + (c.deslig === 1 ? 'desligado ignorado' : 'desligados ignorados'));
    if (c.ign) avisos.push(c.ign + ' ' + (c.ign === 1 ? 'linha ignorada' : 'linhas ignoradas'));
    var ratio = c.cand ? c.ok / c.cand : 0;
    var fraca = !c.fraseNomes && susp.length >= 2 && susp.length >= 0.3 * (linhas.length + susp.length);
    if (susp.length) avisos.push(susp.length + (susp.length === 1 ? ' linha não parece nome de pessoa' : ' linhas não parecem nome de pessoa'));
    return { linhas: linhas, suspeitas: susp, avisos: avisos, mapa: mp, confianca: (ratio < 0.6 || fraca) ? 'baixa' : 'alta', _ratio: ratio, _fraca: fraca };
  }

  /* ---------- heurística sem títulos ---------- */
  function pareceMoeda(c) {
    if (typeof c === 'number') return c !== Math.floor(c) && c >= 500;
    var s = txt(c);
    return /^(R\$\s*)?\d{1,3}(\.\d{3})*,\d{2}$/.test(s) || /^(R\$\s*)?\d+[.,]\d{2}$/.test(s) || /^R\$/.test(s);
  }
  function achaSalario(m, ini, excl) {
    var nc = 0, i, j;
    m.forEach(function (r) { if (r.length > nc) nc = r.length; });
    var melhor = -1, melhorN = 0, fb = -1, fbN = 0;
    for (j = 0; j < nc; j++) {
      if (excl.indexOf(j) >= 0) continue;
      var tot = 0, moeda = 0, inteiros = 0, vistos = {};
      for (i = ini; i < m.length && i < ini + 500; i++) {
        var c = m[i][j];
        if (txt(c) === '') continue;
        tot++;
        var v = dinheiro(c);
        if (v != null && v >= 500 && v <= 200000) {
          if (pareceMoeda(c)) moeda++;
          else if ((typeof c === 'number' || /^\d+$/.test(txt(c))) && v <= 30000) { inteiros++; vistos[v] = 1; }
        }
      }
      if (moeda >= Math.max(1, tot * 0.5) && moeda > melhorN) { melhor = j; melhorN = moeda; }
      if (inteiros >= Math.max(1, tot * 0.5) && Object.keys(vistos).length >= 2 && inteiros > fbN) { fb = j; fbN = inteiros; }
    }
    return melhor >= 0 ? melhor : fb;
  }
  var RE_EMP = /(^| )(ltda|me|epp|eireli|cnpj|cpf)( |$)|(^| )s a( |$)/;
  function cheio(r) { var n = 0; for (var i = 0; i < r.length; i++) if (txt(r[i]) !== '') n++; return n; }
  // "cara de nome de pessoa": texto alfabético, sem dígitos/data, sem LTDA/ME/CNPJ...
  function nomeCara(c) {
    if (typeof c !== 'string') return false;
    var t = limpaCodigo(c);
    if (!t || !nomeValido(t, 1) || RE_RUIDO.test(sem(t))) return false;
    return !RE_EMP.test(norm(t));
  }
  // linhas de dados = 2+ células preenchidas (título/rodapé de célula única nunca contam)
  function linhasDados(m, ini) {
    var out = [];
    for (var i = ini; i < m.length && out.length < 500; i++) if (cheio(m[i]) >= 2) out.push(m[i]);
    return out;
  }
  function larguraDe(m) { var nc = 0; m.forEach(function (r) { if (r.length > nc) nc = r.length; }); return nc; }
  function ehCodigo(c) { return /^\d{1,8}$/.test(txt(c)); }
  function achaNome(m, ini, excl) {
    var d = linhasDados(m, ini), nc = larguraDe(d), j, i, melhor = -1, melhorSc = -1;
    for (j = 0; j < nc; j++) {
      if (excl.indexOf(j) >= 0) continue;
      var tot = 0, ok = 0, multi = 0, dist = {}, minus = 0;
      for (i = 0; i < d.length; i++) {
        var c = d[i][j];
        if (txt(c) === '') continue;
        tot++;
        if (nomeCara(c)) {
          ok++; dist[sem(c)] = 1;
          if (/\s/.test(txt(c))) multi++;
          if (txt(c) === txt(c).toLowerCase()) minus++;
        }
      }
      if (!ok || ok < tot * 0.5) continue;
      var sc = Object.keys(dist).length * 100 + multi * 10 + (minus === ok ? -5 : 0);
      if (sc > melhorSc) { melhorSc = sc; melhor = j; }   // empate: a coluna mais à esquerda
    }
    return melhor;
  }
  function achaSalario(m, ini, excl) {
    var d = linhasDados(m, ini), nc = larguraDe(d), i, j;
    var melhor = -1, melhorN = 0, fb = -1, fbN = 0;
    for (j = 0; j < nc; j++) {
      if (excl.indexOf(j) >= 0) continue;
      var tot = 0, moeda = 0, inteiros = 0, vistos = {}, vals = [];
      for (i = 0; i < d.length; i++) {
        var c = d[i][j];
        if (txt(c) === '') continue;
        tot++;
        var v = dinheiro(c);
        if (v != null && v >= 500 && v <= 200000) {
          if (pareceMoeda(c)) moeda++;
          else if ((typeof c === 'number' || /^[1-9]\d*$/.test(txt(c))) && v <= 30000) { inteiros++; vistos[v] = 1; vals.push(v); }
        }
      }
      var nv = Object.keys(vistos).length, sequencial = false;
      if (vals.length >= 3) {
        var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals);
        sequencial = nv === vals.length && (mx - mn) <= vals.length * 3;   // 1001,1002,1003 = matrícula
      }
      if (moeda >= Math.max(1, tot * 0.5) && moeda > melhorN) { melhor = j; melhorN = moeda; }
      if (!sequencial && inteiros >= Math.max(1, tot * 0.5) && nv >= 2 && inteiros > fbN) { fb = j; fbN = inteiros; }
    }
    return melhor >= 0 ? melhor : fb;
  }
  function heuristica(m) {
    var nomeJ = achaNome(m, 0, []);
    if (nomeJ < 0) return null;
    var col = { nome: nomeJ }, usadas = [nomeJ], d = linhasDados(m, 0), nc = larguraDe(d), i, j;
    var sj = achaSalario(m, 0, usadas);
    if (sj >= 0) { col.salario = sj; usadas.push(sj); }
    var candCargo = [];
    for (j = 0; j < nc; j++) {
      if (usadas.indexOf(j) >= 0) continue;
      var tot = 0, sx = 0, dt = 0, hr = 0, al = 0, cod = 0, dist = {}, minus = 0;
      for (i = 0; i < d.length; i++) {
        var c2 = d[i][j];
        if (txt(c2) === '') continue;
        tot++;
        var s = txt(c2);
        if (ehCodigo(s)) cod++;
        if (/^(f|m|feminino|masculino)$/i.test(sem(s))) sx++;
        if (typeof c2 === 'string' && /^\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}$|^\d{4}-\d{2}-\d{2}/.test(s)) dt++;
        if (temposDe(s).length >= 2) hr++;
        if (typeof c2 === 'string' && nomeCara(c2) && s.length > 2) { al++; dist[sem(s)] = 1; if (s === s.toLowerCase()) minus++; }
      }
      if (!tot || cod >= tot * 0.8) continue;   // coluna de códigos não é nada
      if (col.sexo == null && sx >= tot * 0.8) { col.sexo = j; usadas.push(j); }
      else if (col.nascimento == null && dt >= tot * 0.8) { col.nascimento = j; usadas.push(j); }
      else if (col.horario == null && hr >= tot * 0.5) { col.horario = j; usadas.push(j); }
      else if (al >= tot * 0.7) candCargo.push({ j: j, sc: (tot - Object.keys(dist).length) * 2 + minus });
    }
    var bc = null;
    candCargo.forEach(function (c) { if (!bc || c.sc > bc.sc) bc = c; });
    if (bc) col.cargo = bc.j;
    return col;
  }

  /* ---------- modos de leitura ---------- */
  function modoTabela(m) {
    var h = achaCab(m), vazio = { linhas: [], avisos: ['Não encontrei os nomes neste arquivo'], mapa: { cabecalho: -1, colunas: {} }, confianca: 'baixa' };
    var col, ext = {}, ini = 0, hdr = null, cab = -1, extra = null, semNomeTitulo = false;
    if (h) {
      col = h.col; ext = h.ext; ini = h.i + 1; cab = h.i; hdr = h.hdr;
      var usadas = [];
      Object.keys(col).forEach(function (f) { usadas.push(col[f]); });
      Object.keys(ext).forEach(function (f) { usadas.push(ext[f]); });
      if (col.nome == null) {
        semNomeTitulo = true;
        var nj = achaNome(m, ini, usadas);
        if (nj < 0) { vazio.mapa = { cabecalho: cab, colunas: col }; return vazio; }
        col.nome = nj; usadas.push(nj);
      }
      if (col.salario == null && ext.salhora == null) {
        var sj = achaSalario(m, ini, usadas);
        if (sj >= 0) col.salario = sj;
      }
    } else {
      col = heuristica(m);
      if (!col) return vazio;
      extra = 'Não achei os títulos das colunas — confira os dados';
    }
    var mp = { cabecalho: cab, colunas: col };
    var res = finaliza(m, ini, col, ext, { minPal: 1, hdr: hdr, frouxo: !!h && !semNomeTitulo, heur: !h }, mp, false, extra);
    if (!h || semNomeTitulo) res.confianca = 'baixa';
    return res;
  }

  function modoFicha(m) {
    var recs = [], cur = null, grupoPend = null, i, j;
    function novo() { cur = { _grupoHeranca: false }; if (grupoPend != null) cur.grupo = grupoPend; recs.push(cur); }
    function add(campo, val) {
      val = txt(val);
      if (campo === 'nome') { novo(); cur.nome = val; return; }
      if (campo === 'grupo') {
        if (cur && cur.grupo == null) cur.grupo = val; else grupoPend = val;
        return;
      }
      if (cur && cur[campo] == null) cur[campo] = val;
    }
    for (i = 0; i < m.length; i++) {
      var r = m[i];
      if (vazia(r)) continue;
      for (j = 0; j < r.length; j++) {
        var t = txt(r[j]);
        if (!t) continue;
        var pares = paresDe(t);
        if (pares.length) {
          pares.forEach(function (p) {
            var v = p.valor;
            if (v === '') {
              for (var k = j + 1; k < r.length; k++) {
                var tk = txt(r[k]);
                if (tk !== '') { if (!paresDe(tk).length && !rotuloExato(tk)) v = tk; break; }
              }
            }
            add(p.campo, v);
          });
        } else {
          var campo = rotuloExato(t);
          if (campo) {
            for (var k2 = j + 1; k2 < r.length; k2++) {
              var t2 = txt(r[k2]);
              if (t2 !== '') { if (!paresDe(t2).length && !rotuloExato(t2)) add(campo, t2); break; }
            }
          }
        }
      }
    }
    var ordem = ['nome', 'cargo', 'grupo', 'salario', 'sexo', 'nascimento', 'horario', 'horas', 'sit', 'dem'];
    var recsOk = recs.filter(function (x) { return x.nome; });
    if (!recsOk.length) return { linhas: [], avisos: [], mapa: { cabecalho: -1, colunas: {} }, confianca: 'baixa' };
    var m2 = recsOk.map(function (x) { return ordem.map(function (f) { return x[f] == null ? '' : x[f]; }); });
    var col = {}, ext = {};
    ordem.forEach(function (f, k) { if (CAMPOS_CONTA.indexOf(f) >= 0) col[f] = k; else ext[f] = k; });
    var res = finaliza(m2, 0, col, ext, { minPal: 1 }, { cabecalho: -1, colunas: {} }, true, null);
    if (res.linhas.length && !res._fraca) res.confianca = 'alta';
    return res;
  }

  function aplicaMapa(m, mp) {
    var cab = typeof mp.cabecalho === 'number' ? mp.cabecalho : -1, col = {};
    CAMPOS.forEach(function (c) {
      var v = mp.colunas && mp.colunas[c.id];
      if (typeof v === 'number' && v >= 0) col[c.id] = v;
    });
    var saida = { cabecalho: cab, colunas: col };
    if (col.nome == null) return { linhas: [], avisos: ['Escolha qual coluna é o nome'], mapa: saida, confianca: 'baixa' };
    var ext = {};
    if (cab >= 0 && m[cab]) {
      var det = colsDe(mapa(m[cab])).ext, usadas = Object.keys(col).map(function (k) { return col[k]; });
      Object.keys(det).forEach(function (f) { if (usadas.indexOf(det[f]) < 0) ext[f] = det[f]; });
    }
    var res = finaliza(m, cab + 1, col, ext, { minPal: 1, hdr: cab >= 0 ? m[cab] : null, frouxo: true }, saida, true, null);
    return res;
  }


  /* ---------- grade semanal (dias nas colunas, pessoas nas linhas) ---------- */
  var RE_DIA = /^(dom|domingo|seg|segunda|ter|terca|qua|quarta|qui|quinta|sex|sexta|sab|sabado)( feira)?( \d{1,2}( \d{1,2}( \d{2,4})?)?)?$/;
  function ehDia(c) {
    var t = txt(c);
    if (!t || t.length > 24) return false;
    return RE_DIA.test(norm(t)) || /^\d{1,2}\/\d{1,2}(\/\d{2,4})?$/.test(t);
  }
  var PALAVRAS_GRADE = { t: 1, f: 1, x: 1, d: 1, fo: 1, folga: 1, dsr: 1, trab: 1, trabalho: 1, descanso: 1, feriado: 1, ferias: 1, off: 1, compensado: 1, compensacao: 1, atestado: 1, falta: 1, fer: 1 };
  // valor de uma célula da grade: 'faixa' (horário de trabalho), 'palavra' (T, F, Folga, DSR…), 'hora' (um horário só) ou null
  var RE_CODIGO = /^[A-Za-z]{1,3}\d{1,3}$/;
  function tipoGrade(c, cod) {
    var t = txt(c);
    if (!t || t.length > 40) return null;
    if (cod && cod[t.toUpperCase()]) return 'faixa';
    if (cod && /\//.test(t) && t.split('/').every(function (x) { return cod[x.trim().toUpperCase()]; })) return 'faixa';
    if (RE_CODIGO.test(t)) return 'palavra';
    if (/^\d{1,2}[:hH]\d{2}$/.test(t)) return 'hora';
    var v = temposDe(t);
    if ((v.length === 2 || v.length === 4) && (/[:hH]/.test(t) || /^\d{3,4}\s*[-–]\s*\d{3,4}$/.test(t))) return 'faixa';
    var n = norm(t);
    if (PALAVRAS_GRADE[n.split(' ')[0]] && n.split(' ').length <= 3) return 'palavra';
    return null;
  }
  function chaveTurno(t) { return t.e + '|' + t.si + '|' + t.ri + '|' + t.s; }
  function horaTxt(m) { m = m % 1440; return p2(Math.floor(m / 60)) + ':' + p2(m % 60); }
  function textoTurno(t) {
    return t.si != null ? horaTxt(t.e) + ' ' + horaTxt(t.si) + ' ' + horaTxt(t.ri) + ' ' + horaTxt(t.s) : horaTxt(t.e) + ' ' + horaTxt(t.s);
  }
  var CAMPOS_EXTRA = [['horas', 'Horas semanais'], ['grupo', 'Setor'], ['salario', 'Salário'], ['sexo', 'Sexo'], ['nascimento', 'Nascimento']];
  // m: matriz com dias nas colunas. Devolve matriz [Nome, Cargo, …, Horário] (uma linha por pessoa) ou null
  function gradeParaMatriz(m) {
    var pessoas = {}, ordem = [], blocos = 0, hdrOk = false;
    var cab = null, cod = {}, ncod = 0;
    // legenda com cabeçalho (Código | Entrada | Saída p/ intervalo | Retorno | Saída | Horas/dia): lê só as 4 colunas de horário
    m.forEach(function (hrow, hr) {
      var ce = -1, h = hrow || [];
      for (var q = 0; q < h.length; q++) if (norm(h[q]) === 'entrada') { ce = q; break; }
      if (ce < 0 || !/saida/.test(norm(h[ce + 1])) || !/retorno|volta/.test(norm(h[ce + 2])) || !/saida/.test(norm(h[ce + 3]))) return;
      for (var q2 = hr + 1; q2 < m.length; q2++) {
        var d = m[q2] || [], c0 = txt(d[ce - 1] != null && ce > 0 ? d[ce - 1] : d[0]);
        if (!RE_CODIGO.test(c0)) break;
        var tt2 = montaTurno(temposDe([d[ce], d[ce + 1], d[ce + 2], d[ce + 3]].map(txt).filter(function (x) { return x !== ''; }).join(' ')));
        if (tt2) { cod[c0.toUpperCase()] = tt2; ncod++; }
      }
    });
    // legenda de horários por código (H1 = 08:00 11:00 12:36 18:00)
    m.forEach(function (row) {
      if (row && RE_CODIGO.test(txt(row[0])) && cod[txt(row[0]).toUpperCase()]) return;
      var ne = (row || []).map(txt).filter(function (x) { return x !== ''; });
      if (ne.length < 3 || !RE_CODIGO.test(ne[0])) return;
      var tm = ne.slice(1).filter(function (x) { return /^\d{1,2}:\d{2}$/.test(x); });
      var tt = tm.length === 2 || tm.length === 4 ? montaTurno(temposDe(tm.join(' '))) : null;
      if (tt) { cod[ne[0].toUpperCase()] = tt; ncod++; }
    });
    for (var r = 0; r < m.length; r++) {
      var row = m[r] || [], dias = [];
      for (var j = 0; j < row.length; j++) if (ehDia(row[j])) dias.push(j);
      if (dias.length >= 5 && row.filter(function (c, k) { return dias.indexOf(k) < 0 && txt(c) !== '' && !ehDia(c); }).length <= 12) {
        // cabeçalho de dias: título dos campos à esquerda/direita
        var hr = row.map(function (c, k) { return dias.indexOf(k) >= 0 ? '' : c; });
        cab = { dias: dias, mp: mapa(hr), first: dias[0] };
        if (cab.mp.horas && !/jornada/.test(norm(hr[cab.mp.horas.col]))) delete cab.mp.horas;   // só 'Jornada semanal' vale (não 'Horas na semana' trabalhadas)
        blocos++;
        continue;
      }
      if (!cab) continue;
      var nd = cab.dias.length, minG = Math.max(3, Math.ceil(nd / 2)), g = 0, faixas = [];
      cab.dias.forEach(function (j) {
        var tp = tipoGrade(row[j], cod);
        if (tp) g++;
        if (tp === 'faixa') {
          var cj = txt(row[j]).toUpperCase();
          if (cod[cj]) faixas.push(cod[cj]);
          else if (/\//.test(cj) && cj.split('/').every(function (x) { return cod[x.trim()]; })) cj.split('/').forEach(function (x) { faixas.push(cod[x.trim()]); });
          else { var tt = montaTurno(temposDe(row[j])); if (tt) faixas.push(tt); }
        }
      });
      if (g < minG) continue;
      var mp = cab.mp, ncol, ccol;
      var esq = [];
      for (var q = 0; q < cab.first; q++) if (txt(row[q]) !== '' && !ehCodigo(row[q])) esq.push(q);
      if (mp.nome && mp.nome.col != null && mp.nome.col !== undefined) { ncol = mp.nome.col; ccol = mp.cargo ? mp.cargo.col : null; hdrOk = true; }
      else { ncol = esq.length ? esq[0] : null; ccol = esq.length > 1 ? esq[1] : null; }
      if (ncol == null) continue;
      var nome = limpaCodigo(txt(row[ncol]));
      if (!nomeFrouxo(nome) || RE_RUIDO.test(sem(nome)) || rotuloExato(nome)) continue;
      var k = norm(nome);
      var P = pessoas[k];
      if (!P) { P = pessoas[k] = { nome: nome, cargo: '', turnos: {}, extras: {}, n: 0 }; ordem.push(P); }
      if (!P.cargo && ccol != null && txt(row[ccol]) !== '') P.cargo = txt(row[ccol]);
      CAMPOS_EXTRA.forEach(function (ce) {
        var mc = mp[ce[0]];
        if (mc && !P.extras[ce[0]] && txt(row[mc.col]) !== '') P.extras[ce[0]] = txt(row[mc.col]);
      });
      faixas.forEach(function (t) { var ch = chaveTurno(t); (P.turnos[ch] = P.turnos[ch] || { t: t, n: 0 }).n++; });
      P.n++;
    }
    if (ordem.length < 2) return null;
    var extras = CAMPOS_EXTRA.filter(function (ce) { return ordem.some(function (P) { return P.extras[ce[0]]; }); });
    var out = [['Nome', 'Cargo'].concat(extras.map(function (ce) { return ce[1]; }), ['Horário'])];
    ordem.forEach(function (P) {
      var best = null;
      Object.keys(P.turnos).forEach(function (ch) { if (!best || P.turnos[ch].n > best.n) best = P.turnos[ch]; });
      out.push([P.nome, P.cargo].concat(extras.map(function (ce) { return P.extras[ce[0]] || ''; }), [best ? textoTurno(best.t) : '']));
    });
    out._grade = { blocos: blocos, titulos: hdrOk };
    return out;
  }

  // PDF do relatório do próprio sistema: blocos "Funcionário(s) … Cargo/Função … Salário" + tabela JORNADA ATUAL (colunas ligadas pelo x do cabeçalho)
  function blocosPdf(pgs) {
    var out = [], achou = false;
    pgs.forEach(function (lin) {
      var hdr = null, lim = 0;
      lin.forEach(function (l) {
        var cs = l.cels.slice().sort(function (a, b) { return a.x - b.x; }), tx = cs.map(function (c) { return c.s; });
        if (tx.some(function (t) { return rotuloBloco(t) === 'nome'; }) && tx.some(function (t) { return rotuloBloco(t) === 'cargo'; })) { out.push(tx); hdr = null; achou = true; return; }
        if (!achou) return;
        var ie = -1;
        for (var k = 0; k < cs.length; k++) if (norm(cs[k].s) === 'entrada') { ie = k; break; }
        if (!hdr && ie >= 1 && norm(cs[ie - 1].s) === 'dia' && cs.length >= ie + 5) {
          hdr = cs.slice(ie - 1, ie + 5); lim = hdr[5].fim + 10;
          out.push(hdr.map(function (c) { return c.s; }));
          return;
        }
        if (!hdr) return;
        var row = ['', '', '', '', '', ''], n = 0;
        cs.forEach(function (c) {
          if (c.x >= lim) return;
          var best = 0, bd = Infinity, ct = (c.x + c.fim) / 2;
          hdr.forEach(function (h, k) { var d = Math.abs(ct - (h.x + h.fim) / 2); if (d < bd) { bd = d; best = k; } });
          row[best] = row[best] ? row[best] + ' ' + c.s : c.s; n++;
        });
        if (n) out.push(row);
      });
    });
    return achou ? out : null;
  }
  // PDF: reconstrói as linhas [esquerda…, dias…] das grades semanais (a linha do nome pode ficar alguns pontos acima/abaixo da linha de horários)
  function gradePdf(pgs) {
    var out = [];
    pgs = pgs.map(function (lin) {   // usa os trechos originais do PDF (células coladas por pouco espaço seriam juntadas)
      return lin.map(function (l) {
        var cels = [];
        l.cels.forEach(function (c) { (c.its || [c]).forEach(function (t) { cels.push({ s: t.s, x: t.x, fim: t.x + (t.w || String(t.s).length * 5), y: t.y != null ? t.y : l.y }); }); });
        return { y: l.y, cels: cels };
      });
    });
    pgs.forEach(function (lin) {   // legenda de códigos de horário (H1 | Seg–Sex | 08:00 | 11:00 …)
      lin.forEach(function (l) {
        if (l.cels.length >= 4 && RE_CODIGO.test(l.cels[0].s) && l.cels.filter(function (c) { return /^\d{1,2}:\d{2}$/.test(c.s); }).length >= 2) {
          out.push(l.cels.map(function (c) { return c.s; }));
        }
      });
    });
    pgs.forEach(function (lin) {
      var hs = [];
      lin.forEach(function (l, i) { var d = l.cels.filter(function (c) { return ehDia(c.s); }); if (d.length >= 5) hs.push({ i: i, d: d }); });
      hs.forEach(function (h, hi) {
        var fim = hi + 1 < hs.length ? hs[hi + 1].i : lin.length;
        var dcols = h.d.slice().sort(function (a, b) { return a.x - b.x; });
        var x0 = dcols[0].x, xN = dcols[dcols.length - 1].fim;
        var esqT = lin[h.i].cels.filter(function (c) { return c.fim <= x0 + 2 && !ehDia(c.s); }).sort(function (a, b) { return a.x - b.x; });
        var dir = lin[h.i].cels.filter(function (c) { return c.x >= xN - 2 && !ehDia(c.s); });
        function colEsq(c) {
          var best = 0, bd = Infinity;
          esqT.forEach(function (t, k) {
            var d = Math.max(t.x - c.fim, c.x - t.fim, 0);
            if (d < bd) { bd = d; best = k; }
          });
          return best;
        }
        var nE = esqT.length;
        var linhas = [], gridYs = [];
        for (var i = h.i + 1; i < fim; i++) {
          var cels = lin[i].cels, esq = [], vals = dcols.map(function () { return ''; }), g = 0;
          cels.forEach(function (c) {
            if (c.fim <= x0 + 2) { esq.push(c); return; }
            if (c.x > xN + 2) return;
            var bk = -1, bs = -Infinity;
            dcols.forEach(function (d, k) {
              var ov = Math.min(d.fim, c.fim) - Math.max(d.x, c.x);
              if (ov > bs) { bs = ov; bk = k; }
            });
            if (bk >= 0) vals[bk] = vals[bk] ? vals[bk] + ' ' + c.s : c.s;
          });
          vals.forEach(function (v) { if (tipoGrade(v)) g++; });
          linhas.push({ y: lin[i].y, esq: esq, vals: vals, g: g });
          if (g >= 3) gridYs.push(lin[i].y);
        }
        var difs = [];
        for (var q = 1; q < gridYs.length; q++) difs.push(gridYs[q - 1] - gridYs[q]);
        var pitch = mediana(difs, 22), usadas = {};
        // nome que quebra em duas linhas (… DOS / SANTOS): linha só com nome, logo abaixo de outra só com nome, é continuação
        // nome que quebra em 2 ou 3 linhas (… DOS / SANTOS): linhas de nome coladas (≤ 15 pt), quando há outros nomes bem mais afastados
        var nomeLin = linhas.filter(function (L) { return L.esq.length && nomeValido(L.esq.map(function (c) { return c.s; }).join(' '), 1); });
        var maxGap = 0;
        nomeLin.forEach(function (L, k) { if (k) maxGap = Math.max(maxGap, nomeLin[k - 1].y - L.y); });
        var cadeia = [];
        nomeLin.concat([null]).forEach(function (L, k) {
          var ant = k ? nomeLin[k - 1] : null;
          if (L && cadeia.length && ant.y - L.y <= 15 && maxGap >= 2.5 * (ant.y - L.y)) { cadeia.push(L); return; }
          if (cadeia.length > 1) {
            var jj = [];
            cadeia.forEach(function (C) { jj = jj.concat(C.esq); });
            var jun = { s: jj.map(function (c) { return c.s; }).join(' '), x: Math.min.apply(null, jj.map(function (c) { return c.x; })), fim: Math.max.apply(null, jj.map(function (c) { return c.fim; })), y: jj[0].y };
            var alvo = cadeia.filter(function (C) { return C.g >= 3; })[0] || cadeia[0];
            cadeia.forEach(function (C) { C.esq = []; });
            alvo.esq = [jun];
          }
          cadeia = L ? [L] : [];
        });
        linhas.forEach(function (L, idx) {
          if (L.g < 3) return;
          var esq = L.esq;
          if (!esq.length) {
            var bi = -1, bd = pitch * 0.6;
            linhas.forEach(function (N, k) {
              if (N.g >= 3 || !N.esq.length || usadas[k]) return;
              var d = Math.abs(N.y - L.y);
              if (d <= bd) { bd = d; bi = k; }
            });
            if (bi >= 0) { usadas[bi] = 1; esq = linhas[bi].esq; }
          }
          L.row = esq;
        });
        var cabRow = esqT.map(function (t) { return t.s; }).concat(dcols.map(function (d) { return d.s; }));
        var nesq = Math.max(nE, 2);
        while (cabRow.length < nesq + dcols.length) cabRow.splice(Math.max(0, cabRow.length - dcols.length), 0, '');
        out.push(cabRow);
        linhas.forEach(function (L) {
          if (!L.row) return;
          var left = []; for (var k = 0; k < nesq; k++) left.push('');
          var cs = L.row.slice().sort(function (a, b) { return a.x - b.x; });
          cs.forEach(function (c, idx) {
            var k = nE ? colEsq(c) : Math.min(idx, nesq - 1);
            left[k] = left[k] ? left[k] + ' ' + c.s : c.s;
          });
          out.push(left.concat(L.vals));
        });
      });
    });
    return out.some(function (rw) { return rw.some(ehDia); }) ? out : null;
  }


  /* ---------- blocos "rótulo | valor" por funcionário/grupo (planilha de simulação) ---------- */
  var RE_ROT_NOME = /^(funcionario s?|funcionarios|colaborador(es| a)?|empregado s?|empregados|nomes?|trabalhador(es)?)( grupo.*)?$/;
  var RE_ROT_CARGO = /^(cargo( funcao)?|funcao|cargo ou funcao)$/;
  var RE_ROT_SAL = /^salario( r| mensal| base)?$/;
  function rotuloBloco(c) {
    var n = norm(c);
    if (!n || n.length > 40) return null;
    if (RE_ROT_NOME.test(n)) return 'nome';
    if (RE_ROT_CARGO.test(n)) return 'cargo';
    if (RE_ROT_SAL.test(n)) return 'salario';
    return null;
  }
  function blocosParaMatriz(m) {
    var ini = [];
    for (var r = 0; r < m.length; r++) {
      var rot = {}, row = m[r] || [];
      for (var j = 0; j < row.length; j++) { var k = rotuloBloco(row[j]); if (k && rot[k] == null) rot[k] = j; }
      if (rot.nome != null && rot.cargo != null) ini.push({ r: r, rot: rot });
    }
    if (!ini.length) return null;
    // cabeçalho de tabela comum também tem 'Colaborador' e 'Função' na mesma linha: só vale como bloco se vier a tabela de jornada logo abaixo
    // (Entrada | Saída | Retorno | Saída) ou se o mesmo bloco se repetir com o valor ao lado do rótulo
    function temJornada(b) {
      for (var r2 = b.r + 1; r2 < Math.min(m.length, b.r + 12); r2++) {
        var h = m[r2] || [];
        for (var j2 = 0; j2 < h.length; j2++) if (norm(h[j2]) === 'entrada' && /saida/.test(norm(h[j2 + 1])) && /retorno|volta/.test(norm(h[j2 + 2]))) return true;
      }
      return false;
    }
    function valorAoLado(b) {
      var row = m[b.r], c = b.rot.nome, v = row[c + 1];
      return txt(v) !== '' && !rotuloBloco(v) && !Object.keys(mapa([txt(v)])).length && nomeFrouxo(v);
    }
    if (!ini.some(temJornada) && !(ini.length >= 2 && ini.every(valorAoLado))) return null;
    var pessoas = [], vistos = {};
    ini.forEach(function (b, bi) {
      var row = m[b.r], fimR = bi + 1 < ini.length ? ini[bi + 1].r : Math.min(m.length, b.r + 30);
      function valor(campo) {
        var c = b.rot[campo];
        if (c == null) return '';
        for (var j = c + 1; j < row.length; j++) {
          if (rotuloBloco(row[j])) break;
          if (txt(row[j]) !== '') return txt(row[j]);
        }
        var nx = m[b.r + 1];
        // o valor pode estar logo abaixo do rótulo — mas nunca um título da tabela de horários (Dia | Entrada | Saída p/ Intervalo | Retorno...)
        function tituloHorario(x) { return /^(jornada|proposta|dia|entrada|saida|retorno|volta|horas|hora|verificacao|total)( |$)/.test(norm(x)) || nomeSuspeito(x) === 'titulo'; }
        if (nx && b.r + 1 < fimR && txt(nx[c]) !== '' && !rotuloBloco(nx[c]) && !tituloHorario(nx[c]) && !nx.some(function (x) { return norm(x) === 'entrada'; })) return txt(nx[c]);
        return '';
      }
      var nomes = valor('nome'), cargo = valor('cargo'), sal = valor('salario');
      if (!nomes) return;
      // jornada atual: 1ª tabela Entrada | Saída p/ intervalo | Retorno | Saída
      var turnos = {}, melhor = null;
      for (var r2 = b.r + 1; r2 < fimR && !melhor; r2++) {
        var h = m[r2] || [], ce = -1;
        for (var j2 = 0; j2 < h.length; j2++) if (norm(h[j2]) === 'entrada') { ce = j2; break; }
        if (ce < 0 || !/saida/.test(norm(h[ce + 1])) || !/retorno|volta/.test(norm(h[ce + 2])) || !/saida/.test(norm(h[ce + 3]))) continue;
        for (var r3 = r2 + 1; r3 < Math.min(fimR, r2 + 8); r3++) {
          var d = m[r3] || [];
          var tx = [d[ce], d[ce + 1], d[ce + 2], d[ce + 3]].map(function (x) { return txt(x); });
          if (!/^\d{1,2}[:hH]\d{2}/.test(tx[0])) continue;
          var t = montaTurno(temposDe(tx.filter(function (x) { return x !== ''; }).join(' ')));
          if (t) { var ch = chaveTurno(t); (turnos[ch] = turnos[ch] || { t: t, n: 0 }).n++; }
        }
        Object.keys(turnos).forEach(function (ch) { if (!melhor || turnos[ch].n > melhor.n) melhor = turnos[ch]; });
        break;
      }
      nomes.split(/\s*(?:;|\n| \/ )\s*/).forEach(function (nm) {
        nm = txt(nm).replace(/\s*[–—-]\s*semana\s*\d+\b.*$/i, '').replace(/\s*\([^)]*\d{1,2}\/\d{1,2}[^)]*\)\s*$/, '');   // 'Fulana – Semana 2 (28/12 a 03/01)' (um bloco por pessoa e semana)
        var k = norm(nm);
        if (!nomeFrouxo(nm) || vistos[k]) return;
        vistos[k] = 1;
        pessoas.push([nm, cargo, sal, melhor ? textoTurno(melhor.t) : '']);
      });
    });
    if (pessoas.length < 1) return null;
    var out = [['Nome', 'Cargo', 'Salário', 'Horário']].concat(pessoas);
    out._grade = { blocos: ini.length, titulos: true, porBloco: true };
    return out;
  }
  function matrizEspecial(m) { return blocosParaMatriz(m) || gradeParaMatriz(m); }

  function limpaSaida(r) { delete r._ratio; delete r._fraca; if (!r.suspeitas) r.suspeitas = []; return r; }
  // 'COLABORADOR/FUNÇÃO' numa coluna só, com 'NOME / CARGO' em cada linha: separa em duas colunas
  function separaNomeCargo(m) {
    for (var r = 0; r < Math.min(m.length, 15); r++) {
      var mp = mapa(m[r] || []);
      if (!(mp.nome && (mp.cargo ? mp.cargo.col === mp.nome.col : /(^| )(funcao|cargo)( |$)/.test(norm(m[r][mp.nome.col]))))) continue;
      var c = mp.nome.col, nc = larguraDe(m), n = 0, i;
      for (i = r + 1; i < m.length; i++) if (/\S\s*\/\s*\S|\s[-–—]\s/.test(txt(m[i][c]))) n++;
      if (n < 2) return m;
      var res = m.map(function (row, k) {
        row = row.slice(); while (row.length < nc) row.push('');
        if (k === r) { row[c] = 'Colaborador'; row.push('Função'); }
        else if (k > r) {
          var t = txt(row[c]), mm = /^(.+?)\s+[\/–—-]\s+(.+)$/.exec(t) || /^([^\/]+?)\s*\/\s*(.+)$/.exec(t);
          if (mm) { row[c] = mm[1].trim(); row.push(mm[2].trim()); } else row.push('');
        } else row.push('');
        return row;
      });
      return res;
    }
    return m;
  }
  function tabela(matriz, mapaExp) {
    var m = limita((matriz || []).filter(Array.isArray)).m;
    if (!mapaExp) m = separaNomeCargo(m);
    if (mapaExp && typeof mapaExp === 'object') return limpaSaida(aplicaMapa(m, mapaExp));
    var gm = matrizEspecial(m);
    if (gm) {
      var rg = limpaSaida(modoTabela(gm));
      if (rg.linhas.length >= 1) {
        if (!gm._grade.titulos) rg.confianca = 'baixa';
        return rg;
      }
    }
    var a = modoTabela(m), b = modoFicha(m);
    var aRotulos = a.linhas.some(function (l) { return rotuloExato(l.nome); });   // "Cargo", "Salário" lidos como nomes = é ficha
    var na = aRotulos ? 0 : a.linhas.length;
    var r = (b.linhas.length > na || (b.linhas.length > 0 && a.confianca === 'baixa' && b.linhas.length >= na)) ? b : a;
    // uma pessoa por coluna (rótulos na 1ª coluna): vira de lado e lê como tabela
    if (r.linhas.length < 2 && m.length >= 2 && m.length <= 40) {
      var vis = {}; m.forEach(function (l) { var rr = rotuloExato(l[0]); if (rr) vis[rr] = 1; });
      var rot = Object.keys(vis).length;
      if (rot >= 2 && m.some(function (l) { return rotuloExato(l[0]) === 'nome'; })) {
        var nc = 0; m.forEach(function (l) { if (l.length > nc) nc = l.length; });
        var tr = [];
        for (var j = 0; j < nc; j++) tr.push(m.map(function (l) { return l[j] == null ? '' : l[j]; }));
        var t2 = modoTabela(tr);
        if (t2.linhas.length > r.linhas.length) r = t2;
      }
    }
    if (!r.linhas.length) {
      var uns = m.filter(function (l) { return !vazia(l); });
      var bons = uns.filter(function (l) { var ne = l.filter(function (x) { return txt(x) !== ''; }); return ne.length === 1 && nomeValido(limpaCodigo(ne[0]), 2) && !RE_RUIDO.test(sem(ne[0])); });
      if (bons.length >= 2 && bons.length >= uns.length * 0.6) {
        var j0 = 0; while (j0 < bons[0].length && txt(bons[0][j0]) === '') j0++;
        var r3 = aplicaMapa(m, { cabecalho: -1, colunas: { nome: j0 } });
        if (r3.linhas.length) { r3.confianca = 'baixa'; r3.avisos.unshift('Só encontrei os nomes — preencha o resto na tabela'); r = r3; }
      }
    }
    // nada achado (ex.: escala em grade com os dias na 1ª coluna e as frases "A e B folgam" na 2ª): tenta cada coluna como a dos nomes
    if (!r.linhas.length) {
      var ncT = 0, melhorC = null;
      m.forEach(function (l) { if (l.length > ncT) ncT = l.length; });
      for (var jc = 0; jc < Math.min(ncT, 12); jc++) {
        var rc;
        try { rc = aplicaMapa(m, { cabecalho: -1, colunas: { nome: jc } }); } catch (eC) { rc = null; }
        if (rc && rc.linhas.length >= 2 && (!melhorC || rc.linhas.length > melhorC.linhas.length)) melhorC = rc;
      }
      if (melhorC) { melhorC.confianca = 'baixa'; r = melhorC; }
    }
    if (!r.linhas.length && !(r.suspeitas && r.suspeitas.length) && a.suspeitas && a.suspeitas.length) r.suspeitas = a.suspeitas;
    return limpaSaida(r);
  }

  /* ---------- CSV / texto ---------- */
  function detectaSep(t) {
    var linhas = t.split(/\r\n|\n|\r/).filter(function (l) { return l.trim() !== ''; }).slice(0, 60);
    if (!linhas.length) return ';';
    var seps = [';', '\t', '|', ','], freq = {};
    seps.forEach(function (s) { freq[s] = {}; });
    linhas.forEach(function (l) {
      var q = false, c = { ';': 0, '\t': 0, '|': 0, ',': 0 };
      for (var i = 0; i < l.length; i++) {
        var ch = l[i];
        if (ch === '"') q = !q;
        else if (!q && c[ch] != null) c[ch]++;
      }
      seps.forEach(function (s) { if (c[s] > 0) freq[s][c[s]] = (freq[s][c[s]] || 0) + 1; });
    });
    var best = null, bestF = 0, bestS = 0;
    seps.forEach(function (s) {
      var f = 0, sc = 0;
      Object.keys(freq[s]).forEach(function (k) { var v = freq[s][k] * (+k); if (v > sc) { sc = v; f = freq[s][k]; } });
      if (sc > bestS) { bestS = sc; bestF = f; best = s; }
    });
    if (best === null || (bestF < 2 && linhas.length > 2)) return null;
    if (best === ',') {   // vírgula decimal em relatório de colunas alinhadas não é separador
      var larg = linhas.filter(function (l) { return /\S(\t|\s{2,})\S/.test(l); }).length;
      if (larg > bestF) return null;
    }
    return best;
  }
  function parseCsv(t, sep) {
    t = String(t).replace(/^﻿/, '');
    if (sep === undefined) sep = detectaSep(t);
    if (sep === null) {   // colunas alinhadas por 2+ espaços (ou TAB)
      return t.split(/\r\n|\n|\r/).map(function (l) { return l.replace(/\s+$/, '').split(/\t|\s{2,}/).map(function (c) { return c.trim(); }); })
        .filter(function (r) { return r.some(function (c) { return c !== ''; }); });
    }
    var rows = [], row = [], cur = '', q = false, i = 0, n = t.length;
    while (i < n) {
      var ch = t[i];
      if (q) {
        if (ch === '"') {
          if (t[i + 1] === '"') { cur += '"'; i += 2; continue; }
          q = false; i++; continue;
        }
        cur += ch; i++; continue;
      }
      if (ch === '"' && cur.trim() === '') { q = true; cur = ''; i++; continue; }
      if (ch === sep) { row.push(cur); cur = ''; i++; continue; }
      if (ch === '\r') { if (t[i + 1] !== '\n') { row.push(cur); rows.push(row); row = []; cur = ''; } i++; continue; }
      if (ch === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; i++; continue; }
      cur += ch; i++;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows.map(function (r) { return r.map(function (c) { return c.trim(); }); });
  }

  /* ---------- limites duros ---------- */
  function limita(m) {
    var L = lim(), cortou = false, out = [];
    for (var i = 0; i < m.length; i++) {
      if (i >= L.linhas) { cortou = true; break; }
      var r = m[i];
      if (!Array.isArray(r)) continue;
      var n = r.length;
      if (n > L.colunas) { n = L.colunas; cortou = true; }
      var nr = new Array(n);
      for (var j = 0; j < n; j++) {
        var v = r[j];
        if (typeof v === 'string' && v.length > MAX_CEL) { v = v.slice(0, MAX_CEL); cortou = true; }
        nr[j] = v;
      }
      out.push(nr);
    }
    return { m: out, cortou: cortou };
  }

  /* ---------- bruto (matriz de exibição) ---------- */
  function paraBruto(m) {
    var out = [], larg = 0, i;
    for (i = 0; i < m.length && i < MAX_LINHAS_BRUTO; i++) {
      var r = m[i].map(function (c) { return T(c, 120); });
      out.push(r);
      if (r.length > larg) larg = r.length;
    }
    while (out.length && out[out.length - 1].every(function (c) { return c === ''; })) out.pop();
    out.forEach(function (r) { while (r.length < larg) r.push(''); });
    return out;
  }
  function resultado(abas, escolhida) {
    // abas: [{ nome, matriz, res }]; escolhe a que rende mais pessoas
    var melhor = 0;
    var visiveis = abas.some(function (a) { return !a.oculta && a.res.linhas.length > 0; });
    // blocos "rótulo | valor" por funcionário são estrutura certa: valem mais que uma tabela qualquer (ex.: legendas lidas como nomes)
    var porBloco = abas.some(function (a) { return a.res._blocos && a.res.linhas.length > 0; });
    if (porBloco) melhor = abas.findIndex(function (a) { return a.res._blocos && a.res.linhas.length > 0; });
    abas.forEach(function (a, i) {
      if (porBloco && !a.res._blocos) return;
      if (visiveis && a.oculta) return;
      if (visiveis && abas[melhor].oculta) melhor = i;
      if (a.res.linhas.length > abas[melhor].res.linhas.length) melhor = i;
    });
    // empate: fica com a aba que traz mais salários e horários
    var rico = function (a) { var n = 0; a.res.linhas.forEach(function (l) { if (l.salario != null) n += 2; if (l.turno) n += 1; }); return n; };
    abas.forEach(function (a, i) {
      if (visiveis && a.oculta) return;
      if (porBloco && !a.res._blocos) return;
      if (a.res.linhas.length === abas[melhor].res.linhas.length && rico(a) > rico(abas[melhor])) melhor = i;
    });
    if (escolhida != null) melhor = escolhida;
    var r = abas[melhor].res;
    // completa o que falta (salário, horário, cargo…) com a mesma pessoa em outras abas do arquivo
    if (escolhida == null && abas.length > 1) {
      var outras = {};
      abas.forEach(function (a, i) {
        if (i === melhor) return;
        a.res.linhas.forEach(function (l) { var k = norm(l.nome); if (k && !outras[k]) outras[k] = l; });
      });
      var preenchidos = 0;
      r.linhas.forEach(function (l) {
        var o = outras[norm(l.nome)];
        if (!o) return;
        ['salario', 'turno', 'cargo', 'grupo', 'horasSemanais'].forEach(function (c) {
          if ((l[c] == null || l[c] === '') && o[c] != null && o[c] !== '') { l[c] = o[c]; preenchidos++; }
        });
      });
      if (preenchidos && r.linhas.some(function (l) { return l.salario != null; })) {
        r.avisos = r.avisos.filter(function (a) { return !/^Salário não encontrado/.test(a) && !/ sem salário/.test(a); });
        var semS = r.linhas.filter(function (l) { return l.salario == null; }).length;
        if (semS) r.avisos.push(semS + ' sem salário — preencha na tabela');
      }
    }
    return {
      linhas: r.linhas, suspeitas: r.suspeitas || [], avisos: r.avisos, mapa: r.mapa, confianca: r.confianca,
      bruto: {
        abas: abas.map(function (a) { return { nome: a.nome, matriz: a.bruta }; }),
        aba: melhor, mapa: r.mapa, confianca: r.confianca
      }
    };
  }
  function abaDe(nome, matriz) {
    var lm = limita(matriz), gm = matrizEspecial(lm.m), res;
    if (gm) {
      res = limpaSaida(modoTabela(gm));
      if (res.linhas.length >= 1) { res._blocos = !!gm._grade.porBloco; if (!gm._grade.titulos) res.confianca = 'baixa'; lm = { m: gm, cortou: lm.cortou }; }
      else { gm = null; res = tabela(lm.m); }
    } else res = tabela(lm.m);
    if (lm.cortou) res.avisos.push('Arquivo muito grande — li só o começo');
    return { nome: T(nome, 60), bruta: paraBruto(lm.m), res: res };
  }
  function texto(s, nomeArquivo) {
    return resultado([abaDe('Planilha', parseCsv(s))]);
  }

  /* ---------- decodificação e detecção do tipo ---------- */
  function lerBuffer(file) {
    if (file.arrayBuffer) return file.arrayBuffer();
    return new Promise(function (ok, err) {
      var fr = new FileReader();
      fr.onload = function () { ok(fr.result); };
      fr.onerror = function () { err(new Error('Não consegui ler o arquivo')); };
      fr.readAsArrayBuffer(file);
    });
  }
  function decodifica(buf) {
    var b = new Uint8Array(buf);
    if (b.length >= 2 && b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder('utf-16le').decode(b.subarray(2));
    if (b.length >= 2 && b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder('utf-16be').decode(b.subarray(2));
    if (b.length >= 4 && b[1] === 0 && b[3] === 0 && b[0] !== 0) return new TextDecoder('utf-16le').decode(b);
    var t = new TextDecoder('utf-8').decode(b);
    if (t.indexOf('�') >= 0) {
      try { t = new TextDecoder('windows-1252').decode(b); } catch (e) { /* mantém */ }
    }
    return t;
  }
  // confere o esqueleto do zip/OLE antes de entregar à biblioteca (arquivo estragado pode travar o leitor)
  function estruturaRuim(buf, tipo) {
    var b = new Uint8Array(buf), msg = 'Arquivo corrompido — salve de novo como Excel (.xlsx) ou CSV';
    if (tipo === 'ole') {
      if (b.length < 512 || b[28] !== 0xFE || b[29] !== 0xFF || (b[30] !== 9 && b[30] !== 12)) return msg;
      return null;
    }
    var fim = Math.max(0, b.length - 65557), eocd = -1;
    for (var i = b.length - 22; i >= fim; i--) {
      if (b[i] === 0x50 && b[i + 1] === 0x4B && b[i + 2] === 5 && b[i + 3] === 6) { eocd = i; break; }
    }
    if (eocd < 0) return msg;
    var dv = new DataView(buf), n = dv.getUint16(eocd + 10, true), off = dv.getUint32(eocd + 16, true);
    if (n < 1 || off + 46 > b.length || dv.getUint32(off, true) !== 0x02014b50) return msg;
    return zipPesado(b, dv, n, off);
  }
  /* bomba de descompressão: soma os tamanhos declarados no diretório central antes de abrir (limites: 60 MB, 2.000 entradas, razão 200 acima de 5 MB; Zip64 recusado) */
  function zipPesado(b, dv, n, off) {
    var grande = 'Arquivo grande demais para ler com segurança.', ilegivel = 'Arquivo corrompido — salve de novo como Excel (.xlsx) ou CSV';
    if (n > 2000) return grande;
    if (n === 0xFFFF || off === 0xFFFFFFFF) return grande;
    var soma = 0;
    for (var k = 0; k < n; k++) {
      if (off + 46 > b.length || dv.getUint32(off, true) !== 0x02014b50) return ilegivel;
      var cs = dv.getUint32(off + 20, true), us = dv.getUint32(off + 24, true);
      var nl = dv.getUint16(off + 28, true), el = dv.getUint16(off + 30, true), cl = dv.getUint16(off + 32, true);
      if (cs === 0xFFFFFFFF || us === 0xFFFFFFFF) return grande;
      if (us > 5 * 1048576 && us / Math.max(cs, 1) > 200) return grande;
      soma += us;
      if (soma > 60 * 1048576) return grande;
      off += 46 + nl + el + cl;
    }
    return null;
  }
  function tipoPeloConteudo(buf) {
    var b = new Uint8Array(buf.slice(0, 16));
    function ini(a) { for (var i = 0; i < a.length; i++) if (b[i] !== a[i]) return false; return true; }
    if (ini([0x25, 0x50, 0x44, 0x46])) return 'pdf';
    if (ini([0x50, 0x4B, 0x03, 0x04]) || ini([0x50, 0x4B, 0x05, 0x06])) return 'zip';
    if (ini([0xD0, 0xCF, 0x11, 0xE0])) return 'ole';
    if (ini([0x89, 0x50, 0x4E, 0x47]) || ini([0xFF, 0xD8, 0xFF]) || ini([0x47, 0x49, 0x46, 0x38]) || ini([0x42, 0x4D]) && b.length > 10 && b[6] === 0) return 'imagem';
    if (ini([0x52, 0x49, 0x46, 0x46]) && b[8] === 0x57) return 'imagem';
    return 'texto';
  }

  /* ---------- HTML / XML 2003 sem biblioteca ---------- */
  function htmlAbas(t) {
    var doc = new DOMParser().parseFromString(t, 'text/html'), abas = [];
    var tabs = doc.querySelectorAll('table');
    for (var k = 0; k < tabs.length; k++) {
      var mat = [], trs = tabs[k].rows;
      for (var i = 0; i < trs.length; i++) {
        var row = [], cs = trs[i].cells;
        for (var j = 0; j < cs.length; j++) {
          row.push((cs[j].textContent || '').replace(/\s+/g, ' ').trim());
          var span = parseInt(cs[j].getAttribute('colspan'), 10) || 1;
          for (var s = 1; s < span; s++) row.push('');
        }
        mat.push(row);
      }
      if (mat.length >= 2) abas.push({ nome: 'Tabela ' + (k + 1), matriz: mat });
    }
    if (!abas.length) {
      var linhas = (doc.body ? doc.body.textContent : t).split(/\r?\n/);
      abas.push({ nome: 'Texto', matriz: parseCsv(linhas.join('\n')) });
    }
    return abas;
  }
  function xmlAbas(t) {
    var doc = new DOMParser().parseFromString(t, 'text/xml'), abas = [];
    var ws = doc.getElementsByTagNameNS('*', 'Worksheet');
    function idx(el) {
      for (var i = 0; i < el.attributes.length; i++) if (/(^|:)Index$/.test(el.attributes[i].name)) return parseInt(el.attributes[i].value, 10);
      return null;
    }
    for (var w = 0; w < ws.length; w++) {
      var rows = ws[w].getElementsByTagNameNS('*', 'Row'), mat = [];
      for (var i = 0; i < rows.length; i++) {
        var cells = rows[i].getElementsByTagNameNS('*', 'Cell'), row = [], pos = 0;
        for (var j = 0; j < cells.length; j++) {
          var ix = idx(cells[j]);
          if (ix) while (pos < ix - 1) { row.push(''); pos++; }
          var d = cells[j].getElementsByTagNameNS('*', 'Data')[0];
          row.push(d ? (d.textContent || '').trim() : '');
          pos++;
        }
        mat.push(row);
      }
      if (mat.length) abas.push({ nome: ws[w].getAttribute('ss:Name') || ws[w].getAttribute('Name') || 'Planilha ' + (w + 1), matriz: mat });
    }
    return abas;
  }

  /* ---------- Excel (SheetJS) ---------- */
  function numBr(v) {
    if (v === Math.floor(v)) return String(v);
    var r = Math.round(v * 100) / 100, s;
    if (Math.abs(r - v) < 1e-9) {
      s = r.toFixed(2).split('.');
      s[0] = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
      return s.join(',');
    }
    return String(v).replace('.', ',');
  }
  function p2(n) { return ('0' + n).slice(-2); }
  function textoCelula(X, cell) {
    if (cell == null) return '';
    var v = cell.v;
    if (v == null) return '';
    if (cell.t === 'e') return '';
    if (cell.t === 'd' && v instanceof Date) return p2(v.getDate()) + '/' + p2(v.getMonth() + 1) + '/' + v.getFullYear();
    if (cell.t === 'n') {
      if (cell.z && X.SSF && X.SSF.is_date && X.SSF.is_date(cell.z)) {
        var d = X.SSF.parse_date_code(v);
        if (d) {
          if (v < 1) return p2(d.H) + ':' + p2(d.M);
          return p2(d.d) + '/' + p2(d.m) + '/' + d.y;
        }
      }
      return numBr(v);
    }
    return String(v).slice(0, MAX_CEL).replace(/[ ]/g, ' ').trim();
  }
  function abaParaMatriz(X, ws) {
    var ref = ws['!ref'];
    if (!ref) return [];
    var rg = X.utils.decode_range(ref), out = [], r, c;
    var fim = Math.min(rg.e.r, rg.s.r + lim().linhas - 1), ultC = Math.min(rg.e.c, rg.s.c + lim().colunas - 1);
    for (r = rg.s.r; r <= fim; r++) {
      var row = [];
      for (c = rg.s.c; c <= ultC; c++) row.push(textoCelula(X, ws[X.utils.encode_cell({ r: r, c: c })]));
      out.push(row);
    }
    (ws['!merges'] || []).forEach(function (mg) {
      if (mg.s.c !== mg.e.c || mg.e.r <= mg.s.r) return;   // só mesclagem vertical
      var src = out[mg.s.r - rg.s.r];
      if (!src) return;
      var v = src[mg.s.c - rg.s.c];
      for (var rr = mg.s.r + 1; rr <= mg.e.r; rr++) {
        var lin = out[rr - rg.s.r];
        if (lin) lin[mg.s.c - rg.s.c] = v;
      }
    });
    return out;
  }
  function mensagemExcel(e) {
    var s = String(e && e.message || e);
    if (/password-protected|is encrypted|encrypted/i.test(s)) return 'Arquivo protegido por senha';
    return 'Não consegui ler este arquivo — salve como Excel (.xlsx) ou CSV e tente de novo';
  }
  function leExcel(buf) {
    return carregar('xlsx').then(function () {
      var X = window.XLSX;
      if (!X) throw new Error('Não consegui carregar o leitor deste tipo de arquivo');
      var wb;
      try {
        wb = X.read(new Uint8Array(buf), {
          type: 'array', cellDates: false, cellNF: true, cellFormula: false, cellHTML: false, cellStyles: false,
          bookVBA: false, WTF: false, sheetRows: lim().linhas + 1
        });
      } catch (e) { throw new Error(mensagemExcel(e)); }
      var abas = [];
      wb.SheetNames.slice(0, 30).forEach(function (nome) {
        var m = abaParaMatriz(X, wb.Sheets[nome]);
        if (m.some(function (r) { return !vazia(r); })) {
          var ab = abaDe(nome, m), vs = wb.Workbook && wb.Workbook.Sheets;
          var idx = wb.SheetNames.indexOf(nome);
          if (vs && vs[idx] && vs[idx].Hidden) ab.oculta = true;
          abas.push(ab);
        }
      });
      if (!abas.length) throw new Error('Arquivo vazio');
      return resultado(abas);
    });
  }

  /* ---------- PDF ---------- */
  var RE_MOEDA_PDF = /^(R\$\s*)?\d{1,3}(\.\d{3})*,\d{2}$/;
  function pdfLinhas(pagina) {
    var it = pagina.filter(function (i) { return i && i.s != null && String(i.s).trim() !== ''; })
      .sort(function (a, b) { return (b.y - a.y) || (a.x - b.x); });
    var grupos = [], cur = null;
    it.forEach(function (i) {
      if (cur && Math.abs(cur.y - i.y) <= 3) cur.itens.push(i);
      else { cur = { y: i.y, itens: [i] }; grupos.push(cur); }
    });
    return grupos.map(function (g) {
      g.itens.sort(function (a, b) { return a.x - b.x; });
      var cels = [];
      g.itens.forEach(function (i) {
        var s = String(i.s).trim(), fim = i.x + (i.w || s.length * 5);
        var ult = cels[cels.length - 1];
        var colado = ult && i.x - ult.fim > 1 && (RE_MOEDA_PDF.test(s) !== RE_MOEDA_PDF.test(ult.s));
        // número de ordem (QTD, nº) seguido de nome: são colunas diferentes
        var ordem = ult && /^\d{1,3}$/.test(ult.s) && /^[A-Za-zÀ-ÿ]/.test(s) && ult.its.length === 1;
        if (ult && i.x - ult.fim <= 5 && !colado && !ordem) {
          ult.s += (i.x - ult.fim > 0.5 ? ' ' : '') + s;
          ult.fim = Math.max(ult.fim, fim);
          ult.its.push({ s: s, x: i.x, w: i.w || s.length * 5, y: i.y });
        } else cels.push({ s: s, x: i.x, fim: fim, y: i.y, its: [{ s: s, x: i.x, w: i.w || s.length * 5, y: i.y }] });
      });
      return { y: g.y, cels: cels };
    });
  }
  function mediana(v, padrao) {
    if (!v.length) return padrao;
    v = v.slice().sort(function (a, b) { return a - b; });
    return v[Math.floor(v.length / 2)];
  }
  var RE_NUMERICO = /^[\d.,\/:\-\sR$%]+$/;
  var RE_RODAPE = /^(pagina|pag\b|folha)/;
  // Modo "dados": as colunas vêm do alinhamento das células de dados (início/fim em x) e cada título é ligado à coluna com que
  // mais se sobrepõe. Serve para cabeçalhos centralizados e colados uns nos outros, em que o x do título não coincide com o do dado.
  function colunasDeDados(dados, banda) {
    var todas = [];
    dados.forEach(function (cs) { cs.forEach(function (c) { todas.push(c); }); });
    if (!todas.length) return null;
    todas.sort(function (a, b) { return a.x - b.x; });
    var gs = [];
    todas.forEach(function (c) {
      var u = gs[gs.length - 1];
      if (u && c.x - u.max <= 3) { u.cs.push(c); u.max = c.x; } else gs.push({ cs: [c], max: c.x });
    });
    gs.forEach(function (g) {
      g.ini = g.cs[0].x;
      g.fim = mediana(g.cs.map(function (c) { return c.fim; }), g.ini + 1);
    });
    // junta grupos de mesma borda direita (números alinhados à direita) ou que se sobrepõem bastante (texto centralizado)
    var mudou = true;
    while (mudou) {
      mudou = false;
      for (var i = 0; i < gs.length && !mudou; i++) {
        for (var j = i + 1; j < gs.length && !mudou; j++) {
          var A = gs[i], B = gs[j];
          var ov = Math.min(A.fim, B.fim) - Math.max(A.ini, B.ini), mn = Math.min(A.fim - A.ini, B.fim - B.ini);
          if (Math.abs(A.fim - B.fim) <= 3 || (ov > 0 && ov >= 0.5 * mn)) {
            A.cs = A.cs.concat(B.cs); A.ini = Math.min(A.ini, B.ini); A.fim = Math.max(A.fim, B.fim);
            gs.splice(j, 1); mudou = true;
          }
        }
      }
    }
    gs.sort(function (a, b) { return a.ini - b.ini; });
    if (gs.length < 2) return null;
    var titulos = gs.map(function () { return []; });
    banda.forEach(function (it) {
      var ini = it.x, fim = it.x + (it.w || String(it.s).length * 5), k, melhor = 0, bs = -Infinity;
      for (k = 0; k < gs.length; k++) {
        var ov = Math.min(gs[k].fim, fim) - Math.max(gs[k].ini, ini);
        var sc = ov > 0 ? ov : ov - 1000;
        if (sc > bs) { bs = sc; melhor = k; }
      }
      titulos[melhor].push(it);
    });
    gs.forEach(function (g, k) { g.cs.forEach(function (c) { c.col = k; }); });
    return gs.map(function (g, k) {
      return titulos[k].sort(function (a, b) { return (b.y - a.y) || (a.x - b.x); }).map(function (t) { return String(t.s).trim(); }).join(' ');
    });
  }
  // lê as colunas pelo cabeçalho (que pode ter títulos em 2 linhas) e junta células quebradas em registros
  function pdfComCabecalho(pgs, hp, h, modo) {
    var L = pgs[hp], hy = L[h.i].y, BANDA = 9, i, j;
    var banda = [], bandaItens = [];
    L.forEach(function (l) { l.cels.forEach(function (c) { if (Math.abs(c.y - hy) <= BANDA) { banda.push(c); (c.its || []).forEach(function (t) { bandaItens.push(t); }); } }); });
    banda.sort(function (a, b) { return a.x - b.x; });
    var cols = [];
    banda.forEach(function (c) {
      for (var k = 0; k < cols.length; k++) {
        var g = cols[k], ov = Math.min(g.fim, c.fim) - Math.max(g.ini, c.x), mn = Math.min(g.fim - g.ini, c.fim - c.x);
        if (ov > 0.5 * mn || Math.abs(g.ini - c.x) <= 3) { g.cels.push(c); g.ini = Math.min(g.ini, c.x); g.fim = Math.max(g.fim, c.fim); return; }
      }
      cols.push({ ini: c.x, fim: c.fim, cels: [c] });
    });
    cols.sort(function (a, b) { return a.ini - b.ini; });
    var titulos = cols.map(function (g) {
      return g.cels.sort(function (a, b) { return b.y - a.y; }).map(function (c) { return c.s; }).join(' ');
    });
    var mpT = mapa(titulos);
    function colDe(c) {
      var r = 0;
      for (var k = 0; k < cols.length; k++) if (cols[k].ini <= c.x + 6) r = k;
      return r;
    }

    var dados = [];
    pgs.forEach(function (lin, p) {
      var corte = null;
      if (p === hp) corte = hy - BANDA;
      else {
        for (var q = 0; q < lin.length; q++) {
          var mp = mapa(lin[q].cels.map(function (c) { return c.s; }));
          if (mp.nome && pontos(mp) >= 3) { corte = lin[q].y - BANDA; break; }
        }
      }
      var cs = [];
      lin.forEach(function (l) {
        if (!l.cels.length || /^(sub\s*-?\s*)?total\b/.test(sem(l.cels[0].s))) return;
        l.cels.forEach(function (c) {
          if (corte != null && c.y > corte) return;
          if (RE_RODAPE.test(sem(c.s))) return;
          if (modo !== 'dados') c.col = colDe(c);
          cs.push(c);
        });
      });
      dados.push(cs);
    });
    if (modo === 'dados') {
      var tt = colunasDeDados(dados, bandaItens);
      if (!tt) return null;
      titulos = tt;
      cols = tt.map(function () { return {}; });
      mpT = mapa(titulos);
    }

    var melhor = -1, melhorN = 0;
    for (j = 0; j < cols.length; j++) {
      var n = 0, num = 0;
      dados.forEach(function (cs) { cs.forEach(function (c) { if (c.col === j) { n++; if (RE_NUMERICO.test(c.s)) num++; } }); });
      if (n >= 1 && num >= n * 0.9) {
        var pref = mpT.salario && mpT.salario.col === j ? 0.5 : 0;
        if (n + pref > melhorN) { melhor = j; melhorN = n + pref; }
      }
    }
    var vazioRow = function () { return cols.map(function () { return ''; }); };
    var rows = [];
    function junta(row, cs) {
      cs.sort(function (a, b) { return (b.y - a.y) || (a.x - b.x); }).forEach(function (c) {
        row[c.col] = row[c.col] ? row[c.col] + ' ' + c.s : c.s;
      });
    }
    if (melhor >= 0) {
      dados.forEach(function (cs) {
        var anc = cs.filter(function (c) { return c.col === melhor; }).sort(function (a, b) { return b.y - a.y; });
        if (!anc.length) return;
        var difs = [];
        for (i = 1; i < anc.length; i++) difs.push(anc[i - 1].y - anc[i].y);
        var lim = 0.75 * mediana(difs, 30);
        var grupos = anc.map(function () { return []; });
        cs.forEach(function (c) {
          var bi = 0, bd = Infinity;
          anc.forEach(function (a, k) { var d = Math.abs(a.y - c.y); if (d < bd) { bd = d; bi = k; } });
          if (bd <= lim) grupos[bi].push(c);
        });
        grupos.forEach(function (g) { var r = vazioRow(); junta(r, g); rows.push(r); });
      });
    } else {
      var textoCols = [];
      ['nome', 'cargo', 'grupo'].forEach(function (f) { if (mpT[f]) textoCols.push(mpT[f].col); });
      dados.forEach(function (cs) {
        var linhas = [];
        cs.sort(function (a, b) { return (b.y - a.y) || (a.x - b.x); }).forEach(function (c) {
          var u = linhas[linhas.length - 1];
          if (u && Math.abs(u.y - c.y) <= 3) u.cs.push(c); else linhas.push({ y: c.y, cs: [c] });
        });
        linhas.forEach(function (l) {
          var cont = rows.length > 0 && l.cs.every(function (c) { return textoCols.indexOf(c.col) >= 0 && !/\d/.test(c.s); });
          if (cont) junta(rows[rows.length - 1], l.cs);
          else { var r = vazioRow(); junta(r, l.cs); rows.push(r); }
        });
      });
    }
    return [titulos].concat(rows);
  }
  // devolve matrizes candidatas reconstruídas do PDF
  function pdfMatrizes(paginas) {
    var pgs = paginas.map(pdfLinhas), linhas = [], hp = -1, h = null;
    pgs.forEach(function (l) { linhas = linhas.concat(l); });
    for (var p = 0; p < pgs.length && !h; p++) {
      var hh = achaCab(pgs[p].map(function (l) { return l.cels.map(function (c) { return c.s; }); }));
      if (hh && hh.col.nome != null) { h = hh; hp = p; }
    }
    if (h) {
      var nd = pdfComCabecalho(pgs, hp, h, 'dados'), ant = pdfComCabecalho(pgs, hp, h, 'cab');
      return nd ? [nd, ant] : [ant];
    }
    var rows = [['Nome', 'Salário']];
    linhas.forEach(function (l) {
      var nome = '', sal = '';
      l.cels.forEach(function (c) {
        if (nomeValido(limpaCodigo(c.s), 2) && c.s.length > nome.length) nome = limpaCodigo(c.s);
        if (RE_MOEDA_PDF.test(c.s)) sal = c.s;
      });
      if (nome) rows.push([nome, sal]);
    });
    var cels = linhas.map(function (l) { return l.cels.map(function (c) { return c.s; }); });
    return [rows.length > 1 ? rows : [], cels];
  }
  // texto colado pelo leitor de PDF: 'VENDEDORA1.850,00' vira dois trechos
  function separaColados(paginas) {
    var re = new RegExp('^(.*[' + LET + '])(\\d{1,3}(?:\\.\\d{3})*,\\d{2})$');
    return paginas.map(function (pg) {
      var out = [];
      pg.forEach(function (i) {
        var t = String(i && i.s != null ? i.s : ''), m = re.exec(t.trim());
        if (m && i.w > 0 && m[1].trim().length >= 2) {
          var f = m[1].length / t.trim().length;
          out.push({ s: m[1], x: i.x, y: i.y, w: i.w * f });
          out.push({ s: m[2], x: i.x + i.w * f, y: i.y, w: i.w * (1 - f) });
        } else out.push(i);
      });
      return out;
    });
  }
  function tabelaPdf(paginas) {
    paginas = separaColados(paginas);
    var total = 0;
    paginas.forEach(function (p) { p.forEach(function (i) { total += String(i.s || '').trim().length; }); });
    if (total < 20) {
      return { linhas: [], avisos: ['PDF sem texto: exporte em Excel ou digite a lista'], mapa: { cabecalho: -1, colunas: {} }, confianca: 'baixa',
        bruto: { abas: [{ nome: 'PDF', matriz: [] }], aba: 0, mapa: { cabecalho: -1, colunas: {} }, confianca: 'baixa' } };
    }
    var cands = pdfMatrizes(paginas), melhor = null;
    var pgsL = paginas.map(pdfLinhas), bp = blocosPdf(pgsL);
    if (bp) { var ab = abaDe('PDF', bp); if (ab.res.linhas.length >= 1) melhor = ab; }
    var gp = melhor ? null : gradePdf(pgsL);
    if (gp) { var ag = abaDe('PDF', gp); if (ag.res.linhas.length >= 2) melhor = ag; }
    if (!melhor) cands.forEach(function (c) {
      if (!c.length) return;
      var a = abaDe('PDF', c);
      if (!melhor || a.res.linhas.length > melhor.res.linhas.length) melhor = a;
    });
    if (!melhor) melhor = abaDe('PDF', cands[cands.length - 1] || []);
    var res = resultado([melhor]);
    res.avisos.unshift('PDF lido de forma aproximada — confira os dados');
    return res;
  }
  function lePdf(buf) {
    var lib;
    return carregar('pdf').then(function () {
      lib = window.pdfjsLib || window['pdfjs-dist/build/pdf'];
      if (!lib) throw new Error('Não consegui carregar o leitor deste tipo de arquivo');
      lib.GlobalWorkerOptions.workerSrc = LIB.pdfw;
      // em file:// o navegador bloqueia Worker: carrega o worker por <script> e o pdf.js roda no "fake worker"
      return (location.protocol === 'file:' ? carregar('pdfw') : Promise.resolve()).then(function () { return lib.getDocument({
        data: new Uint8Array(buf), isEvalSupported: false, enableXfa: false, disableAutoFetch: true,
        disableStream: true, disableFontFace: true, stopAtErrors: false
      }).promise; });
    }).then(function (pdf) {
      var paginas = [], p = Promise.resolve();
      var nPag = Math.min(pdf.numPages, 200);
      for (var n = 1; n <= nPag; n++) {
        (function (n) {
          p = p.then(function () { return pdf.getPage(n); }).then(function (pg) { return pg.getTextContent(); }).then(function (tc) {
            paginas.push(tc.items.map(function (i) {
              return { s: i.str, x: i.transform[4], y: i.transform[5], w: i.width };
            }));
          });
        })(n);
      }
      return p.then(function () {
        var r = tabelaPdf(paginas);
        if (pdf.numPages > 200) r.avisos.push('Arquivo muito grande — li só o começo');
        return r;
      });
    }, function (e) {
      if (e && (e.name === 'PasswordException' || /password/i.test(e.message || ''))) throw new Error('Arquivo protegido por senha');
      throw e;
    });
  }


  /* ---------- Word (.docx): zip com word/document.xml; lê as tabelas ---------- */
  function entradasZip(buf) {
    var b = new Uint8Array(buf), dv = new DataView(buf), fim = Math.max(0, b.length - 65557), eocd = -1, out = {};
    for (var i = b.length - 22; i >= fim; i--) {
      if (b[i] === 0x50 && b[i + 1] === 0x4B && b[i + 2] === 5 && b[i + 3] === 6) { eocd = i; break; }
    }
    if (eocd < 0) return out;
    var n = dv.getUint16(eocd + 10, true), off = dv.getUint32(eocd + 16, true);
    for (var k = 0; k < n && off + 46 <= b.length; k++) {
      if (dv.getUint32(off, true) !== 0x02014b50) break;
      var nl = dv.getUint16(off + 28, true), el = dv.getUint16(off + 30, true), cl = dv.getUint16(off + 32, true);
      var nome = new TextDecoder('utf-8').decode(b.subarray(off + 46, off + 46 + nl));
      out[nome] = { metodo: dv.getUint16(off + 10, true), csize: dv.getUint32(off + 20, true), usize: dv.getUint32(off + 24, true), local: dv.getUint32(off + 42, true) };
      off += 46 + nl + el + cl;
    }
    return out;
  }
  function lerEntradaZip(buf, e) {
    var b = new Uint8Array(buf), dv = new DataView(buf), lo = e.local;
    if (lo + 30 > b.length || dv.getUint32(lo, true) !== 0x04034b50) return Promise.reject(new Error('corrompido'));
    var ini = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true);
    var dados = b.subarray(ini, ini + e.csize);
    var MAXU = 30 * 1024 * 1024;
    if (e.usize > MAXU) return Promise.reject(new Error('grande'));
    if (e.metodo === 0) return Promise.resolve(dados);
    if (e.metodo !== 8 || typeof DecompressionStream !== 'function') return Promise.reject(new Error('sem suporte'));
    var rd = new Blob([dados]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), partes = [], tot = 0;
    function passo() {
      return rd.read().then(function (r) {
        if (r.done) {
          var all = new Uint8Array(tot), p = 0;
          partes.forEach(function (x) { all.set(x, p); p += x.length; });
          return all;
        }
        tot += r.value.length;
        if (tot > MAXU) { rd.cancel(); throw new Error('grande'); }
        partes.push(r.value);
        return passo();
      });
    }
    return passo();
  }
  var NS_W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  function tabelasDocx(xml) {
    var doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) return [];
    function filhos(el, nome) {
      var r = [];
      for (var c = el.firstChild; c; c = c.nextSibling) if (c.nodeType === 1 && c.localName === nome && c.namespaceURI === NS_W) r.push(c);
      return r;
    }
    function textoDe(el) {
      var partes = [];
      var ps = el.getElementsByTagNameNS(NS_W, 'p');
      for (var i = 0; i < ps.length; i++) {
        var ts = ps[i].getElementsByTagNameNS(NS_W, 't'), t = '';
        for (var j = 0; j < ts.length; j++) t += ts[j].textContent;
        if (t.trim()) partes.push(t.trim());
      }
      return partes.join(' ').replace(/\s+/g, ' ').trim();
    }
    var tbls = doc.getElementsByTagNameNS(NS_W, 'tbl'), out = [];
    for (var i = 0; i < tbls.length && out.length < 12; i++) {
      var m = [];
      filhos(tbls[i], 'tr').slice(0, 5000).forEach(function (tr) {
        var row = [];
        filhos(tr, 'tc').forEach(function (tc) {
          row.push(textoDe(tc).slice(0, MAX_CEL));
          var pr = filhos(tc, 'tcPr')[0], gs = pr ? filhos(pr, 'gridSpan')[0] : null;
          var span = gs ? Math.min(30, parseInt(gs.getAttribute('w:val') || gs.getAttribute('val') || '1', 10) || 1) : 1;
          for (var q = 1; q < span; q++) row.push('');
        });
        m.push(row);
      });
      if (m.length >= 2) out.push(m);
    }
    return out;
  }
  function leDocx(buf, ent) {
    return lerEntradaZip(buf, ent['word/document.xml']).then(function (bytes) {
      var tabs = tabelasDocx(new TextDecoder('utf-8').decode(bytes));
      if (!tabs.length) throw new Error('Não achei nenhuma tabela neste arquivo Word — exporte a lista em Excel ou PDF');
      return resultado(tabs.map(function (t, i) { return abaDe('Tabela ' + (i + 1), t); }));
    }, function (e) {
      throw new Error(/sem suporte/.test(e && e.message) ? 'Word não é aceito neste navegador — exporte a lista em Excel ou PDF' : 'Não consegui ler este arquivo Word — exporte a lista em Excel ou PDF');
    });
  }

  /* ---------- API pública ---------- */
  function arquivo(file) {
    var L = lim();
    if (!file || !file.size) return Promise.reject(new Error('Arquivo vazio'));
    if (file.size > L.arquivoMB * 1024 * 1024) return Promise.reject(new Error('Arquivo grande demais (máx. ' + L.arquivoMB + ' MB)'));
    var timer, limite = new Promise(function (_, rej) {
      timer = setTimeout(function () { rej(new Error('Não consegui ler este arquivo')); }, CFG.espera);
    });
    arquivoAtual = String(file.name || '').replace(/\.[A-Za-z0-9]{1,5}$/, '');
    var trabalho = lerBuffer(file).then(function (buf) {
      if (!buf || !buf.byteLength) throw new Error('Arquivo vazio');
      var tipo = tipoPeloConteudo(buf);
      if (tipo === 'imagem') throw new Error('Isto é uma imagem — envie Excel, CSV ou PDF');
      if (tipo === 'pdf') return lePdf(buf);
      if (tipo === 'zip' || tipo === 'ole') {
        var bad = estruturaRuim(buf, tipo);
        if (bad) throw new Error(bad);
        if (tipo === 'zip') {
          var ent = entradasZip(buf);
          if (ent['word/document.xml']) return leDocx(buf, ent);
          if (ent['ppt/presentation.xml']) throw new Error('PowerPoint não é aceito — envie Excel, CSV ou PDF');
        }
        return leExcel(buf);
      }
      var t = decodifica(buf), ini = t.replace(/^\uFEFF/, '').trimStart();
      if (ini.charAt(0) === '<') {
        if (/<\?xml|<Workbook/i.test(ini.slice(0, 400)) && /<Worksheet|<ss:Worksheet/i.test(t)) {
          var ax = xmlAbas(t).map(function (a) { return abaDe(a.nome, a.matriz); });
          if (ax.length) return resultado(ax);
        }
        if (/<table/i.test(t)) return resultado(htmlAbas(t).map(function (a) { return abaDe(a.nome, a.matriz); }));
      }
      if (/\u0000/.test(t.slice(0, 2000))) throw new Error('Não consegui ler este arquivo — envie Excel, CSV ou PDF');
      return texto(t, file.name);
    });
    return Promise.race([trabalho, limite]).then(function (r) { clearTimeout(timer); arquivoAtual = ''; return r; }, function (e) { clearTimeout(timer); arquivoAtual = ''; throw e; });
  }

  function modelo() {
    var a = document.createElement('a');
    a.href = 'modelo/modelo-equipe.xlsx';
    a.download = 'modelo-equipe.xlsx';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { a.remove(); }, 1000);
  }

  E.importar = {
    arquivo: arquivo,
    texto: texto,
    tabela: tabela,
    modelo: modelo,
    campos: CAMPOS,
    nomeSuspeito: nomeSuspeito,
    horarioSuspeito: horarioSuspeito,
    _cfg: CFG,
    _csv: parseCsv,
    _pdfItens: tabelaPdf,
    _html: function (t) { return resultado(htmlAbas(t).map(function (a) { return abaDe(a.nome, a.matriz); })); }
  };
})();
