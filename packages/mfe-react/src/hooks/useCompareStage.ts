import { useEffect, useMemo, useState } from 'react';
import type { CatalogComponent } from '../types/catalog.types';
import type { CompareStage, CompareState } from '../types/compare.types';
import { COMPARE_STATE_EVENT, parseCompareState } from '../utils/compareState';

const buildFallbackState = (component: CatalogComponent): CompareState => ({
  componentKey: component.key,
  props: { ...component.initialArgs },
  slots: Object.fromEntries(component.slots.map((slot) => [slot.name, slot.defaultContent]))
});

export const useCompareStage = (component: CatalogComponent): CompareStage => {
  const [state, setState] = useState<CompareState>(() =>
    parseCompareState(window.location.search, buildFallbackState(component))
  );

  useEffect(() => {
    const handleStateEvent = (event: Event) => {
      setState((event as CustomEvent<CompareState>).detail);
    };
    window.addEventListener(COMPARE_STATE_EVENT, handleStateEvent);
    return () => window.removeEventListener(COMPARE_STATE_EVENT, handleStateEvent);
  }, []);

  return useMemo(() => ({ state }), [state]);
};
