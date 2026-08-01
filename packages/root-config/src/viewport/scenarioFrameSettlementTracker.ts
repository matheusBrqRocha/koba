import {
  KOBA_SCENARIO_SETTLED_EVENT,
  matchesScenarioExecutionLedger,
  parseScenarioSettledDetail,
  scenarioExecutionLedger,
  type ScenarioExecutionContext,
  type ScenarioExecutionLedger,
  type ScenarioExecutionRequestDetail,
  type ScenarioSettledDetail
} from '@koba/contract';

type ExpectedExecution = ScenarioExecutionLedger | ScenarioExecutionContext;

export interface ScenarioFrameSettlementTracker {
  readonly arm: (frameRevision: number) => void;
  readonly observeExecution: (
    execution: ScenarioExecutionRequestDetail | ScenarioExecutionContext
  ) => void;
  readonly wait: (frameRevision: number) => Promise<void>;
  readonly dispose: () => void;
}

const copyExecution = (
  execution: ScenarioExecutionRequestDetail | ScenarioExecutionContext
): ExpectedExecution =>
  'planFingerprint' in execution
    ? scenarioExecutionLedger(execution)
    : Object.freeze({
        sessionId: execution.sessionId,
        revision: execution.revision,
        scenarioKey: execution.scenarioKey,
        runtime: execution.runtime,
        environmentFingerprint: execution.environmentFingerprint
      });

const matchesContext = (
  expected: ScenarioExecutionContext,
  settled: ScenarioSettledDetail
): boolean =>
  settled.status === 'blocked' &&
  expected.sessionId === settled.sessionId &&
  expected.revision === settled.revision &&
  expected.scenarioKey === settled.scenarioKey &&
  expected.runtime === settled.runtime &&
  expected.environmentFingerprint === settled.environmentFingerprint;

const matchesExpected = (
  expected: ExpectedExecution,
  settled: ScenarioSettledDetail
): boolean =>
  'planFingerprint' in expected
    ? settled.status !== 'blocked' &&
      matchesScenarioExecutionLedger(expected, settled)
    : matchesContext(expected, settled);

export const createScenarioFrameSettlementTracker = (
  eventTarget: EventTarget = window
): ScenarioFrameSettlementTracker => {
  let disposed = false;
  const settledExecutions: ScenarioSettledDetail[] = [];
  let current:
    | {
        readonly frameRevision: number;
        readonly promise: Promise<void>;
        readonly resolve: () => void;
        expected?: ExpectedExecution;
        settled: boolean;
      }
    | undefined;

  const resolveCurrent = (): void => {
    if (!current || current.settled) {
      return;
    }
    current.settled = true;
    current.resolve();
  };

  const onSettled = (event: Event): void => {
    if (disposed || !current?.expected || current.settled) {
      return;
    }
    const detail = parseScenarioSettledDetail(
      event instanceof CustomEvent ? event.detail : undefined
    );
    if (!detail) {
      return;
    }
    settledExecutions.push(detail);
    if (settledExecutions.length > 16) {
      settledExecutions.shift();
    }
    const expected = current.expected;
    if (matchesExpected(expected, detail)) {
      resolveCurrent();
    }
  };

  eventTarget.addEventListener(KOBA_SCENARIO_SETTLED_EVENT, onSettled);

  return {
    arm: (frameRevision) => {
      if (disposed || !Number.isInteger(frameRevision) || frameRevision < 0) {
        return;
      }
      if (current?.frameRevision === frameRevision) {
        return;
      }
      resolveCurrent();
      let resolve = (): void => {};
      const promise = new Promise<void>((complete) => {
        resolve = complete;
      });
      current = {
        frameRevision,
        promise,
        resolve,
        settled: false
      };
    },
    observeExecution: (execution) => {
      if (disposed || !current || current.settled) {
        return;
      }
      const candidate = copyExecution(execution);
      if (
        current.expected?.sessionId === candidate.sessionId &&
        candidate.revision <= current.expected.revision
      ) {
        return;
      }
      current.expected = candidate;
      if (
        settledExecutions.some((settled) =>
          matchesExpected(candidate, settled)
        )
      ) {
        resolveCurrent();
      }
    },
    wait: (frameRevision) => {
      if (disposed || !current || frameRevision < current.frameRevision) {
        return Promise.resolve();
      }
      return current.frameRevision === frameRevision
        ? current.promise
        : Promise.reject(
            new RangeError('A revisão do frame ainda não foi preparada.')
          );
    },
    dispose: () => {
      if (disposed) {
        return;
      }
      disposed = true;
      resolveCurrent();
      current = undefined;
      settledExecutions.length = 0;
      eventTarget.removeEventListener(KOBA_SCENARIO_SETTLED_EVENT, onSettled);
    }
  };
};
