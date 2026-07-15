import { createElement, useLayoutEffect, useRef } from 'react';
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

/**
 * Slot nomeado precisa do wrapper `<span slot="...">` para o browser roteá-lo;
 * o slot padrão precisa entrar como filho cru — senão o `<span>` vira o único
 * nó atribuído e quebra layout flex/`::slotted()` que dependa dos filhos reais
 * (ex.: tgr-button-group). Espelha `applySlots` do lado Angular.
 */
const buildSlotMarkup = (component: CatalogComponent, slots: Record<string, string>): string =>
  component.slots
    .map((slot) => (slot.name ? `<span slot="${slot.name}">${slots[slot.name] ?? ''}</span>` : (slots[''] ?? '')))
    .join('');

export const GenericStage = ({ component, props, slots, onEvent }: GenericStageProps) => {
  const hostRef = useRef<HTMLElement | null>(null);
  const Cmp = WRAPPER_EXPORTS[component.reactExport];

  useLayoutEffect(() => {
    if (hostRef.current) {
      hostRef.current.innerHTML = buildSlotMarkup(component, slots);
    }
  }, [component, slots]);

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

  return createElement(Cmp, { ...props, ...eventHandlers, ref: hostRef });
};
