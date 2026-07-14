import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import type { CatalogComponent } from '../../types/catalog.types';
import { CatalogListComponent } from '../catalog-list.component';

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

const createFixture = (
  catalog: readonly CatalogComponent[],
  basePath = '/angular',
  actionText = 'Abrir playground Angular'
): ComponentFixture<CatalogListComponent> => {
  const fixture = TestBed.createComponent(CatalogListComponent);
  fixture.componentRef.setInput('catalog', catalog);
  fixture.componentRef.setInput('basePath', basePath);
  fixture.componentRef.setInput('actionText', actionText);
  fixture.detectChanges();
  return fixture;
};

describe('CatalogListComponent', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('avisa quando o shell não envia catálogo', () => {
    const fixture = createFixture([]);
    const element = fixture.nativeElement as HTMLElement;

    expect(element.textContent).toContain('Nenhum componente recebido do shell');
    expect(element.textContent).toContain('@koba/root-config');
  });

  it('renderiza um card por componente do catálogo', () => {
    const fixture = createFixture(CATALOG);
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelectorAll('a')).toHaveLength(2);
    expect(element.textContent).toContain('Button');
    expect(element.textContent).toContain('tgr-button');
    expect(element.textContent).toContain('Checkbox');
    expect(element.textContent).toContain('tgr-checkbox');
  });

  it('gera links com o basePath do ambiente Angular', () => {
    const fixture = createFixture(CATALOG);
    const links = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('a'));

    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/angular/button', '/angular/checkbox']);
  });

  it('marca os cards com data-koba-nav para a navegação do shell', () => {
    const fixture = createFixture(CATALOG);

    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('a')).forEach((link) => {
      expect(link.hasAttribute('data-koba-nav')).toBe(true);
    });
  });

  it('exibe o texto de ação em todos os cards', () => {
    const fixture = createFixture(CATALOG);
    const element = fixture.nativeElement as HTMLElement;

    expect(element.textContent?.match(/Abrir playground Angular/g)).toHaveLength(CATALOG.length);
  });
});
