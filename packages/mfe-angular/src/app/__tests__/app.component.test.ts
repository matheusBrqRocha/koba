import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppComponent } from '../app.component';
import { kobaCatalog, kobaIsCompare } from '../koba-context';
import type { CatalogComponent } from '../types/catalog.types';
import { FakeTgrButtonIcon } from '../test-fixtures/fake-tgr-button-icon.component';

vi.mock('@gol-smiles/tangerina-angular', async () => {
  const { FakeTgrButtonIcon } = await import('../test-fixtures/fake-tgr-button-icon.component');
  return { DIRECTIVES: [FakeTgrButtonIcon] };
});

const CATALOG: readonly CatalogComponent[] = [
  {
    key: 'button-icon',
    tag: 'tgr-button-icon',
    name: 'Button Icon',
    description: 'Botão só de ícone',
    reactExport: 'TgrButtonIcon',
    props: [],
    events: [{ event: 'tgrClick', reactProp: 'onTgrClick' }],
    slots: [{ name: '', defaultContent: '<svg></svg>' }],
    initialArgs: { label: 'Ação', variant: 'default' }
  }
];

const renderAt = (path: string): ComponentFixture<AppComponent> => {
  history.replaceState(null, '', path);
  const fixture = TestBed.createComponent(AppComponent);
  fixture.detectChanges();
  return fixture;
};

describe('AppComponent (roteamento interno do MFE Angular)', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ schemas: [CUSTOM_ELEMENTS_SCHEMA] });
    kobaCatalog.set(CATALOG);
    kobaIsCompare.set(false);
  });

  afterEach(() => {
    kobaCatalog.set([]);
    kobaIsCompare.set(false);
    history.replaceState(null, '', '/');
    TestBed.resetTestingModule();
  });

  it('em /angular mostra a lista de componentes do catálogo', () => {
    const element = renderAt('/angular').nativeElement as HTMLElement;

    expect(element.textContent).toContain('Micro-frontend Angular 20');
    expect(element.textContent).toContain('Componentes disponíveis');
    expect(element.querySelector('a[href="/angular/button-icon"]')).not.toBeNull();
  });

  it('em /angular/button-icon abre o playground Angular', () => {
    const element = renderAt('/angular/button-icon').nativeElement as HTMLElement;

    expect(element.textContent).toContain('Playground Angular');
    expect(element.querySelector('koba-generic-playground')).not.toBeNull();
    expect(element.querySelector('a[href="/angular"]')).not.toBeNull();
  });

  it('em /angular/inexistente mostra a tela de não encontrado', () => {
    const element = renderAt('/angular/inexistente').nativeElement as HTMLElement;

    expect(element.textContent).toContain('Componente não encontrado');
    expect(element.querySelector('a[href="/angular"]')).not.toBeNull();
  });

  it('no modo compare renderiza apenas o palco quando há componente conhecido', () => {
    kobaIsCompare.set(true);
    const element = renderAt('/compare/button-icon').nativeElement as HTMLElement;

    expect(element.querySelector('koba-compare-stage')).not.toBeNull();
    expect(element.textContent).not.toContain('Playground Angular');
    expect(element.textContent).not.toContain('Componentes disponíveis');
  });

  it('no modo compare sem componente selecionado não renderiza nada', () => {
    kobaIsCompare.set(true);
    const element = renderAt('/compare').nativeElement as HTMLElement;

    expect(element.textContent?.trim()).toBe('');
  });

  it('no modo compare com componente desconhecido fica ocioso', () => {
    kobaIsCompare.set(true);
    const element = renderAt('/compare/inexistente').nativeElement as HTMLElement;

    expect(element.querySelector('koba-compare-stage')).toBeNull();
    expect(element.textContent?.trim()).toBe('');
  });

  it('reage à navegação do shell (single-spa:routing-event)', () => {
    const fixture = renderAt('/angular');

    history.replaceState(null, '', '/angular/button-icon');
    window.dispatchEvent(new Event('single-spa:routing-event'));
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Playground Angular');
  });
});
