import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatalogComponent } from '../../catalog/types';
import { DEFAULT_LEFT, DEFAULT_RIGHT } from '@koba/contract';
import { COMPARE_STATE_EVENT, defaultCompareState } from '../compareState';
import { syncCompareScreen } from '../compareScreen';
import type { MountRuntimeDeps } from '../paneMount';
import type { CompareState } from '../types';

const CATALOG: readonly CatalogComponent[] = [
  {
    key: 'button-icon',
    tag: 'tgr-button-icon',
    name: 'Button Icon',
    description: 'Botão só de ícone.',
    reactExport: 'TgrButtonIcon',
    props: [
      { name: 'label', kind: 'text', default: 'Ação' },
      { name: 'variant', kind: 'select', default: 'default', options: ['default', 'container'] }
    ],
    events: [{ event: 'tgrClick', reactProp: 'onTgrClick' }],
    slots: [{ name: '', defaultContent: '<svg></svg>' }],
    initialArgs: { label: 'Ação', variant: 'default' }
  }
];

const mountCompareShell = (): void => {
  document.body.innerHTML = `
    <div id="koba-compare-list"></div>
    <div id="koba-compare-detail" hidden>
      <div id="koba-compare-heading"></div>
      <div id="koba-compare-runtimes"></div>
      <div id="koba-compare-pane-left"></div>
      <div id="koba-compare-pane-right"></div>
      <div id="koba-compare-panel"></div>
      <section id="koba-verify-panel"></section>
    </div>`;
};

interface FakeParcelHandle {
  module: string;
  props: Record<string, unknown>;
  unmount: ReturnType<typeof vi.fn>;
}

const fakeParcelDeps = (): MountRuntimeDeps & { handles: FakeParcelHandle[] } => {
  const handles: FakeParcelHandle[] = [];
  const importer = vi.fn(async (module: string) => ({ stageParcel: { module } as never }));
  const mountParcel = vi.fn((config: unknown, props: Record<string, unknown>) => {
    const handle: FakeParcelHandle = {
      module: (config as { module: string }).module,
      props,
      unmount: vi.fn().mockResolvedValue(undefined)
    };
    handles.push(handle);
    return { unmount: handle.unmount } as never;
  });
  return { importer, mountParcel, handles };
};

const navigateTo = (url: string): void => {
  history.replaceState(null, '', url);
};

describe('syncCompareScreen', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mountCompareShell();
  });

  afterEach(() => {
    vi.runAllTimers();
    vi.useRealTimers();
    document.body.innerHTML = '';
    navigateTo('/');
  });

  it('não faz nada quando os containers do shell não existem', () => {
    document.body.innerHTML = '';
    navigateTo('/compare/button-icon');
    expect(() => syncCompareScreen(CATALOG)).not.toThrow();
  });

  it('mostra a lista do catálogo em /compare sem componente selecionado', () => {
    navigateTo('/compare');
    syncCompareScreen(CATALOG);

    const list = document.getElementById('koba-compare-list')!;
    const detail = document.getElementById('koba-compare-detail')!;
    expect(list.hidden).toBe(false);
    expect(detail.hidden).toBe(true);
    CATALOG.forEach((component) => {
      expect(list.querySelector(`a[href="/compare/${component.key}"]`)).not.toBeNull();
      expect(list.textContent).toContain(component.tag);
    });
  });

  it('renderiza a lista uma única vez entre navegações repetidas', () => {
    navigateTo('/compare');
    syncCompareScreen(CATALOG);
    const list = document.getElementById('koba-compare-list')!;
    const firstCard = list.querySelector('a');
    syncCompareScreen(CATALOG);

    expect(list.querySelector('a')).toBe(firstCard);
  });

  it('mostra o detalhe com heading e painel para componente conhecido', () => {
    navigateTo('/compare/button-icon');
    syncCompareScreen(CATALOG);

    const list = document.getElementById('koba-compare-list')!;
    const detail = document.getElementById('koba-compare-detail')!;
    const heading = document.getElementById('koba-compare-heading')!;
    const panel = document.getElementById('koba-compare-panel')!;

    expect(list.hidden).toBe(true);
    expect(detail.hidden).toBe(false);
    expect(detail.dataset.kobaComponent).toBe('button-icon');
    expect(heading.textContent).toContain('Button Icon');
    expect(heading.textContent).toContain('tgr-button-icon');
    expect(panel.querySelector('[data-compare-prop="label"]')).not.toBeNull();
  });

  it('publica o estado inicial lido da URL ao abrir o detalhe', () => {
    const persisted: CompareState = {
      componentKey: 'button-icon',
      props: { label: 'Enviando', variant: 'container' },
      slots: { '': '<svg></svg>' },
      left: DEFAULT_LEFT,
      right: DEFAULT_RIGHT
    };
    navigateTo(`/compare/button-icon?state=${encodeURIComponent(JSON.stringify(persisted))}`);
    const listener = vi.fn();
    window.addEventListener(COMPARE_STATE_EVENT, listener);
    syncCompareScreen(CATALOG);
    window.removeEventListener(COMPARE_STATE_EVENT, listener);

    expect(listener).toHaveBeenCalledTimes(1);
    const published = (listener.mock.calls[0][0] as CustomEvent<CompareState>).detail;
    expect(published).toEqual(persisted);
  });

  it('não re-renderiza o detalhe quando o componente na URL não mudou', () => {
    navigateTo('/compare/button-icon');
    syncCompareScreen(CATALOG);
    const panelMarkup = document.getElementById('koba-compare-panel')!.innerHTML;

    const listener = vi.fn();
    window.addEventListener(COMPARE_STATE_EVENT, listener);
    syncCompareScreen(CATALOG);
    window.removeEventListener(COMPARE_STATE_EVENT, listener);

    expect(listener).not.toHaveBeenCalled();
    expect(document.getElementById('koba-compare-panel')!.innerHTML).toBe(panelMarkup);
  });

  it('volta para a lista quando o componente da URL não existe no catálogo', () => {
    navigateTo('/compare/button-icon');
    syncCompareScreen(CATALOG);
    navigateTo('/compare/inexistente');
    syncCompareScreen(CATALOG);

    const list = document.getElementById('koba-compare-list')!;
    const detail = document.getElementById('koba-compare-detail')!;
    expect(list.hidden).toBe(false);
    expect(detail.hidden).toBe(true);
    expect(detail.dataset.kobaComponent).toBeUndefined();
  });

  it('ignora rotas fora de /compare', () => {
    navigateTo('/react/button-icon');
    syncCompareScreen(CATALOG);

    expect(document.getElementById('koba-compare-list')!.hidden).toBe(false);
    expect(document.getElementById('koba-compare-detail')!.hidden).toBe(true);
  });

  it('conecta o painel ao publish: editar um controle re-emite o estado', () => {
    navigateTo('/compare/button-icon');
    syncCompareScreen(CATALOG);

    const listener = vi.fn();
    window.addEventListener(COMPARE_STATE_EVENT, listener);
    const labelInput = document.querySelector<HTMLInputElement>('[data-compare-prop="label"]')!;
    labelInput.value = 'Editado no painel';
    labelInput.dispatchEvent(new Event('input'));
    window.removeEventListener(COMPARE_STATE_EVENT, listener);

    expect(listener).toHaveBeenCalledTimes(1);
    const published = (listener.mock.calls[0][0] as CustomEvent<CompareState>).detail;
    expect(published.props.label).toBe('Editado no painel');
  });

  it('deriva o estado inicial do catálogo via defaultCompareState quando não há URL persistida', () => {
    navigateTo('/compare/button-icon');
    syncCompareScreen(CATALOG);

    expect(defaultCompareState(CATALOG[0]).props.label).toBe('Ação');
    expect(document.querySelector<HTMLInputElement>('[data-compare-prop="label"]')!.value).toBe('Ação');
  });

  it('monta o painel Verificar junto ao detalhe do componente', () => {
    navigateTo('/compare/button-icon');
    syncCompareScreen(CATALOG);

    expect(document.querySelector('#koba-verify-panel [data-verify-run]')).not.toBeNull();
  });

  it('o clique em Verificar captura o estado atual publicado, sem esperar a URL', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('offline'));
    vi.stubGlobal('fetch', fetchMock);
    navigateTo('/compare/button-icon');
    syncCompareScreen(CATALOG);

    const labelInput = document.querySelector<HTMLInputElement>('[data-compare-prop="label"]')!;
    labelInput.value = 'Estado imediato';
    labelInput.dispatchEvent(new Event('input'));

    document.querySelector<HTMLButtonElement>('[data-verify-run]')!.click();
    await vi.advanceTimersByTimeAsync(0);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(body.compareState.props.label).toBe('Estado imediato');
    vi.unstubAllGlobals();
  });

  it('remove o listener anterior de COMPARE_STATE_EVENT ao trocar de componente', () => {
    const localCatalog: readonly CatalogComponent[] = [
      ...CATALOG,
      {
        key: 'button',
        tag: 'tgr-button',
        name: 'Button',
        description: '',
        reactExport: 'TgrButton',
        props: [{ name: 'label', kind: 'text', default: 'OK' }],
        events: [],
        slots: [],
        initialArgs: { label: 'OK' }
      }
    ];

    const addSpy = vi.spyOn(window, 'addEventListener');
    const removeSpy = vi.spyOn(window, 'removeEventListener');

    navigateTo('/compare/button-icon');
    syncCompareScreen(localCatalog);

    navigateTo('/compare/button');
    syncCompareScreen(localCatalog);

    const added = addSpy.mock.calls
      .filter(([type]) => type === COMPARE_STATE_EVENT)
      .map(([, handler]) => handler);

    expect(added.length).toBeGreaterThanOrEqual(2);
    expect(removeSpy).toHaveBeenCalledWith(COMPARE_STATE_EVENT, added[0]);

    const lastListener = added[added.length - 1] as EventListener;
    window.removeEventListener(COMPARE_STATE_EVENT, lastListener);
    vi.restoreAllMocks();
  });

  it('sair do detalhe para a lista remove o listener de COMPARE_STATE_EVENT ativo', () => {
    const addSpy = vi.spyOn(window, 'addEventListener');
    const removeSpy = vi.spyOn(window, 'removeEventListener');

    navigateTo('/compare/button-icon');
    syncCompareScreen(CATALOG);

    const added = addSpy.mock.calls
      .filter(([type]) => type === COMPARE_STATE_EVENT)
      .map(([, handler]) => handler);
    expect(added.length).toBeGreaterThanOrEqual(1);
    const mountedListener = added[added.length - 1];

    navigateTo('/compare');
    syncCompareScreen(CATALOG);

    expect(removeSpy).toHaveBeenCalledWith(COMPARE_STATE_EVENT, mountedListener);
    vi.restoreAllMocks();
  });

  it('trocar de componente aborta o polling do run anterior (não emite novos GETs)', async () => {
    const localCatalog: readonly CatalogComponent[] = [
      ...CATALOG,
      {
        key: 'button',
        tag: 'tgr-button',
        name: 'Button',
        description: '',
        reactExport: 'TgrButton',
        props: [{ name: 'label', kind: 'text', default: 'OK' }],
        events: [],
        slots: [],
        initialArgs: { label: 'OK' }
      }
    ];

    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url.endsWith('/runs')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ runId: 'run-1' }) });
      }
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ runId: 'run-1', status: 'running', stage: 'rodando' })
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    navigateTo('/compare/button-icon');
    syncCompareScreen(localCatalog);

    document.querySelector<HTMLButtonElement>('[data-verify-run]')!.click();
    await vi.advanceTimersByTimeAsync(0);

    const getRunCalls = (): number =>
      fetchMock.mock.calls.filter(([url]) => (url as string).includes('/runs/run-1')).length;

    expect(getRunCalls()).toBeGreaterThan(0);

    navigateTo('/compare/button');
    syncCompareScreen(localCatalog);

    const callsRightAfterSwitch = getRunCalls();

    await vi.advanceTimersByTimeAsync(10000);

    expect(getRunCalls()).toBe(callsRightAfterSwitch);

    vi.unstubAllGlobals();
  });

  it('monta um parcel em cada painel para o par default', async () => {
    const deps = fakeParcelDeps();
    navigateTo('/compare/button-icon');
    syncCompareScreen(CATALOG, deps);
    await vi.advanceTimersByTimeAsync(0);

    expect(deps.importer).toHaveBeenCalledWith('@koba/mfe-react19');
    expect(deps.importer).toHaveBeenCalledWith('@koba/mfe-angular20');
    expect(deps.handles).toHaveLength(2);

    const leftHost = document.getElementById('koba-compare-pane-left');
    const rightHost = document.getElementById('koba-compare-pane-right');
    const left = deps.handles.find((handle) => handle.props.domElement === leftHost)!;
    const right = deps.handles.find((handle) => handle.props.domElement === rightHost)!;
    expect(left.module).toBe('@koba/mfe-react19');
    expect(right.module).toBe('@koba/mfe-angular20');
    expect(left.props.componentKey).toBe('button-icon');
  });

  it('trocar o runtime de um painel remonta só o painel afetado', async () => {
    const deps = fakeParcelDeps();
    navigateTo('/compare/button-icon');
    syncCompareScreen(CATALOG, deps);
    await vi.advanceTimersByTimeAsync(0);

    const leftHost = document.getElementById('koba-compare-pane-left');
    const initialLeft = deps.handles.find((handle) => handle.props.domElement === leftHost)!;
    const initialRight = deps.handles.find((handle) => handle.props.domElement !== leftHost)!;

    window.dispatchEvent(
      new CustomEvent(COMPARE_STATE_EVENT, {
        detail: {
          componentKey: 'button-icon',
          props: { label: 'Ação', variant: 'default' },
          slots: { '': '<svg></svg>' },
          left: 'angular-20',
          right: DEFAULT_RIGHT
        }
      })
    );
    await vi.advanceTimersByTimeAsync(0);

    expect(initialLeft.unmount).toHaveBeenCalledTimes(1);
    expect(initialRight.unmount).not.toHaveBeenCalled();
    const remounted = deps.handles.filter((handle) => handle.props.domElement === leftHost);
    expect(remounted).toHaveLength(2);
    expect(remounted[1].module).toBe('@koba/mfe-angular20');
  });

  it('sair do detalhe desmonta os dois parcels', async () => {
    const deps = fakeParcelDeps();
    navigateTo('/compare/button-icon');
    syncCompareScreen(CATALOG, deps);
    await vi.advanceTimersByTimeAsync(0);

    navigateTo('/compare');
    syncCompareScreen(CATALOG, deps);
    await vi.advanceTimersByTimeAsync(0);

    deps.handles.forEach((handle) => expect(handle.unmount).toHaveBeenCalledTimes(1));
  });

  it('renderiza os seletores de runtime e o par no cabeçalho', () => {
    navigateTo('/compare/button-icon');
    syncCompareScreen(CATALOG);

    const runtimes = document.getElementById('koba-compare-runtimes')!;
    expect(runtimes.querySelector('[data-runtime="left"]')).not.toBeNull();
    expect(runtimes.querySelector('[data-runtime="right"]')).not.toBeNull();
    expect(document.querySelector('[data-compare-pair]')!.textContent).toBe('React 19 × Angular 20');
  });

  it('trocar o select esquerdo publica o novo left preservando as props editadas', () => {
    navigateTo('/compare/button-icon');
    syncCompareScreen(CATALOG);

    const labelInput = document.querySelector<HTMLInputElement>('[data-compare-prop="label"]')!;
    labelInput.value = 'Editado antes de trocar';
    labelInput.dispatchEvent(new Event('input'));

    const listener = vi.fn();
    window.addEventListener(COMPARE_STATE_EVENT, listener);
    const leftSelect = document.querySelector<HTMLSelectElement>('[data-runtime="left"]')!;
    leftSelect.value = 'angular-20';
    leftSelect.dispatchEvent(new Event('change'));
    window.removeEventListener(COMPARE_STATE_EVENT, listener);

    const published = (listener.mock.calls.at(-1)![0] as CustomEvent<CompareState>).detail;
    expect(published.left).toBe('angular-20');
    expect(published.right).toBe(DEFAULT_RIGHT);
    expect(published.props.label).toBe('Editado antes de trocar');
  });

  it('o run de verificação semeia o par de runtimes selecionado no compareState', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('offline'));
    vi.stubGlobal('fetch', fetchMock);
    navigateTo('/compare/button-icon');
    syncCompareScreen(CATALOG);

    const leftSelect = document.querySelector<HTMLSelectElement>('[data-runtime="left"]')!;
    leftSelect.value = 'angular-20';
    leftSelect.dispatchEvent(new Event('change'));

    document.querySelector<HTMLButtonElement>('[data-verify-run]')!.click();
    await vi.advanceTimersByTimeAsync(0);

    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(body.compareState.left).toBe('angular-20');
    expect(body.compareState.right).toBe(DEFAULT_RIGHT);
    vi.unstubAllGlobals();
  });

  it('trocar o runtime pelo seletor remonta só o painel afetado', async () => {
    const deps = fakeParcelDeps();
    navigateTo('/compare/button-icon');
    syncCompareScreen(CATALOG, deps);
    await vi.advanceTimersByTimeAsync(0);

    const leftHost = document.getElementById('koba-compare-pane-left');
    const initialLeft = deps.handles.find((handle) => handle.props.domElement === leftHost)!;

    const leftSelect = document.querySelector<HTMLSelectElement>('[data-runtime="left"]')!;
    leftSelect.value = 'angular-20';
    leftSelect.dispatchEvent(new Event('change'));
    await vi.advanceTimersByTimeAsync(0);

    expect(initialLeft.unmount).toHaveBeenCalledTimes(1);
    const leftHandles = deps.handles.filter((handle) => handle.props.domElement === leftHost);
    expect(leftHandles.at(-1)!.module).toBe('@koba/mfe-angular20');
    expect(document.querySelector('[data-compare-pair]')!.textContent).toBe('Angular 20 × Angular 20');
  });
});
