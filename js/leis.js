/* Parâmetros legais do simulador. Única fonte dos números da lei: o motor só lê daqui.
   Pesquisa de 11/12/2026. Minutos inteiros desde 00:00; datas em ISO (AAAA-MM-DD). */
window.Escala = window.Escala || {};

Escala.leis = {
  // Limite semanal por fase (EC 141/2026, art. 6º). divisor = horas semanais × divisorPorHora (Decreto 13.173/2026, art. 5º).
  fases: [
    { de: null,         ate: '2026-12-15', horas: 44, divisor: 220 },
    { de: '2026-12-16', ate: '2027-12-15', horas: 42, divisor: 210 },
    { de: '2027-12-16', ate: null,         horas: 40, divisor: 200 }
  ],
  divisorPorHora: 5,

  // Limites diários (computados): regra geral, transição (8h24 em 42h) e com acordo/convenção coletiva.
  diario: { normal: 480, acordo: 600 },

  // Transição (EC 141/2026, art. 7º): `semAcordo` 'liminar' = 8h24/dia vale sem acordo coletivo (decisão de mérito do STF: ADIs 8041/8042/8051/8052, sessão de 14–15/12/2026, item II, iii, até 15/12/2027);
  // 'acordo' = sem acordo coletivo o limite diário continua 8h.
  transicao: { fim: '2027-12-15', diario: 504, semAcordo: 'liminar' },

  escritorio: { nome: 'Chagas Contábil', email: 'rh@chagascontabil.com.br' },

  tetoRGPS: 8475.55,        // teto do RGPS em 2026; salário alto = 2,5 × teto (EC 141/2026, art. 8º)
  salarioAltoVezes: 2.5,

  // Intervalo intrajornada (CLT, art. 71): jornada acima de `acima` exige pausa de min..max (máx. só vale para o longo).
  intervalo: {
    longo: { acima: 360, min: 60, max: 120 },
    curto: { acima: 240, min: 15 }
  },

  interjornada: 660,        // 11h entre jornadas (CLT, art. 66)
  descanso: 2100,           // 35h = repouso semanal + interjornada (Súmula 110 TST)
  maxConsecutivos: 6,       // dias seguidos de trabalho (OJ 410 SDI-1 TST)
  folgasSemana: 2,          // repousos semanais por semana (EC 141/2026)

  // A cada quantas semanas o domingo precisa ser folga.
  domingo: { mulher: 2, comercio: 3, geral: 4 },

  // Trabalho noturno. Padrão (CLT, art. 73): 22h–5h, hora reduzida de 52min30s, adicional de 20%.
  // Rural (Lei 5.889/1973, arts. 7º e 8º): janela conservadora 20h–5h (lavoura 21h–5h; pecuária 20h–4h), sem hora reduzida, 25%.
  noturno: {
    ini: 1320, fim: 300, reduzida: true, fator: 60 / 52.5, adicional: 20, base: 'CLT, art. 73',
    rural: { ini: 1200, fim: 300, reduzida: false, fator: 1, adicional: 25, base: 'Lei 5.889/1973, art. 7º' }
  },

  // Ajuste para fechar as horas semanais quando o fechamento limita o dia: extra máximo por dia e janela de "dia cheio".
  ajuste: { maxExtra: 60, janelaDiaCheio: 30 },

  diaCurto: 0.6,            // dia cuja janela de funcionamento é menor que 60% da maior é "curto"

  menor: { diario: 480 },   // menor de 18: máx. 8h/dia e sem trabalho noturno

  // Feriados nacionais fixos; a Sexta-feira Santa é calculada a partir da Páscoa.
  feriados: [
    { m: 1,  d: 1,  nome: 'Confraternização Universal' },
    { m: 4,  d: 21, nome: 'Tiradentes' },
    { m: 5,  d: 1,  nome: 'Dia do Trabalho' },
    { m: 9,  d: 7,  nome: 'Independência do Brasil' },
    { m: 10, d: 12, nome: 'Nossa Senhora Aparecida' },
    { m: 11, d: 2,  nome: 'Finados' },
    { m: 11, d: 15, nome: 'Proclamação da República' },
    { m: 11, d: 20, nome: 'Consciência Negra' },
    { m: 12, d: 25, nome: 'Natal' }
  ],
  sextaSanta: 'Sexta-feira Santa',

  // Texto curto do dispositivo legal de cada regra de validação.
  base: {
    semanal:      'CF, art. 7º, XIII; EC 141/2026, art. 6º',
    folgas:       'CF, art. 7º, XV (EC 141/2026); Portaria MTE 2.041/2026, art. 4º',
    folgasMes:    'CF, art. 7º, § 2º; Portaria MTE 2.041/2026, art. 4º, §§ 3º e 4º',
    diario:       'CF, art. 7º, XIII; EC 141/2026, art. 7º; CLT, art. 59, § 2º',
    liminar:      'EC 141/2026, art. 7º; STF, ADIs 8041, 8042, 8051 e 8052 (mérito, sessão de 14–15/12/2026, item II, iii)',
    intervalo:    'CLT, art. 71',
    interjornada: 'CLT, art. 66',
    descanso35:   'Portaria MTE 2.041/2026, art. 4º, § 2º; CLT, art. 66',
    consecutivos: 'Portaria MTE 2.041/2026, art. 4º, § 3º; OJ 410 da SDI-1 do TST',
    domingo:      'Lei 10.101/2000, art. 6º, parágrafo único; Portaria MTE 2.041/2026, art. 5º, § 4º',
    menor:        'CLT, arts. 404 e 413',
    noturno:      'CLT, art. 73',
    feriado:      'Lei 605/1949, art. 9º; Portaria MTE 2.041/2026, art. 5º, § 6º',
    abaixo:       'EC 141/2026, art. 2º (sem redução de salário)',
    cobertura:    '',
    fase:         'EC 141/2026, art. 6º, II',
    salarioAlto:  'EC 141/2026, art. 8º',
    divisor:      'CLT, art. 64; Decreto 13.173/2026, art. 5º; Portaria MTE 2.041/2026, art. 10',
    salario:      'EC 141/2026, art. 2º'
  },

  baseFeriadoComercio: 'Lei 10.101/2000, art. 6º-A; Lei 605/1949, art. 9º',

  // Domingo tem base diferente conforme quem se aplica.
  baseDomingo: {
    comercio: 'Lei 10.101/2000, art. 6º, parágrafo único; Portaria MTE 2.041/2026, art. 5º, § 4º',
    mulher:   'CLT, art. 386; Portaria MTE 2.041/2026, art. 5º, § 3º',
    geral:    'Portaria MTE 2.041/2026, art. 5º, § 5º'
  },

  // Fontes consultadas, para a tela "Base legal".
  fontes: [
    { nome: 'Emenda Constitucional 141/2026', url: 'https://www.planalto.gov.br/ccivil_03/constituicao/emendas/emc/emc141.htm', lido: '11/12/2026' },
    { nome: 'Decreto 13.173/2026', url: 'https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2026/decreto/d13173.htm', lido: '11/12/2026' },
    { nome: 'Portaria MTE 2.041/2026 (compilada)', url: 'https://www.gov.br/trabalho-e-emprego/pt-br/assuntos/legislacao/portarias-1/portarias-vigentes-3/portarias-avulsas', lido: '11/12/2026' },
    { nome: 'Perguntas e respostas do MTE — Escala 5x2', url: 'https://www.gov.br/trabalho-e-emprego/pt-br/assuntos/escala-5x2', lido: '11/12/2026' },
    { nome: 'STF — ADIs 8041, 8042, 8051 e 8052: decisão de mérito (sessão de 14–15/12/2026)', url: 'https://portal.stf.jus.br/processos/detalhe.asp?incidente=7740896', lido: '17/12/2026' },
    { nome: 'CLT', url: 'https://www.planalto.gov.br/ccivil_03/decreto-lei/del5452.htm', lido: '11/12/2026' },
    { nome: 'CLT, art. 59 (compensação de jornada)', url: 'https://www.planalto.gov.br/ccivil_03/decreto-lei/del5452.htm', lido: '14/12/2026' },
    { nome: 'Lei 10.101/2000', url: 'https://www.planalto.gov.br/ccivil_03/leis/l10101.htm', lido: '11/12/2026' },
    { nome: 'Lei 5.889/1973 (trabalho rural)', url: 'https://www.planalto.gov.br/ccivil_03/leis/l5889.htm', lido: '11/12/2026' },
    { nome: 'Lei 605/1949', url: 'https://www.planalto.gov.br/ccivil_03/leis/l0605.htm', lido: '11/12/2026' }
  ],

  // Compensação de horas no dia (até 10h, sem passar do limite semanal): vale também por acordo individual escrito.
  // Compensação de FOLGAS no mês, 12x36, feriado no comércio e insalubridade acima de 8h continuam exigindo norma coletiva.
  compensacao: { individual: true, base: 'CLT, art. 59, §§ 2º e 6º; Portaria MTE 2.041/2026, arts. 2º e 13, § 4º' },

  pendente: ''
};

// Rótulo único do acordo de compensação de horas (se compensacao.individual virar false, os textos voltam a dizer 'coletivo').
// longo=true acrescenta a explicação.
Escala.leis.rotuloAcordo = function (longo) {
  return Escala.leis.compensacao.individual
    ? (longo ? 'acordo de compensação (individual escrito ou coletivo)' : 'acordo de compensação')
    : 'acordo coletivo';
};
Escala.leis.base.diario = 'CF, art. 7º, XIII; EC 141/2026, art. 7º; ' + Escala.leis.compensacao.base;
Escala.leis.base.liminar = Escala.leis.base.liminar + '; ' + Escala.leis.compensacao.base;
