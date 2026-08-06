import {
  KOBA_ENVIRONMENT_QUERY_PARAM,
  KOBA_CONTEXT_PATH,
  defaultEnvironmentState,
  effectiveKobaUrl,
  normalizeEnvironmentState,
  parseEnvironmentState,
  serializeEnvironmentState,
  type CatalogComponent,
  type EnvironmentState,
  type KobaRuntime
} from '@koba/contract';
import type { ContextAnnouncement } from '../context/contextTypes';
import {
  applyEnvironmentState,
  observeGridStages
} from './environmentAdapter';
import { mountEnvironmentBar, type MountedEnvironmentBar } from './environmentBar';
import {
  runtimeAvailability,
  scenarioEnvironmentAvailability,
  syncEnvironmentLayout,
  type EnvironmentAvailability
} from './environmentLayout';
import { scheduleUrlParamWrite } from '../state/urlStateCoordinator';
import { flushPendingUrlWrites } from '../state/urlStateCoordinator';

let currentState = parseEnvironmentState(effectiveKobaUrl().search);
let currentCatalog: readonly CatalogComponent[] = [];
let availability: EnvironmentAvailability = runtimeAvailability();
let mountedBar: MountedEnvironmentBar | undefined;
let disposeGridObserver: (() => void) | undefined;

export interface EnvironmentUiSnapshot {
  readonly state: EnvironmentState;
  readonly availability: EnvironmentAvailability;
  readonly scenarioMode: boolean;
  readonly announcement?: ContextAnnouncement;
}

export interface EnvironmentPresenterPort {
  getSnapshot(): EnvironmentUiSnapshot;
  subscribe(listener: (snapshot: EnvironmentUiSnapshot) => void): () => void;
  commit(next: EnvironmentState, announcement: string): void;
  announce(
    message: string,
    kind?: 'failure' | 'confirmation'
  ): void;
}

const presenterListeners = new Set<
  (snapshot: EnvironmentUiSnapshot) => void
>();
let presenterSequence = 0;
let presenterOperation = 0;
const pendingPresenterAnnouncements: ContextAnnouncement[] = [];

const cloneAndFreeze = <T>(value: T): T => {
  if (Array.isArray(value)) {
    return Object.freeze(value.map((item) => cloneAndFreeze(item))) as T;
  }
  if (value && typeof value === 'object') {
    return Object.freeze(
      Object.fromEntries(
        Object.entries(value).map(([key, item]) => [key, cloneAndFreeze(item)])
      )
    ) as T;
  }
  return value;
};

const environmentUiSnapshot = (
  announcement?: ContextAnnouncement
): EnvironmentUiSnapshot =>
  cloneAndFreeze({
    state: currentState,
    availability,
    scenarioMode: scenarioContext !== undefined,
    ...(announcement ? { announcement } : {})
  });

const emitPresenterSnapshot = (
  announcement?: ContextAnnouncement
): void => {
  if (announcement && presenterListeners.size === 0) {
    pendingPresenterAnnouncements.push(announcement);
    return;
  }
  const snapshot = environmentUiSnapshot(announcement);
  presenterListeners.forEach((listener) => listener(snapshot));
};

const environmentAnnouncement = (
  message: string,
  kind: 'success' | 'failure' | 'confirmation' = 'success'
): ContextAnnouncement => {
  presenterSequence += 1;
  presenterOperation += 1;
  const correlationId = `environment-${Date.now()}-${presenterOperation}`;
  return Object.freeze({
    eventId: `${correlationId}-${presenterSequence}`,
    correlationId,
    producer: 'environment',
    sequence: presenterSequence,
    kind,
    priority: kind === 'failure' ? 'assertive' : 'polite',
    message
  });
};

const publishEnvironmentStatus = (
  message: string,
  kind: 'success' | 'failure' | 'confirmation' = 'success'
): void => {
  emitPresenterSnapshot(environmentAnnouncement(message, kind));
  mountedBar?.announce(message);
};

export type ScenarioEnvironmentContext =
  | {
      readonly kind: 'catalog';
      readonly componentKeys: readonly string[];
    }
  | {
      readonly kind: 'terminal';
      readonly runtime: KobaRuntime;
      readonly componentKeys: readonly string[];
    }
  | {
      readonly kind: 'framed';
      readonly runtime: KobaRuntime;
      readonly componentKeys: readonly string[];
      readonly blocked: boolean;
      readonly prepareCommit: (
        environment: EnvironmentState,
        announcement: string
      ) => void;
    }
  | {
      readonly kind: 'executable';
      readonly runtime: KobaRuntime;
      readonly componentKeys: readonly string[];
      readonly executionViewport: 'fluid' | 'current';
      readonly prepareFramedCommit?: (
        environment: EnvironmentState,
        announcement: string
      ) => void;
      readonly requestCommit: (
        environment: EnvironmentState,
        announcement?: string
      ) => void;
    };

let scenarioContext: ScenarioEnvironmentContext | undefined;

const resolveAvailability = (): EnvironmentAvailability => {
  const layoutAvailability = syncEnvironmentLayout(currentState, currentCatalog);
  return scenarioContext
    ? scenarioEnvironmentAvailability(
        currentCatalog,
        scenarioContext.componentKeys,
        {
          blocked:
            scenarioContext.kind === 'terminal' ||
            (scenarioContext.kind === 'framed' && scenarioContext.blocked)
        }
      )
    : layoutAvailability;
};

const scenarioExecutionEnvironment = (
  state: EnvironmentState,
  runtime: KobaRuntime,
  viewport: 'fluid' | 'current'
): EnvironmentState => ({
  ...state,
  viewport: viewport === 'fluid' ? 'fluid' : state.viewport,
  runtimes: [runtime]
});

export const getCurrentEnvironmentState = (): EnvironmentState => currentState;
export const getParticipatingEnvironmentRuntimes = () =>
  scenarioContext
    ? scenarioContext.kind === 'catalog'
      ? []
      : [scenarioContext.runtime]
    : currentState.runtimes.filter((runtime) => availability[runtime].available);

const applyCurrentState = ({
  announce,
  writeUrl
}: {
  readonly announce?: string;
  readonly writeUrl: boolean;
}): void => {
  const contextAtStart = scenarioContext;
  let deferredToFrame = false;
  if (
    announce &&
    (contextAtStart?.kind === 'framed' ||
      contextAtStart?.kind === 'executable') &&
    currentState.viewport !== 'fluid'
  ) {
    if (contextAtStart.kind === 'framed') {
      contextAtStart.prepareCommit(currentState, announce);
      deferredToFrame = true;
    } else {
      if (contextAtStart.prepareFramedCommit) {
        contextAtStart.prepareFramedCommit(currentState, announce);
        deferredToFrame = true;
      }
    }
  }
  if (writeUrl) {
    scheduleUrlParamWrite(
      KOBA_ENVIRONMENT_QUERY_PARAM,
      serializeEnvironmentState(currentState)
    );
  }
  applyEnvironmentState(currentState);
  availability = resolveAvailability();
  mountedBar?.refresh();
  emitPresenterSnapshot();
  if (
    announce &&
    deferredToFrame &&
    (window.location.pathname === KOBA_CONTEXT_PATH ||
      window.location.pathname.startsWith(`${KOBA_CONTEXT_PATH}/`))
  ) {
    publishEnvironmentStatus(
      `${announce.replace(
        /^Ambiente do cenário atualizado:/,
        'Alteração preparada para o cenário:'
      )} A validação será sincronizada ao voltar.`,
      'confirmation'
    );
  }
  if (announce) {
    if (
      contextAtStart?.kind === 'executable' &&
      !(
        contextAtStart.executionViewport === 'fluid' &&
        currentState.viewport !== 'fluid'
      )
    ) {
      contextAtStart.requestCommit(
        scenarioExecutionEnvironment(
          currentState,
          contextAtStart.runtime,
          contextAtStart.executionViewport
        ),
        announce
      );
    } else if (
      !deferredToFrame &&
      (contextAtStart?.kind !== 'framed' ||
        currentState.viewport === 'fluid')
    ) {
      publishEnvironmentStatus(announce);
    }
  }
};

export const setEnvironmentState = (
  nextState: EnvironmentState,
  announcement?: string
): void => {
  const normalized = normalizeEnvironmentState(
    nextState,
    defaultEnvironmentState()
  );
  if (normalized.viewport !== currentState.viewport) {
    flushPendingUrlWrites();
  }
  currentState = normalized;
  applyCurrentState({ announce: announcement, writeUrl: true });
};

export const applyEnvironmentStateFromParent = (
  nextState: EnvironmentState
): void => {
  currentState = normalizeEnvironmentState(nextState, defaultEnvironmentState());
  applyCurrentState({ writeUrl: false });
};

export const commitScenarioEnvironmentFromParent = (): void => {
  if (scenarioContext?.kind !== 'executable') {
    return;
  }
  scenarioContext.requestCommit(
    scenarioExecutionEnvironment(
      currentState,
      scenarioContext.runtime,
      scenarioContext.executionViewport
    ),
    undefined
  );
};

export const initializeEnvironmentState = (
  initialState?: EnvironmentState
): void => {
  presenterSequence = 0;
  presenterOperation = 0;
  pendingPresenterAnnouncements.length = 0;
  currentState = initialState
    ? normalizeEnvironmentState(initialState)
    : parseEnvironmentState(effectiveKobaUrl().search);
  // Antes do fetch do manifesto e do start do Single-SPA, evitando flash de tema.
  applyEnvironmentState(currentState, { announce: false });
};

export const mountEnvironmentController = (
  catalog: readonly CatalogComponent[],
  { renderBar = false }: { readonly renderBar?: boolean } = {}
): (() => void) => {
  currentCatalog = catalog;
  availability = resolveAvailability();
  mountedBar?.dispose();
  mountedBar = renderBar
    ? mountEnvironmentBar({
        getState: getCurrentEnvironmentState,
        getAvailability: () => availability,
        onChange: setEnvironmentState
      })
    : undefined;
  mountedBar?.setScenarioMode(scenarioContext !== undefined);
  disposeGridObserver?.();
  disposeGridObserver = observeGridStages();

  const onPopState = (): void => {
    const restoredState = parseEnvironmentState(effectiveKobaUrl().search);
    if (
      serializeEnvironmentState(restoredState) ===
      serializeEnvironmentState(currentState)
    ) {
      return;
    }
    currentState = restoredState;
    applyCurrentState({
      announce: 'Ambiente restaurado a partir da navegação.',
      writeUrl: false
    });
  };
  window.addEventListener('popstate', onPopState);
  applyCurrentState({ writeUrl: false });
  syncEnvironmentContext(currentCatalog);

  return () => {
    window.removeEventListener('popstate', onPopState);
    disposeGridObserver?.();
    mountedBar?.dispose();
    mountedBar = undefined;
    scenarioContext = undefined;
  };
};

export const syncEnvironmentContext = (
  catalog: readonly CatalogComponent[] = currentCatalog
): void => {
  currentCatalog = catalog;
  availability = resolveAvailability();
  if (scenarioContext) {
    mountedBar?.setScenarioMode(true);
    mountedBar?.refresh();
    emitPresenterSnapshot();
    return;
  }
  const hasSelectedAvailableRuntime = currentState.runtimes.some(
    (runtime) => availability[runtime].available
  );
  const firstAvailableRuntime = (['wc', 'react', 'angular'] as const).find(
    (runtime) => availability[runtime].available
  );
  if (!hasSelectedAvailableRuntime && firstAvailableRuntime) {
    currentState = {
      ...currentState,
      runtimes: [firstAvailableRuntime]
    };
    applyEnvironmentState(currentState);
    availability = syncEnvironmentLayout(currentState, currentCatalog);
    scheduleUrlParamWrite(
      KOBA_ENVIRONMENT_QUERY_PARAM,
      serializeEnvironmentState(currentState)
    );
    publishEnvironmentStatus(
      `A seleção foi ajustada para uma runtime disponível: ${firstAvailableRuntime}.`
    );
  }
  mountedBar?.refresh();
  emitPresenterSnapshot();
};

export const setScenarioEnvironmentContext = (
  context: ScenarioEnvironmentContext | undefined
): void => {
  scenarioContext = context;
  availability = resolveAvailability();
  mountedBar?.setScenarioMode(context !== undefined);
  mountedBar?.refresh();
  emitPresenterSnapshot();
};

export const announceEnvironmentStatus = (
  message: string,
  kind: 'failure' | 'confirmation' = 'confirmation'
): void => {
  publishEnvironmentStatus(message, kind);
};

const environmentPresenterPort: EnvironmentPresenterPort = {
  getSnapshot: () => environmentUiSnapshot(),
  subscribe: (listener) => {
    presenterListeners.add(listener);
    const pending = pendingPresenterAnnouncements.splice(0);
    if (pending.length === 0) {
      listener(environmentUiSnapshot());
    } else {
      pending.forEach((announcement) =>
        listener(environmentUiSnapshot(announcement))
      );
    }
    return () => presenterListeners.delete(listener);
  },
  commit: (next, announcement) => setEnvironmentState(next, announcement),
  announce: announceEnvironmentStatus
};

export const getEnvironmentPresenterPort = (): EnvironmentPresenterPort =>
  environmentPresenterPort;
