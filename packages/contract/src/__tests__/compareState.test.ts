import { describe, expect, it } from 'vitest';
import type { CatalogComponent, CompareState } from '../types';
import { COMPARE_STATE_EVENT, defaultCompareState, parseCompareState, serializeCompareState } from '../compareState';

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

const STATE_SAMPLES: readonly CompareState[] = [
  FALLBACK,
  { componentKey: 'button-icon', props: { label: 'Enviar', variant: 'container' }, slots: { '': '<svg></svg>' } },
  { componentKey: 'button-icon', props: { label: 'Comprar & voar' }, slots: {} },
  { componentKey: 'button-icon', props: {}, slots: { '': '<svg data-x></svg>' } }
];

describe('COMPARE_STATE_EVENT', () => {
  it('é o nome único do canal de sincronização', () => {
    expect(COMPARE_STATE_EVENT).toBe('koba:compare-state');
  });
});

describe('defaultCompareState', () => {
  it('semeia props a partir de initialArgs e slots a partir do defaultContent', () => {
    expect(FALLBACK).toEqual({
      componentKey: 'button-icon',
      props: { label: 'Ação', variant: 'default' },
      slots: { '': '<svg></svg>' }
    });
  });

  it('semeia controles declarados mesmo quando initialArgs não traz a prop', () => {
    expect(
      defaultCompareState({
        ...BUTTON_ICON,
        props: [
          ...BUTTON_ICON.props,
          { name: 'size', kind: 'select', default: 'medium' }
        ],
        initialArgs: { label: 'Ação' }
      }).props
    ).toEqual({ label: 'Ação', variant: 'default', size: 'medium' });
  });
});

describe('parseCompareState', () => {
  it('retorna o fallback quando a query string está vazia', () => {
    expect(parseCompareState('', FALLBACK)).toEqual(FALLBACK);
  });

  it('retorna o fallback quando o estado na URL é de outro componente', () => {
    const foreign = `?${serializeCompareState({ componentKey: 'outro', props: { label: 'X' }, slots: {} })}`;
    expect(parseCompareState(foreign, FALLBACK)).toEqual(FALLBACK);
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
    expect(parseCompareState(`?${serializeCompareState(persisted)}`, FALLBACK)).toEqual(persisted);
  });

  it('preserva prop declarada sem initialArg e descarta locale legado da URL', () => {
    const localized: CatalogComponent = {
      ...BUTTON_ICON,
      props: [
        ...BUTTON_ICON.props,
        { name: 'size', kind: 'select', default: 'medium' },
        {
          name: 'locale',
          kind: 'json',
          default: null,
          type: 'Locale',
          resolvedType: 'import("date-fns/locale").Locale'
        }
      ],
      initialArgs: { label: 'Ação' }
    };
    const fallback = defaultCompareState(localized);
    const persisted: CompareState = {
      componentKey: localized.key,
      props: { size: 'large', locale: { code: 'es' } },
      slots: fallback.slots
    };

    expect(
      parseCompareState(
        `?${serializeCompareState(persisted)}`,
        fallback
      ).props
    ).toEqual({ label: 'Ação', variant: 'default', size: 'large' });
  });
});

describe('serializeCompareState / parseCompareState roundtrip', () => {
  STATE_SAMPLES.forEach((state, index) => {
    it(`faz roundtrip sem perda da amostra #${index}`, () => {
      const expected = parseCompareState(`?${serializeCompareState(state)}`, FALLBACK);
      expect(parseCompareState(`?${serializeCompareState(state)}`, FALLBACK)).toEqual(expected);
    });
  });

  it('preserva props e slots num roundtrip completo', () => {
    const state: CompareState = {
      componentKey: 'button-icon',
      props: { label: 'Comprar & voar', variant: 'container' },
      slots: { '': '<svg></svg>' }
    };
    expect(parseCompareState(`?${serializeCompareState(state)}`, FALLBACK)).toEqual(state);
  });
});
