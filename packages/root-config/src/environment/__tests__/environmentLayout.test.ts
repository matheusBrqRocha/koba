import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CatalogComponent, EnvironmentState } from '@koba/contract';
import {
  runtimeAvailability,
  scenarioEnvironmentAvailability,
  syncEnvironmentLayout
} from '../environmentLayout';

const COMPONENT: CatalogComponent = {
  key: 'button',
  tag: 'tgr-button',
  name: 'Button',
  description: '',
  reactExport: 'TgrButton',
  props: [],
  events: [],
  slots: [],
  initialArgs: {},
  runtimes: {
    wc: {
      available: true,
      packageName: '@gol-smiles/tangerina-web-core',
      kind: 'custom-element',
      name: 'tgr-button'
    },
    react: {
      available: false,
      packageName: '@gol-smiles/tangerina-react',
      kind: 'named-export',
      name: 'TgrButton',
      reason: 'Export ausente.'
    },
    angular: {
      available: true,
      packageName: '@gol-smiles/tangerina-angular',
      kind: 'directive',
      name: 'TgrButton'
    }
  }
};

const state = (runtimes: EnvironmentState['runtimes']): EnvironmentState => ({
  version: 3,
  brand: 'gol',
  theme: 'light',
  locale: 'pt-BR',
  viewport: 'fluid',
  grid: false,
  runtimes
});

describe('environmentLayout', () => {
  beforeEach(() => {
    history.replaceState(null, '', '/compare/button');
    document.body.innerHTML = `
      <fieldset data-environment-runtimes tabindex="-1"></fieldset>
      <div class="koba-compare__panes">
        <div class="koba-compare__pane koba-compare__pane--wc"><button>WC</button></div>
        <div class="koba-compare__pane koba-compare__pane--react"><button>React</button></div>
        <div class="koba-compare__pane koba-compare__pane--angular"><button>Angular</button></div>
      </div>`;
  });

  afterEach(() => {
    document.body.innerHTML = '';
    history.replaceState(null, '', '/');
  });

  it('explica indisponibilidade a partir do manifesto', () => {
    expect(runtimeAvailability(COMPONENT).react).toEqual({
      available: false,
      reason: 'Export ausente.'
    });
  });

  it('explica honestamente quando o componente não declara locale', () => {
    expect(runtimeAvailability(COMPONENT).locale).toEqual({
      binding: 'unsupported',
      componentSelected: true,
      message: expect.stringContaining('não declara uma prop locale')
    });
  });

  it('reconhece locale date-fns em qualquer rota de detalhe', () => {
    history.replaceState(null, '', '/wc/date-picker');
    const localized = {
      ...COMPONENT,
      key: 'date-picker',
      props: [
        {
          name: 'locale',
          kind: 'json' as const,
          default: null,
          type: 'Locale',
          resolvedType: 'import("date-fns").Locale'
        }
      ]
    };
    expect(syncEnvironmentLayout(state(['wc']), [localized]).locale).toEqual({
      binding: 'date-fns-object',
      componentSelected: true,
      message: expect.stringContaining('objeto date-fns')
    });
  });

  it('expõe bindings mistos e terminal bloqueado sem alegar ausência de componente', () => {
    const dateComponent: CatalogComponent = {
      ...COMPONENT,
      key: 'date',
      props: [
        {
          name: 'locale',
          kind: 'json',
          default: null,
          type: 'Locale',
          resolvedType: 'import("date-fns").Locale'
        }
      ]
    };
    const stringComponent: CatalogComponent = {
      ...COMPONENT,
      key: 'text',
      props: [
        {
          name: 'locale',
          kind: 'text',
          default: 'pt-BR',
          type: 'string',
          resolvedType: 'string'
        }
      ]
    };

    expect(
      scenarioEnvironmentAvailability(
        [dateComponent, stringComponent],
        ['date', 'text']
      ).locale
    ).toMatchObject({
      badge: 'misto',
      componentSelected: true,
      message: expect.stringContaining('combina bindings')
    });
    expect(
      scenarioEnvironmentAvailability([], [], { blocked: true }).locale
    ).toMatchObject({
      badge: 'bloqueado',
      componentSelected: false,
      message: expect.stringContaining('bloqueada')
    });
  });

  it('oculta panes não participantes e informa a quantidade efetiva', () => {
    syncEnvironmentLayout(state(['wc', 'react']), [COMPONENT]);

    expect(
      document.querySelector<HTMLElement>('.koba-compare__panes')?.dataset
        .kobaRuntimeCount
    ).toBe('1');
    expect(
      document.querySelector<HTMLElement>('.koba-compare__pane--wc')?.hidden
    ).toBe(false);
    expect(
      document.querySelector<HTMLElement>('.koba-compare__pane--react')?.hidden
    ).toBe(true);
    expect(
      document.querySelector<HTMLElement>('.koba-compare__pane--angular')?.hidden
    ).toBe(true);
  });

  it('devolve o foco ao grupo quando a pane focada deixa de participar', () => {
    const button = document.querySelector<HTMLButtonElement>(
      '.koba-compare__pane--react button'
    )!;
    button.focus();
    syncEnvironmentLayout(state(['wc']), [COMPONENT]);

    expect(document.activeElement).toBe(
      document.querySelector('[data-environment-runtimes]')
    );
  });

  it('devolve o foco ao acionador mobile quando o grupo está em diálogo fechado', () => {
    document.querySelector('[data-environment-runtimes]')?.remove();
    document.body.insertAdjacentHTML(
      'afterbegin',
      `
        <button data-environment-open>Configurar ambiente</button>
        <dialog><fieldset data-environment-runtimes tabindex="-1"></fieldset></dialog>
      `
    );
    const button = document.querySelector<HTMLButtonElement>(
      '.koba-compare__pane--react button'
    )!;
    button.focus();
    syncEnvironmentLayout(state(['wc']), [COMPONENT]);

    expect(document.activeElement).toBe(
      document.querySelector('[data-environment-open]')
    );
  });
});
