import { expect, it } from 'vitest';
import type { ScenarioDiagnostic } from '@koba/contract';
import {
  blockedScenarioState,
  copyScenarioShellState,
  failedScenarioState,
  readyScenarioState,
  runningScenarioState,
  scenarioReadinessText,
  scenarioStatusText
} from '../scenarioShellState';

const diagnostic: ScenarioDiagnostic = {
  severity: 'error',
  code: 'UNAVAILABLE_RUNTIME',
  path: 'root.children[0]',
  nodeId: 'primary-action',
  componentKey: 'button',
  message: 'Runtime unavailable.'
};

it('builds immutable operational states with runtime-specific status copy', () => {
  expect(scenarioStatusText(runningScenarioState(), 'wc')).toBe(
    'Carregando cenário em Web Component…'
  );
  expect(scenarioStatusText(runningScenarioState('retry'), 'react')).toBe(
    'Tentando executar novamente em React…'
  );
  expect(scenarioStatusText(readyScenarioState(), 'angular')).toBe(
    'Cenário pronto em Angular.'
  );
  expect(
    scenarioStatusText(blockedScenarioState([diagnostic]), 'react')
  ).toBe('Execução bloqueada em React.');
  expect(
    scenarioStatusText(
      failedScenarioState({
        code: 'RENDERER_FAILURE',
        message: 'Renderer failed.'
      }),
      'wc'
    )
  ).toBe('Não foi possível executar o cenário em Web Component.');
});

it('copies diagnostics and runtime errors without retaining sender objects', () => {
  const sourceDiagnostic = { ...diagnostic };
  const sourceError = {
    code: 'RENDERER_FAILURE' as const,
    message: 'Renderer failed.'
  };
  const blocked = blockedScenarioState([sourceDiagnostic]);
  const failed = failedScenarioState(sourceError, [sourceDiagnostic]);
  sourceDiagnostic.message = 'Mutated after creation.';
  sourceError.message = 'Mutated after creation.';

  expect(blocked.diagnostics[0].message).toBe('Runtime unavailable.');
  expect(failed.status === 'error' && failed.error.message).toBe(
    'Renderer failed.'
  );
  expect(Object.isFrozen(blocked)).toBe(true);
  expect(Object.isFrozen(blocked.diagnostics)).toBe(true);
  expect(Object.isFrozen(failed)).toBe(true);
  expect(copyScenarioShellState(failed)).not.toBe(failed);
});

it('rejects an empty blocked state and exposes concise readiness labels', () => {
  expect(() => blockedScenarioState([])).toThrow(
    'A blocked scenario requires at least one diagnostic.'
  );
  expect(scenarioReadinessText(runningScenarioState('retry'))).toBe(
    'Nova tentativa'
  );
  expect(scenarioReadinessText(readyScenarioState())).toBe('Pronto');
  expect(scenarioReadinessText(blockedScenarioState([diagnostic]))).toBe(
    'Bloqueado'
  );
});
