import { createElement, useLayoutEffect, useMemo, useRef } from 'react';
import type { ComponentType } from 'react';
import * as TangerinaReact from '@gol-smiles/tangerina-react';
import {
  buildSlotMarkup,
  isRuntimeAvailable,
  KOBA_RUNTIME_ENVIRONMENT_APPLIED_EVENT,
  withEnvironmentLocale
} from '@koba/contract';
import type { CatalogComponent } from '../types/catalog.types';
import { useEnvironmentState } from '../hooks/useEnvironmentState';

interface GenericStageProps {
  component: CatalogComponent;
  props: Record<string, unknown>;
  slots: Record<string, string>;
  onEvent?: (event: string, detail: unknown) => void;
}

const WRAPPER_EXPORTS = TangerinaReact as unknown as Record<string, ComponentType<Record<string, unknown>>>;

export const GenericStage = ({ component, props, slots, onEvent }: GenericStageProps) => {
  const hostRef = useRef<HTMLElement | null>(null);
  const environment = useEnvironmentState();
  const Cmp = WRAPPER_EXPORTS[component.reactExport];
  const declaredAvailable = isRuntimeAvailable(component, 'react');

  useLayoutEffect(() => {
    if (hostRef.current) {
      hostRef.current.innerHTML = buildSlotMarkup(component, slots);
    }
  }, [component, slots]);

  useLayoutEffect(() => {
    if (hostRef.current) {
      hostRef.current.lang = environment.locale;
      hostRef.current.dataset.kobaLocale = environment.locale;
      window.dispatchEvent(
        new CustomEvent(KOBA_RUNTIME_ENVIRONMENT_APPLIED_EVENT, {
          detail: { runtime: 'react', locale: environment.locale }
        })
      );
    }
  }, [component, environment]);

  const effectiveProps = useMemo(
    () => withEnvironmentLocale(component, props, environment.locale),
    [component, environment.locale, props]
  );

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

  return createElement(Cmp, {
    ...effectiveProps,
    ...eventHandlers,
    ref: hostRef
  });
};
