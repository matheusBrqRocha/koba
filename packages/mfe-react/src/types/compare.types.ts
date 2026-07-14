export interface CompareState {
  componentKey: string;
  props: Record<string, unknown>;
  slots: Record<string, string>;
}

export interface CompareStage {
  state: CompareState;
}
