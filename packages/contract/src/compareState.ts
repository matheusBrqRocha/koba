import type { CatalogComponent, CompareState } from './types';
import { DEFAULT_LEFT, DEFAULT_RIGHT, findRuntime } from './runtimeCatalog';

export const COMPARE_STATE_EVENT = 'koba:compare-state';

export const defaultCompareState = (component: CatalogComponent): CompareState => ({
  componentKey: component.key,
  props: { ...component.initialArgs },
  slots: Object.fromEntries(component.slots.map((slot) => [slot.name, slot.defaultContent])),
  left: DEFAULT_LEFT,
  right: DEFAULT_RIGHT
});

const validRuntime = (id: unknown, fallback: string): string =>
  typeof id === 'string' && findRuntime(id) ? id : fallback;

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
      slots: { ...fallback.slots, ...parsed.slots },
      left: validRuntime(parsed.left, fallback.left),
      right: validRuntime(parsed.right, fallback.right)
    };
  } catch {
    return fallback;
  }
};

export const serializeCompareState = (state: CompareState): string => {
  const params = new URLSearchParams();
  params.set('state', JSON.stringify(state));
  return params.toString();
};
