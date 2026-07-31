import type { KobaRuntime } from '../types';
import type { ScenarioCompileResult } from './compilerTypes';
import { compareUnicodeCodePoints, deepFreezeScenarioValue } from './json';
import { visitScenarioNodes } from './nodeTraversal';
import type { ParsedScenarioDefinition } from './types';

const SCENARIO_RUNTIMES = ['wc', 'react', 'angular'] as const satisfies readonly KobaRuntime[];

export interface ScenarioRuntimeCoverage {
  readonly status: 'ready' | 'blocked';
  readonly total: 3;
  readonly ready: number;
  readonly blocked: number;
  readonly readyRuntimes: readonly KobaRuntime[];
  readonly blockedRuntimes: readonly KobaRuntime[];
}

export interface ScenarioComponentCoverage {
  readonly uniqueComponentKeys: readonly string[];
  readonly uniqueComponentCount: number;
  readonly componentInstanceCount: number;
}

export const scenarioRuntimeCoverage = (
  results: Readonly<Record<KobaRuntime, ScenarioCompileResult>>
): ScenarioRuntimeCoverage => {
  const readyRuntimes = SCENARIO_RUNTIMES.filter(
    (runtime) => results[runtime].status === 'ready'
  );
  const blockedRuntimes = SCENARIO_RUNTIMES.filter(
    (runtime) => results[runtime].status === 'blocked'
  );
  return deepFreezeScenarioValue({
    status: blockedRuntimes.length === 0 ? 'ready' : 'blocked',
    total: 3,
    ready: readyRuntimes.length,
    blocked: blockedRuntimes.length,
    readyRuntimes,
    blockedRuntimes
  });
};

export const scenarioComponentCoverage = (
  definition: ParsedScenarioDefinition
): ScenarioComponentCoverage => {
  const componentKeys = new Set<string>();
  let componentInstanceCount = 0;
  visitScenarioNodes(definition.root, (node) => {
    if (node.kind === 'component') {
      componentKeys.add(node.componentKey);
      componentInstanceCount += 1;
    }
  });
  const uniqueComponentKeys = [...componentKeys].sort(compareUnicodeCodePoints);
  return deepFreezeScenarioValue({
    uniqueComponentKeys,
    uniqueComponentCount: uniqueComponentKeys.length,
    componentInstanceCount
  });
};
