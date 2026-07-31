import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { CatalogComponent } from '../../types/catalog.types';
import { GenericControls } from '../GenericControls';
import { JsonControl, NumberControl, SelectControl, SlotControl, TextControl, ToggleControl } from '../PlaygroundControls';

describe('GenericControls', () => {
  it('não duplica locale compatível controlado pelo ambiente', () => {
    const component: CatalogComponent = {
      key: 'localized',
      tag: 'tgr-localized',
      name: 'Localized',
      description: '',
      reactExport: 'TgrLocalized',
      props: [
        { name: 'label', kind: 'text', default: 'Data' },
        {
          name: 'locale',
          kind: 'json',
          default: null,
          type: 'Locale',
          resolvedType: 'import("date-fns/locale").Locale'
        }
      ],
      events: [],
      slots: [],
      initialArgs: { label: 'Data', locale: null }
    };

    render(
      <GenericControls
        component={component}
        props={component.initialArgs}
        slots={{}}
        onPropChange={vi.fn()}
        onSlotChange={vi.fn()}
      />
    );

    expect(screen.getByRole('textbox')).toBeInTheDocument();
    expect(screen.queryByText('locale')).not.toBeInTheDocument();
  });
});

describe('TextControl', () => {
  it('mostra label, nome da prop e valor atual', () => {
    render(<TextControl label="Texto do botão" propName="label" value="Comprar" onChange={vi.fn()} />);

    expect(screen.getByText('Texto do botão')).toBeInTheDocument();
    expect(screen.getByText('label')).toBeInTheDocument();
    expect(screen.getByRole('textbox')).toHaveValue('Comprar');
  });

  it('emite o texto digitado', async () => {
    const onChange = vi.fn();
    render(<TextControl label="Texto" propName="label" value="" onChange={onChange} />);

    await userEvent.type(screen.getByRole('textbox'), 'A');

    expect(onChange).toHaveBeenCalledWith('A');
  });
});

describe('SelectControl', () => {
  it('renderiza todas as opções e seleciona o valor atual', () => {
    render(
      <SelectControl label="Variante" propName="variant" value="secondary" options={['primary', 'secondary', 'mini']} onChange={vi.fn()} />
    );

    expect(screen.getAllByRole('option')).toHaveLength(3);
    expect(screen.getByRole('combobox')).toHaveValue('secondary');
  });

  it('emite o valor tipado ao trocar a opção', async () => {
    const onChange = vi.fn();
    render(
      <SelectControl label="Variante" propName="variant" value="primary" options={['primary', 'secondary', 'mini']} onChange={onChange} />
    );

    await userEvent.selectOptions(screen.getByRole('combobox'), 'mini');

    expect(onChange).toHaveBeenCalledExactlyOnceWith('mini');
  });
});

describe('ToggleControl', () => {
  it('mostra label, prop, descrição e estado atual', () => {
    render(
      <ToggleControl label="Carregando" propName="loading" description="Exibe o indicador." checked={true} onChange={vi.fn()} />
    );

    expect(screen.getByText('Carregando')).toBeInTheDocument();
    expect(screen.getByText('loading')).toBeInTheDocument();
    expect(screen.getByText('Exibe o indicador.')).toBeInTheDocument();
    expect(screen.getByRole('checkbox')).toBeChecked();
  });

  it('emite onChange ao clicar', async () => {
    const onChange = vi.fn();
    render(
      <ToggleControl label="Marca" propName="brand" description="Cores da marca." checked={false} onChange={onChange} />
    );

    await userEvent.click(screen.getByRole('checkbox'));

    expect(onChange).toHaveBeenCalledOnce();
  });
});

describe('NumberControl', () => {
  it('mostra o valor atual e emite Number ao digitar', () => {
    const onChange = vi.fn();
    render(<NumberControl label="Peso" propName="weight" value={1} onChange={onChange} />);

    const input = screen.getByRole('spinbutton') as HTMLInputElement;
    expect(input).toHaveValue(1);

    fireEvent.input(input, { target: { value: '42' } });

    expect(onChange).toHaveBeenLastCalledWith(42);
  });
});

describe('JsonControl', () => {
  it('mostra o valor serializado e emite o objeto parseado quando o JSON é válido', () => {
    const onChange = vi.fn();
    render(<JsonControl label="Metadata" propName="metadata" value={{ a: 1 }} onChange={onChange} />);

    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement;
    expect(textarea.value).toContain('"a": 1');

    fireEvent.input(textarea, { target: { value: '{"a":2}' } });

    expect(onChange).toHaveBeenCalledWith({ a: 2 });
  });

  it('não emite quando o JSON é inválido', () => {
    const onChange = vi.fn();
    render(<JsonControl label="Metadata" propName="metadata" value={{ a: 1 }} onChange={onChange} />);

    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement;
    fireEvent.input(textarea, { target: { value: 'not json' } });

    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('SlotControl', () => {
  it('mostra o valor atual e emite o texto editado', async () => {
    const onChange = vi.fn();
    render(<SlotControl label="Slot padrão" value="<svg></svg>" onChange={onChange} />);

    expect(screen.getByRole('textbox')).toHaveValue('<svg></svg>');

    await userEvent.type(screen.getByRole('textbox'), 'x');

    expect(onChange).toHaveBeenCalled();
  });
});
