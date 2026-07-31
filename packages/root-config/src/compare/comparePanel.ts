import { environmentVisibleControls } from '@koba/contract';
import type { CatalogComponent, ControlSpec, SlotSpec } from '../catalog/types';
import type { CompareState, CompareStateChange } from './types';

export interface ComparePanelOptions {
  readonly open?: boolean;
  readonly title?: string;
  readonly hint?: string;
}

const escapeAttr = (value: string): string => value.replace(/"/g, '&quot;');

const buildControlMarkup = (prop: ControlSpec, value: unknown): string => {
  switch (prop.kind) {
    case 'toggle':
      return `
        <label class="koba-compare-control koba-compare-control--toggle">
          <input class="koba-compare-control__checkbox" type="checkbox" data-compare-prop="${prop.name}" ${value ? 'checked' : ''} />
          <span class="koba-compare-control__toggle-text">
            <span class="koba-compare-control__heading">
              <span class="koba-compare-control__label">${prop.name}</span>
            </span>
            ${prop.docs ? `<span class="koba-compare-control__description">${escapeAttr(prop.docs)}</span>` : ''}
          </span>
        </label>`;
    case 'select':
      return `
        <label class="koba-compare-control">
          <span class="koba-compare-control__heading"><span class="koba-compare-control__label">${prop.name}</span></span>
          <select class="koba-compare-control__field" data-compare-prop="${prop.name}">
            ${(prop.options ?? [])
              .map((option) => `<option value="${escapeAttr(option)}" ${option === value ? 'selected' : ''}>${option}</option>`)
              .join('')}
          </select>
        </label>`;
    case 'number':
      return `
        <label class="koba-compare-control">
          <span class="koba-compare-control__heading"><span class="koba-compare-control__label">${prop.name}</span></span>
          <input class="koba-compare-control__field" type="number" data-compare-prop="${prop.name}" value="${escapeAttr(String(value ?? 0))}" />
        </label>`;
    case 'json':
      return `
        <label class="koba-compare-control">
          <span class="koba-compare-control__heading"><span class="koba-compare-control__label">${prop.name} (json)</span></span>
          <textarea class="koba-compare-control__field koba-compare-control__field--json" data-compare-prop="${prop.name}" rows="3">${escapeAttr(
            JSON.stringify(value ?? null, null, 2)
          )}</textarea>
        </label>`;
    case 'text':
    default:
      return `
        <label class="koba-compare-control">
          <span class="koba-compare-control__heading"><span class="koba-compare-control__label">${prop.name}</span></span>
          <input class="koba-compare-control__field" type="text" data-compare-prop="${prop.name}" value="${escapeAttr(String(value ?? ''))}" />
        </label>`;
  }
};

const buildSlotMarkup = (slot: SlotSpec, value: string): string => `
  <label class="koba-compare-control">
    <span class="koba-compare-control__heading">
      <span class="koba-compare-control__label">Slot${slot.name ? ` "${slot.name}"` : ' padrão'}</span>
    </span>
    <textarea class="koba-compare-control__field" data-compare-slot="${slot.name}" rows="2">${escapeAttr(value)}</textarea>
  </label>`;

export const renderComparePanel = (
  container: HTMLElement,
  component: CatalogComponent,
  initialState: CompareState,
  onChange: CompareStateChange,
  options: ComparePanelOptions = {}
): void => {
  const state: CompareState = {
    componentKey: component.key,
    props: { ...initialState.props },
    slots: { ...initialState.slots }
  };
  const visibleProps = environmentVisibleControls(component);

  const controlCount = visibleProps.length + component.slots.length;

  container.innerHTML = `
    <details class="koba-compare-panel__disclosure" ${options.open ? 'open' : ''}>
      <summary class="koba-compare-panel__summary">
        <span class="koba-compare-panel__summary-label">
          <span class="koba-compare-panel__title">${options.title ?? 'Propriedades'}</span>
          <span class="koba-compare-panel__count">${controlCount}</span>
        </span>
        <span class="koba-compare-panel__chevron" aria-hidden="true"></span>
      </summary>
      <div class="koba-compare-panel__body">
        <p class="koba-compare-panel__hint">${options.hint ?? 'Os três consumidores recebem exatamente os mesmos valores; o Web Component puro é o baseline dos wrappers.'}</p>
        ${visibleProps.map((prop) => buildControlMarkup(prop, state.props[prop.name])).join('')}
        ${component.slots.map((slot) => buildSlotMarkup(slot, state.slots[slot.name] ?? '')).join('')}
      </div>
    </details>`;

  const emit = (): void =>
    onChange({ componentKey: state.componentKey, props: { ...state.props }, slots: { ...state.slots } });

  visibleProps.forEach((prop) => {
    const field = container.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
      `[data-compare-prop="${prop.name}"]`
    );
    if (!field) {
      return;
    }
    const eventName = prop.kind === 'toggle' || prop.kind === 'select' ? 'change' : 'input';
    field.addEventListener(eventName, () => {
      if (prop.kind === 'toggle') {
        state.props[prop.name] = (field as HTMLInputElement).checked;
      } else if (prop.kind === 'number') {
        state.props[prop.name] = Number((field as HTMLInputElement).value);
      } else if (prop.kind === 'json') {
        try {
          state.props[prop.name] = JSON.parse((field as HTMLTextAreaElement).value);
        } catch {
          return;
        }
      } else {
        state.props[prop.name] = (field as HTMLInputElement).value;
      }
      emit();
    });
  });

  component.slots.forEach((slot) => {
    const field = container.querySelector<HTMLTextAreaElement>(`[data-compare-slot="${slot.name}"]`);
    field?.addEventListener('input', () => {
      state.slots[slot.name] = field.value;
      emit();
    });
  });
};
