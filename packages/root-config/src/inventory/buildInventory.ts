import type { CatalogComponent } from '../catalog/types';
import type {
  InventoryFilters,
  InventoryItem,
  InventorySummary,
  SampleInventorySnapshot
} from './types';

const normalizeSearchText = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('pt-BR')
    .trim();

const toDisplayName = (tag: string): string =>
  tag
    .replace(/^tgr-/, '')
    .split('-')
    .filter(Boolean)
    .map((segment) => segment[0].toLocaleUpperCase('pt-BR') + segment.slice(1))
    .join(' ');

export const buildInventory = (
  snapshot: SampleInventorySnapshot,
  catalog: readonly CatalogComponent[]
): readonly InventoryItem[] => {
  const catalogByTag = new Map(catalog.map((component) => [component.tag, component]));

  return snapshot.entries
    .map((entry): InventoryItem => {
      const catalogComponent = catalogByTag.get(entry.tag);
      return {
        ...entry,
        key: entry.tag.replace(/^tgr-/, ''),
        name: catalogComponent?.name || toDisplayName(entry.tag),
        availability: catalogComponent ? 'available' : 'sample-only',
        ...(catalogComponent ? { catalogComponent } : {})
      };
    })
    .sort((left, right) => left.name.localeCompare(right.name, 'pt-BR'));
};

export const filterInventory = (
  inventory: readonly InventoryItem[],
  filters: InventoryFilters
): readonly InventoryItem[] => {
  const query = normalizeSearchText(filters.query);

  return inventory.filter((item) => {
    if (filters.availability !== 'all' && item.availability !== filters.availability) {
      return false;
    }
    if (filters.category !== 'all' && !item.categories.includes(filters.category)) {
      return false;
    }
    if (!query) {
      return true;
    }

    return normalizeSearchText([item.name, item.tag, ...item.categories].join(' ')).includes(query);
  });
};

export const getInventorySummary = (inventory: readonly InventoryItem[]): InventorySummary => {
  const available = inventory.filter((item) => item.availability === 'available').length;
  return {
    total: inventory.length,
    available,
    sampleOnly: inventory.length - available
  };
};

export const getInventoryCategories = (inventory: readonly InventoryItem[]): readonly string[] =>
  Array.from(new Set(inventory.flatMap((item) => item.categories))).sort((left, right) =>
    left.localeCompare(right, 'pt-BR')
  );
