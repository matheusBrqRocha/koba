import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { ComponentFixture } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CatalogComponent } from '../../types/catalog.types';
import { FakeTgrButtonIcon } from '../../test-fixtures/fake-tgr-button-icon.component';
import { GenericPlaygroundComponent } from '../generic-playground.component';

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
  props: [{ name: 'label', kind: 'text', default: 'Ação' }],
  events: [{ event: 'tgrClick', reactProp: 'onTgrClick' }],
  slots: [{ name: '', defaultContent: '<svg></svg>' }],
  initialArgs: { label: 'Ação', variant: 'default' }
};

const createFixture = (component: CatalogComponent): ComponentFixture<GenericPlaygroundComponent> => {
  const fixture = TestBed.createComponent(GenericPlaygroundComponent);
  fixture.componentRef.setInput('component', component);
  fixture.detectChanges();
  return fixture;
};

describe('GenericPlaygroundComponent', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('inicia o estágio com os initialArgs do catálogo', () => {
    const fixture = createFixture(COMPONENT);
    const debugElement = fixture.debugElement.query(By.directive(FakeTgrButtonIcon));

    expect((debugElement!.componentInstance as FakeTgrButtonIcon).label).toBe('Ação');
  });

  it('atualiza o estágio quando um controle é editado', () => {
    const fixture = createFixture(COMPONENT);

    const input = fixture.nativeElement.querySelector('input[type="text"]') as HTMLInputElement;
    input.value = 'Editado';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const debugElement = fixture.debugElement.query(By.directive(FakeTgrButtonIcon));
    expect((debugElement!.componentInstance as FakeTgrButtonIcon).label).toBe('Editado');
  });

  it('reinicia os contadores de eventos ao trocar de componente', () => {
    const fixture = createFixture(COMPONENT);

    const debugElement = fixture.debugElement.query(By.directive(FakeTgrButtonIcon));
    (debugElement!.componentInstance as FakeTgrButtonIcon).tgrClick.emit(
      new CustomEvent('tgrClick', { detail: { clicked: true } })
    );
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('tgrClick');
    expect(fixture.nativeElement.textContent).toContain('×1');

    fixture.componentRef.setInput('component', { ...COMPONENT, key: 'outro' });
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Nenhum evento disparado ainda');
  });

  it('reinicia as props ao trocar de componente (linkedSignal)', () => {
    const fixture = createFixture(COMPONENT);

    const input = fixture.nativeElement.querySelector('input[type="text"]') as HTMLInputElement;
    input.value = 'Editado';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    fixture.componentRef.setInput('component', { ...COMPONENT, key: 'outro', initialArgs: { label: 'Novo padrão' } });
    fixture.detectChanges();

    const debugElement = fixture.debugElement.query(By.directive(FakeTgrButtonIcon));
    expect((debugElement!.componentInstance as FakeTgrButtonIcon).label).toBe('Novo padrão');
  });
});
