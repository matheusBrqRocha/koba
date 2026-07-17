import { useCallback, useState } from 'react';

export interface EventCounter {
  event: string;
  count: number;
  lastDetail: unknown;
  lastAt: number;
}

export const useEventLog = () => {
  const [counters, setCounters] = useState<readonly EventCounter[]>([]);

  const logEvent = useCallback((event: string, detail: unknown) => {
    setCounters((current) => {
      const firedAt = Date.now();
      const index = current.findIndex((counter) => counter.event === event);
      if (index === -1) {
        return [...current, { event, count: 1, lastDetail: detail, lastAt: firedAt }];
      }
      const next = current.slice();
      next[index] = { ...next[index], count: next[index].count + 1, lastDetail: detail, lastAt: firedAt };
      return next;
    });
  }, []);

  return { counters, logEvent };
};
