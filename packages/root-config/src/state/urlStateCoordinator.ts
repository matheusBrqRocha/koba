import { canonicalScenarioHref } from '../scenarios/scenarioRoute';

interface PendingUrlWrite {
  readonly value: string | null;
  readonly timer: number;
}

const pendingWrites = new Map<string, PendingUrlWrite>();

const replaceCurrentUrl = (): void => {
  if (pendingWrites.size === 0) {
    return;
  }

  const url = new URL(window.location.href);
  pendingWrites.forEach(({ value, timer }, key) => {
    window.clearTimeout(timer);
    if (value === null) {
      url.searchParams.delete(key);
    } else {
      url.searchParams.set(key, value);
    }
  });
  pendingWrites.clear();
  history.replaceState(history.state, '', `${url.pathname}${url.search}${url.hash}`);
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
  currentHref = window.location.href
): string => {
  const current = new URL(currentHref, window.location.origin);
  const target = new URL(href, current);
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
