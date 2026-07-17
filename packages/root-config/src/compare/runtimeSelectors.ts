import { RUNTIME_CATALOG, findRuntime } from '@koba/contract';
import type { CompareState } from './types';

const escapeAttr = (value: string): string => value.replace(/"/g, '&quot;');

export const formatPair = (state: CompareState): string => {
  const left = findRuntime(state.left)?.label ?? state.left;
  const right = findRuntime(state.right)?.label ?? state.right;
  return `${left} × ${right}`;
};

const optionsMarkup = (selectedId: string): string =>
  RUNTIME_CATALOG.map(
    (runtime) =>
      `<option value="${escapeAttr(runtime.id)}" ${runtime.id === selectedId ? 'selected' : ''}>${runtime.label}</option>`
  ).join('');

export interface RuntimeSelectorHandlers {
  onLeft: (id: string) => void;
  onRight: (id: string) => void;
}

export const renderRuntimeSelectors = (
  container: HTMLElement,
  state: CompareState,
  handlers: RuntimeSelectorHandlers
): void => {
  container.innerHTML = `
    <label class="koba-compare-runtimes__field">
      <span class="koba-compare-runtimes__label">Painel esquerdo</span>
      <select class="koba-compare-runtimes__select" data-runtime="left">${optionsMarkup(state.left)}</select>
    </label>
    <label class="koba-compare-runtimes__field">
      <span class="koba-compare-runtimes__label">Painel direito</span>
      <select class="koba-compare-runtimes__select" data-runtime="right">${optionsMarkup(state.right)}</select>
    </label>`;

  const left = container.querySelector<HTMLSelectElement>('[data-runtime="left"]');
  const right = container.querySelector<HTMLSelectElement>('[data-runtime="right"]');
  left?.addEventListener('change', () => handlers.onLeft(left.value));
  right?.addEventListener('change', () => handlers.onRight(right.value));
};
