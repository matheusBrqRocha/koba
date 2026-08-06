import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const INDEX_HTML_PATH = resolve(__dirname, '../../packages/root-config/index.html');

let document: Document;
let layoutTemplate: HTMLTemplateElement;

beforeAll(() => {
  const html = readFileSync(INDEX_HTML_PATH, 'utf-8');
  document = new DOMParser().parseFromString(html, 'text/html');
  const template = document.querySelector<HTMLTemplateElement>('#single-spa-layout');
  if (!template) {
    throw new Error('Template #single-spa-layout ausente no index.html');
  }
  layoutTemplate = template;
});

const queryRoute = (path: string): Element => {
  const route = layoutTemplate.content.querySelector(`route[path="${path}"]`);
  if (!route) {
    throw new Error(`Rota "${path}" ausente no layout`);
  }
  return route;
};

describe('layout Single-SPA do shell (index.html)', () => {
  it('define o template #single-spa-layout esperado pelo root-config', () => {
    const router = layoutTemplate.content.querySelector('single-spa-router');

    expect(router).not.toBeNull();
    expect(router?.getAttribute('containerel')).toBe('#koba-router-slot');
    expect(document.getElementById('koba-environment-slot')?.nextElementSibling?.id).toBe(
      'koba-context-slot'
    );
    expect(document.getElementById('koba-context-slot')?.nextElementSibling?.id).toBe(
      'koba-router-slot'
    );
  });

  it('oferece um atalho de teclado para o conteúdo principal', () => {
    const skipLink = document.querySelector<HTMLAnchorElement>('.koba-skip-link');
    const main = layoutTemplate.content.querySelector<HTMLElement>('main');

    expect(skipLink?.textContent?.trim()).toBe('Pular para o conteúdo');
    expect(skipLink?.getAttribute('href')).toBe('#koba-main-content');
    expect(document.body.firstElementChild).toBe(skipLink);
    expect(main?.id).toBe('koba-main-content');
    expect(main?.tabIndex).toBe(-1);
  });

  it('a rota /react monta exatamente o MFE @koba/mfe-react com o catálogo', () => {
    const applications = queryRoute('react').querySelectorAll('application');
    expect(applications).toHaveLength(1);
    expect(applications[0].getAttribute('name')).toBe('@koba/mfe-react');
    expect(applications[0].getAttribute('props')).toBe('catalog');
  });

  it('a rota /angular monta exatamente o MFE @koba/mfe-angular com o catálogo', () => {
    const applications = queryRoute('angular').querySelectorAll('application');
    expect(applications).toHaveLength(1);
    expect(applications[0].getAttribute('name')).toBe('@koba/mfe-angular');
    expect(applications[0].getAttribute('props')).toBe('catalog');
  });

  it('a rota /wc monta somente o MFE Web Component puro com o catálogo', () => {
    const applications = queryRoute('wc').querySelectorAll('application');

    expect(applications).toHaveLength(1);
    expect(applications[0].getAttribute('name')).toBe('@koba/mfe-wc');
    expect(applications[0].getAttribute('props')).toBe('catalog');
  });

  it('a rota /wc oferece lista, detalhe, estágio e painel controlados pelo shell', () => {
    const wcRoute = queryRoute('wc');

    ['koba-wc-list', 'koba-wc-detail', 'koba-wc-heading', 'koba-wc-stage', 'koba-wc-panel'].forEach(
      (id) => {
        expect(wcRoute.querySelector(`#${id}`), `#${id} ausente`).not.toBeNull();
      }
    );
    expect(wcRoute.querySelector('#koba-wc-detail')?.hasAttribute('hidden')).toBe(true);
  });

  it('a rota /compare monta WC, React e Angular com catalog + isCompare', () => {
    const applications = Array.from(queryRoute('compare').querySelectorAll('application'));
    const names = applications.map((application) => application.getAttribute('name'));

    expect(names).toEqual(['@koba/mfe-wc', '@koba/mfe-react', '@koba/mfe-angular']);
    applications.forEach((application) => {
      expect(application.getAttribute('props')).toBe('catalog,isCompare');
    });
  });

  it('o pane WC vem antes dos panes React e Angular na comparação', () => {
    const panes = Array.from(queryRoute('compare').querySelectorAll('.koba-compare__pane'));
    expect(panes[0].className).toContain('koba-compare__pane--wc');
    expect(panes[1].className).toContain('koba-compare__pane--react');
    expect(panes[2].className).toContain('koba-compare__pane--angular');
  });

  it('a rota /compare contém todos os containers que compareScreen manipula', () => {
    const compareRoute = queryRoute('compare');
    ['koba-compare-list', 'koba-compare-detail', 'koba-compare-heading', 'koba-compare-panel'].forEach((id) => {
      expect(compareRoute.querySelector(`#${id}`), `#${id} ausente`).not.toBeNull();
    });
    expect(compareRoute.querySelector('#koba-compare-detail')?.hasAttribute('hidden')).toBe(true);
  });

  it('a rota /inventory oferece um container próprio sem montar MFE', () => {
    const inventoryRoute = queryRoute('inventory');

    expect(inventoryRoute.querySelector('#koba-inventory')).not.toBeNull();
    expect(inventoryRoute.querySelectorAll('application')).toHaveLength(0);
  });

  it('a rota /scenarios reserva o slot do shell sem application estática', () => {
    const scenariosRoute = queryRoute('scenarios');

    expect(scenariosRoute.querySelector('#koba-scenario-root')).not.toBeNull();
    expect(scenariosRoute.querySelectorAll('application')).toHaveLength(0);
  });

  it('possui rota default (welcome) fora dos MFEs', () => {
    expect(layoutTemplate.content.querySelector('route[default]')).not.toBeNull();
  });

  it('os cards da home apontam para os wrappers corretos de cada framework', () => {
    const defaultRoute = layoutTemplate.content.querySelector('route[default]')!;
    const reactCard = defaultRoute.querySelector('.koba-card--react');
    const angularCard = defaultRoute.querySelector('.koba-card--angular');

    expect(reactCard?.textContent).toContain('@gol-smiles/tangerina-react');
    expect(reactCard?.getAttribute('href')).toBe('/react');
    expect(angularCard?.textContent).toContain('@gol-smiles/tangerina-angular');
    expect(angularCard?.getAttribute('href')).toBe('/angular');
  });

  it('a navegação do header inclui cenários depois de comparar e antes do inventário', () => {
    const nav = document.querySelector('.koba-header__nav')!;
    const navLinks = Array.from(nav.querySelectorAll('a[data-koba-route]'));
    const routes = navLinks.map((link) => link.getAttribute('data-koba-route'));

    expect(nav.getAttribute('aria-label')).toBe('Navegação principal');
    expect(routes).toEqual([
      'wc',
      'react',
      'angular',
      'compare',
      'scenarios',
      'inventory'
    ]);
    navLinks.forEach((link) => {
      expect(link.hasAttribute('data-koba-nav')).toBe(true);
      expect(link.getAttribute('href')).toBe(`/${link.getAttribute('data-koba-route')}`);
    });
  });
});
