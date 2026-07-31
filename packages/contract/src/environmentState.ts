import type { KobaRuntime } from './types';

export const KOBA_ENVIRONMENT_QUERY_PARAM = 'env';
export const KOBA_ENVIRONMENT_STATE_EVENT = 'koba:environment-state';
export const KOBA_RUNTIME_ENVIRONMENT_APPLIED_EVENT =
  'koba:runtime-environment-applied';

export const KOBA_BRANDS = ['gol', 'smiles', 'clube-smiles'] as const;
export const KOBA_THEMES = ['light', 'dark'] as const;
export const KOBA_LOCALES = ['pt-BR', 'en-US', 'es'] as const;
export const KOBA_VIEWPORTS = ['fluid', 'mobile', 'tablet', 'desktop'] as const;
export const KOBA_RUNTIMES = ['wc', 'react', 'angular'] as const satisfies readonly KobaRuntime[];

export type KobaBrand = (typeof KOBA_BRANDS)[number];
export type KobaTheme = (typeof KOBA_THEMES)[number];
export type KobaLocale = (typeof KOBA_LOCALES)[number];
export type KobaViewport = (typeof KOBA_VIEWPORTS)[number];

export interface RuntimeEnvironmentAppliedDetail {
  readonly runtime: KobaRuntime;
  readonly locale: KobaLocale;
}

export interface KobaLocaleOption {
  readonly id: KobaLocale;
  readonly label: string;
  readonly language: KobaLocale;
}

export const KOBA_LOCALE_OPTIONS: readonly KobaLocaleOption[] = [
  { id: 'pt-BR', label: 'pt-BR · Português', language: 'pt-BR' },
  { id: 'en-US', label: 'en-US · English', language: 'en-US' },
  { id: 'es', label: 'es · Español', language: 'es' }
];

export interface KobaViewportPreset {
  readonly id: KobaViewport;
  readonly label: string;
  readonly width?: number;
  readonly height?: number;
}

export const KOBA_VIEWPORT_PRESETS: Readonly<
  Record<KobaViewport, KobaViewportPreset>
> = {
  fluid: { id: 'fluid', label: 'Janela atual' },
  mobile: { id: 'mobile', label: 'Mobile', width: 390, height: 844 },
  tablet: { id: 'tablet', label: 'Tablet', width: 768, height: 1024 },
  desktop: { id: 'desktop', label: 'Desktop', width: 1440, height: 900 }
};

export interface EnvironmentState {
  readonly version: 3;
  readonly brand: KobaBrand;
  readonly theme: KobaTheme;
  readonly locale: KobaLocale;
  readonly viewport: KobaViewport;
  readonly grid: boolean;
  readonly runtimes: readonly KobaRuntime[];
}

export const defaultEnvironmentState = (): EnvironmentState => ({
  version: 3,
  brand: 'gol',
  theme: 'light',
  locale: 'pt-BR',
  viewport: 'fluid',
  grid: false,
  runtimes: [...KOBA_RUNTIMES]
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isBrand = (value: unknown): value is KobaBrand =>
  typeof value === 'string' && KOBA_BRANDS.includes(value as KobaBrand);

const isTheme = (value: unknown): value is KobaTheme =>
  typeof value === 'string' && KOBA_THEMES.includes(value as KobaTheme);

const isLocale = (value: unknown): value is KobaLocale =>
  typeof value === 'string' && KOBA_LOCALES.includes(value as KobaLocale);

const isViewport = (value: unknown): value is KobaViewport =>
  typeof value === 'string' &&
  KOBA_VIEWPORTS.includes(value as KobaViewport);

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
    version: 3,
    brand: isBrand(source.brand) ? source.brand : fallback.brand,
    theme: isTheme(source.theme) ? source.theme : fallback.theme,
    locale:
      source.version === 1 || source.version === 2
        ? 'pt-BR'
        : isLocale(source.locale)
          ? source.locale
          : fallback.locale,
    viewport:
      source.version === 1
        ? 'fluid'
        : isViewport(source.viewport)
          ? source.viewport
          : fallback.viewport,
    grid: typeof source.grid === 'boolean' ? source.grid : fallback.grid,
    runtimes: normalizeRuntimes(source.runtimes, fallback.runtimes)
  };
};

export const isEnvironmentState = (
  value: unknown
): value is EnvironmentState => {
  if (!isRecord(value) || value.version !== 3) {
    return false;
  }
  if (
    !isBrand(value.brand) ||
    !isTheme(value.theme) ||
    !isLocale(value.locale) ||
    !isViewport(value.viewport) ||
    typeof value.grid !== 'boolean' ||
    !Array.isArray(value.runtimes) ||
    value.runtimes.length === 0
  ) {
    return false;
  }
  const runtimes = value.runtimes.filter(
    (runtime): runtime is KobaRuntime =>
      typeof runtime === 'string' &&
      KOBA_RUNTIMES.includes(runtime as KobaRuntime)
  );
  return (
    runtimes.length === value.runtimes.length &&
    new Set(runtimes).size === runtimes.length
  );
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
