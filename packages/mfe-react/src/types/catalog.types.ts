import type { CatalogComponent } from '@koba/contract';

export type { CatalogComponent, ControlKind, ControlSpec, EventSpec, SlotSpec } from '@koba/contract';

export interface KobaMfeProps {
  catalog?: readonly CatalogComponent[];
  isCompare?: boolean;
}

export interface CatalogListProps {
  catalog: readonly CatalogComponent[];
  basePath: string;
  actionText: string;
}
