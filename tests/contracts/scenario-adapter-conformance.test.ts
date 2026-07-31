import { describe, expect, it } from 'vitest';
import { defineScenarioAdapterConformance } from '../helpers/scenarioAdapterConformance';

describe('shared scenario adapter conformance contract', () => {
  it('exposes one reusable suite for the three native adapters', () => {
    expect(defineScenarioAdapterConformance).toBeTypeOf('function');
  });
});
