import { isRuntimeAvailable } from '@koba/contract';
import type {
  CatalogComponent,
  EnvironmentState,
  KobaRuntime
} from '@koba/contract';

export interface RuntimeAvailability {
  readonly available: boolean;
  readonly reason?: string;
}

export type EnvironmentAvailability = Readonly<
  Record<KobaRuntime, RuntimeAvailability>
>;

const RUNTIME_PANE_SELECTORS: Readonly<Record<KobaRuntime, string>> = {
  wc: '.koba-compare__pane--wc',
  react: '.koba-compare__pane--react',
  angular: '.koba-compare__pane--angular'
};

const pathComponentKey = (): string | null => {
  const segments = window.location.pathname.split('/').filter(Boolean);
  return segments[0] === 'compare' ? (segments[1] ?? null) : null;
};

export const currentCompareComponent = (
  catalog: readonly CatalogComponent[]
): CatalogComponent | undefined => {
  const key = pathComponentKey();
  return key ? catalog.find((component) => component.key === key) : undefined;
};

export const runtimeAvailability = (
  component?: CatalogComponent
): EnvironmentAvailability =>
  Object.fromEntries(
    (['wc', 'react', 'angular'] as const).map((runtime) => {
      const binding = component?.runtimes?.[runtime];
      const available = !component || isRuntimeAvailable(component, runtime);
      return [
        runtime,
        {
          available,
          reason: available
            ? undefined
            : binding?.reason ?? `Não disponível para ${component?.name ?? 'este componente'}.`
        }
      ];
    })
  ) as EnvironmentAvailability;

export const syncEnvironmentLayout = (
  state: EnvironmentState,
  catalog: readonly CatalogComponent[]
): EnvironmentAvailability => {
  const availability = runtimeAvailability(currentCompareComponent(catalog));
  const selected = state.runtimes.filter(
    (runtime) => availability[runtime].available
  );
  const effective =
    selected.length > 0
      ? selected
      : (['wc', 'react', 'angular'] as const).filter(
          (runtime) => availability[runtime].available
        ).slice(0, 1);

  const panes = document.querySelector('.koba-compare__panes');
  if (panes instanceof HTMLElement) {
    panes.dataset.kobaRuntimeCount = String(effective.length);
  }

  (Object.keys(RUNTIME_PANE_SELECTORS) as KobaRuntime[]).forEach((runtime) => {
    const pane = document.querySelector<HTMLElement>(
      RUNTIME_PANE_SELECTORS[runtime]
    );
    if (!pane) {
      return;
    }
    const shouldHide = !effective.includes(runtime);
    const focusedPaneWillHide =
      shouldHide && pane.contains(document.activeElement);
    pane.hidden = shouldHide;
    pane.setAttribute('aria-hidden', String(shouldHide));
    if (focusedPaneWillHide) {
      const runtimeGroup = document.querySelector<HTMLElement>(
        '[data-environment-runtimes]'
      );
      const containingDialog = runtimeGroup?.closest('dialog');
      if (containingDialog && !containingDialog.open) {
        document
          .querySelector<HTMLButtonElement>('[data-environment-open]')
          ?.focus();
      } else {
        runtimeGroup?.focus();
      }
    }
  });

  return availability;
};
