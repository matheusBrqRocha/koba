import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PollOptions, RunStatus } from '../anemoiClient';
import { AnemoiError, OFFLINE_MESSAGE, TIMEOUT_MESSAGE } from '../anemoiClient';
import { renderVerifyPanel, type VerifyClient } from '../verifyPanel';
import type { CompareState } from '../types';
import {
  KOBA_ENVIRONMENT_STATE_EVENT,
  defaultEnvironmentState,
  type EnvironmentState
} from '@koba/contract';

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
    expect(container.textContent).toContain(
      'GOL, tema claro, locale pt-BR, sem grid'
    );
  });

  it('bloqueia evidência quando o ambiente não é representado pelo Anemoi', () => {
    const client: VerifyClient = { postRun: vi.fn(), pollRun: vi.fn() };
    const state: EnvironmentState = {
      ...defaultEnvironmentState(),
      brand: 'smiles',
      theme: 'dark'
    };
    renderVerifyPanel(container, () => STATE, client, () => state);

    const button = container.querySelector<HTMLButtonElement>('[data-verify-run]')!;
    expect(button.disabled).toBe(true);
    expect(container.textContent).toContain('Ajuste o ambiente para habilitar');
    button.click();
    expect(client.postRun).not.toHaveBeenCalled();
  });

  it('bloqueia presets fixos porque o Anemoi não recebe esse viewport', () => {
    const client: VerifyClient = { postRun: vi.fn(), pollRun: vi.fn() };
    const state: EnvironmentState = {
      ...defaultEnvironmentState(),
      viewport: 'mobile'
    };
    renderVerifyPanel(container, () => STATE, client, () => state);

    expect(
      container.querySelector<HTMLButtonElement>('[data-verify-run]')?.disabled
    ).toBe(true);
    expect(container.textContent).toContain('janela atual');
  });

  it('bloqueia locale não representado no contrato do Anemoi', () => {
    const client: VerifyClient = { postRun: vi.fn(), pollRun: vi.fn() };
    const state: EnvironmentState = {
      ...defaultEnvironmentState(),
      locale: 'en-US'
    };
    renderVerifyPanel(container, () => STATE, client, () => state);

    expect(
      container.querySelector<HTMLButtonElement>('[data-verify-run]')?.disabled
    ).toBe(true);
    expect(container.textContent).toContain('locale pt-BR');
  });

  it('reavalia o escopo quando o ambiente muda', () => {
    const client: VerifyClient = { postRun: vi.fn(), pollRun: vi.fn() };
    let state: EnvironmentState = {
      ...defaultEnvironmentState(),
      grid: true
    };
    const dispose = renderVerifyPanel(container, () => STATE, client, () => state);
    const button = container.querySelector<HTMLButtonElement>('[data-verify-run]')!;
    expect(button.disabled).toBe(true);

    state = defaultEnvironmentState();
    window.dispatchEvent(
      new CustomEvent(KOBA_ENVIRONMENT_STATE_EVENT, { detail: state })
    );
    expect(button.disabled).toBe(false);
    dispose();
  });

  it('bloqueia quando React está preferido, mas não participa efetivamente', () => {
    const client: VerifyClient = { postRun: vi.fn(), pollRun: vi.fn() };
    renderVerifyPanel(
      container,
      () => STATE,
      client,
      defaultEnvironmentState,
      () => ['wc', 'angular']
    );

    expect(
      container.querySelector<HTMLButtonElement>('[data-verify-run]')?.disabled
    ).toBe(true);
    clickVerify();
    expect(client.postRun).not.toHaveBeenCalled();
  });

  it('invalida resultado anterior quando o ambiente muda', async () => {
    let state = defaultEnvironmentState();
    const client: VerifyClient = {
      postRun: vi.fn().mockResolvedValue({ runId: 'run-1' }),
      pollRun: vi.fn().mockResolvedValue({
        runId: 'run-1',
        status: 'passed'
      })
    };
    renderVerifyPanel(container, () => STATE, client, () => state);
    clickVerify();
    await flush();
    expect(badgeText()).toContain('Paridade OK');

    state = { ...state, grid: true };
    window.dispatchEvent(
      new CustomEvent(KOBA_ENVIRONMENT_STATE_EVENT, { detail: state })
    );
    expect(badgeText()).toContain(
      'O resultado anterior não se aplica ao ambiente atual.'
    );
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
