import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { CatalogComponent } from '../../types/catalog.types';
import { CatalogList } from '../CatalogList';

const CATALOG: readonly CatalogComponent[] = [
  {
    key: 'button',
    tag: 'tgr-button',
    name: 'Button',
    description: 'Botão de ação',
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

describe('CatalogList', () => {
  it('avisa quando o shell não envia catálogo', () => {
    render(<CatalogList catalog={[]} basePath="/react" actionText="Abrir" />);

    expect(screen.getByText(/Nenhum componente recebido do shell/)).toBeInTheDocument();
    expect(screen.getByText('@koba/root-config')).toBeInTheDocument();
  });

  it('renderiza um card por componente do catálogo', () => {
    render(<CatalogList catalog={CATALOG} basePath="/react" actionText="Abrir playground React" />);

    expect(screen.getByText('Button')).toBeInTheDocument();
    expect(screen.getByText('Checkbox')).toBeInTheDocument();
    expect(screen.getByText('tgr-button')).toBeInTheDocument();
    expect(screen.getByText('tgr-checkbox')).toBeInTheDocument();
  });

  it('gera links com o basePath correto do ambiente', () => {
    render(<CatalogList catalog={CATALOG} basePath="/react" actionText="Abrir" />);

    const links = screen.getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/react/button', '/react/checkbox']);
  });

  it('gera links Angular quando o basePath muda', () => {
    render(<CatalogList catalog={CATALOG} basePath="/angular" actionText="Abrir" />);

    expect(screen.getAllByRole('link')[0]).toHaveAttribute('href', '/angular/button');
  });

  it('marca os cards com data-koba-nav para a navegação do shell', () => {
    render(<CatalogList catalog={CATALOG} basePath="/react" actionText="Abrir" />);

    screen.getAllByRole('link').forEach((link) => {
      expect(link).toHaveAttribute('data-koba-nav');
    });
  });

  it('exibe o texto de ação em todos os cards', () => {
    render(<CatalogList catalog={CATALOG} basePath="/react" actionText="Abrir playground React" />);

    expect(screen.getAllByText(/Abrir playground React/)).toHaveLength(CATALOG.length);
  });
});
