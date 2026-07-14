import { useMemo } from 'react';
import type { CatalogComponent } from '../types/catalog.types';
import type { MfeView } from '../types/navigation.types';
import { useKobaLocation } from './useKobaLocation';

export const useMfeView = (catalog: readonly CatalogComponent[], isCompare: boolean): MfeView => {
  const { pathname } = useKobaLocation();

  return useMemo(() => {
    const segments = pathname.split('/').filter(Boolean);
    const componentKey = segments[1];
    const isKnownComponent = componentKey ? catalog.some((component) => component.key === componentKey) : false;

    if (isCompare) {
      return componentKey && isKnownComponent ? { kind: 'compare-stage', componentKey } : { kind: 'compare-idle' };
    }
    if (!componentKey) {
      return { kind: 'list' };
    }
    return isKnownComponent ? { kind: 'playground', componentKey } : { kind: 'not-found', componentKey };
  }, [pathname, catalog, isCompare]);
};
