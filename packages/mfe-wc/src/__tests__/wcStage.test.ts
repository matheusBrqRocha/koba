import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  KOBA_ENVIRONMENT_STATE_EVENT,
  defaultEnvironmentState,
  type CatalogComponent,
  type CompareState
} from '@koba/contract';
import { createWcStage } from '../runtime/wcStage';

const component: CatalogComponent = {
  key: 'demo',
  tag: 'tgr-koba-test',
  name: 'Componente de teste',
  description: 'Fixture da runtime Web Component',
  reactExport: 'TgrKobaTest',
  props: [
    { name: 'label', kind: 'text', default: 'Inicial' },
    { name: 'disabled', kind: 'toggle', default: false }
  ],
  events: [{ event: 'tgrChange', reactProp: 'onTgrChange' }],
  slots: [
    { name: '', defaultContent: 'Conteúdo inicial' },
    { name: 'support', defaultContent: 'Ajuda' }
  ],
  initialArgs: { label: 'Inicial', disabled: false }
};

const state = (
  props: Record<string, unknown> = component.initialArgs,
  slots: Record<string, string> = { '': 'Conteúdo inicial', support: 'Ajuda' }
): CompareState => ({ componentKey: component.key, props, slots });

describe('createWcStage', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="stage"></div>';
  });

  it('cria a tag nativa, projeta slots e atribui props como propriedades DOM', () => {
    const container = document.getElementById('stage')!;
    const stage = createWcStage(container, component, state(), vi.fn());
    const host = container.querySelector<HTMLElement>('tgr-koba-test')!;

    expect(host).not.toBeNull();
    expect((host as HTMLElement & { label: string }).label).toBe('Inicial');
    expect((host as HTMLElement & { disabled: boolean }).disabled).toBe(false);
    expect(host.innerHTML).toContain('Conteúdo inicial');
    expect(host.querySelector('[slot="support"]')?.textContent).toBe('Ajuda');

    stage.dispose();
  });

  it('atualiza a mesma instância do Web Component sem recriar o host', () => {
    const container = document.getElementById('stage')!;
    const stage = createWcStage(container, component, state(), vi.fn());
    const initialHost = container.querySelector<HTMLElement>('tgr-koba-test')!;

    stage.update(state({ label: 'Atualizado', disabled: true }, { '': 'Novo', support: 'Suporte' }));

    expect(container.querySelector('tgr-koba-test')).toBe(initialHost);
    expect((initialHost as HTMLElement & { label: string }).label).toBe('Atualizado');
    expect((initialHost as HTMLElement & { disabled: boolean }).disabled).toBe(true);
    expect(initialHost.textContent).toContain('Novo');
    expect(initialHost.querySelector('[slot="support"]')?.textContent).toBe('Suporte');
  });

  it('encaminha eventos declarados no catálogo e remove listeners no dispose', () => {
    const container = document.getElementById('stage')!;
    const onEvent = vi.fn();
    const stage = createWcStage(container, component, state(), onEvent);
    const host = container.querySelector<HTMLElement>('tgr-koba-test')!;

    host.dispatchEvent(new CustomEvent('tgrChange', { detail: { value: 'ida' } }));

    expect(onEvent).toHaveBeenCalledWith('tgrChange', { value: 'ida' });

    stage.dispose();
    host.dispatchEvent(new CustomEvent('tgrChange', { detail: { value: 'volta' } }));
    expect(onEvent).toHaveBeenCalledTimes(1);
    expect(container.children).toHaveLength(0);
  });

  it('aplica objeto locale no boundary WC sem remontar ou recriar slots', () => {
    const localized: CatalogComponent = {
      ...component,
      props: [
        ...component.props,
        {
          name: 'locale',
          kind: 'json',
          default: null,
          type: 'Locale',
          resolvedType: 'import("date-fns").Locale'
        }
      ],
      initialArgs: { ...component.initialArgs, locale: null }
    };
    const container = document.getElementById('stage')!;
    const stage = createWcStage(
      container,
      localized,
      state(
        { label: 'Data', disabled: false },
        {
          '': '<button type="button">Ação do slot</button>',
          support: 'Ajuda'
        }
      ),
      vi.fn()
    );
    const host = container.querySelector<HTMLElement>('tgr-koba-test')!;
    const slottedButton = host.querySelector('button')!;
    slottedButton.focus();

    window.dispatchEvent(
      new CustomEvent(KOBA_ENVIRONMENT_STATE_EVENT, {
        detail: { ...defaultEnvironmentState(), locale: 'es' }
      })
    );

    expect(container.querySelector('tgr-koba-test')).toBe(host);
    expect(host.querySelector('button')).toBe(slottedButton);
    expect(document.activeElement).toBe(slottedButton);
    expect(host.lang).toBe('es');
    expect((host as HTMLElement & { locale: { code: string } }).locale.code).toBe(
      'es'
    );
    stage.dispose();
  });

  it('não cria a tag quando o manifesto declara o entrypoint WC ausente', () => {
    const container = document.getElementById('stage')!;
    const stage = createWcStage(
      container,
      {
        ...component,
        runtimes: {
          wc: {
            available: false,
            packageName: '@gol-smiles/tangerina-web-core',
            kind: 'custom-element',
            name: component.tag,
            reason: 'Entrypoint ausente'
          },
          react: {
            available: true,
            packageName: '@gol-smiles/tangerina-react',
            kind: 'named-export',
            name: component.reactExport
          },
          angular: {
            available: true,
            packageName: '@gol-smiles/tangerina-angular',
            kind: 'directive',
            name: component.reactExport
          }
        }
      },
      state(),
      vi.fn()
    );

    expect(container.querySelector(component.tag)).toBeNull();
    expect(container.textContent).toContain('não possui entrypoint executável');
    stage.dispose();
    expect(container.children).toHaveLength(0);
  });
});
