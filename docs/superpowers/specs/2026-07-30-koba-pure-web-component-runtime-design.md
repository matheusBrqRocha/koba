# Runtime Web Component puro do Koba — Design

- **Data:** 2026-07-30
- **Status:** aprovado em brainstorming
- **Base de código validada:** `feat/compare-event-inspector@6db1fc0`, com alterações locais do inventário, acessibilidade e Event Inspector preservadas

## Objetivo

Adicionar ao Koba um consumidor real de Web Components sem wrapper de framework,
com as rotas `/wc` e `/wc/:componentKey`.

Esse runtime será o baseline canônico para responder se um defeito está no
componente Stencil ou no wrapper React/Angular. A primeira entrega será
independente: a tela `/compare` continuará comparando somente React e Angular.

O runtime puro não documentará API, variantes ou exemplos editoriais. Essas
responsabilidades continuam no Storybook. O Koba continuará focado em
integração, comportamento e reprodução.

## Escopo aprovado

### Incluído

- novo micro-frontend `@koba/mfe-wc`, sem React ou Angular;
- rota de catálogo `/wc`;
- playground `/wc/:componentKey`;
- registro dos custom elements diretamente pelo pacote do Tangerina;
- aplicação direta de propriedades no elemento;
- projeção de slots padrão e nomeados;
- painel de propriedades compartilhado com a comparação;
- estado completo reproduzível na query string;
- Event Inspector baseado no contrato compartilhado;
- ciclo de vida Single-SPA com cleanup explícito;
- layout responsivo, acessibilidade e testes automatizados;
- estados explicativos para catálogo vazio, rota inválida e componente não
  registrado.

### Não incluído

- terceiro painel Web Component na `/compare`;
- comparação automática WC × React × Angular;
- alteração do comportamento atual dos wrappers;
- documentação de propriedades ou variantes;
- linkagem editorial com stories;
- cenários compostos;
- mudança no formato atual do manifesto;
- evolução semântica do Event Inspector que já está em andamento;
- persistência do histórico de eventos após trocar de componente ou desmontar o
  MFE.

## Arquitetura

### Novo pacote

Criar `packages/mfe-wc`:

```text
packages/mfe-wc/
  package.json
  tsconfig.json
  vite.config.ts
  src/
    spa.ts
    wcApplication.ts
    wcStage.ts
    eventInspectorView.ts
    styles/mfe-wc.css
    __tests__/
```

O pacote terá:

- TypeScript e DOM nativo;
- `vite-plugin-single-spa`;
- `@koba/contract`;
- `@gol-smiles/tangerina-web-core`;
- nenhum runtime ou wrapper React/Angular.

O servidor de desenvolvimento usará a porta `9103`. O build publicará a entrada
em `/mfe/wc/spa.js`.

### Registro dos custom elements

O bootstrap importará `defineCustomElements` de
`@gol-smiles/tangerina-web-core/components` e o executará uma vez.

Essa entrada registra o artefato exato que o Koba já consome e protege contra
definições duplicadas com `customElements.get`. O MFE não reconstruirá tags a
partir dos wrappers nem importará componentes individualmente.

Depois do registro, cada detalhe verificará `customElements.get(component.tag)`.
Se a tag do manifesto não estiver registrada no artefato atual, a tela mostrará
um estado explicativo e não fingirá que o componente foi executado.

### Ciclo de vida Single-SPA

`spa.ts` exportará `bootstrap`, `mount` e `unmount` manualmente:

- `bootstrap`: registra os custom elements;
- `mount`: cria a raiz `koba-wc-root` dentro do container da aplicação e monta
  a experiência correspondente à rota;
- `unmount`: remove listeners globais, listeners do host, DOM criado e
  referências internas.

O pacote não usará helper de framework.

## Responsabilidades do shell

Criar `packages/root-config/src/wc/wcScreen.ts`.

O shell será responsável por:

- interpretar `/wc` e `/wc/:componentKey`;
- renderizar introdução, catálogo e cabeçalho do detalhe;
- resolver o componente pelo catálogo normalizado;
- montar o mesmo painel de propriedades usado em `/compare`;
- calcular o estado inicial com `defaultCompareState` e `parseCompareState`;
- publicar alterações por `COMPARE_STATE_EVENT`;
- serializar o estado na URL com o fluxo já existente;
- limpar timers e listeners ao sair da rota.

O painel não será copiado para o novo MFE. `renderComparePanel` continuará sendo
a implementação única dos controles, ainda que futuramente possa receber um
nome de domínio mais genérico.

O shell utilizará HTML nativo semântico para seus controles. O instrumento de
teste não pode depender dos componentes que está tentando validar.

## Responsabilidades do MFE

O MFE receberá o catálogo via props do layout Single-SPA e será responsável por:

- resolver o componente solicitado na rota;
- derivar o mesmo estado inicial da URL para evitar corrida de montagem;
- escutar `COMPARE_STATE_EVENT`;
- criar o host com `document.createElement(component.tag)`;
- aplicar propriedades diretamente no objeto DOM;
- projetar slots;
- escutar os eventos declarados no catálogo;
- renderizar e limpar o Event Inspector;
- apresentar erros locais do runtime.

O MFE não controlará navegação, URL, catálogo editorial ou painel.

## Aplicação de propriedades

As propriedades serão aplicadas por atribuição direta:

```ts
(host as unknown as Record<string, unknown>)[name] = value;
```

Essa decisão preserva booleanos, números, objetos e arrays. Converter tudo para
atributo string produziria um consumidor artificial e esconderia defeitos da
API pública do Web Component.

Ao trocar de componente, o host anterior será destruído e um novo será criado.
Ao alterar apenas o estado, o mesmo host será atualizado. Uma falha de atribuição
será capturada e apresentada como erro do palco, sem quebrar o shell.

## Slots

O MFE reutilizará `buildSlotMarkup` de `@koba/contract`, garantindo a mesma
projeção observada nos wrappers:

- slot padrão entra como filho cru;
- slot nomeado usa um elemento com `slot="<nome>"`;
- conteúdo vazio permanece vazio;
- mudança de slot atualiza o light DOM do host.

O Koba é uma ferramenta local de desenvolvimento e já permite markup controlado
nos slots. Essa entrada não deve receber conteúdo remoto ou não confiável.

## Eventos e Event Inspector

Para cada `EventSpec` do catálogo, o palco instalará exatamente um listener no
host. O listener registrará:

- nome do evento;
- `event.detail`;
- timestamp do disparo.

O estado usará `emptyInspectorState`, `recordEvent`, `sortedCounters`,
`resolveLastEvent` e `formatEventDetail` de `@koba/contract`.

A interface exibirá:

- estado vazio;
- contagem por nome;
- último evento;
- sequência recente, limitada pelo contrato;
- horário;
- payload formatado;
- ação `Limpar`.

Limpar afeta somente o inspetor. Trocar de componente ou desmontar o MFE reinicia
o histórico. Todos os listeners serão removidos antes de substituir o host.

## Rotas e layout Single-SPA

Adicionar a aplicação `@koba/mfe-wc` ao layout:

```html
<route path="wc">
  <section id="koba-wc" class="koba-wc">
    <div id="koba-wc-list"></div>
    <div id="koba-wc-detail" hidden>
      <div id="koba-wc-heading"></div>
      <div class="koba-wc__workbench">
        <application name="@koba/mfe-wc" props="catalog"></application>
        <aside id="koba-wc-panel"></aside>
      </div>
    </div>
  </section>
</route>
```

Atualizar os import maps:

- desenvolvimento:
  `@koba/mfe-wc → http://localhost:9103/src/spa.ts`;
- produção:
  `@koba/mfe-wc → /mfe/wc/spa.js`.

Adicionar `Web Component` à navegação principal. A seção ativa, o título do
documento e o foco no `h1` seguirão o módulo de navegação já implantado.

## Experiência e layout

### Catálogo `/wc`

O catálogo terá:

- eyebrow `Web Component puro`;
- título `Escolha um componente para validar`;
- descrição curta explicando que a rota executa o elemento sem wrapper;
- cards para os componentes do catálogo atual;
- uma única ação por card: `Abrir playground WC`;
- estado vazio quando o manifesto não puder ser carregado.

Os cards não documentam variantes nem repetem conteúdo do Storybook.

### Playground `/wc/:componentKey`

O detalhe terá:

- link `← Todos os componentes`;
- título com nome e tag;
- texto explícito `Sem wrapper de framework`;
- área principal dividida entre preview e controles;
- painel de propriedades aberto inicialmente;
- preview com identificação `Web Component puro`;
- palco centralizado;
- Event Inspector abaixo do palco.

### Grid responsivo

O layout seguirá a documentação vigente do Tangerina:

- container máximo de `1360px`;
- margem lateral de `40px` a partir de `768px`;
- margem lateral de `24px` abaixo de `768px`;
- desktop: preview ocupa oito colunas e controles quatro;
- tablet: as duas áreas permanecem legíveis, com o painel limitado a uma largura
  útil;
- mobile: preview e controles ficam em uma coluna, nessa ordem;
- larguras são fluidas e nenhum conteúdo crítico depende de tamanho fixo.

### Superfícies e hierarquia

O workbench seguirá a linguagem do Card Container:

- superfície neutra;
- borda discreta;
- raio de `24px`;
- padding consistente;
- preview e controles formam regiões distintas;
- o card não será clicável, pois contém controles internos.

O palco terá fundo neutro e limite visual discreto. Ele não simulará o Card
Container com um componente Tangerina; será CSS do shell/MFE para manter o
instrumento independente.

### Controles

Todos os campos terão label visível. O painel continuará usando controles HTML
nativos e semânticos derivados do catálogo:

- checkbox para boolean;
- select para enums;
- input numérico;
- input textual;
- textarea para JSON e slots.

O disclosure do painel usará `<details>`/`<summary>`, aberto inicialmente. Essa
estrutura preserva teclado e leitor de tela e segue o comportamento documentado
para conteúdo expansível.

## Acessibilidade

- um único `h1` por estado da rota;
- foco no título após navegação SPA;
- skip link existente continua sendo o primeiro controle;
- controles com labels associadas;
- `aside` dos controles com nome acessível;
- preview identificado como região;
- mensagens de erro anunciadas com `role="alert"`;
- atualização do total de eventos anunciada sem ler novamente toda a timeline;
- botão `Limpar` com alvo de pelo menos `44px`, adotando `48px` no mobile;
- foco visível com contraste sólido;
- status nunca comunicado apenas por cor;
- suporte a `forced-colors`;
- transições removidas ou reduzidas em `prefers-reduced-motion`;
- ordem mobile: contexto, preview, eventos e controles;
- timestamps renderizados com `<time datetime="...">`.

## Estados e erros

| Situação | Comportamento |
| --- | --- |
| catálogo vazio | explica que o manifesto não foi carregado e orienta `pnpm ds:build` |
| `/wc/:key` desconhecida | mantém catálogo visível e informa que a chave não existe |
| tag no catálogo, mas não registrada | mostra a tag e informa que ela não está no artefato executável |
| falha ao registrar custom elements | callout de erro no MFE sem derrubar o shell |
| falha ao atribuir propriedade | erro do palco com nome da propriedade e valor preservado no painel |
| payload circular ou grande | usa a formatação defensiva do contrato |
| troca repetida de rota | desmonta sessão anterior sem duplicar listeners |
| unmount durante escrita da URL | cancela o timer pendente |

## Testes

### Contrato do runtime

- `/wc` monta somente `@koba/mfe-wc`;
- o import map de desenvolvimento usa a porta `9103`;
- o import map de produção aponta para `/mfe/wc/spa.js`;
- o pacote exporta `bootstrap`, `mount` e `unmount`;
- o pacote não importa React, Angular ou seus wrappers;
- portas dos três MFEs permanecem exclusivas.

### Palco Web Component

- cria a tag declarada no catálogo;
- atribui string, boolean, número, objeto e array como propriedades;
- não converte valores complexos em atributos;
- projeta slot padrão;
- projeta slots nomeados;
- atualiza props sem recriar o host;
- recria o host ao trocar de componente;
- registra uma vez cada evento;
- envia nome e `detail` ao inspetor;
- remove listeners e DOM no teardown;
- apresenta fallback quando a tag não está registrada;
- captura falha de atribuição sem lançar para o shell.

### Shell e estado

- `/wc` renderiza o catálogo;
- card navega para `/wc/:key`;
- detalhe reutiliza o painel;
- estado inicial vem dos defaults do catálogo;
- query string restaura props e slots;
- alterações publicam o mesmo contrato de estado;
- rota inválida não mantém sessão anterior;
- sair da rota cancela listeners e timer.

### Event Inspector

- começa vazio;
- incrementa contadores;
- preserva ordem temporal recente;
- formata payload defensivamente;
- `Limpar` zera apenas eventos;
- total é anunciado de forma não intrusiva;
- cleanup impede contagem depois do unmount.

### Acessibilidade e browser

Adicionar Playwright/axe para:

- catálogo `/wc`;
- detalhe `/wc/:key`;
- navegação por teclado no painel;
- foco após navegação;
- ação de limpar eventos;
- layout mobile e alvos de toque;
- `forced-colors`;
- nenhuma violação detectável WCAG A/AA.

### Verificação final

- `pnpm test`;
- `pnpm build`;
- `pnpm test:a11y`;
- `git diff --check`;
- inspeção visual desktop, tablet e mobile;
- teste manual de props, slots e eventos com pelo menos dois componentes.

## Critérios de aceite

1. `/wc` lista o catálogo atual sem depender dos wrappers.
2. `/wc/:key` renderiza a tag real do manifesto.
3. propriedades preservam seus tipos por atribuição direta.
4. slots e eventos usam os mesmos contratos dos outros runtimes.
5. o painel e a URL reproduzem o estado.
6. o Event Inspector funciona e não duplica listeners.
7. React e Angular permanecem inalterados em comportamento.
8. `/compare` continua com dois painéis.
9. o novo pacote não importa frameworks.
10. testes, build, acessibilidade e validação visual passam.

## Faseamento da implementação

1. contrato de layout, pacote, porta e import maps;
2. ciclo de vida do MFE e registro dos custom elements;
3. palco com propriedades, slots, eventos e cleanup;
4. shell `/wc`, catálogo, detalhe, painel e URL;
5. Event Inspector e estados de erro;
6. layout responsivo e acessibilidade;
7. testes completos e validação visual.

Cada fase deve preservar as alterações locais já existentes e manter os testes
verdes.

## Riscos e mitigação

| Risco | Mitigação |
| --- | --- |
| custom element já registrado por outro runtime | `defineCustomElements` e o artefato usam guarda por `customElements.get` |
| corrida entre mount e primeiro evento do shell | MFE também deriva o estado inicial da URL |
| propriedade complexa virar string | atribuição direta no objeto DOM |
| listeners duplicados após navegação | registro por sessão e teardown antes de trocar o host |
| novo runtime acoplar-se ao Event Inspector em andamento | consumir somente as funções públicas do contrato |
| conflito com alterações locais no shell e CSS | patches pequenos, leitura do diff antes de editar e nenhuma sobrescrita ampla |
| layout competir com o Storybook | conteúdo restrito a execução, estado, eventos e integração |
| DS quebrado derrubar o shell | registro e palco encapsulam erros e exibem callouts locais |

## Evolução posterior

Depois desta entrega e de validação independente, o mesmo MFE poderá ser montado
como terceiro painel em `/compare`. Essa evolução exigirá desenho próprio para:

- seleção de dois ou três runtimes;
- densidade e responsividade do comparador;
- baseline WC no Anemoi;
- comparação automática de eventos e DOM.

Nada disso será antecipado silenciosamente nesta task.
