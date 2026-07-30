# Web Component como baseline da comparação — Design

- **Data:** 2026-07-30
- **Status:** aprovado em brainstorming
- **Base de código validada:** `feat/compare-event-inspector@4c17dc8`, com alterações locais das entregas de inventário, acessibilidade, Event Inspector e runtime WC preservadas

## Objetivo

Adicionar a runtime Web Component pura à rota `/compare/:componentKey`, ao lado
dos consumidores React e Angular. A ordem fixa será:

1. Web Component puro, como baseline;
2. React 18;
3. Angular 20.

Os três consumidores receberão o mesmo estado de propriedades e slots publicado
pelo shell. O objetivo é permitir comparação visual e comportamental manual,
distinguindo defeitos do Custom Element de divergências introduzidas pelos
wrappers.

O Storybook continua sendo a fonte canônica de documentação, API, stories e
variantes isoladas. O Koba permanece como bancada de integração.

## Escopo

### Incluído

- montar `@koba/mfe-wc` na rota `/compare`;
- preservar `/wc` como bancada detalhada independente;
- suportar `/compare/:componentKey` no ciclo de vida da aplicação WC;
- apresentar uma variante compacta da runtime WC alinhada aos painéis React e
  Angular;
- aplicar ao WC o mesmo `CompareState` publicado pelo painel único;
- manter Event Inspectors independentes nos três consumidores;
- atualizar a linguagem da lista e do detalhe da comparação;
- layout responsivo para três painéis;
- lifecycle e limpeza de listeners;
- testes unitários, de contrato, acessibilidade e smoke visual.

### Não incluído

- comparação automática de eventos ou screenshots;
- baseline WC no payload ou pipeline do Anemoi;
- seleção dinâmica de runtimes;
- eixo de versões de framework;
- comparação local contra artefato publicado;
- alteração do catálogo normalizado;
- documentação de props, variantes ou stories.

## Abordagem

O pacote `@koba/mfe-wc` continuará sendo a única implementação da runtime pura.
Ele ganhará uma variante `compare`, sem duplicar a aplicação do Custom Element,
o tratamento de slots ou o Event Inspector.

Foram rejeitadas duas alternativas:

- incorporar a bancada completa de `/wc` na comparação, porque a trilha técnica
  e o preview amplo criariam uma coluna muito maior que as demais;
- renderizar o Custom Element diretamente no shell, porque isso quebraria o
  isolamento dos runtimes e criaria duas implementações WC.

## Layout Single-SPA

O primeiro painel de `.koba-compare__panes` será:

```html
<div class="koba-compare__pane koba-compare__pane--wc">
  <application name="@koba/mfe-wc" props="catalog,isCompare"></application>
</div>
```

Os painéis React e Angular permanecem depois dele e recebem as mesmas props.
Assim, a ordem do DOM, leitura e tabulação será WC, React e Angular.

## Aplicação WC

`mountWcApplication` reconhecerá tanto `/wc/:componentKey` quanto
`/compare/:componentKey`. A resolução da rota produzirá um contexto explícito:

```ts
type WcViewMode = 'standalone' | 'compare';

interface WcRouteContext {
  componentKey: string;
  mode: WcViewMode;
}
```

Ao mudar apenas o estado, o mesmo host do Custom Element será atualizado. Ao
mudar componente ou modo, a runtime anterior será descartada e uma nova será
montada. Sair das duas rotas desmonta conteúdo e listeners.

## Variante compacta

`mountWcRuntime` receberá uma opção de apresentação. A variante detalhada atual
permanece como default da rota `/wc`. A variante de comparação renderizará:

- cabeçalho `Web Component puro`;
- pacote `@gol-smiles/tangerina-web-core`;
- preview com altura compatível com React e Angular;
- Event Inspector abaixo do preview.

O estágio continuará usando `createWcStage`; não haverá segunda implementação
de propriedades, slots ou eventos.

## Estado e eventos

O shell continuará sendo a fonte única do `CompareState`. O evento
`koba:compare-state` será consumido simultaneamente pelos três MFEs.

Cada runtime mantém um Event Inspector próprio porque a existência, quantidade,
ordem e payload dos eventos são parte do que a comparação precisa tornar
observável. Limpar um painel não afeta os demais.

O texto do detalhe explicará que:

- o WC é o baseline;
- React e Angular consomem wrappers;
- uma divergência nos wrappers pode ser identificada comparando-os com o
  comportamento da primeira coluna.

## Layout responsivo

O layout seguirá o Grid Web do Tangerina:

- desktop amplo: grade de 12 colunas, quatro colunas para cada runtime;
- desktop ou tablet estreito: WC ocupa 12 colunas na primeira linha e React e
  Angular ocupam seis colunas cada na segunda;
- mobile: os três painéis ocupam 12 colunas e ficam empilhados;
- ordem visual e do DOM permanece WC, React e Angular;
- nenhum painel usa largura fixa;
- o sidebar de propriedades mantém o comportamento atual e passa para baixo do
  conjunto quando o espaço não comportar a bancada.

Os breakpoints serão validados visualmente, sem transformar medidas do design
em contratos frágeis além das mudanças estruturais necessárias.

## Acessibilidade

- cada preview terá nome acessível identificando runtime e componente;
- a ordem do DOM corresponde à ordem visual;
- foco visível e controles de limpeza permanecem disponíveis;
- nenhuma informação depende apenas da cor do acento superior;
- o mobile não produz rolagem horizontal no documento;
- a jornada `/compare/button` será verificada com teclado, axe e viewport móvel.

## Tratamento de falhas

- componente ausente mantém a comparação em estado ocioso, como hoje;
- estado de outro componente é ignorado pela runtime ativa;
- falha na atribuição de propriedade permanece contida no painel WC;
- trocar rota ou componente remove listeners antes de criar a próxima runtime;
- o painel WC não impede React e Angular de montar se o Custom Element estiver
  indisponível.

## Contratos de teste

Os testes observarão apenas interfaces públicas:

1. o layout da rota `/compare` monta WC, React e Angular nessa ordem;
2. `mountWcApplication` resolve `/compare/:componentKey`, monta a variante
   compacta e restaura o estado da URL;
3. `koba:compare-state` atualiza o mesmo Custom Element nos modos independente
   e comparação;
4. troca de rota ou componente descarta a runtime e seus listeners;
5. a variante compacta identifica runtime, pacote, preview e Event Inspector;
6. o CSS oferece três colunas amplas, composição intermediária e empilhamento
   mobile;
7. Playwright e axe validam `/compare/button` em desktop e mobile.

O desenvolvimento seguirá ciclos verticais: teste falhando, implementação
mínima e repetição para cada contrato.

## Critérios de aceite

- `/compare/button` exibe três consumidores simultâneos;
- WC é a primeira execução e está identificado como baseline;
- editar uma prop ou slot atualiza os três;
- o host WC não é recriado em atualização de estado;
- eventos podem ser observados e limpos independentemente;
- a comparação é utilizável em desktop, tablet e mobile;
- suites Vitest, build e Playwright/axe passam;
- a conclusão é registrada no Obsidian.
