# Botão "Verificar" no /compare (verifyPanel) — Design

- **Data:** 2026-07-14
- **Status:** aprovado em brainstorming (aguardando plano de implementação)
- **Origem:** lado Koba da feature especificada no repo anemoi em `docs/superpowers/specs/2026-07-14-anemoi-servico-verificador-design.md` (seção "5. Lado Koba"). O serviço (`@gol-smiles/anemoi-service`) já está implementado e testado no branch `feature/anemoi-service` do anemoi.
- **Base de código validada:** este repo em `main@9d02668`.

## Objetivo

Dar ao dev, na tela `/compare`, um botão **"Verificar"** que dispara no Anemoi Service (`http://127.0.0.1:9200`) um run de paridade React×Angular do **exato estado** configurado no painel de props, acompanha o progresso por polling e mostra o veredito (✓ paridade / ✗ N px de divergência) com link para a galeria de evidência.

## Escopo

- **Dentro:** somente a "Opção B" — botão dispara run novo, polling, badge de resultado, link da galeria.
- **Fora:** a "Opção A" (ler `manifest.json` pré-existente de `outputs/anemoi-web/` ao abrir a tela); fase 2 (baseline WC, theme/brand/viewport no Koba); qualquer mudança nos MFEs; qualquer mudança no repo anemoi.

## Decisões tomadas

| Decisão | Escolha | Motivo |
| --- | --- | --- |
| Transporte | `fetch` cross-origin direto para `:9200` | o Anemoi já responde `Access-Control-Allow-Origin` para a origem do Koba; zero código de proxy |
| Config da URL | constante em `src/config.ts` (`ANEMOI_BASE_URL = 'http://127.0.0.1:9200'`) | repo não usa env vars hoje; trocar porta = 1 linha |
| Liveness | sem probe; botão sempre habilitado, falha tratada no clique | mais simples, zero mudança no Anemoi; erro de rede no POST vira badge "fora do ar" com instrução |
| Montagem | container dedicado `<section id="koba-verify-panel">` na `.koba-compare__layout` | unidade isolada com responsabilidade única, espelha o mount do `#koba-compare-panel` |
| Polling | 2s de intervalo, teto ~3 min | teto evita polling eterno; 3 min acomoda runs multi-célula (captura Chromium leva segundos por célula) |
| Eixos no POST | omitidos (`axes` ausente) | o painel do Koba não modela viewport/theme; o Anemoi aplica o default (`sm, lg`, `light`) |

## Arquitetura

Feature nova e isolada no shell (`packages/root-config`). Idiom da casa: módulos TS puros exportando `render*`, markup por template string com `escapeHtml`/`escapeAttr`, `querySelector` + `addEventListener`, fetch fail-soft, cópia e testes em pt-BR.

```
/compare (shell :9000)
  #koba-verify-panel ──(clique "Verificar")──► POST :9200/runs
        │                                        {mode:"state", compareState, card:"koba"}
        │                                        202 {runId} · 422 · 503 · rede=offline
        │◄─ poll 2s ── GET :9200/runs/:id ── {status, stage, summary, galleryUrl}
        ▼
  badge: running("capturando 3/8…") → passed ✓ | failed ✗ Npx | error ⚠ | timeout ⏱ | offline ⚠
  link "Galeria" → ${ANEMOI_BASE_URL}${galleryUrl} (nova aba)
```

## Componentes e contratos

### 1. `packages/root-config/src/config.ts` (novo)

```ts
export const ANEMOI_BASE_URL = 'http://127.0.0.1:9200';
```

### 2. `packages/root-config/src/compare/anemoiClient.ts` (novo)

Transporte puro, sem DOM. Testável com `fetch` stubado.

- `postRun(state: CompareState): Promise<{runId: string}>` — `POST ${ANEMOI_BASE_URL}/runs` com `{mode: 'state', compareState: state, card: 'koba'}`. Sem `axes`.
- `getRun(runId: string): Promise<RunStatus>` — `GET ${ANEMOI_BASE_URL}/runs/${runId}`.
- `pollRun(runId, {onUpdate, signal}): Promise<RunStatus>` — a cada 2s até status terminal (`passed|failed|error`) ou teto de 3 min; `onUpdate` recebe cada snapshot (para exibir `stage`); `signal` aborta (re-clique).
- Erros tipados com mensagem pt-BR acionável: rede → `ANEMOI_OFFLINE` ("Anemoi fora do ar — rode: npm run service (no repo anemoi)"); teto → `ANEMOI_TIMEOUT`; status ≠2xx → mensagem do body (`{error}`) quando presente.
- `RunStatus` espelha o contrato do serviço: `{runId, status: 'queued'|'running'|'passed'|'failed'|'error', stage?, summary?: {cells, mismatches, maxMismatchPx}, galleryUrl?, manifestUrl?, error?}`.

### 3. `packages/root-config/src/compare/verifyPanel.ts` (novo)

- `renderVerifyPanel(container: HTMLElement, getCurrentState: () => CompareState): void`
- Renderiza botão "Verificar" + área de badge. Clique: aborta polling anterior (`AbortController`), chama `postRun(getCurrentState())`, faz `pollRun`, atualiza o badge a cada snapshot.
- Estados do badge: `idle` (só botão) · `running` (spinner + `stage`) · `passed` (✓ "Paridade OK" + link Galeria) · `failed` (✗ "`maxMismatchPx` px de divergência" + link Galeria) · `error` (⚠ mensagem do run + "tentar de novo") · `timeout` (⏱ "demorando mais que o esperado" + "tentar de novo") · `offline` (⚠ mensagem do `ANEMOI_OFFLINE` + "tentar de novo").
- Link da galeria: `${ANEMOI_BASE_URL}${galleryUrl}`, `target="_blank" rel="noopener"`.
- Nunca lança para fora: qualquer exceção vira badge de erro. A tela /compare funciona normalmente sem o Anemoi.

### 4. Fiação (modificações mínimas)

- `packages/root-config/index.html` — novo `<section id="koba-verify-panel" class="koba-verify-panel">` dentro de `.koba-compare__layout` (abaixo do `#koba-compare-panel`).
- `packages/root-config/src/compare/compareScreen.ts` — `syncCompareScreen` passa a localizar `#koba-verify-panel` (junto aos lookups existentes, `compareScreen.ts:42-45`) e chama `renderVerifyPanel(verifyContainer, getCurrentState)` ao lado do `renderComparePanel` (`compareScreen.ts:75-78`).
- **Estado atual (`getCurrentState`):** o compareScreen fornece um closure que devolve o último estado publicado: inicializa com o mesmo `initialState` passado ao `renderComparePanel` e atualiza assinando `koba:compare-state` (mesmo padrão de `useCompareStage.ts:17-23`). Evita a defasagem de 250ms do `history.replaceState` — o clique captura o estado imediato, não a URL.
- `packages/root-config/src/styles/shell.css` — classes `koba-verify-*`, ecoando as severidades ok/warning/error do status banner (`shell.css:655-742`).

## Tratamento de erros

| Falha | Comportamento |
| --- | --- |
| POST falha por rede (Anemoi fora do ar) | badge `offline` com "Anemoi fora do ar — rode: npm run service (no repo anemoi)" + tentar de novo |
| POST 422 (estado/axes inválidos) | badge `error` com a mensagem do body |
| POST 503 (Koba/DS indisponível do ponto de vista do serviço) | badge `error` com a mensagem do body |
| GET do polling falha por rede no meio do run | badge `offline` (serviço caiu); o run pode continuar no serviço — tentar de novo dispara run novo |
| Teto de 3 min estourado | badge `timeout`; polling para; "tentar de novo" disponível |
| Run termina `error` | badge `error` com `run.error` |
| Re-clique durante run | polling anterior abortado via `AbortController`; novo run disparado |

**Gotcha de CORS documentado:** o `Access-Control-Allow-Origin` do Anemoi é a `kobaBaseUrl` configurada nele (default `http://localhost:9000`). O `Origin` do browser precisa bater exatamente — abrir o shell em `http://127.0.0.1:9000` com o default faria o CORS falhar. Regra prática: abrir o Koba em `localhost:9000` (ou alinhar a config `service.kobaBaseUrl` no `.anemoi.local.json`).

## Testes

Vitest + jsdom, co-locados em `__tests__/`, seguindo `compareState.test.ts` (fake timers, nomes pt-BR, fixtures inline):

1. **`anemoiClient.test.ts`** (fetch stubado, `vi.useFakeTimers` para o intervalo de 2s):
   - happy path POST→poll→`passed`;
   - `failed` com summary;
   - run `error`;
   - teto de 3 min → `ANEMOI_TIMEOUT`;
   - erro de rede → `ANEMOI_OFFLINE` com mensagem pt-BR;
   - abort via signal interrompe o polling.
2. **`verifyPanel.test.ts`** (DOM jsdom, client fake injetável):
   - clique dispara com o estado atual (`getCurrentState`);
   - badge percorre `running` (mostrando `stage`) → `passed`/`failed`;
   - link da galeria com a URL absoluta correta;
   - re-clique aborta o run anterior;
   - estado `offline` renderiza a instrução;
   - nenhuma exceção escapa do painel.
3. **Smoke manual documentado** (README ou comentário no plano): subir o Anemoi Service (`npm run service` no repo anemoi) + `pnpm dev` aqui, abrir `localhost:9000/compare/<key>`, clicar Verificar, conferir badge e galeria.

## Riscos assumidos

- **Contrato implícito com o serviço** (shape de `POST /runs`/`GET /runs/:id`): mitigado pelos tipos do `anemoiClient` e pelos testes de contrato já existentes no lado anemoi (`kobaContract.test.js`). Formalização de contrato bidirecional fica para a fase 2.
- **CORS por origem exata** (gotcha acima) — documentado, não contornado.
- **`stage` como texto livre**: o painel exibe o `stage` cru do serviço ("capturando 3/8…"); mudanças de fraseado no serviço não quebram nada (é só display).
