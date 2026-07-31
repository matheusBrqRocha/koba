import { describe, expect, it, vi } from 'vitest';
import {
  createDeferredSnapshotApplicator,
  shouldAcknowledgeInitialSnapshot
} from '../deferredSnapshotApplicator';

describe('deferredSnapshotApplicator', () => {
  it('retém somente o snapshot mais novo até existir handler e não confirma o inicial obsoleto', async () => {
    let currentRevision = 1;
    const applied: number[] = [];
    const acknowledged: number[] = [];
    const applicator = createDeferredSnapshotApplicator<number>({
      isCurrent: (candidate) => candidate === currentRevision,
      acknowledge: ({ revision }) => acknowledged.push(revision)
    });

    currentRevision = 2;
    await applicator.receive({ revision: 2, value: 2 });

    expect(applied).toEqual([]);
    expect(acknowledged).toEqual([]);
    expect(shouldAcknowledgeInitialSnapshot(1, currentRevision)).toBe(false);

    await applicator.setHandler(async (value) => {
      applied.push(value);
    });

    expect(applied).toEqual([2]);
    expect(acknowledged).toEqual([2]);
  });

  it('não confirma uma aplicação que se tornou obsoleta enquanto aguardava', async () => {
    let currentRevision = 2;
    let releaseSecond: (() => void) | undefined;
    const acknowledged = vi.fn();
    const applicator = createDeferredSnapshotApplicator<number>({
      isCurrent: (candidate) => candidate === currentRevision,
      acknowledge: acknowledged
    });
    await applicator.setHandler(async (value) => {
      if (value === 2) {
        await new Promise<void>((resolve) => {
          releaseSecond = resolve;
        });
      }
    });

    const second = applicator.receive({ revision: 2, value: 2 });
    currentRevision = 3;
    const third = applicator.receive({ revision: 3, value: 3 });
    releaseSecond?.();
    await Promise.all([second, third]);

    expect(acknowledged).toHaveBeenCalledTimes(1);
    expect(acknowledged).toHaveBeenCalledWith(
      expect.objectContaining({ revision: 3 })
    );
  });
});
