import { describe, expect, it, vi } from 'vitest';
import {
  KOBA_SCENARIO_SETTLED_EVENT,
  type ScenarioExecutionContext,
  type ScenarioExecutionLedger,
  type ScenarioSettledDetail
} from '@koba/contract';
import { createScenarioFrameSettlementTracker } from '../scenarioFrameSettlementTracker';

const context = (
  revision: number,
  environmentFingerprint = `env-${revision}`
): ScenarioExecutionContext => ({
  sessionId: 'scenario-session',
  revision,
  scenarioKey: 'card-action-smoke',
  runtime: 'wc',
  environmentFingerprint
});

const ledger = (
  revision: number,
  environmentFingerprint = `env-${revision}`
): ScenarioExecutionLedger => ({
  ...context(revision, environmentFingerprint),
  planFingerprint: 'plan-wc'
});

const dispatchSettled = (
  target: EventTarget,
  detail: ScenarioSettledDetail
): void => {
  target.dispatchEvent(
    new CustomEvent(KOBA_SCENARIO_SETTLED_EVENT, { detail })
  );
};

describe('scenarioFrameSettlementTracker', () => {
  it('resolve somente com o settlement executável exato da revisão do frame', async () => {
    const target = new EventTarget();
    const tracker = createScenarioFrameSettlementTracker(target);
    const resolved = vi.fn();
    tracker.arm(7);
    tracker.observeExecution(ledger(3));
    void tracker.wait(7).then(resolved);

    dispatchSettled(target, {
      ...ledger(2),
      status: 'ready',
      diagnostics: []
    });
    await Promise.resolve();
    expect(resolved).not.toHaveBeenCalled();

    dispatchSettled(target, {
      ...ledger(3),
      status: 'ready',
      diagnostics: []
    });
    await tracker.wait(7);
    expect(resolved).toHaveBeenCalledOnce();
    tracker.dispose();
  });

  it('não aceita settlement A antigo quando a revisão mais nova volta ao mesmo ambiente', async () => {
    const target = new EventTarget();
    const tracker = createScenarioFrameSettlementTracker(target);
    tracker.arm(1);
    tracker.observeExecution(ledger(1, 'env-a'));
    const superseded = tracker.wait(1);

    tracker.arm(2);
    tracker.observeExecution(ledger(3, 'env-a'));
    const latestResolved = vi.fn();
    void tracker.wait(2).then(latestResolved);

    await superseded;
    dispatchSettled(target, {
      ...ledger(1, 'env-a'),
      status: 'ready',
      diagnostics: []
    });
    await Promise.resolve();
    expect(latestResolved).not.toHaveBeenCalled();

    dispatchSettled(target, {
      ...ledger(3, 'env-a'),
      status: 'error',
      diagnostics: [],
      error: {
        code: 'RENDERER_FAILURE',
        message: 'Não foi possível renderizar o cenário.'
      }
    });
    await tracker.wait(2);
    expect(latestResolved).toHaveBeenCalledOnce();
    tracker.dispose();
  });

  it('confirma terminal blocked exato sem plan fingerprint', async () => {
    const target = new EventTarget();
    const tracker = createScenarioFrameSettlementTracker(target);
    tracker.arm(9);
    tracker.observeExecution(context(5));

    dispatchSettled(target, {
      ...context(5),
      status: 'blocked',
      diagnostics: [
        {
          severity: 'error',
          code: 'UNKNOWN_SCENARIO',
          path: 'route.scenarioKey',
          message: 'O cenário solicitado não existe no catálogo atual.'
        }
      ]
    });

    await expect(tracker.wait(9)).resolves.toBeUndefined();
    tracker.dispose();
  });

  it('reassocia um snapshot deduplicado ao settlement exato já concluído', async () => {
    const target = new EventTarget();
    const tracker = createScenarioFrameSettlementTracker(target);

    tracker.arm(10);
    tracker.observeExecution(ledger(6, 'env-stable'));
    dispatchSettled(target, {
      ...ledger(6, 'env-stable'),
      status: 'ready',
      diagnostics: []
    });
    await tracker.wait(10);

    tracker.arm(11);
    const pending = tracker.wait(11);
    tracker.observeExecution(ledger(6, 'env-stable'));

    await expect(pending).resolves.toBeUndefined();
    tracker.dispose();
  });
});
