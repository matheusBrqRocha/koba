import type {
  KobaRuntime,
  ScenarioDiagnostic,
  ScenarioRuntimeError
} from '@koba/contract';

export type ScenarioRunningOperation = 'mount' | 'switch' | 'retry';

export type ScenarioShellState =
  | {
      readonly status: 'running';
      readonly operation: ScenarioRunningOperation;
    }
  | {
      readonly status: 'ready';
      readonly diagnostics: readonly ScenarioDiagnostic[];
    }
  | {
      readonly status: 'blocked';
      readonly diagnostics: readonly [
        ScenarioDiagnostic,
        ...ScenarioDiagnostic[]
      ];
    }
  | {
      readonly status: 'error';
      readonly diagnostics: readonly ScenarioDiagnostic[];
      readonly error: ScenarioRuntimeError;
    };

export const SCENARIO_RUNTIME_LABELS: Readonly<Record<KobaRuntime, string>> = {
  wc: 'Web Component',
  react: 'React',
  angular: 'Angular'
};

const copyDiagnostic = (
  diagnostic: ScenarioDiagnostic
): ScenarioDiagnostic => ({
  severity: diagnostic.severity,
  code: diagnostic.code,
  path: diagnostic.path,
  ...(diagnostic.nodeId === undefined ? {} : { nodeId: diagnostic.nodeId }),
  ...(diagnostic.componentKey === undefined
    ? {}
    : { componentKey: diagnostic.componentKey }),
  message: diagnostic.message
});

const copyDiagnostics = (
  diagnostics: readonly ScenarioDiagnostic[]
): readonly ScenarioDiagnostic[] =>
  Object.freeze(diagnostics.map((diagnostic) => Object.freeze(copyDiagnostic(diagnostic))));

export const runningScenarioState = (
  operation: ScenarioRunningOperation = 'mount'
): Extract<ScenarioShellState, { readonly status: 'running' }> =>
  Object.freeze({ status: 'running', operation });

export const readyScenarioState = (
  diagnostics: readonly ScenarioDiagnostic[] = []
): Extract<ScenarioShellState, { readonly status: 'ready' }> =>
  Object.freeze({ status: 'ready', diagnostics: copyDiagnostics(diagnostics) });

export const blockedScenarioState = (
  diagnostics: readonly ScenarioDiagnostic[]
): Extract<ScenarioShellState, { readonly status: 'blocked' }> => {
  if (diagnostics.length === 0) {
    throw new TypeError('A blocked scenario requires at least one diagnostic.');
  }
  return Object.freeze({
    status: 'blocked',
    diagnostics: copyDiagnostics(diagnostics) as readonly [
      ScenarioDiagnostic,
      ...ScenarioDiagnostic[]
    ]
  });
};

export const failedScenarioState = (
  error: ScenarioRuntimeError,
  diagnostics: readonly ScenarioDiagnostic[] = []
): Extract<ScenarioShellState, { readonly status: 'error' }> =>
  Object.freeze({
    status: 'error',
    diagnostics: copyDiagnostics(diagnostics),
    error: Object.freeze({ code: error.code, message: error.message })
  });

export const copyScenarioShellState = (
  state: ScenarioShellState
): ScenarioShellState => {
  if (state.status === 'running') {
    return runningScenarioState(state.operation);
  }
  if (state.status === 'ready') {
    return readyScenarioState(state.diagnostics);
  }
  if (state.status === 'blocked') {
    return blockedScenarioState(state.diagnostics);
  }
  return failedScenarioState(state.error, state.diagnostics);
};

export const scenarioStatusText = (
  state: ScenarioShellState,
  runtime: KobaRuntime
): string => {
  const label = SCENARIO_RUNTIME_LABELS[runtime];
  if (state.status === 'running') {
    return state.operation === 'retry'
      ? `Tentando executar novamente em ${label}…`
      : `Carregando cenário em ${label}…`;
  }
  if (state.status === 'ready') {
    return `Cenário pronto em ${label}.`;
  }
  if (state.status === 'blocked') {
    return `Execução bloqueada em ${label}.`;
  }
  return `Não foi possível executar o cenário em ${label}.`;
};

export const scenarioReadinessText = (state: ScenarioShellState): string => {
  if (state.status === 'running') {
    return state.operation === 'retry' ? 'Nova tentativa' : 'Preparando';
  }
  if (state.status === 'ready') {
    return 'Pronto';
  }
  if (state.status === 'blocked') {
    return 'Bloqueado';
  }
  return 'Erro de execução';
};
