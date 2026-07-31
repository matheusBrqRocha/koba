import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  defaultEnvironmentState,
  KOBA_ENVIRONMENT_STATE_EVENT,
  type EnvironmentState
} from '@koba/contract';
import { createViewportFrameMessage } from '../frameProtocol';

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
        (message): message is ReturnType<typeof createViewportFrameMessage> =>
          typeof message === 'object' &&
          message !== null &&
          'type' in message &&
          message.type === 'snapshot'
      );
    expect(snapshots).toHaveLength(2);
    expect(snapshots[0].payload.focusContent).toBe(true);
    expect(snapshots[1].payload).toMatchObject({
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
});
