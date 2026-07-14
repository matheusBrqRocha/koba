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
