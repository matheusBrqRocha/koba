import type { CatalogComponent } from '../catalog/types';

export interface SampleInventoryEntry {
  readonly tag: `tgr-${string}`;
  readonly categories: readonly string[];
  readonly sourceFiles: readonly string[];
}

export interface SampleInventorySnapshot {
  readonly schemaVersion: 1;
  readonly source: 'golsmiles-web-tangerina-ds-sample';
  readonly sourceDigest: string;
  readonly entries: readonly SampleInventoryEntry[];
}

export type InventoryAvailability = 'available' | 'sample-only';

export interface InventoryItem extends SampleInventoryEntry {
  readonly key: string;
  readonly name: string;
  readonly availability: InventoryAvailability;
  readonly catalogComponent?: CatalogComponent;
}

export interface InventoryFilters {
  readonly query: string;
  readonly availability: 'all' | InventoryAvailability;
  readonly category: 'all' | string;
}

export interface InventorySummary {
  readonly total: number;
  readonly available: number;
  readonly sampleOnly: number;
}
