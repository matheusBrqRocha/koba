import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  defaultEnvironmentState,
  type CatalogComponent
} from '@koba/contract';
import manifest from '../../../public/koba-manifest.json';
import {
  announceEnvironmentStatus,
  getEnvironmentPresenterPort,
  initializeEnvironmentState,
  mountEnvironmentController,
  setScenarioEnvironmentContext
} from '../environmentController';
import { resetUrlStateCoordinatorForTests } from '../../state/urlStateCoordinator';

const catalog = manifest.components as CatalogComponent[];

describe('EnvironmentPresenterPort', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="koba-environment-slot"></div>';
    history.replaceState(null, '', '/compare/button');
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockReturnValue({
        matches: true,
        media: '(min-width: 1440px)',
        addEventListener: vi.fn(),
        removeEventListener: vi.fn()
      })
    );
    initializeEnvironmentState(defaultEnvironmentState());
  });

  afterEach(() => {
    resetUrlStateCoordinatorForTests();
    setScenarioEnvironmentContext(undefined);
    vi.unstubAllGlobals();
    document.body.replaceChildren();
    history.replaceState(null, '', '/');
  });

  it('entrega snapshot inicial imutável sem edge e publica updates de cenário', () => {
    const dispose = mountEnvironmentController(catalog, { renderBar: false });
    const port = getEnvironmentPresenterPort();
    const snapshots: ReturnType<typeof port.getSnapshot>[] = [];
    const unsubscribe = port.subscribe((snapshot) => snapshots.push(snapshot));

    expect(snapshots).toHaveLength(1);
    expect(snapshots[0]).toMatchObject({
      state: defaultEnvironmentState(),
      scenarioMode: false
    });
    expect(snapshots[0]?.announcement).toBeUndefined();
    expect(Object.isFrozen(snapshots[0])).toBe(true);
    expect(Object.isFrozen(snapshots[0]?.state)).toBe(true);
    expect(Object.isFrozen(snapshots[0]?.state.runtimes)).toBe(true);
    expect(Object.isFrozen(snapshots[0]?.availability.locale)).toBe(true);

    setScenarioEnvironmentContext({
      kind: 'catalog',
      componentKeys: ['button']
    });

    expect(snapshots.at(-1)).toMatchObject({
      scenarioMode: true
    });
    expect(snapshots.at(-1)?.announcement).toBeUndefined();
    unsubscribe();
    dispose();
  });

  it('usa commit como caminho único e cria success edge monotônico somente no boundary', () => {
    const dispose = mountEnvironmentController(catalog, { renderBar: false });
    const port = getEnvironmentPresenterPort();
    const announcements: NonNullable<
      ReturnType<typeof port.getSnapshot>['announcement']
    >[] = [];
    const unsubscribe = port.subscribe((snapshot) => {
      if (snapshot.announcement) {
        announcements.push(snapshot.announcement);
      }
    });

    port.commit(
      { ...defaultEnvironmentState(), brand: 'smiles' },
      'Ambiente atualizado para Smiles.'
    );
    port.commit(
      { ...defaultEnvironmentState(), brand: 'clube-smiles' },
      'Ambiente atualizado para Clube Smiles.'
    );

    expect(port.getSnapshot().state.brand).toBe('clube-smiles');
    expect(announcements).toHaveLength(2);
    expect(announcements.map(({ producer, kind, priority }) => [
      producer,
      kind,
      priority
    ])).toEqual([
      ['environment', 'success', 'polite'],
      ['environment', 'success', 'polite']
    ]);
    expect(announcements[1]!.sequence).toBeGreaterThan(
      announcements[0]!.sequence
    );
    expect(new Set(announcements.map(({ eventId }) => eventId)).size).toBe(2);

    const replay = vi.fn();
    const stopReplay = port.subscribe(replay);
    expect(replay).toHaveBeenCalledOnce();
    expect(replay.mock.calls[0]?.[0].announcement).toBeUndefined();
    stopReplay();
    unsubscribe();
    dispose();
  });

  it('publica confirmação externa apenas quando o settlement existente chama o boundary', () => {
    const dispose = mountEnvironmentController(catalog, { renderBar: false });
    const port = getEnvironmentPresenterPort();
    const announcements: string[] = [];
    const unsubscribe = port.subscribe((snapshot) => {
      if (snapshot.announcement) {
        announcements.push(
          `${snapshot.announcement.kind}:${snapshot.announcement.message}`
        );
      }
    });

    announceEnvironmentStatus('Ambiente aplicado após confirmação da runtime.');

    expect(announcements).toEqual([
      'confirmation:Ambiente aplicado após confirmação da runtime.'
    ]);
    unsubscribe();
    dispose();
  });

  it('preserva todos os edges anteriores ao handoff em FIFO para o primeiro subscriber sem replay', () => {
    const dispose = mountEnvironmentController(catalog, { renderBar: false });
    announceEnvironmentStatus('Runtime inválida corrigida para Web Component.');
    announceEnvironmentStatus(
      'Não foi possível atualizar o ambiente do cenário.',
      'failure'
    );
    const port = getEnvironmentPresenterPort();
    const first = vi.fn();
    const second = vi.fn();

    const stopFirst = port.subscribe(first);
    const stopSecond = port.subscribe(second);

    expect(first).toHaveBeenCalledTimes(2);
    expect(
      first.mock.calls.map(([snapshot]) => [
        snapshot.announcement?.message,
        snapshot.announcement?.kind,
        snapshot.announcement?.priority
      ])
    ).toEqual([
      [
        'Runtime inválida corrigida para Web Component.',
        'confirmation',
        'polite'
      ],
      [
        'Não foi possível atualizar o ambiente do cenário.',
        'failure',
        'assertive'
      ]
    ]);
    expect(second).toHaveBeenCalledOnce();
    expect(second.mock.calls[0]?.[0].announcement).toBeUndefined();
    stopFirst();
    stopSecond();
    dispose();
  });
});
