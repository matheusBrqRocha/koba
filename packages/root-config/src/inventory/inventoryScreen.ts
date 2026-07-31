import type { CatalogComponent } from '../catalog/types';
import {
  buildInventory,
  filterInventory,
  getInventoryCategories,
  getInventorySummary
} from './buildInventory';
import type {
  InventoryAvailability,
  InventoryFilters,
  InventoryItem,
  SampleInventorySnapshot
} from './types';

const escapeHtml = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');

const buildIntroMarkup = (): string => `
  <header class="koba-inventory__intro">
    <p class="koba-inventory__eyebrow">Migração do Sample Web</p>
    <h1 class="koba-inventory__title">Inventário de componentes</h1>
    <p class="koba-inventory__subtitle">
      Veja o que existia no Sample Web e o que já pode ser validado no artefato Tangerina carregado pelo Koba.
    </p>
  </header>`;

const buildCategoriesMarkup = (item: InventoryItem): string =>
  item.categories
    .map((category) => `<span class="koba-inventory-card__category">${escapeHtml(category)}</span>`)
    .join('');

const buildCardContent = (item: InventoryItem): string => `
  <span class="koba-inventory-card__header">
    <code class="koba-inventory-card__tag">${escapeHtml(item.tag)}</code>
    <span class="koba-inventory-card__status koba-inventory-card__status--${item.availability}">
      ${item.availability === 'available' ? 'Disponível no Koba' : 'Somente no Sample'}
    </span>
  </span>
  <h3 class="koba-inventory-card__name">${escapeHtml(item.name)}</h3>
  <span class="koba-inventory-card__categories">${buildCategoriesMarkup(item)}</span>
  ${
    item.availability === 'available'
      ? `<span class="koba-inventory-card__description">${escapeHtml(
          item.catalogComponent?.description || 'Disponível para validação nos runtimes do Koba.'
        )}</span>
         <span class="koba-inventory-card__action">Abrir comparação <span aria-hidden="true">→</span></span>`
      : '<span class="koba-inventory-card__description">Ainda não disponível no artefato atual.</span>'
  }`;

const buildInventoryItemMarkup = (item: InventoryItem): string => {
  if (item.availability === 'available') {
    return `
      <li class="koba-inventory__item">
        <a
          href="/compare/${encodeURIComponent(item.catalogComponent?.key ?? item.key)}"
          data-koba-nav
          data-inventory-item="${escapeHtml(item.tag)}"
          class="koba-inventory-card koba-inventory-card--available"
          aria-label="Abrir comparação de ${escapeHtml(item.name)}"
        >
          ${buildCardContent(item)}
        </a>
      </li>`;
  }

  return `
    <li class="koba-inventory__item">
      <article
        data-inventory-item="${escapeHtml(item.tag)}"
        class="koba-inventory-card koba-inventory-card--sample-only"
      >
        ${buildCardContent(item)}
      </article>
    </li>`;
};

const resultMessage = (count: number): string => {
  if (count === 0) {
    return 'Nenhum componente encontrado';
  }
  return count === 1 ? '1 componente encontrado' : `${count} componentes encontrados`;
};

export const renderInventoryScreen = (
  container: HTMLElement,
  catalog: readonly CatalogComponent[],
  snapshot: SampleInventorySnapshot
): (() => void) => {
  if (snapshot.entries.length === 0) {
    container.innerHTML = `
      ${buildIntroMarkup()}
      <section class="koba-inventory__error" role="status" data-inventory-error>
        <strong>Inventário não gerado</strong>
        <span>Execute <code>pnpm inventory:sample</code> e recarregue a página.</span>
      </section>`;
    return () => undefined;
  }

  const inventory = buildInventory(snapshot, catalog);
  const summary = getInventorySummary(inventory);
  const categories = getInventoryCategories(inventory);
  let filters: InventoryFilters = { query: '', availability: 'all', category: 'all' };

  container.innerHTML = `
    ${buildIntroMarkup()}

    <section class="koba-inventory__coverage" aria-label="Resumo da cobertura">
      <dl class="koba-inventory__coverage-list" data-inventory-coverage-list>
        <div class="koba-inventory__metric" data-inventory-total>
          <dt>no Sample Web</dt>
          <dd><strong>${summary.total}</strong></dd>
        </div>
        <div class="koba-inventory__metric koba-inventory__metric--available" data-inventory-available>
          <dt>disponíveis no Koba</dt>
          <dd><strong>${summary.available}</strong></dd>
        </div>
        <div class="koba-inventory__metric koba-inventory__metric--pending" data-inventory-sample-only>
          <dt>somente no Sample</dt>
          <dd><strong>${summary.sampleOnly}</strong></dd>
        </div>
      </dl>
      <div class="koba-inventory__progress">
        <progress
          max="${summary.total}"
          value="${summary.available}"
          aria-label="${summary.available} de ${summary.total} componentes disponíveis no Koba"
        ></progress>
      </div>
    </section>

    ${
      catalog.length === 0
        ? `<p class="koba-inventory__notice" role="status">
             O manifesto do DS não foi carregado. O inventário continua disponível, mas todos os itens aparecem como somente no Sample.
           </p>`
        : ''
    }

    <section class="koba-inventory__toolbar" aria-label="Buscar e filtrar inventário">
      <label class="koba-inventory__search">
        <span>Buscar componente</span>
        <input
          type="search"
          placeholder="Nome, tag ou categoria"
          autocomplete="off"
          data-inventory-search
        />
      </label>

      <div class="koba-inventory__availability-field">
        <span id="koba-inventory-availability-label">Disponibilidade</span>
        <div
          class="koba-inventory__availability"
          role="group"
          aria-labelledby="koba-inventory-availability-label"
        >
          <button type="button" data-inventory-availability="all" aria-pressed="true">Todos</button>
          <button type="button" data-inventory-availability="available" aria-pressed="false">Disponíveis</button>
          <button type="button" data-inventory-availability="sample-only" aria-pressed="false">Somente no Sample</button>
        </div>
      </div>

      <label class="koba-inventory__category">
        <span>Categoria</span>
        <select data-inventory-category>
          <option value="all">Todas as categorias</option>
          ${categories.map((category) => `<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`).join('')}
        </select>
      </label>

      <button type="button" class="koba-inventory__clear" data-inventory-clear hidden>Limpar filtros</button>
    </section>

    <div class="koba-inventory__result-heading">
      <h2
        id="koba-inventory-results-title"
        data-inventory-results
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        ${resultMessage(inventory.length)}
      </h2>
    </div>
    <ul
      class="koba-inventory__grid"
      data-inventory-list
      aria-labelledby="koba-inventory-results-title"
    ></ul>`;

  const searchInput = container.querySelector<HTMLInputElement>('[data-inventory-search]')!;
  const categorySelect = container.querySelector<HTMLSelectElement>('[data-inventory-category]')!;
  const clearButton = container.querySelector<HTMLButtonElement>('[data-inventory-clear]')!;
  const results = container.querySelector<HTMLElement>('[data-inventory-results]')!;
  const list = container.querySelector<HTMLElement>('[data-inventory-list]')!;
  const availabilityButtons = Array.from(
    container.querySelectorAll<HTMLButtonElement>('[data-inventory-availability]')
  );
  const cleanups: Array<() => void> = [];

  const listen = <TElement extends Element>(
    element: TElement,
    type: string,
    listener: EventListener
  ): void => {
    element.addEventListener(type, listener);
    cleanups.push(() => element.removeEventListener(type, listener));
  };

  const update = (): void => {
    const filtered = filterInventory(inventory, filters);
    results.textContent = resultMessage(filtered.length);
    clearButton.hidden =
      filters.query.length === 0 && filters.availability === 'all' && filters.category === 'all';
    availabilityButtons.forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.inventoryAvailability === filters.availability));
    });
    list.innerHTML =
      filtered.length > 0
        ? filtered.map(buildInventoryItemMarkup).join('')
        : `<li class="koba-inventory__empty" data-inventory-empty>
             <strong>Nenhum componente encontrado</strong>
             <span>Ajuste a busca ou limpe os filtros para ver todo o inventário.</span>
           </li>`;
  };

  listen(searchInput, 'input', () => {
    filters = { ...filters, query: searchInput.value };
    update();
  });

  listen(categorySelect, 'change', () => {
    filters = { ...filters, category: categorySelect.value };
    update();
  });

  availabilityButtons.forEach((button) => {
    listen(button, 'click', () => {
      filters = {
        ...filters,
        availability: button.dataset.inventoryAvailability as InventoryAvailability | 'all'
      };
      update();
    });
  });

  listen(clearButton, 'click', () => {
    filters = { query: '', availability: 'all', category: 'all' };
    searchInput.value = '';
    categorySelect.value = 'all';
    update();
    searchInput.focus();
  });

  update();

  return () => cleanups.splice(0).forEach((cleanup) => cleanup());
};

let activeContainer: HTMLElement | null = null;
let disposeActiveScreen: (() => void) | undefined;

export const syncInventoryScreen = (
  catalog: readonly CatalogComponent[],
  snapshot: SampleInventorySnapshot
): void => {
  const container = document.getElementById('koba-inventory');

  if (!container) {
    disposeActiveScreen?.();
    disposeActiveScreen = undefined;
    activeContainer = null;
    return;
  }

  if (activeContainer === container) {
    return;
  }

  disposeActiveScreen?.();
  activeContainer = container;
  disposeActiveScreen = renderInventoryScreen(container, catalog, snapshot);
};
