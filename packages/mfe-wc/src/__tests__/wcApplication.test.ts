import { beforeEach, describe, expect, it } from 'vitest';
import {
  COMPARE_STATE_EVENT,
  serializeCompareState,
  type CatalogComponent,
  type CompareState
} from '@koba/contract';
import { mountWcApplication } from '../runtime/wcApplication';

const component: CatalogComponent = {
  key: 'demo',
  tag: 'tgr-application-test',
  name: 'Application test',
  description: 'Fixture do ciclo Single-SPA',
  reactExport: 'TgrApplicationTest',
  props: [{ name: 'label', kind: 'text', default: 'Inicial' }],
  events: [],
  slots: [],
  initialArgs: { label: 'Inicial' }
};

const compareState = (label: string): CompareState => ({
  componentKey: component.key,
  props: { label },
  slots: {}
});

const navigateTo = (pathname: string): void => {
  window.history.replaceState(null, '', pathname);
};

describe('aplicação Web Component integrada ao shell', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="application"></div>';
    navigateTo('/wc');
  });

  it('resolve o componente pela rota e restaura o estado serializado da URL', () => {
    const persisted = compareState('Persistido');
    navigateTo(`/wc/demo?${serializeCompareState(persisted)}`);

    const application = mountWcApplication(document.getElementById('application')!, [component]);
    const host = document.querySelector<HTMLElement>('tgr-application-test')!;

    expect(host).not.toBeNull();
    expect((host as HTMLElement & { label: string }).label).toBe('Persistido');

    application.dispose();
  });

  it('resolve o componente na comparação e monta a variante compacta como baseline', () => {
    const persisted = compareState('Comparado');
    navigateTo(`/compare/demo?${serializeCompareState(persisted)}`);

    const application = mountWcApplication(document.getElementById('application')!, [component]);
    const host = document.querySelector<HTMLElement>('tgr-application-test')!;

    expect(host).not.toBeNull();
    expect((host as HTMLElement & { label: string }).label).toBe('Comparado');
    expect(document.querySelector('.koba-wc-compare')).not.toBeNull();
    expect(document.body.textContent).toContain('Baseline');

    application.dispose();
  });

  it('reage ao estado publicado pelo painel do shell', () => {
    navigateTo('/wc/demo');
    const application = mountWcApplication(document.getElementById('application')!, [component]);
    const host = document.querySelector<HTMLElement>('tgr-application-test')!;

    window.dispatchEvent(new CustomEvent(COMPARE_STATE_EVENT, { detail: compareState('Ao vivo') }));

    expect((host as HTMLElement & { label: string }).label).toBe('Ao vivo');
    application.dispose();
  });

  it('sincroniza a runtime quando a rota muda sem remontar o MFE', () => {
    const container = document.getElementById('application')!;
    const application = mountWcApplication(container, [component]);
    expect(container.children).toHaveLength(0);

    navigateTo('/wc/demo');
    window.dispatchEvent(new Event('single-spa:routing-event'));
    expect(container.querySelector('tgr-application-test')).not.toBeNull();

    navigateTo('/wc');
    window.dispatchEvent(new Event('single-spa:routing-event'));
    expect(container.children).toHaveLength(0);

    application.dispose();
  });

  it('troca da bancada independente para a comparação descartando a runtime anterior', () => {
    const container = document.getElementById('application')!;
    navigateTo('/wc/demo');
    const application = mountWcApplication(container, [component]);
    const standaloneHost = container.querySelector<HTMLElement>('tgr-application-test')!;

    navigateTo('/compare/demo');
    window.dispatchEvent(new Event('single-spa:routing-event'));

    const compareHost = container.querySelector<HTMLElement>('tgr-application-test')!;
    expect(compareHost).not.toBe(standaloneHost);
    expect(standaloneHost.isConnected).toBe(false);
    expect(container.querySelector('.koba-wc-compare')).not.toBeNull();

    application.dispose();
  });

  it('remove listeners e conteúdo ao desmontar', () => {
    navigateTo('/wc/demo');
    const container = document.getElementById('application')!;
    const application = mountWcApplication(container, [component]);
    const detachedHost = container.querySelector<HTMLElement>('tgr-application-test')!;

    application.dispose();
    window.dispatchEvent(new CustomEvent(COMPARE_STATE_EVENT, { detail: compareState('Ignorado') }));

    expect(container.children).toHaveLength(0);
    expect((detachedHost as HTMLElement & { label: string }).label).toBe('Inicial');
  });
});
