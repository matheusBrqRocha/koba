import {
  environmentLocaleBinding,
  effectiveKobaUrl,
  isRuntimeAvailable,
  type EnvironmentLocaleBinding
} from '@koba/contract';
import type {
  CatalogComponent,
  EnvironmentState,
  KobaRuntime
} from '@koba/contract';

export interface RuntimeAvailability {
  readonly available: boolean;
  readonly reason?: string;
}

export interface LocaleAvailability {
  readonly binding: EnvironmentLocaleBinding;
  readonly componentSelected: boolean;
  readonly message: string;
  readonly badge?: 'misto' | 'bloqueado';
}

export type EnvironmentAvailability = Readonly<
  Record<KobaRuntime, RuntimeAvailability> & {
    readonly locale: LocaleAvailability;
  }
>;

const RUNTIME_PANE_SELECTORS: Readonly<Record<KobaRuntime, string>> = {
  wc: '.koba-compare__pane--wc',
  react: '.koba-compare__pane--react',
  angular: '.koba-compare__pane--angular'
};

const pathComponentKey = (): string | null => {
  const segments = effectiveKobaUrl().pathname.split('/').filter(Boolean);
  return ['wc', 'react', 'angular', 'compare'].includes(segments[0] ?? '')
    ? (segments[1] ?? null)
    : null;
};

export const currentValidationComponent = (
  catalog: readonly CatalogComponent[]
): CatalogComponent | undefined => {
  const key = pathComponentKey();
  return key ? catalog.find((component) => component.key === key) : undefined;
};

export const runtimeAvailability = (
  component?: CatalogComponent
): EnvironmentAvailability => {
  const runtimes = Object.fromEntries(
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
  ) as Record<KobaRuntime, RuntimeAvailability>;
  const binding = component
    ? environmentLocaleBinding(component)
    : 'unsupported';
  const message = !component
    ? 'Abra um componente para verificar a API de locale.'
    : binding === 'date-fns-object'
      ? 'A prop locale declarada requer objeto date-fns; o Koba envia esse valor aos boundaries disponíveis.'
      : binding === 'string-code'
        ? 'A prop locale declarada aceita string; o Koba envia o código aos boundaries disponíveis.'
        : 'O metadata não declara uma prop locale compatível; apenas lang é aplicado ao host.';
  return {
    ...runtimes,
    locale: { binding, componentSelected: Boolean(component), message }
  };
};

export const scenarioEnvironmentAvailability = (
  catalog: readonly CatalogComponent[],
  componentKeys: readonly string[],
  { blocked = false }: { readonly blocked?: boolean } = {}
): EnvironmentAvailability => {
  const selected = componentKeys
    .map((key) => catalog.find((component) => component.key === key))
    .filter((component): component is CatalogComponent => component !== undefined);
  const runtimes = Object.fromEntries(
    (['wc', 'react', 'angular'] as const).map((runtime) => {
      const unavailable = selected.find(
        (component) => !isRuntimeAvailable(component, runtime)
      );
      return [
        runtime,
        unavailable
          ? {
              available: false,
              reason:
                unavailable.runtimes?.[runtime]?.reason ??
                `Não disponível para ${unavailable.name}.`
            }
          : { available: true }
      ];
    })
  ) as Record<KobaRuntime, RuntimeAvailability>;
  const bindings = new Set(selected.map(environmentLocaleBinding));
  const binding: EnvironmentLocaleBinding = bindings.has('date-fns-object')
    ? 'date-fns-object'
    : bindings.has('string-code')
      ? 'string-code'
      : 'unsupported';
  const message =
    blocked
      ? 'A execução do cenário está bloqueada; consulte os diagnósticos do canvas para validar o suporte de locale.'
      : selected.length === 0
      ? 'O cenário não referencia componentes do manifesto atual.'
      : bindings.size > 1
        ? 'O cenário combina bindings de locale; o Koba aplica a projeção declarada individualmente em cada node.'
      : binding === 'date-fns-object'
        ? 'O cenário inclui componente com locale por objeto date-fns; o Koba aplica a projeção declarada em cada node.'
        : binding === 'string-code'
          ? 'O cenário inclui componente com locale por código; o Koba aplica a projeção declarada em cada node.'
          : 'Os componentes deste cenário usam lang quando não declaram uma prop de locale compatível.';
  return {
    ...runtimes,
    locale: {
      binding,
      componentSelected: selected.length > 0,
      message,
      ...(blocked
        ? { badge: 'bloqueado' as const }
        : bindings.size > 1
          ? { badge: 'misto' as const }
          : {})
    }
  };
};

export const syncEnvironmentLayout = (
  state: EnvironmentState,
  catalog: readonly CatalogComponent[]
): EnvironmentAvailability => {
  const availability = runtimeAvailability(currentValidationComponent(catalog));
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
          .querySelector<HTMLButtonElement>('[data-context-open], [data-environment-open]')
          ?.focus();
      } else {
        runtimeGroup?.focus();
      }
    }
  });

  return availability;
};
