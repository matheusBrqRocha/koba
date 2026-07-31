import type { KobaRuntime } from './types';

export const KOBA_ENVIRONMENT_QUERY_PARAM = 'env';
export const KOBA_ENVIRONMENT_STATE_EVENT = 'koba:environment-state';

export const KOBA_BRANDS = ['gol', 'smiles', 'clube-smiles'] as const;
export const KOBA_THEMES = ['light', 'dark'] as const;
export const KOBA_RUNTIMES = ['wc', 'react', 'angular'] as const satisfies readonly KobaRuntime[];

export type KobaBrand = (typeof KOBA_BRANDS)[number];
export type KobaTheme = (typeof KOBA_THEMES)[number];

export interface EnvironmentState {
  readonly version: 1;
  readonly brand: KobaBrand;
  readonly theme: KobaTheme;
  readonly grid: boolean;
  readonly runtimes: readonly KobaRuntime[];
}

export const defaultEnvironmentState = (): EnvironmentState => ({
  version: 1,
  brand: 'gol',
  theme: 'light',
  grid: false,
  runtimes: [...KOBA_RUNTIMES]
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isBrand = (value: unknown): value is KobaBrand =>
  typeof value === 'string' && KOBA_BRANDS.includes(value as KobaBrand);

const isTheme = (value: unknown): value is KobaTheme =>
  typeof value === 'string' && KOBA_THEMES.includes(value as KobaTheme);

const normalizeRuntimes = (
  value: unknown,
  fallback: readonly KobaRuntime[]
): readonly KobaRuntime[] => {
  if (!Array.isArray(value)) {
    return [...fallback];
  }
  const selected = new Set(
    value.filter(
      (runtime): runtime is KobaRuntime =>
        typeof runtime === 'string' &&
        KOBA_RUNTIMES.includes(runtime as KobaRuntime)
    )
  );
  const normalized = KOBA_RUNTIMES.filter((runtime) => selected.has(runtime));
  return normalized.length > 0 ? normalized : [...fallback];
};

export const normalizeEnvironmentState = (
  value: unknown,
  fallback: EnvironmentState = defaultEnvironmentState()
): EnvironmentState => {
  const source = isRecord(value) ? value : {};
  return {
    version: 1,
    brand: isBrand(source.brand) ? source.brand : fallback.brand,
    theme: isTheme(source.theme) ? source.theme : fallback.theme,
    grid: typeof source.grid === 'boolean' ? source.grid : fallback.grid,
    runtimes: normalizeRuntimes(source.runtimes, fallback.runtimes)
  };
};

export const parseEnvironmentState = (
  search: string,
  fallback: EnvironmentState = defaultEnvironmentState()
): EnvironmentState => {
  const raw = new URLSearchParams(search).get(KOBA_ENVIRONMENT_QUERY_PARAM);
  if (!raw) {
    return normalizeEnvironmentState(fallback);
  }
  try {
    return normalizeEnvironmentState(JSON.parse(raw), fallback);
  } catch {
    return normalizeEnvironmentState(fallback);
  }
};

export const serializeEnvironmentState = (state: EnvironmentState): string =>
  JSON.stringify(normalizeEnvironmentState(state));
