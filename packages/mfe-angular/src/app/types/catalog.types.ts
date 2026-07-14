export type ControlKind = 'toggle' | 'select' | 'number' | 'text' | 'json';

export interface ControlSpec {
  name: string;
  kind: ControlKind;
  default: unknown;
  options?: readonly string[];
  docs?: string;
}

export interface EventSpec {
  event: string;
  reactProp: string;
}

export interface SlotSpec {
  name: string;
  docs?: string;
  defaultContent: string;
}

export interface CatalogComponent {
  key: string;
  tag: string;
  name: string;
  description: string;
  reactExport: string;
  props: readonly ControlSpec[];
  events: readonly EventSpec[];
  slots: readonly SlotSpec[];
  initialArgs: Readonly<Record<string, unknown>>;
}

export type MfeView =
  | { kind: 'list' }
  | { kind: 'playground'; componentKey: string }
  | { kind: 'compare-stage'; componentKey: string }
  | { kind: 'compare-idle' }
  | { kind: 'not-found'; componentKey: string };
