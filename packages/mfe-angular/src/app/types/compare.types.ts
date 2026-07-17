export type { CompareState } from '@koba/contract';

export interface EventLogEntry {
  event: string;
  detail: unknown;
}

export interface EventCounter {
  event: string;
  count: number;
  lastDetail: unknown;
  lastAt: number;
}
