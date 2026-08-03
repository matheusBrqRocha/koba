# Plano de implementação — Layout amigável da bancada de validação

## Fonte normativa

A especificação aprovada
[`docs/superpowers/specs/2026-08-02-koba-friendly-validation-layout-design.md`](../specs/2026-08-02-koba-friendly-validation-layout-design.md)
é a fonte de verdade. Este plano define ordem, seams públicos, ciclos TDD e commits.

## Resultado esperado

Nas rotas de cenário, o Koba apresenta uma única faixa global compacta de contexto,
uma linha local de execução e o componente real na primeira dobra. Origem, ambiente,
metadados e eventos permanecem acessíveis sob demanda. `Pronto para validar` descreve
somente settlement técnico, nunca um veredito de QA.

## Seams públicos aprovados

Os testes observam apenas interfaces confirmadas na especificação aprovada:

- `DsSourceController`: snapshot UI imutável, subscription, seleção, aplicação e retry;
- `EnvironmentPresenterPort`: snapshot hospedável, subscription e commit;
- `ContextAnnouncementBroker`: dedupe, correlação, prioridade e troca de superfície;
- DOM público da faixa/diálogo: labels, foco, estado, alertas e ações;
- DOM público do cenário: headings, runtime, status, canvas, disclosures e eventos;
- URL, lifecycle Single-SPA, viewport parent/child e primeiro `data-koba-scenario-node`;
- geometria observável com `getBoundingClientRect()` nas dimensões normativas.

Clientes HTTP do source, relógio, reload e navegador são boundaries injetáveis. Módulos
internos próprios não serão mockados. `ValidationContextCoordinator` e o projector visual
da origem são detalhes internos de orquestração: seus efeitos são observados pelo DOM,
lifecycle, foco, anúncios e ausência de listeners, não promovidos a novos seams normativos.

## Regra transversal

- trabalhar somente em `codex/scenario-foundation`;
- fazer um ciclo red → green por fatia vertical;
- cada commit funcional inclui o teste público Red, a integração Green, testes focados e a
  suíte root-config verde; nenhum commit de feature depende do commit final de testes;
- após cada checkpoint, executar também `pnpm test` antes de documentar/commitar;
- atualizar `docs/how-to-use.md` e Obsidian a cada checkpoint funcional concluído;
- manter source dirty como proveniência compacta, não como falha;
- não iniciar, publicar ou enviar ambiente de produção;
- submeter cada checkpoint de UI aos revisores de layout, acessibilidade e código agnóstico;
- não considerar o checkpoint concluído com P0, P1 ou P2 pendente.

## Baseline e evidência visual

Antes do primeiro Red:

- executar `pnpm test`, `pnpm test:a11y` e `pnpm build` para separar baseline de regressão;
- capturar screenshots viewport-only **before** de `card-action-smoke` fluid saudável em
  320 × 900, 390 × 844 e 1440 × 900;
- guardar os pares before/after e sua tabela de métricas em
  `ANEXOS/Koba/2026-08-friendly-layout/` no Obsidian, ligados à nota da entrega;
- executar o roteiro não bloqueante de cinco segundos e registrar se target, source,
  environment, runtime e execution state foram identificáveis;
- registrar falhas preexistentes sem atribuí-las ao delta.

## Owner e lifecycle de composição

No documento top-level, `bootstrap()` cria imediatamente um único coordinator interno. O
constructor do coordinator cria o `AbortController` **antes** de iniciar qualquer inspect e
possui desde o começo a factory/promise pendente. Ele expõe internamente `ready` e `dispose`,
permitindo abortar antes do controller existir. A sequência de `ready` é:

1. inicializa o environment controller sem presenter próprio;
2. inicia `createDsSourceController()` com sua assinatura normativa sem argumentos e corre
   a promise contra o `AbortSignal` interno; se o inspect resolver após dispose, o controller
   é descartado imediatamente e nunca monta ou emite;
3. obtém o único `EnvironmentPresenterPort`;
4. cria um `ContextAnnouncementBroker`;
5. entrega os três ao único `ValidationContextCoordinator`;
6. o coordinator monta exatamente um presenter full ou compact segundo a rota.

Após o handoff atômico, o coordinator possui controller resolvido, broker, presenters e
subscriptions. `sync(route)` usa uma
revision last-write-wins e troca apresentação atomicamente: fecha dialog, suspende broker,
limpa nodes inativos, restaura/move foco para alvo conectado, unsubscribe/dispose do
presenter anterior, monta o próximo e então reativa anúncios. `dispose()` é idempotente,
aborta logicamente o handoff da factory/inspect pendente que ele iniciou, cancela
apply/poll/RAF, encerra
presenter/broker/controller
e impede emissões ou listeners tardios. Frames embedded não criam source/context global.

Swaps repetidos full ↔ compact e dispose durante inspect/apply/poll/RAF fazem parte dos
testes públicos do coordinator.

## 1. Extrair o controller da origem

### Red

- testar criação assíncrona com inspect/fallback;
- testar snapshot inicial completo e subscription imediata;
- testar emissão após `selectCandidate`, sem alterar revision do source;
- testar busy/canApply/canRetry e precedência failure > busy > stale > dirty > healthy;
- testar a classificação visual compartilhada pelo DOM do presenter full; no checkpoint
  compact, testar paridade dos dois presenters para as mesmas snapshots;
- testar apply, rollback/failure, retry, return marker e dispose durante inspect/apply/
  polling/RAF pela API pública, sem emissão posterior.

### Green

- criar `dsSourceController.ts` e `DsSourceUiSnapshot`;
- criar um único projector interno puro no módulo do controller com kind, message, recovery
  e ARIA state; presenters importam o mesmo projector e não duplicam a precedência;
- mover estado e transações hoje privados de `mountDsSourceBar` para o controller;
- adaptar a barra completa para consumir o controller sem mudar seu comportamento público;
- manter client, storage, reload, frame e wait como boundaries injetáveis.

### Gate

- testes focados source controller + barra existente;
- suíte root-config;
- documentação de origem no how-to e checkpoint Obsidian;
- revisão agnóstica do delta.

## 2. Criar port de ambiente e broker de anúncios

### Red

- testar subscription imediata e updates de state/availability/scenarioMode;
- testar commit como caminho único para URL/reconciliation;
- testar `eventId`, `producer + correlationId`, sequence e kind;
- testar canal correto por prioridade, initial/history = zero, progress não superseded =
  exatamente um, progress superseded = zero ou um e terminal = exatamente um;
- intercalar source/environment, progress/success/failure, open/close e presenter swap,
  provando que produtores independentes não se preemptam;
- testar strip/dialog swap sem replay, perda ou anúncio sob superfície inativa;
- testar evento source/environment em full anunciado exatamente uma vez, swap full→compact
  sem replay, evento consumido em full nunca reaparecendo e dispose sem anúncio;
- testar return marker e anúncio de settlement/ACK somente após seus boundaries atuais.

### Green

- expor o `EnvironmentPresenterPort` a partir do controller existente;
- criar broker puro e presenter adapter para dois pares físicos status/alert;
- criar o `ValidationContextCoordinator` inicialmente com os presenters full atuais,
  provando owner único e lifecycle sem mudar a apresentação visual;
- conectar o broker aos live nodes legados por um full announcement adapter; eventos edge
  são consumidos uma vez na superfície ativa e nunca ficam enfileirados para compact;
- manter o alerta persistente sem live role e associar recovery por `aria-describedby`;
- preservar `announceEnvironmentStatus` e o consumo único do return marker.

### Gate

- testes focados de ambiente, source e broker;
- testes do coordinator para bootstrap abortável, full presenter único, swaps/dispose e
  zero listener/emissão tardia;
- revisão de acessibilidade sobre prioridade, foco e ownership;
- how-to + Obsidian do checkpoint.

## 3. Implementar faixa e diálogo de contexto

### Red

- testar que cenário troca as duas barras completas por uma faixa <= 96 px a 100%;
- testar os dois grupos globais da faixa: ambiente e origem;
- testar um único `Configurar contexto` e diálogo modal nomeado;
- testar foco no h2, Escape/cancel, close e retorno ao opener;
- testar source editável somente em Dev e read-only em QA/build, enquanto environment
  permanece editável em ambos e conclui mudança em no máximo duas ações; source seguro usa
  exatamente abrir → selecionar → aplicar;
- testar dirty compacto, stale/failure promovidos, retry excepcional e ARIA por estado;
- testar ordem excepcional `Configurar contexto → Tentar novamente → runtime → component`
  e ausência de retry fora de Dev + failure retryable + retry candidate;
- testar refresh in-place preservando `open`, foco e snapshot enquanto o mesmo presenter
  permanece montado;
- testar que full ↔ compact preserva seleção/snapshot no controller, mas fecha
  transacionalmente o modal ao desmontar o presenter e move o foco para um destino conectado
  da nova rota, sem reabrir dialog automaticamente.

### Green

- criar presenter de contexto composto sobre os dois ports;
- renderizar source e environment forms no diálogo sem duplicar estado/mutação;
- manter nodes e listeners estáveis durante updates;
- integrar o modo de apresentação à sincronização de rotas.
- estender o coordinator para compact em cenário e full fora dele, mantendo exatamente um
  presenter; full usa seu adapter live estável, enquanto compact usa seus pares físicos
  strip/dialog, sempre com um único owner ativo.

### Gate

- unitários da faixa/diálogo e regressões das barras completas;
- axe/teclado focado em cenário Dev e QA/read-only;
- reviews de layout, acessibilidade e código;
- how-to + Obsidian do checkpoint.

## 4. Simplificar shell e direção visual

### Red

- testar copy `Pronto para validar` e ausência de veredito de QA;
- testar os três grupos completos: execução local, ambiente e origem;
- testar remoção de Runtime/Estado do metadata e disclosure técnico nativo;
- testar `Área de validação`, status único e Event Inspector com count;
- testar somente runtime entre h1 e primeiro controle do componente no estado saudável;
- testar erro/bloqueio/retry sempre expostos;
- testar background pontilhado somente no canvas e controls reais >= 48 px;
- testar no próprio Red da fatia, com `card-action-smoke` fluid saudável:
  `main.top <= 160`, faixa `<= 96`, mount top `<=600` em 1440 × 900 e `<=630` em
  320 × 900/390 × 844, altura visível `min(270,mount.height)` em 320 e
  `min(214,mount.height)` em 390, largura `>= innerWidth-72` e interseção do primeiro
  `data-koba-scenario-node >= min(48,node.height)`;
- testar `box-shadow: none` nos summaries fechados, h1 sem border/shadow e indicador de
  foco com contraste mínimo de 3:1.

### Green

- reduzir header/descrição/metadata do detalhe;
- criar a linha local runtime + estado;
- aplicar paleta operacional e reduzir bordas, sombras, pills e gradientes repetidos;
- remover aparência de campo do foco programático do h1;
- manter embedded child compacto e sem contexto duplicado.

### Gate

- screenshots viewport-only **after**, nunca full-page, de `card-action-smoke` fluid
  saudável em 320 × 900, 390 × 844 e 1440 × 900, com a primeira dobra completa, pareados
  aos baselines de mesmo viewport/fixture/estado;
- checks automáticos de reflow/overflow também em 768, 1023 e 1024 px;
- capturas separadas do parent e child fixed quando a geometria fixed for afetada;
- revisão visual e responsiva do agente de layout;
- revisão semântica/foco do agente de acessibilidade;
- how-to + Obsidian do checkpoint.

## 5. Fechar geometria e regressões E2E

### Red/green por cenário

- fluid 1440 × 900, 320 × 900 e 390 × 844;
- reflow/overflow em 768, 1023 e 1024 px;
- source clean, dirty, published, stale, failure, fallback e label 120 caracteres;
- ready, blocked, error, unknown e manifest unavailable;
- parent scroller/frame e child artifact nos três presets fixed;
- primeiro `data-koba-scenario-node` visível em fluid e fixed;
- runtime/URL/reload/back-forward/environment/event/ACK/foco sem regressão;
- timeout fixed mantendo preset, iframe nomeado, ação de foco e exatamente um anúncio no
  parent, sem ACK tardio produzir novo foco/anúncio;
- 200% zoom, text spacing, forced colors, reduced motion e Axe outer/inner.
- validar alvos reais `getBoundingClientRect().height >=48`, ordem Tab saudável e
  excepcional, environment em duas ações e source em três;

### Gate final

- `pnpm test`;
- `pnpm test:a11y`;
- `pnpm build`, sem servir ou subir produção;
- `git diff --check`;
- VoiceOver manual, quando disponível, cobrindo dialog open/close, ready/error settlement,
  runtime switch, fixed ACK/timeout, focus restoration e ausência de anúncio duplicado;
  caso contrário registrar explicitamente a limitação;
- P0/P1/P2 = 0 nos três revisores;
- repetir o roteiro não bloqueante de cinco segundos e registrar before/after no Obsidian;
- consolidar `docs/how-to-use.md`, README se necessário e Obsidian.

## Sequência de commits

1. `docs(layout): plan friendly validation bench`;
2. `refactor(source): expose shared source controller` — inclui Red+Green, barra full e
   regressão focada/completa;
3. `feat(context): coordinate validation context` — inclui Red+Green de port, broker,
   coordinator, faixa/diálogo e regressão focada/completa;
4. `feat(layout): prioritize scenario validation target` — inclui Red+Green de shell,
   geometria normativa, screenshots e regressão focada/completa;
5. `test(layout): validate friendly scenario bench` — somente matriz cross-state,
   cross-viewport e AT complementar; não prova tardiamente features dos commits 2–4;
6. `docs(layout): document friendly validation workflow`.
