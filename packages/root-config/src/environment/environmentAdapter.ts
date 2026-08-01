import {
  KOBA_ENVIRONMENT_STATE_EVENT,
  type EnvironmentState
} from '@koba/contract';

const GRID_STAGE_SELECTOR = [
  '.koba-wc-workbench__surface',
  '.koba-wc-compare__stage',
  '.koba-react-playground__stage',
  '.koba-react-compare__stage',
  '.koba-angular-playground__stage',
  '.koba-angular-compare__stage',
  '.koba-scenario-canvas'
].join(',');

const ensureGridOverlay = (stage: Element): void => {
  if (stage.querySelector(':scope > .koba-grid-overlay')) {
    return;
  }
  const overlay = document.createElement('div');
  overlay.className = 'koba-grid-overlay';
  overlay.setAttribute('aria-hidden', 'true');
  overlay.dataset.kobaGridOverlay = 'true';
  overlay.append(
    ...Array.from({ length: 12 }, () => {
      const column = document.createElement('span');
      column.className = 'koba-grid-overlay__column';
      return column;
    })
  );
  stage.append(overlay);
};

export const syncGridOverlays = (root: ParentNode = document): void => {
  if (document.documentElement.dataset.kobaGrid !== 'true') {
    return;
  }
  root.querySelectorAll(GRID_STAGE_SELECTOR).forEach(ensureGridOverlay);
};

export const observeGridStages = (): (() => void) => {
  const observer = new MutationObserver((records) => {
    if (document.documentElement.dataset.kobaGrid !== 'true') {
      return;
    }
    records.forEach((record) => {
      record.addedNodes.forEach((node) => {
        if (!(node instanceof Element)) {
          return;
        }
        if (node.matches(GRID_STAGE_SELECTOR)) {
          ensureGridOverlay(node);
        }
        syncGridOverlays(node);
      });
    });
  });
  observer.observe(document.body, { childList: true, subtree: true });
  syncGridOverlays();
  return () => observer.disconnect();
};

export const applyEnvironmentState = (
  state: EnvironmentState,
  { announce = true }: { announce?: boolean } = {}
): void => {
  const html = document.documentElement;
  html.dataset.brand = state.brand;
  html.dataset.theme = state.theme;
  html.dataset.kobaLocale = state.locale;
  html.dataset.kobaViewport = state.viewport;
  html.dataset.kobaGrid = String(state.grid);
  html.dataset.kobaRuntimes = state.runtimes.join(',');

  // Compatibilidade temporária com builds antigos do Tangerina usados como origem.
  document.body.dataset.tgrBrand = state.brand;
  document.body.dataset.tgrMode = state.theme;

  if (state.grid) {
    syncGridOverlays();
  }
  if (announce) {
    window.dispatchEvent(
      new CustomEvent(KOBA_ENVIRONMENT_STATE_EVENT, { detail: state })
    );
  }
};

export const environmentAdapterInternals = {
  GRID_STAGE_SELECTOR
};
