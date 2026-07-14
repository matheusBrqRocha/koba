import type { CatalogComponent } from '../types/catalog.types';
import type { CompareState } from '../types/compare.types';

export const COMPARE_STATE_EVENT = 'koba:compare-state';

export const defaultCompareState = (component: CatalogComponent): CompareState => ({
  componentKey: component.key,
  props: { ...component.initialArgs },
  slots: Object.fromEntries(component.slots.map((slot) => [slot.name, slot.defaultContent]))
});

export const parseCompareState = (search: string, fallback: CompareState): CompareState => {
  const params = new URLSearchParams(search);
  const raw = params.get('state');
  if (!raw) {
    return fallback;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<CompareState>;
    if (parsed.componentKey !== fallback.componentKey) {
      return fallback;
    }
    return {
      componentKey: fallback.componentKey,
      props: { ...fallback.props, ...parsed.props },
      slots: { ...fallback.slots, ...parsed.slots }
    };
  } catch {
    return fallback;
  }
};
