# Plano de implementação — Presets de viewport reais

## 1. Evoluir o contrato

- adicionar presets canônicos e dimensões;
- evoluir `EnvironmentState` para v2;
- migrar input v1 para `viewport: fluid`;
- testar defaults, campos inválidos e roundtrip.

## 2. Definir protocolo do frame

- detectar modo embutido sem falso positivo top-level;
- tipar envelopes pai/filho;
- incluir sessão, revisão e handshake READY/snapshot/APPLIED;
- sanitizar navegação;
- validar origem, source, tipo e payload;
- testar mensagens inválidas e URLs.

## 3. Implementar frame externo

- criar slot estável;
- montar somente em rotas de detalhe;
- preservar o mesmo iframe ao redimensionar;
- desativar a montagem Single-SPA externa enquanto o frame estiver ativo;
- conter overflow no scroller;
- expor dimensão e ação de foco;
- restaurar foco ao remover.

## 4. Implementar modo interno

- não montar shell global e evitar frame recursivo;
- não montar barra de origem ou ambiente;
- usar main em largura total;
- promover navegação ao pai;
- aplicar a rota interna somente com replace/reroute;
- enviar `CompareState`;
- receber e aplicar `EnvironmentState`.

## 5. Integrar URL e lifecycle

- refletir props/slots do filho na URL externa;
- refletir ambiente do pai no filho;
- reconstruir no reload e back/forward nativo;
- impedir loop em `replaceState`;
- manter o pai como único dono de push/back/forward;
- manter links externos e Storybook inalterados.

## 6. Atualizar o instrumento

- adicionar select Viewport;
- atualizar resumo e status;
- adaptar grid desktop;
- documentar quando o preset se aplica;
- bloquear Anemoi fora de `fluid`.

## 7. Validar

- contrato e protocolo unitários;
- controller e foco em jsdom;
- Playwright com `innerWidth`, `innerHeight` e `matchMedia`;
- estado pai/filho e navegação;
- A → B → C → voltar/avançar sem histórico paralelo;
- 320/390, forced colors, reduced motion e axe;
- suíte completa e build;
- revisões agnóstica, layout e acessibilidade;
- corrigir P0/P1.

## 8. Entregar

- atualizar `docs/how-to-use.md` e README;
- registrar no Obsidian;
- commit em `codex/viewport-presets`;
- não fazer deploy nem enviar para `main`.

## Resultado

- `EnvironmentState` v2 com presets `fluid`, `mobile`, `tablet` e `desktop`;
- browsing context real same-origin com dimensões CSS exatas;
- sincronização atômica de ambiente, comparação, rota e histórico sob revisão/sessão;
- fila latest-only durante bootstrap, sem ACK prematuro ou obsoleto;
- lifecycle com uma única montagem ativa dos MFEs;
- foco interno e retorno seguro no teardown, inclusive timeout, erro e `dispose`;
- scroller acessível com `←`/`→`, `Home` e `End`;
- fallback para **Janela atual** em erro de handshake ou dimensão;
- Anemoi bloqueado e evidência invalidada fora de `fluid`;
- documentação Dev/QA atualizada sem alterar o contrato do Storybook.

## Evidências finais

- Vitest: 62 arquivos e 392 testes aprovados;
- Playwright/axe: 52 cenários aprovados;
- viewport: 6/6 em Chromium, 6/6 em Firefox e 6/6 em WebKit;
- build dos quatro pacotes aprovado;
- `git diff --check` aprovado;
- revisões independentes de layout, acessibilidade e entrega agnóstica aprovadas após
  incorporação de todos os P0/P1;
- nenhum deploy de produção.
