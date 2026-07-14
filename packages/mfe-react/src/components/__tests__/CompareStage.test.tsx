import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CatalogComponent } from '../../types/catalog.types';
import type { CompareState } from '../../types/compare.types';
import { COMPARE_STATE_EVENT } from '../../utils/compareState';
import { CompareStage } from '../CompareStage';

vi.mock('@gol-smiles/tangerina-react', () => ({
  TgrButtonIcon: (props: Record<string, unknown>) => (
    <div
      data-testid="tgr-button-icon"
      data-label={String(props.label)}
      data-variant={String(props.variant)}
    />
  )
}));

const COMPONENT: CatalogComponent = {
  key: 'button-icon',
  tag: 'tgr-button-icon',
  name: 'Button Icon',
  description: '',
  reactExport: 'TgrButtonIcon',
  props: [],
  events: [{ event: 'tgrClick', reactProp: 'onTgrClick' }],
  slots: [{ name: '', defaultContent: '<svg></svg>' }],
  initialArgs: { label: 'Ação', variant: 'default' }
};

const publishFromShell = (state: CompareState): void => {
  window.dispatchEvent(new CustomEvent(COMPARE_STATE_EVENT, { detail: state }));
};

describe('CompareStage', () => {
  afterEach(() => {
    history.replaceState(null, '', '/');
  });

  it('identifica o lado como React 18 consumindo @gol-smiles/tangerina-react', () => {
    render(<CompareStage component={COMPONENT} />);

    expect(screen.getByText('React 18')).toBeInTheDocument();
    expect(screen.getByText('@gol-smiles/tangerina-react')).toBeInTheDocument();
  });

  it('repassa o estado da URL como props do componente resolvido pelo reactExport', () => {
    const persisted = JSON.stringify({
      componentKey: 'button-icon',
      props: { label: 'Da URL', variant: 'container' },
      slots: { '': '<svg></svg>' }
    });
    history.replaceState(null, '', `/compare/button-icon?state=${encodeURIComponent(persisted)}`);
    render(<CompareStage component={COMPONENT} />);

    const buttonIcon = screen.getByTestId('tgr-button-icon');
    expect(buttonIcon).toHaveAttribute('data-label', 'Da URL');
    expect(buttonIcon).toHaveAttribute('data-variant', 'container');
  });

  it('re-renderiza o componente quando o shell publica novo estado', () => {
    render(<CompareStage component={COMPONENT} />);

    act(() =>
      publishFromShell({
        componentKey: 'button-icon',
        props: { label: 'Publicado', variant: 'container' },
        slots: { '': '<svg></svg>' }
      })
    );

    const buttonIcon = screen.getByTestId('tgr-button-icon');
    expect(buttonIcon).toHaveAttribute('data-label', 'Publicado');
    expect(buttonIcon).toHaveAttribute('data-variant', 'container');
  });
});
