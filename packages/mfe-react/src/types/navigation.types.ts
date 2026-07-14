export interface KobaLocation {
  pathname: string;
  search: string;
}

export type MfeView =
  | { kind: 'list' }
  | { kind: 'playground'; componentKey: string }
  | { kind: 'compare-stage'; componentKey: string }
  | { kind: 'compare-idle' }
  | { kind: 'not-found'; componentKey: string };
