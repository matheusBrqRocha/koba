import { describe, expect, it } from 'vitest';
import type { CatalogComponent, CompareState } from '../types';
import { COMPARE_STATE_EVENT, defaultCompareState, parseCompareState, serializeCompareState } from '../compareState';
import { DEFAULT_LEFT, DEFAULT_RIGHT } from '../runtimeCatalog';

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

const stateOf = (partial: Omit<CompareState, 'left' | 'right'> & Partial<Pick<CompareState, 'left' | 'right'>>): CompareState => ({
  left: DEFAULT_LEFT,
  right: DEFAULT_RIGHT,
  ...partial
});

const STATE_SAMPLES: readonly CompareState[] = [
  FALLBACK,
  stateOf({ componentKey: 'button-icon', props: { label: 'Enviar', variant: 'container' }, slots: { '': '<svg></svg>' } }),
  stateOf({ componentKey: 'button-icon', props: { label: 'Comprar & voar' }, slots: {} }),
  stateOf({ componentKey: 'button-icon', props: {}, slots: { '': '<svg data-x></svg>' } })
];

describe('COMPARE_STATE_EVENT', () => {
  it('é o nome único do canal de sincronização', () => {
    expect(COMPARE_STATE_EVENT).toBe('koba:compare-state');
  });
});

describe('defaultCompareState', () => {
  it('semeia props, slots e o par de runtimes default', () => {
    expect(FALLBACK).toEqual({
      componentKey: 'button-icon',
      props: { label: 'Ação', variant: 'default' },
      slots: { '': '<svg></svg>' },
      left: DEFAULT_LEFT,
      right: DEFAULT_RIGHT
    });
  });
});

describe('parseCompareState', () => {
  it('retorna o fallback quando a query string está vazia', () => {
    expect(parseCompareState('', FALLBACK)).toEqual(FALLBACK);
  });

  it('retorna o fallback quando o estado na URL é de outro componente', () => {
    const foreign = `?${serializeCompareState(stateOf({ componentKey: 'outro', props: { label: 'X' }, slots: {} }))}`;
    expect(parseCompareState(foreign, FALLBACK)).toEqual(FALLBACK);
  });

  it('retorna o fallback quando o JSON é inválido', () => {
    expect(parseCompareState('?state=not-json', FALLBACK)).toEqual(FALLBACK);
  });

  it('mescla props e slots persistidos por cima do fallback', () => {
    const persisted = stateOf({
      componentKey: 'button-icon',
      props: { label: 'Enviando', variant: 'container' },
      slots: { '': '<svg>x</svg>' }
    });
    expect(parseCompareState(`?${serializeCompareState(persisted)}`, FALLBACK)).toEqual(persisted);
  });
});

describe('left/right no CompareState', () => {
  it('defaultCompareState semeia o par default', () => {
    expect(FALLBACK.left).toBe(DEFAULT_LEFT);
    expect(FALLBACK.right).toBe(DEFAULT_RIGHT);
  });

  it('parseCompareState preserva left/right válidos vindos da URL', () => {
    const search = `?state=${encodeURIComponent(
      JSON.stringify({ componentKey: 'button-icon', left: 'angular-20', right: 'react-18' })
    )}`;
    const parsed = parseCompareState(search, FALLBACK);
    expect(parsed.left).toBe('angular-20');
    expect(parsed.right).toBe('react-18');
  });

  it('id de runtime inválido na URL cai no default correspondente', () => {
    const search = `?state=${encodeURIComponent(
      JSON.stringify({ componentKey: 'button-icon', left: 'react-99', right: 'angular-20' })
    )}`;
    const parsed = parseCompareState(search, FALLBACK);
    expect(parsed.left).toBe(DEFAULT_LEFT);
    expect(parsed.right).toBe('angular-20');
  });

  it('serializeCompareState inclui left/right', () => {
    const serialized = serializeCompareState(FALLBACK);
    const state = JSON.parse(new URLSearchParams(serialized).get('state')!);
    expect(state.left).toBe(DEFAULT_LEFT);
    expect(state.right).toBe(DEFAULT_RIGHT);
  });
});

describe('serializeCompareState / parseCompareState roundtrip', () => {
  STATE_SAMPLES.forEach((state, index) => {
    it(`faz roundtrip sem perda da amostra #${index}`, () => {
      const expected = parseCompareState(`?${serializeCompareState(state)}`, FALLBACK);
      expect(parseCompareState(`?${serializeCompareState(state)}`, FALLBACK)).toEqual(expected);
    });
  });

  it('preserva props, slots e o par num roundtrip completo', () => {
    const state = stateOf({
      componentKey: 'button-icon',
      props: { label: 'Comprar & voar', variant: 'container' },
      slots: { '': '<svg></svg>' },
      left: 'angular-20',
      right: 'react-18'
    });
    expect(parseCompareState(`?${serializeCompareState(state)}`, FALLBACK)).toEqual(state);
  });
});
