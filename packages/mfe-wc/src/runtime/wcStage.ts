import {
  buildSlotMarkup,
  KOBA_ENVIRONMENT_STATE_EVENT,
  KOBA_RUNTIME_ENVIRONMENT_APPLIED_EVENT,
  isRuntimeAvailable,
  normalizeEnvironmentState,
  parseEnvironmentState,
  withEnvironmentLocale,
  type CatalogComponent,
  type CompareState
} from '@koba/contract';

export type WcStageEventHandler = (eventName: string, detail: unknown) => void;

export interface WcStage {
  update(state: CompareState): void;
  dispose(): void;
}

const assignProperties = (
  host: HTMLElement,
  previousNames: ReadonlySet<string>,
  props: Readonly<Record<string, unknown>>
): Set<string> => {
  const nextNames = new Set(Object.keys(props));
  const propertyTarget = host as unknown as Record<string, unknown>;

  previousNames.forEach((name) => {
    if (!nextNames.has(name)) {
      propertyTarget[name] = undefined;
    }
  });
  Object.entries(props).forEach(([name, value]) => {
    propertyTarget[name] = value;
  });

  return nextNames;
};

export const createWcStage = (
  container: HTMLElement,
  component: CatalogComponent,
  initialState: CompareState,
  onEvent: WcStageEventHandler
): WcStage => {
  if (!isRuntimeAvailable(component, 'wc')) {
    const missing = document.createElement('p');
    missing.className = 'koba-wc-stage__missing';
    missing.setAttribute('role', 'status');
    missing.textContent = `${component.tag} não possui entrypoint executável em @gol-smiles/tangerina-web-core nesta origem do DS.`;
    container.replaceChildren(missing);
    return {
      update: () => undefined,
      dispose: () => {
        if (missing.parentElement === container) {
          missing.remove();
        }
      }
    };
  }

  const host = document.createElement(component.tag);
  let assignedPropertyNames = new Set<string>();
  let currentState = initialState;
  let environment = parseEnvironmentState(window.location.search);

  const eventListeners = component.events.map(({ event: eventName }) => {
    const listener: EventListener = (event) => {
      const detail = event instanceof CustomEvent ? event.detail : undefined;
      onEvent(eventName, detail);
    };
    host.addEventListener(eventName, listener);
    return { eventName, listener };
  });

  const applyEnvironment = (): void => {
    host.lang = environment.locale;
    host.dataset.kobaLocale = environment.locale;
    assignedPropertyNames = assignProperties(
      host,
      assignedPropertyNames,
      withEnvironmentLocale(component, currentState.props, environment.locale)
    );
    window.dispatchEvent(
      new CustomEvent(KOBA_RUNTIME_ENVIRONMENT_APPLIED_EVENT, {
        detail: { runtime: 'wc', locale: environment.locale }
      })
    );
  };

  const renderState = (): void => {
    host.innerHTML = buildSlotMarkup(component, currentState.slots);
    applyEnvironment();
  };

  const update = (state: CompareState): void => {
    if (state.componentKey !== component.key) {
      return;
    }
    currentState = state;
    renderState();
  };

  const onEnvironmentChange = (event: Event): void => {
    environment = normalizeEnvironmentState(
      (event as CustomEvent<unknown>).detail,
      environment
    );
    applyEnvironment();
  };

  window.addEventListener(
    KOBA_ENVIRONMENT_STATE_EVENT,
    onEnvironmentChange
  );

  update(initialState);
  container.replaceChildren(host);

  return {
    update,
    dispose: () => {
      window.removeEventListener(
        KOBA_ENVIRONMENT_STATE_EVENT,
        onEnvironmentChange
      );
      eventListeners.forEach(({ eventName, listener }) => {
        host.removeEventListener(eventName, listener);
      });
      if (host.parentElement === container) {
        host.remove();
      }
    }
  };
};
