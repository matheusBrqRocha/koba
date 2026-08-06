import type { ActivityFn } from 'single-spa';
import {
  KOBA_CONTEXT_PATH,
  KOBA_CONTEXT_STATE_VERSION,
  effectiveKobaUrl,
  isKobaContextPath,
  kobaContextReturnUrlFromState,
  sanitizeKobaContextReturnUrl
} from '@koba/contract';

export { KOBA_CONTEXT_PATH };
interface KobaContextEntry {
  readonly version: typeof KOBA_CONTEXT_STATE_VERSION;
  readonly returnUrl: string;
  readonly openerId?: string;
  readonly scrollX?: number;
  readonly scrollY?: number;
}

export interface KobaContextHistoryState {
  readonly kobaContext: KobaContextEntry;
}

interface RouteNode {
  readonly type?: string;
  activeWhen?: ActivityFn;
  readonly routes?: readonly RouteNode[];
}

interface RoutesConfigLike {
  readonly routes: readonly unknown[];
}

interface ContextRouteControllerOptions {
  readonly history?: History;
  readonly location?: Location;
  readonly document?: Document;
  readonly requestFrame?: (callback: FrameRequestCallback) => number;
  readonly cancelFrame?: (handle: number) => void;
  readonly readScroll?: () => readonly [x: number, y: number];
  readonly scrollTo?: (x: number, y: number) => void;
}

export interface ContextRouteSyncResult {
  readonly active: boolean;
  readonly entered: boolean;
  readonly exited: boolean;
  readonly returned: boolean;
  readonly returnUrl: string;
}

export interface ContextRouteController {
  readonly effectiveLocation: (actual?: Location) => Location;
  readonly getReturnUrl: () => string;
  readonly isActive: () => boolean;
  open(opener?: HTMLAnchorElement): void;
  sync(): ContextRouteSyncResult;
  dispose(): void;
}

const relativeHref = (url: URL): string =>
  `${url.pathname}${url.search}${url.hash}`;

export const isContextPath = (pathname: string): boolean =>
  isKobaContextPath(pathname);

export const sanitizeContextReturnUrl = (
  candidate: unknown,
  origin: string = window.location.origin
): string => sanitizeKobaContextReturnUrl(candidate, origin);

const contextEntry = (
  state: unknown,
  origin: string
): KobaContextEntry | undefined => {
  if (!state || typeof state !== 'object') {
    return undefined;
  }
  const entry = (state as Partial<KobaContextHistoryState>).kobaContext;
  if (
    !entry ||
    entry.version !== KOBA_CONTEXT_STATE_VERSION ||
    typeof entry.returnUrl !== 'string'
  ) {
    return undefined;
  }
  return {
    version: KOBA_CONTEXT_STATE_VERSION,
    returnUrl: sanitizeContextReturnUrl(entry.returnUrl, origin),
    ...(typeof entry.openerId === 'string' && entry.openerId
      ? { openerId: entry.openerId }
      : {}),
    ...(typeof entry.scrollX === 'number' ? { scrollX: entry.scrollX } : {}),
    ...(typeof entry.scrollY === 'number' ? { scrollY: entry.scrollY } : {})
  };
};

export const contextReturnUrlFromState = (
  state: unknown,
  origin: string = window.location.origin
): string => kobaContextReturnUrlFromState(state, origin);

export const withContextReturnUrl = (
  state: unknown,
  returnUrl: string,
  origin: string = window.location.origin,
  openerId?: string,
  scroll?: readonly [x: number, y: number]
): Record<string, unknown> => {
  const existing = contextEntry(state, origin);
  return {
    ...(state && typeof state === 'object'
      ? (state as Record<string, unknown>)
      : {}),
    kobaContext: {
      ...existing,
      version: KOBA_CONTEXT_STATE_VERSION,
      returnUrl: sanitizeContextReturnUrl(returnUrl, origin),
      ...(openerId ? { openerId } : {}),
      ...(scroll ? { scrollX: scroll[0], scrollY: scroll[1] } : {})
    }
  };
};

export const projectContextLocation = (
  actual: Location,
  state: unknown = history.state
): Location => {
  if (!isContextPath(actual.pathname)) {
    return actual;
  }
  const projectedUrl = effectiveKobaUrl(actual, state);
  return {
    ancestorOrigins: actual.ancestorOrigins,
    href: projectedUrl.href,
    origin: projectedUrl.origin,
    protocol: projectedUrl.protocol,
    host: projectedUrl.host,
    hostname: projectedUrl.hostname,
    port: projectedUrl.port,
    pathname: projectedUrl.pathname,
    search: projectedUrl.search,
    hash: projectedUrl.hash,
    assign: actual.assign.bind(actual),
    reload: actual.reload.bind(actual),
    replace: actual.replace.bind(actual),
    toString: () => projectedUrl.href
  } as Location;
};

export const retainActivityOnContext = (
  activity: ActivityFn,
  getEffectiveLocation: (location: Location) => Location
): ActivityFn => (location) => activity(getEffectiveLocation(location));

export const retainLayoutRoutesOnContext = (
  config: RoutesConfigLike,
  getEffectiveLocation: (location: Location) => Location
): void => {
  const visit = (nodes: readonly unknown[]): void => {
    nodes.forEach((candidate) => {
      if (!candidate || typeof candidate !== 'object') {
        return;
      }
      const node = candidate as RouteNode;
      if (typeof node.activeWhen === 'function') {
        node.activeWhen = retainActivityOnContext(
          node.activeWhen,
          getEffectiveLocation
        );
      }
      if (node.routes) {
        visit(node.routes);
      }
    });
  };
  visit(config.routes);
};

const setInert = (element: HTMLElement, inert: boolean): void => {
  element.inert = inert;
  if (inert) {
    element.setAttribute('inert', '');
  } else {
    element.removeAttribute('inert');
  }
};

export const createContextRouteController = ({
  history: browserHistory = window.history,
  location: browserLocation = window.location,
  document: ownerDocument = document,
  requestFrame = window.requestAnimationFrame.bind(window),
  cancelFrame = window.cancelAnimationFrame.bind(window),
  readScroll = () => [window.scrollX, window.scrollY] as const,
  scrollTo = window.scrollTo.bind(window)
}: ContextRouteControllerOptions = {}): ContextRouteController => {
  let active = false;
  let disposed = false;
  let focusFrame: number | undefined;
  let retainedScroll: readonly [number, number] | undefined;
  let retainedReturnUrl = '/';
  let retainedOpenerId: string | undefined;

  const getReturnUrl = (): string =>
    contextReturnUrlFromState(browserHistory.state, browserLocation.origin);

  const isActive = (): boolean => isContextPath(browserLocation.pathname);

  const focusAfterLayout = (
    target: () => HTMLElement | null,
    afterFocus?: () => void
  ): void => {
    focusFrame = requestFrame(() => {
      focusFrame = undefined;
      if (!disposed) {
        target()?.focus();
        afterFocus?.();
      }
    });
  };

  const syncReturnLink = (returnUrl: string): void => {
    ownerDocument
      .querySelectorAll<HTMLAnchorElement>('[data-koba-context-return]')
      .forEach((link) => {
        link.dataset.kobaBaseHref = returnUrl;
        link.href = returnUrl;
      });
  };

  const handlePopState = (event: PopStateEvent): void => {
    const singleSpaTrigger = (
      event as PopStateEvent & { readonly singleSpaTrigger?: string }
    ).singleSpaTrigger;
    if (singleSpaTrigger !== undefined || !active || isActive()) {
      return;
    }
    const destination = relativeHref(new URL(browserLocation.href));
    if (destination !== retainedReturnUrl) {
      browserHistory.replaceState(
        browserHistory.state,
        '',
        retainedReturnUrl
      );
    }
  };
  window.addEventListener('popstate', handlePopState);

  return {
    effectiveLocation: (actual = browserLocation) =>
      projectContextLocation(actual, browserHistory.state),
    getReturnUrl,
    isActive,
    open: (opener) => {
      if (disposed || isActive()) {
        return;
      }
      const current = relativeHref(new URL(browserLocation.href));
      retainedScroll = readScroll();
      const openerId = opener?.id || 'koba-context-open';
      browserHistory.pushState(
        withContextReturnUrl(
          browserHistory.state,
          current,
          browserLocation.origin,
          openerId,
          retainedScroll
        ),
        '',
        KOBA_CONTEXT_PATH
      );
    },
    sync: () => {
      const nextActive = isActive();
      const entered = nextActive && !active;
      const exited = !nextActive && active;
      const returnUrl = getReturnUrl();
      if (nextActive) {
        retainedReturnUrl = returnUrl;
        const entry = contextEntry(browserHistory.state, browserLocation.origin);
        retainedOpenerId = entry?.openerId ?? retainedOpenerId;
        if (
          entered &&
          entry?.scrollX !== undefined &&
          entry.scrollY !== undefined
        ) {
          retainedScroll = [entry.scrollX, entry.scrollY];
        }
      }
      const returned =
        exited &&
        relativeHref(new URL(browserLocation.href)) === retainedReturnUrl;
      const routerSlot = ownerDocument.getElementById('koba-router-slot');
      const contextMain = ownerDocument.getElementById('koba-context-main');
      const summary = ownerDocument.getElementById('koba-validation-context');
      const skipLink = ownerDocument.querySelector<HTMLAnchorElement>(
        '.koba-skip-link'
      );
      const contextOpen = ownerDocument.querySelector<HTMLAnchorElement>(
        '[data-koba-context-open]'
      );

      syncReturnLink(returnUrl);
      if (routerSlot instanceof HTMLElement) {
        routerSlot.hidden = nextActive;
        setInert(routerSlot, nextActive);
      }
      if (contextMain instanceof HTMLElement) {
        contextMain.hidden = !nextActive;
        setInert(contextMain, !nextActive);
      }
      if (summary instanceof HTMLElement) {
        summary.hidden = nextActive;
        setInert(summary, nextActive);
      }
      if (skipLink) {
        skipLink.href = nextActive
          ? '#koba-context-main'
          : '#koba-main-content';
      }
      if (contextOpen) {
        if (nextActive) {
          contextOpen.setAttribute('aria-current', 'page');
        } else {
          contextOpen.removeAttribute('aria-current');
        }
      }

      active = nextActive;
      if (entered) {
        focusAfterLayout(() =>
          ownerDocument.querySelector<HTMLElement>(
            '#koba-context-main h1'
          )
        );
      } else if (returned) {
        focusAfterLayout(
          () => {
            const retainedOpener = retainedOpenerId
              ? ownerDocument.getElementById(retainedOpenerId)
              : null;
            return (
              retainedOpener ??
              ownerDocument.querySelector<HTMLElement>(
                '[data-koba-context-open]'
              ) ??
              ownerDocument.querySelector<HTMLElement>(
                '#koba-main-content h1, #koba-main-content h2'
              )
            );
          },
          () => {
            if (retainedScroll) {
              scrollTo(...retainedScroll);
            }
          }
        );
      }

      return { active: nextActive, entered, exited, returned, returnUrl };
    },
    dispose: () => {
      disposed = true;
      if (focusFrame !== undefined) {
        cancelFrame(focusFrame);
      }
      window.removeEventListener('popstate', handlePopState);
    }
  };
};
