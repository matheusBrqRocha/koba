import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatalogComponent } from '../../catalog/types';
import { COMPARE_STATE_EVENT } from '../../compare/compareState';
import type { CompareState } from '../../compare/types';
import { syncWcScreen } from '../wcScreen';

const CATALOG: readonly CatalogComponent[] = [
  {
    key: 'input-text',
    tag: 'tgr-input-text',
    name: 'Input Text',
    description: 'Campo de texto do Tangerina.',
    reactExport: 'TgrInputText',
    props: [
      { name: 'label', kind: 'text', default: 'Nome' },
      { name: 'disabled', kind: 'toggle', default: false }
    ],
    events: [{ event: 'tgrChange', reactProp: 'onTgrChange' }],
    slots: [],
    initialArgs: { label: 'Nome', disabled: false }
  }
];

const mountWcShell = (): void => {
  document.body.innerHTML = `
    <div id="koba-wc-list"></div>
    <div id="koba-wc-detail" hidden>
      <div id="koba-wc-heading"></div>
      <section id="koba-wc-stage"></section>
      <aside id="koba-wc-panel"></aside>
    </div>`;
};

const navigateTo = (url: string): void => {
  history.replaceState(null, '', url);
};

describe('syncWcScreen', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mountWcShell();
    navigateTo('/wc');
    syncWcScreen(CATALOG);
  });

  afterEach(() => {
    navigateTo('/wc');
    syncWcScreen(CATALOG);
    vi.runAllTimers();
    vi.useRealTimers();
    document.body.innerHTML = '';
    navigateTo('/');
  });

  it('mostra um catálogo dedicado à execução sem wrappers', () => {
    const list = document.getElementById('koba-wc-list')!;
    const detail = document.getElementById('koba-wc-detail')!;

    expect(list.hidden).toBe(false);
    expect(detail.hidden).toBe(true);
    expect(list.textContent).toContain('Web Components sem wrappers');
    expect(list.querySelector('a[href="/wc/input-text"]')?.textContent).toContain('tgr-input-text');
  });

  it('mostra heading e painel aberto para um componente conhecido', () => {
    navigateTo('/wc/input-text');
    syncWcScreen(CATALOG);

    const detail = document.getElementById('koba-wc-detail')!;
    const heading = document.getElementById('koba-wc-heading')!;
    const panel = document.getElementById('koba-wc-panel')!;

    expect(document.getElementById('koba-wc-list')!.hidden).toBe(true);
    expect(detail.hidden).toBe(false);
    expect(detail.dataset.kobaComponent).toBe('input-text');
    expect(heading.textContent).toContain('Input Text');
    expect(heading.textContent).toContain('tgr-input-text');
    expect(panel.querySelector('details')?.open).toBe(true);
    expect(panel.querySelector('[data-compare-prop="label"]')).not.toBeNull();
  });

  it('publica o estado inicial restaurado da URL', () => {
    const persisted: CompareState = {
      componentKey: 'input-text',
      props: { label: 'Sobrenome', disabled: true },
      slots: {}
    };
    navigateTo(`/wc/input-text?state=${encodeURIComponent(JSON.stringify(persisted))}`);
    const listener = vi.fn();
    window.addEventListener(COMPARE_STATE_EVENT, listener);

    syncWcScreen(CATALOG);

    window.removeEventListener(COMPARE_STATE_EVENT, listener);
    expect(listener).toHaveBeenCalledOnce();
    expect((listener.mock.calls[0][0] as CustomEvent<CompareState>).detail).toEqual(persisted);
  });

  it('republica alterações do painel para a runtime Web Component', () => {
    navigateTo('/wc/input-text');
    syncWcScreen(CATALOG);
    const listener = vi.fn();
    window.addEventListener(COMPARE_STATE_EVENT, listener);

    const label = document.querySelector<HTMLInputElement>('[data-compare-prop="label"]')!;
    label.value = 'Documento';
    label.dispatchEvent(new Event('input'));

    window.removeEventListener(COMPARE_STATE_EVENT, listener);
    expect(listener).toHaveBeenCalledOnce();
    expect((listener.mock.calls[0][0] as CustomEvent<CompareState>).detail.props.label).toBe(
      'Documento'
    );
  });

  it('volta ao catálogo para uma chave desconhecida', () => {
    navigateTo('/wc/input-text');
    syncWcScreen(CATALOG);
    navigateTo('/wc/desconhecido');

    syncWcScreen(CATALOG);

    expect(document.getElementById('koba-wc-list')!.hidden).toBe(false);
    expect(document.getElementById('koba-wc-detail')!.hidden).toBe(true);
    expect(document.getElementById('koba-wc-detail')!.dataset.kobaComponent).toBeUndefined();
  });
});
