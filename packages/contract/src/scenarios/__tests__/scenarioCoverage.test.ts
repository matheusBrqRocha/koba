import { describe, expect, it } from 'vitest';
import {
  parseScenario,
  scenarioComponentCoverage,
  scenarioRuntimeCoverage,
  type ScenarioCompileResult
} from '..';

const localized = { 'pt-BR': 'Texto', 'en-US': 'Text', es: 'Texto' };

describe('scenario coverage', () => {
  it('counts unique keys and nested component instances without catalog heuristics', () => {
    const parsed = parseScenario({
      schemaVersion: 1,
      key: 'coverage-smoke',
      name: 'Coverage',
      description: 'Coverage',
      category: 'Smoke',
      tags: ['coverage'],
      root: {
        kind: 'section',
        id: 'root',
        title: localized,
        children: [
          {
            kind: 'component',
            id: 'card',
            componentKey: 'card',
            slots: [
              {
                kind: 'slot',
                id: 'card-slot',
                name: '',
                children: [
                  {
                    kind: 'component',
                    id: 'button-one',
                    componentKey: 'button'
                  },
                  {
                    kind: 'component',
                    id: 'button-two',
                    componentKey: 'button'
                  }
                ]
              }
            ]
          }
        ]
      }
    });
    if (parsed.status !== 'parsed') {
      throw new Error('Expected parsed coverage fixture.');
    }
    const coverage = scenarioComponentCoverage(parsed.definition);
    expect(coverage).toEqual({
      uniqueComponentKeys: ['button', 'card'],
      uniqueComponentCount: 2,
      componentInstanceCount: 3
    });
    expect(Object.isFrozen(coverage)).toBe(true);
    expect(Object.isFrozen(coverage.uniqueComponentKeys)).toBe(true);
  });

  it('reports deterministic runtime readiness and blocked coverage', () => {
    const ready = { status: 'ready' } as ScenarioCompileResult;
    const blocked = { status: 'blocked' } as ScenarioCompileResult;
    const coverage = scenarioRuntimeCoverage({
      wc: ready,
      react: blocked,
      angular: ready
    });
    expect(coverage).toEqual({
      status: 'blocked',
      total: 3,
      ready: 2,
      blocked: 1,
      readyRuntimes: ['wc', 'angular'],
      blockedRuntimes: ['react']
    });
    expect(Object.isFrozen(coverage)).toBe(true);
    expect(Object.isFrozen(coverage.readyRuntimes)).toBe(true);
  });
});
