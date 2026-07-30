# Plano de implementação — Origem dupla do Tangerina DS

**Especificação:** `docs/superpowers/specs/2026-07-30-koba-dual-ds-source-design.md`

**Objetivo:** permitir que Dev selecione atomicamente o checkout local ou um profile publicado, e que gere um build imutável e somente leitura para QA, sem criar ou publicar ambiente de produção.

## Restrições de execução

- preservar todas as mudanças não commitadas já existentes;
- não reescrever os `package.json` dos pacotes nem o `pnpm-lock.yaml` ao trocar origem;
- manter o Storybook como documentação canônica;
- usar os ports reais do workspace: root `9000`, React `9101`, Angular `9102`, WC `9103`;
- controles operacionais não dependem do DS em validação;
- atualizar o Obsidian apenas após a implementação validada;
- commits devem isolar a nova task sempre que o worktree permitir.

## Fase 0 — Baseline e correção documental

### Arquivos

- `docs/superpowers/specs/2026-07-30-koba-dual-ds-source-design.md`
- suíte atual

### Ações

1. executar os testes atuais antes das alterações;
2. registrar falhas preexistentes, se houver;
3. corrigir na especificação os rótulos dos health checks para:
   - root `9000`;
   - React `9101`;
   - Angular `9102`;
   - WC `9103`.

### Verificação

- `pnpm test`;
- diff limitado à correção documental antes da implementação.

## Fase 1 — Contrato de profiles e núcleo de domínio

### Arquivos novos

- `config/schemas/ds-profile.schema.json`
- `config/schemas/ds-source-overrides.schema.json`
- `config/ds-profiles/example-alpha.json`
- `config/ds-source.overrides.example.json`
- `scripts/ds-source/constants.mjs`
- `scripts/ds-source/errors.mjs`
- `scripts/ds-source/profile-store.mjs`
- `scripts/ds-source/source-identity.mjs`
- `scripts/ds-source/state-store.mjs`
- `scripts/ds-source/control.mjs`
- `tests/contracts/ds-source-profile.test.ts`
- `tests/contracts/ds-source-control.test.ts`

### Arquivos alterados

- `.gitignore`

### Ações

1. declarar os cinco pacotes obrigatórios e seus paths no checkout local;
2. validar schema version, ids, composição exata, versões exatas e tarballs;
3. carregar profiles commitados e overrides locais gitignored;
4. calcular identidade local e published;
5. gravar estado e journal por arquivo temporário + rename;
6. implementar `inspect()` e `activate()` com revision, lock e erros tipados;
7. usar adaptadores in-memory nos testes.

### Verificação

- profiles válidos e inválidos;
- registry recusa tags e ranges;
- tarball exige ref, version e SHA-512;
- pacote ausente ou extra é recusado;
- concorrência retorna `BUSY`;
- revision divergente retorna `STALE_REVISION`;
- falha mantém a origem anterior.

## Fase 2 — Resolução, geração e validação

### Arquivos novos

- `scripts/ds-source/command-runner.mjs`
- `scripts/ds-source/artifact-resolver.mjs`
- `scripts/ds-source/generation-store.mjs`
- `scripts/ds-source/validators.mjs`
- `tests/contracts/ds-source-generation.test.ts`
- `tests/contracts/ds-source-validators.test.ts`

### Ações

1. resolver checkout local único;
2. resolver metadata e integridade de versões exatas de registry;
3. validar SHA-512 antes de usar `.tgz`;
4. materializar published em workspace ignorado e imutável;
5. validar nome, versão, entrypoints, manifest, tags, wrappers, peers e assets;
6. produzir descritor compartilhado e comprovante sem paths privados;
7. calcular fingerprint canônico;
8. reutilizar somente geração marcada como validada.

### Verificação

- geração local contém os cinco roots esperados;
- geração published mista pode ser preparada por adapter fake;
- manifesto ausente ou vazio é recusado;
- fingerprint independe da ordem das chaves e de paths locais;
- comprovante contém exatamente cinco pacotes.

## Fase 3 — Integração Vite e catálogo

### Arquivos novos

- `vite-plugins/ds-generation.mjs`
- `tests/contracts/ds-generation-vite.test.ts`

### Arquivos alterados

- `vite-plugins/ds-root.mjs`
- `vite-plugins/serve-catalog.mjs`
- `packages/root-config/vite.config.ts`
- `packages/mfe-wc/vite.config.ts`
- `packages/mfe-react/vite.config.ts`
- `packages/mfe-angular/vite.config.ts`
- `packages/root-config/src/catalog/fetchCatalog.ts`

### Ações

1. consumir `KOBA_DS_GENERATION` quando definido;
2. manter fallback local compatível;
3. aplicar aliases dos cinco pacotes em todos os builds;
4. servir catálogo da mesma geração;
5. anexar fingerprint ao catálogo/status;
6. invalidar cache do browser por fingerprint.

### Verificação

- os quatro Vite configs apontam para um único descritor;
- nenhum config resolve independentemente outro checkout;
- catálogo published não lê arquivos do checkout local;
- testes de contrato confirmam o mesmo fingerprint.

## Fase 4 — Build parametrizado e comprovante QA

### Arquivos novos

- `scripts/build-koba.mjs`
- `scripts/ds-source/build-receipt.mjs`
- `tests/contracts/ds-source-build.test.ts`

### Arquivos alterados

- `package.json`
- `scripts/serve-prod.mjs`
- `.gitignore`

### Ações

1. substituir o build recursivo direto por um controlador;
2. aceitar `pnpm build --profile <id>`;
3. manter build local quando `--profile` não for informado;
4. preparar a geração antes dos quatro builds;
5. injetar `KOBA_DS_GENERATION` e modo `build-readonly`;
6. gerar `ds-source.json` e comprovante incorporado ao shell;
7. servir catálogo e comprovante da geração do build.

### Verificação

- parser de CLI exige id válido;
- build published falha antes de compilar se profile for inválido;
- comprovante não contém path, usuário ou credencial;
- UI consegue diferenciar Dev de build somente leitura.

## Fase 5 — Supervisor Dev e rollback

### Arquivos novos

- `scripts/dev-supervisor.mjs`
- `scripts/ds-source/dev-api.mjs`
- `scripts/ds-source/runtime-supervisor.mjs`
- `tests/contracts/ds-source-runtime.test.ts`

### Arquivos alterados

- `package.json`
- `scripts/run-stack.mjs`

### Ações

1. manter um processo pai estável;
2. iniciar os quatro Vites com uma única geração;
3. expor API local de snapshot e ativação;
4. comunicar preparing, validating e restarting;
5. reiniciar o grupo de processos;
6. verificar root `9000`, React `9101`, Angular `9102` e WC `9103`;
7. promover o estado somente após os health checks;
8. restaurar a geração anterior em falha;
9. recuperar journal incompleto na inicialização;
10. sanitizar paths e erros antes de responder ao browser.

### Verificação

- runtime fake cobre restart e rollback;
- uma falha antes do restart não para a stack atual;
- falha depois do restart restaura a anterior;
- rollback falho retorna `ROLLBACK_FAILED`;
- API mutável existe somente no supervisor Dev.

## Fase 6 — Barra de origem Dev e identidade QA

### Arquivos novos

- `packages/root-config/src/status/dsSourceBar.ts`
- `packages/root-config/src/status/dsSourceClient.ts`
- `packages/root-config/src/status/__tests__/dsSourceBar.test.ts`
- `packages/root-config/src/status/__tests__/dsSourceClient.test.ts`

### Arquivos alterados

- `packages/root-config/src/status/types.ts`
- `packages/root-config/src/status/dsStatusBanner.ts`
- `packages/root-config/src/koba-root-config.ts`
- `packages/root-config/src/styles/shell.css`

### Ações

1. evoluir a faixa atual em vez de criar outra camada;
2. renderizar com DOM persistente, sem substituir a faixa por `innerHTML`;
3. mostrar origem ativa separada da seleção pendente;
4. usar `<select>` nativo e botão explícito de aplicar;
5. consultar progresso durante a ativação;
6. persistir rota, query, hash e foco em `sessionStorage`;
7. recarregar apenas após sucesso;
8. anunciar resultado após o reload;
9. no build, omitir controles e mostrar comprovante somente leitura.

### Verificação

- alterar o select não chama activate;
- botão desabilitado sem mudança;
- uma ativação por clique;
- status e alert são regiões distintas;
- falha mantém seleção e retry;
- build não contém controle mutável.

## Fase 7 — Layout e acessibilidade

### Arquivos alterados

- `packages/root-config/src/styles/shell.css`
- testes da barra
- `tests/accessibility/ds-source-bar.spec.ts`
- `tests/contracts/shell-accessibility-styles.test.ts`

### Ações

1. aplicar a revisão do agente de layout;
2. aplicar a revisão do agente de acessibilidade;
3. garantir layout desktop em linha, tablet quebrável e mobile empilhado;
4. usar alvos mínimos de 48 px;
5. cobrir foco visível, forced colors e reduced motion;
6. evitar truncar origem e status;
7. testar foco e anúncio pós-reload.

### Verificação

- Vitest DOM;
- Playwright em desktop e 390 px;
- axe nos estados idle, pending e failure;
- teclado, forced colors e reduced motion.

## Fase 8 — Documentação

### Arquivos novos

- `docs/how-to-use.md`

### Arquivos alterados

- `README.md`

### Ações

1. explicar Koba versus Storybook;
2. documentar papéis de Dev e QA;
3. documentar checkout local;
4. explicar profiles, versões exatas, `.tgz`, SHA-512 e override;
5. documentar troca Dev e rollback;
6. documentar `pnpm build --profile <id>`;
7. explicar fingerprint e comprovante;
8. adicionar troubleshooting por código;
9. registrar que deploy/produção não estão incluídos.

### Verificação

- comandos citados existem;
- examples passam pelos validadores;
- README aponta para o guia sem duplicá-lo.

## Fase 9 — Revisão e encerramento

### Ações

1. executar revisão funcional;
2. solicitar parecer final dos agentes de layout e acessibilidade;
3. aplicar achados válidos;
4. executar:
   - `pnpm test`;
   - `pnpm build`;
   - smoke de profile com adapters/fixtures locais;
   - `pnpm test:a11y`, quando o ambiente permitir;
5. revisar o diff para não incluir alterações alheias;
6. atualizar a nota de entrega no Obsidian com evidências;
7. marcar a meta como concluída somente quando toda a implementação estiver validada.

## Estratégia de commits

1. `docs(ds-source): plan dual source implementation`
2. `feat(ds-source): add profile domain and generation`
3. `feat(ds-source): integrate vite and parameterized build`
4. `feat(ds-source): add dev supervisor and source api`
5. `feat(ds-source): add accessible source bar`
6. `docs(ds-source): document dev and qa workflows`
7. `test(ds-source): cover source switching and accessibility`

Como o worktree contém mudanças anteriores não commitadas, cada commit deve ser montado com paths explícitos e auditado por `git diff --cached --name-only`.
