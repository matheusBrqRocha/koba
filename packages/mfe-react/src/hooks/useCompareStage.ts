import { useEffect, useMemo, useState } from 'react';
import type { CatalogComponent } from '../types/catalog.types';
import type { CompareStage, CompareState } from '../types/compare.types';
import {
  COMPARE_STATE_EVENT,
  defaultCompareState,
  parseCompareState
} from '@koba/contract';

export const useCompareStage = (component: CatalogComponent): CompareStage => {
  const [state, setState] = useState<CompareState>(() =>
    parseCompareState(window.location.search, defaultCompareState(component))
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
