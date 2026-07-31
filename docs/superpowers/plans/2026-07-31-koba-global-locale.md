# Plano de implementação — Locale global

## 1. Evoluir o contrato

- adicionar códigos e labels canônicos;
- evoluir `EnvironmentState` para v3;
- migrar v1/v2 para `pt-BR`;
- adicionar e testar o adaptador de binding locale;
- adicionar `date-fns@3.6.0` como dependência explícita do contrato.

## 2. Integrar a barra de ambiente

- adicionar select nativo após Marca;
- expor suporte efetivo do componente atual;
- compactar o resumo;
- mover breakpoint inline para 1440 px;
- preservar foco ao mover o formulário entre shell e diálogo.

## 3. Aplicar nos três boundaries

- WC: ambiente observado e props efetivas sem remount;
- React: hook de ambiente, props efetivas e `lang` no host;
- Angular: serviço/signal de ambiente, `setInput` efetivo e `lang` no host;
- remover locale dos controles locais sem remover metadata.

## 4. Integrar frame e evidência

- transportar v3 no snapshot existente;
- confirmar somente após aplicação/rerender;
- manter o mesmo frame e estado em trocas rápidas;
- bloquear e invalidar Anemoi fora de `pt-BR`.

## 5. Validar

- contratos e migração;
- adapter objeto/string/ausente;
- WC/React/Angular com componente sintético localizável;
- barra, foco, ajuda e layouts de fronteira;
- URL, reload, popstate e viewport fixo;
- shell `pt-BR`, hosts localizados e axe;
- suíte completa, build e `git diff --check`;
- incorporar todos os P0/P1 dos três revisores.

## 6. Entregar

- atualizar `docs/how-to-use.md` e README;
- registrar resultado no Obsidian;
- commit em `codex/global-locale`;
- não fazer deploy nem enviar para `main`.
