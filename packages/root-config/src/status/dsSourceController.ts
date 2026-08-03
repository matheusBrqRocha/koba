import { createDsSourceClient } from './dsSourceClient';
import type { ContextAnnouncement } from '../context/contextTypes';
import type {
  DsSourceClient,
  DsSourceController,
  DsSourceIdentity,
  DsSourceSnapshot,
  DsSourceUiSnapshot
} from './dsSourceTypes';

export const DS_SOURCE_RETURN_MARKER_KEY = 'koba:ds-source:return';

interface ReturnMarker {
  url: string;
  message: string;
}

interface DsSourceControllerOptions {
  client?: DsSourceClient;
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  reload?: () => void;
  currentUrl?: () => string;
  wait?: (milliseconds: number) => Promise<void>;
  now?: () => number;
  signal?: AbortSignal;
}

export const createDsSourceFallbackSnapshot = (
  message: string
): DsSourceSnapshot => ({
  schemaVersion: 1,
  mode: 'build-readonly',
  revision: 0,
  phase: 'failed',
  active: {
    kind: 'local',
    id: 'unavailable',
    label: 'Origem indisponível',
    packages: []
  },
  candidates: [],
  lastFailure: {
    code: 'SOURCE_STATUS_UNAVAILABLE',
    stage: 'resolve',
    message,
    previousSourcePreserved: false,
    retryable: false,
    diagnostics: []
  }
});

export interface DsSourcePresentation {
  readonly kind: 'failure' | 'busy' | 'stale' | 'dirty' | 'healthy';
  readonly message: string;
  readonly recovery?: string;
  readonly ariaBusy: boolean;
}

export const projectDsSourcePresentation = (
  snapshot: DsSourceUiSnapshot
): DsSourcePresentation => {
  const { source } = snapshot;
  const failure = source.lastFailure;
  if (failure || source.phase === 'failed' || source.phase === 'fatal') {
    const message = failure
      ? `${failure.message} ${
          failure.previousSourcePreserved
            ? 'A origem anterior continua ativa.'
            : 'Não foi possível comprovar a restauração da origem anterior.'
        }`
      : 'A origem do Design System está indisponível.';
    return {
      kind: 'failure',
      message,
      recovery: snapshot.canRetry
        ? 'Tente novamente para revalidar esta origem.'
        : source.mode === 'dev'
          ? 'Revise o diagnóstico e prepare novamente a origem.'
          : 'Peça ao Dev responsável para preparar novamente o Koba.',
      ariaBusy: false
    };
  }

  if (snapshot.busy) {
    return {
      kind: 'busy',
      message: source.operation?.message ?? 'Aplicando origem…',
      ariaBusy: true
    };
  }

  if (source.active.buildFresh === false) {
    return {
      kind: 'stale',
      message: 'Build local defasado.',
      recovery:
        source.mode === 'dev'
          ? 'Recompile o checkout local antes de validar.'
          : 'Peça ao Dev responsável para preparar um build atualizado.',
      ariaBusy: false
    };
  }

  if (source.active.kind === 'local' && source.active.dirty === true) {
    return {
      kind: 'dirty',
      message: 'Alterações locais.',
      ariaBusy: false
    };
  }

  return {
    kind: 'healthy',
    message: 'Origem pronta para validação.',
    ariaBusy: false
  };
};

const cloneAndFreeze = <T>(value: T): T => {
  if (Array.isArray(value)) {
    return Object.freeze(value.map((item) => cloneAndFreeze(item))) as T;
  }
  if (value && typeof value === 'object') {
    const clone = Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, cloneAndFreeze(item)])
    );
    return Object.freeze(clone) as T;
  }
  return value;
};

const immutableSnapshot = (snapshot: DsSourceSnapshot): DsSourceSnapshot =>
  cloneAndFreeze(snapshot);

const abortError = (): DOMException =>
  new DOMException('A criação do source controller foi cancelada.', 'AbortError');

const awaitWithSignal = async <T>(
  promise: Promise<T>,
  signal?: AbortSignal
): Promise<T> => {
  if (!signal) {
    return promise;
  }
  if (signal.aborted) {
    throw abortError();
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => reject(abortError());
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener('abort', onAbort);
        reject(error);
      }
    );
  });
};

const readReturnMarker = (
  storage: Pick<Storage, 'getItem' | 'removeItem'>,
  currentUrl: string
): ReturnMarker | null => {
  const raw = storage.getItem(DS_SOURCE_RETURN_MARKER_KEY);
  if (!raw) {
    return null;
  }
  storage.removeItem(DS_SOURCE_RETURN_MARKER_KEY);
  try {
    const marker = JSON.parse(raw) as ReturnMarker;
    return marker.url === currentUrl && marker.message ? marker : null;
  } catch {
    return null;
  }
};

export const createDsSourceController = async ({
  client = createDsSourceClient(),
  storage = window.sessionStorage,
  reload = () => window.location.reload(),
  currentUrl = () =>
    `${window.location.pathname}${window.location.search}${window.location.hash}`,
  wait = (milliseconds) =>
    new Promise((resolve) => window.setTimeout(resolve, milliseconds)),
  now = Date.now,
  signal
}: DsSourceControllerOptions = {}): Promise<DsSourceController> => {
  let source: DsSourceSnapshot;
  try {
    source = immutableSnapshot(await awaitWithSignal(client.inspect(), signal));
  } catch (error) {
    if (signal?.aborted || (error instanceof DOMException && error.name === 'AbortError')) {
      throw abortError();
    }
    source = immutableSnapshot(createDsSourceFallbackSnapshot(
      'Não foi possível identificar a origem do Design System. Verifique o supervisor do Koba.'
    ));
  }

  if (signal?.aborted) {
    throw abortError();
  }

  let selectedCandidateId = source.active.id;
  let retryCandidateId: string | undefined = source.lastFailure?.candidateId;
  let applying = false;
  let disposed = false;
  const lifecycle = new AbortController();
  let producerSequence = 0;
  let operationSerial = 0;
  const nextCorrelationId = (prefix: string): string => {
    operationSerial += 1;
    return `${prefix}-${now()}-${operationSerial}`;
  };
  const nextSequence = (): number => {
    producerSequence += 1;
    return producerSequence;
  };
  const returnMarker = readReturnMarker(storage, currentUrl());
  const returnCorrelationId = returnMarker
    ? nextCorrelationId('source-return')
    : undefined;
  const returnSequence = returnMarker ? nextSequence() : undefined;
  let pendingAnnouncement: ContextAnnouncement | undefined = returnMarker
    ? {
        eventId: `${returnCorrelationId}-${returnSequence}`,
        correlationId: returnCorrelationId!,
        producer: 'source',
        sequence: returnSequence!,
        kind: 'confirmation',
        priority: 'polite',
        message: returnMarker.message
      }
    : undefined;
  const listeners = new Set<(snapshot: DsSourceUiSnapshot) => void>();
  const isDisposed = (): boolean =>
    disposed || lifecycle.signal.aborted || signal?.aborted === true;

  const getSnapshot = (): DsSourceUiSnapshot => {
    const busy =
      applying ||
      ['preparing', 'validating', 'restarting', 'rollback'].includes(source.phase);
    const selectedCandidate = source.candidates.find(
      (candidate) => candidate.id === selectedCandidateId
    );
    return Object.freeze({
      source,
      selectedCandidateId,
      busy,
      canApply:
        source.mode === 'dev' &&
        !busy &&
        selectedCandidate?.availability === 'selectable' &&
        selectedCandidateId !== source.active.id,
      ...(retryCandidateId ? { retryCandidateId } : {}),
      canRetry:
        source.mode === 'dev' &&
        !busy &&
        source.lastFailure?.retryable === true &&
        source.lastFailure.code !== 'BUSY' &&
        Boolean(
          retryCandidateId &&
            source.candidates.some(
              (candidate) =>
                candidate.id === retryCandidateId &&
                candidate.availability === 'selectable'
            )
        )
    });
  };

  let lastPresentationKind = projectDsSourcePresentation(getSnapshot()).kind;

  const emit = (announcement?: ContextAnnouncement): void => {
    if (isDisposed()) {
      return;
    }
    const stableSnapshot = getSnapshot();
    const presentation = projectDsSourcePresentation(stableSnapshot);
    const becameStale =
      lastPresentationKind !== 'stale' && presentation.kind === 'stale';
    lastPresentationKind = presentation.kind;
    const staleGuidance = `${presentation.message} ${presentation.recovery ?? ''}`.trim();
    const edges: ContextAnnouncement[] = [];
    if (announcement) {
      edges.push(
        becameStale && announcement.kind === 'success'
          ? {
              ...announcement,
              message: `${announcement.message} ${staleGuidance}`
            }
          : announcement
      );
    }
    if (becameStale && announcement?.kind !== 'success') {
      const correlationId = nextCorrelationId('source-stale');
      const sequence = nextSequence();
      edges.push({
        eventId: `${correlationId}-${sequence}`,
        correlationId,
        producer: 'source',
        sequence,
        kind: 'progress',
        priority: 'polite',
        message: staleGuidance
      });
    }
    if (edges.length === 0) {
      listeners.forEach((listener) => listener(stableSnapshot));
      return;
    }
    edges.forEach((edge) => {
      const snapshot = Object.freeze({
        ...stableSnapshot,
        announcement: Object.freeze({ ...edge })
      });
      listeners.forEach((listener) => listener(snapshot));
    });
  };

  const storeReloadMarker = (
    active: DsSourceIdentity,
    message = `${active.label} está ativa. O Koba foi recarregado com a origem validada.`
  ): void => {
    storage.setItem(
      DS_SOURCE_RETURN_MARKER_KEY,
      JSON.stringify({ url: currentUrl(), message } satisfies ReturnMarker)
    );
  };

  const waitForStableSnapshot = async (
    maxAttempts = 400
  ): Promise<DsSourceSnapshot | null> => {
    for (let attempt = 0; attempt < maxAttempts && !isDisposed(); attempt += 1) {
      try {
        await awaitWithSignal(wait(500), lifecycle.signal);
      } catch {
        return null;
      }
      if (isDisposed()) {
        return null;
      }
      try {
        const inspected = immutableSnapshot(
          await awaitWithSignal(client.inspect(), lifecycle.signal)
        );
        if (isDisposed()) {
          return null;
        }
        source = inspected;
        emit();
        if (
          !['preparing', 'validating', 'restarting', 'rollback'].includes(
            inspected.phase
          )
        ) {
          return inspected;
        }
      } catch (error) {
        if (isDisposed() || (error instanceof DOMException && error.name === 'AbortError')) {
          return null;
        }
        // Uma indisponibilidade breve durante restart é esperada.
      }
    }
    return null;
  };

  const activateCandidate = async (
    candidateId: string,
    intent: 'selection' | 'retry'
  ): Promise<void> => {
    const selectable = source.candidates.some(
      (candidate) =>
        candidate.id === candidateId && candidate.availability === 'selectable'
    );
    const allowed =
      intent === 'retry'
        ? getSnapshot().canRetry && retryCandidateId === candidateId
        : getSnapshot().canApply && selectedCandidateId === candidateId;
    if (isDisposed() || applying || !selectable || !allowed) {
      return;
    }

    applying = true;
    retryCandidateId = candidateId;
    const expectedRevision = source.revision;
    const previousActiveId = source.active.id;
    const correlationId = nextCorrelationId('source');
    const announcement = (
      kind: ContextAnnouncement['kind'],
      priority: ContextAnnouncement['priority'],
      message: string
    ): ContextAnnouncement => {
      const sequence = nextSequence();
      return {
        eventId: `${correlationId}-${sequence}`,
        correlationId,
        producer: 'source',
        sequence,
        kind,
        priority,
        message
      };
    };

    const operation = {
      id: correlationId,
      phase: 'preparing' as const,
      message: 'Preparando os cinco pacotes da origem selecionada…',
      candidateId
    };
    source = immutableSnapshot({
      ...source,
      phase: 'preparing',
      lastFailure: undefined,
      operation
    });
    emit(announcement('progress', 'polite', operation.message));

    let terminalAnnouncement: ContextAnnouncement | undefined;

    try {
      const result = await awaitWithSignal(
        client.activate(
          { candidateId, expectedRevision },
          (progressSnapshot) => {
            if (isDisposed()) {
              return;
            }
            source = immutableSnapshot(progressSnapshot);
            emit(
              announcement(
                'progress',
                'polite',
                progressSnapshot.operation?.message ?? 'Aplicando origem…'
              )
            );
          }
        ),
        lifecycle.signal
      );
      if (isDisposed()) {
        return;
      }

      if (!result.ok) {
        source = immutableSnapshot({
          ...result.snapshot,
          lastFailure: result.failure
        });
        retryCandidateId = result.failure.candidateId ?? candidateId;
        const failureMessage = `${result.failure.message} ${
          result.failure.previousSourcePreserved
            ? 'A origem anterior continua ativa.'
            : 'Não foi possível comprovar a restauração da origem anterior.'
        }`;
        if (result.failure.code === 'BUSY') {
          emit(announcement('progress', 'polite', failureMessage));
          const stableSnapshot = await waitForStableSnapshot();
          if (!stableSnapshot) {
            const previousSourcePreserved = source.active.id === previousActiveId;
            const terminalFailure = {
              code: 'BUSY_SETTLEMENT_UNCONFIRMED',
              stage: 'restart' as const,
              message:
                'Não foi possível confirmar o término da operação que já estava em andamento.',
              previousSourcePreserved,
              retryable: true,
              candidateId,
              diagnostics: []
            };
            source = immutableSnapshot({
              ...source,
              phase: 'failed',
              operation: undefined,
              lastFailure: terminalFailure
            });
            retryCandidateId = candidateId;
            terminalAnnouncement = announcement(
              'failure',
              'assertive',
              `${terminalFailure.message} ${
                previousSourcePreserved
                  ? 'A origem anterior continua ativa.'
                  : 'Não foi possível comprovar a restauração da origem anterior.'
              }`
            );
          } else if (
            stableSnapshot.lastFailure ||
            stableSnapshot.phase === 'failed' ||
            stableSnapshot.phase === 'fatal'
          ) {
            retryCandidateId =
              stableSnapshot.lastFailure?.candidateId ?? retryCandidateId;
            const presentation = projectDsSourcePresentation(getSnapshot());
            terminalAnnouncement = announcement(
              'failure',
              'assertive',
              `${presentation.message} ${presentation.recovery ?? ''}`.trim()
            );
          } else if (
            stableSnapshot &&
            stableSnapshot.active.id !== previousActiveId &&
            !isDisposed()
          ) {
            storeReloadMarker(
              stableSnapshot.active,
              `${stableSnapshot.active.label} foi ativada por outra operação. O Koba foi recarregado com a origem confirmada.`
            );
            reload();
          } else {
            terminalAnnouncement = announcement(
              'success',
              'polite',
              `A operação em andamento foi concluída. ${stableSnapshot.active.label} continua ativa.`
            );
          }
        } else {
          terminalAnnouncement = announcement(
            'failure',
            'assertive',
            failureMessage
          );
        }
        return;
      }

      source = immutableSnapshot(result.snapshot);
      selectedCandidateId = result.snapshot.active.id;
      retryCandidateId = undefined;
      if (!result.changed) {
        terminalAnnouncement = announcement(
          'success',
          'polite',
          'A origem selecionada já estava ativa.'
        );
        return;
      }

      emit();
      storeReloadMarker(result.snapshot.active);
      reload();
    } catch (error) {
      if (isDisposed() || (error instanceof DOMException && error.name === 'AbortError')) {
        return;
      }
      const inspected = await waitForStableSnapshot(20);
      if (isDisposed()) {
        return;
      }
      if (
        inspected &&
        inspected.phase === 'ready' &&
        inspected.active.id === candidateId
      ) {
        selectedCandidateId = inspected.active.id;
        retryCandidateId = undefined;
        storeReloadMarker(
          inspected.active,
          `${inspected.active.label} está ativa. A confirmação foi recuperada após uma interrupção de comunicação.`
        );
        reload();
        return;
      }
      if (!inspected?.lastFailure) {
        source = immutableSnapshot({
          ...(inspected ?? source),
          phase: 'failed',
          operation: undefined,
          lastFailure: {
            code: 'ACTIVATION_REQUEST_FAILED',
            stage: 'restart',
            message:
              'A comunicação com o supervisor foi interrompida e o estado final da troca não pôde ser confirmado.',
            previousSourcePreserved: inspected?.active.id === previousActiveId,
            retryable: true,
            candidateId,
            diagnostics: []
          }
        });
      }
      retryCandidateId = source.lastFailure?.candidateId ?? candidateId;
      const failure = source.lastFailure;
      if (failure) {
        terminalAnnouncement = announcement(
          'failure',
          'assertive',
          `${failure.message} ${
            failure.previousSourcePreserved
              ? 'A origem anterior continua ativa.'
              : 'Não foi possível comprovar a restauração da origem anterior.'
          }`
        );
      }
    } finally {
      applying = false;
      emit(terminalAnnouncement);
    }
  };

  const applySelection = async (): Promise<void> =>
    activateCandidate(selectedCandidateId, 'selection');

  const dispose = (): void => {
    if (disposed) {
      return;
    }
    disposed = true;
    lifecycle.abort();
    signal?.removeEventListener('abort', dispose);
    listeners.clear();
  };

  signal?.addEventListener('abort', dispose, { once: true });

  return {
    getSnapshot,
    subscribe: (listener) => {
      if (isDisposed()) {
        return () => undefined;
      }
      listeners.add(listener);
      listener(getSnapshot());
      if (pendingAnnouncement) {
        const announcement = pendingAnnouncement;
        pendingAnnouncement = undefined;
        listener(
          Object.freeze({
            ...getSnapshot(),
            announcement: Object.freeze({ ...announcement })
          })
        );
      }
      return () => listeners.delete(listener);
    },
    selectCandidate: (candidateId) => {
      if (
        isDisposed() ||
        !source.candidates.some(
          (candidate) =>
            candidate.id === candidateId && candidate.availability === 'selectable'
        )
      ) {
        return;
      }
      selectedCandidateId = candidateId;
      emit();
    },
    applySelection,
    retry: async () => {
      if (!getSnapshot().canRetry || !retryCandidateId) {
        return;
      }
      selectedCandidateId = retryCandidateId;
      await activateCandidate(retryCandidateId, 'retry');
    },
    dispose
  };
};

export const dsSourceControllerInternals = {
  RETURN_MARKER_KEY: DS_SOURCE_RETURN_MARKER_KEY,
  fallbackSnapshot: createDsSourceFallbackSnapshot,
  immutableSnapshot,
  readReturnMarker
};
