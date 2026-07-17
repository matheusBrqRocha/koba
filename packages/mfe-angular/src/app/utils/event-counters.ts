import type { EventCounter, EventLogEntry } from '../types/compare.types';

export const accumulateEvent = (current: readonly EventCounter[], entry: EventLogEntry): EventCounter[] => {
  const firedAt = Date.now();
  const index = current.findIndex((counter) => counter.event === entry.event);
  if (index === -1) {
    return [...current, { event: entry.event, count: 1, lastDetail: entry.detail, lastAt: firedAt }];
  }
  const next = current.slice();
  next[index] = { ...next[index], count: next[index].count + 1, lastDetail: entry.detail, lastAt: firedAt };
  return next;
};

export const resolveLastEvent = (counters: readonly EventCounter[]): string =>
  counters.reduce((latest, counter) => (counter.lastAt > latest.lastAt ? counter : latest)).event;
