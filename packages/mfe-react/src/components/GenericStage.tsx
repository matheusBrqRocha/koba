import { createElement } from 'react';
import type { ComponentType } from 'react';
import * as TangerinaReact from '@gol-smiles/tangerina-react';
import type { CatalogComponent } from '../types/catalog.types';

interface GenericStageProps {
  component: CatalogComponent;
  props: Record<string, unknown>;
  slots: Record<string, string>;
  onEvent?: (event: string, detail: unknown) => void;
}

const WRAPPER_EXPORTS = TangerinaReact as unknown as Record<string, ComponentType<Record<string, unknown>>>;

export const GenericStage = ({ component, props, slots, onEvent }: GenericStageProps) => {
  const Cmp = WRAPPER_EXPORTS[component.reactExport];

  if (!Cmp) {
    return (
      <p className="koba-react-stage__missing">
        <code>{component.reactExport}</code> não é exportado por <code>@gol-smiles/tangerina-react</code> nesta
        branch do DS.
      </p>
    );
  }

  const eventHandlers = Object.fromEntries(
    component.events.map(({ event, reactProp }) => [
      reactProp,
      (domEvent: CustomEvent) => onEvent?.(event, domEvent.detail)
    ])
  );

  const slotChildren = component.slots.map((slot) => (
    <span
      key={slot.name || '__default__'}
      slot={slot.name || undefined}
      dangerouslySetInnerHTML={{ __html: slots[slot.name] ?? '' }}
    />
  ));

  return createElement(Cmp, { ...props, ...eventHandlers }, ...slotChildren);
};
