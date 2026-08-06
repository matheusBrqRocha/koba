import type {
  EnvironmentPresenterPort,
  EnvironmentUiSnapshot
} from '../environment/environmentController';
import type {
  DsSourceController,
  DsSourceSnapshot,
  DsSourceUiSnapshot
} from '../status/dsSourceTypes';
import { createContextAnnouncementBroker } from './contextAnnouncementBroker';
import type { ContextAnnouncement } from './contextTypes';
import {
  mountValidationContextPresenter,
  type MountedValidationContextPresenter
} from './validationContextPresenter';

export type ValidationContextMode = 'summary' | 'page';

interface ValidationContextCoordinatorOptions {
  readonly initialMode: ValidationContextMode;
  readonly environment: EnvironmentPresenterPort;
  readonly createSourceController: (
    signal: AbortSignal
  ) => Promise<DsSourceController>;
  readonly requestFrame?: (callback: FrameRequestCallback) => number;
  readonly cancelFrame?: (handle: number) => void;
}

export interface ValidationContextCoordinator {
  readonly ready: Promise<void>;
  sync(mode: ValidationContextMode): Promise<void>;
  dispose(): void;
}

const withoutSourceAnnouncement = (
  snapshot: DsSourceUiSnapshot
): DsSourceUiSnapshot => {
  const { announcement: _announcement, ...stable } = snapshot;
  return stable;
};

const withoutEnvironmentAnnouncement = (
  snapshot: EnvironmentUiSnapshot
): EnvironmentUiSnapshot => {
  const { announcement: _announcement, ...stable } = snapshot;
  return stable;
};

const loadingSourceSnapshot = (): DsSourceUiSnapshot => {
  const source: DsSourceSnapshot = {
    schemaVersion: 1,
    mode: 'build-readonly',
    revision: 0,
    phase: 'preparing',
    active: {
      kind: 'local',
      id: 'loading',
      label: 'Identificando origem…',
      packages: []
    },
    candidates: [],
    operation: {
      id: 'source-loading',
      phase: 'preparing',
      message: 'Identificando origem do Design System…',
      candidateId: 'loading'
    }
  };
  return Object.freeze({
    source: Object.freeze(source),
    selectedCandidateId: 'loading',
    busy: true,
    canApply: false,
    canRetry: false
  });
};

export const createValidationContextCoordinator = ({
  initialMode,
  environment,
  createSourceController,
  requestFrame = window.requestAnimationFrame.bind(window),
  cancelFrame = window.cancelAnimationFrame.bind(window)
}: ValidationContextCoordinatorOptions): ValidationContextCoordinator => {
  const lifecycle = new AbortController();
  let disposed = false;
  let mode = initialMode;
  let sourceController: DsSourceController | undefined;
  let latestSource = loadingSourceSnapshot();
  let latestEnvironment = environment.getSnapshot();
  let unsubscribeSource: (() => void) | undefined;
  let unsubscribeEnvironment: (() => void) | undefined;
  const pendingAnnouncements: ContextAnnouncement[] = [];

  const presenter: MountedValidationContextPresenter =
    mountValidationContextPresenter({
      source: latestSource,
      environment: latestEnvironment,
      onSelectSource: (candidateId) =>
        sourceController?.selectCandidate(candidateId),
      onApplySource: () => {
        void sourceController?.applySelection();
      },
      onRetrySource: () => {
        void sourceController?.retry();
      },
      onCommitEnvironment: (state, announcement) =>
        environment.commit(state, announcement),
      onEnvironmentValidationFailure: (message) =>
        environment.announce(message, 'failure')
    });
  presenter.setLoading(true);

  const broker = createContextAnnouncementBroker({
    getSurface: (surface) => presenter.getAnnouncementSurface(surface),
    requestFrame,
    cancelFrame,
    onDelivered: presenter.handleAnnouncement
  });

  const brokerSurface = (nextMode: ValidationContextMode) =>
    nextMode === 'page' ? 'dialog' : 'strip';
  broker.setActiveSurface(brokerSurface(mode));

  const publish = (event: ContextAnnouncement | undefined): void => {
    if (!event) {
      return;
    }
    if (!sourceController) {
      pendingAnnouncements.push(event);
      return;
    }
    broker.publish(event);
  };

  const handleSource = (snapshot: DsSourceUiSnapshot): void => {
    latestSource = snapshot;
    presenter.renderSource(withoutSourceAnnouncement(snapshot));
    publish(snapshot.announcement);
  };

  const handleEnvironment = (snapshot: EnvironmentUiSnapshot): void => {
    latestEnvironment = snapshot;
    presenter.renderEnvironment(withoutEnvironmentAnnouncement(snapshot));
    publish(snapshot.announcement);
  };

  const createSourceControllerAbortably = (): Promise<DsSourceController> =>
    new Promise((resolve, reject) => {
      let settled = false;
      const settle = (callback: () => void): void => {
        if (settled) {
          return;
        }
        settled = true;
        lifecycle.signal.removeEventListener('abort', onAbort);
        callback();
      };
      const onAbort = (): void =>
        settle(() =>
          reject(
            new DOMException(
              'Inicialização do contexto cancelada.',
              'AbortError'
            )
          )
        );
      lifecycle.signal.addEventListener('abort', onAbort, { once: true });
      Promise.resolve()
        .then(() => createSourceController(lifecycle.signal))
        .then(
          (controller) => {
            if (lifecycle.signal.aborted || disposed) {
              controller.dispose();
              return;
            }
            settle(() => resolve(controller));
          },
          (error: unknown) => settle(() => reject(error))
        );
    });

  const ready = (async (): Promise<void> => {
    const resolvedController = await createSourceControllerAbortably();
    if (disposed || lifecycle.signal.aborted) {
      resolvedController.dispose();
      return;
    }
    sourceController = resolvedController;
    latestSource = sourceController.getSnapshot();
    latestEnvironment = environment.getSnapshot();
    presenter.renderSource(withoutSourceAnnouncement(latestSource));
    presenter.renderEnvironment(
      withoutEnvironmentAnnouncement(latestEnvironment)
    );
    presenter.setLoading(false);
    unsubscribeSource = sourceController.subscribe(handleSource);
    unsubscribeEnvironment = environment.subscribe(handleEnvironment);
    pendingAnnouncements.splice(0).forEach((event) => broker.publish(event));
  })().catch((error) => {
    if (!disposed && !lifecycle.signal.aborted) {
      throw error;
    }
  });

  return {
    ready,
    sync: async (nextMode) => {
      if (disposed || nextMode === mode) {
        return;
      }
      mode = nextMode;
      broker.beginSurfaceTransition();
      broker.setActiveSurface(brokerSurface(mode));
      await ready;
    },
    dispose: () => {
      if (disposed) {
        return;
      }
      disposed = true;
      lifecycle.abort();
      unsubscribeSource?.();
      unsubscribeEnvironment?.();
      broker.dispose();
      presenter.dispose();
      sourceController?.dispose();
      pendingAnnouncements.length = 0;
    }
  };
};
