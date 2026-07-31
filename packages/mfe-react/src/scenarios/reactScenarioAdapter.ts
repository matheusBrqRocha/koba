import {
  KOBA_SCENARIO_COMPONENT_EVENT,
  KOBA_SCENARIO_EXECUTION_REQUEST_EVENT,
  KOBA_SCENARIO_READY_EVENT,
  KOBA_SCENARIO_SETTLED_EVENT,
  completeScenarioExecution,
  createScenarioExecutionState,
  disposeScenarioExecution,
  failScenarioExecution,
  matchesScenarioExecutionLedger,
  scenarioExecutionLedger,
  startScenarioExecution,
  verifyScenarioExecutionRequest,
  type ScenarioEventDetail,
  type ScenarioExecutionLedger,
  type ScenarioExecutionSignal,
  type ScenarioExecutionState,
  type ScenarioExecutionTransition
} from '@koba/contract';
import {
  createReactScenarioTree,
  resolveReactScenarioExport,
  type ReactScenarioFocusSnapshot,
  type ReactScenarioComponentResolver,
  type ReactScenarioTree
} from './reactScenarioRenderer';

export interface ReactScenarioAdapterOptions {
  readonly eventTarget?: EventTarget;
  readonly resolveComponent?: ReactScenarioComponentResolver;
}

export interface ReactScenarioApplicationOptions
  extends ReactScenarioAdapterOptions {
  readonly requestTarget?: EventTarget;
}

export interface ReactScenarioAdapter {
  mount(request: unknown): Promise<void>;
  update(request: unknown): Promise<void>;
  retry(request: unknown): Promise<void>;
  dispose(): void;
  getState(): ScenarioExecutionState;
}

export interface ReactScenarioApplication {
  readonly ready: Promise<void>;
  retry(request: unknown): Promise<void>;
  dispose(): void;
  getState(): ScenarioExecutionState;
}

interface OwnedExecutionValue {
  readonly value: unknown;
  readonly ledger: ScenarioExecutionLedger | null;
  readonly verified: boolean;
}

const dispatchSignal = (
  target: EventTarget,
  signal: ScenarioExecutionSignal
): void => {
  target.dispatchEvent(
    new CustomEvent(
      signal.type === 'ready'
        ? KOBA_SCENARIO_READY_EVENT
        : KOBA_SCENARIO_SETTLED_EVENT,
      { detail: signal.detail }
    )
  );
};

const dispatchScenarioEvent = (
  target: EventTarget,
  detail: ScenarioEventDetail
): void => {
  target.dispatchEvent(
    new CustomEvent(KOBA_SCENARIO_COMPONENT_EVENT, {
      detail: Object.freeze({ ...detail })
    })
  );
};

export const createReactScenarioAdapter = (
  container: HTMLElement,
  options: ReactScenarioAdapterOptions = {}
): ReactScenarioAdapter => {
  const eventTarget = options.eventTarget ?? window;
  const resolveComponent =
    options.resolveComponent ?? resolveReactScenarioExport;
  let state = createScenarioExecutionState();
  let tree: ReactScenarioTree | null = null;
  let executing = false;
  let renderingTree = false;
  let executionEpoch = 0;
  let supersessionFocusSnapshot: ReactScenarioFocusSnapshot | null = null;
  const queuedExecutions: Array<{
    readonly transition: ScenarioExecutionTransition;
    readonly owned: OwnedExecutionValue;
    readonly resolve: () => void;
  }> = [];
  const quiescenceWaiters = new Set<() => void>();
  let queuedDrain = false;

  const resolveQuiescence = (): void => {
    if (executing || queuedDrain || queuedExecutions.length > 0) {
      return;
    }
    [...quiescenceWaiters].forEach((resolve) => resolve());
    quiescenceWaiters.clear();
  };

  const waitForQuiescence = (): Promise<void> => {
    if (!executing && !queuedDrain && queuedExecutions.length === 0) {
      return Promise.resolve();
    }
    return new Promise((resolve) => quiescenceWaiters.add(resolve));
  };

  const dispatchSignals = (
    signals: readonly ScenarioExecutionSignal[]
  ): void => {
    for (const signal of signals) {
      if (state.status === 'disposed') {
        return;
      }
      dispatchSignal(eventTarget, signal);
    }
  };

  const ownExecutionValue = (value: unknown): OwnedExecutionValue => {
    const verification = verifyScenarioExecutionRequest(value);
    if (verification.status === 'verified') {
      return {
        value: verification.request,
        ledger: scenarioExecutionLedger(verification.request),
        verified: true
      };
    }
    return {
      value: Object.freeze(
        verification.ledger ? { ...verification.ledger } : {}
      ),
      ledger: verification.ledger ?? null,
      verified: false
    };
  };

  const isDisposed = (): boolean => state.status === 'disposed';

  const sameScenarioApplication = (
    left: ScenarioExecutionLedger,
    right: ScenarioExecutionLedger
  ): boolean =>
    left.sessionId === right.sessionId &&
    left.scenarioKey === right.scenarioKey &&
    left.runtime === right.runtime;

  const queuedNewerThan = (ledger: ScenarioExecutionLedger): boolean =>
    queuedExecutions.some(
      ({ owned }) =>
        owned.verified &&
        owned.ledger !== null &&
        sameScenarioApplication(owned.ledger, ledger) &&
        owned.ledger.revision > ledger.revision
    );

  const dispatchCommittedScenarioEvent = (
    detail: ScenarioEventDetail
  ): void => {
    if (
      state.status !== 'active' ||
      !matchesScenarioExecutionLedger(
        detail,
        scenarioExecutionLedger(state.committed)
      )
    ) {
      return;
    }
    dispatchScenarioEvent(eventTarget, detail);
  };

  const clearTrees = (
    candidateTree: ReactScenarioTree | null = null,
    nextFocusSnapshot: ReactScenarioFocusSnapshot | null = null
  ): void => {
    candidateTree?.dispose();
    if (tree && tree !== candidateTree) {
      tree.dispose();
    }
    tree = null;
    supersessionFocusSnapshot = nextFocusSnapshot;
    container.replaceChildren();
  };

  const discardSupersededTree = (
    candidateTree: ReactScenarioTree | null = null,
    candidateAttached = false
  ): void => {
    const visibleTree = candidateAttached ? candidateTree : tree;
    const focusSnapshot =
      visibleTree?.captureFocus() ?? supersessionFocusSnapshot;
    clearTrees(candidateTree, focusSnapshot);
  };

  const restoreFocusIfUnclaimed = (
    targetTree: ReactScenarioTree,
    snapshot: ReactScenarioFocusSnapshot | null
  ): void => {
    if (!snapshot) {
      return;
    }
    const document = container.ownerDocument;
    if (document.defaultView?.frameElement && !document.hasFocus()) {
      return;
    }
    const active = document.activeElement;
    if (
      active === null ||
      active === document.body ||
      active === document.documentElement ||
      container.contains(active)
    ) {
      targetTree.restoreFocus(snapshot);
    }
  };

  const restoreSupersessionFocus = (): void => {
    if (!supersessionFocusSnapshot || !tree) {
      return;
    }
    restoreFocusIfUnclaimed(tree, supersessionFocusSnapshot);
    supersessionFocusSnapshot = null;
  };

  const executeNow = async (
    transition: ScenarioExecutionTransition,
    value: unknown
  ): Promise<void> => {
    const started = startScenarioExecution(state, transition, value, {
      runtime: 'react'
    });
    if (started.status === 'ignored') {
      return;
    }
    if (started.status === 'rejected') {
      if (started.signal) {
        dispatchSignal(eventTarget, started.signal);
      }
      return;
    }

    state = started.state;
    if (queuedNewerThan(started.state.latest)) {
      return;
    }
    const executionToken = executionEpoch;
    const preRenderFocusSnapshot =
      tree && started.state.committed ? tree.captureFocus() : null;
    let candidateTree: ReactScenarioTree | null = null;
    let candidateAttached = false;
    try {
      if (tree && started.state.committed) {
        renderingTree = true;
        try {
          tree.applyRequest(started.request);
        } finally {
          renderingTree = false;
        }
      } else {
        candidateTree = createReactScenarioTree(
          container,
          started.request,
          (detail) => dispatchCommittedScenarioEvent(detail),
          resolveComponent
        );
      }

      if (state !== started.state || executionToken !== executionEpoch) {
        discardSupersededTree(candidateTree, candidateAttached);
        candidateTree = null;
        return;
      }

      if (candidateTree) {
        renderingTree = true;
        try {
          candidateTree.attach();
        } finally {
          renderingTree = false;
        }
        candidateAttached = true;
        if (state !== started.state || executionToken !== executionEpoch) {
          discardSupersededTree(candidateTree, candidateAttached);
          candidateTree = null;
          return;
        }
        tree?.dispose();
        tree = candidateTree;
        candidateTree = null;
        candidateAttached = false;
      }

      if (state !== started.state || executionToken !== executionEpoch) {
        discardSupersededTree();
        return;
      }

      await tree?.settle();
      if (state !== started.state || executionToken !== executionEpoch) {
        discardSupersededTree();
        return;
      }

      restoreSupersessionFocus();
      if (state !== started.state || executionToken !== executionEpoch) {
        discardSupersededTree();
        return;
      }

      const completed = completeScenarioExecution(
        state,
        scenarioExecutionLedger(started.request)
      );
      if (completed.status !== 'completed') {
        throw new TypeError('Scenario execution was superseded before commit.');
      }
      state = completed.state;
      dispatchSignals(completed.signals);
    } catch {
      if (isDisposed()) {
        clearTrees(candidateTree);
        return;
      }
      candidateTree?.dispose();
      if (executionToken !== executionEpoch) {
        discardSupersededTree();
        return;
      }
      const recoveryFocusSnapshot =
        tree?.captureFocus() ??
        preRenderFocusSnapshot ??
        supersessionFocusSnapshot;
      supersessionFocusSnapshot = null;
      if (started.state.committed) {
        try {
          const restoredTree = createReactScenarioTree(
            container,
            started.state.committed,
            (detail) => dispatchCommittedScenarioEvent(detail),
            resolveComponent
          );
          tree?.dispose();
          tree = null;
          container.replaceChildren();
          tree = restoredTree;
          renderingTree = true;
          try {
            restoredTree.attach();
          } finally {
            renderingTree = false;
          }
          if (
            isDisposed()
          ) {
            clearTrees(restoredTree);
            return;
          }
          if (
            state !== started.state ||
            executionToken !== executionEpoch
          ) {
            clearTrees(restoredTree, recoveryFocusSnapshot);
            return;
          }
          await restoredTree.settle();
          if (
            isDisposed()
          ) {
            clearTrees(restoredTree);
            return;
          }
          if (
            state !== started.state ||
            executionToken !== executionEpoch
          ) {
            clearTrees(restoredTree, recoveryFocusSnapshot);
            return;
          }
          restoreFocusIfUnclaimed(restoredTree, recoveryFocusSnapshot);
        } catch {
          clearTrees(null, isDisposed() ? null : recoveryFocusSnapshot);
        }
      } else {
        tree?.dispose();
        tree = null;
        container.replaceChildren();
      }
      if (isDisposed()) {
        return;
      }
      if (executionToken !== executionEpoch) {
        return;
      }
      const failed = failScenarioExecution(
        state,
        scenarioExecutionLedger(started.request),
        started.state.committed
          ? 'ENVIRONMENT_UPDATE_FAILURE'
          : 'RENDERER_FAILURE'
      );
      if (failed.status === 'failed') {
        state = failed.state;
        dispatchSignals(failed.signals);
      }
    }
  };

  const scheduleQueuedExecution = (): void => {
    if (queuedDrain) {
      return;
    }
    queuedDrain = true;
    queueMicrotask(() => {
      queuedDrain = false;
      if (executing) {
        return;
      }
      const queued = queuedExecutions.shift();
      if (queued && state.status !== 'disposed') {
        void execute(queued.transition, queued.owned.value).then(
          queued.resolve,
          queued.resolve
        );
      } else {
        queued?.resolve();
      }
      resolveQuiescence();
    });
  };

  const execute = (
    transition: ScenarioExecutionTransition,
    value: unknown
  ): Promise<void> => {
    if (executing) {
      const owned = ownExecutionValue(value);
      const preflight = startScenarioExecution(
        state,
        transition,
        owned.value,
        { runtime: 'react' }
      );
      if (preflight.status !== 'started') {
        if (preflight.status === 'rejected' && preflight.signal) {
          dispatchSignal(eventTarget, preflight.signal);
        }
        return Promise.resolve();
      }
      return new Promise((resolve) => {
        const latest = 'latest' in state ? state.latest : null;
        if (
          owned.verified &&
          owned.ledger &&
          latest &&
          sameScenarioApplication(owned.ledger, latest) &&
          owned.ledger.revision > latest.revision
        ) {
          executionEpoch += 1;
          tree?.cancelSettlement();
        }
        queuedExecutions.push({ transition, owned, resolve });
        scheduleQueuedExecution();
      });
    }
    executing = true;
    const execution = executeNow(transition, value).finally(() => {
      executing = false;
      if (state.status === 'disposed') {
        clearTrees();
      }
      if (queuedExecutions.length > 0) {
        scheduleQueuedExecution();
      }
      resolveQuiescence();
    });
    return execution.then(() => waitForQuiescence());
  };

  return {
    mount: (request) => execute('mount', request),
    update: (request) => execute('update', request),
    retry: (request) => execute('retry', request),
    dispose: () => {
      queuedExecutions.splice(0).forEach(({ resolve }) => resolve());
      state = disposeScenarioExecution();
      executionEpoch += 1;
      tree?.cancelSettlement();
      if (!renderingTree) {
        clearTrees();
      }
      resolveQuiescence();
    },
    getState: () => state
  };
};

export const mountReactScenarioApplication = (
  container: HTMLElement,
  initialRequest: unknown,
  options: ReactScenarioApplicationOptions = {}
): ReactScenarioApplication => {
  const requestTarget = options.requestTarget ?? window;
  const adapter = createReactScenarioAdapter(container, options);
  const onExecutionRequest = (event: Event): void => {
    const request = event instanceof CustomEvent ? event.detail : undefined;
    const currentState = adapter.getState();
    if (
      currentState.status === 'idle' ||
      (currentState.status === 'pending' && !currentState.committed)
    ) {
      adapter.mount(request);
    } else if (currentState.status === 'failed') {
      adapter.retry(request);
    } else {
      adapter.update(request);
    }
  };
  requestTarget.addEventListener(
    KOBA_SCENARIO_EXECUTION_REQUEST_EVENT,
    onExecutionRequest
  );
  const ready = adapter.mount(initialRequest);

  return {
    ready,
    retry: adapter.retry,
    dispose: () => {
      requestTarget.removeEventListener(
        KOBA_SCENARIO_EXECUTION_REQUEST_EVENT,
        onExecutionRequest
      );
      adapter.dispose();
    },
    getState: adapter.getState
  };
};
