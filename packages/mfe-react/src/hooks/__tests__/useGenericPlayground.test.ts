import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { CatalogComponent } from '../../types/catalog.types';
import { useGenericPlayground } from '../useGenericPlayground';

const COMPONENT: CatalogComponent = {
  key: 'button-icon',
  tag: 'tgr-button-icon',
  name: 'Button Icon',
  description: '',
  reactExport: 'TgrButtonIcon',
  props: [],
  events: [],
  slots: [{ name: '', defaultContent: '<svg></svg>' }],
  initialArgs: { variant: 'default', label: 'Ação' }
};

describe('useGenericPlayground', () => {
  it('inicia com props e slots derivados do catálogo', () => {
    const { result } = renderHook(() => useGenericPlayground(COMPONENT));

    expect(result.current.state.props).toEqual({ variant: 'default', label: 'Ação' });
    expect(result.current.state.slots).toEqual({ '': '<svg></svg>' });
  });

  it('atualiza uma prop preservando as demais', () => {
    const { result } = renderHook(() => useGenericPlayground(COMPONENT));

    act(() => result.current.handlers.setProp('variant', 'container'));

    expect(result.current.state.props.variant).toBe('container');
    expect(result.current.state.props.label).toBe('Ação');
  });

  it('atualiza um slot preservando as props', () => {
    const { result } = renderHook(() => useGenericPlayground(COMPONENT));

    act(() => result.current.handlers.setSlot('', '<svg data-new></svg>'));

    expect(result.current.state.slots['']).toBe('<svg data-new></svg>');
    expect(result.current.state.props.label).toBe('Ação');
  });

  it('mantém a mesma referência de handlers entre renders (useCallback/useMemo)', () => {
    const { result, rerender } = renderHook(() => useGenericPlayground(COMPONENT));
    const firstHandlers = result.current.handlers;

    act(() => result.current.handlers.setProp('label', 'Nova'));
    rerender();

    expect(result.current.handlers).toBe(firstHandlers);
  });
});
