export type { CatalogComponent, ControlKind, ControlSpec, EventSpec, SlotSpec } from '@koba/contract';

export type MfeView =
  | { kind: 'list' }
  | { kind: 'playground'; componentKey: string }
  | { kind: 'compare-stage'; componentKey: string }
  | { kind: 'compare-idle' }
  | { kind: 'not-found'; componentKey: string };
