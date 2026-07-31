import type { CatalogComponent, CompareState } from './types';
import {
  environmentVisibleControls,
  withoutEnvironmentLocaleProp
} from './environmentLocale';

export const COMPARE_STATE_EVENT = 'koba:compare-state';

export const defaultCompareState = (
  component: CatalogComponent
): CompareState => ({
  componentKey: component.key,
  props: {
    ...Object.fromEntries(
      environmentVisibleControls(component).map((control) => [
        control.name,
        control.default
      ])
    ),
    ...withoutEnvironmentLocaleProp(component, component.initialArgs)
  },
  slots: Object.fromEntries(
    component.slots.map((slot) => [slot.name, slot.defaultContent])
  )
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
    const parsedProps =
      parsed.props && typeof parsed.props === 'object'
        ? Object.fromEntries(
            Object.entries(parsed.props).filter(([name]) =>
              Object.hasOwn(fallback.props, name)
            )
          )
        : {};
    return {
      componentKey: fallback.componentKey,
      props: { ...fallback.props, ...parsedProps },
      slots: { ...fallback.slots, ...parsed.slots }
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
