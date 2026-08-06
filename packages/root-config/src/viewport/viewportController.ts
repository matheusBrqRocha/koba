import {
  KOBA_ENVIRONMENT_STATE_EVENT,
  KOBA_CONTEXT_PATH,
  KOBA_VIEWPORT_PRESETS,
  effectiveKobaUrl,
  serializeEnvironmentState,
  type CatalogComponent,
  type KobaRuntime,
  type KobaViewportPreset
} from '@koba/contract';
import { navigateToUrl, triggerAppChange } from 'single-spa';
import {
  getCurrentEnvironmentState,
  announceEnvironmentStatus,
  setEnvironmentState
} from '../environment/environmentController';
import type { CompiledScenarioCatalog } from '../scenarios/scenarioCatalog';
import { parseScenarioRoute } from '../scenarios/scenarioRoute';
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
const SCENARIO_FRAME_ACK_TIMEOUT = 2_000;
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
  const [, key] = effectiveKobaUrl().pathname.split('/').filter(Boolean);
  return catalog.find((entry) => entry.key === key);
};

const viewportDescription = (preset: KobaViewportPreset): string =>
  `${preset.label} · ${preset.width} × ${preset.height}`;

const RUNTIME_LABELS: Readonly<Record<KobaRuntime, string>> = {
  wc: 'Web Component',
  react: 'React',
  angular: 'Angular'
};

const humanizeScenarioKey = (key: string): string =>
  key
    .split('-')
    .map((segment) =>
      segment.length > 0
        ? `${segment[0]!.toUpperCase()}${segment.slice(1)}`
        : segment
    )
    .join(' ');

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
    <p class="koba-viewport__status" aria-atomic="true" data-viewport-status></p>`;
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
  readonly sync: (options?: {
    readonly routeChanged?: boolean;
    readonly focusContent?: boolean;
  }) => boolean;
  readonly prepareScenarioEnvironmentCommit: (
    environment: ReturnType<typeof getCurrentEnvironmentState>,
    announcement: string
  ) => void;
  readonly isActive: () => boolean;
  readonly dispose: () => void;
}

export const shouldUseViewportFrame = (
  pathname: string = effectiveKobaUrl().pathname
): boolean =>
  !isEmbeddedKobaFrame() &&
  getCurrentEnvironmentState().viewport !== 'fluid' &&
  isValidationDetailPath(pathname);

export const mountViewportController = (
  catalog: readonly CatalogComponent[],
  scenarioCatalog?: CompiledScenarioCatalog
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
  let focusOrigin: Element | null = null;
  let focusCancelled = false;
  let activationSequence = 0;
  let preparedEnvironmentAnnouncement: string | undefined;
  let environmentAnnouncementRevision: number | undefined;
  let environmentAnnouncementForRevision: string | undefined;
  let appliedRevision: number | undefined;
  let expiredScenarioRevision: number | undefined;
  let scenarioHandshakeTimedOut = false;
  let observedFrameWindow: Window | undefined;
  let pendingSnapshotFrame: number | undefined;
  let pendingSnapshotFocus = false;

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

  const scenarioRoute = () => {
    const route = parseScenarioRoute(effectiveKobaUrl());
    return route.kind === 'detail' || route.kind === 'unknown'
      ? route
      : undefined;
  };

  const setStatusOwnership = (scenario: boolean): void => {
    if (scenario) {
      region.status.removeAttribute('role');
      region.status.removeAttribute('aria-live');
    } else {
      region.status.setAttribute('role', 'status');
      region.status.setAttribute('aria-live', 'polite');
    }
  };

  const focusStableOuterTarget = (routeChanged: boolean): void => {
    if (routeChanged) {
      main?.focus();
      return;
    }
    const viewportSelect = document.querySelector<HTMLSelectElement>(
      '#koba-validation-context select[name="viewport"], #koba-environment select[name="viewport"]'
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
      .querySelector<HTMLElement>(
        '[data-koba-context-open], [data-context-open], [data-environment-open]'
      )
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

  const focusStillEligible = (): boolean => {
    const focused = document.activeElement;
    return (
      !focusCancelled &&
      (focused === document.body ||
        focused === main ||
        focused === region.iframe ||
        focused === focusOrigin ||
        (focusOrigin !== null && !focusOrigin.isConnected))
    );
  };

  const onScenarioTimeout = (): void => {
    if (
      expiredScenarioRevision === ledger.revision ||
      (ledger.revision === 0 && scenarioHandshakeTimedOut)
    ) {
      return;
    }
    clearAckTimer();
    region.root.setAttribute('aria-busy', 'false');
    region.status.setAttribute('role', 'status');
    region.status.setAttribute('aria-live', 'polite');
    region.status.textContent =
      'O cenário não confirmou o carregamento no viewport. Tente novamente.';
    if (
      (focusAfterAppliedRevision === ledger.revision ||
        focusContentOnFirstSnapshot) &&
      focusStillEligible()
    ) {
      region.iframe.focus();
    }
    focusContentOnFirstSnapshot = false;
    focusAfterAppliedRevision = undefined;
    expiredScenarioRevision = ledger.revision;
    if (ledger.revision === 0) {
      scenarioHandshakeTimedOut = true;
    }
    environmentAnnouncementRevision = undefined;
    environmentAnnouncementForRevision = undefined;
    preparedEnvironmentAnnouncement = undefined;
  };

  const expectedPreset = (): KobaViewportPreset =>
    KOBA_VIEWPORT_PRESETS[getCurrentEnvironmentState().viewport];

  const buildSnapshotUrl = (): string => {
    // O snapshot deve enxergar também o CompareState ainda no debounce de 250 ms.
    flushPendingUrlWrites();
    const url = effectiveKobaUrl();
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
    delete region.root.dataset.kobaViewportLateApplied;
    region.root.setAttribute('aria-busy', 'true');
    region.status.textContent = 'Aplicando viewport…';
    if (shouldFocusContent) {
      focusAfterAppliedRevision = revision;
    }
    if (preparedEnvironmentAnnouncement) {
      environmentAnnouncementRevision = revision;
      environmentAnnouncementForRevision = preparedEnvironmentAnnouncement;
      preparedEnvironmentAnnouncement = undefined;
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
    ackTimer = window.setTimeout(
      () => {
        if (scenarioRoute()) {
          onScenarioTimeout();
        } else {
          failToFluid('O viewport não confirmou o carregamento.');
        }
      },
      scenarioRoute() ? SCENARIO_FRAME_ACK_TIMEOUT : FRAME_ACK_TIMEOUT
    );
  };

  const scheduleSnapshot = (focusContent: boolean): void => {
    pendingSnapshotFocus = pendingSnapshotFocus || focusContent;
    if (pendingSnapshotFrame !== undefined) {
      return;
    }
    pendingSnapshotFrame = window.requestAnimationFrame(() => {
      pendingSnapshotFrame = undefined;
      const shouldFocus = pendingSnapshotFocus;
      pendingSnapshotFocus = false;
      if (active) {
        sendSnapshot(shouldFocus);
      }
    });
  };

  const updatePresentation = (): boolean => {
    const preset = expectedPreset();
    if (!preset.width || !preset.height) {
      return false;
    }
    const resized =
      region.iframe.width !== String(preset.width) ||
      region.iframe.height !== String(preset.height);
    const description = viewportDescription(preset);
    const route = scenarioRoute();
    if (route) {
      const scenarioName =
        scenarioCatalog?.entries.find(
          (entry) => entry.key === route.scenarioKey
        )?.name ?? humanizeScenarioKey(route.scenarioKey);
      const runtime = RUNTIME_LABELS[route.runtime];
      region.meta.textContent = `${scenarioName} · ${runtime} · ${description} px CSS · sem emulação de dispositivo`;
      region.iframe.title = `Cenário ${scenarioName} — ${runtime} — ${description} px`;
      setStatusOwnership(true);
    } else {
      const componentName = currentComponent(catalog)?.name ?? 'componente';
      region.meta.textContent = `${description} px CSS · sem emulação de dispositivo`;
      region.iframe.title = `Conteúdo de validação — ${componentName} — ${description} px`;
      setStatusOwnership(false);
    }
    region.iframe.width = String(preset.width);
    region.iframe.height = String(preset.height);
    region.iframe.style.width = `${preset.width}px`;
    region.iframe.style.height = `${preset.height}px`;
    region.canvas.style.setProperty('--koba-frame-width', `${preset.width}px`);
    return resized;
  };

  const activate = (focusContent: boolean): void => {
    if (!region.iframe.isConnected) {
      const replacement = document.createElement('iframe');
      replacement.id = 'koba-viewport-frame';
      replacement.className = 'koba-viewport__frame';
      replacement.dataset.viewportFrame = 'true';
      replacement.addEventListener('error', onFrameError);
      replacement.addEventListener('load', bindFrameInteractionListeners);
      region.root
        .querySelector('.koba-viewport__frame-border')
        ?.append(replacement);
      region.iframe = replacement;
    }
    active = true;
    const currentActivation = ++activationSequence;
    ready = false;
    sessionId = nextSessionId();
    ledger.beginSession();
    lastSnapshotSignature = '';
    lastCompareSignature = '';
    focusContentOnFirstSnapshot = focusContent;
    focusAfterAppliedRevision = undefined;
    appliedRevision = undefined;
    expiredScenarioRevision = undefined;
    scenarioHandshakeTimedOut = false;
    focusOrigin = document.activeElement;
    focusCancelled = false;
    region.root.hidden = false;
    region.root.setAttribute('aria-busy', 'true');
    region.status.textContent = 'Carregando viewport…';
    const scenario = Boolean(scenarioRoute());
    if (focusContent && !scenario) {
      region.focusButton.focus();
    }
    setOuterRouteInert(true);
    updatePresentation();
    clearAckTimer();
    const startFrame = (): void => {
      if (!active || currentActivation !== activationSequence) {
        return;
      }
      region.iframe.src = buildSnapshotUrl();
      ackTimer = window.setTimeout(
        () => {
          if (scenarioRoute()) {
            onScenarioTimeout();
          } else {
            failToFluid('O viewport não iniciou o handshake.');
          }
        },
        scenario ? SCENARIO_FRAME_ACK_TIMEOUT : FRAME_ACK_TIMEOUT
      );
    };
    if (scenario) {
      void triggerAppChange().then(startFrame);
    } else {
      startFrame();
      void triggerAppChange();
    }
  };

  const deactivate = (routeChanged = false): void => {
    if (!active) {
      return;
    }
    const regionHadFocus = region.root.contains(document.activeElement);
    clearAckTimer();
    if (pendingSnapshotFrame !== undefined) {
      window.cancelAnimationFrame(pendingSnapshotFrame);
      pendingSnapshotFrame = undefined;
      pendingSnapshotFocus = false;
    }
    active = false;
    activationSequence += 1;
    ready = false;
    setOuterRouteInert(false);
    if (regionHadFocus) {
      focusStableOuterTarget(routeChanged);
    }
    region.root.hidden = true;
    region.root.removeAttribute('aria-busy');
    region.status.textContent = '';
    const staleFrame = region.iframe;
    unbindFrameInteractionListeners();
    staleFrame.removeEventListener('error', onFrameError);
    staleFrame.removeEventListener('load', bindFrameInteractionListeners);
    staleFrame.remove();
    void triggerAppChange();
  };

  const sync = ({
    routeChanged = false,
    focusContent = routeChanged
  }: {
    readonly routeChanged?: boolean;
    readonly focusContent?: boolean;
  } = {}): boolean => {
    const shouldFrame = shouldUseViewportFrame();
    if (!shouldFrame) {
      deactivate(routeChanged);
      return false;
    }
    if (!active) {
      activate(focusContent);
      return true;
    }
    if (routeChanged) {
      ledger.advanceRoute();
      if (focusContent) {
        focusOrigin = document.activeElement;
        focusCancelled = false;
      }
    }
    setOuterRouteInert(true);
    const resized = updatePresentation();
    if (resized || pendingSnapshotFrame !== undefined) {
      // O browsing context só observa a nova largura/altura após o próximo
      // layout. Enviar antes disso faria o ACK confirmar o preset anterior.
      scheduleSnapshot(focusContent);
    } else {
      sendSnapshot(focusContent);
    }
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
      if (scenarioHandshakeTimedOut) {
        return;
      }
      bindFrameInteractionListeners();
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
      if (expiredScenarioRevision === message.revision) {
        region.root.dataset.kobaViewportLateApplied = 'true';
        environmentAnnouncementRevision = undefined;
        environmentAnnouncementForRevision = undefined;
        return;
      }
      appliedRevision = message.revision;
      setStatusOwnership(Boolean(scenarioRoute()));
      region.status.textContent = `Viewport ${viewportDescription(preset)} aplicado.`;
      if (environmentAnnouncementRevision === message.revision) {
        environmentAnnouncementRevision = undefined;
        const announcement = environmentAnnouncementForRevision;
        environmentAnnouncementForRevision = undefined;
        if (announcement) {
          announceEnvironmentStatus(announcement);
        }
      }
      const shouldFocus =
        focusAfterAppliedRevision === message.revision &&
        focusStillEligible();
      focusAfterAppliedRevision = undefined;
      if (
        shouldFocus &&
        region.iframe.contentWindow
      ) {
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
      return;
    }
    if (message.type === 'scenario-runtime-request') {
      if (
        !ledger.isCurrentSnapshot(message.revision) ||
        appliedRevision !== message.revision
      ) {
        return;
      }
      const route = scenarioRoute();
      if (!route || route.scenarioKey !== message.payload.scenarioKey) {
        setStatusOwnership(true);
        region.status.textContent =
          'Não foi possível alterar a runtime deste cenário.';
        return;
      }
      if (route.runtime === message.payload.runtime) {
        return;
      }
      focusCancelled = true;
      focusAfterAppliedRevision = undefined;
      appliedRevision = undefined;
      flushPendingUrlWrites();
      const destination = effectiveKobaUrl();
      destination.searchParams.set('runtime', message.payload.runtime);
      destination.searchParams.set(
        'env',
        serializeEnvironmentState(getCurrentEnvironmentState())
      );
      ledger.advanceRoute();
      navigateToUrl(
        `${destination.pathname}${destination.search}${destination.hash}`
      );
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
    if (
      !active ||
      !ready ||
      appliedRevision !== ledger.revision ||
      expiredScenarioRevision === ledger.revision ||
      !region.iframe.contentWindow
    ) {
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
    if (
      (window.location.pathname === KOBA_CONTEXT_PATH ||
        window.location.pathname.startsWith(`${KOBA_CONTEXT_PATH}/`))
    ) {
      // O frame permanece montado, mas não possui caixa de layout enquanto a
      // tela de contexto oculta o router. A sincronização acontece no retorno.
      return;
    }
    sync();
  };

  const onFrameError = (): void => {
    if (scenarioRoute()) {
      onScenarioTimeout();
    } else {
      failToFluid('Não foi possível carregar o viewport.');
    }
  };

  const onUserInteraction = (): void => {
    if (
      focusContentOnFirstSnapshot ||
      focusAfterAppliedRevision !== undefined
    ) {
      focusCancelled = true;
    }
  };

  const unbindFrameInteractionListeners = (): void => {
    observedFrameWindow?.removeEventListener(
      'pointerdown',
      onUserInteraction,
      true
    );
    observedFrameWindow?.removeEventListener(
      'keydown',
      onUserInteraction,
      true
    );
    observedFrameWindow = undefined;
  };

  function bindFrameInteractionListeners(): void {
    const frameWindow = region.iframe.contentWindow ?? undefined;
    unbindFrameInteractionListeners();
    observedFrameWindow = frameWindow;
    observedFrameWindow?.addEventListener(
      'pointerdown',
      onUserInteraction,
      true
    );
    observedFrameWindow?.addEventListener(
      'keydown',
      onUserInteraction,
      true
    );
  }

  window.addEventListener('message', onMessage);
  window.addEventListener(
    KOBA_ENVIRONMENT_STATE_EVENT,
    onEnvironmentChange
  );
  region.focusButton.addEventListener('click', onFocus);
  region.scroller.addEventListener('keydown', onScrollerKeyDown);
  region.iframe.addEventListener('error', onFrameError);
  region.iframe.addEventListener('load', bindFrameInteractionListeners);
  window.addEventListener('pointerdown', onUserInteraction, true);
  window.addEventListener('keydown', onUserInteraction, true);

  return {
    sync,
    prepareScenarioEnvironmentCommit: (_environment, announcement) => {
      preparedEnvironmentAnnouncement = announcement;
    },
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
      region.iframe.removeEventListener('load', bindFrameInteractionListeners);
      unbindFrameInteractionListeners();
      window.removeEventListener('pointerdown', onUserInteraction, true);
      window.removeEventListener('keydown', onUserInteraction, true);
      setOuterRouteInert(false);
      region.root.remove();
    }
  };
};
