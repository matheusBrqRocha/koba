import { fireEvent, getByLabelText, getByRole } from '@testing-library/dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultEnvironmentState } from '@koba/contract';
import type {
  EnvironmentPresenterPort,
  EnvironmentUiSnapshot
} from '../../environment/environmentController';
import { runtimeAvailability } from '../../environment/environmentLayout';
import type {
  DsSourceController,
  DsSourceSnapshot,
  DsSourceUiSnapshot
} from '../../status/dsSourceTypes';
import { createValidationContextCoordinator } from '../validationContextCoordinator';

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
    commit: vi.fn((state) => {
      snapshot = { ...snapshot, state };
      listeners.forEach((listener) => listener(snapshot));
    }),
    announce: vi.fn()
  };
  return { port, listenerCount: () => listeners.size };
};

describe('createValidationContextCoordinator', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <header class="koba-header"></header>
      <div id="koba-ds-source-slot"></div>
      <div id="koba-environment-slot"></div>
      <div id="koba-context-slot"></div>
      <div id="koba-router-slot"><main id="koba-main-content"><h1>Cenário</h1></main></div>`;
  });

  it('monta resumo e página em loading sem bloquear configuração de ambiente', () => {
    const creation = deferred<DsSourceController>();
    const coordinator = createValidationContextCoordinator({
      initialMode: 'summary',
      environment: environmentPort().port,
      createSourceController: () => creation.promise
    });

    expect(document.getElementById('koba-validation-context')?.textContent).toContain(
      'Identificando origem…'
    );
    expect(document.getElementById('koba-context-main')).toBeTruthy();
    expect(
      getByRole(document.getElementById('koba-validation-context')!, 'link', {
        name: 'Ambiente e origem'
      })
    ).toBeTruthy();
    coordinator.dispose();
  });

  it('hidrata os dois presenters sobre o mesmo controller e port', async () => {
    const source = sourceController();
    const environment = environmentPort();
    const coordinator = createValidationContextCoordinator({
      initialMode: 'summary',
      environment: environment.port,
      createSourceController: async () => source.controller
    });

    await coordinator.ready;
    expect(document.getElementById('koba-validation-context')?.textContent).toContain(
      'Checkout local'
    );
    expect(document.getElementById('koba-context-main')?.textContent).toContain(
      'Checkout local'
    );
    expect(source.listenerCount()).toBe(1);
    expect(environment.listenerCount()).toBe(1);
    coordinator.dispose();
  });

  it('mantém estado da origem durante a troca summary/page', async () => {
    const source = sourceController();
    const coordinator = createValidationContextCoordinator({
      initialMode: 'summary',
      environment: environmentPort().port,
      createSourceController: async () => source.controller
    });
    await coordinator.ready;
    const select = getByLabelText<HTMLSelectElement>(
      document.getElementById('koba-context-main')!,
      'Usar origem'
    );
    fireEvent.change(select, { target: { value: 'alpha' } });

    await coordinator.sync('page');
    await coordinator.sync('summary');

    expect(source.controller.selectCandidate).toHaveBeenCalledWith('alpha');
    expect(getByLabelText<HTMLSelectElement>(document.body, 'Usar origem').value).toBe(
      'alpha'
    );
    coordinator.dispose();
  });

  it('delega apply, retry e falha de runtime aos owners existentes', async () => {
    const source = sourceController();
    const environment = environmentPort();
    const coordinator = createValidationContextCoordinator({
      initialMode: 'page',
      environment: environment.port,
      createSourceController: async () => source.controller
    });
    await coordinator.ready;
    source.emit({
      ...sourceUi(),
      selectedCandidateId: 'alpha',
      canApply: true,
      canRetry: true
    });
    const page = document.getElementById('koba-context-main')!;

    fireEvent.click(
      getByRole(page, 'button', {
        name: 'Aplicar origem e recarregar Koba',
        hidden: true
      })
    );
    fireEvent.click(
      getByRole(page, 'button', { name: 'Tentar novamente', hidden: true })
    );
    page
      .querySelectorAll<HTMLInputElement>('input[name="runtime"]:checked')
      .forEach((input) => fireEvent.click(input));

    expect(source.controller.applySelection).toHaveBeenCalledTimes(1);
    expect(source.controller.retry).toHaveBeenCalledTimes(1);
    expect(environment.port.announce).toHaveBeenCalledWith(
      'Mantenha pelo menos uma runtime disponível como participante.',
      'failure'
    );
    coordinator.dispose();
  });

  it('remove subscriptions, DOM e controller no dispose', async () => {
    const source = sourceController();
    const environment = environmentPort();
    const coordinator = createValidationContextCoordinator({
      initialMode: 'summary',
      environment: environment.port,
      createSourceController: async () => source.controller
    });
    await coordinator.ready;

    coordinator.dispose();

    expect(source.listenerCount()).toBe(0);
    expect(environment.listenerCount()).toBe(0);
    expect(source.controller.dispose).toHaveBeenCalledTimes(1);
    expect(document.getElementById('koba-validation-context')).toBeNull();
    expect(document.getElementById('koba-context-main')).toBeNull();
  });
});
