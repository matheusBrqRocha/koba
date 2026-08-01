# Plano de implementação — Fundação declarativa de cenários

## Fonte normativa

A especificação aprovada
[`docs/superpowers/specs/2026-07-31-koba-declarative-scenarios-design.md`](../specs/2026-07-31-koba-declarative-scenarios-design.md)
é a fonte de verdade de comportamento, tipos, invariantes e acceptance gates. Este plano
define apenas ordem, seams e checkpoints. Antes de concluir cada task, conferir as seções e
critérios correspondentes da spec; qualquer omissão ou conflito favorece a spec.

## Resultado esperado

Entregar `/scenarios` e `/scenarios/:key?runtime=wc|react|angular` como bancada
reprodutível para Dev e QA, com um cenário smoke montado pelas três integrações nativas.
O Koba valida composições e eventos; não cria stories, Controls, exemplos de código ou
documentação de API concorrente ao Storybook.

## Regra transversal de documentação

- ao concluir cada task numerada ou commit funcional, atualizar imediatamente a seção
  correspondente de `docs/how-to-use.md` antes de avançar;
- registrar no Obsidian, no mesmo checkpoint, o que mudou, como usar/testar, evidências,
  limites e pendências;
- não adiar documentação para o fim da branch: a seção 14 apenas consolida índice, narrativa
  e evidências finais;
- uma task só muda para concluída depois desses dois registros e da revisão agnóstica do
  respectivo delta.
- tasks de shell, foco ou viewport também exigem revisão apartada de layout e acessibilidade
  no próprio checkpoint, sem esperar o gate final;
- cada commit funcional deve manter testes focados, Vitest completo e quatro builds verdes;
  nenhuma etapa pode depender de um commit posterior para restaurar a branch.
- commits que ativam rota/activity ou alteram iframe/postMessage/foco cross-document também
  exigem Playwright/axe focado no mesmo checkpoint;

## 1. Fixar o contrato público

- criar o namespace de cenários em `packages/contract/src/scenarios/`;
- exportar schema v1, tipos localizados, nós, slots, relações, diagnostics, plan e protocolo;
- adicionar a união fechada de bindings ready para WC, React e Angular;
- adicionar `withScenarioEnvironmentLocale` e fazer o helper atual delegar a ele;
- adicionar canonicalização, cópia plain JSON, fingerprint e deep-freeze reutilizáveis;
- exportar somente as superfícies necessárias em `packages/contract/src/index.ts`;
- começar por testes de shapes fechados, JSON safety, locale e bindings inválidos.

## 2. Implementar parser imutável

- validar versão, campos extras, metadata, IDs e vocabulário fechado;
- validar três locales exatos e strings não vazias;
- validar aninhamento de slot/span, profundidade 12 e limite de 200 nós;
- rejeitar funções, valores não JSON, números não finitos, `on*`, HTML/CSS/role/tabindex;
- projetar uma nova cópia normalizada e deep-frozen antes do brand;
- garantir que mutações no input ou no resultado não mudem fingerprint/compilações;
- cobrir fronteiras 12/13 e 200/201, colisões e ordenação dos diagnostics.

## 3. Implementar profiles e compilador

- cadastrar profiles v1 para button, button-icon, card e loading;
- validar identidade record/profile/catalog e todas as referências a `ControlSpec`;
- aplicar defaults na ordem `ControlSpec.default → component.initialArgs → override`;
- separar locale gerenciado e props localizadas dos props efetivos;
- validar required/null/kind/options, URLs seguras, nomes acessíveis e descendentes interativos;
- resolver slots, IDs físicos/IDREFs, heading levels e bindings runtime fechados;
- bloquear integralmente sem partial plan e ordenar diagnostics de modo estável;
- gerar projection/fingerprint, normalizar flags, omitir `undefined` e deep-freeze;
- testar cache keys, warnings, JSON round-trip e equivalência semântica das três plans.

## 4. Criar catálogo Koba-owned e smoke fixture

- manter definitions fora do manifesto do Design System;
- adicionar `card-action-smoke` com card, stack, heading, text, row, dois buttons e loading;
- preencher todos os textos/nomes em `pt-BR`, `en-US` e `es`;
- compilar o catálogo somente depois do manifesto normalizado;
- expor contagens, cobertura, bloqueios e disponibilidade sem transformar em galeria;
- renderizar catálogo vazio como estado informativo estável, sem fabricar cenário/runtime;
- criar fixtures inválidas apenas para testes dos estados shell.

## 5. Implementar protocolo e integridade de execução

- tipar custom props, request, ready, settled e runtime errors;
- validar/copy/fingerprint/deep-freeze o request completo antes de mutar DOM;
- manter sessão/revisão/scenario/runtime/environment/plan no ledger;
- rejeitar stale A→B→A, plan tampered e sender mutation;
- definir e testar transições puras: ready+settled no mount, apenas settled em update,
  revisão nova no retry e retenção do último request verificado em update failure;
- manter UI, live-region ownership, unknown route e retry visual fora deste commit puro;
- criar `tests/helpers/scenarioAdapterConformance.ts` com um driver comum para
  mount/update/dispose e asserts de plan, locale, slots, IDs, eventos, cleanup e foco;
- fazer o mesmo harness rodar nas três configurações de teste, sem copiar expectativas.

## 6. Implementar adapter WC real sem rota pública

- consumir apenas o binding `custom-element` ready do plan;
- criar o custom element verdadeiro e atribuir properties;
- projetar slots como nós reais e preservar ordem/identidade;
- aplicar host `lang`, locale binding e props localizadas in-place;
- observar eventos declarados por composed path uma única vez;
- reconciliar brand/theme/locale/grid sem recriar foco;
- exercitar mount/update/dispose por harness direto de custom props, sem ativar `/scenarios`;
- passar no conformance harness compartilhado e manter asserts WC específicos de custom
  element/property/event; testar dispose/remount, eventos aninhados e mutação tardia.

## 7. Implementar adapter React real sem rota pública

- resolver `binding.name` do pacote React e renderizar o export verdadeiro;
- usar keys de node ID, props nativas e filhos/slots reais;
- preservar o `CustomEvent` original no forwarding;
- reconciliar ambiente sem remount da árvore focada;
- exercitar o adapter pelo mesmo harness contratual ainda sem activity pública;
- passar no conformance harness compartilhado e manter asserts do export React/children/
  CustomEvent; provar que Custom Element cru não satisfaz o teste.

## 8. Implementar adapter Angular real sem rota pública

- validar `binding.name` pela convenção estável do selector e resolver o directive por
  selector público na collection `DIRECTIVES`, sem depender de `Function.name` minificável;
- criar o componente via `createComponent` e application environment injector;
- usar `ComponentRef.setInput`, projectable nodes e subscriptions de outputs;
- anexar/desanexar views e destruir tudo deterministicamente;
- exercitar o adapter pelo mesmo harness contratual ainda sem activity pública;
- passar no conformance harness compartilhado e manter asserts de `DIRECTIVES`,
  `ComponentRef`, inputs/outputs/projectable nodes; provar que `document.createElement` não
  satisfaz Angular.

## 9. Construir shell amigável para Dev/QA ainda inativo

- usar a skill `frontend-design` antes de alterar a interface;
- criar catálogo com links nativos, alvo mínimo de 48 px e foco forced-colors;
- criar detail com h1, metadata `dl`, select nativo, canvas estável e diagnostics;
- criar status polite irmão do canvas e painel de erro persistente não-live;
- implementar estados unknown/blocked/error e retry visual com mensagem sanitizada;
- criar Event Inspector não-sticky, seguro por `textContent`, com clear/foco previsível;
- adicionar `scenario-layout.css` único com max 1440/1360, padding 24/40, gaps e grid;
- garantir 320/390, 200% text zoom, reduced motion e ausência de overflow;
- testar screens diretamente sem expor uma rota que monte consumidores incompletos;
- obter revisão de layout e acessibilidade do DOM/CSS antes do commit do shell;
- preservar limites visuais/funcionais com Storybook definidos na spec.

## 10. Fechar foco, eventos e announcements ainda sem rota pública

- implementar latch first-wins para fluid entre settlement e watchdog de 2 s;
- cancelar foco por interação posterior/revisão/dispose e impedir refoco por settle tardio;
- preservar select em runtime switch e definir fallbacks de popstate/retry;
- não anunciar eventos do inspector nem duplicar status DS/Koba;
- provar que environment failure anuncia somente pelo controlador global e não muta o status
  do cenário, enquanto a árvore anterior permanece visível;
- provar que unknown/blocked/error/retry não emitem anúncio de sucesso e que failed retry
  mantém painel não-live/foco conectado;
- manter live regions do DS observáveis como evidência do artefato;
- comparar DOM order, headings, IDs/IDREFs, names, states e tab order entre runtimes;
- executar revisão DOM/a11y automatizada nas montagens diretas dos três runtimes;
- obter nova revisão cruzada de acessibilidade e layout após integrar foco/announcements.

## 11. Ativar rotas e activity lifecycle atomicamente

Status deste checkpoint: implementado nesta entrega na branch
`codex/scenario-foundation`, com gates automatizados completos e registro no Obsidian.

- somente após os três adapters, shell, foco, events e announcements estarem verdes,
  adicionar `/scenarios` e `/scenarios/:key` ao root config;
- adicionar **Cenários** após **Comparar** no header e sincronizar `aria-current`;
- aceitar `runtime=wc` como default canônico e limpar a query fora de cenários;
- esconder/inertizar `env.runtimes` nas rotas de cenário;
- montar exatamente uma aplicação runtime segundo rota + query;
- desmontar a anterior antes de assentar a próxima;
- remover qualquer feature gate interno usado pelos harnesses no mesmo commit de ativação;
- emitir `UNKNOWN_SCENARIO settled:blocked` sem adapter e integrar blocked/error sem ready ou
  commit parcial;
- distinguir manifesto indisponível com `MANIFEST_UNAVAILABLE settled:blocked`, sem fallback
  local stale, request ou adapter;
- manter propriedade `scenarioExecution` própria em activity ativa mesmo se o request
  desaparecer ou ficar stale, impedindo fallback para o playground comum do MFE;
- registrar o spot-check VoiceOver junto ao checkpoint de viewport fixo, onde o ownership
  cross-document altera foco e live regions, evitando validar duas vezes um fluxo diferente;
- executar Playwright/axe focado provando activity Single-SPA real, runtime única e estados
  da rota antes do commit;
- cobrir reload, popstate, query inválida, runtime indisponível e cenário desconhecido.

## 12. Evoluir viewport fixo

**Status: concluída em 2026-08-01.** Implementação, unitários, Playwright/axe, quatro builds
e revisões independentes aprovados. A validação automatizada cobre WC/pt-BR, React/en-US,
Angular/es, unknown, URL parent/child, reload, histórico, foco, timeout e grid. O spot-check
manual com VoiceOver foi mantido explícito no gate seguinte quando indisponível no ambiente
automatizado.

- reconhecer scenario detail como validation detail path;
- aguardar `scenario-settled` exato antes do ACK;
- desativar latch/watchdog inicial do child e deixar o parent dono do foco pós-ACK;
- no timeout de transporte do parent, focar o iframe titulado, nunca o `h1` interno antes do
  ACK, e anunciar a falha uma vez;
- manter o status visual de ACK do parent não-live e impedir environment ACK de reabrir o
  latch de foco;
- adicionar `scenario-runtime-request` fechado e validado;
- atualizar URL do parent antes do snapshot `focusContent:false`;
- manter queries parent/child equivalentes e preservar runtime em back/reload/env update;
- compactar somente o child embutido, mantendo `h1`, runtime, ajuda acessível e canvas na
  primeira dobra sem repetir navegação, descrição ou metadados já expostos pelo parent;
- validar o reflow fixed de Mobile, Tablet e Desktop com parent de 320 px e overflow
  horizontal contido no scroller;
- validar ready/blocked/error/unknown por settle, timeout e interação posterior sem refoco
  ou timeout falso;
- executar smokes focados WC/pt-BR, React/en-US e Angular/es no frame, sem antecipar a matriz
  exaustiva do gate;
- executar o spot-check VoiceOver de ownership/foco/live regions no frame real;
- executar Playwright/axe focado sobre snapshot/ACK, postMessage, timeout e foco
  cross-document antes do commit;
- repetir a revisão cruzada sobre o iframe real antes do checkpoint de viewport.

## 13. Validar em camadas

- rodar testes focados a cada módulo antes da suíte completa;
- rodar Vitest completo e corrigir regressões;
- rodar Playwright/axe completo com 2 workers;
- executar exclusivamente neste gate a matriz exaustiva WC/React/Angular ×
  pt-BR/en-US/es em fluid e fixed, incluindo axe no parent e dentro do iframe;
- validar 320, 390, 200% text zoom, forced colors e reduced motion;
- validar exatamente uma runtime montada e nenhum listener tardio;
- rodar os quatro builds de produção, sem iniciar/subir ambiente prod;
- rodar `git diff --check` e revisar apenas o delta da branch;
- submeter deltas aos agentes agnóstico, layout e acessibilidade;
- incorporar todos os P0/P1/P2 antes de declarar a entrega concluída.

## 14. Documentar e entregar

- consolidar no `docs/how-to-use.md` já atualizado por checkpoint o fluxo Dev prepara / QA
  recebe Koba iniciado;
- documentar para Dev o roteiro completo: criar definition Koba-owned com três locales,
  selecionar apenas nós/props permitidos, não sobrescrever locale gerenciado, criar ou
  revisar profile para cada componente usado e validar o profile contra o manifesto;
- mostrar como compilar WC/React/Angular, interpretar ready/blocked, diagnostics, warnings e
  fingerprints, corrigir bloqueios e gerar a evidência antes do handoff;
- registrar comandos focados reais de cada módulo e os gates `pnpm test`,
  `pnpm test:a11y` e `pnpm build`, sem documentar comando que não tenha sido executado;
- documentar que QA recebe a instância já iniciada, navega pelos links/runtime/locale/
  viewport/inspector e registra evidência, mas não edita definition ou profile;
- revisar a documentação incremental de URLs, runtime, locale, viewport, eventos, retry,
  diagnostics e limites;
- atualizar README com o acesso aos cenários e a separação do Storybook;
- consolidar no Obsidian a implementação, decisões, evidências e pendências já registradas;
- manter todos os commits em `codex/scenario-foundation`;
- não fazer push, deploy, ambiente de produção ou alteração direta em `main`.

## Sequência de commits

1. `docs(scenarios): define declarative foundation` — concluído em `ca5935e`;
2. `docs(scenarios): plan declarative foundation`;
3. `feat(scenarios): add immutable scenario parser` — contrato/parser, testes e checkpoint
   how-to/Obsidian;
4. `feat(scenarios): compile native-ready plans` — profiles/compiler/fixture, testes e
   checkpoint;
5. `feat(scenarios): correlate scenario execution` — protocolo/ledger/conformance harness,
   testes e checkpoint;
6. `feat(scenarios): render plans with web components` — adapter WC inativo, testes e
   checkpoint;
7. `feat(scenarios): render plans with react` — adapter React inativo, testes e checkpoint;
8. `feat(scenarios): render plans with angular` — adapter Angular inativo, testes e
   checkpoint;
9. `feat(scenarios): add validation scenario shell` — catálogo/layout inativo, testes,
   revisões layout/a11y e checkpoint;
10. `feat(scenarios): finalize focus and event evidence` — latch/announcements/inspector,
    testes, revisões cruzadas e checkpoint;
11. `feat(scenarios): activate scenario validation routes` — rotas/activity atômicas, testes
    e checkpoint;
12. `feat(scenarios): validate scenarios in fixed viewport` — frame/URL/runtime/locale,
    testes, revisões cruzadas e checkpoint;
13. `test(scenarios): validate fixed multilingual execution` — matriz E2E/axe/gate e
    checkpoint;
14. `docs(scenarios): document dev and qa workflow` — consolidação final.

Cada commit funcional inclui seus testes unitários/contratuais no mesmo delta. O commit 13
adiciona apenas a matriz integrada e o gate final; ele não posterga a prova básica das
etapas anteriores.
