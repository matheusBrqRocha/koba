# Estado global de ambiente do Koba — Design

- **Data:** 2026-07-30
- **Status:** aprovado por autonomia explícita do usuário
- **Branch:** `codex/environment-state`

## Objetivo

Criar uma fonte única, reproduzível e acessível para os eixos transversais de
validação do Koba. A primeira versão controla marca, tema, grid e runtimes
participantes, preserva o estado do componente e pode ser compartilhada por URL.

O ambiente é instrumento do Koba. Props, variantes, documentação e exemplos
editoriais continuam pertencendo ao Storybook.

## Recorte

Esta entrega inclui:

- `EnvironmentState` versionado;
- marca GOL, Smiles ou Clube Smiles;
- tema light ou dark;
- grid de validação ligado ou desligado;
- WC, React e Angular selecionáveis;
- URL determinística e compatível com o estado atual de props e slots;
- propagação para os três runtimes;
- barra global independente e responsiva;
- normalização contra runtimes ausentes no manifesto;
- reload, link compartilhável e `popstate`;
- documentação Dev/QA no `how-to-use`.

Ficam fora:

- viewport simulado;
- locale;
- superfícies on-brand/inverse;
- target do DS, que continua na barra de origem;
- conteúdo do Storybook;
- descarregamento do bundle de uma runtime não selecionada.

## Por que o viewport fica separado

Reduzir visualmente a largura de um elemento dentro da página não altera o
viewport usado por media queries do componente. Como o Koba é um validador,
essa aproximação geraria evidência falsa.

Viewport será uma entrega isolada com browsing context próprio, por exemplo um
frame controlado, para que CSS, `matchMedia` e breakpoints respondam à dimensão
selecionada de verdade.

## Alternativas consideradas

### A. Incorporar controles na barra de origem

Tem menor custo inicial, mas mistura identidade do artefato com a forma de
testá-lo, aumenta uma barra já densa e piora a leitura para QA.

### B. Barra independente e adaptativa — escolhida

A ordem é cabeçalho, origem, ambiente e conteúdo. Desktop apresenta controles
inline. Larguras menores mostram um resumo curto e abrem os mesmos controles em
um diálogo nativo.

### C. Painel lateral persistente

Oferece espaço, mas reduz a área medida, interfere na comparação tripla e se
aproxima visualmente de um painel de Controls do Storybook.

## Contrato

```ts
type KobaBrand = 'gol' | 'smiles' | 'clube-smiles';
type KobaTheme = 'light' | 'dark';

interface EnvironmentState {
  readonly version: 1;
  readonly brand: KobaBrand;
  readonly theme: KobaTheme;
  readonly grid: boolean;
  readonly runtimes: readonly KobaRuntime[];
}
```

Defaults:

```ts
{
  version: 1,
  brand: 'gol',
  theme: 'light',
  grid: false,
  runtimes: ['wc', 'react', 'angular']
}
```

Regras:

- runtimes têm ordem canônica WC, React e Angular;
- valores repetidos ou desconhecidos são removidos;
- o estado escolhido nunca fica sem runtime;
- indisponibilidade do componente é tratada separadamente da preferência
  global;
- campos inválidos caem individualmente no default;
- o parser nunca invalida o objeto inteiro por um único campo ruim.

## URL

O parâmetro `env` contém JSON legível e versionado:

```text
?state={...}&env={"version":1,"brand":"smiles","theme":"dark","grid":true,"runtimes":["wc","react"]}
```

Um coordenador único de URL:

- mescla atualizações sobre `window.location` no momento do flush;
- preserva pathname, parâmetros desconhecidos e hash;
- agrupa escritas concorrentes;
- permite cancelar apenas a chave pendente de uma sessão;
- usa `history.replaceState` para alterações instrumentais;
- reage a `popstate` sem criar outro registro no histórico.

O escritor atual de `CompareState` passa a usar esse coordenador e deixa de
reconstruir a query string.

## Propagação

O shell aplica o ambiente antes de iniciar o Single-SPA e publica
`koba:environment-state` a cada alteração.

O adaptador de tema aplica:

- contrato atual: `data-brand` e `data-theme` em `<html>`;
- compatibilidade de origens antigas: `data-tgr-brand` e `data-tgr-mode` no
  `<body>`;
- `data-koba-grid` no `<html>`;
- lista canônica em `data-koba-runtimes`.

Os controles do Koba permanecem visualmente neutros e independentes dos tokens
sob teste. Marca e tema existem para alterar as superfícies e componentes
validados, não para comprometer o instrumento de recuperação.

## Runtimes participantes

Na comparação:

- somente panes selecionadas são visíveis e acessíveis;
- a grade se recompõe para uma, duas ou três panes;
- runtime ausente no manifesto fica desabilitada com motivo textual;
- se uma origem tornar a seleção impossível, o shell escolhe a primeira runtime
  disponível na ordem canônica e anuncia o ajuste;
- se o foco estava dentro de uma pane removida, retorna ao grupo de runtimes.

Os bundles podem continuar montados pelo Single-SPA nesta versão. A seleção
define participação visual e semântica na comparação, não isolamento de
carregamento.

## Grid

O grid é diagnóstico visual e fica restrito às superfícies de validação:

- doze colunas a partir do breakpoint `md` oficial;
- margem de container em largura menor;
- `aria-hidden="true"`;
- `pointer-events: none`;
- camada abaixo de foco, menus e overlays;
- contraste suficiente para ser percebido sem impedir a leitura.

O grid não cobre header, barra de origem, barra de ambiente, controles de props
ou Event Inspector.

## Barra de ambiente

Nome: **Ambiente de validação**.

Controles nativos:

- `select` para marca;
- switch baseado em checkbox para tema;
- switch baseado em checkbox para grid;
- `fieldset` e checkboxes para runtimes.

Não será usado `role="toolbar"`, pois o instrumento usa navegação Tab nativa.
Também não serão usados componentes da origem Tangerina sob teste: uma origem
parcial não pode quebrar o próprio validador.

Layout:

- `>= 1200 px`: controles inline em faixa de até 1360 px;
- `< 1200 px`: resumo `GOL · Claro · Grid desligado · 3 runtimes` e ação
  **Configurar ambiente**;
- diálogo nativo com o mesmo formulário, sem duplicar IDs ou estado;
- em 390 px, diálogo e controles ocupam a largura disponível sem overflow;
- todos os alvos têm pelo menos 48 × 48 px.

## Acessibilidade

- landmark com nome único, diferente de **Origem do Design System**;
- labels nativos e `fieldset/legend`;
- uma região persistente `role="status"`, `aria-atomic="true"`;
- mudança normal nunca usa `alert`;
- foco permanece no controle alterado;
- fechar o diálogo retorna foco ao acionador;
- remover pane focada retorna foco ao grupo de runtimes;
- indisponibilidade nunca depende apenas de cor;
- suporte explícito a `forced-colors` e `prefers-reduced-motion`;
- grid fora da árvore acessível e sem interceptar eventos;
- ordem DOM igual à ordem visual;
- nenhum anúncio redundante no mount inicial.

## Unidades

### `@koba/contract/environmentState.ts`

Defaults, validação por campo, ordenação, parser, serializer e evento público.

### `root-config/state/urlStateCoordinator.ts`

Único responsável por mesclar e gravar parâmetros da URL.

### `root-config/environment/environmentAdapter.ts`

Aplica atributos e efeitos de layout sem conhecer a interface.

### `root-config/environment/environmentBar.ts`

Cria os controles, diálogo, resumo, status e ciclo de foco.

### `root-config/environment/environmentLayout.ts`

Calcula disponibilidade do componente atual e participação das panes.

Cada unidade tem contrato público pequeno e testes próprios.

## Fluxo

1. O shell carrega o manifesto.
2. O contrato lê e normaliza `env`.
3. O adaptador aplica marca, tema, grid e runtimes.
4. O Single-SPA inicia com o ambiente já ativo.
5. A barra monta no slot estável abaixo da origem.
6. Uma alteração normaliza o próximo estado.
7. O adaptador atualiza o documento e as panes.
8. O evento global é publicado.
9. O coordenador mescla `env` na URL.
10. A região de status anuncia uma confirmação curta.

## Limite do Anemoi nesta versão

O contrato atual do Anemoi recebe apenas `CompareState` e executa a paridade
React × Angular em seus próprios eixos. Ele não recebe marca, tema, grid ou a
seleção de runtimes do ambiente do Koba.

Para não produzir evidência com um contexto diferente do que a tela mostra, o
botão **Verificar** fica indisponível quando:

- a marca não é GOL;
- o tema não é claro;
- o grid está ligado;
- React ou Angular não participa da comparação.

O painel explica o recorte aceito. Propagar `EnvironmentState` para o serviço é
uma evolução contratual separada, coordenada com o Anemoi.

## Erros e fallbacks

| Situação | Resultado |
| --- | --- |
| `env` ausente | defaults |
| JSON inválido | defaults e barra operacional |
| campo inválido | fallback somente daquele campo |
| runtime repetida | deduplicação |
| nenhuma runtime válida | defaults canônicos |
| runtime ausente no componente | controle desabilitado e pane oculta |
| diálogo nativo indisponível em teste | fallback pelo atributo `open` |
| `popstate` | reaplica estado sem escrever nova URL |

## Testes

- roundtrip e idempotência do contrato;
- fallbacks individuais;
- ordenação e deduplicação de runtimes;
- preservação de `state`, query externa e hash;
- corrida entre props e ambiente;
- mount antes dos MFEs;
- atributos atuais e legados;
- uma, duas e três panes;
- runtime indisponível;
- grid restrito às superfícies;
- diálogo, Escape e retorno de foco;
- reload e `popstate`;
- 390 px sem overflow;
- axe nos estados default, dark/Smiles e runtime parcial;
- forced colors e reduced motion;
- suíte completa e build.

## Fora da fronteira do Storybook

O Koba controla somente eixos transversais de integração. Não cria Controls de
props, documentação de API, catálogo de variantes ou galeria de exemplos.
