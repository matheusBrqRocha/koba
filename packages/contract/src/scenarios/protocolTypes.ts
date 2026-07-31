import type { EnvironmentState } from '../environmentState';
import type { KobaRuntime } from '../types';
import type { ScenarioRenderPlan } from './compilerTypes';
import type { NonEmpty, ScenarioDiagnostic } from './types';

export const KOBA_SCENARIO_EXECUTION_REQUEST_EVENT =
  'koba:scenario-execution-request';
export const KOBA_SCENARIO_READY_EVENT = 'koba:scenario-ready';
export const KOBA_SCENARIO_SETTLED_EVENT = 'koba:scenario-settled';
export const KOBA_SCENARIO_COMPONENT_EVENT = 'koba:scenario-event';

export interface ScenarioExecutionContext {
  readonly sessionId: string;
  readonly revision: number;
  readonly scenarioKey: string;
  readonly runtime: KobaRuntime;
  readonly environmentFingerprint: string;
}

export interface ScenarioExecutionLedger extends ScenarioExecutionContext {
  readonly planFingerprint: string;
}

export interface ScenarioReadyDetail extends ScenarioExecutionLedger {}

export interface ScenarioEventDetail extends ScenarioExecutionLedger {
  readonly nodeId: string;
  readonly componentKey: string;
  readonly event: string;
  readonly detail: unknown;
}

export interface ScenarioExecutionRequestDetail
  extends ScenarioExecutionLedger {
  readonly plan: ScenarioRenderPlan;
  readonly environment: Readonly<EnvironmentState>;
}

export interface ScenarioRuntimeCustomProps {
  readonly scenarioExecution: ScenarioExecutionRequestDetail;
}

export type ScenarioRuntimeErrorCode =
  | 'RENDERER_FAILURE'
  | 'INVALID_EXECUTION_REQUEST'
  | 'ENVIRONMENT_UPDATE_FAILURE';

export interface ScenarioRuntimeError {
  readonly code: ScenarioRuntimeErrorCode;
  readonly message: string;
}

export type ScenarioSettledDetail =
  | (ScenarioExecutionContext & {
      readonly status: 'ready';
      readonly planFingerprint: string;
      readonly diagnostics: readonly ScenarioDiagnostic[];
    })
  | (ScenarioExecutionContext & {
      readonly status: 'blocked';
      readonly diagnostics: NonEmpty<ScenarioDiagnostic>;
    })
  | (ScenarioExecutionContext & {
      readonly status: 'error';
      readonly planFingerprint: string;
      readonly diagnostics: readonly ScenarioDiagnostic[];
      readonly error: ScenarioRuntimeError;
    });

declare const verifiedScenarioExecutionRequestBrand: unique symbol;

export type VerifiedScenarioExecutionRequestDetail =
  ScenarioExecutionRequestDetail & {
    readonly [verifiedScenarioExecutionRequestBrand]: true;
  };

export type ScenarioExecutionTransition = 'mount' | 'update' | 'retry';

export interface ScenarioExecutionConstraints {
  readonly runtime?: KobaRuntime;
}

export type ScenarioExecutionSignal =
  | {
      readonly type: 'ready';
      readonly detail: ScenarioReadyDetail;
    }
  | {
      readonly type: 'settled';
      readonly detail: Exclude<
        ScenarioSettledDetail,
        { readonly status: 'blocked' }
      >;
    };

export type ScenarioExecutionState =
  | { readonly status: 'idle' }
  | {
      readonly status: 'pending';
      readonly transition: ScenarioExecutionTransition;
      readonly latest: ScenarioExecutionLedger;
      readonly committed?: VerifiedScenarioExecutionRequestDetail;
      readonly request: VerifiedScenarioExecutionRequestDetail;
    }
  | {
      readonly status: 'active';
      readonly latest: ScenarioExecutionLedger;
      readonly committed: VerifiedScenarioExecutionRequestDetail;
    }
  | {
      readonly status: 'failed';
      readonly latest: ScenarioExecutionLedger;
      readonly committed?: VerifiedScenarioExecutionRequestDetail;
    }
  | { readonly status: 'disposed' };

export type ScenarioExecutionStartResult =
  | {
      readonly status: 'started';
      readonly state: Extract<ScenarioExecutionState, { status: 'pending' }>;
      readonly request: VerifiedScenarioExecutionRequestDetail;
    }
  | {
      readonly status: 'rejected';
      readonly state: ScenarioExecutionState;
      readonly signal?: Extract<
        ScenarioExecutionSignal,
        { readonly type: 'settled' }
      >;
    }
  | {
      readonly status: 'ignored';
      readonly state: ScenarioExecutionState;
    };

export type ScenarioExecutionCompletionResult =
  | {
      readonly status: 'completed';
      readonly state: Extract<ScenarioExecutionState, { status: 'active' }>;
      readonly signals: readonly ScenarioExecutionSignal[];
    }
  | {
      readonly status: 'failed';
      readonly state: Extract<ScenarioExecutionState, { status: 'failed' }>;
      readonly signals: readonly [
        Extract<ScenarioExecutionSignal, { readonly type: 'settled' }>
      ];
    }
  | {
      readonly status: 'ignored';
      readonly state: ScenarioExecutionState;
      readonly signals: readonly [];
    };
