import { describe, expect, it, vi } from 'vitest';
import {
  createDsSourceController,
  dsSourceControllerInternals
} from '../dsSourceController';
import type { DsSourceClient, DsSourceSnapshot } from '../dsSourceTypes';

const localSnapshot = (): DsSourceSnapshot => ({
  schemaVersion: 1,
  mode: 'dev',
  revision: 3,
  phase: 'ready',
  active: {
    kind: 'local',
    id: 'local',
    label: 'Checkout local',
    branch: 'feat/tgr-button',
    commit: 'a1b2c3d4e5',
    dirty: true,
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
      id: 'alpha-integrada',
      label: 'Alpha integrada',
      availability: 'selectable',
      diagnostics: []
    }
  ]
});

const publishedSnapshot = (): DsSourceSnapshot => ({
  ...localSnapshot(),
  revision: 4,
  active: {
    kind: 'published',
    id: 'alpha-integrada',
    label: 'Alpha integrada',
    fingerprint: 'sha256:1234567890abcdef',
    packages: []
  }
});

const storage = () => {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key)
  };
};

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
};

describe('createDsSourceController', () => {
  it('expõe o snapshot inicial e entrega imediatamente o estado estável ao subscriber', async () => {
    const client: DsSourceClient = {
      inspect: vi.fn().mockResolvedValue(localSnapshot()),
      activate: vi.fn()
    };
    const controller = await createDsSourceController({ client });
    const listener = vi.fn();

    const unsubscribe = controller.subscribe(listener);

    expect(controller.getSnapshot()).toEqual({
      source: localSnapshot(),
      selectedCandidateId: 'local',
      busy: false,
      canApply: false,
      canRetry: false
    });
    expect(listener).toHaveBeenCalledOnce();
    expect(listener).toHaveBeenLastCalledWith(controller.getSnapshot());
    expect(Object.isFrozen(controller.getSnapshot())).toBe(true);
    expect(Object.isFrozen(controller.getSnapshot().source)).toBe(true);
    expect(Object.isFrozen(controller.getSnapshot().source.active)).toBe(true);

    unsubscribe();
    controller.dispose();
  });

  it('mantém seleção pendente no controlador e notifica os presenters', async () => {
    const client: DsSourceClient = {
      inspect: vi.fn().mockResolvedValue(localSnapshot()),
      activate: vi.fn()
    };
    const controller = await createDsSourceController({ client });
    const listener = vi.fn();
    controller.subscribe(listener);

    controller.selectCandidate('alpha-integrada');

    expect(controller.getSnapshot()).toMatchObject({
      selectedCandidateId: 'alpha-integrada',
      busy: false,
      canApply: true,
      canRetry: false
    });
    expect(listener).toHaveBeenCalledTimes(2);
    expect(client.activate).not.toHaveBeenCalled();
  });

  it('coordena progresso, persistência e reload ao ativar uma origem diferente', async () => {
    const validating = {
      ...localSnapshot(),
      phase: 'validating' as const,
      operation: {
        id: 'operation-1',
        phase: 'validating' as const,
        message: 'Validando a geração candidata…',
        candidateId: 'alpha-integrada'
      }
    };
    const client: DsSourceClient = {
      inspect: vi.fn().mockResolvedValue(localSnapshot()),
      activate: vi.fn().mockImplementation(async (_command, onProgress) => {
        onProgress(validating);
        return {
          ok: true,
          changed: true,
          snapshot: publishedSnapshot()
        };
      })
    };
    const session = storage();
    const reload = vi.fn();
    const controller = await createDsSourceController({
      client,
      storage: session,
      reload,
      currentUrl: () => '/compare/button?density=compact#events'
    });
    const emissions: ReturnType<typeof controller.getSnapshot>[] = [];
    controller.subscribe((snapshot) => emissions.push(snapshot));

    controller.selectCandidate('alpha-integrada');
    await controller.applySelection();

    expect(client.activate).toHaveBeenCalledWith(
      { candidateId: 'alpha-integrada', expectedRevision: 3 },
      expect.any(Function)
    );
    expect(emissions.some((snapshot) => snapshot.busy)).toBe(true);
    expect(
      emissions.some(
        (snapshot) => snapshot.source.operation?.message === 'Validando a geração candidata…'
      )
    ).toBe(true);
    expect(controller.getSnapshot()).toMatchObject({
      source: { active: { id: 'alpha-integrada' } },
      selectedCandidateId: 'alpha-integrada',
      busy: false,
      canApply: false
    });
    expect(controller.getSnapshot().announcement).toBeUndefined();
    expect(
      session.getItem(dsSourceControllerInternals.RETURN_MARKER_KEY)
    ).toContain('/compare/button?density=compact#events');
    expect(reload).toHaveBeenCalledOnce();
  });

  it('preserva a falha retryable e repete a mesma seleção pelo controlador', async () => {
    const failure = {
      code: 'VALIDATION_FAILED',
      stage: 'validate' as const,
      message: 'O manifesto do profile é incompatível.',
      previousSourcePreserved: true,
      retryable: true,
      candidateId: 'alpha-integrada',
      diagnostics: ['docs.json ausente']
    };
    const failedSnapshot: DsSourceSnapshot = {
      ...localSnapshot(),
      phase: 'failed',
      lastFailure: failure
    };
    const client: DsSourceClient = {
      inspect: vi.fn().mockResolvedValue(localSnapshot()),
      activate: vi
        .fn()
        .mockResolvedValueOnce({ ok: false, snapshot: failedSnapshot, failure })
        .mockResolvedValueOnce({
          ok: true,
          changed: false,
          snapshot: publishedSnapshot()
        })
    };
    const controller = await createDsSourceController({ client });
    controller.selectCandidate('alpha-integrada');

    await controller.applySelection();

    expect(controller.getSnapshot()).toMatchObject({
      source: { lastFailure: { code: 'VALIDATION_FAILED' } },
      retryCandidateId: 'alpha-integrada',
      canRetry: true
    });

    await controller.retry();

    expect(client.activate).toHaveBeenCalledTimes(2);
    expect(controller.getSnapshot()).toMatchObject({
      source: { active: { id: 'alpha-integrada' } },
      canRetry: false
    });
  });

  it('entrega a confirmação pós-reload uma única vez e não a persiste no snapshot', async () => {
    const session = storage();
    session.setItem(
      dsSourceControllerInternals.RETURN_MARKER_KEY,
      JSON.stringify({
        url: '/compare/button',
        message: 'Alpha integrada está ativa.'
      })
    );
    const controller = await createDsSourceController({
      client: {
        inspect: vi.fn().mockResolvedValue(publishedSnapshot()),
        activate: vi.fn()
      },
      storage: session,
      currentUrl: () => '/compare/button',
      now: () => 42
    });
    const first = vi.fn();
    const second = vi.fn();

    controller.subscribe(first);
    controller.subscribe(second);

    expect(first).toHaveBeenCalledTimes(2);
    expect(first.mock.calls[0]?.[0].announcement).toBeUndefined();
    expect(first.mock.calls[1]?.[0].announcement).toMatchObject({
      eventId: 'source-return-42-1-1',
      correlationId: 'source-return-42-1',
      producer: 'source',
      sequence: 1,
      kind: 'confirmation',
      priority: 'polite',
      message: 'Alpha integrada está ativa.'
    });
    expect(Object.isFrozen(first.mock.calls[1]?.[0])).toBe(true);
    expect(Object.isFrozen(first.mock.calls[1]?.[0].announcement)).toBe(true);
    expect(second).toHaveBeenCalledOnce();
    expect(second.mock.calls[0]?.[0].announcement).toBeUndefined();
    expect(controller.getSnapshot().announcement).toBeUndefined();
    expect(session.getItem(dsSourceControllerInternals.RETURN_MARKER_KEY)).toBeNull();
  });

  it('mantém sequence monotônica e correlationId único entre operações do mesmo producer', async () => {
    const client: DsSourceClient = {
      inspect: vi.fn().mockResolvedValue(localSnapshot()),
      activate: vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          changed: false,
          snapshot: publishedSnapshot()
        })
        .mockResolvedValueOnce({
          ok: true,
          changed: false,
          snapshot: { ...localSnapshot(), revision: 5 }
        })
    };
    const controller = await createDsSourceController({ client, now: () => 42 });
    const announcements: NonNullable<
      ReturnType<typeof controller.getSnapshot>['announcement']
    >[] = [];
    controller.subscribe((snapshot) => {
      if (snapshot.announcement) {
        announcements.push(snapshot.announcement);
      }
    });

    controller.selectCandidate('alpha-integrada');
    await controller.applySelection();
    controller.selectCandidate('local');
    await controller.applySelection();

    expect(announcements.map(({ sequence }) => sequence)).toEqual([1, 2, 3, 4]);
    expect(new Set(announcements.map(({ eventId }) => eventId)).size).toBe(4);
    expect(announcements[0]?.correlationId).not.toBe(
      announcements[2]?.correlationId
    );
  });

  it('permite retry da origem ativa sem exigir uma seleção diferente', async () => {
    const failure = {
      code: 'BUILD_STALE',
      stage: 'validate' as const,
      message: 'O build local está defasado.',
      previousSourcePreserved: true,
      retryable: true,
      candidateId: 'local',
      diagnostics: []
    };
    const client: DsSourceClient = {
      inspect: vi.fn().mockResolvedValue({
        ...localSnapshot(),
        phase: 'failed',
        lastFailure: failure
      }),
      activate: vi.fn().mockResolvedValue({
        ok: true,
        changed: false,
        snapshot: localSnapshot()
      })
    };
    const controller = await createDsSourceController({ client });

    expect(controller.getSnapshot().canRetry).toBe(true);
    await controller.retry();

    expect(client.activate).toHaveBeenCalledWith(
      { candidateId: 'local', expectedRevision: 3 },
      expect.any(Function)
    );
  });

  it('aborta logicamente a criação quando o inspect resolve após o sinal', async () => {
    const inspected = deferred<DsSourceSnapshot>();
    const abort = new AbortController();
    const creation = createDsSourceController({
      client: { inspect: vi.fn(() => inspected.promise), activate: vi.fn() },
      signal: abort.signal
    });

    abort.abort();
    inspected.resolve(localSnapshot());

    const outcome = await creation.then(
      () => 'resolved',
      (error: DOMException) => error.name
    );
    expect(outcome).toBe('AbortError');
  });

  it('não emite, persiste ou recarrega após dispose durante activate', async () => {
    const activation = deferred<{
      ok: true;
      changed: true;
      snapshot: DsSourceSnapshot;
    }>();
    const session = storage();
    const reload = vi.fn();
    const client: DsSourceClient = {
      inspect: vi.fn().mockResolvedValue(localSnapshot()),
      activate: vi.fn(() => activation.promise)
    };
    const controller = await createDsSourceController({
      client,
      storage: session,
      reload
    });
    const listener = vi.fn();
    controller.subscribe(listener);
    controller.selectCandidate('alpha-integrada');
    const applying = controller.applySelection();
    const callsBeforeDispose = listener.mock.calls.length;

    controller.dispose();
    await applying;
    activation.resolve({
      ok: true,
      changed: true,
      snapshot: publishedSnapshot()
    });

    expect(listener).toHaveBeenCalledTimes(callsBeforeDispose);
    expect(reload).not.toHaveBeenCalled();
    expect(session.getItem(dsSourceControllerInternals.RETURN_MARKER_KEY)).toBeNull();
  });

  it('expõe fallback somente leitura sem anunciar falha histórica quando inspect falha', async () => {
    const controller = await createDsSourceController({
      client: {
        inspect: vi.fn().mockRejectedValue(new Error('offline')),
        activate: vi.fn()
      }
    });
    const listener = vi.fn();

    controller.subscribe(listener);

    expect(controller.getSnapshot()).toMatchObject({
      source: {
        mode: 'build-readonly',
        phase: 'failed',
        active: { id: 'unavailable' },
        lastFailure: { code: 'SOURCE_STATUS_UNAVAILABLE' }
      },
      canApply: false,
      canRetry: false
    });
    expect(listener.mock.calls[0]?.[0].announcement).toBeUndefined();
  });

  it('ignora aplicação duplicada enquanto a primeira ainda está pendente', async () => {
    const activation = deferred<{
      ok: true;
      changed: false;
      snapshot: DsSourceSnapshot;
    }>();
    const client: DsSourceClient = {
      inspect: vi.fn().mockResolvedValue(localSnapshot()),
      activate: vi.fn(() => activation.promise)
    };
    const controller = await createDsSourceController({ client });
    controller.selectCandidate('alpha-integrada');

    const first = controller.applySelection();
    const duplicate = controller.applySelection();

    expect(client.activate).toHaveBeenCalledOnce();
    activation.resolve({
      ok: true,
      changed: false,
      snapshot: publishedSnapshot()
    });
    await Promise.all([first, duplicate]);
  });

  it('encerra polling BUSY sem inspect ou efeitos tardios após dispose', async () => {
    const releaseWait = deferred<void>();
    const busySnapshot: DsSourceSnapshot = {
      ...localSnapshot(),
      phase: 'preparing',
      operation: {
        id: 'other-operation',
        phase: 'preparing',
        message: 'Outra operação está preparando a origem.',
        candidateId: 'alpha-integrada'
      }
    };
    const client: DsSourceClient = {
      inspect: vi.fn().mockResolvedValue(localSnapshot()),
      activate: vi.fn().mockResolvedValue({
        ok: false,
        snapshot: busySnapshot,
        failure: {
          code: 'BUSY',
          stage: 'prepare',
          message: 'Outra troca já está em andamento.',
          previousSourcePreserved: true,
          retryable: true,
          candidateId: 'alpha-integrada',
          diagnostics: []
        }
      })
    };
    const reload = vi.fn();
    const controller = await createDsSourceController({
      client,
      reload,
      wait: () => releaseWait.promise
    });
    controller.selectCandidate('alpha-integrada');
    const applying = controller.applySelection();
    await vi.waitFor(() => expect(client.activate).toHaveBeenCalledOnce());

    controller.dispose();
    await applying;
    releaseWait.resolve();

    expect(client.inspect).toHaveBeenCalledOnce();
    expect(reload).not.toHaveBeenCalled();
  });

  it('materializa falha recuperável quando BUSY não alcança snapshot estável', async () => {
    const busySnapshot: DsSourceSnapshot = {
      ...localSnapshot(),
      phase: 'preparing',
      operation: {
        id: 'other-operation',
        phase: 'preparing',
        message: 'Outra operação está preparando a origem.',
        candidateId: 'alpha-integrada'
      }
    };
    const client: DsSourceClient = {
      inspect: vi.fn().mockResolvedValue(localSnapshot()),
      activate: vi.fn().mockResolvedValue({
        ok: false,
        snapshot: busySnapshot,
        failure: {
          code: 'BUSY',
          stage: 'prepare',
          message: 'Outra troca já está em andamento.',
          previousSourcePreserved: true,
          retryable: true,
          candidateId: 'alpha-integrada',
          diagnostics: []
        }
      })
    };
    const controller = await createDsSourceController({
      client,
      wait: vi.fn().mockRejectedValue(new Error('poll indisponível'))
    });
    controller.selectCandidate('alpha-integrada');

    await controller.applySelection();

    const snapshot = controller.getSnapshot();
    expect(snapshot.busy).toBe(false);
    expect(snapshot.source).toMatchObject({
      phase: 'failed',
      operation: undefined,
      lastFailure: {
        code: 'BUSY_SETTLEMENT_UNCONFIRMED',
        candidateId: 'alpha-integrada',
        retryable: true,
        previousSourcePreserved: true
      }
    });
    expect(snapshot.canRetry).toBe(true);
  });

  it('continua a sequence após consumir marker e iniciar uma operação', async () => {
    const session = storage();
    session.setItem(
      dsSourceControllerInternals.RETURN_MARKER_KEY,
      JSON.stringify({ url: '/compare/button', message: 'Origem confirmada.' })
    );
    const controller = await createDsSourceController({
      client: {
        inspect: vi.fn().mockResolvedValue(localSnapshot()),
        activate: vi.fn().mockResolvedValue({
          ok: true,
          changed: false,
          snapshot: publishedSnapshot()
        })
      },
      storage: session,
      currentUrl: () => '/compare/button',
      now: () => 42
    });
    const sequences: number[] = [];
    controller.subscribe((snapshot) => {
      if (snapshot.announcement) {
        sequences.push(snapshot.announcement.sequence);
      }
    });

    controller.selectCandidate('alpha-integrada');
    await controller.applySelection();

    expect(sequences).toEqual([1, 2, 3]);
  });

  it('coalesce o stale introduzido por um settlement em um único success edge', async () => {
    const staleSnapshot: DsSourceSnapshot = {
      ...publishedSnapshot(),
      active: { ...publishedSnapshot().active, buildFresh: false }
    };
    const client: DsSourceClient = {
      inspect: vi.fn().mockResolvedValue(localSnapshot()),
      activate: vi.fn().mockResolvedValue({
        ok: true,
        changed: false,
        snapshot: staleSnapshot
      })
    };
    const controller = await createDsSourceController({ client });
    const announcements: NonNullable<
      ReturnType<typeof controller.getSnapshot>['announcement']
    >[] = [];
    controller.subscribe((snapshot) => {
      if (snapshot.announcement) {
        announcements.push(snapshot.announcement);
      }
    });
    expect(announcements).toEqual([]);

    controller.selectCandidate('alpha-integrada');
    await controller.applySelection();
    controller.selectCandidate('local');

    expect(announcements).toHaveLength(2);
    expect(announcements.map(({ kind }) => kind)).toEqual([
      'progress',
      'success'
    ]);
    expect(announcements[1]).toMatchObject({
      kind: 'success',
      priority: 'polite'
    });
    expect(announcements[1]?.correlationId).toBe(
      announcements[0]?.correlationId
    );
    expect(announcements[1]?.message).toContain(
      'A origem selecionada já estava ativa.'
    );
    expect(announcements[1]?.message).toContain('Build local defasado.');
    expect(announcements[1]?.message).toContain(
      'Recompile o checkout local antes de validar.'
    );
  });
});
