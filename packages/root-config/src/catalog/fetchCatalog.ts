import type {
  KobaManifest,
  ManifestSummary,
  NormalizedCatalogComponent
} from '@koba/contract';

const RUNTIMES = ['wc', 'react', 'angular'] as const;

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const isManifestSummary = (value: unknown): value is ManifestSummary => {
  if (!isObject(value) || !isObject(value.runtimes)) {
    return false;
  }
  return (
    Number.isInteger(value.componentCount) &&
    Number.isInteger(value.ready) &&
    Number.isInteger(value.partial) &&
    Number.isInteger(value.unavailable) &&
    RUNTIMES.every((runtime) => {
      const coverage = value.runtimes[runtime];
      return (
        isObject(coverage) &&
        Number.isInteger(coverage.available) &&
        Number.isInteger(coverage.missing)
      );
    })
  );
};

const isNormalizedComponent = (
  value: unknown
): value is NormalizedCatalogComponent => {
  if (!isObject(value) || !isObject(value.runtimes)) {
    return false;
  }
  const storybookIsValid =
    value.storybook === undefined ||
    (isObject(value.storybook) &&
      typeof value.storybook.title === 'string' &&
      typeof value.storybook.url === 'string' &&
      (() => {
        try {
          return ['http:', 'https:'].includes(new URL(value.storybook.url).protocol);
        } catch {
          return false;
        }
      })());
  return (
    typeof value.key === 'string' &&
    typeof value.tag === 'string' &&
    typeof value.name === 'string' &&
    Array.isArray(value.props) &&
    Array.isArray(value.events) &&
    Array.isArray(value.slots) &&
    Array.isArray(value.presets) &&
    ['ready', 'partial', 'unavailable'].includes(String(value.status)) &&
    storybookIsValid &&
    RUNTIMES.every((runtime) => {
      const binding = value.runtimes[runtime];
      return isObject(binding) && typeof binding.available === 'boolean';
    })
  );
};

export const isKobaManifest = (value: unknown): value is KobaManifest => {
  if (
    !isObject(value) ||
    value.schemaVersion !== 1 ||
    !isObject(value.artifact) ||
    !Array.isArray(value.artifact.packages) ||
    value.artifact.packages.length !== 5 ||
    !Array.isArray(value.components) ||
    !Array.isArray(value.diagnostics) ||
    !isManifestSummary(value.summary)
  ) {
    return false;
  }
  if (
    value.summary.componentCount !== value.components.length ||
    !value.components.every(isNormalizedComponent)
  ) {
    return false;
  }
  const keys = new Set(value.components.map((component) => component.key));
  const tags = new Set(value.components.map((component) => component.tag));
  return keys.size === value.components.length && tags.size === value.components.length;
};

let cachedManifest: Promise<KobaManifest | null> | null = null;

export const fetchKobaManifest = (): Promise<KobaManifest | null> => {
  if (!cachedManifest) {
    cachedManifest = fetch('/koba-manifest.json', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) {
          return null;
        }
        const candidate: unknown = await response.json();
        return isKobaManifest(candidate) ? candidate : null;
      })
      .catch(() => null);
  }
  return cachedManifest;
};

export const fetchCatalog = async (): Promise<
  readonly NormalizedCatalogComponent[]
> => (await fetchKobaManifest())?.components ?? [];

export const resetManifestCacheForTests = (): void => {
  cachedManifest = null;
};
