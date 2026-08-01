import {
  KOBA_ENVIRONMENT_QUERY_PARAM,
  defaultEnvironmentState,
  normalizeEnvironmentState,
  parseEnvironmentState,
  serializeEnvironmentState,
  type CatalogComponent,
  type EnvironmentState,
  type KobaRuntime
} from '@koba/contract';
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

let currentState = parseEnvironmentState(window.location.search);
let currentCatalog: readonly CatalogComponent[] = [];
let availability: EnvironmentAvailability = runtimeAvailability();
let mountedBar: MountedEnvironmentBar | undefined;
let disposeGridObserver: (() => void) | undefined;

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
  applyEnvironmentState(currentState);
  availability = resolveAvailability();
  mountedBar?.refresh();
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
      mountedBar?.announce(announce);
    }
  }
  if (writeUrl) {
    scheduleUrlParamWrite(
      KOBA_ENVIRONMENT_QUERY_PARAM,
      serializeEnvironmentState(currentState)
    );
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
  currentState = initialState
    ? normalizeEnvironmentState(initialState)
    : parseEnvironmentState(window.location.search);
  // Antes do fetch do manifesto e do start do Single-SPA, evitando flash de tema.
  applyEnvironmentState(currentState, { announce: false });
};

export const mountEnvironmentController = (
  catalog: readonly CatalogComponent[],
  { renderBar = true }: { readonly renderBar?: boolean } = {}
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
    const restoredState = parseEnvironmentState(window.location.search);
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
    mountedBar?.announce(
      `A seleção foi ajustada para uma runtime disponível: ${firstAvailableRuntime}.`
    );
  }
  mountedBar?.refresh();
};

export const setScenarioEnvironmentContext = (
  context: ScenarioEnvironmentContext | undefined
): void => {
  scenarioContext = context;
  availability = resolveAvailability();
  mountedBar?.setScenarioMode(context !== undefined);
  mountedBar?.refresh();
};

export const announceEnvironmentStatus = (message: string): void => {
  mountedBar?.announce(message);
};
