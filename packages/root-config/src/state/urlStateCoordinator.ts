import { canonicalScenarioHref } from '../scenarios/scenarioRoute';
import {
  KOBA_CONTEXT_PATH,
  contextReturnUrlFromState,
  isContextPath,
  withContextReturnUrl
} from '../context/contextRouteController';

interface PendingUrlWrite {
  readonly value: string | null;
  readonly timer: number;
}

const pendingWrites = new Map<string, PendingUrlWrite>();

const currentGlobalHref = (): string =>
  isContextPath(window.location.pathname)
    ? new URL(
        contextReturnUrlFromState(history.state),
        window.location.origin
      ).href
    : window.location.href;

const replaceCurrentUrl = (): void => {
  if (pendingWrites.size === 0) {
    return;
  }

  const contextActive = isContextPath(window.location.pathname);
  const url = new URL(currentGlobalHref());
  pendingWrites.forEach(({ value, timer }, key) => {
    window.clearTimeout(timer);
    if (value === null) {
      url.searchParams.delete(key);
    } else {
      url.searchParams.set(key, value);
    }
  });
  pendingWrites.clear();
  const nextHref = `${url.pathname}${url.search}${url.hash}`;
  if (contextActive) {
    history.replaceState(
      withContextReturnUrl(history.state, nextHref),
      '',
      KOBA_CONTEXT_PATH
    );
  } else {
    history.replaceState(history.state, '', nextHref);
  }
};

export const scheduleUrlParamWrite = (
  key: string,
  value: string | null,
  delay = 0
): void => {
  const current = pendingWrites.get(key);
  if (current) {
    window.clearTimeout(current.timer);
  }

  if (delay === 0) {
    const timer = window.setTimeout(() => {}, 0);
    pendingWrites.set(key, { value, timer });
    replaceCurrentUrl();
    return;
  }

  const timer = window.setTimeout(replaceCurrentUrl, delay);
  pendingWrites.set(key, { value, timer });
};

export const cancelUrlParamWrite = (key: string): void => {
  const pending = pendingWrites.get(key);
  if (!pending) {
    return;
  }
  window.clearTimeout(pending.timer);
  pendingWrites.delete(key);
};

export const flushPendingUrlWrites = (): void => {
  replaceCurrentUrl();
};

export const withGlobalUrlState = (
  href: string,
  currentHref = currentGlobalHref()
): string => {
  const current = new URL(currentHref, window.location.origin);
  const target = new URL(href, current);
  if (isContextPath(target.pathname)) {
    return KOBA_CONTEXT_PATH;
  }
  const sameDocumentRoute = target.pathname === current.pathname;

  current.searchParams.forEach((value, key) => {
    if (key === 'runtime') {
      return;
    }
    if (key === 'state' && !sameDocumentRoute) {
      return;
    }
    if (!target.searchParams.has(key)) {
      target.searchParams.set(key, value);
    }
  });

  return canonicalScenarioHref(target);
};

export const syncGlobalNavigationHrefs = (
  root: ParentNode = document
): void => {
  root.querySelectorAll<HTMLAnchorElement>('a[data-koba-nav]').forEach((anchor) => {
    if (anchor.hasAttribute('data-koba-context-open')) {
      anchor.dataset.kobaBaseHref = KOBA_CONTEXT_PATH;
      anchor.setAttribute('href', KOBA_CONTEXT_PATH);
      return;
    }
    if (anchor.hasAttribute('data-koba-context-return')) {
      const returnUrl = contextReturnUrlFromState(history.state);
      anchor.dataset.kobaBaseHref = returnUrl;
      anchor.setAttribute('href', returnUrl);
      return;
    }
    const baseHref =
      anchor.dataset.kobaBaseHref ?? anchor.getAttribute('href') ?? '/';
    anchor.dataset.kobaBaseHref = baseHref;
    anchor.setAttribute('href', withGlobalUrlState(baseHref));
  });
};

export const resetUrlStateCoordinatorForTests = (): void => {
  pendingWrites.forEach(({ timer }) => window.clearTimeout(timer));
  pendingWrites.clear();
};
