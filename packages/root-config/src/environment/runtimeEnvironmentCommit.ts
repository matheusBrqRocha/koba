import {
  KOBA_RUNTIME_ENVIRONMENT_APPLIED_EVENT,
  isRuntimeAvailable,
  type CatalogComponent,
  type EnvironmentState,
  type KobaLocale,
  type KobaRuntime,
  type RuntimeEnvironmentAppliedDetail
} from '@koba/contract';

const ROUTE_RUNTIMES = new Set<KobaRuntime>(['wc', 'react', 'angular']);

export const validationRuntimesForPath = (
  pathname: string,
  catalog: readonly CatalogComponent[],
  environment: EnvironmentState
): readonly KobaRuntime[] => {
  const [route, componentKey] = pathname.split('/').filter(Boolean);
  const component = catalog.find(({ key }) => key === componentKey);
  if (!component) {
    return [];
  }
  if (route === 'compare') {
    return environment.runtimes.filter((runtime) =>
      isRuntimeAvailable(component, runtime)
    );
  }
  if (ROUTE_RUNTIMES.has(route as KobaRuntime)) {
    const runtime = route as KobaRuntime;
    return isRuntimeAvailable(component, runtime) ? [runtime] : [];
  }
  return [];
};

export const waitForRuntimeEnvironmentCommit = (
  locale: KobaLocale,
  runtimes: readonly KobaRuntime[],
  timeoutMs = 5_000,
  signal?: AbortSignal
): Promise<void> => {
  const pending = new Set(runtimes);
  if (pending.size === 0 || signal?.aborted) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    let timeout = 0;
    const cleanup = (): void => {
      window.clearTimeout(timeout);
      window.removeEventListener(
        KOBA_RUNTIME_ENVIRONMENT_APPLIED_EVENT,
        onApplied
      );
      signal?.removeEventListener('abort', onAbort);
    };
    const onAbort = (): void => {
      cleanup();
      resolve();
    };
    const onApplied = (event: Event): void => {
      const detail = (event as CustomEvent<RuntimeEnvironmentAppliedDetail>)
        .detail;
      if (detail?.locale !== locale || !pending.has(detail.runtime)) {
        return;
      }
      pending.delete(detail.runtime);
      if (pending.size === 0) {
        cleanup();
        resolve();
      }
    };
    timeout = window.setTimeout(() => {
      const missing = Array.from(pending).join(', ');
      cleanup();
      reject(
        new Error(
          `As runtimes ${missing} não confirmaram o locale ${locale}.`
        )
      );
    }, timeoutMs);
    window.addEventListener(
      KOBA_RUNTIME_ENVIRONMENT_APPLIED_EVENT,
      onApplied
    );
    signal?.addEventListener('abort', onAbort, { once: true });
  });
};
