import { beforeEach, describe, expect, it } from 'vitest';
import {
  focusRouteHeading,
  syncActiveNavigationLink,
  syncDocumentTitle
} from '../shellNavigation';

describe('acessibilidade da navegação do shell', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <header>
        <a href="/wc" data-koba-route="wc">Web Component</a>
        <a href="/compare" data-koba-route="compare">Comparar</a>
        <a href="/inventory" data-koba-route="inventory">Inventário</a>
      </header>
      <main><h1>Inventário de componentes</h1></main>`;
  });

  it('marca a runtime Web Component como atual nas rotas de detalhe', () => {
    syncActiveNavigationLink('/wc/input-text');

    const wc = document.querySelector<HTMLAnchorElement>('[data-koba-route="wc"]')!;
    const compare = document.querySelector<HTMLAnchorElement>('[data-koba-route="compare"]')!;
    expect(wc.classList.contains('koba-header__link--active')).toBe(true);
    expect(wc.getAttribute('aria-current')).toBe('page');
    expect(compare.hasAttribute('aria-current')).toBe(false);
  });

  it('marca somente a rota atual com classe ativa e aria-current', () => {
    syncActiveNavigationLink('/inventory');

    const compare = document.querySelector<HTMLAnchorElement>('[data-koba-route="compare"]')!;
    const inventory = document.querySelector<HTMLAnchorElement>('[data-koba-route="inventory"]')!;
    expect(compare.classList.contains('koba-header__link--active')).toBe(false);
    expect(compare.hasAttribute('aria-current')).toBe(false);
    expect(inventory.classList.contains('koba-header__link--active')).toBe(true);
    expect(inventory.getAttribute('aria-current')).toBe('page');
  });

  it('move o foco programático para o título principal da nova rota', () => {
    const heading = document.querySelector<HTMLHeadingElement>('main h1')!;

    focusRouteHeading();

    expect(document.activeElement).toBe(heading);
    expect(heading.tabIndex).toBe(-1);
  });

  it('usa o primeiro h2 como fallback quando um MFE não expõe h1', () => {
    document.querySelector('h1')?.remove();
    const heading = document.querySelector<HTMLHeadingElement>('main h2') ?? document.createElement('h2');
    heading.textContent = 'Playground React';
    document.querySelector('main')!.append(heading);

    focusRouteHeading();

    expect(document.activeElement).toBe(heading);
    expect(heading.tabIndex).toBe(-1);
  });

  it('ignora headings ocultos ao restaurar o foco da rota', () => {
    document.body.innerHTML = `
      <main>
        <section hidden><h1>Viewport antigo</h1></section>
        <section><h1>Catálogo atual</h1></section>
      </main>`;

    focusRouteHeading();

    expect(document.activeElement?.textContent).toBe('Catálogo atual');
  });

  it.each([
    ['/', 'Koba · Playground do Design System Tangerina'],
    ['/wc/input-text', 'Web Components puros · Koba'],
    ['/react/button-icon', 'React · Koba'],
    ['/angular/button-icon', 'Angular · Koba'],
    ['/compare/button-icon', 'Comparar componentes · Koba'],
    ['/inventory', 'Inventário de componentes · Koba']
  ])('atualiza o título do documento para a rota %s', (pathname, title) => {
    syncDocumentTitle(pathname);

    expect(document.title).toBe(title);
  });
});
