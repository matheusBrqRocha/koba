export interface CompareState {
  componentKey: string;
  props: Record<string, unknown>;
  slots: Record<string, string>;
}

export interface EventLogEntry {
  event: string;
  detail: unknown;
}
