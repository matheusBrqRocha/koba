import { applyAndAcknowledgeLatestSnapshot } from './revisionLedger';

export interface DeferredRevision<T> {
  readonly revision: number;
  readonly value: T;
}

type RevisionHandler<T> = (value: T) => void | Promise<void>;

export const createDeferredSnapshotApplicator = <T>({
  isCurrent,
  acknowledge
}: {
  readonly isCurrent: (revision: number) => boolean;
  readonly acknowledge: (entry: DeferredRevision<T>) => void;
}) => {
  let handler: RevisionHandler<T> | undefined;
  let pending: DeferredRevision<T> | undefined;

  const apply = async (entry: DeferredRevision<T>): Promise<void> => {
    const activeHandler = handler;
    if (!activeHandler) {
      pending = entry;
      return;
    }
    await applyAndAcknowledgeLatestSnapshot({
      revision: entry.revision,
      apply: () => activeHandler(entry.value),
      isCurrent,
      acknowledge: () => acknowledge(entry)
    });
  };

  return {
    receive(entry: DeferredRevision<T>): Promise<void> {
      if (!handler) {
        pending = entry;
        return Promise.resolve();
      }
      return apply(entry);
    },
    setHandler(nextHandler: RevisionHandler<T>): Promise<void> {
      handler = nextHandler;
      const latestPending = pending;
      pending = undefined;
      return latestPending ? apply(latestPending) : Promise.resolve();
    },
    clear(): void {
      handler = undefined;
      pending = undefined;
    }
  };
};

export const shouldAcknowledgeInitialSnapshot = (
  initialRevision: number,
  currentRevision: number
): boolean => initialRevision === currentRevision;
