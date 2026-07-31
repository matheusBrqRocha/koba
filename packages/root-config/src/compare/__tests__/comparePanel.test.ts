import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatalogComponent } from '../../catalog/types';
import { defaultCompareState } from '../compareState';
import { renderComparePanel } from '../comparePanel';
import type { CompareState } from '../types';

const FIXTURE: CatalogComponent = {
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

const queryProp = <TElement extends HTMLElement>(container: HTMLElement, name: string): TElement => {
  const control = container.querySelector<TElement>(`[data-compare-prop="${name}"]`);
  if (!control) {
    throw new Error(`Controle de prop "${name}" não renderizado`);
  }
  return control;
};

describe('renderComparePanel (genérico)', () => {
  let container: HTMLElement;
  let onChange: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    container = document.createElement('aside');
    document.body.replaceChildren(container);
    onChange = vi.fn();
  });

  it('renderiza um controle por prop e um campo por slot', () => {
    renderComparePanel(container, FIXTURE, defaultCompareState(FIXTURE), onChange);

    FIXTURE.props.forEach((prop) => {
      expect(container.querySelector(`[data-compare-prop="${prop.name}"]`)).not.toBeNull();
    });
    expect(container.querySelector('[data-compare-slot=""]')).not.toBeNull();
  });

  it('não duplica locale compatível que pertence ao ambiente global', () => {
    const localized: CatalogComponent = {
      ...FIXTURE,
      props: [
        ...FIXTURE.props,
        {
          name: 'locale',
          kind: 'json',
          default: null,
          type: 'Locale',
          resolvedType: 'import("date-fns/locale").Locale'
        }
      ],
      initialArgs: { ...FIXTURE.initialArgs, locale: null }
    };
    renderComparePanel(
      container,
      localized,
      defaultCompareState(localized),
      onChange
    );

    expect(container.querySelector('[data-compare-prop="locale"]')).toBeNull();
    expect(container.querySelector('.koba-compare-panel__count')?.textContent).toBe(
      String(FIXTURE.props.length + FIXTURE.slots.length)
    );
  });

  it('reflete o estado inicial em cada tipo de controle', () => {
    renderComparePanel(container, FIXTURE, defaultCompareState(FIXTURE), onChange);

    expect(queryProp<HTMLInputElement>(container, 'label').value).toBe('Ação');
    expect(queryProp<HTMLSelectElement>(container, 'variant').value).toBe('default');
    expect(queryProp<HTMLInputElement>(container, 'disabled').checked).toBe(false);
    expect(queryProp<HTMLInputElement>(container, 'weight').value).toBe('1');
  });

  it('emite prop de texto ao digitar', () => {
    renderComparePanel(container, FIXTURE, defaultCompareState(FIXTURE), onChange);

    const labelInput = queryProp<HTMLInputElement>(container, 'label');
    labelInput.value = 'Editado';
    labelInput.dispatchEvent(new Event('input'));

    expect((onChange.mock.lastCall?.[0] as CompareState).props.label).toBe('Editado');
  });

  it('emite prop select ao trocar', () => {
    renderComparePanel(container, FIXTURE, defaultCompareState(FIXTURE), onChange);

    const select = queryProp<HTMLSelectElement>(container, 'variant');
    select.value = 'container';
    select.dispatchEvent(new Event('change'));

    expect((onChange.mock.lastCall?.[0] as CompareState).props.variant).toBe('container');
  });

  it('emite prop toggle ao marcar', () => {
    renderComparePanel(container, FIXTURE, defaultCompareState(FIXTURE), onChange);

    const checkbox = queryProp<HTMLInputElement>(container, 'disabled');
    checkbox.checked = true;
    checkbox.dispatchEvent(new Event('change'));

    expect((onChange.mock.lastCall?.[0] as CompareState).props.disabled).toBe(true);
  });

  it('emite prop number convertido para Number', () => {
    renderComparePanel(container, FIXTURE, defaultCompareState(FIXTURE), onChange);

    const numberInput = queryProp<HTMLInputElement>(container, 'weight');
    numberInput.value = '42';
    numberInput.dispatchEvent(new Event('input'));

    expect((onChange.mock.lastCall?.[0] as CompareState).props.weight).toBe(42);
  });

  it('emite prop json parseado quando o textarea contém JSON válido', () => {
    renderComparePanel(container, FIXTURE, defaultCompareState(FIXTURE), onChange);

    const textarea = queryProp<HTMLTextAreaElement>(container, 'metadata');
    textarea.value = '{"a":2}';
    textarea.dispatchEvent(new Event('input'));

    expect((onChange.mock.lastCall?.[0] as CompareState).props.metadata).toEqual({ a: 2 });
  });

  it('ignora prop json inválido sem emitir', () => {
    renderComparePanel(container, FIXTURE, defaultCompareState(FIXTURE), onChange);

    const textarea = queryProp<HTMLTextAreaElement>(container, 'metadata');
    textarea.value = 'not json';
    textarea.dispatchEvent(new Event('input'));

    expect(onChange).not.toHaveBeenCalled();
  });

  it('emite conteúdo de slot ao editar', () => {
    renderComparePanel(container, FIXTURE, defaultCompareState(FIXTURE), onChange);

    const slotField = container.querySelector<HTMLTextAreaElement>('[data-compare-slot=""]')!;
    slotField.value = '<svg data-new></svg>';
    slotField.dispatchEvent(new Event('input'));

    expect((onChange.mock.lastCall?.[0] as CompareState).slots['']).toBe('<svg data-new></svg>');
  });

  it('emite cópias independentes do estado (sem vazar referência interna)', () => {
    renderComparePanel(container, FIXTURE, defaultCompareState(FIXTURE), onChange);

    const labelInput = queryProp<HTMLInputElement>(container, 'label');
    labelInput.value = 'Primeiro';
    labelInput.dispatchEvent(new Event('input'));
    const firstEmission = onChange.mock.calls[0][0] as CompareState;

    labelInput.value = 'Segundo';
    labelInput.dispatchEvent(new Event('input'));

    expect(firstEmission.props.label).toBe('Primeiro');
  });
});
