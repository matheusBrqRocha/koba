import { DEFAULT_LEFT, DEFAULT_RIGHT } from '@koba/contract';
import type { CatalogComponent } from '../catalog/types';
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
import { mountRuntime, resolveRuntimeId, type MountedRuntime, type MountRuntimeDeps } from './paneMount';

interface CompareDetailContainers {
  heading: HTMLElement;
  panel: HTMLElement;
  verify: HTMLElement;
  paneLeft: HTMLElement;
  paneRight: HTMLElement;
}

let disposeActiveSession: (() => void) | undefined;

const getComparePathKey = (): string | null => {
  const segments = window.location.pathname.split('/').filter(Boolean);
  return segments[0] === 'compare' ? (segments[1] ?? null) : null;
};

const buildCatalogCardMarkup = (component: CatalogComponent): string => `
  <a href="/compare/${component.key}" data-koba-nav class="koba-catalog-card">
    <span class="koba-catalog-card__tag">${component.tag}</span>
    <span class="koba-catalog-card__name">${component.name}</span>
    <span class="koba-catalog-card__description">${component.description}</span>
    <span class="koba-catalog-card__action">Comparar lado a lado →</span>
  </a>`;

const renderCatalogList = (container: HTMLElement, catalog: readonly CatalogComponent[]): void => {
  container.innerHTML = `
    <header class="koba-compare__intro">
      <p class="koba-compare__badge">Comparação lado a lado</p>
      <h1 class="koba-compare__title">Escolha um componente para comparar</h1>
      <p class="koba-compare__subtitle">
        O componente selecionado será renderizado simultaneamente em duas versões de framework,
        e os dois lados receberão exatamente as mesmas propriedades a partir de um único painel.
      </p>
    </header>
    <div class="koba-catalog">${catalog.map(buildCatalogCardMarkup).join('')}</div>`;
};

const renderHeading = (container: HTMLElement, component: CatalogComponent): void => {
  container.innerHTML = `
    <a href="/compare" data-koba-nav class="koba-compare__back">← Todos os componentes</a>
    <h1 class="koba-compare__title">${component.name} <code>${component.tag}</code></h1>
    <p class="koba-compare__subtitle">
      Mesmo Web Component, mesmos valores — qualquer diferença visual ou de comportamento entre os
      lados indica bug de wrapper.
    </p>`;
};

const createPaneController = (
  side: 'left' | 'right',
  host: HTMLElement,
  componentKey: string,
  catalog: readonly CatalogComponent[],
  deps: MountRuntimeDeps
) => {
  let mounted: MountedRuntime | undefined;
  let syncing: Promise<void> = Promise.resolve();

  const sync = (runtimeId: string): void => {
    const target = resolveRuntimeId(runtimeId, side);
    syncing = syncing.then(async () => {
      if (mounted?.runtimeId === target) {
        return;
      }
      if (mounted) {
        await mounted.parcel.unmount().catch(() => undefined);
        mounted = undefined;
      }
      mounted = await mountRuntime(host, target, side, componentKey, catalog, deps).catch(() => undefined);
    });
  };

  const dispose = (): void => {
    void syncing.then(async () => {
      if (mounted) {
        await mounted.parcel.unmount().catch(() => undefined);
        mounted = undefined;
      }
    });
  };

  return { sync, dispose };
};

const mountCompareDetail = (
  containers: CompareDetailContainers,
  component: CatalogComponent,
  catalog: readonly CatalogComponent[],
  deps: MountRuntimeDeps
): (() => void) => {
  renderHeading(containers.heading, component);

  const fallbackState = defaultCompareState(component);
  const initialState = parseCompareState(window.location.search, fallbackState);

  const leftPane = createPaneController('left', containers.paneLeft, component.key, catalog, deps);
  const rightPane = createPaneController('right', containers.paneRight, component.key, catalog, deps);

  // Último estado publicado, sem a defasagem de 250ms do history.replaceState —
  // mesmo padrão de assinatura do useCompareStage nos MFEs.
  let currentState: CompareState = initialState;
  const stateListener = (event: Event): void => {
    const detail = (event as CustomEvent<CompareState>).detail;
    currentState = detail;
    leftPane.sync(detail.left ?? DEFAULT_LEFT);
    rightPane.sync(detail.right ?? DEFAULT_RIGHT);
  };
  window.addEventListener(COMPARE_STATE_EVENT, stateListener);

  renderComparePanel(containers.panel, component, initialState, publishCompareState);
  const disposeVerify = renderVerifyPanel(containers.verify, () => currentState);

  leftPane.sync(initialState.left);
  rightPane.sync(initialState.right);
  publishCompareState(initialState);

  return () => {
    window.removeEventListener(COMPARE_STATE_EVENT, stateListener);
    cancelPendingUrlWrite();
    disposeVerify();
    leftPane.dispose();
    rightPane.dispose();
  };
};

export const syncCompareScreen = (
  catalog: readonly CatalogComponent[],
  deps: MountRuntimeDeps = {}
): void => {
  const listContainer = document.getElementById('koba-compare-list');
  const detailContainer = document.getElementById('koba-compare-detail');
  const headingContainer = document.getElementById('koba-compare-heading');
  const panelContainer = document.getElementById('koba-compare-panel');
  const verifyContainer = document.getElementById('koba-verify-panel');
  const paneLeftContainer = document.getElementById('koba-compare-pane-left');
  const paneRightContainer = document.getElementById('koba-compare-pane-right');

  if (
    !listContainer ||
    !detailContainer ||
    !headingContainer ||
    !panelContainer ||
    !verifyContainer ||
    !paneLeftContainer ||
    !paneRightContainer
  ) {
    return;
  }

  const componentKey = getComparePathKey();
  const component = catalog.find((entry) => entry.key === componentKey);

  if (!component) {
    disposeActiveSession?.();
    disposeActiveSession = undefined;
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
    {
      heading: headingContainer,
      panel: panelContainer,
      verify: verifyContainer,
      paneLeft: paneLeftContainer,
      paneRight: paneRightContainer
    },
    component,
    catalog,
    deps
  );
};
