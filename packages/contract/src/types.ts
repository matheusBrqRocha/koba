export type ControlKind = 'toggle' | 'select' | 'number' | 'text' | 'json';

export interface ControlSpec {
  readonly name: string;
  readonly kind: ControlKind;
  readonly default: unknown;
  readonly options?: readonly string[];
  readonly docs?: string;
}

export interface EventSpec {
  readonly event: string;
  readonly reactProp: string;
}

export interface SlotSpec {
  readonly name: string;
  readonly docs?: string;
  readonly defaultContent: string;
}

export interface CatalogComponent {
  readonly key: string;
  readonly tag: string;
  readonly name: string;
  readonly description: string;
  readonly reactExport: string;
  readonly props: readonly ControlSpec[];
  readonly events: readonly EventSpec[];
  readonly slots: readonly SlotSpec[];
  readonly initialArgs: Readonly<Record<string, unknown>>;
}

export type Framework = 'react' | 'angular';

export interface RuntimeSpec {
  readonly id: string;
  readonly framework: Framework;
  readonly version: string;
  readonly label: string;
  readonly module: string;
}

export interface CompareState {
  componentKey: string;
  props: Record<string, unknown>;
  slots: Record<string, string>;
  left: string;
  right: string;
}

export type CompareStateChange = (state: CompareState) => void;
