import { describe, expect, it } from 'vitest';
import type { CatalogComponent, ControlSpec } from '../types';
import {
  environmentLocaleBinding,
  environmentVisibleControls,
  isLocaleControl,
  resolveDateFnsLocale,
  withEnvironmentLocale,
  withScenarioEnvironmentLocale,
  withoutEnvironmentLocaleProp
} from '../environmentLocale';

const componentWith = (control?: ControlSpec) =>
  ({ props: control ? [control] : [] }) as Pick<CatalogComponent, 'props'>;

describe('environmentLocale', () => {
  it('converte os códigos canônicos nos objetos date-fns esperados', () => {
    expect(resolveDateFnsLocale('pt-BR').code).toBe('pt-BR');
    expect(resolveDateFnsLocale('en-US').code).toBe('en-US');
    expect(resolveDateFnsLocale('es').code).toBe('es');
  });

  it('detecta Locale mesmo em unions e imports resolvidos', () => {
    const locale = {
      name: 'locale',
      kind: 'json',
      default: null,
      type: 'string | Locale',
      resolvedType: 'string | import("date-fns").Locale'
    } satisfies ControlSpec;
    expect(isLocaleControl(locale)).toBe(true);
    expect(environmentLocaleBinding(componentWith(locale))).toBe(
      'date-fns-object'
    );
    expect(
      (withEnvironmentLocale(componentWith(locale), { label: 'Data' }, 'es')
        .locale as { code: string }).code
    ).toBe('es');
  });

  it('entrega código quando o contrato aceita somente string', () => {
    const locale = {
      name: 'locale',
      kind: 'text',
      default: 'pt-BR',
      type: 'string',
      resolvedType: 'string'
    } satisfies ControlSpec;
    expect(environmentLocaleBinding(componentWith(locale))).toBe(
      'string-code'
    );
    expect(
      withEnvironmentLocale(componentWith(locale), {}, 'en-US').locale
    ).toBe('en-US');
  });

  it('não inventa binding e preserva a referência das props sem suporte', () => {
    const props = { label: 'Salvar' };
    const unknownLocale = {
      name: 'locale',
      kind: 'json',
      default: null,
      type: 'unknown',
      resolvedType: 'unknown'
    } satisfies ControlSpec;
    expect(environmentLocaleBinding(componentWith())).toBe('unsupported');
    expect(environmentLocaleBinding(componentWith(unknownLocale))).toBe(
      'unsupported'
    );
    expect(
      environmentLocaleBinding(
        componentWith({
          ...unknownLocale,
          type: 'Intl.Locale',
          resolvedType: 'Intl.Locale'
        })
      )
    ).toBe('unsupported');
    expect(
      environmentLocaleBinding(
        componentWith({
          ...unknownLocale,
          type: 'Locale',
          resolvedType: 'Locale'
        })
      )
    ).toBe('unsupported');
    expect(
      environmentLocaleBinding(
        componentWith({
          ...unknownLocale,
          type: 'Locale',
          resolvedType: 'import("@acme/not-date-fns").Locale'
        })
      )
    ).toBe('unsupported');
    expect(withEnvironmentLocale(componentWith(), props, 'es')).toBe(props);
  });

  it('remove o locale autoritativo do estado e dos controles locais', () => {
    const locale = {
      name: 'locale',
      kind: 'json',
      default: null,
      type: 'Locale',
      resolvedType: 'import("date-fns/locale").Locale'
    } satisfies ControlSpec;
    const label = {
      name: 'label',
      kind: 'text',
      default: 'Data',
      type: 'string',
      resolvedType: 'string'
    } satisfies ControlSpec;
    const component = componentWith(locale);
    const withLabel = { props: [locale, label] };

    expect(
      withoutEnvironmentLocaleProp(component, { locale: 'legado', label: 'X' })
    ).toEqual({ label: 'X' });
    expect(environmentVisibleControls(withLabel)).toEqual([label]);
  });

  it('aplica o binding fechado do plano sem consultar o catálogo novamente', () => {
    const props = { label: 'Data' };
    expect(
      (
        withScenarioEnvironmentLocale('date-fns-object', props, 'en-US')
          .locale as { code: string }
      ).code
    ).toBe('en-US');
    expect(
      withScenarioEnvironmentLocale('string-code', props, 'es')
    ).toEqual({ label: 'Data', locale: 'es' });
    expect(
      withScenarioEnvironmentLocale('unsupported', props, 'pt-BR')
    ).toBe(props);
  });
});
