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
    expect(layoutTemplate.content.querySelector('single-spa-router')).not.toBeNull();
  });

  it('a rota /react monta exatamente a casca @koba/mfe-react18 com o catálogo', () => {
    const applications = queryRoute('react').querySelectorAll('application');
    expect(applications).toHaveLength(1);
    expect(applications[0].getAttribute('name')).toBe('@koba/mfe-react18');
    expect(applications[0].getAttribute('props')).toBe('catalog');
  });

  it('a rota /angular monta exatamente a casca @koba/mfe-angular20 com o catálogo', () => {
    const applications = queryRoute('angular').querySelectorAll('application');
    expect(applications).toHaveLength(1);
    expect(applications[0].getAttribute('name')).toBe('@koba/mfe-angular20');
    expect(applications[0].getAttribute('props')).toBe('catalog');
  });

  it('a rota /compare não usa applications de rota — os painéis são hosts de parcel', () => {
    const compareRoute = queryRoute('compare');
    expect(compareRoute.querySelectorAll('application')).toHaveLength(0);
    expect(compareRoute.querySelector('#koba-compare-pane-left')).not.toBeNull();
    expect(compareRoute.querySelector('#koba-compare-pane-right')).not.toBeNull();
  });

  it('o painel esquerdo vem antes do painel direito na comparação', () => {
    const panes = Array.from(queryRoute('compare').querySelectorAll('.koba-compare__pane'));
    expect(panes[0].className).toContain('koba-compare__pane--left');
    expect(panes[1].className).toContain('koba-compare__pane--right');
  });

  it('a rota /compare contém todos os containers que compareScreen manipula', () => {
    const compareRoute = queryRoute('compare');
    [
      'koba-compare-list',
      'koba-compare-detail',
      'koba-compare-heading',
      'koba-compare-panel',
      'koba-compare-runtimes',
      'koba-compare-pane-left',
      'koba-compare-pane-right'
    ].forEach((id) => {
      expect(compareRoute.querySelector(`#${id}`), `#${id} ausente`).not.toBeNull();
    });
    expect(compareRoute.querySelector('#koba-compare-detail')?.hasAttribute('hidden')).toBe(true);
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

  it('a navegação do header cobre react, angular e compare com data-koba-nav', () => {
    const navLinks = Array.from(document.querySelectorAll('.koba-header__nav a[data-koba-route]'));
    const routes = navLinks.map((link) => link.getAttribute('data-koba-route'));

    expect(routes).toEqual(['react', 'angular', 'compare']);
    navLinks.forEach((link) => {
      expect(link.hasAttribute('data-koba-nav')).toBe(true);
      expect(link.getAttribute('href')).toBe(`/${link.getAttribute('data-koba-route')}`);
    });
  });
});
