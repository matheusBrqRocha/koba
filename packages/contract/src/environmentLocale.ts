import { enUS, es, ptBR, type Locale } from 'date-fns/locale';
import type { CatalogComponent, ControlSpec } from './types';
import type { KobaLocale } from './environmentState';

export type EnvironmentLocaleBinding =
  | 'date-fns-object'
  | 'string-code'
  | 'unsupported';

const localeByCode: Readonly<Record<KobaLocale, Locale>> = {
  'pt-BR': ptBR,
  'en-US': enUS,
  es
};

const DATE_FNS_LOCALE_REFERENCE =
  /(?:^|["'/])date-fns(?:\/locale)?(?:["'/]|$)/i;

export const isLocaleControl = (control: ControlSpec): boolean =>
  control.name === 'locale';

export const environmentLocaleBinding = (
  component: Pick<CatalogComponent, 'props'>
): EnvironmentLocaleBinding => {
  const control = component.props.find(isLocaleControl);
  if (!control) {
    return 'unsupported';
  }
  const declaredType = `${control.type ?? ''} ${control.resolvedType ?? ''}`;
  const declaresLocale = /(?:^|[^A-Za-z])Locale(?:[^A-Za-z]|$)/.test(
    declaredType
  );
  if (declaresLocale) {
    return DATE_FNS_LOCALE_REFERENCE.test(declaredType)
      ? 'date-fns-object'
      : 'unsupported';
  }
  if (/(?:^|[^A-Za-z])string(?:[^A-Za-z]|$)/i.test(declaredType)) {
    return 'string-code';
  }
  return 'unsupported';
};

export const resolveDateFnsLocale = (locale: KobaLocale): Locale =>
  localeByCode[locale];

export const withEnvironmentLocale = (
  component: Pick<CatalogComponent, 'props'>,
  props: Readonly<Record<string, unknown>>,
  locale: KobaLocale
): Readonly<Record<string, unknown>> =>
  withScenarioEnvironmentLocale(
    environmentLocaleBinding(component),
    props,
    locale
  );

export const withScenarioEnvironmentLocale = (
  binding: EnvironmentLocaleBinding,
  props: Readonly<Record<string, unknown>>,
  locale: KobaLocale
): Readonly<Record<string, unknown>> => {
  if (binding === 'unsupported') {
    return props;
  }
  return {
    ...props,
    locale:
      binding === 'date-fns-object' ? resolveDateFnsLocale(locale) : locale
  };
};

export const withoutEnvironmentLocaleProp = (
  component: Pick<CatalogComponent, 'props'>,
  props: Readonly<Record<string, unknown>>
): Record<string, unknown> => {
  if (environmentLocaleBinding(component) === 'unsupported') {
    return { ...props };
  }
  return Object.fromEntries(
    Object.entries(props).filter(([name]) => name !== 'locale')
  );
};

export const environmentVisibleControls = (
  component: Pick<CatalogComponent, 'props'>
): readonly ControlSpec[] =>
  environmentLocaleBinding(component) === 'unsupported'
    ? component.props
    : component.props.filter((control) => !isLocaleControl(control));
