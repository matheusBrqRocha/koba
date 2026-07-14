import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AnemoiError, OFFLINE_MESSAGE, TIMEOUT_MESSAGE, getRun, pollRun, postRun } from '../anemoiClient';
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
