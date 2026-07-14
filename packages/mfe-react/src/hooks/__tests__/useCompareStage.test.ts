import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { CatalogComponent } from '../../types/catalog.types';
import type { CompareState } from '../../types/compare.types';
import { COMPARE_STATE_EVENT } from '../../utils/compareState';
import { useCompareStage } from '../useCompareStage';

const COMPONENT: CatalogComponent = {
  key: 'button-icon',
  tag: 'tgr-button-icon',
  name: 'Button Icon',
  description: '',
  reactExport: 'TgrButtonIcon',
  props: [],
  events: [],
  slots: [{ name: '', defaultContent: '<svg></svg>' }],
  initialArgs: { label: 'Ação' }
};

const SHELL_STATE: CompareState = {
  componentKey: 'button-icon',
  props: { label: 'Vindo do shell' },
  slots: { '': '<svg></svg>' }
};

const publishFromShell = (state: CompareState): void => {
  window.dispatchEvent(new CustomEvent(COMPARE_STATE_EVENT, { detail: state }));
};

describe('useCompareStage', () => {
  afterEach(() => {
    history.replaceState(null, '', '/');
  });

  it('inicializa o estado a partir do catálogo quando não há URL persistida', () => {
    const { result } = renderHook(() => useCompareStage(COMPONENT));

    expect(result.current.state.props.label).toBe('Ação');
    expect(result.current.state.slots['']).toBe('<svg></svg>');
  });

  it('inicializa o estado a partir da query string da URL', () => {
    const persisted = JSON.stringify(SHELL_STATE);
    history.replaceState(null, '', `/compare/button-icon?state=${encodeURIComponent(persisted)}`);
    const { result } = renderHook(() => useCompareStage(COMPONENT));

    expect(result.current.state.props.label).toBe('Vindo do shell');
  });

  it('atualiza o estado quando o shell publica koba:compare-state', () => {
    const { result } = renderHook(() => useCompareStage(COMPONENT));

    act(() => publishFromShell(SHELL_STATE));

    expect(result.current.state).toEqual(SHELL_STATE);
  });

  it('reflete sempre a última publicação do shell', () => {
    const { result } = renderHook(() => useCompareStage(COMPONENT));

    act(() => publishFromShell(SHELL_STATE));
    act(() => publishFromShell({ ...SHELL_STATE, props: { label: 'Atualizado' } }));

    expect(result.current.state.props.label).toBe('Atualizado');
  });

  it('para de ouvir o shell após desmontar', () => {
    const { result, unmount } = renderHook(() => useCompareStage(COMPONENT));
    const before = result.current.state;
    unmount();

    publishFromShell(SHELL_STATE);

    expect(result.current.state).toBe(before);
  });
});
