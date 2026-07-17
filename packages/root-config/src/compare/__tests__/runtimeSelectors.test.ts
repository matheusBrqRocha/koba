import { describe, expect, it, vi } from 'vitest';
import { RUNTIME_CATALOG } from '@koba/contract';
import { formatPair, renderRuntimeSelectors } from '../runtimeSelectors';
import type { CompareState } from '../types';

const STATE: CompareState = {
  componentKey: 'button-icon',
  props: {},
  slots: {},
  left: 'react-18',
  right: 'angular-20'
};

const render = () => {
  const container = document.createElement('div');
  const onLeft = vi.fn();
  const onRight = vi.fn();
  renderRuntimeSelectors(container, STATE, { onLeft, onRight });
  return { container, onLeft, onRight };
};

describe('renderRuntimeSelectors', () => {
  it('popula os dois selects com todo o catálogo de runtimes', () => {
    const { container } = render();
    ['left', 'right'].forEach((side) => {
      const select = container.querySelector<HTMLSelectElement>(`[data-runtime="${side}"]`)!;
      const values = Array.from(select.options, (option) => option.value);
      expect(values).toEqual(RUNTIME_CATALOG.map((runtime) => runtime.id));
    });
  });

  it('marca o runtime atual de cada painel', () => {
    const { container } = render();
    expect(container.querySelector<HTMLSelectElement>('[data-runtime="left"]')!.value).toBe('react-18');
    expect(container.querySelector<HTMLSelectElement>('[data-runtime="right"]')!.value).toBe('angular-20');
  });

  it('dispara onLeft com o novo id ao trocar o select esquerdo', () => {
    const { container, onLeft, onRight } = render();
    const select = container.querySelector<HTMLSelectElement>('[data-runtime="left"]')!;
    select.value = 'angular-20';
    select.dispatchEvent(new Event('change'));

    expect(onLeft).toHaveBeenCalledWith('angular-20');
    expect(onRight).not.toHaveBeenCalled();
  });

  it('dispara onRight com o novo id ao trocar o select direito', () => {
    const { container, onRight } = render();
    const select = container.querySelector<HTMLSelectElement>('[data-runtime="right"]')!;
    select.value = 'react-18';
    select.dispatchEvent(new Event('change'));

    expect(onRight).toHaveBeenCalledWith('react-18');
  });
});

describe('formatPair', () => {
  it('formata o par com os labels do catálogo', () => {
    expect(formatPair(STATE)).toBe('React 18 × Angular 20');
  });

  it('usa o id cru quando o runtime não está no catálogo', () => {
    expect(formatPair({ ...STATE, left: 'react-99' })).toBe('react-99 × Angular 20');
  });
});
