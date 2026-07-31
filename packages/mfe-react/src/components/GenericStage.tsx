import { createElement, useLayoutEffect, useRef } from 'react';
import type { ComponentType } from 'react';
import * as TangerinaReact from '@gol-smiles/tangerina-react';
import { buildSlotMarkup, isRuntimeAvailable } from '@koba/contract';
import type { CatalogComponent } from '../types/catalog.types';

interface GenericStageProps {
  component: CatalogComponent;
  props: Record<string, unknown>;
  slots: Record<string, string>;
  onEvent?: (event: string, detail: unknown) => void;
}

const WRAPPER_EXPORTS = TangerinaReact as unknown as Record<string, ComponentType<Record<string, unknown>>>;

export const GenericStage = ({ component, props, slots, onEvent }: GenericStageProps) => {
  const hostRef = useRef<HTMLElement | null>(null);
  const Cmp = WRAPPER_EXPORTS[component.reactExport];
  const declaredAvailable = isRuntimeAvailable(component, 'react');

  useLayoutEffect(() => {
    if (hostRef.current) {
      hostRef.current.innerHTML = buildSlotMarkup(component, slots);
    }
  }, [component, slots]);

  if (!declaredAvailable || !Cmp) {
    return (
      <p className="koba-react-stage__missing" role="status">
        <code>{component.reactExport}</code> não é exportado por <code>@gol-smiles/tangerina-react</code> nesta
        origem do DS.
      </p>
    );
  }

  const eventHandlers = Object.fromEntries(
    component.events.map(({ event, reactProp }) => [
      reactProp,
      (domEvent: CustomEvent) => onEvent?.(event, domEvent.detail)
    ])
  );

  return createElement(Cmp, { ...props, ...eventHandlers, ref: hostRef });
};
