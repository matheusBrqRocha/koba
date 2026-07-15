# Botão "Verificar" no /compare (verifyPanel) — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Botão "Verificar" na tela `/compare` que dispara um run de paridade React×Angular no Anemoi Service (`http://127.0.0.1:9200`), acompanha por polling (2s, teto 3 min) e mostra o veredito com link para a galeria.

**Architecture:** Feature isolada no shell (`packages/root-config`): `anemoiClient.ts` (transporte puro, sem DOM, erros tipados) + `verifyPanel.ts` (render + máquina de estados do badge, client injetável) + fiação mínima em `compareScreen.ts`/`index.html`/`shell.css`. Nada muda nos MFEs nem no repo anemoi.

**Tech Stack:** TypeScript puro (sem framework), template strings + `escapeHtml`, `fetch` cross-origin, `AbortController`, Vitest + jsdom.

**Spec:** `docs/superpowers/specs/2026-07-14-koba-verify-panel-design.md`

## Global Constraints

- Branch de trabalho: `feature/verify-panel` (já criado e ativo no repo koba).
- Zero dependências novas — só o que já existe no monorepo (`vitest`, `jsdom` na raiz).
- Toda cópia visível ao usuário, mensagens de erro e nomes de teste em **pt-BR** (com acentos corretos na cópia de UI; mensagens vindas do serviço chegam sem acento e são exibidas cruas).
- `ANEMOI_BASE_URL = 'http://127.0.0.1:9200'` como constante em `src/config.ts` — sem env vars.
- POST **sem** campo `axes` (o serviço aplica default `sm, lg` / `light`).
- Payload do POST: `{mode: 'state', compareState, card: 'koba'}`. Respostas do serviço: `202 {runId}` · `4xx/5xx {error}` · GET `/runs/:id` → `{runId, status, stage?, summary?, galleryUrl?, manifestUrl?, error?}`.
- Polling: intervalo 2s, teto 3 min (180 000 ms).
- Mensagem offline (exata): `Anemoi fora do ar — rode: npm run service (no repo anemoi)`.
- `verifyPanel` **nunca** lança para fora: qualquer exceção vira badge. A tela /compare funciona sem o Anemoi.
- Idiom da casa: módulos TS puros exportando `render*`, markup por template string, `querySelector` + `addEventListener`, testes co-locados em `__tests__/`.
- Comandos rodam da raiz do koba: `/Users/user/Developer/projects/koba`.

---

### Task 1: `config.ts` + `anemoiClient` (tipos, erros, `postRun`, `getRun`)

**Files:**
- Create: `packages/root-config/src/config.ts`
- Create: `packages/root-config/src/compare/anemoiClient.ts`
- Test: `packages/root-config/src/compare/__tests__/anemoiClient.test.ts`

**Interfaces:**
- Consumes: `CompareState` de `packages/root-config/src/compare/types.ts` (`{componentKey: string; props: Record<string, unknown>; slots: Record<string, string>}`).
- Produces (usado pelas Tasks 2–4):
  - `ANEMOI_BASE_URL: string` (de `../config`)
  - `postRun(state: CompareState): Promise<{runId: string}>`
  - `getRun(runId: string): Promise<RunStatus>`
  - `interface RunStatus {runId: string; status: 'queued'|'running'|'passed'|'failed'|'error'; stage?: string; summary?: {cells: number; mismatches: number; maxMismatchPx: number}; galleryUrl?: string; manifestUrl?: string; error?: string}`
  - `class AnemoiError extends Error { code: 'ANEMOI_OFFLINE'|'ANEMOI_TIMEOUT'|'ANEMOI_HTTP' }`
  - `OFFLINE_MESSAGE`, `TIMEOUT_MESSAGE` (strings exportadas)

- [ ] **Step 1: Escrever os testes que falham**

Criar `packages/root-config/src/compare/__tests__/anemoiClient.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AnemoiError, OFFLINE_MESSAGE, getRun, postRun } from '../anemoiClient';
import type { CompareState } from '../types';

const STATE: CompareState = {
  componentKey: 'button-icon',
  props: { label: 'Ação', variant: 'default' },
  slots: { '': '<svg></svg>' }
};

// jsdom não traz Response; stub mínimo com a superfície que o client usa.
export const jsonResponse = (status: number, body: unknown): Response =>
  ({ ok: status >= 200 && status < 300, status, json: async () => body }) as unknown as Response;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('postRun', () => {
  it('faz POST /runs com mode state, o compareState e card koba, sem axes', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(202, { runId: 'run-1' }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(postRun(STATE)).resolves.toEqual({ runId: 'run-1' });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('http://127.0.0.1:9200/runs');
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({
      mode: 'state',
      compareState: STATE,
      card: 'koba'
    });
  });

  it('erro de rede vira ANEMOI_OFFLINE com a instrução em pt-BR', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    const failure = (await postRun(STATE).catch((error) => error)) as AnemoiError;

    expect(failure).toBeInstanceOf(AnemoiError);
    expect(failure.code).toBe('ANEMOI_OFFLINE');
    expect(failure.message).toBe(OFFLINE_MESSAGE);
    expect(OFFLINE_MESSAGE).toBe('Anemoi fora do ar — rode: npm run service (no repo anemoi)');
  });

  it('status não-2xx usa a mensagem {error} do body quando presente', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse(422, { error: 'compareState.componentKey e obrigatorio.' }))
    );

    const failure = (await postRun(STATE).catch((error) => error)) as AnemoiError;

    expect(failure.code).toBe('ANEMOI_HTTP');
    expect(failure.message).toBe('compareState.componentKey e obrigatorio.');
  });

  it('status não-2xx sem body JSON vira mensagem genérica com o código', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => { throw new Error('não-JSON'); } })
    );

    const failure = (await postRun(STATE).catch((error) => error)) as AnemoiError;

    expect(failure.code).toBe('ANEMOI_HTTP');
    expect(failure.message).toBe('Anemoi respondeu 500.');
  });
});

describe('getRun', () => {
  it('faz GET /runs/:id e devolve o RunStatus cru do serviço', async () => {
    const snapshot = {
      runId: 'run-1',
      status: 'running',
      stage: 'capturando 3/8…'
    };
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, snapshot));
    vi.stubGlobal('fetch', fetchMock);

    await expect(getRun('run-1')).resolves.toEqual(snapshot);
    expect(fetchMock.mock.calls[0][0]).toBe('http://127.0.0.1:9200/runs/run-1');
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

```bash
cd /Users/user/Developer/projects/koba && pnpm vitest run packages/root-config/src/compare/__tests__/anemoiClient.test.ts
```

Esperado: FAIL — `Cannot find module '../anemoiClient'` (ou equivalente).

- [ ] **Step 3: Implementar `config.ts` e o client mínimo**

Criar `packages/root-config/src/config.ts`:

```ts
export const ANEMOI_BASE_URL = 'http://127.0.0.1:9200';
```

Criar `packages/root-config/src/compare/anemoiClient.ts`:

```ts
// Transporte puro para o Anemoi Service — sem DOM, testável com fetch stubado.
import { ANEMOI_BASE_URL } from '../config';
import type { CompareState } from './types';

export type RunStatusValue = 'queued' | 'running' | 'passed' | 'failed' | 'error';

export interface RunSummary {
  cells: number;
  mismatches: number;
  maxMismatchPx: number;
}

export interface RunStatus {
  runId: string;
  status: RunStatusValue;
  stage?: string;
  summary?: RunSummary;
  galleryUrl?: string;
  manifestUrl?: string;
  error?: string;
}

export type AnemoiErrorCode = 'ANEMOI_OFFLINE' | 'ANEMOI_TIMEOUT' | 'ANEMOI_HTTP';

export class AnemoiError extends Error {
  readonly code: AnemoiErrorCode;

  constructor(code: AnemoiErrorCode, message: string) {
    super(message);
    this.name = 'AnemoiError';
    this.code = code;
  }
}

export const OFFLINE_MESSAGE = 'Anemoi fora do ar — rode: npm run service (no repo anemoi)';
export const TIMEOUT_MESSAGE = 'O run está demorando mais que o esperado.';

const readErrorMessage = async (response: Response): Promise<string> => {
  try {
    const body = (await response.json()) as { error?: string };
    if (body && typeof body.error === 'string' && body.error) {
      return body.error;
    }
  } catch {
    // body não-JSON: cai na mensagem genérica
  }
  return `Anemoi respondeu ${response.status}.`;
};

const fetchJson = async <T>(url: string, init?: RequestInit): Promise<T> => {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }
    throw new AnemoiError('ANEMOI_OFFLINE', OFFLINE_MESSAGE);
  }
  if (!response.ok) {
    throw new AnemoiError('ANEMOI_HTTP', await readErrorMessage(response));
  }
  return (await response.json()) as T;
};

export const postRun = (state: CompareState): Promise<{ runId: string }> =>
  fetchJson(`${ANEMOI_BASE_URL}/runs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ mode: 'state', compareState: state, card: 'koba' })
  });

export const getRun = (runId: string, signal?: AbortSignal): Promise<RunStatus> =>
  fetchJson(`${ANEMOI_BASE_URL}/runs/${runId}`, signal ? { signal } : undefined);
```

- [ ] **Step 4: Rodar e ver passar**

```bash
cd /Users/user/Developer/projects/koba && pnpm vitest run packages/root-config/src/compare/__tests__/anemoiClient.test.ts
```

Esperado: PASS (6 testes).

- [ ] **Step 5: Commit**

```bash
cd /Users/user/Developer/projects/koba
git add packages/root-config/src/config.ts packages/root-config/src/compare/anemoiClient.ts packages/root-config/src/compare/__tests__/anemoiClient.test.ts
git commit -m "feat(compare): anemoiClient com postRun/getRun e erros tipados pt-BR"
```

---

### Task 2: `pollRun` (intervalo 2s, teto 3 min, abort)

**Files:**
- Modify: `packages/root-config/src/compare/anemoiClient.ts` (acrescentar ao final)
- Test: `packages/root-config/src/compare/__tests__/anemoiClient.test.ts` (acrescentar `describe`)

**Interfaces:**
- Consumes: `getRun`, `AnemoiError`, `TIMEOUT_MESSAGE`, `RunStatus` (Task 1).
- Produces (usado pela Task 3):
  - `interface PollOptions { onUpdate?: (run: RunStatus) => void; signal?: AbortSignal }`
  - `pollRun(runId: string, options?: PollOptions): Promise<RunStatus>` — resolve no primeiro status terminal (`passed|failed|error`); rejeita com `AnemoiError('ANEMOI_TIMEOUT')` ao estourar 3 min; rejeita com `DOMException` `AbortError` quando `signal` aborta.

- [ ] **Step 1: Escrever os testes que falham**

Acrescentar ao final de `anemoiClient.test.ts` (importar também `TIMEOUT_MESSAGE` e `pollRun` no import existente de `../anemoiClient`, e `beforeEach` no import do vitest):

```ts
describe('pollRun', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const running = (stage: string) => jsonResponse(200, { runId: 'run-1', status: 'running', stage });

  it('happy path: consulta a cada 2s, entrega snapshots ao onUpdate e resolve no passed', async () => {
    const passed = {
      runId: 'run-1',
      status: 'passed',
      summary: { cells: 8, mismatches: 0, maxMismatchPx: 0 },
      galleryUrl: '/runs/run-1/gallery/'
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(running('capturando 1/8…'))
      .mockResolvedValueOnce(running('capturando 5/8…'))
      .mockResolvedValueOnce(jsonResponse(200, passed));
    vi.stubGlobal('fetch', fetchMock);

    const onUpdate = vi.fn();
    const resultPromise = pollRun('run-1', { onUpdate });
    await vi.advanceTimersByTimeAsync(4000);

    await expect(resultPromise).resolves.toEqual(passed);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(onUpdate).toHaveBeenCalledTimes(3);
    expect(onUpdate.mock.calls[1][0].stage).toBe('capturando 5/8…');
  });

  it('resolve run failed com o summary', async () => {
    const failed = {
      runId: 'run-1',
      status: 'failed',
      summary: { cells: 8, mismatches: 2, maxMismatchPx: 143 },
      galleryUrl: '/runs/run-1/gallery/'
    };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(200, failed)));

    await expect(pollRun('run-1')).resolves.toEqual(failed);
  });

  it('resolve run error com a mensagem do run', async () => {
    const errored = { runId: 'run-1', status: 'error', error: 'chromium morreu na célula 3.' };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(200, errored)));

    await expect(pollRun('run-1')).resolves.toEqual(errored);
  });

  it('estoura o teto de 3 min com ANEMOI_TIMEOUT', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => running('capturando 1/8…')));

    const failure = pollRun('run-1').catch((error) => error as AnemoiError);
    await vi.advanceTimersByTimeAsync(3 * 60 * 1000 + 2000);

    const error = await failure;
    expect(error).toBeInstanceOf(AnemoiError);
    expect(error.code).toBe('ANEMOI_TIMEOUT');
    expect(error.message).toBe(TIMEOUT_MESSAGE);
  });

  it('erro de rede no meio do polling vira ANEMOI_OFFLINE', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(running('capturando 1/8…'))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetchMock);

    const failure = pollRun('run-1').catch((error) => error as AnemoiError);
    await vi.advanceTimersByTimeAsync(2000);

    expect((await failure).code).toBe('ANEMOI_OFFLINE');
  });

  it('abort via signal interrompe o polling e para de consultar', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => running('capturando 1/8…'));
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();

    const failure = pollRun('run-1', { signal: controller.signal }).catch((error) => error as DOMException);
    await vi.advanceTimersByTimeAsync(1000);
    controller.abort();
    const error = await failure;

    expect(error.name).toBe('AbortError');
    const callsAtAbort = fetchMock.mock.calls.length;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetchMock.mock.calls.length).toBe(callsAtAbort);
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

```bash
cd /Users/user/Developer/projects/koba && pnpm vitest run packages/root-config/src/compare/__tests__/anemoiClient.test.ts
```

Esperado: FAIL — `pollRun` não exportado.

- [ ] **Step 3: Implementar `pollRun`**

Acrescentar ao final de `anemoiClient.ts`:

```ts
const POLL_INTERVAL_MS = 2000;
const POLL_BUDGET_MS = 3 * 60 * 1000;
const TERMINAL_STATUSES: ReadonlySet<RunStatusValue> = new Set(['passed', 'failed', 'error']);

const abortError = (): DOMException => new DOMException('Polling abortado.', 'AbortError');

const wait = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    const finish = (): void => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };
    const onAbort = (): void => {
      finish();
      reject(abortError());
    };
    const timer = setTimeout(() => {
      finish();
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort);
  });

export interface PollOptions {
  onUpdate?: (run: RunStatus) => void;
  signal?: AbortSignal;
}

export const pollRun = async (runId: string, { onUpdate, signal }: PollOptions = {}): Promise<RunStatus> => {
  const deadline = Date.now() + POLL_BUDGET_MS;
  for (;;) {
    if (signal?.aborted) {
      throw abortError();
    }
    const run = await getRun(runId, signal);
    onUpdate?.(run);
    if (TERMINAL_STATUSES.has(run.status)) {
      return run;
    }
    if (Date.now() >= deadline) {
      throw new AnemoiError('ANEMOI_TIMEOUT', TIMEOUT_MESSAGE);
    }
    await wait(POLL_INTERVAL_MS, signal);
  }
};
```

Nota: `vi.useFakeTimers()` do Vitest também congela `Date.now()`, então o teto de 3 min é determinístico nos testes.

- [ ] **Step 4: Rodar e ver passar**

```bash
cd /Users/user/Developer/projects/koba && pnpm vitest run packages/root-config/src/compare/__tests__/anemoiClient.test.ts
```

Esperado: PASS (12 testes).

- [ ] **Step 5: Commit**

```bash
cd /Users/user/Developer/projects/koba
git add packages/root-config/src/compare/anemoiClient.ts packages/root-config/src/compare/__tests__/anemoiClient.test.ts
git commit -m "feat(compare): pollRun com intervalo de 2s, teto de 3min e abort"
```

---

### Task 3: `verifyPanel` (botão + máquina de estados do badge)

**Files:**
- Create: `packages/root-config/src/compare/verifyPanel.ts`
- Test: `packages/root-config/src/compare/__tests__/verifyPanel.test.ts`

**Interfaces:**
- Consumes: `ANEMOI_BASE_URL` (Task 1), `AnemoiError`, `postRun`, `pollRun`, `PollOptions`, `RunStatus` (Tasks 1–2), `CompareState` (`./types`).
- Produces (usado pela Task 4):
  - `interface VerifyClient { postRun: (state: CompareState) => Promise<{runId: string}>; pollRun: (runId: string, options: PollOptions) => Promise<RunStatus> }`
  - `renderVerifyPanel(container: HTMLElement, getCurrentState: () => CompareState, client?: VerifyClient): void` — client default usa o `anemoiClient` real; o parâmetro existe para injeção nos testes.
- Seletores estáveis para testes/fiação: botão `[data-verify-run]`, badge `[data-verify-badge]`.

- [ ] **Step 1: Escrever os testes que falham**

Criar `packages/root-config/src/compare/__tests__/verifyPanel.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PollOptions, RunStatus } from '../anemoiClient';
import { AnemoiError, OFFLINE_MESSAGE, TIMEOUT_MESSAGE } from '../anemoiClient';
import { renderVerifyPanel, type VerifyClient } from '../verifyPanel';
import type { CompareState } from '../types';

const STATE: CompareState = {
  componentKey: 'button-icon',
  props: { label: 'Ação' },
  slots: { '': '<svg></svg>' }
};

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
}

const deferred = <T>(): Deferred<T> => {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

describe('renderVerifyPanel', () => {
  let container: HTMLElement;

  beforeEach(() => {
    container = document.createElement('section');
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  const clickVerify = (): void => {
    container.querySelector<HTMLButtonElement>('[data-verify-run]')!.click();
  };

  const badgeText = (): string => container.querySelector('[data-verify-badge]')!.textContent ?? '';

  it('renderiza o botão Verificar e badge vazio (idle)', () => {
    const client: VerifyClient = { postRun: vi.fn(), pollRun: vi.fn() };
    renderVerifyPanel(container, () => STATE, client);

    expect(container.querySelector('[data-verify-run]')!.textContent).toBe('Verificar');
    expect(badgeText().trim()).toBe('');
  });

  it('clique dispara postRun com o estado atual devolvido por getCurrentState', async () => {
    const postRun = vi.fn().mockResolvedValue({ runId: 'run-1' });
    const pollRun = vi.fn().mockReturnValue(deferred<RunStatus>().promise);
    const current: CompareState = { ...STATE, props: { label: 'Editado agora' } };
    renderVerifyPanel(container, () => current, { postRun, pollRun });

    clickVerify();
    await flush();

    expect(postRun).toHaveBeenCalledTimes(1);
    expect(postRun).toHaveBeenCalledWith(current);
  });

  it('badge percorre running (mostrando stage) e termina em passed com link da galeria', async () => {
    const run = deferred<RunStatus>();
    let captured: PollOptions | undefined;
    const client: VerifyClient = {
      postRun: vi.fn().mockResolvedValue({ runId: 'run-1' }),
      pollRun: vi.fn().mockImplementation((_runId: string, options: PollOptions) => {
        captured = options;
        return run.promise;
      })
    };
    renderVerifyPanel(container, () => STATE, client);

    clickVerify();
    await flush();
    captured!.onUpdate!({ runId: 'run-1', status: 'running', stage: 'capturando 3/8…' });
    expect(badgeText()).toContain('capturando 3/8…');

    run.resolve({
      runId: 'run-1',
      status: 'passed',
      summary: { cells: 8, mismatches: 0, maxMismatchPx: 0 },
      galleryUrl: '/runs/run-1/gallery/'
    });
    await flush();

    expect(badgeText()).toContain('Paridade OK');
    const link = container.querySelector<HTMLAnchorElement>('[data-verify-badge] a')!;
    expect(link.getAttribute('href')).toBe('http://127.0.0.1:9200/runs/run-1/gallery/');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener');
  });

  it('failed mostra os px de divergência e o link da galeria', async () => {
    const client: VerifyClient = {
      postRun: vi.fn().mockResolvedValue({ runId: 'run-1' }),
      pollRun: vi.fn().mockResolvedValue({
        runId: 'run-1',
        status: 'failed',
        summary: { cells: 8, mismatches: 2, maxMismatchPx: 143 },
        galleryUrl: '/runs/run-1/gallery/'
      })
    };
    renderVerifyPanel(container, () => STATE, client);

    clickVerify();
    await flush();

    expect(badgeText()).toContain('143 px de divergência');
    expect(container.querySelector('[data-verify-badge] a')).not.toBeNull();
  });

  it('run terminado em error mostra a mensagem do run', async () => {
    const client: VerifyClient = {
      postRun: vi.fn().mockResolvedValue({ runId: 'run-1' }),
      pollRun: vi.fn().mockResolvedValue({ runId: 'run-1', status: 'error', error: 'chromium morreu na célula 3.' })
    };
    renderVerifyPanel(container, () => STATE, client);

    clickVerify();
    await flush();

    expect(badgeText()).toContain('chromium morreu na célula 3.');
  });

  it('re-clique aborta o polling do run anterior e dispara um novo', async () => {
    const signals: AbortSignal[] = [];
    const client: VerifyClient = {
      postRun: vi.fn().mockResolvedValue({ runId: 'run-1' }),
      pollRun: vi.fn().mockImplementation((_runId: string, options: PollOptions) => {
        signals.push(options.signal!);
        return deferred<RunStatus>().promise;
      })
    };
    renderVerifyPanel(container, () => STATE, client);

    clickVerify();
    await flush();
    clickVerify();
    await flush();

    expect(client.postRun).toHaveBeenCalledTimes(2);
    expect(signals[0].aborted).toBe(true);
    expect(signals[1].aborted).toBe(false);
  });

  it('offline renderiza a instrução de subir o serviço e o hint de tentar de novo', async () => {
    const client: VerifyClient = {
      postRun: vi.fn().mockRejectedValue(new AnemoiError('ANEMOI_OFFLINE', OFFLINE_MESSAGE)),
      pollRun: vi.fn()
    };
    renderVerifyPanel(container, () => STATE, client);

    clickVerify();
    await flush();

    expect(badgeText()).toContain('Anemoi fora do ar — rode: npm run service (no repo anemoi)');
    expect(badgeText()).toContain('tentar de novo');
  });

  it('timeout renderiza a mensagem de demora', async () => {
    const client: VerifyClient = {
      postRun: vi.fn().mockResolvedValue({ runId: 'run-1' }),
      pollRun: vi.fn().mockRejectedValue(new AnemoiError('ANEMOI_TIMEOUT', TIMEOUT_MESSAGE))
    };
    renderVerifyPanel(container, () => STATE, client);

    clickVerify();
    await flush();

    expect(badgeText()).toContain('demorando mais que o esperado');
  });

  it('nenhuma exceção escapa do painel: erro desconhecido vira badge de erro', async () => {
    const client: VerifyClient = {
      postRun: vi.fn().mockRejectedValue(new Error('explosão inesperada')),
      pollRun: vi.fn()
    };
    renderVerifyPanel(container, () => STATE, client);

    expect(() => clickVerify()).not.toThrow();
    await flush();

    expect(badgeText()).toContain('explosão inesperada');
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

```bash
cd /Users/user/Developer/projects/koba && pnpm vitest run packages/root-config/src/compare/__tests__/verifyPanel.test.ts
```

Esperado: FAIL — `Cannot find module '../verifyPanel'`.

- [ ] **Step 3: Implementar `verifyPanel.ts`**

```ts
// Painel "Verificar": dispara um run de paridade no Anemoi e exibe o veredito.
// Fail-soft por contrato: nenhuma exceção escapa — a tela /compare vive sem o Anemoi.
import { ANEMOI_BASE_URL } from '../config';
import type { CompareState } from './types';
import { AnemoiError, pollRun, postRun, type PollOptions, type RunStatus } from './anemoiClient';

export interface VerifyClient {
  postRun: (state: CompareState) => Promise<{ runId: string }>;
  pollRun: (runId: string, options: PollOptions) => Promise<RunStatus>;
}

const realClient: VerifyClient = { postRun, pollRun };

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

type BadgeTone = 'running' | 'passed' | 'failed' | 'error' | 'timeout' | 'offline';

const RETRY_HINT = '<span class="koba-verify-badge__hint">Clique em Verificar para tentar de novo.</span>';

const galleryLinkMarkup = (galleryUrl: string): string =>
  `<a class="koba-verify-badge__link" href="${escapeHtml(`${ANEMOI_BASE_URL}${galleryUrl}`)}" target="_blank" rel="noopener">Galeria</a>`;

const badgeMarkup = (tone: BadgeTone, icon: string, text: string, extra = ''): string => `
  <span class="koba-verify-badge koba-verify-badge--${tone}">
    <span class="koba-verify-badge__icon" aria-hidden="true">${icon}</span>
    <span class="koba-verify-badge__text">${escapeHtml(text)}</span>
    ${extra}
  </span>`;

const resultMarkup = (run: RunStatus): string => {
  const gallery = run.galleryUrl ? galleryLinkMarkup(run.galleryUrl) : '';
  if (run.status === 'passed') {
    return badgeMarkup('passed', '✓', 'Paridade OK', gallery);
  }
  if (run.status === 'failed') {
    return badgeMarkup('failed', '✗', `${run.summary?.maxMismatchPx ?? 0} px de divergência`, gallery);
  }
  return badgeMarkup('error', '⚠', run.error ?? 'Run terminou com erro.', RETRY_HINT);
};

const failureMarkup = (error: unknown): string => {
  if (error instanceof AnemoiError && error.code === 'ANEMOI_OFFLINE') {
    return badgeMarkup('offline', '⚠', error.message, RETRY_HINT);
  }
  if (error instanceof AnemoiError && error.code === 'ANEMOI_TIMEOUT') {
    return badgeMarkup('timeout', '⏱', error.message, RETRY_HINT);
  }
  const message = error instanceof Error ? error.message : 'Falha inesperada ao verificar.';
  return badgeMarkup('error', '⚠', message, RETRY_HINT);
};

export const renderVerifyPanel = (
  container: HTMLElement,
  getCurrentState: () => CompareState,
  client: VerifyClient = realClient
): void => {
  container.innerHTML = `
    <h3 class="koba-verify-panel__title">Verificação de paridade</h3>
    <p class="koba-verify-panel__hint">
      Dispara no Anemoi um run React×Angular com o estado atual do painel.
    </p>
    <button type="button" class="koba-verify-panel__button" data-verify-run>Verificar</button>
    <div class="koba-verify-panel__badge" data-verify-badge></div>`;

  const button = container.querySelector<HTMLButtonElement>('[data-verify-run]');
  const badge = container.querySelector<HTMLElement>('[data-verify-badge]');
  if (!button || !badge) {
    return;
  }

  let controller: AbortController | undefined;

  const runVerification = async (): Promise<void> => {
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;
    badge.innerHTML = badgeMarkup('running', '…', 'disparando run…');
    try {
      const { runId } = await client.postRun(getCurrentState());
      if (signal.aborted) {
        return;
      }
      const run = await client.pollRun(runId, {
        signal,
        onUpdate: (snapshot) => {
          if (!signal.aborted && (snapshot.status === 'queued' || snapshot.status === 'running')) {
            badge.innerHTML = badgeMarkup('running', '…', snapshot.stage ?? snapshot.status);
          }
        }
      });
      if (signal.aborted) {
        return;
      }
      badge.innerHTML = resultMarkup(run);
    } catch (error) {
      if (signal.aborted || (error instanceof DOMException && error.name === 'AbortError')) {
        return;
      }
      badge.innerHTML = failureMarkup(error);
    }
  };

  button.addEventListener('click', () => {
    void runVerification();
  });
};
```

- [ ] **Step 4: Rodar e ver passar**

```bash
cd /Users/user/Developer/projects/koba && pnpm vitest run packages/root-config/src/compare/__tests__/verifyPanel.test.ts
```

Esperado: PASS (9 testes).

- [ ] **Step 5: Commit**

```bash
cd /Users/user/Developer/projects/koba
git add packages/root-config/src/compare/verifyPanel.ts packages/root-config/src/compare/__tests__/verifyPanel.test.ts
git commit -m "feat(compare): verifyPanel com badge de veredito e client injetável"
```

---

### Task 4: Fiação — `index.html`, `compareScreen.ts`, CSS e testes de integração

**Files:**
- Modify: `packages/root-config/index.html` (dentro de `.koba-compare__layout`, linha ~30)
- Modify: `packages/root-config/src/compare/compareScreen.ts` (lookups linhas 42–47; mount linhas 75–78)
- Modify: `packages/root-config/src/styles/shell.css` (após o bloco `.koba-ds-status__item--info`, final do arquivo)
- Modify: `packages/root-config/src/compare/__tests__/compareScreen.test.ts` (fixture `mountCompareShell` + 2 testes novos)

**Interfaces:**
- Consumes: `renderVerifyPanel(container, getCurrentState)` (Task 3), `COMPARE_STATE_EVENT` de `./compareState`, `CompareState` de `./types`.
- Produces: seção `#koba-verify-panel` montada na tela de detalhe do /compare.

- [ ] **Step 1: Atualizar a fixture e escrever os testes de integração que falham**

Em `compareScreen.test.ts`, atualizar `mountCompareShell` (o lookup novo em `syncCompareScreen` exigirá o container — sem isso os testes existentes passariam a cair no early-return):

```ts
const mountCompareShell = (): void => {
  document.body.innerHTML = `
    <div id="koba-compare-list"></div>
    <div id="koba-compare-detail" hidden>
      <div id="koba-compare-heading"></div>
      <div id="koba-compare-panel"></div>
      <section id="koba-verify-panel"></section>
    </div>`;
};
```

Acrescentar ao final do `describe('syncCompareScreen', ...)`:

```ts
  it('monta o painel Verificar junto ao detalhe do componente', () => {
    navigateTo('/compare/button-icon');
    syncCompareScreen(CATALOG);

    expect(document.querySelector('#koba-verify-panel [data-verify-run]')).not.toBeNull();
  });

  it('o clique em Verificar captura o estado atual publicado, sem esperar a URL', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('offline'));
    vi.stubGlobal('fetch', fetchMock);
    navigateTo('/compare/button-icon');
    syncCompareScreen(CATALOG);

    const labelInput = document.querySelector<HTMLInputElement>('[data-compare-prop="label"]')!;
    labelInput.value = 'Estado imediato';
    labelInput.dispatchEvent(new Event('input'));

    document.querySelector<HTMLButtonElement>('[data-verify-run]')!.click();
    await vi.advanceTimersByTimeAsync(0);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(body.compareState.props.label).toBe('Estado imediato');
    vi.unstubAllGlobals();
  });
```

(Este `describe` já roda com `vi.useFakeTimers()` no `beforeEach` — o debounce de 250ms do `history.replaceState` não dispara, provando que o clique lê o estado imediato e não a URL.)

- [ ] **Step 2: Rodar e ver falhar**

```bash
cd /Users/user/Developer/projects/koba && pnpm vitest run packages/root-config/src/compare/__tests__/compareScreen.test.ts
```

Esperado: FAIL nos 2 testes novos (`[data-verify-run]` não existe). Os testes antigos seguem PASS.

- [ ] **Step 3: Fiar o painel no `compareScreen.ts`**

Imports (topo do arquivo):

```ts
import type { CatalogComponent } from '../catalog/types';
import type { CompareState } from './types';
import { COMPARE_STATE_EVENT, defaultCompareState, parseCompareState, publishCompareState } from './compareState';
import { renderComparePanel } from './comparePanel';
import { renderVerifyPanel } from './verifyPanel';
```

Em `syncCompareScreen`, acrescentar o lookup e o guard (hoje linhas 42–49):

```ts
  const listContainer = document.getElementById('koba-compare-list');
  const detailContainer = document.getElementById('koba-compare-detail');
  const headingContainer = document.getElementById('koba-compare-heading');
  const panelContainer = document.getElementById('koba-compare-panel');
  const verifyContainer = document.getElementById('koba-verify-panel');

  if (!listContainer || !detailContainer || !headingContainer || !panelContainer || !verifyContainer) {
    return;
  }
```

E substituir o bloco final (hoje linhas 75–78) por:

```ts
  const fallbackState = defaultCompareState(component);
  const initialState = parseCompareState(window.location.search, fallbackState);

  // Último estado publicado, sem a defasagem de 250ms do history.replaceState —
  // mesmo padrão de assinatura do useCompareStage nos MFEs.
  let currentState: CompareState = initialState;
  window.addEventListener(COMPARE_STATE_EVENT, (event) => {
    currentState = (event as CustomEvent<CompareState>).detail;
  });

  renderComparePanel(panelContainer, component, initialState, publishCompareState);
  renderVerifyPanel(verifyContainer, () => currentState);
  publishCompareState(initialState);
```

(Trocar de componente re-registra o listener e re-renderiza o painel; o listener antigo só atualiza um closure morto — inofensivo e alinhado ao idiom simples da casa.)

- [ ] **Step 4: Acrescentar a seção no `index.html`**

Dentro de `.koba-compare__layout`, logo abaixo do `<aside id="koba-compare-panel" ...>` (hoje linha 30):

```html
                  <aside id="koba-compare-panel" class="koba-compare-panel"></aside>
                  <section id="koba-verify-panel" class="koba-verify-panel"></section>
```

- [ ] **Step 5: Acrescentar o CSS**

Ao final de `packages/root-config/src/styles/shell.css` (o `.koba-compare__layout` é um grid `1fr 320px` — o `grid-column: 2` alinha o painel novo sob o painel de props; severidades ecoam as cores do status banner, `shell.css:665-675`):

```css
.koba-verify-panel {
  grid-column: 2;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 24px;
  border-radius: var(--koba-radius);
  border: 1px solid var(--koba-border);
  background-color: var(--brq-white);
  box-shadow: var(--koba-shadow);
}

.koba-verify-panel__title {
  margin: 0;
  font-size: 14px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 1.5px;
  color: var(--brq-purple);
}

.koba-verify-panel__hint {
  margin: -4px 0 0;
  font-size: 13px;
  line-height: 1.5;
  color: #8a8a94;
}

.koba-verify-panel__button {
  align-self: flex-start;
  padding: 9px 18px;
  border: 0;
  border-radius: 8px;
  background-color: var(--brq-purple);
  color: var(--brq-white);
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
}

.koba-verify-panel__button:hover {
  filter: brightness(1.1);
}

.koba-verify-badge {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 8px;
  font-size: 13px;
  line-height: 1.5;
  color: var(--brq-white);
}

.koba-verify-badge--running {
  background: #3f3f6e;
}

.koba-verify-badge--passed {
  background: #16663f;
}

.koba-verify-badge--failed {
  background: #8a1f22;
}

.koba-verify-badge--error,
.koba-verify-badge--offline {
  background: #8a1f22;
}

.koba-verify-badge--timeout {
  background: #8a5a12;
}

.koba-verify-badge__icon {
  font-weight: 800;
}

.koba-verify-badge__link {
  color: inherit;
  font-weight: 700;
  text-decoration: underline;
}

.koba-verify-badge__hint {
  width: 100%;
  font-size: 12px;
  opacity: 0.85;
}
```

- [ ] **Step 6: Rodar a suíte inteira e ver passar**

```bash
cd /Users/user/Developer/projects/koba && pnpm test
```

Esperado: PASS em todos os projetos (root-config incluindo os 2 testes novos de integração, mfe-react, mfe-angular, tests/).

- [ ] **Step 7: Commit**

```bash
cd /Users/user/Developer/projects/koba
git add packages/root-config/index.html packages/root-config/src/compare/compareScreen.ts packages/root-config/src/styles/shell.css packages/root-config/src/compare/__tests__/compareScreen.test.ts
git commit -m "feat(compare): fia o painel Verificar na tela /compare"
```

---

### Task 5: Smoke manual documentado

**Files:**
- Modify: `packages/root-config/src/compare/verifyPanel.ts` (comentário de cabeçalho) — nada de código novo.

**Interfaces:** n/a — tarefa de verificação/documentação (a spec pede o roteiro "no README ou comentário no plano"; ele vive na seção abaixo deste plano e é referenciado no cabeçalho do módulo).

- [ ] **Step 1: Referenciar o roteiro no cabeçalho do `verifyPanel.ts`**

Acrescentar ao comentário de cabeçalho do módulo:

```ts
// Smoke manual: docs/superpowers/plans/2026-07-14-koba-verify-panel.md ("Roteiro de smoke manual").
```

- [ ] **Step 2: Executar o roteiro de smoke manual (seção abaixo)**

Executar os 6 passos do "Roteiro de smoke manual" e confirmar cada resultado esperado.

- [ ] **Step 3: Commit**

```bash
cd /Users/user/Developer/projects/koba
git add packages/root-config/src/compare/verifyPanel.ts
git commit -m "docs(compare): referencia o roteiro de smoke manual do verifyPanel"
```

## Roteiro de smoke manual

1. **Subir o serviço:** no repo anemoi (branch `feature/anemoi-service`): `npm run service`. Esperado: serviço escutando em `127.0.0.1:9200`.
2. **Subir o Koba:** neste repo: `pnpm dev`. Abrir **`http://localhost:9000/compare/button-icon`** — precisa ser `localhost`, não `127.0.0.1` (o CORS do Anemoi permite exatamente a `kobaBaseUrl` configurada nele, default `http://localhost:9000`; ver "Gotcha de CORS" na spec).
3. **Happy path:** clicar **Verificar** sem mexer em nada. Esperado: badge `running` mostrando o `stage` ("capturando N/M…"), terminando em ✓ "Paridade OK" (ou ✗ "N px de divergência"); link **Galeria** abre a galeria do run em nova aba.
4. **Estado atual:** alterar o `label` no painel de props e clicar **Verificar** imediatamente. Esperado: a galeria do run mostra o label editado (o clique captura o estado imediato, não a URL).
5. **Re-clique:** clicar **Verificar** duas vezes seguidas. Esperado: o segundo clique reinicia o badge (`disparando run…`) e apenas o segundo run conclui na tela.
6. **Offline:** derrubar o serviço (Ctrl-C no anemoi) e clicar **Verificar**. Esperado: badge ⚠ "Anemoi fora do ar — rode: npm run service (no repo anemoi)" + hint de tentar de novo; a tela /compare continua funcionando normalmente.
