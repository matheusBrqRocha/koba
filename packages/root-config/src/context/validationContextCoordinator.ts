import type { ManifestSummary } from '@koba/contract';
import {
  mountEnvironmentBar,
  type MountedEnvironmentBar
} from '../environment/environmentBar';
import type {
  EnvironmentPresenterPort,
  EnvironmentUiSnapshot
} from '../environment/environmentController';
import {
  mountDsSourceBar,
  mountDsSourceLoadingBar,
  type MountedDsSourceBar
} from '../status/dsSourceBar';
import type {
  DsSourceController,
  DsSourceSnapshot,
  DsSourceUiSnapshot
} from '../status/dsSourceTypes';
import { createContextAnnouncementBroker } from './contextAnnouncementBroker';
import type {
  ContextAnnouncement,
  ContextAnnouncementSurface
} from './contextTypes';
import {
  mountValidationContextPresenter,
  type MountedValidationContextPresenter
} from './validationContextPresenter';

export type ValidationContextMode = 'full' | 'compact';

interface ValidationContextCoordinatorOptions {
  readonly initialMode: ValidationContextMode;
  readonly environment: EnvironmentPresenterPort;
  readonly createSourceController: (
    signal: AbortSignal
  ) => Promise<DsSourceController>;
  readonly manifestSummary?: ManifestSummary;
  readonly getManifestSummary?: () => ManifestSummary | undefined;
  readonly requestFrame?: (callback: FrameRequestCallback) => number;
  readonly cancelFrame?: (handle: number) => void;
}

export interface ValidationContextCoordinator {
  readonly ready: Promise<void>;
  sync(mode: ValidationContextMode): Promise<void>;
  dispose(): void;
}

interface PresenterAdapter {
  readonly mode: ValidationContextMode;
  renderSource(snapshot: DsSourceUiSnapshot): void;
  renderEnvironment(snapshot: EnvironmentUiSnapshot): void;
  handleAnnouncement(
    event: ContextAnnouncement,
    surface: 'strip' | 'dialog'
  ): void;
  getAnnouncementSurface(
    surface: 'strip' | 'dialog',
    producer: ContextAnnouncement['producer']
  ): ContextAnnouncementSurface | null;
  contains(node: Node | null): boolean;
  focusFallback(): void;
  close(options?: { readonly restoreFocus?: boolean }): void;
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
      label: 'Identificando origem',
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
  manifestSummary,
  getManifestSummary,
  requestFrame = window.requestAnimationFrame.bind(window),
  cancelFrame = window.cancelAnimationFrame.bind(window)
}: ValidationContextCoordinatorOptions): ValidationContextCoordinator => {
  const lifecycle = new AbortController();
  let desiredMode = initialMode;
  let routeRevision = 0;
  let initialized = false;
  let disposed = false;
  let transitioning = true;
  let sourceController: DsSourceController | undefined;
  let latestSource: DsSourceUiSnapshot = loadingSourceSnapshot();
  let latestEnvironment = environment.getSnapshot();
  let activePresenter: PresenterAdapter | undefined;
  let unsubscribeSource: (() => void) | undefined;
  let unsubscribeEnvironment: (() => void) | undefined;
  let transitionQueue = Promise.resolve();
  let loadingSourceBar: ReturnType<typeof mountDsSourceLoadingBar> | undefined;
  let pendingFocusRecovery = false;
  const pendingAnnouncements: ContextAnnouncement[] = [];

  const broker = createContextAnnouncementBroker({
    getSurface: (surface, producer) =>
      activePresenter?.getAnnouncementSurface(surface, producer) ?? null,
    requestFrame,
    cancelFrame,
    onDelivered: (event, surface) =>
      activePresenter?.handleAnnouncement(event, surface)
  });

  const renderQueuedAnnouncement = (event: ContextAnnouncement): void => {
    if (!activePresenter) {
      return;
    }
    broker.publish(event);
  };

  const handleSource = (snapshot: DsSourceUiSnapshot): void => {
    latestSource = snapshot;
    if (!activePresenter || transitioning) {
      if (snapshot.announcement) {
        pendingAnnouncements.push(snapshot.announcement);
      }
      return;
    }
    activePresenter.renderSource(withoutSourceAnnouncement(snapshot));
    if (snapshot.announcement) {
      renderQueuedAnnouncement(snapshot.announcement);
    }
  };

  const handleEnvironment = (snapshot: EnvironmentUiSnapshot): void => {
    latestEnvironment = snapshot;
    if (!activePresenter || transitioning) {
      if (snapshot.announcement) {
        pendingAnnouncements.push(snapshot.announcement);
      }
      return;
    }
    activePresenter.renderEnvironment(withoutEnvironmentAnnouncement(snapshot));
    if (snapshot.announcement) {
      renderQueuedAnnouncement(snapshot.announcement);
    }
  };

  const mountFullPresenter = async (): Promise<PresenterAdapter> => {
    const sourceBar = await mountDsSourceBar({
      controller: sourceController!,
      managed: true,
      manifestSummary: getManifestSummary?.() ?? manifestSummary,
      requestFrame,
      cancelFrame
    });
    let environmentBar: MountedEnvironmentBar;
    environmentBar = mountEnvironmentBar({
      getState: () => latestEnvironment.state,
      getAvailability: () => latestEnvironment.availability,
      onChange: (state, announcement) =>
        environment.commit(state, announcement),
      onValidationFailure: (message) =>
        environment.announce(message, 'failure'),
      onSurfaceTransitionStart: () => broker.beginSurfaceTransition(),
      onSurfaceChange: (surface) => broker.setActiveSurface(surface)
    });
    environmentBar.setScenarioMode(latestEnvironment.scenarioMode);

    const adapter: PresenterAdapter = {
      mode: 'full',
      renderSource: (snapshot) => sourceBar.render(snapshot),
      renderEnvironment: (snapshot) => {
        environmentBar.setScenarioMode(snapshot.scenarioMode);
        environmentBar.refresh();
      },
      handleAnnouncement: (event, surface) => {
        if (event.producer === 'source' && surface === 'strip') {
          sourceBar.handleAnnouncement(event);
        }
      },
      getAnnouncementSurface: (surface, producer) =>
        surface === 'dialog'
          ? environmentBar.getAnnouncementSurface('dialog')
          : producer === 'source'
          ? sourceBar.getAnnouncementSurface()
          : environmentBar.getAnnouncementSurface('strip'),
      contains: (node) =>
        Boolean(
          node &&
            (document.getElementById('koba-ds-source')?.contains(node) ||
              document.getElementById('koba-environment')?.contains(node))
        ),
      focusFallback: () =>
        document.querySelector<HTMLElement>('#koba-main-content h1')?.focus(),
      close: environmentBar.close,
      dispose: () => {
        sourceBar.dispose();
        environmentBar.dispose();
      }
    };
    adapter.renderSource(withoutSourceAnnouncement(latestSource!));
    adapter.renderEnvironment(
      withoutEnvironmentAnnouncement(latestEnvironment)
    );
    return adapter;
  };

  const mountCompactPresenter = (): PresenterAdapter => {
    const compact: MountedValidationContextPresenter =
      mountValidationContextPresenter({
        source: withoutSourceAnnouncement(latestSource!),
        environment: withoutEnvironmentAnnouncement(latestEnvironment),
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
        onSurfaceTransitionStart: () => broker.beginSurfaceTransition(),
        onSurfaceChange: (surface) => broker.setActiveSurface(surface)
      });
    return {
      mode: 'compact',
      renderSource: compact.renderSource,
      renderEnvironment: compact.renderEnvironment,
      handleAnnouncement: compact.handleAnnouncement,
      getAnnouncementSurface: (surface) =>
        compact.getAnnouncementSurface(surface),
      contains: (node) =>
        Boolean(
          node &&
            document
              .getElementById('koba-validation-context')
              ?.contains(node)
        ),
      focusFallback: () =>
        document
          .querySelector<HTMLElement>('[data-context-open]')
          ?.focus(),
      close: compact.close,
      dispose: compact.dispose
    };
  };

  const setCompactLoadingState = (loading: boolean): void => {
    const root = document.getElementById('koba-validation-context');
    if (loading) {
      root?.setAttribute('aria-busy', 'true');
    } else {
      root?.removeAttribute('aria-busy');
    }
  };

  const performSync = async (revision: number): Promise<void> => {
    if (
      disposed ||
      !initialized ||
      activePresenter?.mode === desiredMode
    ) {
      return;
    }
    transitioning = true;
    const focusedNode = document.activeElement;
    const focusWasInside = activePresenter?.contains(focusedNode) ?? false;
    pendingFocusRecovery ||= focusWasInside;
    activePresenter?.close({ restoreFocus: false });
    broker.beginSurfaceTransition();
    activePresenter?.dispose();
    activePresenter = undefined;

    const candidate =
      desiredMode === 'compact'
        ? mountCompactPresenter()
        : await mountFullPresenter();
    if (disposed || revision !== routeRevision) {
      candidate.close({ restoreFocus: false });
      candidate.dispose();
      return;
    }

    activePresenter = candidate;
    broker.setActiveSurface('strip');
    transitioning = false;
    pendingAnnouncements.splice(0).forEach(renderQueuedAnnouncement);
    if (pendingFocusRecovery) {
      activePresenter.focusFallback();
      pendingFocusRecovery = false;
    }
  };

  const scheduleSync = (): Promise<void> => {
    const revision = routeRevision;
    transitionQueue = transitionQueue.then(() => performSync(revision));
    return transitionQueue;
  };

  const mountLoadingMode = (mode: ValidationContextMode): void => {
    activePresenter?.close({ restoreFocus: false });
    broker.beginSurfaceTransition();
    activePresenter?.dispose();
    activePresenter = undefined;
    loadingSourceBar?.dispose();
    loadingSourceBar = undefined;
    if (mode === 'full') {
      loadingSourceBar = mountDsSourceLoadingBar();
    } else {
      activePresenter = mountCompactPresenter();
      setCompactLoadingState(true);
      broker.setActiveSurface('strip');
    }
    transitioning = false;
  };

  mountLoadingMode(initialMode);

  const createSourceControllerAbortably = (): Promise<DsSourceController> =>
    new Promise((resolve, reject) => {
      let settled = false;
      const settle = (
        next: () => void
      ): void => {
        if (settled) {
          return;
        }
        settled = true;
        lifecycle.signal.removeEventListener('abort', handleAbort);
        next();
      };
      const handleAbort = (): void => {
        settle(() =>
          reject(
            new DOMException(
              'Inicialização do contexto cancelada.',
              'AbortError'
            )
          )
        );
      };
      lifecycle.signal.addEventListener('abort', handleAbort, { once: true });
      if (lifecycle.signal.aborted) {
        handleAbort();
        return;
      }
      Promise.resolve()
        .then(() => {
          if (lifecycle.signal.aborted) {
            throw new DOMException(
              'Inicialização do contexto cancelada.',
              'AbortError'
            );
          }
          return createSourceController(lifecycle.signal);
        })
        .then(
          (controller) => {
            if (settled || lifecycle.signal.aborted) {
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
    const compactPresenter =
      desiredMode === 'compact' && activePresenter?.mode === 'compact';
    if (!compactPresenter) {
      activePresenter?.close({ restoreFocus: false });
      broker.beginSurfaceTransition();
      activePresenter?.dispose();
      activePresenter = undefined;
      loadingSourceBar?.dispose();
      loadingSourceBar = undefined;
    } else {
      activePresenter!.renderSource(withoutSourceAnnouncement(latestSource));
      activePresenter!.renderEnvironment(
        withoutEnvironmentAnnouncement(latestEnvironment)
      );
      setCompactLoadingState(false);
    }
    unsubscribeSource = sourceController.subscribe(handleSource);
    unsubscribeEnvironment = environment.subscribe(handleEnvironment);
    initialized = true;
    transitioning = !compactPresenter;
    await scheduleSync();
  })().catch((error) => {
    if (!disposed && !lifecycle.signal.aborted) {
      throw error;
    }
  });

  return {
    ready,
    sync: async (mode) => {
      desiredMode = mode;
      routeRevision += 1;
      if (!initialized) {
        if (
          (mode === 'full' && !loadingSourceBar) ||
          (mode === 'compact' && activePresenter?.mode !== 'compact')
        ) {
          mountLoadingMode(mode);
        }
      }
      await ready;
      if (!disposed) {
        await scheduleSync();
      }
    },
    dispose: () => {
      if (disposed) {
        return;
      }
      disposed = true;
      lifecycle.abort();
      loadingSourceBar?.dispose();
      loadingSourceBar = undefined;
      unsubscribeSource?.();
      unsubscribeEnvironment?.();
      activePresenter?.close({ restoreFocus: false });
      activePresenter?.dispose();
      activePresenter = undefined;
      broker.dispose();
      sourceController?.dispose();
      pendingAnnouncements.length = 0;
    }
  };
};
