import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { CatalogComponent } from '../../types/catalog.types';
import { useMfeView } from '../useMfeView';

const CATALOG: readonly CatalogComponent[] = [
  {
    key: 'button',
    tag: 'tgr-button',
    name: 'Button',
    description: 'Botão',
    reactExport: 'TgrButton',
    props: [],
    events: [],
    slots: [],
    initialArgs: {}
  },
  {
    key: 'checkbox',
    tag: 'tgr-checkbox',
    name: 'Checkbox',
    description: 'Caixa de seleção',
    reactExport: 'TgrCheckbox',
    props: [],
    events: [],
    slots: [],
    initialArgs: {}
  }
];

const renderView = (path: string, isCompare: boolean, catalog: readonly CatalogComponent[] = CATALOG) => {
  history.replaceState(null, '', path);
  return renderHook(() => useMfeView(catalog, isCompare)).result.current;
};

describe('useMfeView', () => {
  afterEach(() => {
    history.replaceState(null, '', '/');
  });

  describe('modo playground (isCompare = false)', () => {
    it('mostra a lista na raiz da rota do MFE', () => {
      expect(renderView('/react', false)).toEqual({ kind: 'list' });
    });

    it('abre o playground para componente conhecido', () => {
      expect(renderView('/react/button', false)).toEqual({ kind: 'playground', componentKey: 'button' });
    });

    it('abre o playground de qualquer componente do catálogo', () => {
      expect(renderView('/react/checkbox', false)).toEqual({ kind: 'playground', componentKey: 'checkbox' });
    });

    it('mostra not-found para componente fora do catálogo', () => {
      expect(renderView('/react/tabela', false)).toEqual({ kind: 'not-found', componentKey: 'tabela' });
    });

    it('mostra not-found quando o catálogo do shell chega vazio', () => {
      expect(renderView('/react/button', false, [])).toEqual({ kind: 'not-found', componentKey: 'button' });
    });
  });

  describe('modo comparação (isCompare = true)', () => {
    it('fica ocioso em /compare sem componente', () => {
      expect(renderView('/compare', true)).toEqual({ kind: 'compare-idle' });
    });

    it('monta o palco de comparação para componente conhecido', () => {
      expect(renderView('/compare/button', true)).toEqual({ kind: 'compare-stage', componentKey: 'button' });
    });

    it('fica ocioso para componente desconhecido (o shell mostra a lista)', () => {
      expect(renderView('/compare/inexistente', true)).toEqual({ kind: 'compare-idle' });
    });

    it('fica ocioso com catálogo vazio', () => {
      expect(renderView('/compare/button', true, [])).toEqual({ kind: 'compare-idle' });
    });
  });
});
