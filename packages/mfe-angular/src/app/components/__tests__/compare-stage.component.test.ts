import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { ComponentFixture } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CatalogComponent } from '../../types/catalog.types';
import type { CompareState } from '../../types/compare.types';
import { COMPARE_STATE_EVENT } from '@koba/contract';
import { FakeTgrButtonIcon } from '../../test-fixtures/fake-tgr-button-icon.component';
import { CompareStageComponent } from '../compare-stage.component';

vi.mock('@gol-smiles/tangerina-angular', async () => {
  const { FakeTgrButtonIcon } = await import('../../test-fixtures/fake-tgr-button-icon.component');
  return { DIRECTIVES: [FakeTgrButtonIcon] };
});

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

const createFixture = (): ComponentFixture<CompareStageComponent> => {
  const fixture = TestBed.createComponent(CompareStageComponent);
  fixture.componentRef.setInput('component', COMPONENT);
  fixture.detectChanges();
  return fixture;
};

const queryButtonIcon = (fixture: ComponentFixture<CompareStageComponent>): FakeTgrButtonIcon => {
  const debugElement = fixture.debugElement.query(By.directive(FakeTgrButtonIcon));
  if (!debugElement) {
    throw new Error('tgr-button-icon não renderizado');
  }
  return debugElement.componentInstance as FakeTgrButtonIcon;
};

describe('CompareStageComponent', () => {
  afterEach(() => {
    history.replaceState(null, '', '/');
    TestBed.resetTestingModule();
  });

  it('identifica o lado como Angular 20 consumindo @gol-smiles/tangerina-angular', () => {
    const element = createFixture().nativeElement as HTMLElement;

    expect(element.textContent).toContain('Angular 20');
    expect(element.textContent).toContain('@gol-smiles/tangerina-angular');
  });

  it('repassa o estado inicial do catálogo como propriedades do componente resolvido', () => {
    const buttonIcon = queryButtonIcon(createFixture());

    expect(buttonIcon.label).toBe('Ação');
    expect(buttonIcon.variant).toBe('default');
  });

  it('repassa o estado da URL como propriedades quando persistido', () => {
    const persisted = JSON.stringify({
      componentKey: 'button-icon',
      props: { label: 'Da URL', variant: 'container' },
      slots: { '': '<svg></svg>' }
    });
    history.replaceState(null, '', `/compare/button-icon?state=${encodeURIComponent(persisted)}`);
    const buttonIcon = queryButtonIcon(createFixture());

    expect(buttonIcon.label).toBe('Da URL');
    expect(buttonIcon.variant).toBe('container');
  });

  it('atualiza as propriedades quando o shell publica novo estado', () => {
    const fixture = createFixture();

    publishFromShell({
      componentKey: 'button-icon',
      props: { label: 'Publicado', variant: 'container' },
      slots: { '': '<svg></svg>' }
    });
    fixture.detectChanges();

    const buttonIcon = queryButtonIcon(fixture);
    expect(buttonIcon.label).toBe('Publicado');
    expect(buttonIcon.variant).toBe('container');
  });

  it('ignora publicações do shell para outro componente', () => {
    const fixture = createFixture();

    publishFromShell({
      componentKey: 'outro-componente',
      props: { label: 'Não deveria aparecer' },
      slots: {}
    });
    fixture.detectChanges();

    const buttonIcon = queryButtonIcon(fixture);
    expect(buttonIcon.label).toBe('Ação');
  });

  it('não anuncia um inspetor sem eventos quando o wrapper está indisponível', () => {
    const fixture = TestBed.createComponent(CompareStageComponent);
    fixture.componentRef.setInput('component', {
      ...COMPONENT,
      runtimes: {
        wc: {
          available: true,
          packageName: '@gol-smiles/tangerina-web-core',
          kind: 'custom-element',
          name: COMPONENT.tag
        },
        react: {
          available: true,
          packageName: '@gol-smiles/tangerina-react',
          kind: 'named-export',
          name: COMPONENT.reactExport
        },
        angular: {
          available: false,
          packageName: '@gol-smiles/tangerina-angular',
          kind: 'directive',
          name: COMPONENT.reactExport,
          reason: 'Directive ausente'
        }
      }
    });
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('não está nas DIRECTIVES');
    expect(element.textContent).not.toContain('Nenhum evento disparado ainda');
    expect(element.querySelector('[data-event-inspector]')).toBeNull();
  });
});
