import { beforeEach, describe, expect, it } from 'vitest';
import type { CatalogComponent, CompareState } from '@koba/contract';
import { mountWcRuntime } from '../runtime/wcRuntime';

const component: CatalogComponent = {
  key: 'demo',
  tag: 'tgr-runtime-test',
  name: 'Runtime test',
  description: 'Fixture da bancada',
  reactExport: 'TgrRuntimeTest',
  props: [{ name: 'label', kind: 'text', default: 'Inicial' }],
  events: [{ event: 'tgrSelect', reactProp: 'onTgrSelect' }],
  slots: [{ name: '', defaultContent: 'Conteúdo' }],
  initialArgs: { label: 'Inicial' }
};

const state = (label: string): CompareState => ({
  componentKey: component.key,
  props: { label },
  slots: { '': 'Conteúdo' }
});

describe('bancada da runtime Web Component', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="runtime"></div>';
  });

  it('identifica claramente a execução direta e expõe o estágio com nome acessível', () => {
    const container = document.getElementById('runtime')!;
    const runtime = mountWcRuntime(container, component, state('Inicial'));

    expect(container.textContent).toContain('Web Component puro');
    expect(container.textContent).toContain('<tgr-runtime-test>');
    expect(container.querySelector('[data-wc-render-target]')?.getAttribute('aria-label')).toBe(
      'Pré-visualização de Runtime test como Web Component puro'
    );
    expect(container.querySelector('tgr-runtime-test')).not.toBeNull();

    runtime.dispose();
  });

  it('reflete atualizações de estado e eventos no mesmo instrumento', () => {
    const container = document.getElementById('runtime')!;
    const runtime = mountWcRuntime(container, component, state('Inicial'));
    const host = container.querySelector<HTMLElement>('tgr-runtime-test')!;

    runtime.update(state('Atualizado'));
    host.dispatchEvent(new CustomEvent('tgrSelect', { detail: { index: 2 } }));

    expect((host as HTMLElement & { label: string }).label).toBe('Atualizado');
    expect(container.querySelector('[data-last-event]')?.textContent).toContain('tgrSelect');
    expect(container.textContent).toContain('{"index":2}');

    container.querySelector<HTMLButtonElement>('.koba-wc-events__clear')!.click();
    expect(container.textContent).toContain('Nenhum evento disparado ainda.');
  });

  it('oferece uma variante compacta para comparação sem duplicar o estágio', () => {
    const container = document.getElementById('runtime')!;
    const runtime = mountWcRuntime(container, component, state('Baseline'), {
      variant: 'compare'
    });

    expect(container.querySelector('.koba-wc-compare')).not.toBeNull();
    expect(container.textContent).toContain('Web Component puro');
    expect(container.textContent).toContain('Baseline');
    expect(container.textContent).toContain('@gol-smiles/tangerina-web-core');
    expect(container.querySelectorAll('tgr-runtime-test')).toHaveLength(1);
    expect(container.querySelector('[data-wc-event-inspector]')).not.toBeNull();

    runtime.dispose();
  });

  it('não anuncia um inspetor sem eventos quando o runtime está indisponível', () => {
    const container = document.getElementById('runtime')!;
    const unavailableComponent: CatalogComponent = {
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
    };

    const runtime = mountWcRuntime(
      container,
      unavailableComponent,
      state('Inicial'),
      { variant: 'compare' }
    );

    expect(container.textContent).toContain('não possui entrypoint executável');
    expect(container.textContent).not.toContain('Nenhum evento disparado ainda.');
    expect(container.querySelector('[data-event-inspector]')).toBeNull();

    runtime.dispose();
  });

  it('remove toda a bancada no dispose', () => {
    const container = document.getElementById('runtime')!;
    const runtime = mountWcRuntime(container, component, state('Inicial'));

    runtime.dispose();

    expect(container.children).toHaveLength(0);
  });
});
