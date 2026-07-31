import type { CatalogComponent } from '../catalog/types';
import { storybookReferenceMarkup } from '../catalog/presentation';
import { runtimeCoverageText } from '@koba/contract';
import {
  cancelPendingUrlWrite,
  defaultCompareState,
  parseCompareState,
  publishCompareState
} from '../compare/compareState';
import { renderComparePanel } from '../compare/comparePanel';

interface WcDetailContainers {
  readonly heading: HTMLElement;
  readonly panel: HTMLElement;
}

let disposeActiveSession: (() => void) | undefined;

export const suspendWcScreen = (): void => {
  disposeActiveSession?.();
  disposeActiveSession = undefined;
  const detail = document.getElementById('koba-wc-detail');
  if (detail) {
    delete detail.dataset.kobaComponent;
  }
};

const getWcPathKey = (): string | null => {
  const segments = window.location.pathname.split('/').filter(Boolean);
  return segments[0] === 'wc' ? (segments[1] ?? null) : null;
};

const buildCatalogCardMarkup = (component: CatalogComponent): string => `
  <a href="/wc/${component.key}" data-koba-nav class="koba-catalog-card koba-wc-catalog-card">
    <span class="koba-catalog-card__tag">${component.tag}</span>
    <span class="koba-catalog-card__name">${component.name}</span>
    <span class="koba-catalog-card__description">${component.description}</span>
    <span class="koba-catalog-card__coverage">${runtimeCoverageText(component)}</span>
    <span class="koba-catalog-card__action">Executar sem wrapper →</span>
  </a>`;

const renderCatalogList = (
  container: HTMLElement,
  catalog: readonly CatalogComponent[]
): void => {
  container.innerHTML = `
    <header class="koba-wc__intro">
      <p class="koba-wc__badge">Runtime nativa</p>
      <h1 class="koba-wc__title">Web Components sem wrappers</h1>
      <p class="koba-wc__subtitle">
        Inspecione a implementação base do Tangerina diretamente no navegador. Este ambiente
        valida propriedades DOM, slots e Custom Events sem reproduzir a documentação do Storybook.
      </p>
    </header>
    <div class="koba-catalog">${catalog.map(buildCatalogCardMarkup).join('')}</div>`;
};

const renderHeading = (container: HTMLElement, component: CatalogComponent): void => {
  container.innerHTML = `
    <a href="/wc" data-koba-nav class="koba-wc__back">← Todos os Web Components</a>
    <p class="koba-wc__badge">Execução direta · sem wrapper</p>
    <h1 class="koba-wc__title">${component.name} <code>${component.tag}</code></h1>
    <p class="koba-wc__subtitle">
      A tag abaixo é registrada pelo pacote <code>@gol-smiles/tangerina-web-core</code> e recebe
      valores por propriedades DOM. Eventos são observados diretamente no Custom Element.
    </p>
    ${storybookReferenceMarkup(component)}`;
};

const mountWcDetail = (
  containers: WcDetailContainers,
  component: CatalogComponent
): (() => void) => {
  renderHeading(containers.heading, component);

  const initialState = parseCompareState(
    window.location.search,
    defaultCompareState(component)
  );
  renderComparePanel(
    containers.panel,
    component,
    initialState,
    publishCompareState,
    {
      open: true,
      title: 'Propriedades e slots',
      hint: 'Os valores são atribuídos diretamente à instância do Custom Element selecionado.'
    }
  );
  publishCompareState(initialState);

  return cancelPendingUrlWrite;
};

export const syncWcScreen = (catalog: readonly CatalogComponent[]): void => {
  const listContainer = document.getElementById('koba-wc-list');
  const detailContainer = document.getElementById('koba-wc-detail');
  const headingContainer = document.getElementById('koba-wc-heading');
  const panelContainer = document.getElementById('koba-wc-panel');

  if (!listContainer || !detailContainer || !headingContainer || !panelContainer) {
    return;
  }

  const componentKey = getWcPathKey();
  const component = catalog.find((entry) => entry.key === componentKey);

  if (!component) {
    suspendWcScreen();
    listContainer.hidden = false;
    detailContainer.hidden = true;
    delete detailContainer.dataset.kobaComponent;
    if (listContainer.dataset.kobaRendered !== 'true') {
      renderCatalogList(listContainer, catalog);
      listContainer.dataset.kobaRendered = 'true';
    }
    return;
  }

  listContainer.hidden = true;
  detailContainer.hidden = false;

  if (detailContainer.dataset.kobaComponent === component.key) {
    return;
  }

  disposeActiveSession?.();
  detailContainer.dataset.kobaComponent = component.key;
  disposeActiveSession = mountWcDetail(
    { heading: headingContainer, panel: panelContainer },
    component
  );
};
