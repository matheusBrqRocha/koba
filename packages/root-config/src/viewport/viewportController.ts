import {
  KOBA_ENVIRONMENT_STATE_EVENT,
  KOBA_VIEWPORT_PRESETS,
  serializeEnvironmentState,
  type CatalogComponent,
  type KobaViewportPreset
} from '@koba/contract';
import { navigateToUrl, triggerAppChange } from 'single-spa';
import {
  getCurrentEnvironmentState,
  setEnvironmentState
} from '../environment/environmentController';
import { publishCompareState } from '../compare/compareState';
import {
  flushPendingUrlWrites,
  withGlobalUrlState
} from '../state/urlStateCoordinator';
import {
  buildEmbeddedFrameUrl,
  createViewportFrameMessage,
  isEmbeddedKobaFrame,
  isValidationDetailPath,
  parseTrustedViewportMessageEvent,
  sanitizeParentNavigation
} from './frameProtocol';
import { ViewportRevisionLedger } from './revisionLedger';

const FRAME_ACK_TIMEOUT = 10_000;
let fallbackSessionSequence = 0;

const nextSessionId = (): string => {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }
  fallbackSessionSequence += 1;
  return `koba-frame-${Date.now()}-${fallbackSessionSequence}`;
};

const currentComponent = (
  catalog: readonly CatalogComponent[]
): CatalogComponent | undefined => {
  const [, key] = window.location.pathname.split('/').filter(Boolean);
  return catalog.find((entry) => entry.key === key);
};

const viewportDescription = (preset: KobaViewportPreset): string =>
  `${preset.label} · ${preset.width} × ${preset.height}`;

const createFrameRegion = (): {
  readonly root: HTMLElement;
  readonly meta: HTMLElement;
  readonly focusButton: HTMLButtonElement;
  readonly status: HTMLElement;
  readonly scroller: HTMLElement;
  readonly canvas: HTMLElement;
  iframe: HTMLIFrameElement;
} => {
  const root = document.createElement('section');
  root.id = 'koba-viewport';
  root.className = 'koba-viewport';
  root.setAttribute('aria-labelledby', 'koba-viewport-title');
  root.innerHTML = `
    <header class="koba-viewport__header">
      <div>
        <span class="koba-viewport__eyebrow">Browsing context real</span>
        <h1 id="koba-viewport-title" class="koba-viewport__title">Viewport de validação</h1>
        <p class="koba-viewport__meta" id="koba-viewport-meta" data-viewport-meta></p>
      </div>
      <button type="button" class="koba-viewport__focus" data-viewport-focus aria-controls="koba-viewport-frame">
        Focar conteúdo do viewport
      </button>
    </header>
    <p class="koba-viewport__instruction" id="koba-viewport-instruction">
      O canvas mantém a largura CSS exata. Use as setas ou Shift + roda do mouse para percorrer quando ele exceder a janela.
    </p>
    <div
      class="koba-viewport__scroller"
      data-viewport-scroller
      tabindex="0"
      role="group"
      aria-label="Canvas rolável do viewport de validação"
      aria-describedby="koba-viewport-instruction"
    >
      <div class="koba-viewport__canvas" data-viewport-canvas>
        <div class="koba-viewport__frame-border">
          <iframe
            id="koba-viewport-frame"
            class="koba-viewport__frame"
            data-viewport-frame
          ></iframe>
        </div>
      </div>
    </div>
    <p class="koba-viewport__status" role="status" aria-live="polite" aria-atomic="true" data-viewport-status></p>`;
  return {
    root,
    meta: root.querySelector('[data-viewport-meta]')!,
    focusButton: root.querySelector('[data-viewport-focus]')!,
    status: root.querySelector('[data-viewport-status]')!,
    scroller: root.querySelector('[data-viewport-scroller]')!,
    canvas: root.querySelector('[data-viewport-canvas]')!,
    iframe: root.querySelector('[data-viewport-frame]')!
  };
};

export interface MountedViewportController {
  readonly sync: (options?: { readonly routeChanged?: boolean }) => boolean;
  readonly isActive: () => boolean;
  readonly dispose: () => void;
}

export const shouldUseViewportFrame = (
  pathname: string = window.location.pathname
): boolean =>
  !isEmbeddedKobaFrame() &&
  getCurrentEnvironmentState().viewport !== 'fluid' &&
  isValidationDetailPath(pathname);

export const mountViewportController = (
  catalog: readonly CatalogComponent[]
): MountedViewportController => {
  const slot = document.getElementById('koba-viewport-slot');
  const main = document.getElementById('koba-main-content');
  const region = createFrameRegion();
  let active = false;
  let ready = false;
  let sessionId = '';
  const ledger = new ViewportRevisionLedger();
  let ackTimer: number | undefined;
  let lastSnapshotSignature = '';
  let lastCompareSignature = '';
  let focusContentOnFirstSnapshot = false;
  let focusAfterAppliedRevision: number | undefined;

  slot?.append(region.root);
  region.root.hidden = true;

  const setOuterRouteInert = (framed: boolean): void => {
    if (!main) {
      return;
    }
    if (framed) {
      main.dataset.kobaFramed = 'true';
    } else {
      delete main.dataset.kobaFramed;
    }
    Array.from(main.children).forEach((child) => {
      if (child === slot) {
        return;
      }
      if (child instanceof HTMLElement) {
        child.inert = framed;
        if (framed) {
          child.setAttribute('aria-hidden', 'true');
        } else {
          child.removeAttribute('aria-hidden');
        }
      }
    });
  };

  const clearAckTimer = (): void => {
    if (ackTimer !== undefined) {
      window.clearTimeout(ackTimer);
      ackTimer = undefined;
    }
  };

  const focusStableOuterTarget = (routeChanged: boolean): void => {
    if (routeChanged) {
      main?.focus();
      return;
    }
    const viewportSelect = document.querySelector<HTMLSelectElement>(
      '#koba-environment select[name="viewport"]'
    );
    const containingDialog = viewportSelect?.closest('dialog');
    if (
      viewportSelect &&
      (!containingDialog || containingDialog.open)
    ) {
      viewportSelect.focus();
      return;
    }
    document
      .querySelector<HTMLButtonElement>('[data-environment-open]')
      ?.focus();
  };

  const failToFluid = (message: string): void => {
    clearAckTimer();
    region.root.setAttribute('aria-busy', 'false');
    setEnvironmentState(
      { ...getCurrentEnvironmentState(), viewport: 'fluid' },
      `${message} A janela atual foi restaurada; selecione o preset para tentar novamente.`
    );
  };

  const expectedPreset = (): KobaViewportPreset =>
    KOBA_VIEWPORT_PRESETS[getCurrentEnvironmentState().viewport];

  const buildSnapshotUrl = (): string => {
    // O snapshot deve enxergar também o CompareState ainda no debounce de 250 ms.
    flushPendingUrlWrites();
    const url = new URL(window.location.href);
    url.searchParams.set(
      'env',
      serializeEnvironmentState(getCurrentEnvironmentState())
    );
    return buildEmbeddedFrameUrl(
      `${url.pathname}${url.search}${url.hash}`,
      sessionId
    );
  };

  const sendSnapshot = (focusContent: boolean): void => {
    if (!ready || !region.iframe.contentWindow) {
      return;
    }
    const shouldFocusContent =
      focusContent || focusAfterAppliedRevision !== undefined;
    const payload = {
      url: buildSnapshotUrl(),
      environment: getCurrentEnvironmentState(),
      focusContent: shouldFocusContent
    };
    const signature = JSON.stringify(payload);
    if (!focusContent && signature === lastSnapshotSignature) {
      return;
    }
    lastSnapshotSignature = signature;
    const revision = ledger.recordSnapshot();
    region.root.setAttribute('aria-busy', 'true');
    region.status.textContent = 'Aplicando viewport…';
    if (shouldFocusContent) {
      // Firefox exige foco no browsing context antes de aceitar o heading interno.
      region.iframe.focus();
      focusAfterAppliedRevision = revision;
    }
    region.iframe.contentWindow.postMessage(
      createViewportFrameMessage(
        sessionId,
        revision,
        'snapshot',
        payload
      ),
      window.location.origin
    );
    clearAckTimer();
    ackTimer = window.setTimeout(() => {
      failToFluid('O viewport não confirmou o carregamento.');
    }, FRAME_ACK_TIMEOUT);
  };

  const updatePresentation = (): void => {
    const preset = expectedPreset();
    if (!preset.width || !preset.height) {
      return;
    }
    const description = viewportDescription(preset);
    const componentName = currentComponent(catalog)?.name ?? 'componente';
    region.meta.textContent = `${description} px CSS · sem emulação de dispositivo`;
    region.iframe.title = `Conteúdo de validação — ${componentName} — ${description} px`;
    region.iframe.width = String(preset.width);
    region.iframe.height = String(preset.height);
    region.iframe.style.width = `${preset.width}px`;
    region.iframe.style.height = `${preset.height}px`;
    region.canvas.style.setProperty('--koba-frame-width', `${preset.width}px`);
  };

  const activate = (focusContent: boolean): void => {
    if (!region.iframe.isConnected) {
      const replacement = document.createElement('iframe');
      replacement.id = 'koba-viewport-frame';
      replacement.className = 'koba-viewport__frame';
      replacement.dataset.viewportFrame = 'true';
      replacement.addEventListener('error', onFrameError);
      region.root
        .querySelector('.koba-viewport__frame-border')
        ?.append(replacement);
      region.iframe = replacement;
    }
    active = true;
    ready = false;
    sessionId = nextSessionId();
    ledger.beginSession();
    lastSnapshotSignature = '';
    lastCompareSignature = '';
    focusContentOnFirstSnapshot = focusContent;
    focusAfterAppliedRevision = undefined;
    region.root.hidden = false;
    region.root.setAttribute('aria-busy', 'true');
    region.status.textContent = 'Carregando viewport…';
    if (focusContent) {
      // Mantém o foco em um alvo válido enquanto o filho termina o handshake.
      region.focusButton.focus();
    }
    setOuterRouteInert(true);
    updatePresentation();
    region.iframe.src = buildSnapshotUrl();
    clearAckTimer();
    ackTimer = window.setTimeout(() => {
      failToFluid('O viewport não iniciou o handshake.');
    }, FRAME_ACK_TIMEOUT);
    void triggerAppChange();
  };

  const deactivate = (routeChanged = false): void => {
    if (!active) {
      return;
    }
    const regionHadFocus = region.root.contains(document.activeElement);
    clearAckTimer();
    active = false;
    ready = false;
    setOuterRouteInert(false);
    if (regionHadFocus) {
      focusStableOuterTarget(routeChanged);
    }
    region.root.hidden = true;
    region.root.removeAttribute('aria-busy');
    region.status.textContent = '';
    const staleFrame = region.iframe;
    staleFrame.removeEventListener('error', onFrameError);
    staleFrame.remove();
    void triggerAppChange();
  };

  const sync = ({
    routeChanged = false
  }: { readonly routeChanged?: boolean } = {}): boolean => {
    const shouldFrame = shouldUseViewportFrame();
    if (!shouldFrame) {
      deactivate(routeChanged);
      return false;
    }
    if (!active) {
      activate(routeChanged);
      return true;
    }
    if (routeChanged) {
      ledger.advanceRoute();
    }
    setOuterRouteInert(true);
    updatePresentation();
    sendSnapshot(routeChanged);
    return true;
  };

  const onMessage = (event: MessageEvent): void => {
    if (
      !active ||
      event.origin !== window.location.origin ||
      event.source !== region.iframe.contentWindow
    ) {
      return;
    }
    const message = parseTrustedViewportMessageEvent(
      event,
      region.iframe.contentWindow,
      sessionId
    );
    if (!message) {
      return;
    }

    if (message.type === 'frame-ready') {
      ready = true;
      const shouldFocusContent = focusContentOnFirstSnapshot;
      focusContentOnFirstSnapshot = false;
      sendSnapshot(shouldFocusContent);
      return;
    }
    if (message.type === 'snapshot-applied') {
      if (!ledger.isCurrentSnapshot(message.revision)) {
        return;
      }
      const preset = expectedPreset();
      if (
        message.payload.width !== preset.width ||
        message.payload.height !== preset.height
      ) {
        failToFluid(
          `O viewport respondeu com ${message.payload.width} × ${message.payload.height}, diferente do preset.`
        );
        return;
      }
      clearAckTimer();
      region.root.setAttribute('aria-busy', 'false');
      region.status.textContent = `Viewport ${viewportDescription(preset)} aplicado.`;
      if (
        focusAfterAppliedRevision === message.revision &&
        region.iframe.contentWindow
      ) {
        focusAfterAppliedRevision = undefined;
        focusFrameContent(message.revision);
      }
      return;
    }
    if (message.type === 'compare-state') {
      if (!ledger.belongsToCurrentRoute(message.revision)) {
        return;
      }
      if (message.payload.componentKey !== currentComponent(catalog)?.key) {
        return;
      }
      const signature = JSON.stringify(message.payload);
      if (signature !== lastCompareSignature) {
        lastCompareSignature = signature;
        publishCompareState(message.payload);
      }
      return;
    }
    if (message.type === 'navigate') {
      if (!ledger.belongsToCurrentRoute(message.revision)) {
        return;
      }
      const destination = sanitizeParentNavigation(message.payload.url);
      if (!destination) {
        return;
      }
      // Invalida publicações tardias do componente anterior antes do reroute,
      // sem descartar edições atrasadas do mesmo epoch por uma troca de ambiente.
      ledger.advanceRoute();
      flushPendingUrlWrites();
      navigateToUrl(withGlobalUrlState(destination));
    }
  };

  const focusFrameContent = (messageRevision: number): void => {
    const contentWindow = region.iframe.contentWindow;
    if (!contentWindow) {
      return;
    }
    region.iframe.focus();
    // O Koba enquadra somente rotas same-origin. O acesso direto torna a
    // transferência determinística no WebKit; postMessage permanece como
    // fallback e como contrato explícito entre os dois browsing contexts.
    try {
      const embeddedMain =
        region.iframe.contentDocument?.getElementById('koba-main-content');
      const target =
        embeddedMain?.querySelector<HTMLElement>('h1, h2') ?? embeddedMain;
      if (target) {
        target.tabIndex = -1;
        target.focus();
      }
    } catch {
      // O protocolo abaixo ainda realiza a solicitação caso o DOM não esteja
      // acessível durante uma navegação transitória do frame.
    }
    contentWindow.postMessage(
      createViewportFrameMessage(
        sessionId,
        messageRevision,
        'focus-content',
        null
      ),
      window.location.origin
    );
  };

  const onFocus = (): void => {
    if (!active || !ready || !region.iframe.contentWindow) {
      return;
    }
    focusFrameContent(ledger.revision);
  };

  const onScrollerKeyDown = (event: KeyboardEvent): void => {
    const maximum = Math.max(
      0,
      region.scroller.scrollWidth - region.scroller.clientWidth
    );
    const step = Math.max(80, Math.round(region.scroller.clientWidth * 0.1));
    let next: number | undefined;
    if (event.key === 'ArrowLeft') {
      next = region.scroller.scrollLeft - step;
    } else if (event.key === 'ArrowRight') {
      next = region.scroller.scrollLeft + step;
    } else if (event.key === 'Home') {
      next = 0;
    } else if (event.key === 'End') {
      next = maximum;
    }
    if (next === undefined) {
      return;
    }
    event.preventDefault();
    region.scroller.scrollLeft = Math.min(maximum, Math.max(0, next));
  };

  const onEnvironmentChange = (): void => {
    sync();
  };

  const onFrameError = (): void => {
    failToFluid('Não foi possível carregar o viewport.');
  };

  window.addEventListener('message', onMessage);
  window.addEventListener(
    KOBA_ENVIRONMENT_STATE_EVENT,
    onEnvironmentChange
  );
  region.focusButton.addEventListener('click', onFocus);
  region.scroller.addEventListener('keydown', onScrollerKeyDown);
  region.iframe.addEventListener('error', onFrameError);

  return {
    sync,
    isActive: () => active,
    dispose: () => {
      clearAckTimer();
      deactivate(false);
      window.removeEventListener('message', onMessage);
      window.removeEventListener(
        KOBA_ENVIRONMENT_STATE_EVENT,
        onEnvironmentChange
      );
      region.focusButton.removeEventListener('click', onFocus);
      region.scroller.removeEventListener('keydown', onScrollerKeyDown);
      region.iframe.removeEventListener('error', onFrameError);
      setOuterRouteInert(false);
      region.root.remove();
    }
  };
};
