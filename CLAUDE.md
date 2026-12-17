# Escala — simulador de escalas de trabalho (Chagas Contábil)

Sistema para o empresário leigo simular a escala da equipe após o fim do 6x1 (EC 141/2026). Usado pelo escritório e pelos clientes.

**Princípios (inegociáveis):** muito fácil de usar, autoexplicativo, pouquíssimo texto, leve, visual agradável; cálculo confiável e 100% conforme a lei. 42h é sempre a sugestão principal; 40h só como alternativa secundária (quando viável) ou se o usuário escolher.

## Stack

- Site estático, sem backend e sem build: abre com duplo clique em `index.html` (file://) ou hospedado. Dados só no navegador (localStorage).
- JavaScript puro em **scripts clássicos** (nada de `type="module"`, nada de npm). Tudo no namespace global `window.Escala`.
- **Nenhum recurso externo**: tudo é servido da própria pasta. Bibliotecas embutidas em `vendor/` e carregadas só na hora do uso (por `<script>` dinâmico): `vendor/xlsx.full.min.js` (SheetJS 0.20.3, ler/gravar Excel), `vendor/pdf.min.js` + `vendor/pdf.worker.min.js` (pdf.js 3.11.174, ler PDF). Fonte Montserrat embutida: `vendor/fontes/montserrat.css` (+ `montserrat-latin.woff2`). Nada de CDN, Google Fonts ou qualquer outra chamada a terceiros.
- Todo o texto da interface em português do Brasil. Valores `R$ 1.234,56`, datas `DD/MM/AAAA`, horas `08:24` (relógio) e `8h24` (duração).
- Não há Node. Para testar JS use o Edge invisível:
  `"/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" --headless=new --disable-gpu --no-first-run --user-data-dir="<pasta temp em formato Windows>" --virtual-time-budget=8000 --dump-dom "file:///Z:/SISTEMAS/Escala/testes.html"` (Git Bash; a saída é o DOM final).

## Arquivos

| Arquivo | Conteúdo |
|---|---|
| `index.html`, `css/app.css`, `js/app.js` | interface (estado, telas, eventos) |
| `js/leis.js` | parâmetros legais e textos curtos de base legal (única fonte dos números da lei) |
| `js/motor.js` | motor puro (sem DOM): tempo, geração da escala, validação, resumo |
| `js/importar.js` | leitura do relatório da equipe (xlsx/xls/csv/pdf) |
| `js/exportar.js` | exportação para Excel e impressão/PDF |
| `js/relatorio-xlsx.js`, `js/relatorio-modelo.js` (+ `modelo/gerar_relatorio_modelo.py`) | gravador do relatório .xlsx no modelo do escritório (OOXML direto, com estilos) e as partes fixas do modelo embutidas (arquivo gerado; sem dados de cliente) |
| `js/seguranca.js` | saneamento de dados, limites e criptografia do arquivo salvo |
| `js/erros.js` | registro de erros e de violações de CSP (primeiro script da página) |
| `css/impressao.css` | layout de impressão/PDF |
| `vendor/` | bibliotecas e fonte embutidas (SheetJS, pdf.js, Montserrat) |
| `modelo/modelo-equipe.xlsx` (+ `gerar_modelo.py`) | modelo padrão de lista de funcionários |
| `exemplos/` | arquivos de exemplo para testar a importação |
| `testes.html`, `testes-importar.html`, `testes-seguranca.html` (+ `js/testes*.js`) | testes (rodam no navegador; abrir por `http://localhost:8765/` com o servidor de `.claude/launch.json`) |
| `_headers`, `publicar.sh` | cabeçalhos de segurança para a hospedagem; script que monta `dist/` (o que vai ao ar) |
| `assets/` | logos Chagas (`CHAGAS_simbolo.png`, `CHAGAS_logo_horizontal_colorida.png`, `..._negativa.png`) |

Ordem de carga em `index.html`: `erros.js`, `leis.js`, `seguranca.js`, `motor.js`, `importar.js`, `exportar.js`, `app.js`.

## Base legal (conferida em 11/12/2026 nos TEXTOS OFICIAIS — manter parametrizado em `leis.js`)

Regra do projeto: toda regra jurídica vem do texto oficial lido na íntegra (Planalto, DOU, gov.br/MTE, STF, TST); nunca de resumo ou notícia. Fontes lidas: EC 141/2026 e Decreto 13.173/2026 (planalto.gov.br); Portaria MTE 2.041/2026 compilada em 11/12/2026, já alterada pelas Portarias 2.141 (3/12/2026) e 2.184 (10/12/2026) (gov.br/trabalho-e-emprego → portarias avulsas); "Escala 5x2 — perguntas e respostas" do MTE (gov.br/trabalho-e-emprego/pt-br/assuntos/escala-5x2); aviso do STF de 11/12/2026 sobre as ADIs 8041, 8042, 8051 e 8052.

- **EC 141/2026** (16/10/2026; origem PEC 221/2019). CF art. 7º, XIII: "duração do trabalho normal não superior a 8 (oito) horas diárias e 40 (quarenta) horas semanais, facultada a compensação de horários e a redução da jornada, mediante acordo ou convenção coletiva de trabalho". XV: "repouso semanal remunerado de 2 (dois) dias, um dos quais preferencialmente aos domingos" (vigência em 16/12/2026). Art. 6º da EC: **42h de 16/12/2026 a 15/12/2027; 40h a partir de 16/12/2027** (44h até 15/12/2026). Art. 2º: sem redução salarial (inclusive pisos). Art. 4º: jornadas já ≤ 40h não são reduzidas, mas os 2 repousos valem (ex. oficial: 36h em 6×6h vira 5×7h12). Art. 3º: cláusulas coletivas incompatíveis perdem efeito em 16/12/2026.
- **2 repousos por semana** (Portaria 2.041, art. 4º): cada um de 24h consecutivas, em cada semana de trabalho (seg–dom), juntos ou separados; não se confundem com as 11h entre jornadas (CLT art. 66), que se somam: 1 folga = 35h, 2 seguidas = 59h, n seguidas = 24n + 11. Meio expediente não é repouso. → no máximo 5 dias de trabalho por semana.
- **Regime compensatório de folgas** (CF art. 7º, § 2º; Portaria art. 4º, §§ 3º e 4º): só por convenção/acordo coletivo; semana pode ter 1 folga se o mês-calendário tiver ≥ teto(2 × dias ÷ 7) folgas (28 dias → 8; 29–31 → 9) e nunca mais de 6 dias seguidos de trabalho (`config.folgasMedia`).
- **Acordo de compensação de horas** (conferido em 14/12/2026): vale por **acordo individual escrito** ou por convenção/acordo coletivo — CLT, art. 59, § 6º ("É lícito o regime de compensação de jornada estabelecido por acordo individual, tácito ou escrito, para a compensação no mesmo mês") e § 2º (teto de 10h/dia); Portaria 2.041, art. 2º ("...e da legislação trabalhista aplicável") e art. 13, § 4º (acordos individuais de compensação só perdem efeito se incompatíveis com a Emenda); MTE: "convenção ou acordo coletivo ou nas hipóteses permitidas pela legislação trabalhista". Parâmetro `leis.compensacao.individual` (true). Continuam exigindo norma **coletiva**: compensação de folgas no mês, 12x36, feriado no comércio e jornada > 8h em atividade insalubre. **Pesquisa de 17/12/2026 (fontes oficiais):** TST, Súmula 85 (vigente, última alteração em 2016) — I: "A compensação de jornada de trabalho deve ser ajustada por acordo individual escrito, acordo coletivo ou convenção coletiva"; II: "O acordo individual para compensação de horas é válido, salvo se houver norma coletiva em sentido contrário"; V: banco de horas só por negociação coletiva; VI: insalubre exige licença (CLT art. 60). CLT arts. 58 a 60, 611-A e 611-B sem alteração em 2026; nenhuma súmula/OJ do TST, lei, MP ou decreto novo sobre o tema até 15/12/2026; lista de portarias do MTE sem ato novo desde a 2.184 (10/12/2026). Página do MTE (agora em gov.br/trabalho-e-emprego/pt-br/assuntos/fim-da-escala-6-x-1) mantém: compensação "em convenção ou acordo coletivo ou nas hipóteses permitidas pela legislação trabalhista". STF: nem a liminar nem o voto do relator citam o art. 59, § 6º, ou a Súmula 85; o voto (item 27) registra a dúvida sobre distribuição não uniforme "mediante ajuste individual ou coletivo" e responde com a negociação coletiva como "instrumento preferencial" (item 30); o dispositivo diz "mediante negociação coletiva". Conclusão: não há texto expresso em nenhum sentido; o acordo individual segue previsto na CLT e na Súmula 85 e é tratado como existente pelo MTE — é interpretação, com risco. Convenção da categoria que proíba prevalece (Súmula 85, II). Não lidos: acórdão do STF (não publicado até 17/12/2026), votos vencidos e o DOU de 11 a 17/12/2026.
- **Limite diário 8h**. Acima disso só por compensação: EC art. 7º (na transição, convenção/acordo coletivo podem ampliar a jornada diária para distribuir as 42h) e Portaria art. 2º ("mediante convenção ou acordo coletivo de trabalho e da legislação trabalhista aplicável"); teto de 10h/dia (CLT art. 59, § 2º). MTE: sem acordo de compensação, o que passar de 8h é hora extra, e 5 × 8h = 40h já cumpre a regra. **STF, ADIs 8041, 8042, 8051 e 8052 — mérito julgado na sessão virtual de 14–15/12/2026** (decisão de 16/12/2026, lida na íntegra no portal do STF em 17/12/2026; parcialmente procedentes, interpretação conforme; vencidos em parte Fachin, Fux e Mendonça). Item II: (i) acordo/convenção coletiva celebrado até 15/12/2026 prevalece se compatível com a EC; (ii) "fica admitida, mediante negociação coletiva, a distribuição não uniforme das 42 horas semanais entre os cinco dias de trabalho, observado o limite diário previsto no art. 59, § 2º, da CLT", sem hora extra se compensadas; (iii) sem autorização coletiva, "admite-se, durante a etapa intermediária do regime de transição (até 15 de dezembro de 2027), a distribuição das 42 horas semanais em 5 (cinco) jornadas diárias de até 8 horas e 24 minutos, sem incidência do adicional de horas extraordinárias sobre os 24 minutos excedentes à oitava hora" (método análogo para jornadas menores); (iv) a falta de negociação não antecipa as 40h nem reduz jornadas já abaixo de 42h. Item V: 2 repousos na mesma semana como regra; diferimento só por acordo/convenção coletiva, sempre em dias integrais; (iii) "os regimes compensatórios previstos em disposições legais ou regulamentares preexistentes permanecem aplicáveis, independentemente de nova negociação coletiva, desde que compatíveis" com a EC. Item III: cláusulas coletivas incompatíveis perdem eficácia em 16/12/2026; 90 dias para renegociar contrapartidas. Item VII: micro e pequenas empresas seguem a regra geral até lei específica. → parâmetro `leis.transicao.semAcordo` continua 'liminar' (identificador interno: 8h24 sem acordo vale, agora por decisão de mérito); a pendência `liminar` virou `info`. **Ponto em aberto:** a decisão não cita o acordo individual de compensação (CLT art. 59, § 6º); o item II (ii) fala em negociação coletiva para distribuição não uniforme e o item V (iii) preserva regimes compensatórios legais preexistentes — `leis.compensacao.individual` segue true: **decisão do escritório em 17/12/2026, já ciente desse ponto** (não reabrir sem fato novo, como embargos de declaração ou norma do MTE). Atividade insalubre: acima de 8h só com 12x36, norma coletiva expressa ou autorização da inspeção (Portaria art. 15).
- **Divisor** (Decreto 13.173, art. 5º; Portaria art. 10): 210 (42h) e 200 (40h); 220 para 44h; prevalece o mais favorável (jornada contratual menor → horas × 5).
- **Domingos** (Portaria art. 5º): comércio → repouso no domingo ao menos 1 vez a cada 3 semanas (§ 4º; Lei 10.101/2000) — obrigatório; mulheres → escala de revezamento quinzenal (§ 3º; CLT art. 386) — obrigatório; demais → "preferencialmente" 1 a cada 4 semanas (§ 5º) — aviso. Onde há trabalho aos domingos, escala de revezamento mensal em quadro (§ 2º). Trabalho em dia de repouso/feriado: folga compensatória na mesma semana ou pagamento em dobro (§ 6º).
- **Máx. 6 dias consecutivos de trabalho** (Portaria art. 4º, § 3º; OJ 410 SDI-1 TST).
- **Salário alto** (EC art. 8º; Portaria art. 9º): diploma superior + remuneração ≥ 2,5 × teto do RGPS (R$ 8.475,55 em 2026) → sem limite/controle de horas, mas com os 2 repousos (info).
- **Regras antigas mantidas**: intervalo intrajornada (CLT art. 71: > 6h → 1h a 2h; > 4h até 6h → 15 min; não conta como hora trabalhada); noturno (CLT art. 73: 22h–5h, hora de 52min30s, adicional 20%; **ramo rural** — Lei 5.889/1973, art. 7º: lavoura 21h–5h, pecuária 20h–4h, adicional 25%, sem hora reduzida → o motor usa a janela 20h–5h, `leis.noturno.rural`); menor de 18: máx. 8h/dia, sem trabalho noturno (CLT arts. 404 e 413; rural: Lei 5.889, art. 8º). Divisor 220 das 44h: CLT art. 64. Feriado no comércio: só com autorização em convenção coletiva (Lei 10.101/2000, art. 6º-A).
- Micro e pequenas empresas: sem prazo diferente enquanto não houver lei complementar (EC art. 5º). Fiscalização: dupla visita nos 90 dias a partir de 16/12/2026 (Portaria art. 17).
- Fora do escopo da v1 (apenas não tratar): 12x36, turnos ininterruptos (6h), regimes especiais por ciclo (Portaria 2.141), ajuste de horista/comissionista, banco de horas.

## Modelo de dados (`sim`, serializável em JSON)

Semana sempre **segunda→domingo**: dia da semana `dow` 0=seg … 6=dom. Horas em **minutos inteiros** desde 00:00.
`Turno = { e, si, ri, s }` (entrada, saída p/ intervalo, retorno, saída). `si`/`ri` = `null` quando não há intervalo. Turno que cruza a meia-noite: valores seguintes somam 1440 (ex.: 22:00–06:00 → `e:1320, s:1800`).

```js
sim = {
  versao: 1,
  empresa: {
    nome: '', cnpj: '',
    ramo: 'comercio',            // 'comercio'|'servicos'|'industria'|'alimentacao'|'saude'|'rural'|'outro'
    funcionamento: [ { aberto: true, abre: 480, fecha: 1080 }, … ×7 ],   // índice = dow
    pico: [5],                    // dows de maior movimento (evitar folgas)
    minimo: [null ×7],            // mínimo de pessoas (empresa inteira) por dow; null = automático (dia curto: metade da equipe; demais: 1)
    feriados: 'fecha'             // 'fecha' (padrão) | 'abre' — feriado nacional em dia de funcionamento
  },
  config: {
    horas: 42,                    // 42 | 40
    inicio: '2026-12-14',         // ISO; sempre a segunda-feira da semana em que a escala começa (padrão: semana de 16/12/2026)
    semanas: 4,                   // 4..8
    folgas: 'rodizio',            // 'rodizio' | 'fixa'
    acordoColetivo: false,        // tem acordo de compensação de horas — individual escrito ou coletivo (libera até 10h/dia); o nome do campo ficou por compatibilidade
    folgasMedia: false,           // só com convenção/acordo COLETIVO: folgas compensadas no mês (semana pode ter 1 folga; mínimo mensal teto(2×dias÷7))
    ajuste: 'saida',              // como fechar a meta quando o horário da empresa não comporta: 'saida'|'intervalo'|'entrada'|'nenhum'
    modo: 'auto'                  // 'auto' = o sistema gera folgas e horários | 'manual' = o usuário monta tudo (o sistema só confere e calcula)
  },
  funcionarios: [ {
    id: 'f1', nome: '', cargo: '', grupo: '',   // grupo = equipe que se reveza entre si (padrão: cargo; vazio = 'Equipe')
    salario: 0, mulher: false, menor: false,
    atual: [Turno|null ×7],       // jornada de hoje, por dow (null = folga)
    base: { e: 480, si: 720, ri: 840 },   // entrada e intervalo da proposta (si/ri null = intervalo automático)
    fixos: { /* dow: Turno fixado à mão para aquele dia da semana */ },
    folgaPref: [],                // dows preferidos de folga
    escala: 'TTTTTFF…',           // 7*semanas caracteres: 'T' trabalho, 'F' folga
    travas: { /* idx: 'T'|'F' — células mudadas à mão, preservadas ao gerar de novo */ }
  } ]
}
```

## Contrato do motor — `Escala.motor` (funções puras; não tocam no DOM)

```
hm('08:24') → 504 | null            fmt(504) → '08:24' (mod 1440)        dur(2520) → '42h', dur(504) → '8h24'
novaSim() → sim com padrões         novoFunc(parcial) → funcionário completo com padrões
presets → [{ id, nome, dias:[Turno|null ×7] }]   // jornadas atuais comuns: '44h · seg–sex 8h + sáb 4h', '44h · seg–sáb 7h20', '44h · seg–sex 8h48', '40h · seg–sex 8h'
datas(sim) → [Date ×7*semanas]      feriado(date) → nome | null (feriados nacionais, inclusive Sexta-feira Santa)
limites(sim) → { semanal, diario, divisor, folgas }   // semanal = horas*60; diario = acordo?600 : (horas==42 && leis.transicao.semAcordo=='liminar' ? 504 : 480)
minutosTurno(t, simOuRamo?) → { relogio, noturno, computado }     // computado = diurnos + noturnos*60/52.5 (arredondado); no ramo rural: janela 20h–5h e computado = relogio
metaSemanal(sim, f) → minutos       // min(limite semanal, total semanal da jornada atual; se atual vazia, o limite)
semana(sim, f, w) → { turnos:[Turno|null ×7], minutos, dias, folgas, planejado, feriados }   // turnos resolvidos da semana w; no feriado fechado o turno é null (minutos/dias sem ele; planejado = minutos sem o corte)
feriadoFechado(sim, idx) → bool     // feriado nacional, empresa.feriados != 'abre' e a empresa abriria no dia
feriadosNoPeriodo(sim) → [{ idx, data:'DD/MM', nome }]   // feriados em dia de funcionamento (a interface pergunta 'Abre nos feriados?')
turnoDoDia(sim, f, idx) → Turno|null
propostaInicial(sim, f) → preenche f.base a partir de f.atual (entrada e intervalo mais frequentes)
gerar(sim) → sim (preenche f.escala de todos, respeitando f.travas)
validar(sim) → { ok, erros, avisos, porFunc: { id: [Pend] }, geral: [Pend] }
   Pend = { nivel:'erro'|'aviso'|'info', regra, w?, idx?, msg (curta), base (dispositivo legal) }
resumo(sim) → { porFunc: { id: { atualMin, propostaMin, divAtual, divNovo, horaAtual, horaNova, aumentoPct } },
                total: { atualMin, propostaMin, reducaoMin, reducaoPct, aumentoHoraPct, folha },
                cobertura: [n ×7*semanas], coberturaGrupo: { grupo: [n…] } }
sugestao40(sim) → { viavel, motivo }   // só relevante quando config.horas == 42
ajuste(sim) → { precisa, minutos }     // o horário da empresa não comporta a meta? quanto falta por dia (pergunta 'onde colocar')
diasCurtos(sim) → [dow]                // dias abertos com expediente < 60% do maior (ex.: sábado até 12h)
minimoDia(sim, dow) → n                // mínimo efetivo de pessoas no dia (empresa.minimo ou o automático)
```

### Como o motor resolve os horários de uma semana (`semana`)

1. Dias de trabalho = posições `'T'` de `f.escala` na semana `w`.
2. Dia com `f.fixos[dow]` usa aquele turno (minutos fixos).
3. Demais dias são flexíveis: `meta = metaSemanal − soma dos fixos`, dividida igualmente entre eles (precisão de 1 min; sobra vai para os primeiros dias), com teto por dia = `min(limites.diario [menor: 480], fecha − e − intervalo)` usando o funcionamento da empresa naquele dow; o que não couber num dia é redistribuído aos outros (water-filling). Se não couber tudo, a semana fica abaixo da meta (gera `info`).
4. Montagem do turno do dia com `m` minutos: entrada `e = f.base.e`; `m > 360` → intervalo de `(ri − si)` do `base` se ≥ 60, senão 60, começando em `base.si` (ou `e + 240` se nulo); `240 < m ≤ 360` → 15 min começando em `e + 180`; `m ≤ 240` → sem intervalo. Saída = `e + m + intervalo`.

### Como o motor gera as folgas (`gerar`)

- Dias em que a empresa não abre = `'F'` para todos. `faltam = max(0, 2 − dias fechados)` folgas por pessoa/semana a distribuir entre os dias abertos.
- Por **grupo**, membro de índice `gi`. Se a empresa abre domingo: ciclo `k` = 2 (mulher), 3 (comércio), 4 (demais); o funcionário folga no domingo nas semanas `w` em que `(w + gi) % k == 0` (conta como uma das folgas da semana).
- As demais folgas da semana são escolhidas avaliando todas as combinações de dias possíveis e ficando com a de menor custo: `+10` por colega do grupo já de folga naquele dia; `+25` se o dia é de pico; `+8` domingo fora do ciclo obrigatório; `−30` dia em `folgaPref`; `−6` se fica colado em outra folga; no modo `'fixa'`, `−40` se repete o(s) dia(s) da semana 0; desempate por rodízio. Descartar combinações que deixem mais de 6 dias seguidos de trabalho (olhando a semana anterior). `travas` sempre prevalecem.
- A geração é feita semana a semana para a empresa inteira (estado comum entre grupos): além do equilíbrio dentro do grupo, pesa a cobertura da empresa (`+4` por pessoa de outro grupo de folga; `+150` se o dia ficar abaixo de `minimoDia`), o custo em horas da folga (`+20 × cap_d/cap_max`: folga em dia curto é mais barata) e a justiça do rodízio (histórico de folgas por dia). Um passo de reparo corrige dias sem ninguém/abaixo do mínimo quando possível.
- **Dia curto** (`diasCurtos`): rodízio explícito — a cada semana folgam nele as pessoas com menos folgas acumuladas ali, até `n − minimoDia`. Nele o "dia de maior movimento" (`pico`) não se aplica: quem manda é a pergunta "Quantas pessoas no sábado?" (`empresa.minimo`), e a interface não oferece o dia curto nos chips de pico.
- Semanas padrão: 6 se comércio aberto ao domingo, senão 4 (a interface define `config.semanas`).

### Feriados

Feriado nacional em dia de funcionamento com `empresa.feriados = 'fecha'` (padrão): ninguém trabalha, o dia **não** conta como uma das 2 folgas semanais (`f.escala` continua `'T'` por baixo) e as horas dele **não** são redistribuídas (Lei 605/1949, arts. 8º e 9º). `resumo`, `abaixo`, `sugestao40` e `ajuste` usam os minutos planejados (sem o corte), para o feriado não distorcer a comparação. Com `'abre'`: pendência `feriado` (no comércio, aviso — Lei 10.101/2000, art. 6º-A). A interface separa as pendências em **A corrigir** (erro), **Atenção** (aviso) e **Observações** (info); o mesmo na impressão e no Excel.

### Regras de `validar` (ids)

| regra | nível | condição |
|---|---|---|
| `semanal` | erro | minutos computados da semana > limite semanal |
| `folgas` | erro | menos de 2 folgas na semana |
| `diario` | erro | dia > `limites.diario` (mensagem diz o que liberaria: acordo de compensação, individual escrito ou coletivo; > 600 nunca) |
| `liminar` (geral) | info (não afeta `ok`; aparece em Observações) | `horas==42`, sem acordo, algum dia > 8h: permitido pelo STF até 15/12/2027 (mérito das ADIs 8041/8042) |
| `folgasMes` | erro (mês inteiro) / aviso (mês parcial) | com `folgasMedia`: folgas no mês-calendário abaixo de teto(2 × dias ÷ 7) |
| `intervalo` | erro | > 6h sem 1h de intervalo; > 4h sem 15 min · aviso se intervalo > 2h |
| `interjornada` | erro | menos de 11h entre a saída de um dia e a entrada do seguinte |
| `descanso35` | erro | bloco de n folgas seguidas com menos de 24n + 11 horas entre a saída e a próxima entrada (35h, 59h…) |
| `consecutivos` | erro | mais de 6 dias seguidos de trabalho (aviso se só ocorre ao emendar o fim do período com o início) |
| `domingo` | erro (comércio, mulher) / aviso (demais) | janela de `k` semanas seguidas sem domingo de folga |
| `menor` | erro | menor com dia > 8h ou com minutos noturnos |
| `noturno` | info | há trabalho entre 22h e 5h (adicional 20%, hora reduzida) |
| `feriado` | info (aviso no comércio) | trabalho de fato em feriado nacional (só com `empresa.feriados = 'abre'`) |
| `abaixo` | info | semana abaixo da meta (horário de funcionamento não comporta) |
| `cobertura` (geral) | aviso | dia aberto sem ninguém (empresa ou grupo de 2+) ou abaixo de `minimoDia`; uma pendência por caso, `base` vazia |
| `fase` (geral) | erro | `horas==42` com início em/após 16/12/2027 |

`ok` = nenhum `erro`.

## Contrato de importação/exportação

**Regra de ouro da importação:** qualquer planilha, de qualquer sistema, tem de dar certo. A detecção automática cobre o máximo de formatos; quando ela não tem certeza, a interface abre a **conferência de colunas** (o usuário aponta qual coluna é o quê) — nunca um beco sem saída.

```
Escala.importar.arquivo(File) → Promise<{ linhas: [ { nome, cargo, grupo, salario, mulher, menor, horasSemanais, turno } ], avisos: [string], bruto }>
   // campos ausentes = null; turno = Turno|null se o relatório trouxer horário (ex.: "08:00 12:00 14:00 18:00")
   // bruto = { abas: [{ nome, matriz }], aba: índice usado, mapa, confianca: 'alta'|'baixa' }   (PDF: uma aba com a matriz reconstruída)
   // mapa  = { cabecalho: índice da linha de títulos (−1 = sem títulos), colunas: { nome: i, cargo: i, grupo: i, salario: i, sexo: i, nascimento: i, horas: i, horario: i } }  (só as encontradas)
Escala.importar.tabela(matriz, mapa?) → { linhas, avisos, mapa, confianca }   // com mapa explícito usa-o sem heurística (dados = linhas após mapa.cabecalho)
Escala.importar.nomeSuspeito(texto) → '' (parece nome de pessoa) | 'data' | 'hora' | 'numero' | 'titulo' | 'curto' | 'longo'
   // arquivo() e tabela() devolvem também suspeitas: [ { ...campos de linha, motivo } ] — linha com nome suspeito NUNCA entra em `linhas`;
   // confianca vira 'baixa' com ≥ 2 suspeitas que sejam ≥ 30% do total, ou sem nenhuma linha válida
Escala.importar.campos → [{ id, rotulo }]   // nome/Nome, cargo/Cargo, grupo/Setor, salario/Salário, sexo/Sexo, nascimento/Nascimento, horas/Horas, horario/Horário
Escala.importar.modelo() → baixa o modelo padrão `modelo/modelo-equipe.xlsx` (arquivo estático do projeto; funciona sem internet)
Escala.exportar.excel(sim) → baixa .xlsx (abas Resumo, Escala, Horários)
Escala.exportar.imprimir(sim) → abre a impressão (o usuário salva em PDF)
Escala.exportar.salvar(sim) → baixa .json da simulação      Escala.exportar.abrir(File) → Promise<sim>
```

## Interface (3 passos, uma tela cada)

1. **Equipe** — "Quem trabalha na empresa?". O caminho principal é **digitar no próprio sistema**: botão grande "Digitar a equipe" (Enter cria a próxima pessoa; colar várias linhas cria várias; salário digitado do jeito natural — "2000" = R$ 2.000,00, formata ao sair do campo); abaixo, sob "Prefere usar planilha?", o par de mesmo peso "Baixar modelo" e "Anexar lista" (lado a lado, contorno; Excel, CSV, PDF, Word; arrastar vale na tela toda). "Ver exemplo" é link. Tabela editável: nome, cargo, salário (opcional) e remover.
2. **Empresa** — poucas perguntas, respondidas com cliques: ramo; dias e horário de funcionamento; jornada de hoje (presets, aplicada a todos); e, só quando fizer sentido (abre 6–7 dias): dias de maior movimento e folgas fixas × rodízio; (abre domingo): quem é mulher (domingo quinzenal).
3. **Escala** — resultado imediato: selo de conformidade, alternador **42h | 40h**, 3–4 números-resumo (horas da equipe antes→depois, valor da hora, situação), grade de semanas × funcionários (clicar numa célula alterna trabalho/folga e revalida na hora; linha de cobertura por dia), painel do funcionário (horários por dia, comparação atual × proposta, pendências com a base legal), exportar (PDF/Excel) e salvar.

**Importação à prova de quem não confere (17/12/2026):** o sistema não depende da atenção do usuário. (1) Toda importação de arquivo passa pelo diálogo "Estes são os funcionários?" (8 primeiros nomes + cargo; linha âmbar "N linhas ficaram de fora" com ver/incluir; [Não, ajustar] abre a conferência de colunas; [Sim, importar N]); sem nenhuma linha válida abre direto a conferência. (2) Na conferência de colunas, células suspeitas da coluna Nome ficam em âmbar e o botão de importar trava quando a coluna tem metade ou mais de suspeitas ou nenhuma válida ("Esta coluna não tem nomes de pessoas. Toque na coluna dos nomes."). (3) Na tabela da equipe (importado, colado, digitado ou simulação aberta), nome suspeito fica realçado, com a faixa "N nomes não parecem de pessoas." [Remover] [Estão certos], e não se sai do passo 1 enquanto houver pendência (`ui.certos[id]` guarda o "Estão certos" em memória; editar o nome reavalia).

**Conferência de horários e jornadas (17/12/2026):** horário vindo da lista nunca entra calado. (1) Depois de "Estes são os funcionários?" (e do `conf-ok`), se alguma linha tem `turno`, vem "Os horários estão certos?": horários distintos com duração e nº de pessoas; horário suspeito (`Escala.importar.horarioSuspeito(turno) → '' | 'ordem' | 'longo' (> 10h trabalhadas ou > 14h de ponta a ponta) | 'curto' (< 1h) | 'intervalo' (< 10 min ou > 5h)`) fica de fora com ver/incluir; [Não, informo depois] importa sem horário; [Sim, usar]. (2) No passo 2, com horário da lista em uso aparece o chip "Da lista" marcado e o resumo da semana; em **dia curto** (`diasCurtos`) o horário é cortado na hora em que a empresa fecha (`turnoNoDia`), nos demais dias vale inteiro (nunca cortar turno da tarde/noite pelo horário padrão da empresa). (3) Rede de segurança (`pendJorn`, faixa em `#jorn-box`): jornada de hoje acima de 44h na semana, ou diferente das horas semanais da lista (`f._horas`) em mais de 1h, trava a ida ao passo 3 até corrigir ou tocar em [Está certo] (`ui.jornOk`, só memória); vale para qualquer origem da jornada (lista, preset, "Outra", turnos). `f._turno` e `f._horas` são campos auxiliares preservados por `limpar`.

**Conferência sem beco e editável (17/12/2026, 2ª rodada, após teste com arquivos reais):** (1) "Estes são os funcionários?" mostra TODAS as linhas, cada uma com o nome editável e "×" para tirar; o botão acompanha a contagem; nome suspeito avisa uma vez e passa no 2º toque (a faixa do passo 1 pega depois). (2) A conferência de colunas só trava com ZERO nomes válidos na coluna marcada; havendo 1+, o botão é "Continuar com N" e abre a lista editável (nunca importa direto; nunca trava por proporção de suspeitas). (3) A jornada de hoje é sempre uma escolha explícita: no passo 2 nenhum chip vem marcado até o usuário tocar (ou confirmar horários da lista) — marca `ext.jorOk`, persistida; nasce true no exemplo e em simulação que já passou do passo 2. (4) Leitura: escala em grade com frases ("A e B folgam", "A e B juntas", "Folga: A", "Manhã: A, B") vira a lista das pessoas distintas (`parseFrase`/`acharFrases`); sobrenome real com "e" ("Costa e Silva") continua pessoa; nome da empresa (nome do arquivo, linha antes de "Escala"/"Turnos por dia", palavras de razão social), títulos de coluna de horário e tabela de domingos nunca são pessoa; no PDF do próprio sistema, título de coluna nunca vira cargo/salário; sem nenhuma coluna de nomes, `tabela` tenta cada coluna como a dos nomes. Não resolvido: horário em escala em grade (turno no cabeçalho da coluna, pessoa troca de turno na semana) fica sem horário; nome e cargo na mesma célula de DOCX ficam juntos.

**Ajuda e ações sempre à vista:** toda pergunta menos óbvia tem um "?" (`ajudaBtn(k)` + objeto `AJUDA` em app.js; balão no computador, folha inferior no celular). Perguntas de sim/não usam [Não] [Sim] visíveis (`perguntaNS`), nunca interruptor escondido. "+ Nova simulação" (guarda a atual em Minhas simulações) e "Apagar meus dados" (vermelho) ficam no cabeçalho (computador), no menu e numa linha acima do rodapé quando há algo guardado. Rodapé: "Desenvolvido por" + logo da Chagas.

**Modo manual** (`config.modo = 'manual'`, alternador Automática | Manual no passo 3): equivale à planilha antiga. A interface nunca chama `gerar`; o usuário digita, por funcionário, a jornada de hoje (`f.atual`) e a proposta por dia da semana (`f.fixos[dow]`; dia sem horário = folga em todas as semanas) e pode alternar células da grade. O motor continua conferindo e calculando tudo em tempo real. Ao entrar no manual, a escala automática atual vira o ponto de partida (nada se perde); voltar ao automático refaz a escala (com confirmação).

## Contratos novos (14/12/2026)

**Privacidade (o repositório é PÚBLICO):** arquivos reais de clientes (pasta `Z:\EMPRESAS\...`, `Z:\HESLEY\...`) só podem ser LIDOS no lugar onde estão. Nunca copiar para o projeto, nem nomes/CNPJ/salários reais em testes, exemplos, comentários ou modelos embutidos — fixtures sempre com dados fictícios no mesmo layout.

**Turnos diferentes na mesma equipe** (comum em supermercado):
```js
empresa.turnos = [ { id: 't1', nome: 'Manhã', dias: [Turno|null ×7] }, … ]   // 0 a 4; vazio = todos no mesmo horário
funcionario.turno = 't1' | ''                                               // id do turno; '' = horário único
```
Ao atribuir um turno, a interface copia `dias` para `f.atual` e chama `propostaInicial`. No motor, o rodízio de folgas equilibra por **grupo + turno** (cada turno mantém sua cobertura); `resumo.coberturaTurno = { idTurno: [n ×7*semanas] }`. `limpar` saneia os dois campos.

**Reforço de equipe** — `Escala.motor.reforco(sim) → { faltam, custoMes, porGrupo: [{ grupo, turno, hoje, precisa, faltam, salarioMedio }] }`: quantas pessoas a mais cada grupo (+turno) precisa para manter, em todos os dias, a mesma quantidade de gente que trabalha hoje (`f.atual`). `precisa = max(teto(dias-pessoa de hoje ÷ dias de trabalho por pessoa na nova escala), teto(minutos de hoje ÷ metaSemanal))`; `faltam = max(0, precisa − hoje)`. Sem `f.atual` preenchida → `faltam = 0`.

`config.reforco = 'equipe' | 'cargo'` (padrão e valor ausente/inválido: 'equipe' = qualquer colega cobre a folga, a conta é feita pela equipe inteira de cada turno, `grupo: 'Equipe'`; 'cargo' = só o mesmo cargo, por grupo + turno). O seletor 'Quem cobre a folga?' [Qualquer colega] [Só o mesmo cargo] fica na 1ª linha do aviso e no topo do 'entenda'. `Escala.motor.reforcoModelos(sim)` devolve os funcionários-modelo dos contratados (mesma distribuição usada em `reforcoDias` e em 'Simular com +N').

`Escala.motor.reforcoDias(sim) → { n, dias: [{ dow, aberto, hoje, sem, com } ×7] }`: por dia da semana, quantas pessoas trabalham hoje, o menor nº na escala atual (`sem`) e numa cópia com os `n` contratados (`com`); nunca muda a sim. Na tela, o aviso fica abaixo da grade (total + etiquetas por cargo) e o 'entenda' mostra as tabelas 'Por dia' e 'Quem contratar'.

`Escala.motor.semanasCurtas(sim) → { casos, pessoasPorSemana, minutos, falta, dows, comAcordo }`: pessoa-semanas abaixo da meta por causa de dia curto (quem trabalha no sábado de 4h fica com 4 × 8h + 4h = 36h sem acordo de compensação). A tela mostra a faixa 'Quem trabalha no sábado fica com 36h na semana' com [Tenho acordo de compensação] [Menos gente no sábado] [Deixar assim].

**Escritório** — `Escala.leis.escritorio = { nome: 'Chagas Contábil', email: 'rh@chagascontabil.com.br' }` (vazio = o botão abre o e-mail sem destinatário).

**Exportação nova** (`Escala.exportar`):
```
arquivoExcel(sim) → Promise<File>      // o mesmo .xlsx de excel(sim), sem baixar (para 'Enviar ao escritório')
dominio(sim) → baixa 'Jornadas para a contabilidade.xlsx'   // também é a aba 'CONTABILIDADE' do relatório (o nome 'Domínio' nunca aparece para o usuário: quem usa é o cliente)
```
O relatório (Excel e PDF) segue o modelo padrão do escritório: abas LEIA-ME, PARAMETROS, SIMULACAO 5x2 (um bloco por funcionário/grupo de mesmo horário: jornada atual × proposta 5x2, com verificação), REVEZAMENTO (T/F por dia) e FUNCIONARIOS, mais a aba CONTABILIDADE. Aba CONTABILIDADE: quadro 'Horários a cadastrar' (código H1, H2…, entrada, saída p/ intervalo, retorno, saída, horas/dia — um por horário distinto) e quadro 'Funcionários' (nome, cargo, turno, jornada semanal, horas/mês = divisor, horário de cada dia da semana pelo código, folgas: dias fixos ou 'rodízio').

**Histórico local** — `localStorage['escala.historico']`: até 20 simulações `{ id, nome, quando, sim }` (saneadas por `limpar`; mesma expiração de 30 dias). Menu 'Minhas simulações' e lista 'Continuar' na primeira tela. `localStorage['escala.tutorial']` marca o tutorial como visto ao concluir, pular ou fechar.

## Segurança (obrigatório em todo o código)

Os dados (nomes, salários) nunca saem do aparelho: não há servidor, nem envio, nem telemetria. Barreiras:

- **CSP** em `<meta http-equiv="Content-Security-Policy">` no `index.html`: `default-src 'none'`; scripts, estilos, fontes e imagens só de `'self'` (nenhum host externo); sem `unsafe-inline`/`unsafe-eval` em script; `connect-src 'self'`; `object-src 'none'`; `base-uri 'none'`; `form-action 'none'`. Portanto: **nenhum** script inline, `onclick=""`, `javascript:`, `eval`/`new Function`. Preferir também zero `style=""` em HTML gerado (usar classes/CSSOM).
- **Nada de HTML vindo de dados**: todo texto de arquivo/usuário passa por `esc()` antes de entrar em `innerHTML` (ou usa `textContent`).
- **`js/seguranca.js`** (`Escala.seguranca`, carregado depois de `leis.js` e antes de `motor.js`), contrato:
  ```
  limites → { funcionarios: 300, nome: 80, texto: 60, empresa: 100, semanasMin: 4, semanasMax: 8, arquivoMB: 15, linhas: 5000, colunas: 80, salarioMax: 1000000 }
  texto(v, max) → string segura (sem caracteres de controle nem marcas invisíveis/bidi, espaços normalizados, cortada em max)
  limpar(obj) → sim saneada por lista branca (tipos, faixas e tamanhos corrigidos; chaves desconhecidas e __proto__/constructor/prototype descartadas) ou null se irrecuperável; nunca lança
  cifrado(textoOuObj) → bool
  cifrar(sim, senha) → Promise<string JSON>     // AES-GCM 256 + PBKDF2-SHA256 (≥ 310.000 iterações), sal e IV aleatórios
  decifrar(textoOuObj, senha) → Promise<sim>     // rejeita com Error('Senha incorreta') (err.codigo = 'senha')
  ```
  Tudo o que entra no estado — `localStorage`, arquivo `.json` aberto, linhas importadas — passa por `limpar`/`texto`.
- **Importação**: limite de tamanho e de linhas/colunas; tipo conferido pela assinatura do conteúdo; pdf.js com `isEvalSupported:false`, sem XFA/scripts; macros nunca executam (só leitura de células).
- **Exportação**: textos sempre como célula de texto (nunca fórmula); valor iniciado por `= + - @` não vira fórmula em nenhum formato.
- **Arquivo salvo** pode ser protegido por senha (`exportar.salvar(sim, senha?)`, `exportar.abrir(File, senha?)` → rejeita com `err.codigo = 'senha'` quando falta/errou a senha).
- **Guarda local**: `localStorage` expira após 30 dias sem uso; menu tem 'Apagar meus dados'.
- **Resiliência**: nenhum dado corrompido pode travar a tela — erro em qualquer render cai numa tela de recuperação.
- **Hospedagem**: usar os cabeçalhos de `_headers` (CSP, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: no-referrer`, HSTS) e sempre HTTPS.
- **Publicação**: `sh publicar.sh` monta `dist/` só com o que vai ao ar (index.html, `_headers`, css, js sem `testes*`, vendor, assets, `modelo/modelo-equipe.xlsx`); na hospedagem, comando de build = `sh publicar.sh`, pasta de saída = `dist`. Testes, exemplos, scripts e este arquivo não são publicados.
- **Endurecimento (auditoria de 15/12/2026)**: com `?demo=` na URL nada é gravado no `localStorage` (`ui.semGravar`); zip (xlsx/docx) é recusado antes de abrir se o diretório central declarar > 60 MB, > 2.000 entradas, razão > 200 em entrada > 5 MB ou Zip64 (`zipPesado` em importar.js); `erros.js` esconde a página e marca `Escala.bloqueado` quando ela está dentro de iframe (o `init` não roda); sem `Escala.seguranca` o app não inicia (falha fechada); ids `__proto__`/`constructor`/`prototype` são trocados no saneamento; senha do arquivo protegido: mínimo 8 caracteres para cifrar (abrir aceita as antigas); itens vencidos (30 dias) são apagados ao abrir a página; registro de erros limitado a 40 entradas. CSP sem `data:`/`blob:`.
- **Privacidade (LGPD — Lei 13.709/2018, arts. 6º, 9º, 18, 41 e 46, lidos no Planalto em 15/12/2026)**: tela `abrirPrivacidade()` (`data-act="m-priv"`; menu, rodapé e "Saiba mais" na tela inicial) informa dados usados, finalidade, local (só o aparelho), prazo (30 dias), compartilhamento (só se o usuário enviar), direitos, registro de acesso pela hospedagem e contato (`leis.escritorio`); traz o botão "Apagar meus dados". Coletar só o necessário: nenhum campo novo de dado pessoal sem necessidade para o cálculo. Não lidas: normas da ANPD (ex.: dispensa de encarregado para agentes de pequeno porte).

Marca do sistema: **Escala Mais+** (logos recortadas em `assets/`): `escala-logo.png` / `escala-logo-p.png` (padrão, fundo claro), `escala-logo-negativa.png` / `-p` (só em fundo escuro), `escala-simbolo.png` / `escala-simbolo-negativo.png`, ícones `escala-icone-{32,48,96,192}.png` (transparentes) e `escala-icone-180.png` (fundo branco, iOS). Cabeçalho: logo no desktop, símbolo no celular. A impressão leva a logo Escala Mais+ à esquerda e a da Chagas à direita.

Identidade Chagas: azul-marinho `#052460`, royal `#08267B`, verde `#8AE57C`, azul-céu `#71C7D8`, menta `#CAF1CE`, petróleo `#48778B`, branco; fonte Montserrat (fallback Arial). Texto marinho/royal em fundo claro; verde e azul-céu nunca como texto em fundo claro. Vermelho só para erro.
