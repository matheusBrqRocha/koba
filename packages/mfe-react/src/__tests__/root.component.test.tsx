import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RootComponent } from '../root.component';
import type { CatalogComponent } from '../types/catalog.types';

vi.mock('@gol-smiles/tangerina-react', () => ({
  TgrButtonIcon: (props: Record<string, unknown>) => (
    <div data-testid="tgr-button-icon" data-label={String(props.label)} data-variant={String(props.variant)} />
  )
}));

const CATALOG: readonly CatalogComponent[] = [
  {
    key: 'button-icon',
    tag: 'tgr-button-icon',
    name: 'Button Icon',
    description: 'Botão só de ícone',
    reactExport: 'TgrButtonIcon',
    props: [],
    events: [],
    slots: [{ name: '', defaultContent: '<svg></svg>' }],
    initialArgs: { label: 'Ação', variant: 'default' }
  }
];

const renderAt = (path: string, props: { catalog?: readonly CatalogComponent[]; isCompare?: boolean }) => {
  history.replaceState(null, '', path);
  return render(<RootComponent {...props} />);
};

describe('RootComponent (roteamento interno do MFE React)', () => {
  afterEach(() => {
    history.replaceState(null, '', '/');
  });

  it('em /react mostra a lista de componentes do catálogo', () => {
    renderAt('/react', { catalog: CATALOG });

    expect(screen.getByText('Micro-frontend React 18')).toBeInTheDocument();
    expect(screen.getByText('Componentes disponíveis')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Button Icon/ })).toHaveAttribute('href', '/react/button-icon');
  });

  it('em /react/button-icon abre o playground React', () => {
    renderAt('/react/button-icon', { catalog: CATALOG });

    expect(screen.getByText('Playground React')).toBeInTheDocument();
    expect(screen.getByTestId('tgr-button-icon')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Todos os componentes/ })).toHaveAttribute('href', '/react');
  });

  it('em /react/inexistente mostra a tela de não encontrado com a key na mensagem', () => {
    renderAt('/react/inexistente', { catalog: CATALOG });

    expect(screen.getByText('Componente não encontrado')).toBeInTheDocument();
    expect(screen.getByText('inexistente')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Ver todos os componentes/ })).toHaveAttribute('href', '/react');
  });

  it('no modo compare renderiza apenas o palco quando há componente conhecido', () => {
    renderAt('/compare/button-icon', { catalog: CATALOG, isCompare: true });

    expect(screen.getByTestId('tgr-button-icon')).toBeInTheDocument();
    expect(screen.queryByText('Playground React')).not.toBeInTheDocument();
    expect(screen.queryByText('Componentes disponíveis')).not.toBeInTheDocument();
  });

  it('no modo compare sem componente selecionado não renderiza nada', () => {
    const { container } = renderAt('/compare', { catalog: CATALOG, isCompare: true });

    expect(container).toBeEmptyDOMElement();
  });

  it('tolera ausência de catálogo vindo do shell (fallback para lista vazia)', () => {
    renderAt('/react', {});

    expect(screen.getByText(/Nenhum componente recebido do shell/)).toBeInTheDocument();
  });

  it('trata isCompare ausente como modo playground', () => {
    renderAt('/react/button-icon', { catalog: CATALOG, isCompare: undefined });

    expect(screen.getByText('Playground React')).toBeInTheDocument();
  });
});
