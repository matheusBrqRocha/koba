export interface CompareState {
  componentKey: string;
  props: Record<string, unknown>;
  slots: Record<string, string>;
}

export type CompareStateChange = (state: CompareState) => void;
