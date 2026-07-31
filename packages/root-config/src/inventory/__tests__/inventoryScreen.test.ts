import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CatalogComponent } from '../../catalog/types';
import { renderInventoryScreen } from '../inventoryScreen';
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

const get = <TElement extends Element>(selector: string): TElement => {
  const element = document.querySelector<TElement>(selector);
  if (!element) {
    throw new Error(`Elemento ausente: ${selector}`);
  }
  return element;
};

describe('renderInventoryScreen', () => {
  beforeEach(() => {
    document.body.innerHTML = '<main id="inventory"></main>';
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('renderiza resumo, controles e cards com ação somente para componente disponível', () => {
    renderInventoryScreen(get('#inventory'), [AVAILABLE_COMPONENT], SNAPSHOT);

    expect(get('h1').textContent).toBe('Inventário de componentes');
    expect(get('[data-inventory-total]').textContent).toContain('3');
    expect(get('[data-inventory-available]').textContent).toContain('1');
    expect(get('[data-inventory-sample-only]').textContent).toContain('2');
    expect(document.querySelectorAll('[data-inventory-item]')).toHaveLength(3);
    expect(document.querySelector('a[data-inventory-item="tgr-button-icon"]')?.getAttribute('href')).toBe(
      '/compare/button-icon'
    );
    expect(document.querySelector('a[data-inventory-item="tgr-modal"]')).toBeNull();
    expect(get('[data-inventory-item="tgr-modal"]').textContent).toContain('Ainda não disponível');
    expect(document.querySelectorAll('[data-inventory-item] h3')).toHaveLength(3);
    expect(get('progress').getAttribute('aria-label')).toBe('1 de 3 componentes disponíveis no Koba');
    expect(get('[data-inventory-list]').getAttribute('aria-labelledby')).toBe('koba-inventory-results-title');
    expect(get('[data-inventory-coverage-list]').tagName).toBe('DL');
    expect(document.querySelectorAll('[data-inventory-coverage-list] dt')).toHaveLength(3);
    expect(document.querySelectorAll('[data-inventory-coverage-list] dd')).toHaveLength(3);
    expect(get('[data-inventory-results]').getAttribute('role')).toBe('status');
    expect(get('[data-inventory-results]').getAttribute('aria-atomic')).toBe('true');
  });

  it('filtra por busca e anuncia a quantidade de resultados', () => {
    renderInventoryScreen(get('#inventory'), [AVAILABLE_COMPONENT], SNAPSHOT);
    const search = get<HTMLInputElement>('[data-inventory-search]');

    search.value = 'detalhes';
    search.dispatchEvent(new Event('input', { bubbles: true }));

    expect(document.querySelectorAll('[data-inventory-item]')).toHaveLength(1);
    expect(get('[data-inventory-item]').getAttribute('data-inventory-item')).toBe('tgr-modal');
    expect(get('[data-inventory-results]').textContent).toBe('1 componente encontrado');
    expect(get('[data-inventory-clear]').hasAttribute('hidden')).toBe(false);
  });

  it('combina filtro de disponibilidade e categoria e permite limpar', () => {
    renderInventoryScreen(get('#inventory'), [AVAILABLE_COMPONENT], SNAPSHOT);

    get<HTMLButtonElement>('[data-inventory-availability="sample-only"]').click();
    const category = get<HTMLSelectElement>('[data-inventory-category]');
    category.value = 'Feedback';
    category.dispatchEvent(new Event('change', { bubbles: true }));

    expect(document.querySelectorAll('[data-inventory-item]')).toHaveLength(1);
    expect(get('[data-inventory-item]').getAttribute('data-inventory-item')).toBe('tgr-toast');
    expect(get('[data-inventory-availability="sample-only"]').getAttribute('aria-pressed')).toBe('true');

    get<HTMLButtonElement>('[data-inventory-clear]').click();

    expect(document.querySelectorAll('[data-inventory-item]')).toHaveLength(3);
    expect(get<HTMLInputElement>('[data-inventory-search]').value).toBe('');
    expect(get<HTMLSelectElement>('[data-inventory-category]').value).toBe('all');
    expect(get('[data-inventory-availability="all"]').getAttribute('aria-pressed')).toBe('true');
  });

  it('mostra um estado vazio acionável quando nenhum item corresponde aos filtros', () => {
    renderInventoryScreen(get('#inventory'), [AVAILABLE_COMPONENT], SNAPSHOT);
    const search = get<HTMLInputElement>('[data-inventory-search]');

    search.value = 'inexistente';
    search.dispatchEvent(new Event('input', { bubbles: true }));

    expect(document.querySelectorAll('[data-inventory-item]')).toHaveLength(0);
    expect(get('[data-inventory-empty]').textContent).toContain('Nenhum componente encontrado');
    expect(get('[data-inventory-results]').textContent).toBe('Nenhum componente encontrado');
  });

  it('orienta a regeneração quando o snapshot está vazio', () => {
    const emptySnapshot: SampleInventorySnapshot = { ...SNAPSHOT, entries: [] };

    renderInventoryScreen(get('#inventory'), [], emptySnapshot);

    expect(get('[data-inventory-error]').textContent).toContain('pnpm inventory:sample');
    expect(get('h1').textContent).toBe('Inventário de componentes');
    expect(document.querySelector('[data-inventory-search]')).toBeNull();
  });
});
