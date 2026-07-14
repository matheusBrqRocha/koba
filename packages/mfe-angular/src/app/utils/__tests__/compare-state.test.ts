import { describe, expect, it } from 'vitest';
import type { CompareState } from '../../types/compare.types';
import { COMPARE_STATE_EVENT, parseCompareState } from '../compare-state';

const FALLBACK: CompareState = {
  componentKey: 'button-icon',
  props: { label: 'Ação' },
  slots: { '': '<svg></svg>' }
};

describe('parseCompareState (mfe-angular)', () => {
  it('usa o mesmo nome de evento publicado pelo shell', () => {
    expect(COMPARE_STATE_EVENT).toBe('koba:compare-state');
  });

  it('retorna o fallback quando a query string está vazia', () => {
    expect(parseCompareState('', FALLBACK)).toEqual(FALLBACK);
  });

  it('retorna o fallback quando o estado na URL é de outro componente', () => {
    const foreign = JSON.stringify({ componentKey: 'outro', props: {}, slots: {} });
    expect(parseCompareState(`?state=${encodeURIComponent(foreign)}`, FALLBACK)).toEqual(FALLBACK);
  });

  it('mescla props e slots persistidos por cima do fallback', () => {
    const persisted = JSON.stringify({ componentKey: 'button-icon', props: { label: 'Comprar' }, slots: {} });
    const state = parseCompareState(`?state=${encodeURIComponent(persisted)}`, FALLBACK);
    expect(state.props.label).toBe('Comprar');
    expect(state.slots['']).toBe('<svg></svg>');
  });

  it('retorna o fallback quando o JSON é inválido', () => {
    expect(parseCompareState('?state=not-json', FALLBACK)).toEqual(FALLBACK);
  });
});
