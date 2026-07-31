import { useCallback, useMemo, useState } from 'react';
import type { CatalogComponent } from '../types/catalog.types';
import { withoutEnvironmentLocaleProp } from '@koba/contract';

interface GenericPlaygroundState {
  props: Record<string, unknown>;
  slots: Record<string, string>;
}

interface GenericPlaygroundHandlers {
  setProp: (name: string, value: unknown) => void;
  setSlot: (name: string, value: string) => void;
}

export interface GenericPlayground {
  state: GenericPlaygroundState;
  handlers: GenericPlaygroundHandlers;
}

const buildInitialState = (component: CatalogComponent): GenericPlaygroundState => ({
  props: withoutEnvironmentLocaleProp(component, component.initialArgs),
  slots: Object.fromEntries(component.slots.map((slot) => [slot.name, slot.defaultContent]))
});

export const useGenericPlayground = (component: CatalogComponent): GenericPlayground => {
  const [state, setState] = useState<GenericPlaygroundState>(() => buildInitialState(component));

  const setProp = useCallback((name: string, value: unknown) => {
    setState((current) => ({ ...current, props: { ...current.props, [name]: value } }));
  }, []);

  const setSlot = useCallback((name: string, value: string) => {
    setState((current) => ({ ...current, slots: { ...current.slots, [name]: value } }));
  }, []);

  const handlers = useMemo(() => ({ setProp, setSlot }), [setProp, setSlot]);

  return useMemo(() => ({ state, handlers }), [state, handlers]);
};
