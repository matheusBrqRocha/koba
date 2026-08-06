export const KOBA_CONTEXT_PATH = '/context';
export const KOBA_CONTEXT_STATE_VERSION = 1;

const KOBA_RETURN_ROUTE_ROOTS = new Set([
  'wc',
  'react',
  'angular',
  'compare',
  'scenarios',
  'inventory'
]);

export const isSupportedKobaReturnPath = (pathname: string): boolean => {
  if (pathname === '/') {
    return true;
  }
  const [root] = pathname.split('/').filter(Boolean);
  return Boolean(root && KOBA_RETURN_ROUTE_ROOTS.has(root));
};

export const isKobaContextPath = (pathname: string): boolean =>
  pathname === KOBA_CONTEXT_PATH ||
  pathname.startsWith(`${KOBA_CONTEXT_PATH}/`);

interface ContextHistoryState {
  readonly kobaContext?: {
    readonly version?: unknown;
    readonly returnUrl?: unknown;
  };
}

export const sanitizeKobaContextReturnUrl = (
  candidate: unknown,
  origin: string = window.location.origin
): string => {
  if (typeof candidate !== 'string' || candidate.trim() === '') {
    return '/';
  }
  try {
    const url = new URL(candidate, origin);
    if (
      url.origin !== origin ||
      !['http:', 'https:'].includes(url.protocol) ||
      !isSupportedKobaReturnPath(url.pathname) ||
      isKobaContextPath(url.pathname)
    ) {
      return '/';
    }
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return '/';
  }
};

export const kobaContextReturnUrlFromState = (
  state: unknown,
  origin: string = window.location.origin
): string => {
  if (!state || typeof state !== 'object') {
    return '/';
  }
  const entry = (state as ContextHistoryState).kobaContext;
  if (entry?.version !== KOBA_CONTEXT_STATE_VERSION) {
    return '/';
  }
  return sanitizeKobaContextReturnUrl(entry.returnUrl, origin);
};

export const effectiveKobaUrl = (
  location: Pick<Location, 'href' | 'origin' | 'pathname'> = window.location,
  state: unknown = window.history.state
): URL => {
  const actual = new URL(location.href, location.origin);
  if (!isKobaContextPath(actual.pathname)) {
    return actual;
  }
  return new URL(
    kobaContextReturnUrlFromState(state, actual.origin),
    actual.origin
  );
};
