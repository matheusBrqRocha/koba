# Koba

Orquestrador Single-SPA para validação dos componentes do Design System Tangerina
(`tangerina-web-core`) como Web Components puros e por meio dos wrappers React e Angular.

O Koba é uma bancada de integração: testa execução, estado, slots e eventos entre runtimes. A
documentação canônica de componentes, variantes e APIs continua pertencendo ao Storybook.
Na rota `/compare/:componentKey`, o Web Component puro é exibido primeiro como baseline dos
consumidores React e Angular; os três recebem o mesmo estado a partir de um único painel.

A visão consolidada do produto, seus públicos, capacidades, arquitetura, limites e próximos
passos está em [docs/koba-overview.md](docs/koba-overview.md).

## Arquitetura

| Pacote              | Porta | Descrição                                                               |
| ------------------- | ----- | ----------------------------------------------------------------------- |
| `@koba/contract`    | —     | Contratos compartilhados de ambiente, manifesto, eventos e cenários    |
| `@koba/root-config` | 9000  | Root config Single-SPA (shell, nav, import maps, CSS global do DS)      |
| `@koba/mfe-react`   | 9101  | Micro-frontend React 18 consumindo `@gol-smiles/tangerina-react`        |
| `@koba/mfe-angular` | 9102  | Micro-frontend Angular 20 consumindo `@gol-smiles/tangerina-angular`    |
| `@koba/mfe-wc`      | 9103  | Runtime TypeScript/DOM consumindo os Web Components do Tangerina direto |

No desenvolvimento, o DS pode vir do checkout local ou de um profile publicado com cinco
pacotes versionados em conjunto. O Koba resolve a origem antes de iniciar os runtimes e usa
aliases explícitos para impedir mistura entre gerações. Módulos nativos ESM com import maps
(sem SystemJS).

O catálogo é uma projeção de `/koba-manifest.json`, documento versionado que identifica a
origem, os cinco pacotes e a disponibilidade real de cada componente em WC, React e Angular.
O JSON Schema está em `config/schemas/koba-manifest.schema.json`. Cards e páginas consomem
essa disponibilidade para nomear runtimes ausentes e não exibem instrumentos de evento para
bindings que não podem executar.

A barra global **Ambiente de validação** aplica marca GOL, Smiles ou Clube Smiles, tema,
locale do componente, grid
diagnóstico, seleção de runtimes e presets de viewport com browsing contexts reais em
390 × 844, 768 × 1024 e 1440 × 900 px CSS. O estado v3 é compartilhável por URL e
preservado durante navegação, reload e histórico. O locale é aplicado ao host real e à
prop declarada no metadata, sem traduzir o shell nem serializar objetos `date-fns`. Os
presets validam integração e breakpoints; não emulam dispositivo, nem replicam Controls,
stories ou documentação de API. Esses conteúdos continuam no Storybook.

O catálogo **Cenários** (`/scenarios`) executa composições declarativas mantidas pelo Koba
em exatamente uma integração por vez. No detalhe, Dev e QA podem alternar WC, React e
Angular, locale, marca, tema, grid e viewport real. Em presets fixos, a execução ocorre no
iframe same-origin e o shell só confirma o snapshot depois do settlement exato do cenário;
URL, reload e histórico continuam pertencendo ao parent. Cenários validam integração e
jornadas reproduzíveis — não substituem stories, Controls ou documentação do Storybook.

## Como usar

O fluxo completo para Dev e QA, incluindo ambiente global, profiles, tarballs, troca
transacional, build somente leitura e solução de problemas, está em
[docs/how-to-use.md](docs/how-to-use.md).

Comandos principais:

```bash
pnpm dev                         # origem local e troca de profile pela interface
pnpm build                       # build somente leitura com a origem local
pnpm build --profile <profile>   # build somente leitura com origem publicada
```

## Pré-requisito da origem local

O `tangerina-web-core` precisa estar buildado com os componentes que serão validados. Faça
checkout da referência desejada e rode:

```bash
pnpm ds:build
```

Observação: o build de types do wrapper React (`tsup --dts`) falha por um conflito de tipo (`ariaLabel`) no próprio DS; o JS é emitido normalmente e o Koba declara os types localmente em `packages/mfe-react/src/types/tangerina-react.d.ts`.

## Uso

```bash
pnpm install
pnpm dev            # shell em http://localhost:9000
pnpm test           # suíte de testes unitários e de contrato
pnpm test:a11y      # Chromium + axe; viewport também em Firefox e WebKit
pnpm test:watch     # testes em modo watch
pnpm build          # checkout local
pnpm build --profile <profile>
pnpm serve:prod     # serve o build localmente em http://localhost:9000
```

## Testes

Vitest multi-projeto na raiz, com seis projetos:

| Projeto       | Escopo                                                                                                                        |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `contract`    | Estado, manifesto, eventos e parser, compilador e protocolo compartilhado de cenários                                         |
| `root-config` | Estado por URL, painéis de propriedades e sincronização das telas `/compare`, `/wc` e `/inventory`                            |
| `mfe-wc`      | Criação direta da tag, propriedades DOM, slots, Custom Events, Event Inspector e ciclo de vida da runtime pura                |
| `mfe-react`   | Hooks e componentes React (Testing Library) com o wrapper `TgrButton` mockado                                                  |
| `mfe-angular` | Serviços com signals, roteamento interno e `CompareStageComponent` renderizando o wrapper real via TestBed (Analog)            |
| `contracts`   | Layout Single-SPA, import maps, isolamento por runtime, manifesto normalizado, catálogo e contratos compartilhados             |

Os testes de contrato garantem que cada micro-frontend consome somente sua integração prevista e
que o shell aponta cada rota para a application correta. A suíte Playwright/axe cobre o
inventário, a runtime Web Component, cenários fluidos e fixed, navegação assistiva e axe no
parent e no iframe; os presets reais de viewport também executam em Chromium, Firefox e
WebKit.
