import { KOBA_RUNTIMES, type KobaRuntime } from '@koba/contract';

export type ScenarioRoute =
  | { readonly kind: 'outside' }
  | { readonly kind: 'catalog' }
  | {
      readonly kind: 'detail';
      readonly scenarioKey: string;
      readonly runtime: KobaRuntime;
      readonly runtimeWasCanonical: boolean;
    }
  | {
      readonly kind: 'unknown';
      readonly scenarioKey: string;
      readonly runtime: KobaRuntime;
      readonly runtimeWasCanonical: boolean;
    };

const parseRuntime = (
  searchParams: URLSearchParams
): { readonly runtime: KobaRuntime; readonly canonical: boolean } => {
  const values = searchParams.getAll('runtime');
  const value = values[0];
  const valid =
    values.length === 1 &&
    KOBA_RUNTIMES.some((runtime) => runtime === value);
  return {
    runtime: valid ? (value as KobaRuntime) : 'wc',
    canonical: valid
  };
};

export const parseScenarioRoute = (url: URL): ScenarioRoute => {
  if (url.pathname !== '/scenarios' && !url.pathname.startsWith('/scenarios/')) {
    return { kind: 'outside' };
  }
  if (url.pathname === '/scenarios' || url.pathname === '/scenarios/') {
    return { kind: 'catalog' };
  }
  const { runtime, canonical } = parseRuntime(url.searchParams);
  const encodedKey = url.pathname.slice('/scenarios/'.length);
  if (!encodedKey || encodedKey.includes('/')) {
    return {
      kind: 'unknown',
      scenarioKey: encodedKey,
      runtime,
      runtimeWasCanonical: canonical
    };
  }
  try {
    const scenarioKey = decodeURIComponent(encodedKey);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(scenarioKey)) {
      return {
        kind: 'unknown',
        scenarioKey: encodedKey,
        runtime,
        runtimeWasCanonical: canonical
      };
    }
    return {
      kind: 'detail',
      scenarioKey,
      runtime,
      runtimeWasCanonical: canonical
    };
  } catch {
    return {
      kind: 'unknown',
      scenarioKey: encodedKey,
      runtime,
      runtimeWasCanonical: canonical
    };
  }
};

export const canonicalScenarioHref = (url: URL): string => {
  const target = new URL(url.href);
  const route = parseScenarioRoute(target);
  if (route.kind === 'detail' || route.kind === 'unknown') {
    target.searchParams.set('runtime', route.runtime);
  } else {
    target.searchParams.delete('runtime');
  }
  return `${target.pathname}${target.search}${target.hash}`;
};
