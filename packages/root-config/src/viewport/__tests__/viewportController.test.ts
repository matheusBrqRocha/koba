import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  defaultEnvironmentState,
  KOBA_ENVIRONMENT_STATE_EVENT,
  type EnvironmentState,
  type KobaManifest
} from '@koba/contract';
import manifest from '../../../public/koba-manifest.json';
import { compileScenarioCatalog } from '../../scenarios/scenarioCatalog';
import { KOBA_SCENARIO_DEFINITIONS } from '../../scenarios/definitions';
import {
  createViewportFrameMessage,
  type ViewportFrameMessage
} from '../frameProtocol';

let environment: EnvironmentState;

vi.mock('single-spa', () => ({
  navigateToUrl: vi.fn(),
  triggerAppChange: vi.fn().mockResolvedValue(undefined)
}));

vi.mock('../../environment/environmentController', () => ({
  getCurrentEnvironmentState: () => environment,
  setEnvironmentState: (next: EnvironmentState) => {
    environment = next;
    window.dispatchEvent(new CustomEvent(KOBA_ENVIRONMENT_STATE_EVENT));
  }
}));

vi.mock('../../compare/compareState', () => ({
  publishCompareState: vi.fn()
}));

vi.mock('../../state/urlStateCoordinator', () => ({
  flushPendingUrlWrites: vi.fn(),
  withGlobalUrlState: (href: string) => href
}));

import { mountViewportController } from '../viewportController';
import { navigateToUrl, triggerAppChange } from 'single-spa';

const scenarioCatalog = compileScenarioCatalog(
  KOBA_SCENARIO_DEFINITIONS,
  manifest as KobaManifest
);
const scenarioKey = scenarioCatalog.entries[0]!.key;

const catalog = [
  {
    key: 'button',
    tag: 'tgr-button',
    name: 'Button',
    description: '',
    reactExport: 'TgrButton',
    props: [],
    events: [],
    slots: [],
    initialArgs: {},
    runtimes: {
      wc: {
        available: true,
        packageName: '@gol-smiles/tangerina-web-core',
        kind: 'custom-element',
        name: 'tgr-button'
      },
      react: {
        available: true,
        packageName: '@gol-smiles/tangerina-react',
        kind: 'named-export',
        name: 'TgrButton'
      },
      angular: {
        available: true,
        packageName: '@gol-smiles/tangerina-angular',
        kind: 'directive',
        name: 'TgrButton'
      }
    }
  }
] as const;

describe('viewportController', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    environment = { ...defaultEnvironmentState(), viewport: 'mobile' };
    history.replaceState({}, '', '/wc/button');
    document.body.innerHTML = `
      <select id="viewport-select" name="viewport"><option>mobile</option></select>
      <button type="button" data-environment-open>Configurar ambiente</button>
      <main id="koba-main-content" tabindex="-1">
        <div id="koba-viewport-slot"></div>
        <section id="outer-content"></section>
      </main>`;
  });

  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('restaura o foco ao desmontar enquanto o botão provisório está ativo', () => {
    const controller = mountViewportController(catalog);
    controller.sync({ routeChanged: true });
    expect(document.activeElement).toBe(
      document.querySelector('[data-viewport-focus]')
    );

    controller.dispose();

    expect(document.activeElement).toBe(
      document.querySelector('[data-environment-open]')
    );
  });

  it('preserva a intenção de foco quando um snapshot novo substitui o inicial', () => {
    const controller = mountViewportController(catalog);
    controller.sync({ routeChanged: true });
    const iframe = document.querySelector<HTMLIFrameElement>(
      '[data-viewport-frame]'
    )!;
    const frameWindow = iframe.contentWindow!;
    const sessionId = new URL(iframe.src).searchParams.get('kobaSession')!;
    const postMessage = vi.spyOn(frameWindow, 'postMessage');

    window.dispatchEvent(
      new MessageEvent('message', {
        data: createViewportFrameMessage(sessionId, 0, 'frame-ready', null),
        origin: window.location.origin,
        source: frameWindow
      })
    );
    environment = { ...environment, brand: 'smiles' };
    window.dispatchEvent(
      new CustomEvent(KOBA_ENVIRONMENT_STATE_EVENT, { detail: environment })
    );

    const snapshots = postMessage.mock.calls
      .map(([message]) => message)
      .filter(
        (message): message is Extract<
          ViewportFrameMessage,
          { readonly type: 'snapshot' }
        > =>
          typeof message === 'object' &&
          message !== null &&
          'type' in message &&
          message.type === 'snapshot'
      );
    expect(snapshots).toHaveLength(2);
    expect(snapshots[0]!.payload.focusContent).toBe(true);
    expect(snapshots[1]!.payload).toMatchObject({
      environment: { brand: 'smiles' },
      focusContent: true
    });
    controller.dispose();
  });

  it('restaura o foco do scroller quando o handshake expira', () => {
    const controller = mountViewportController(catalog);
    controller.sync();
    const scroller = document.querySelector<HTMLElement>(
      '[data-viewport-scroller]'
    )!;
    scroller.focus();

    vi.advanceTimersByTime(10_000);

    expect(environment.viewport).toBe('fluid');
    expect(document.activeElement).toBe(
      document.querySelector('[data-environment-open]')
    );
    controller.dispose();
  });

  it('restaura o foco do controle quando o iframe falha', () => {
    const controller = mountViewportController(catalog);
    controller.sync({ routeChanged: true });
    document
      .querySelector<HTMLIFrameElement>('[data-viewport-frame]')!
      .dispatchEvent(new Event('error'));

    expect(environment.viewport).toBe('fluid');
    expect(document.activeElement).toBe(
      document.querySelector('[data-environment-open]')
    );
    controller.dispose();
  });

  it('oferece rolagem horizontal determinística por teclado', () => {
    const controller = mountViewportController(catalog);
    controller.sync();
    const scroller = document.querySelector<HTMLElement>(
      '[data-viewport-scroller]'
    )!;
    Object.defineProperties(scroller, {
      clientWidth: { configurable: true, value: 320 },
      scrollWidth: { configurable: true, value: 900 }
    });

    scroller.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'ArrowRight',
        bubbles: true,
        cancelable: true
      })
    );
    expect(scroller.scrollLeft).toBe(80);
    scroller.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'End',
        bubbles: true,
        cancelable: true
      })
    );
    expect(scroller.scrollLeft).toBe(580);
    scroller.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Home',
        bubbles: true,
        cancelable: true
      })
    );
    expect(scroller.scrollLeft).toBe(0);
    controller.dispose();
  });

  it('desmonta o parent antes de iniciar o frame e apresenta cenário, runtime e preset', async () => {
    history.replaceState(
      {},
      '',
      `/scenarios/${scenarioKey}?runtime=react`
    );
    const origin = document.querySelector<HTMLButtonElement>(
      '[data-environment-open]'
    )!;
    origin.focus();
    const controller = mountViewportController(catalog, scenarioCatalog);

    controller.sync({ routeChanged: true, focusContent: true });
    const iframe = document.querySelector<HTMLIFrameElement>(
      '[data-viewport-frame]'
    )!;

    expect(triggerAppChange).toHaveBeenCalledOnce();
    expect(iframe.getAttribute('src')).toBeNull();
    expect(document.activeElement).toBe(origin);
    expect(iframe.title).toContain(scenarioCatalog.entries[0]!.name);
    expect(iframe.title).toContain('React');
    expect(iframe.title).toContain('Mobile');
    expect(
      document.querySelector('[data-viewport-status]')?.hasAttribute('role')
    ).toBe(false);

    await Promise.resolve();
    expect(iframe.src).toContain(`/scenarios/${scenarioKey}`);
    controller.dispose();
  });

  it('aguarda ACK do cenário, cancela foco por interação no child e aceita runtime exata', async () => {
    history.replaceState(
      {},
      '',
      `/scenarios/${scenarioKey}?runtime=wc`
    );
    const controller = mountViewportController(catalog, scenarioCatalog);
    controller.sync({ routeChanged: true, focusContent: true });
    await Promise.resolve();
    const iframe = document.querySelector<HTMLIFrameElement>(
      '[data-viewport-frame]'
    )!;
    const frameWindow = iframe.contentWindow!;
    const sessionId = new URL(iframe.src).searchParams.get('kobaSession')!;
    const postMessage = vi.spyOn(frameWindow, 'postMessage');

    window.dispatchEvent(
      new MessageEvent('message', {
        data: createViewportFrameMessage(sessionId, 0, 'frame-ready', null),
        origin: window.location.origin,
        source: frameWindow
      })
    );
    const snapshot = postMessage.mock.calls
      .map(([message]) => message)
      .find(
        (message) =>
          typeof message === 'object' &&
          message !== null &&
          'type' in message &&
          message.type === 'snapshot'
      ) as ReturnType<typeof createViewportFrameMessage>;
    expect(snapshot.revision).toBe(1);
    expect(document.activeElement).not.toBe(iframe);

    frameWindow.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true })
    );
    const outside = document.querySelector<HTMLButtonElement>(
      '[data-environment-open]'
    )!;
    outside.focus();
    window.dispatchEvent(
      new MessageEvent('message', {
        data: createViewportFrameMessage(
          sessionId,
          snapshot.revision,
          'snapshot-applied',
          { width: 390, height: 844 }
        ),
        origin: window.location.origin,
        source: frameWindow
      })
    );
    expect(document.activeElement).toBe(outside);

    window.dispatchEvent(
      new MessageEvent('message', {
        data: createViewportFrameMessage(
          sessionId,
          snapshot.revision,
          'scenario-runtime-request',
          { scenarioKey, runtime: 'angular' }
        ),
        origin: window.location.origin,
        source: frameWindow
      })
    );
    expect(navigateToUrl).toHaveBeenCalledWith(
      expect.stringContaining(`runtime=angular`)
    );
    controller.dispose();
  });

  it('no timeout mantém o preset, foca só o iframe e ignora refoco do ACK tardio', async () => {
    history.replaceState(
      {},
      '',
      `/scenarios/${scenarioKey}?runtime=angular`
    );
    const controller = mountViewportController(catalog, scenarioCatalog);
    controller.sync({ routeChanged: true, focusContent: true });
    await Promise.resolve();
    const iframe = document.querySelector<HTMLIFrameElement>(
      '[data-viewport-frame]'
    )!;
    const frameWindow = iframe.contentWindow!;
    const sessionId = new URL(iframe.src).searchParams.get('kobaSession')!;
    const postMessage = vi.spyOn(frameWindow, 'postMessage');
    window.dispatchEvent(
      new MessageEvent('message', {
        data: createViewportFrameMessage(sessionId, 0, 'frame-ready', null),
        origin: window.location.origin,
        source: frameWindow
      })
    );
    const snapshot = postMessage.mock.calls
      .map(([message]) => message)
      .find(
        (message) =>
          typeof message === 'object' &&
          message !== null &&
          'type' in message &&
          message.type === 'snapshot'
      ) as ReturnType<typeof createViewportFrameMessage>;
    const status = document.querySelector<HTMLElement>(
      '[data-viewport-status]'
    )!;
    const mutations = new MutationObserver(() => {});
    mutations.observe(status, {
      childList: true,
      characterData: true,
      subtree: true
    });

    vi.advanceTimersByTime(2_000);

    expect(mutations.takeRecords().length).toBeGreaterThan(0);
    expect(environment.viewport).toBe('mobile');
    expect(document.activeElement).toBe(iframe);
    expect(status.getAttribute('role')).toBe('status');
    expect(status.textContent).toContain('não confirmou');
    iframe.dispatchEvent(new Event('error'));
    expect(mutations.takeRecords()).toHaveLength(0);

    const outside = document.querySelector<HTMLButtonElement>(
      '[data-environment-open]'
    )!;
    outside.focus();
    window.dispatchEvent(
      new MessageEvent('message', {
        data: createViewportFrameMessage(
          sessionId,
          snapshot.revision,
          'snapshot-applied',
          { width: 390, height: 844 }
        ),
        origin: window.location.origin,
        source: frameWindow
      })
    );

    expect(document.activeElement).toBe(outside);
    expect(status.textContent).toContain('não confirmou');
    expect(
      document.querySelector('[data-koba-viewport-late-applied="true"]')
    ).toBeTruthy();
    mutations.disconnect();
    controller.dispose();
  });

  it('ignora frame-ready tardio depois do timeout inicial sem segundo anúncio ou foco', async () => {
    history.replaceState(
      {},
      '',
      `/scenarios/${scenarioKey}?runtime=wc`
    );
    const controller = mountViewportController(catalog, scenarioCatalog);
    controller.sync({ routeChanged: true, focusContent: true });
    await Promise.resolve();
    const iframe = document.querySelector<HTMLIFrameElement>(
      '[data-viewport-frame]'
    )!;
    const frameWindow = iframe.contentWindow!;
    const sessionId = new URL(iframe.src).searchParams.get('kobaSession')!;
    const postMessage = vi.spyOn(frameWindow, 'postMessage');

    vi.advanceTimersByTime(2_000);
    const status = document.querySelector<HTMLElement>(
      '[data-viewport-status]'
    )!;
    const timeoutText = status.textContent;
    expect(document.activeElement).toBe(iframe);

    window.dispatchEvent(
      new MessageEvent('message', {
        data: createViewportFrameMessage(sessionId, 0, 'frame-ready', null),
        origin: window.location.origin,
        source: frameWindow
      })
    );

    expect(
      postMessage.mock.calls.some(
        ([message]) =>
          typeof message === 'object' &&
          message !== null &&
          'type' in message &&
          message.type === 'snapshot'
      )
    ).toBe(false);
    expect(status.textContent).toBe(timeoutText);
    expect(status.getAttribute('role')).toBe('status');
    controller.dispose();
  });

  it('cancela o foco pendente quando há interação antes do frame-ready', async () => {
    history.replaceState(
      {},
      '',
      `/scenarios/${scenarioKey}?runtime=wc`
    );
    const origin = document.querySelector<HTMLButtonElement>(
      '[data-environment-open]'
    )!;
    origin.focus();
    const controller = mountViewportController(catalog, scenarioCatalog);
    controller.sync({ routeChanged: true, focusContent: true });
    await Promise.resolve();
    const iframe = document.querySelector<HTMLIFrameElement>(
      '[data-viewport-frame]'
    )!;

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
    vi.advanceTimersByTime(2_000);

    expect(document.activeElement).toBe(origin);
    expect(document.activeElement).not.toBe(iframe);
    controller.dispose();
  });

  it('nomeia cenário desconhecido sem duplicar o prefixo no iframe', async () => {
    history.replaceState(
      {},
      '',
      '/scenarios/cenario-inexistente?runtime=wc'
    );
    const controller = mountViewportController(catalog, scenarioCatalog);
    controller.sync();

    expect(
      document.querySelector<HTMLIFrameElement>('[data-viewport-frame]')?.title
    ).toBe(
      'Cenário Cenario Inexistente — Web Component — Mobile · 390 × 844 px'
    );
    controller.dispose();
  });
});
