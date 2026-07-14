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

  it('o disposer retornado aborta o run em andamento (troca de componente)', async () => {
    let captured: AbortSignal | undefined;
    const client: VerifyClient = {
      postRun: vi.fn().mockResolvedValue({ runId: 'run-1' }),
      pollRun: vi.fn().mockImplementation((_runId: string, options: PollOptions) => {
        captured = options.signal;
        return new Promise<RunStatus>(() => {});
      })
    };
    const dispose = renderVerifyPanel(container, () => STATE, client);

    clickVerify();
    await flush();

    dispose();

    expect(captured!.aborted).toBe(true);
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
