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

export interface KobaMfeProps {
  catalog?: readonly CatalogComponent[];
  isCompare?: boolean;
}

export interface CatalogListProps {
  catalog: readonly CatalogComponent[];
  basePath: string;
  actionText: string;
}
