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
