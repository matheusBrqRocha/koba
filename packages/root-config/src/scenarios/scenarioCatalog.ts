import {
  compileScenario,
  scenarioComponentCoverage,
  scenarioRuntimeCoverage,
  type KobaManifest,
  type KobaRuntime,
  type ManifestArtifact,
  type ParsedScenarioDefinition,
  type ScenarioCompileResult,
  type ScenarioComponentCoverage,
  type ScenarioRuntimeCoverage
} from '@koba/contract';
import { fetchKobaManifest } from '../catalog/fetchCatalog';
import { KOBA_SCENARIO_DEFINITIONS } from './definitions';

const RUNTIMES = ['wc', 'react', 'angular'] as const satisfies readonly KobaRuntime[];

export interface CompiledScenarioCatalogEntry {
  readonly key: string;
  readonly name: string;
  readonly description: string;
  readonly category: string;
  readonly tags: readonly string[];
  readonly definition: ParsedScenarioDefinition;
  readonly componentCoverage: ScenarioComponentCoverage;
  readonly runtimeCoverage: ScenarioRuntimeCoverage;
  readonly runtimes: Readonly<Record<KobaRuntime, ScenarioCompileResult>>;
}

export interface ScenarioCatalogSummary {
  readonly total: number;
  readonly ready: number;
  readonly blocked: number;
  readonly runtimes: Readonly<
    Record<KobaRuntime, { readonly ready: number; readonly blocked: number }>
  >;
}

export interface CompiledScenarioCatalog {
  readonly artifact: ManifestArtifact;
  readonly entries: readonly CompiledScenarioCatalogEntry[];
  readonly summary: ScenarioCatalogSummary;
}

export const MANIFEST_UNAVAILABLE_SCENARIO_ARTIFACT_ID =
  'manifest-unavailable';

export type ScenarioCatalogLoadResult =
  | { readonly status: 'loaded'; readonly catalog: CompiledScenarioCatalog }
  | { readonly status: 'manifest-unavailable' };

const deepFreezeCatalog = <T>(value: T): T => {
  if (typeof value !== 'object' || value === null) {
    return value;
  }
  Object.values(value).forEach((item) => deepFreezeCatalog(item));
  return Object.isFrozen(value) ? value : Object.freeze(value);
};

const copyArtifact = (artifact: ManifestArtifact): ManifestArtifact => ({
  kind: artifact.kind,
  id: artifact.id,
  label: artifact.label,
  ...(artifact.fingerprint === undefined
    ? {}
    : { fingerprint: artifact.fingerprint }),
  ...(artifact.branch === undefined ? {} : { branch: artifact.branch }),
  ...(artifact.commit === undefined ? {} : { commit: artifact.commit }),
  ...(artifact.dirty === undefined ? {} : { dirty: artifact.dirty }),
  ...(artifact.buildFresh === undefined
    ? {}
    : { buildFresh: artifact.buildFresh }),
  ...(artifact.builtAt === undefined ? {} : { builtAt: artifact.builtAt }),
  packages: artifact.packages.map((item) => ({
    name: item.name,
    version: item.version,
    source: item.source,
    ...(item.integrity === undefined ? {} : { integrity: item.integrity })
  }))
});

const compileDefinition = (
  definition: ParsedScenarioDefinition,
  manifest: KobaManifest
): CompiledScenarioCatalogEntry => {
  const runtimes: Readonly<Record<KobaRuntime, ScenarioCompileResult>> = {
    wc: compileScenario(definition, manifest.components, 'wc', {
      artifact: manifest.artifact
    }),
    react: compileScenario(definition, manifest.components, 'react', {
      artifact: manifest.artifact
    }),
    angular: compileScenario(definition, manifest.components, 'angular', {
      artifact: manifest.artifact
    })
  };
  return {
    key: definition.key,
    name: definition.name,
    description: definition.description,
    category: definition.category,
    tags: [...definition.tags],
    definition,
    componentCoverage: scenarioComponentCoverage(definition),
    runtimeCoverage: scenarioRuntimeCoverage(runtimes),
    runtimes
  };
};

export const compileScenarioCatalog = (
  definitions: readonly ParsedScenarioDefinition[],
  manifest: KobaManifest
): CompiledScenarioCatalog => {
  const keys = new Set<string>();
  definitions.forEach((definition) => {
    if (keys.has(definition.key)) {
      throw new Error(`Duplicate Koba scenario key "${definition.key}".`);
    }
    keys.add(definition.key);
  });
  const entries = definitions.map((definition) =>
    compileDefinition(definition, manifest)
  );
  const ready = entries.filter(
    (entry) => entry.runtimeCoverage.status === 'ready'
  ).length;
  const runtimeSummary = Object.fromEntries(
    RUNTIMES.map((runtime) => {
      const readyCount = entries.filter(
        (entry) => entry.runtimes[runtime].status === 'ready'
      ).length;
      return [
        runtime,
        { ready: readyCount, blocked: entries.length - readyCount }
      ];
    })
  ) as Readonly<
    Record<KobaRuntime, { readonly ready: number; readonly blocked: number }>
  >;
  return deepFreezeCatalog({
    artifact: copyArtifact(manifest.artifact),
    entries,
    summary: {
      total: entries.length,
      ready,
      blocked: entries.length - ready,
      runtimes: runtimeSummary
    }
  });
};

export const createUnavailableScenarioCatalog = (): CompiledScenarioCatalog =>
  deepFreezeCatalog({
    artifact: {
      kind: 'local',
      id: MANIFEST_UNAVAILABLE_SCENARIO_ARTIFACT_ID,
      label: 'Manifesto indisponível',
      packages: []
    },
    entries: [],
    summary: {
      total: 0,
      ready: 0,
      blocked: 0,
      runtimes: {
        wc: { ready: 0, blocked: 0 },
        react: { ready: 0, blocked: 0 },
        angular: { ready: 0, blocked: 0 }
      }
    }
  });

export const loadKobaScenarioCatalog = async (): Promise<
  ScenarioCatalogLoadResult
> => {
  const manifest = await fetchKobaManifest();
  return manifest
    ? {
        status: 'loaded',
        catalog: compileScenarioCatalog(KOBA_SCENARIO_DEFINITIONS, manifest)
      }
    : { status: 'manifest-unavailable' };
};
