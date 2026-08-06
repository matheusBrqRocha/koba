import {
  COMPARE_STATE_EVENT,
  defaultCompareState,
  effectiveKobaUrl,
  parseCompareState,
  type CatalogComponent,
  type CompareState
} from '@koba/contract';
import { mountWcRuntime, type WcRuntime } from './wcRuntime';

export interface WcApplication {
  dispose(): void;
}

type WcViewMode = 'standalone' | 'compare';

interface WcRouteContext {
  readonly componentKey: string;
  readonly mode: WcViewMode;
}

const getWcRouteContext = (pathname: string): WcRouteContext | null => {
  const segments = pathname.split('/').filter(Boolean);
  const componentKey = segments[1];
  if (!componentKey) {
    return null;
  }
  if (segments[0] === 'wc') {
    return { componentKey, mode: 'standalone' };
  }
  if (segments[0] === 'compare') {
    return { componentKey, mode: 'compare' };
  }
  return null;
};

export const mountWcApplication = (
  container: HTMLElement,
  catalog: readonly CatalogComponent[]
): WcApplication => {
  let activeRouteKey: string | null = null;
  let activeComponentKey: string | null = null;
  let runtime: WcRuntime | undefined;

  const disposeRuntime = (): void => {
    runtime?.dispose();
    runtime = undefined;
    activeRouteKey = null;
    activeComponentKey = null;
    container.replaceChildren();
  };

  const syncRoute = (): void => {
    const location = effectiveKobaUrl();
    const context = getWcRouteContext(location.pathname);
    const routeKey = context ? `${context.mode}:${context.componentKey}` : null;
    if (routeKey === activeRouteKey) {
      return;
    }

    disposeRuntime();
    if (!context) {
      return;
    }
    const component = catalog.find((entry) => entry.key === context.componentKey);
    if (!component) {
      return;
    }

    const initialState = parseCompareState(
      location.search,
      defaultCompareState(component)
    );
    runtime = mountWcRuntime(container, component, initialState, {
      variant: context.mode
    });
    activeRouteKey = routeKey;
    activeComponentKey = component.key;
  };

  const stateListener = (event: Event): void => {
    const state = (event as CustomEvent<CompareState>).detail;
    if (state?.componentKey === activeComponentKey) {
      runtime?.update(state);
    }
  };

  window.addEventListener(COMPARE_STATE_EVENT, stateListener);
  window.addEventListener('single-spa:routing-event', syncRoute);
  syncRoute();

  return {
    dispose: () => {
      window.removeEventListener(COMPARE_STATE_EVENT, stateListener);
      window.removeEventListener('single-spa:routing-event', syncRoute);
      disposeRuntime();
    }
  };
};
