import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { ComponentFixture } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CatalogComponent } from '../../types/catalog.types';
import {
  KOBA_ENVIRONMENT_STATE_EVENT,
  defaultEnvironmentState
} from '@koba/contract';
import { FakeTgrButtonIcon } from '../../test-fixtures/fake-tgr-button-icon.component';
import { GenericStageComponent } from '../generic-stage.component';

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
  slots: [{ name: '', defaultContent: '<svg data-default></svg>' }],
  initialArgs: { label: 'Ação', variant: 'default' }
};

const createFixture = (
  component: CatalogComponent,
  props: Record<string, unknown>,
  slots: Record<string, string>
): ComponentFixture<GenericStageComponent> => {
  const fixture = TestBed.createComponent(GenericStageComponent);
  fixture.componentRef.setInput('component', component);
  fixture.componentRef.setInput('props', props);
  fixture.componentRef.setInput('slots', slots);
  fixture.detectChanges();
  return fixture;
};

describe('GenericStageComponent', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('resolve o componente do wrapper pelo reactExport e aplica as props', () => {
    const fixture = createFixture(COMPONENT, { label: 'Enviar', variant: 'container' }, { '': '<svg></svg>' });

    const debugElement = fixture.debugElement.query(By.directive(FakeTgrButtonIcon));
    expect(debugElement).not.toBeNull();
    expect((debugElement!.componentInstance as FakeTgrButtonIcon).label).toBe('Enviar');
    expect((debugElement!.componentInstance as FakeTgrButtonIcon).variant).toBe('container');
  });

  it('projeta o conteúdo do slot padrão como filho do host', () => {
    const fixture = createFixture(COMPONENT, {}, { '': '<svg data-slot-content></svg>' });

    const host = fixture.nativeElement.querySelector('tgr-button-icon') as HTMLElement;
    expect(host.querySelector('[data-slot-content]')).not.toBeNull();
  });

  it('emite o evento do DS via eventFired quando o componente dispara', () => {
    const fixture = createFixture(COMPONENT, {}, {});
    const emitted: Array<{ event: string; detail: unknown }> = [];
    fixture.componentInstance.eventFired.subscribe((entry) => emitted.push(entry));

    const debugElement = fixture.debugElement.query(By.directive(FakeTgrButtonIcon));
    (debugElement!.componentInstance as FakeTgrButtonIcon).tgrClick.emit(
      new CustomEvent('tgrClick', { detail: { clicked: true } })
    );

    expect(emitted).toEqual([{ event: 'tgrClick', detail: { clicked: true } }]);
  });

  it('aplica o mesmo objeto locale e lang no boundary Angular sem remontar', () => {
    const localized: CatalogComponent = {
      ...COMPONENT,
      props: [
        {
          name: 'locale',
          kind: 'json',
          default: null,
          type: 'Locale',
          resolvedType: 'import("date-fns/locale").Locale'
        }
      ],
      initialArgs: { ...COMPONENT.initialArgs, locale: null }
    };
    const fixture = createFixture(
      localized,
      { label: 'Data' },
      { '': '<button type="button">Ação do slot</button>' }
    );
    const before = fixture.debugElement.query(By.directive(FakeTgrButtonIcon));
    const slottedButton = (before.nativeElement as HTMLElement).querySelector(
      'button'
    )!;
    slottedButton.focus();

    window.dispatchEvent(
      new CustomEvent(KOBA_ENVIRONMENT_STATE_EVENT, {
        detail: { ...defaultEnvironmentState(), locale: 'es' }
      })
    );
    fixture.detectChanges();

    const after = fixture.debugElement.query(By.directive(FakeTgrButtonIcon));
    expect(after.componentInstance).toBe(before.componentInstance);
    expect(
      (after.nativeElement as HTMLElement).querySelector('button')
    ).toBe(slottedButton);
    expect(document.activeElement).toBe(slottedButton);
    expect((after.componentInstance as FakeTgrButtonIcon).locale).toEqual(
      expect.objectContaining({ code: 'es' })
    );
    expect((after.nativeElement as HTMLElement).lang).toBe('es');
  });

  it('mostra mensagem de ausência quando a tag não está nas DIRECTIVES', () => {
    const missingComponent: CatalogComponent = { ...COMPONENT, tag: 'tgr-inexistente', reactExport: 'TgrInexistente' };
    const fixture = createFixture(missingComponent, {}, {});

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('tgr-inexistente');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('não está nas DIRECTIVES');
  });

  it('respeita indisponibilidade Angular declarada no manifesto', () => {
    const fixture = createFixture(
      {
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
            reason: 'Selector ausente'
          }
        }
      },
      {},
      {}
    );

    expect(fixture.debugElement.query(By.directive(FakeTgrButtonIcon))).toBeNull();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'não está nas DIRECTIVES'
    );
  });
});
