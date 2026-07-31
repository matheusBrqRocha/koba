import type { CatalogComponent } from '../catalog/types';
import { storybookReferenceMarkup } from '../catalog/presentation';
import { runtimeCoverageText } from '@koba/contract';
import type { CompareState } from './types';
import {
  cancelPendingUrlWrite,
  COMPARE_STATE_EVENT,
  defaultCompareState,
  parseCompareState,
  publishCompareState
} from './compareState';
import { renderComparePanel } from './comparePanel';
import { renderVerifyPanel } from './verifyPanel';
import {
  getCurrentEnvironmentState,
  getParticipatingEnvironmentRuntimes
} from '../environment/environmentController';

interface CompareDetailContainers {
  heading: HTMLElement;
  panel: HTMLElement;
  verify: HTMLElement;
}

let disposeActiveSession: (() => void) | undefined;

export const suspendCompareScreen = (): void => {
  disposeActiveSession?.();
  disposeActiveSession = undefined;
  const detail = document.getElementById('koba-compare-detail');
  if (detail) {
    delete detail.dataset.kobaComponent;
  }
};

const getComparePathKey = (): string | null => {
  const segments = window.location.pathname.split('/').filter(Boolean);
  return segments[0] === 'compare' ? (segments[1] ?? null) : null;
};

const buildCatalogCardMarkup = (component: CatalogComponent): string => `
  <a href="/compare/${component.key}" data-koba-nav class="koba-catalog-card">
    <span class="koba-catalog-card__tag">${component.tag}</span>
    <span class="koba-catalog-card__name">${component.name}</span>
    <span class="koba-catalog-card__description">${component.description}</span>
    <span class="koba-catalog-card__coverage">${runtimeCoverageText(component)}</span>
    <span class="koba-catalog-card__action">Comparar lado a lado →</span>
  </a>`;

const renderCatalogList = (container: HTMLElement, catalog: readonly CatalogComponent[]): void => {
  container.innerHTML = `
    <header class="koba-compare__intro">
      <p class="koba-compare__badge">Comparação lado a lado</p>
      <h1 class="koba-compare__title">Escolha um componente para comparar</h1>
      <p class="koba-compare__subtitle">
        O componente selecionado será renderizado simultaneamente como Web Component puro, React e
        Angular. Os três consumidores recebem exatamente o mesmo estado a partir de um único painel.
      </p>
    </header>
    <div class="koba-catalog">${catalog.map(buildCatalogCardMarkup).join('')}</div>`;
};

const renderHeading = (container: HTMLElement, component: CatalogComponent): void => {
  container.innerHTML = `
    <a href="/compare" data-koba-nav class="koba-compare__back">← Todos os componentes</a>
    <h1 class="koba-compare__title">${component.name} <code>${component.tag}</code></h1>
    <p class="koba-compare__subtitle">
      O Web Component puro é o baseline. React e Angular recebem os mesmos valores por seus wrappers,
      tornando divergências visuais, comportamentais e de eventos diretamente observáveis.
    </p>
    ${storybookReferenceMarkup(component)}`;
};

const mountCompareDetail = (
  containers: CompareDetailContainers,
  component: CatalogComponent
): (() => void) => {
  renderHeading(containers.heading, component);

  const fallbackState = defaultCompareState(component);
  const initialState = parseCompareState(window.location.search, fallbackState);

  // Último estado publicado, sem a defasagem de 250ms do history.replaceState —
  // mesmo padrão de assinatura do useCompareStage nos MFEs.
  let currentState: CompareState = initialState;
  const stateListener = (event: Event): void => {
    currentState = (event as CustomEvent<CompareState>).detail;
  };
  window.addEventListener(COMPARE_STATE_EVENT, stateListener);

  renderComparePanel(containers.panel, component, initialState, publishCompareState);
  const disposeVerify = renderVerifyPanel(
    containers.verify,
    () => currentState,
    undefined,
    getCurrentEnvironmentState,
    getParticipatingEnvironmentRuntimes
  );
  publishCompareState(initialState);

  return () => {
    window.removeEventListener(COMPARE_STATE_EVENT, stateListener);
    cancelPendingUrlWrite();
    disposeVerify();
  };
};

export const syncCompareScreen = (catalog: readonly CatalogComponent[]): void => {
  const listContainer = document.getElementById('koba-compare-list');
  const detailContainer = document.getElementById('koba-compare-detail');
  const headingContainer = document.getElementById('koba-compare-heading');
  const panelContainer = document.getElementById('koba-compare-panel');
  const verifyContainer = document.getElementById('koba-verify-panel');

  if (!listContainer || !detailContainer || !headingContainer || !panelContainer || !verifyContainer) {
    return;
  }

  const componentKey = getComparePathKey();
  const component = catalog.find((entry) => entry.key === componentKey);

  if (!component) {
    suspendCompareScreen();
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
  disposeActiveSession = mountCompareDetail(
    { heading: headingContainer, panel: panelContainer, verify: verifyContainer },
    component
  );
};
