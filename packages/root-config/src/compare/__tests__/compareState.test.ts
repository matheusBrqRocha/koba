import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatalogComponent } from '../../catalog/types';
import {
  cancelPendingUrlWrite,
  COMPARE_STATE_EVENT,
  defaultCompareState,
  parseCompareState,
  publishCompareState,
  serializeCompareState
} from '../compareState';
import type { CompareState } from '../types';

const BUTTON_ICON: CatalogComponent = {
  key: 'button-icon',
  tag: 'tgr-button-icon',
  name: 'Button Icon',
  description: '',
  reactExport: 'TgrButtonIcon',
  props: [
    { name: 'label', kind: 'text', default: 'Ação' },
    { name: 'variant', kind: 'select', default: 'default', options: ['default', 'container'] }
  ],
  events: [{ event: 'tgrClick', reactProp: 'onTgrClick' }],
  slots: [{ name: '', defaultContent: '<svg></svg>' }],
  initialArgs: { label: 'Ação', variant: 'default' }
};

const FALLBACK = defaultCompareState(BUTTON_ICON);

describe('defaultCompareState', () => {
  it('semeia props a partir de initialArgs e slots a partir do defaultContent', () => {
    expect(FALLBACK).toEqual({
      componentKey: 'button-icon',
      props: { label: 'Ação', variant: 'default' },
      slots: { '': '<svg></svg>' }
    });
  });
});

describe('parseCompareState', () => {
  it('retorna o fallback quando a query string está vazia', () => {
    expect(parseCompareState('', FALLBACK)).toEqual(FALLBACK);
  });

  it('retorna o fallback quando o estado na URL é de outro componente', () => {
    const foreign = JSON.stringify({ componentKey: 'outro', props: { label: 'X' }, slots: {} });
    expect(parseCompareState(`?state=${encodeURIComponent(foreign)}`, FALLBACK)).toEqual(FALLBACK);
  });

  it('retorna o fallback quando o JSON é inválido', () => {
    expect(parseCompareState('?state=not-json', FALLBACK)).toEqual(FALLBACK);
  });

  it('mescla props e slots persistidos por cima do fallback', () => {
    const persisted: CompareState = {
      componentKey: 'button-icon',
      props: { label: 'Enviando', variant: 'container' },
      slots: { '': '<svg>x</svg>' }
    };
    const search = `?${serializeCompareState(persisted)}`;
    expect(parseCompareState(search, FALLBACK)).toEqual(persisted);
  });
});

describe('serializeCompareState / parseCompareState roundtrip', () => {
  it('faz roundtrip sem perda', () => {
    const state: CompareState = {
      componentKey: 'button-icon',
      props: { label: 'Comprar & voar', variant: 'container' },
      slots: { '': '<svg></svg>' }
    };
    expect(parseCompareState(`?${serializeCompareState(state)}`, FALLBACK)).toEqual(state);
  });
});

describe('publishCompareState', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cancelPendingUrlWrite();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('dispara o evento koba:compare-state com o estado no detail', () => {
    const listener = vi.fn();
    window.addEventListener(COMPARE_STATE_EVENT, listener);
    publishCompareState(FALLBACK);
    window.removeEventListener(COMPARE_STATE_EVENT, listener);

    expect(listener).toHaveBeenCalledTimes(1);
    expect((listener.mock.calls[0][0] as CustomEvent<CompareState>).detail).toEqual(FALLBACK);
  });

  it('escreve a URL com debounce de 250ms via history.replaceState', () => {
    const replaceState = vi.spyOn(history, 'replaceState');
    publishCompareState(FALLBACK);

    expect(replaceState).not.toHaveBeenCalled();
    vi.advanceTimersByTime(250);
    expect(replaceState).toHaveBeenCalledTimes(1);
    expect(replaceState.mock.calls[0][2]).toContain(serializeCompareState(FALLBACK));
  });

  it('preserva env, parâmetros externos e hash ao escrever state', () => {
    history.replaceState(null, '', '/compare/button-icon?env=environment&qa=smoke#events');
    publishCompareState(FALLBACK);
    vi.advanceTimersByTime(250);

    const params = new URLSearchParams(window.location.search);
    expect(params.get('env')).toBe('environment');
    expect(params.get('qa')).toBe('smoke');
    expect(params.get('state')).toContain('button-icon');
    expect(window.location.hash).toBe('#events');
  });

  it('agrupa publicações consecutivas em uma única escrita de URL', () => {
    const replaceState = vi.spyOn(history, 'replaceState');
    publishCompareState({ ...FALLBACK, props: { ...FALLBACK.props, label: 'A' } });
    vi.advanceTimersByTime(100);
    publishCompareState({ ...FALLBACK, props: { ...FALLBACK.props, label: 'AB' } });
    vi.advanceTimersByTime(250);

    expect(replaceState).toHaveBeenCalledTimes(1);
    expect(String(replaceState.mock.calls[0][2])).toContain('AB');
  });

  it('cancelPendingUrlWrite cancela a escrita agendada', () => {
    const replaceState = vi.spyOn(history, 'replaceState');
    publishCompareState(FALLBACK);
    cancelPendingUrlWrite();
    vi.advanceTimersByTime(250);

    expect(replaceState).not.toHaveBeenCalled();
  });
});
