import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CatalogComponent } from '../../types/catalog.types';
import { GenericControlsComponent } from '../generic-controls.component';

const COMPONENT: CatalogComponent = {
  key: 'kitchen-sink',
  tag: 'tgr-kitchen-sink',
  name: 'Kitchen Sink',
  description: '',
  reactExport: 'TgrKitchenSink',
  props: [
    { name: 'label', kind: 'text', default: 'Ação' },
    { name: 'variant', kind: 'select', default: 'default', options: ['default', 'container'] },
    { name: 'disabled', kind: 'toggle', default: false },
    { name: 'weight', kind: 'number', default: 1 },
    { name: 'metadata', kind: 'json', default: { a: 1 } }
  ],
  events: [],
  slots: [{ name: '', defaultContent: '<svg></svg>' }],
  initialArgs: { label: 'Ação', variant: 'default', disabled: false, weight: 1, metadata: { a: 1 } }
};

const createFixture = (): ComponentFixture<GenericControlsComponent> => {
  const fixture = TestBed.createComponent(GenericControlsComponent);
  fixture.componentRef.setInput('component', COMPONENT);
  fixture.componentRef.setInput('props', { ...COMPONENT.initialArgs });
  fixture.componentRef.setInput('slots', { '': '<svg></svg>' });
  fixture.detectChanges();
  return fixture;
};

describe('GenericControlsComponent', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('renderiza um controle por prop e um campo por slot', () => {
    const fixture = createFixture();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelectorAll('input, select, textarea').length).toBe(6);
  });

  it('não duplica locale compatível controlado pelo ambiente', () => {
    const fixture = TestBed.createComponent(GenericControlsComponent);
    const localized: CatalogComponent = {
      ...COMPONENT,
      props: [
        ...COMPONENT.props,
        {
          name: 'locale',
          kind: 'json',
          default: null,
          type: 'Locale',
          resolvedType: 'import("date-fns/locale").Locale'
        }
      ]
    };
    fixture.componentRef.setInput('component', localized);
    fixture.componentRef.setInput('props', {
      ...COMPONENT.initialArgs,
      locale: null
    });
    fixture.componentRef.setInput('slots', { '': '<svg></svg>' });
    fixture.detectChanges();

    expect(
      (fixture.nativeElement as HTMLElement).querySelectorAll(
        'input, select, textarea'
      ).length
    ).toBe(6);
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain(
      'locale'
    );
  });

  it('emite propChange ao alternar o toggle', () => {
    const fixture = createFixture();
    const spy = vi.fn();
    fixture.componentInstance.propChange.subscribe(spy);

    const checkbox = fixture.nativeElement.querySelector('input[type="checkbox"]') as HTMLInputElement;
    checkbox.dispatchEvent(new Event('change'));

    expect(spy).toHaveBeenCalledWith({ name: 'disabled', value: true });
  });

  it('emite propChange ao trocar o select', () => {
    const fixture = createFixture();
    const spy = vi.fn();
    fixture.componentInstance.propChange.subscribe(spy);

    const select = fixture.nativeElement.querySelector('select') as HTMLSelectElement;
    select.value = 'container';
    select.dispatchEvent(new Event('change'));

    expect(spy).toHaveBeenCalledWith({ name: 'variant', value: 'container' });
  });

  it('emite propChange com Number ao editar o campo numérico', () => {
    const fixture = createFixture();
    const spy = vi.fn();
    fixture.componentInstance.propChange.subscribe(spy);

    const input = fixture.nativeElement.querySelector('input[type="number"]') as HTMLInputElement;
    input.value = '42';
    input.dispatchEvent(new Event('input'));

    expect(spy).toHaveBeenCalledWith({ name: 'weight', value: 42 });
  });

  it('emite propChange com o objeto parseado quando o textarea json é válido', () => {
    const fixture = createFixture();
    const spy = vi.fn();
    fixture.componentInstance.propChange.subscribe(spy);

    const textarea = fixture.nativeElement.querySelector('textarea.koba-angular-control__field--json') as HTMLTextAreaElement;
    textarea.value = '{"a":2}';
    textarea.dispatchEvent(new Event('input'));

    expect(spy).toHaveBeenCalledWith({ name: 'metadata', value: { a: 2 } });
  });

  it('não emite quando o json é inválido', () => {
    const fixture = createFixture();
    const spy = vi.fn();
    fixture.componentInstance.propChange.subscribe(spy);

    const textarea = fixture.nativeElement.querySelector('textarea.koba-angular-control__field--json') as HTMLTextAreaElement;
    textarea.value = 'not json';
    textarea.dispatchEvent(new Event('input'));

    expect(spy).not.toHaveBeenCalled();
  });

  it('emite slotChange ao editar o campo de slot', () => {
    const fixture = createFixture();
    const spy = vi.fn();
    fixture.componentInstance.slotChange.subscribe(spy);

    const textarea = fixture.nativeElement.querySelectorAll('textarea')[1] as HTMLTextAreaElement;
    textarea.value = '<svg data-new></svg>';
    textarea.dispatchEvent(new Event('input'));

    expect(spy).toHaveBeenCalledWith({ name: '', value: '<svg data-new></svg>' });
  });
});
