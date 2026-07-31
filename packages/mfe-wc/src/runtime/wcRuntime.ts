import {
  emptyInspectorState,
  isRuntimeAvailable,
  recordEvent,
  type CatalogComponent,
  type CompareState,
  type EventInspectorState
} from '@koba/contract';
import { createEventInspectorView } from './eventInspectorView';
import { createWcStage } from './wcStage';

export interface WcRuntime {
  update(state: CompareState): void;
  dispose(): void;
}

export interface WcRuntimeOptions {
  readonly variant?: 'standalone' | 'compare';
}

const standaloneMarkup = `
  <article class="koba-wc-workbench">
    <header class="koba-wc-workbench__header">
      <div>
        <p class="koba-wc-workbench__eyebrow">Web Component puro</p>
        <h2 class="koba-wc-workbench__title">Execução direta no navegador</h2>
      </div>
      <div class="koba-wc-workbench__seam" aria-label="Fluxo técnico da runtime">
        <span class="koba-wc-workbench__seam-label">TAG</span>
        <code data-wc-tag></code>
        <span class="koba-wc-workbench__seam-arrow" aria-hidden="true">→</span>
        <span class="koba-wc-workbench__seam-label">DOM</span>
        <span class="koba-wc-workbench__seam-value">Custom Element</span>
        <span class="koba-wc-workbench__seam-arrow" aria-hidden="true">→</span>
        <span class="koba-wc-workbench__seam-label">OUT</span>
        <span class="koba-wc-workbench__seam-value">CustomEvent</span>
      </div>
    </header>
    <div class="koba-wc-workbench__surface" data-wc-render-target></div>
    <section data-wc-event-inspector></section>
  </article>`;

const compareMarkup = `
  <div class="koba-wc-compare">
    <header class="koba-wc-compare__header">
      <span class="koba-wc-compare__dot" aria-hidden="true"></span>
      <span class="koba-wc-compare__framework">Web Component puro</span>
      <span class="koba-wc-compare__baseline">Baseline</span>
      <code class="koba-wc-compare__package">@gol-smiles/tangerina-web-core</code>
    </header>
    <div class="koba-wc-compare__stage" data-wc-render-target></div>
    <section data-wc-event-inspector></section>
  </div>`;

export const mountWcRuntime = (
  container: HTMLElement,
  component: CatalogComponent,
  initialState: CompareState,
  options: WcRuntimeOptions = {}
): WcRuntime => {
  const variant = options.variant ?? 'standalone';
  container.className = `koba-wc-runtime koba-wc-runtime--${variant}`;
  container.innerHTML = variant === 'compare' ? compareMarkup : standaloneMarkup;

  const tag = container.querySelector<HTMLElement>('[data-wc-tag]');
  if (tag) {
    tag.textContent = `<${component.tag}>`;
  }

  const renderTarget = container.querySelector<HTMLElement>('[data-wc-render-target]')!;
  renderTarget.setAttribute(
    'aria-label',
    `Pré-visualização de ${component.name} como Web Component puro`
  );

  const inspectorContainer = container.querySelector<HTMLElement>('[data-wc-event-inspector]')!;
  let inspectorState: EventInspectorState = emptyInspectorState();
  const runtimeAvailable = isRuntimeAvailable(component, 'wc');

  const inspector = runtimeAvailable
    ? createEventInspectorView(inspectorContainer, () => {
        inspectorState = emptyInspectorState();
        inspector?.render(inspectorState);
      })
    : null;

  const stage = createWcStage(renderTarget, component, initialState, (event, detail) => {
    inspectorState = recordEvent(inspectorState, { event, detail }, Date.now());
    inspector?.render(inspectorState);
  });

  inspector?.render(inspectorState);

  return {
    update: stage.update,
    dispose: () => {
      stage.dispose();
      inspector?.dispose();
      container.replaceChildren();
    }
  };
};
