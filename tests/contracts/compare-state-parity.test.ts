import { describe, expect, it } from 'vitest';
import {
  COMPARE_STATE_EVENT as SHELL_EVENT,
  parseCompareState as parseShell,
  serializeCompareState
} from '../../packages/root-config/src/compare/compareState';
import type { CompareState } from '../../packages/root-config/src/compare/types';
import {
  COMPARE_STATE_EVENT as REACT_EVENT,
  parseCompareState as parseReact
} from '../../packages/mfe-react/src/utils/compareState';
import {
  COMPARE_STATE_EVENT as ANGULAR_EVENT,
  parseCompareState as parseAngular
} from '../../packages/mfe-angular/src/app/utils/compare-state';

const FALLBACK: CompareState = {
  componentKey: 'button-icon',
  props: { label: 'Ação', variant: 'default' },
  slots: { '': '<svg></svg>' }
};

const STATE_SAMPLES: readonly CompareState[] = [
  FALLBACK,
  { componentKey: 'button-icon', props: { label: 'Enviar', variant: 'container' }, slots: { '': '<svg></svg>' } },
  { componentKey: 'button-icon', props: { label: 'Comprar & voar' }, slots: {} },
  { componentKey: 'button-icon', props: {}, slots: { '': '<svg data-x></svg>' } }
];

describe('contrato do evento koba:compare-state', () => {
  it('shell, React e Angular usam o mesmo nome de evento', () => {
    expect(SHELL_EVENT).toBe('koba:compare-state');
    expect(REACT_EVENT).toBe(SHELL_EVENT);
    expect(ANGULAR_EVENT).toBe(SHELL_EVENT);
  });
});

describe('paridade de parseCompareState entre shell, React e Angular', () => {
  it('retornam o mesmo fallback quando a query string está vazia', () => {
    expect(parseShell('', FALLBACK)).toEqual(FALLBACK);
    expect(parseReact('', FALLBACK)).toEqual(FALLBACK);
    expect(parseAngular('', FALLBACK)).toEqual(FALLBACK);
  });

  it('retornam o mesmo fallback quando o estado persistido é de outro componente', () => {
    const foreign = `?${serializeCompareState({ componentKey: 'outro', props: {}, slots: {} })}`;
    expect(parseShell(foreign, FALLBACK)).toEqual(FALLBACK);
    expect(parseReact(foreign, FALLBACK)).toEqual(FALLBACK);
    expect(parseAngular(foreign, FALLBACK)).toEqual(FALLBACK);
  });

  STATE_SAMPLES.forEach((state, index) => {
    it(`interpretam a amostra #${index} de forma idêntica nos três ambientes`, () => {
      const query = `?${serializeCompareState(state)}`;
      const shellResult = parseShell(query, FALLBACK);

      expect(parseReact(query, FALLBACK)).toEqual(shellResult);
      expect(parseAngular(query, FALLBACK)).toEqual(shellResult);
    });
  });

  it('a URL escrita pelo shell é lida de volta igual pelos dois MFEs', () => {
    const serialized = `?${serializeCompareState({
      componentKey: 'button-icon',
      props: { label: 'Roundtrip', variant: 'container' },
      slots: { '': '<svg></svg>' }
    })}`;

    expect(parseReact(serialized, FALLBACK)).toEqual(parseShell(serialized, FALLBACK));
    expect(parseAngular(serialized, FALLBACK)).toEqual(parseShell(serialized, FALLBACK));
  });
});
