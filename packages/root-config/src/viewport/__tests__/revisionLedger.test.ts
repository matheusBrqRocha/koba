import { describe, expect, it } from 'vitest';
import {
  ViewportRevisionLedger,
  applyAndAcknowledgeLatestSnapshot
} from '../revisionLedger';

describe('ViewportRevisionLedger', () => {
  it('aceita compare atrasado após snapshot de ambiente na mesma rota', () => {
    const ledger = new ViewportRevisionLedger();
    ledger.beginSession();
    const compareRevision = ledger.recordSnapshot();
    const environmentRevision = ledger.recordSnapshot();

    expect(environmentRevision).toBeGreaterThan(compareRevision);
    expect(ledger.isCurrentSnapshot(compareRevision)).toBe(false);
    expect(ledger.belongsToCurrentRoute(compareRevision)).toBe(true);
  });

  it('rejeita a revisão antiga assim que a rota avança', () => {
    const ledger = new ViewportRevisionLedger();
    ledger.beginSession();
    const previousRouteRevision = ledger.recordSnapshot();
    ledger.advanceRoute();

    expect(ledger.belongsToCurrentRoute(previousRouteRevision)).toBe(false);
    expect(ledger.belongsToCurrentRoute(ledger.recordSnapshot())).toBe(true);
  });

  it('invalida todas as revisões ao trocar a sessão do frame', () => {
    const ledger = new ViewportRevisionLedger();
    ledger.beginSession();
    const staleRevision = ledger.recordSnapshot();
    ledger.beginSession();

    expect(ledger.revision).toBe(0);
    expect(ledger.belongsToCurrentRoute(staleRevision)).toBe(false);
  });

  it('não confirma snapshot antigo quando handlers resolvem fora de ordem', async () => {
    let activeRevision = 1;
    const acknowledgements: number[] = [];
    let resolveFirst!: () => void;
    let resolveSecond!: () => void;
    const first = new Promise<void>((resolve) => {
      resolveFirst = resolve;
    });
    const second = new Promise<void>((resolve) => {
      resolveSecond = resolve;
    });
    const applyFirst = applyAndAcknowledgeLatestSnapshot({
      revision: 1,
      apply: () => first,
      isCurrent: (candidate) => candidate === activeRevision,
      acknowledge: (candidate) => acknowledgements.push(candidate)
    });
    activeRevision = 2;
    const applySecond = applyAndAcknowledgeLatestSnapshot({
      revision: 2,
      apply: () => second,
      isCurrent: (candidate) => candidate === activeRevision,
      acknowledge: (candidate) => acknowledgements.push(candidate)
    });

    resolveFirst();
    await applyFirst;
    expect(acknowledgements).toEqual([]);
    resolveSecond();
    await applySecond;
    expect(acknowledgements).toEqual([2]);
  });
});
