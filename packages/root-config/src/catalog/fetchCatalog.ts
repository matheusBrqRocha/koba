import type { CatalogComponent } from './types';

let cachedCatalog: Promise<readonly CatalogComponent[]> | null = null;

export const fetchCatalog = (): Promise<readonly CatalogComponent[]> => {
  if (!cachedCatalog) {
    cachedCatalog = fetch('/catalog.json', { cache: 'no-store' })
      .then((response) => (response.ok ? (response.json() as Promise<CatalogComponent[]>) : []))
      .catch(() => []);
  }
  return cachedCatalog;
};
