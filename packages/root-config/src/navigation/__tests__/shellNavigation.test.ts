import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  focusRouteHeading,
  syncActiveNavigationLink,
  syncDocumentTitle
} from '../shellNavigation';

describe('acessibilidade da navegação do shell', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <header class="koba-header__nav">
        <a href="/wc" data-koba-route="wc">Web Component</a>
        <a href="/compare" data-koba-route="compare">Comparar</a>
        <a href="/scenarios" data-koba-route="scenarios">Cenários</a>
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

  it('usa limite de segmento e não marca uma rota apenas por prefixo textual', () => {
    syncActiveNavigationLink('/scenarios-x');

    expect(
      document.querySelector('[data-koba-route="scenarios"]')?.hasAttribute(
        'aria-current'
      )
    ).toBe(false);
    expect(document.querySelectorAll('[aria-current="page"]')).toHaveLength(0);
  });

  it('traz apenas horizontalmente o link ativo para dentro do nav com overflow', () => {
    const navigation = document.querySelector<HTMLElement>(
      '.koba-header__nav'
    )!;
    const scenarios = document.querySelector<HTMLAnchorElement>(
      '[data-koba-route="scenarios"]'
    )!;
    const scrollTo = vi.fn();
    Object.defineProperties(navigation, {
      clientWidth: { configurable: true, value: 240 },
      scrollWidth: { configurable: true, value: 620 },
      scrollLeft: { configurable: true, value: 0 }
    });
    navigation.getBoundingClientRect = vi.fn(() => ({
      left: 80,
      right: 320
    }) as DOMRect);
    scenarios.getBoundingClientRect = vi.fn(() => ({
      left: 460,
      right: 580
    }) as DOMRect);
    navigation.scrollTo = scrollTo;

    syncActiveNavigationLink('/scenarios/card-action-smoke');

    expect(scrollTo).toHaveBeenCalledWith({ left: 260, behavior: 'auto' });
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
    ['/scenarios', 'Cenários de integração · Koba'],
    ['/inventory', 'Inventário de componentes · Koba']
  ])('atualiza o título do documento para a rota %s', (pathname, title) => {
    syncDocumentTitle(pathname);

    expect(document.title).toBe(title);
  });

  it('usa a identidade renderizada no título dinâmico do detalhe e do unknown', () => {
    document.querySelector('main')!.innerHTML = `
      <article data-scenario-detail="card-action-smoke">
        <h1>Card com ação principal</h1>
      </article>`;
    syncDocumentTitle('/scenarios/card-action-smoke');
    expect(document.title).toBe('Card com ação principal · Cenário · Koba');

    document.querySelector('main')!.innerHTML = `
      <article data-scenario-unknown><h1>Cenário não encontrado</h1></article>`;
    syncDocumentTitle('/scenarios/inexistente');
    expect(document.title).toBe('Cenário não encontrado · Koba');
  });
});
