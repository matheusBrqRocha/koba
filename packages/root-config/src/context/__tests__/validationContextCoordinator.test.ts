import { getByRole } from '@testing-library/dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultEnvironmentState } from '@koba/contract';
import { runtimeAvailability } from '../../environment/environmentLayout';
import type {
  EnvironmentPresenterPort,
  EnvironmentUiSnapshot
} from '../../environment/environmentController';
import type {
  DsSourceController,
  DsSourceSnapshot,
  DsSourceUiSnapshot
} from '../../status/dsSourceTypes';
import {
  createValidationContextCoordinator
} from '../validationContextCoordinator';

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((next) => {
    resolve = next;
  });
  return { promise, resolve };
};

const sourceUi = (
  overrides: Partial<DsSourceUiSnapshot> = {}
): DsSourceUiSnapshot => {
  const source: DsSourceSnapshot = {
    schemaVersion: 1,
    mode: 'dev',
    revision: 1,
    phase: 'ready',
    active: {
      kind: 'local',
      id: 'local',
      label: 'Checkout local',
      buildFresh: true,
      packages: []
    },
    candidates: [
      {
        kind: 'local',
        id: 'local',
        label: 'Checkout local',
        availability: 'selectable',
        diagnostics: []
      },
      {
        kind: 'published',
        id: 'alpha',
        label: 'Alpha',
        availability: 'selectable',
        diagnostics: []
      }
    ]
  };
  return {
    source,
    selectedCandidateId: 'local',
    busy: false,
    canApply: false,
    canRetry: false,
    ...overrides
  };
};

const environmentUi = (
  overrides: Partial<EnvironmentUiSnapshot> = {}
): EnvironmentUiSnapshot => ({
  state: defaultEnvironmentState(),
  availability: runtimeAvailability(),
  scenarioMode: false,
  ...overrides
});

const sourceController = () => {
  let snapshot = sourceUi();
  const listeners = new Set<(value: DsSourceUiSnapshot) => void>();
  const controller: DsSourceController = {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      listener(snapshot);
      return () => listeners.delete(listener);
    },
    selectCandidate: vi.fn((candidateId: string) => {
      snapshot = {
        ...snapshot,
        selectedCandidateId: candidateId,
        canApply: candidateId !== snapshot.source.active.id
      };
      listeners.forEach((listener) => listener(snapshot));
    }),
    applySelection: vi.fn().mockResolvedValue(undefined),
    retry: vi.fn().mockResolvedValue(undefined),
    dispose: vi.fn()
  };
  return {
    controller,
    emit: (next: DsSourceUiSnapshot) => {
      snapshot = next;
      listeners.forEach((listener) => listener(snapshot));
    },
    listenerCount: () => listeners.size
  };
};

const environmentPort = () => {
  let snapshot = environmentUi();
  const listeners = new Set<(value: EnvironmentUiSnapshot) => void>();
  const port: EnvironmentPresenterPort = {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      listener(snapshot);
      return () => listeners.delete(listener);
    },
    commit: vi.fn((state, message) => {
      snapshot = {
        ...snapshot,
        state,
        announcement: {
          eventId: `environment-${message}`,
          correlationId: `environment-${message}`,
          producer: 'environment',
          sequence: 1,
          kind: 'success',
          priority: 'polite',
          message
        }
      };
      listeners.forEach((listener) => listener(snapshot));
    }),
    announce: vi.fn()
  };
  return {
    port,
    emit: (next: EnvironmentUiSnapshot) => {
      snapshot = next;
      listeners.forEach((listener) => listener(snapshot));
    },
    listenerCount: () => listeners.size
  };
};

describe('createValidationContextCoordinator', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <header class="koba-header"></header>
      <div id="koba-ds-source-slot"></div>
      <div id="koba-environment-slot"></div>
      <main id="koba-main-content"><h1 tabindex="-1">Cenário</h1></main>`;
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockReturnValue({
        matches: true,
        media: '(min-width: 1440px)',
        addEventListener: vi.fn(),
        removeEventListener: vi.fn()
      })
    );
  });

  it('faz o coordinator possuir imediatamente o loading compacto sem bloquear o ambiente', () => {
    const creation = deferred<DsSourceController>();
    const coordinator = createValidationContextCoordinator({
      initialMode: 'compact',
      environment: environmentPort().port,
      createSourceController: () => creation.promise
    });
    const root = document.getElementById('koba-validation-context')!;

    expect(root.getAttribute('aria-busy')).toBe('true');
    expect(root.textContent).toContain('Identificando origem');
    expect(
      getByRole<HTMLButtonElement>(root, 'button', {
        name: 'Configurar contexto'
      }).disabled
    ).toBe(false);

    coordinator.dispose();
    expect(document.getElementById('koba-validation-context')).toBeNull();
  });

  it('mantém o shell compact estável em loading enquanto a origem ainda resolve', async () => {
    const source = sourceController();
    const environment = environmentPort();
    const creation = deferred<DsSourceController>();
    const coordinator = createValidationContextCoordinator({
      initialMode: 'compact',
      environment: environment.port,
      createSourceController: () => creation.promise
    });

    const loading = document.getElementById('koba-validation-context')!;
    expect(loading).toBeTruthy();
    expect(loading.textContent).toContain('Identificando origem');
    expect(loading.querySelector('[aria-busy="true"]')).toBeTruthy();

    creation.resolve(source.controller);
    await coordinator.ready;

    expect(document.querySelectorAll('#koba-validation-context')).toHaveLength(1);
    expect(document.getElementById('koba-validation-context')?.textContent).toContain(
      'Checkout local'
    );
    coordinator.dispose();
  });

  it('hidrata o presenter compact in-place preservando dialog e foco do loading', async () => {
    const source = sourceController();
    const environment = environmentPort();
    const creation = deferred<DsSourceController>();
    const coordinator = createValidationContextCoordinator({
      initialMode: 'compact',
      environment: environment.port,
      createSourceController: () => creation.promise
    });
    const root = document.getElementById('koba-validation-context')!;
    const dialog = root.querySelector<HTMLDialogElement>('dialog')!;
    dialog.showModal = vi.fn(() => dialog.setAttribute('open', ''));
    dialog.close = vi.fn(() => {
      dialog.removeAttribute('open');
      dialog.dispatchEvent(new Event('close'));
    });
    getByRole(root, 'button', { name: 'Configurar contexto' }).click();
    const brand = getByRole<HTMLSelectElement>(dialog, 'combobox', {
      name: 'Marca'
    });
    brand.focus();

    creation.resolve(source.controller);
    await coordinator.ready;

    expect(document.getElementById('koba-validation-context')).toBe(root);
    expect(root.querySelector('dialog')).toBe(dialog);
    expect(dialog.open).toBe(true);
    expect(document.activeElement).toBe(brand);
    expect(root.textContent).toContain('Checkout local');
    coordinator.dispose();
  });

  it('aborta o handoff e descarta controller que resolve depois do dispose', async () => {
    const source = sourceController();
    const environment = environmentPort();
    const creation = deferred<DsSourceController>();
    const coordinator = createValidationContextCoordinator({
      initialMode: 'compact',
      environment: environment.port,
      createSourceController: () => creation.promise
    });

    await Promise.resolve();
    coordinator.dispose();
    creation.resolve(source.controller);
    await coordinator.ready;
    await Promise.resolve();
    await Promise.resolve();

    expect(source.controller.dispose).toHaveBeenCalledOnce();
    expect(document.getElementById('koba-validation-context')).toBeNull();
    expect(source.listenerCount()).toBe(0);
    expect(environment.listenerCount()).toBe(0);
  });

  it('assenta ready e sync ao dispor mesmo quando a factory nunca resolve', async () => {
    const environment = environmentPort();
    const creation = deferred<DsSourceController>();
    const coordinator = createValidationContextCoordinator({
      initialMode: 'compact',
      environment: environment.port,
      createSourceController: () => creation.promise
    });
    const pendingSync = coordinator.sync('full');

    coordinator.dispose();
    await coordinator.ready;
    await pendingSync;

    expect(environment.listenerCount()).toBe(0);
  });

  it('mantém um presenter, subscriptions duráveis e last-write-wins full↔compact', async () => {
    const source = sourceController();
    const environment = environmentPort();
    const coordinator = createValidationContextCoordinator({
      initialMode: 'full',
      environment: environment.port,
      createSourceController: vi.fn().mockResolvedValue(source.controller)
    });
    await coordinator.ready;

    expect(document.getElementById('koba-ds-source')).toBeTruthy();
    expect(document.getElementById('koba-environment')).toBeTruthy();
    expect(document.getElementById('koba-validation-context')).toBeNull();
    expect(source.listenerCount()).toBe(1);
    expect(environment.listenerCount()).toBe(1);

    const compact = coordinator.sync('compact');
    const full = coordinator.sync('full');
    const finalCompact = coordinator.sync('compact');
    await Promise.all([compact, full, finalCompact]);

    expect(document.querySelectorAll('#koba-validation-context')).toHaveLength(1);
    expect(document.getElementById('koba-ds-source')).toBeNull();
    expect(document.getElementById('koba-environment')).toBeNull();
    expect(source.listenerCount()).toBe(1);
    expect(environment.listenerCount()).toBe(1);
    coordinator.dispose();
  });

  it('preserva dialog e foco em sync da mesma modalidade e fecha no swap', async () => {
    const source = sourceController();
    const environment = environmentPort();
    const coordinator = createValidationContextCoordinator({
      initialMode: 'compact',
      environment: environment.port,
      createSourceController: vi.fn().mockResolvedValue(source.controller)
    });
    await coordinator.ready;
    const root = document.getElementById('koba-validation-context')!;
    const opener = getByRole<HTMLButtonElement>(root, 'button', {
      name: 'Configurar contexto'
    });
    const dialog = root.querySelector<HTMLDialogElement>('dialog')!;
    dialog.showModal = vi.fn(() => dialog.setAttribute('open', ''));
    dialog.close = vi.fn(() => {
      dialog.removeAttribute('open');
      dialog.dispatchEvent(new Event('close'));
    });
    opener.click();
    const brand = getByRole<HTMLSelectElement>(dialog, 'combobox', {
      name: 'Marca'
    });
    brand.focus();

    await coordinator.sync('compact');
    expect(document.getElementById('koba-validation-context')).toBe(root);
    expect(dialog.open).toBe(true);
    expect(document.activeElement).toBe(brand);

    await coordinator.sync('full');
    expect(dialog.open).toBe(false);
    expect(document.getElementById('koba-validation-context')).toBeNull();
    expect(document.getElementById('koba-ds-source')).toBeTruthy();
    coordinator.dispose();
  });

  it('publica edges somente na superfície compacta ativa e não repete após dialog/swap', async () => {
    const frames: FrameRequestCallback[] = [];
    const source = sourceController();
    const environment = environmentPort();
    const coordinator = createValidationContextCoordinator({
      initialMode: 'compact',
      environment: environment.port,
      createSourceController: vi.fn().mockResolvedValue(source.controller),
      requestFrame: (callback) => {
        frames.push(callback);
        return frames.length;
      },
      cancelFrame: vi.fn()
    });
    await coordinator.ready;
    const root = document.getElementById('koba-validation-context')!;
    const dialog = root.querySelector<HTMLDialogElement>('dialog')!;
    dialog.showModal = vi.fn(() => dialog.setAttribute('open', ''));
    getByRole(root, 'button', { name: 'Configurar contexto' }).click();
    environment.emit(
      environmentUi({
        announcement: {
          eventId: 'environment-1',
          correlationId: 'environment-op',
          producer: 'environment',
          sequence: 1,
          kind: 'success',
          priority: 'polite',
          message: 'Ambiente confirmado.'
        }
      })
    );
    frames.shift()?.(0);

    expect(dialog.querySelector('[role="status"]')?.textContent).toBe(
      'Ambiente confirmado.'
    );
    expect(root.querySelector('.koba-context__core [role="status"]')?.textContent).toBe('');

    await coordinator.sync('full');
    await coordinator.sync('compact');
    frames.splice(0).forEach((frame) => frame(0));
    expect(
      document.querySelector('#koba-validation-context [role="status"]')?.textContent
    ).toBe('');
    coordinator.dispose();
  });

  it('preserva um edge aceito antes do RAF ao trocar para full e mantém o mesmo once-gate', async () => {
    const frames: FrameRequestCallback[] = [];
    const source = sourceController();
    const environment = environmentPort();
    const coordinator = createValidationContextCoordinator({
      initialMode: 'compact',
      environment: environment.port,
      createSourceController: vi.fn().mockResolvedValue(source.controller),
      requestFrame: (callback) => {
        frames.push(callback);
        return frames.length;
      },
      cancelFrame: vi.fn()
    });
    await coordinator.ready;
    const announcement = {
      eventId: 'environment-before-full',
      correlationId: 'environment-op',
      producer: 'environment' as const,
      sequence: 1,
      kind: 'confirmation' as const,
      priority: 'polite' as const,
      message: 'Ambiente entregue no presenter full.'
    };

    environment.emit(environmentUi({ announcement }));
    await coordinator.sync('full');
    while (frames.length > 0) {
      frames.shift()?.(0);
    }

    const fullStatus = document.querySelector<HTMLElement>(
      '#koba-environment [role="status"]'
    )!;
    expect(fullStatus.textContent).toBe('Ambiente entregue no presenter full.');

    environment.emit(environmentUi({ announcement }));
    while (frames.length > 0) {
      frames.shift()?.(0);
    }
    expect(fullStatus.textContent).toBe('Ambiente entregue no presenter full.');
    coordinator.dispose();
  });

  it('mantém live nodes full sob escrita exclusiva do broker e coalesce progress antes do RAF', async () => {
    const frames: FrameRequestCallback[] = [];
    const source = sourceController();
    const environment = environmentPort();
    const coordinator = createValidationContextCoordinator({
      initialMode: 'full',
      environment: environment.port,
      createSourceController: vi.fn().mockResolvedValue(source.controller),
      requestFrame: (callback) => {
        frames.push(callback);
        return frames.length;
      },
      cancelFrame: vi.fn()
    });
    await coordinator.ready;
    const base = sourceUi();
    const progress = (sequence: number, message: string): DsSourceUiSnapshot => ({
      ...base,
      source: {
        ...base.source,
        phase: 'validating',
        operation: {
          id: 'source-operation',
          phase: 'validating',
          message,
          candidateId: 'alpha'
        }
      },
      busy: true,
      announcement: {
        eventId: `source-progress-${sequence}`,
        correlationId: 'source-operation',
        producer: 'source',
        sequence,
        kind: 'progress',
        priority: 'polite',
        message
      }
    });

    source.emit(progress(1, 'Preparando origem…'));
    source.emit(progress(2, 'Validando origem…'));
    const status = document.querySelector<HTMLElement>(
      '#koba-ds-source [role="status"]'
    )!;
    expect(status.textContent).toBe('');

    frames.shift()?.(0);
    expect(status.textContent).toBe('Validando origem…');
    expect(frames).toHaveLength(0);
    coordinator.dispose();
  });

  it('move o único par live para dentro do dialog full durante anúncios de ambos produtores', async () => {
    vi.mocked(window.matchMedia).mockReturnValue({
      matches: false,
      media: '(min-width: 1440px)',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    } as unknown as MediaQueryList);
    const frames: FrameRequestCallback[] = [];
    const source = sourceController();
    const environment = environmentPort();
    const coordinator = createValidationContextCoordinator({
      initialMode: 'full',
      environment: environment.port,
      createSourceController: vi.fn().mockResolvedValue(source.controller),
      requestFrame: (callback) => {
        frames.push(callback);
        return frames.length;
      },
      cancelFrame: vi.fn()
    });
    await coordinator.ready;
    const environmentRoot = document.getElementById('koba-environment')!;
    const dialog = environmentRoot.querySelector<HTMLDialogElement>('dialog')!;
    dialog.showModal = vi.fn(() => dialog.setAttribute('open', ''));
    dialog.close = vi.fn(() => {
      dialog.removeAttribute('open');
      dialog.dispatchEvent(new Event('close'));
    });
    getByRole(environmentRoot, 'button', { name: 'Configurar ambiente' }).click();
    const closeButton = getByRole<HTMLButtonElement>(dialog, 'button', {
      name: 'Fechar configurações'
    });
    expect(document.activeElement).toBe(closeButton);

    environment.emit(
      environmentUi({
        announcement: {
          eventId: 'environment-dialog-failure',
          correlationId: 'environment-dialog',
          producer: 'environment',
          sequence: 1,
          kind: 'failure',
          priority: 'assertive',
          message: 'Falha do ambiente no diálogo.'
        }
      })
    );
    source.emit(
      sourceUi({
        announcement: {
          eventId: 'source-dialog-success',
          correlationId: 'source-dialog',
          producer: 'source',
          sequence: 1,
          kind: 'success',
          priority: 'polite',
          message: 'Origem confirmada no diálogo.'
        }
      })
    );
    while (frames.length > 0) {
      frames.shift()?.(0);
    }

    expect(dialog.querySelector('[role="alert"]')?.textContent).toBe(
      'Falha do ambiente no diálogo.'
    );
    expect(dialog.querySelector('[role="status"]')?.textContent).toBe(
      'Origem confirmada no diálogo.'
    );
    expect(
      environmentRoot.querySelector(':scope > .koba-environment__inner [role="status"]')
        ?.textContent
    ).toBe('');
    expect(
      document.querySelector('#koba-ds-source [role="status"]')?.textContent
    ).toBe('');
    expect(document.activeElement).toBe(closeButton);
    coordinator.dispose();
  });

  it('preserva o efeito de foco do retry no adapter full sem tornar a barra outro live writer', async () => {
    const frames: FrameRequestCallback[] = [];
    const source = sourceController();
    const environment = environmentPort();
    const coordinator = createValidationContextCoordinator({
      initialMode: 'full',
      environment: environment.port,
      createSourceController: vi.fn().mockResolvedValue(source.controller),
      requestFrame: (callback) => {
        frames.push(callback);
        return frames.length;
      },
      cancelFrame: vi.fn()
    });
    await coordinator.ready;
    const base = sourceUi();
    const failedSource: DsSourceUiSnapshot = {
      ...base,
      source: {
        ...base.source,
        phase: 'failed',
        lastFailure: {
          code: 'VALIDATION_FAILED',
          stage: 'validate',
          message: 'A origem não passou na validação.',
          previousSourcePreserved: true,
          retryable: true,
          candidateId: 'alpha',
          diagnostics: []
        }
      },
      retryCandidateId: 'alpha',
      canRetry: true
    };
    source.emit(failedSource);
    const retry = getByRole<HTMLButtonElement>(
      document.getElementById('koba-ds-source')!,
      'button',
      { name: 'Tentar novamente' }
    );
    retry.focus();
    expect(document.activeElement).toBe(retry);
    retry.click();
    expect(source.controller.retry).toHaveBeenCalledOnce();
    document.querySelector<HTMLElement>('#koba-main-content h1')?.focus();

    source.emit({
      ...failedSource,
      announcement: {
        eventId: 'source-retry-failure',
        correlationId: 'source-retry',
        producer: 'source',
        sequence: 1,
        kind: 'failure',
        priority: 'assertive',
        message: 'A nova tentativa falhou.'
      }
    });
    expect(frames).toHaveLength(1);
    while (frames.length > 0) {
      frames.shift()?.(0);
    }

    expect(document.activeElement).toBe(retry);
    expect(
      document.querySelector('#koba-ds-source [role="alert"]')?.textContent
    ).toBe('A nova tentativa falhou.');
    coordinator.dispose();
  });

  it('remove listeners, presenter e RAF no dispose sem emissões tardias', async () => {
    const frames: FrameRequestCallback[] = [];
    const cancelFrame = vi.fn();
    const source = sourceController();
    const environment = environmentPort();
    const coordinator = createValidationContextCoordinator({
      initialMode: 'compact',
      environment: environment.port,
      createSourceController: vi.fn().mockResolvedValue(source.controller),
      requestFrame: (callback) => {
        frames.push(callback);
        return 7;
      },
      cancelFrame
    });
    await coordinator.ready;
    environment.emit(
      environmentUi({
        announcement: {
          eventId: 'environment-late',
          correlationId: 'environment-op',
          producer: 'environment',
          sequence: 1,
          kind: 'failure',
          priority: 'assertive',
          message: 'Falha tardia.'
        }
      })
    );

    coordinator.dispose();
    frames.forEach((frame) => frame(0));

    expect(cancelFrame).toHaveBeenCalledWith(7);
    expect(source.listenerCount()).toBe(0);
    expect(environment.listenerCount()).toBe(0);
    expect(source.controller.dispose).toHaveBeenCalledOnce();
    expect(document.getElementById('koba-validation-context')).toBeNull();
  });
});
