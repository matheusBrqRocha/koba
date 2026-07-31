import { describe, expect, it } from 'vitest';
import type { CatalogComponent } from '../../catalog/types';
import { buildInventory, filterInventory, getInventoryCategories, getInventorySummary } from '../buildInventory';
import type { SampleInventorySnapshot } from '../types';

const SNAPSHOT: SampleInventorySnapshot = {
  schemaVersion: 1,
  source: 'golsmiles-web-tangerina-ds-sample',
  sourceDigest: 'abc123',
  entries: [
    {
      tag: 'tgr-button-icon',
      categories: ['Action'],
      sourceFiles: ['src/components/ActionSection/index.tsx']
    },
    {
      tag: 'tgr-modal',
      categories: ['Container', 'Detalhes'],
      sourceFiles: ['src/components/DetailsSection/index.tsx']
    },
    {
      tag: 'tgr-toast',
      categories: ['Feedback'],
      sourceFiles: ['src/components/FeedbackSection/index.tsx']
    }
  ]
};

const AVAILABLE_COMPONENT: CatalogComponent = {
  key: 'button-icon',
  tag: 'tgr-button-icon',
  name: 'Button Icon',
  description: 'Botão de ícone.',
  reactExport: 'TgrButtonIcon',
  props: [],
  events: [],
  slots: [],
  initialArgs: {}
};

describe('domínio do inventário', () => {
  it('cruza o snapshot com o catálogo atual e calcula os totais completos', () => {
    const inventory = buildInventory(SNAPSHOT, [AVAILABLE_COMPONENT]);

    expect(inventory.map(({ tag, availability }) => ({ tag, availability }))).toEqual([
      { tag: 'tgr-button-icon', availability: 'available' },
      { tag: 'tgr-modal', availability: 'sample-only' },
      { tag: 'tgr-toast', availability: 'sample-only' }
    ]);
    expect(inventory[0].catalogComponent).toBe(AVAILABLE_COMPONENT);
    expect(getInventorySummary(inventory)).toEqual({ total: 3, available: 1, sampleOnly: 2 });
  });

  it('busca por tag, nome e categoria ignorando caixa e acentos', () => {
    const inventory = buildInventory(SNAPSHOT, [AVAILABLE_COMPONENT]);

    expect(filterInventory(inventory, { query: 'BUTTON', availability: 'all', category: 'all' })).toHaveLength(1);
    expect(filterInventory(inventory, { query: 'modal', availability: 'all', category: 'all' })[0].name).toBe('Modal');
    expect(filterInventory(inventory, { query: 'detalhes', availability: 'all', category: 'all' })[0].tag).toBe(
      'tgr-modal'
    );
  });

  it('combina disponibilidade e categoria sem alterar o inventário original', () => {
    const inventory = buildInventory(SNAPSHOT, [AVAILABLE_COMPONENT]);
    const filtered = filterInventory(inventory, {
      query: '',
      availability: 'sample-only',
      category: 'Feedback'
    });

    expect(filtered.map((item) => item.tag)).toEqual(['tgr-toast']);
    expect(getInventorySummary(inventory)).toEqual({ total: 3, available: 1, sampleOnly: 2 });
  });

  it('expõe categorias únicas em ordem alfabética', () => {
    const inventory = buildInventory(SNAPSHOT, [AVAILABLE_COMPONENT]);

    expect(getInventoryCategories(inventory)).toEqual(['Action', 'Container', 'Detalhes', 'Feedback']);
  });
});
