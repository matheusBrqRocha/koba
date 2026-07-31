import type { CatalogComponent } from '../types/catalog.types';
import { environmentVisibleControls } from '@koba/contract';
import { JsonControl, NumberControl, SelectControl, SlotControl, TextControl, ToggleControl } from './PlaygroundControls';

interface GenericControlsProps {
  component: CatalogComponent;
  props: Record<string, unknown>;
  slots: Record<string, string>;
  onPropChange: (name: string, value: unknown) => void;
  onSlotChange: (name: string, value: string) => void;
}

export const GenericControls = ({ component, props, slots, onPropChange, onSlotChange }: GenericControlsProps) => (
  <div className="koba-react-playground__controls">
    <h3 className="koba-react-playground__controls-title">Propriedades</h3>
    <p className="koba-react-playground__controls-hint">Ajuste os valores e veja o componente reagir na hora.</p>
    {environmentVisibleControls(component).map((prop) => {
      const value = props[prop.name];
      switch (prop.kind) {
        case 'toggle':
          return (
            <ToggleControl
              key={prop.name}
              label={prop.name}
              propName={prop.name}
              description={prop.docs ?? ''}
              checked={Boolean(value)}
              onChange={() => onPropChange(prop.name, !value)}
            />
          );
        case 'select':
          return (
            <SelectControl
              key={prop.name}
              label={prop.name}
              propName={prop.name}
              value={String(value ?? '')}
              options={prop.options ?? []}
              onChange={(next) => onPropChange(prop.name, next)}
            />
          );
        case 'number':
          return (
            <NumberControl
              key={prop.name}
              label={prop.name}
              propName={prop.name}
              value={Number(value ?? 0)}
              onChange={(next) => onPropChange(prop.name, next)}
            />
          );
        case 'json':
          return (
            <JsonControl
              key={prop.name}
              label={prop.name}
              propName={prop.name}
              value={value}
              onChange={(next) => onPropChange(prop.name, next)}
            />
          );
        case 'text':
        default:
          return (
            <TextControl
              key={prop.name}
              label={prop.name}
              propName={prop.name}
              value={String(value ?? '')}
              onChange={(next) => onPropChange(prop.name, next)}
            />
          );
      }
    })}
    {component.slots.map((slot) => (
      <SlotControl
        key={slot.name || '__default__'}
        label={slot.name ? `Slot "${slot.name}"` : 'Slot padrão'}
        value={slots[slot.name] ?? ''}
        onChange={(next) => onSlotChange(slot.name, next)}
      />
    ))}
  </div>
);
