# Presets de viewport reais do Koba — Design

- **Data:** 2026-07-30
- **Status:** aprovado por autonomia explícita do usuário
- **Branch:** `codex/viewport-presets`
- **Base:** `df1a29f`

## Objetivo

Permitir que Dev e QA validem breakpoints reais dos componentes em WC, React e Angular.
O preset precisa alterar o browsing context usado por CSS media queries, `matchMedia`,
unidades de viewport e APIs do navegador. Reduzir apenas a largura visual de uma `div`
não é aceito porque produziria evidência falsa.

## Escopo

Esta entrega inclui:

- preset fluido, que usa a janela atual;
- Mobile em 390 × 844;
- Tablet em 768 × 1024;
- Desktop em 1440 × 900;
- `EnvironmentState` v2 com migração transparente de URLs v1;
- browsing context same-origin isolado por `iframe`;
- largura e altura internas exatas;
- sincronização de ambiente, props, slots, URL e navegação;
- frame aplicado às rotas de detalhe WC, React, Angular e comparação;
- fallback direto para catálogo, inventário e boas-vindas;
- documentação Dev/QA, acessibilidade e testes.

Ficam fora:

- dimensões personalizadas;
- zoom ou escala visual;
- matriz automatizada de múltiplos viewports;
- screenshot ou diff visual;
- pop-up em nova janela;
- mudança no contrato do Anemoi.

## Alternativas consideradas

### A. Redimensionar apenas o stage

É simples, mas CSS media queries e `window.matchMedia` continuam lendo a janela externa.
Rejeitada por gerar validação enganosa.

### B. Um iframe por runtime

Garante viewport real, mas duplica shell, roteamento, contrato de props e sincronização
três vezes. Também dificulta a comparação e o Event Inspector.

### C. Um iframe same-origin para a rota completa — escolhida

O shell externo mantém origem e ambiente. A rota completa roda uma vez dentro de um
browsing context com dimensões exatas. Props, slots, Event Inspectors e os três runtimes
continuam usando o fluxo já validado.

O shell interno entra em modo embutido e **não monta** header, origem, ambiente, footer,
controlador de viewport ou live regions globais. O conteúdo de validação permanece
completo. No documento externo, as aplicações Single-SPA deixam de estar ativas enquanto
o detalhe roda no frame; portanto nunca existem duas instâncias ativas dos MFEs.

## Contrato v2

```ts
type KobaViewport = 'fluid' | 'mobile' | 'tablet' | 'desktop';

interface EnvironmentState {
  readonly version: 2;
  readonly brand: KobaBrand;
  readonly theme: KobaTheme;
  readonly viewport: KobaViewport;
  readonly grid: boolean;
  readonly runtimes: readonly KobaRuntime[];
}
```

Defaults:

```ts
{
  version: 2,
  brand: 'gol',
  theme: 'light',
  viewport: 'fluid',
  grid: false,
  runtimes: ['wc', 'react', 'angular']
}
```

URLs v1 continuam aceitas e são normalizadas com `viewport: 'fluid'`. Toda nova
serialização escreve v2.

Os presets têm catálogo canônico:

| ID | Nome | Largura | Altura |
| --- | --- | ---: | ---: |
| `fluid` | Janela atual | dinâmica | dinâmica |
| `mobile` | Mobile | 390 | 844 |
| `tablet` | Tablet | 768 | 1024 |
| `desktop` | Desktop | 1440 | 900 |

## Rotas enquadradas

O frame é criado somente para detalhes executáveis:

- `/wc/:componentKey`;
- `/react/:componentKey`;
- `/angular/:componentKey`;
- `/compare/:componentKey`.

Em `/`, `/wc`, `/react`, `/angular`, `/compare` e `/inventory`, o preset permanece na URL,
mas o shell mostra a tela diretamente. Ao abrir um componente, o preset volta a ser
aplicado.

## Modo embutido

O endereço interno preserva rota, `state`, `env`, parâmetros externos e hash, e adiciona
`kobaFrame=1`.

Um documento só é considerado embutido quando:

- `kobaFrame=1` está presente; e
- `window.parent !== window`.

Isso evita que abrir a URL interna diretamente esconda o shell ou crie comportamento
incompleto.

No modo embutido:

- nunca é criado outro iframe;
- header, barra de origem, barra de ambiente, controlador de viewport, footer e seus
  listeners não são montados;
- o main usa toda a largura do browsing context;
- a navegação interna é promovida ao shell pai;
- `EnvironmentState` recebido do pai é aplicado pelo controlador já existente;
- `CompareState` publicado pelo painel é enviado ao pai;
- o Anemoi continua dentro da rota, sujeito ao bloqueio de escopo.

## Protocolo pai ↔ frame

Mensagens têm envelope versionado:

```ts
{
  source: 'koba-viewport-frame',
  version: 1,
  sessionId: 'id-do-frame-atual',
  revision: 1,
  type:
    | 'frame-ready'
    | 'snapshot'
    | 'snapshot-applied'
    | 'compare-state'
    | 'navigate'
    | 'focus-content'
    | 'focus-applied',
  payload: unknown
}
```

O pai valida:

- `event.origin === window.location.origin`;
- `event.source === iframe.contentWindow`;
- envelope, versão, tipo e payload.

O filho valida:

- `event.origin === window.location.origin`;
- `event.source === window.parent`;
- envelope e payload normalizado.

`navigate` remove `kobaFrame` antes de entregar o destino ao roteador externo. Mensagens
de outras janelas, origens, sessões ou revisões antigas são ignoradas. Todas as
mensagens usam `targetOrigin` exato; nunca `*`.

O handshake é `FRAME_READY → snapshot atômico → SNAPSHOT_APPLIED`. O snapshot carrega
rota, ambiente e estado de comparação juntos, antes da montagem dos MFEs. O pai exibe
`aria-busy` até a confirmação e anuncia uma única vez o preset efetivamente aplicado.
Se uma revisão mais nova chegar enquanto o filho ainda registra seu aplicador, somente a
mais recente fica pendente e nenhum ACK é emitido antes da aplicação. Uma aplicação
assíncrona obsoleta também não pode confirmar uma revisão posterior.

## Estado e URL

- ambiente externo continua sendo a fonte de verdade;
- somente o pai cria entradas no histórico; o filho envia intenção de navegação;
- o filho aplica rota/snapshot com `replaceState`, sem manter uma segunda pilha;
- alteração de marca, tema, grid, runtime ou viewport é enviada ao frame;
- mudança de props/slots no frame atualiza `state` da URL externa com o coordenador;
- navegação no frame muda a rota externa;
- reload externo reconstrói o frame com o estado completo;
- voltar/avançar nativo altera primeiro a URL do pai e sincroniza o frame por snapshot,
  sem criar um passo intermediário no histórico do filho;
- `replaceState` instrumental não provoca loop de reload;
- trocar apenas o preset redimensiona o mesmo iframe sem perder estado.

## Instrumento visual

A barra de ambiente recebe o campo **Viewport**. O shell externo mostra uma região
**Viewport de validação** acima do conteúdo enquadrado:

- nome e dimensão exata;
- ação **Focar conteúdo do viewport**;
- iframe centralizado dentro de um scroller;
- régua visual sem escala;
- overflow horizontal contido no scroller, nunca no `body`;
- nenhum canvas falso ou miniatura.

O iframe usa `box-sizing: content-box` para que `contentWindow.innerWidth` corresponda
exatamente ao preset.

## Acessibilidade

- iframe com `title` específico contendo nome e dimensão;
- região do frame nomeada por heading;
- ação de foco com alvo mínimo de 48 px, que envia comando ao filho;
- o filho foca o `main`/heading interno com `tabindex="-1"` e confirma com ACK; o pai
  same-origin reforça a transferência após o ACK e mantém o protocolo como fallback;
- foco visível no iframe e na ação;
- remoção do frame com foco em qualquer parte da região devolve foco ao campo Viewport
  ou ao acionador mobile antes da remoção;
- o scroller recebe nome, instrução acessível, `tabindex="0"` e navegação determinística
  por `←`/`→`, `Home` e `End` quando há overflow;
- o `<main>` externo continua existindo como landmark; somente sua área de rota fica
  `hidden`/`inert` durante o enquadramento;
- `Escape` continua pertencendo aos componentes/diálogos internos;
- shell oculto no filho não permanece na árvore acessível;
- um único status `polite`/atômico anuncia somente o preset confirmado pelo filho;
- em 320/390 px o scroller contém o canvas sem overflow no documento;
- suporte a `forced-colors` e `prefers-reduced-motion`;
- teste real confirma `innerWidth`/`innerHeight` e `matchMedia`.

## Anemoi

O Anemoi atual usa sua própria matriz de viewport e não recebe o preset do Koba.
**Verificar** fica indisponível quando `viewport !== 'fluid'`. O texto de escopo inclui
essa restrição e qualquer resultado anterior é invalidado ao trocar de preset.

## Critérios de aceite

- URL v1 migra para estado v2 sem perda;
- iframe Mobile retorna `innerWidth === 390` e `innerHeight === 844`;
- iframe Tablet retorna `768 × 1024`;
- iframe Desktop retorna `1440 × 900`;
- media query de 767 px difere entre Mobile e Tablet;
- não existe frame aninhado;
- existe apenas uma montagem ativa dos MFEs;
- ambiente é aplicado antes dos MFEs do filho;
- props editadas no filho chegam à URL pai;
- navegação do filho atualiza a rota pai sem carregar `kobaFrame`;
- trocar preset preserva props e não recria o frame;
- navegar A → B → C e voltar/avançar altera somente o histórico do pai;
- reload e back/forward restauram preset e estado;
- Anemoi bloqueia preset fixo;
- sem overflow do documento em 320 e 390 px;
- axe sem violações A/AA;
- testes, build e revisões independentes aprovados;
- `how-to-use` e Obsidian atualizados;
- nenhum deploy de produção.
