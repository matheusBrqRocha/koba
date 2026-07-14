import { signal } from '@angular/core';
import type { CatalogComponent } from './types/catalog.types';

export const kobaCatalog = signal<readonly CatalogComponent[]>([]);
export const kobaIsCompare = signal(false);
