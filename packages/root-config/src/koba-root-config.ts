import {
  registerApplication,
  start,
  navigateToUrl,
  triggerAppChange
} from 'single-spa';
import { constructApplications, constructLayoutEngine, constructRoutes } from 'single-spa-layout';
import {
  COMPARE_STATE_EVENT,
  KOBA_ENVIRONMENT_STATE_EVENT
} from '@koba/contract';
import { fetchKobaManifest } from './catalog/fetchCatalog';
import {
  suspendCompareScreen,
  syncCompareScreen
} from './compare/compareScreen';
import sampleInventorySnapshot from './inventory/sample-web-inventory.generated.json';
import { syncInventoryScreen } from './inventory/inventoryScreen';
import type { SampleInventorySnapshot } from './inventory/types';
import {
  focusRouteHeading,
  syncActiveNavigationLink,
  syncDocumentTitle
} from './navigation/shellNavigation';
import { createDsSourceController } from './status/dsSourceController';
import {
  createValidationContextCoordinator,
  type ValidationContextCoordinator
} from './context/validationContextCoordinator';
import {
  createContextRouteController,
  retainActivityOnContext,
  retainLayoutRoutesOnContext,
  type ContextRouteController
} from './context/contextRouteController';
import { suspendWcScreen, syncWcScreen } from './wc/wcScreen';
import {
  applyEnvironmentStateFromParent,
  announceEnvironmentStatus,
  commitScenarioEnvironmentFromParent,
  getCurrentEnvironmentState,
  getEnvironmentPresenterPort,
  initializeEnvironmentState,
  mountEnvironmentController,
  setScenarioEnvironmentContext,
  syncEnvironmentContext
} from './environment/environmentController';
import {
  validationRuntimesForPath,
  waitForRuntimeEnvironmentCommit
} from './environment/runtimeEnvironmentCommit';
import {
  flushPendingUrlWrites,
  syncGlobalNavigationHrefs,
  withGlobalUrlState
} from './state/urlStateCoordinator';
import {
  initializeEmbeddedFrame,
  isEmbeddedKobaFrame,
  markEmbeddedFrameBootstrapped,
  postEmbeddedScenarioRuntimeRequest,
  promoteEmbeddedNavigation,
  setEmbeddedSnapshotHandler,
  type EmbeddedViewportSnapshot
} from './viewport/embeddedFrame';
import {
  mountViewportController,
  shouldUseViewportFrame,
  type MountedViewportController
} from './viewport/viewportController';
import { stripTopLevelFrameParams } from './viewport/frameProtocol';
import { guardApplicationActivity } from './viewport/applicationActivity';
import { createScenarioFrameSettlementTracker } from './viewport/scenarioFrameSettlementTracker';
import {
  compileScenarioCatalog,
  createUnavailableScenarioCatalog
} from './scenarios/scenarioCatalog';
import { KOBA_SCENARIO_DEFINITIONS } from './scenarios/definitions';
import { parseScenarioRoute } from './scenarios/scenarioRoute';
import {
  createScenarioRouteController,
  type ScenarioRouteCause,
  type ScenarioRouteController
} from './scenarios/scenarioRouteController';
import { createScenarioRuntimeApplications } from './scenarios/scenarioRuntimeApplications';
import './styles/global';

const layoutTemplate = document.querySelector<HTMLTemplateElement>('#single-spa-layout');
const inventorySnapshot = sampleInventorySnapshot as unknown as SampleInventorySnapshot;
const embedded = isEmbeddedKobaFrame();
let viewportController: MountedViewportController | undefined;
let contextRouteController: ContextRouteController | undefined;

const waitForAbortable = <T>(
  promise: Promise<T>,
  signal: AbortSignal
): Promise<T> =>
  new Promise((resolve, reject) => {
    const handleAbort = (): void => {
      cleanup();
      reject(
        new DOMException('Inicialização do Koba cancelada.', 'AbortError')
      );
    };
    const cleanup = (): void => {
      signal.removeEventListener('abort', handleAbort);
    };
    if (signal.aborted) {
      handleAbort();
      return;
    }
    signal.addEventListener('abort', handleAbort, { once: true });
    promise.then(
      (value) => {
        cleanup();
        resolve(value);
      },
      (error: unknown) => {
        cleanup();
        reject(error);
      }
    );
  });

if (!layoutTemplate) {
  throw new Error('Layout template "#single-spa-layout" não encontrado no index.html');
}

if (
  !embedded &&
  new URLSearchParams(window.location.search).has('kobaFrame')
) {
  history.replaceState(history.state, '', stripTopLevelFrameParams());
}

const bindShellNavigation = (
  captureNavigationOrigin: (origin: HTMLAnchorElement) => void,
  contextRoute?: ContextRouteController
): void => {
  document.body.addEventListener('click', (event) => {
    const navigationAnchor = (event.target as HTMLElement).closest<HTMLAnchorElement>('a[data-koba-nav]');
    if (!navigationAnchor) {
      return;
    }
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      navigationAnchor.hasAttribute('download') ||
      (navigationAnchor.target && navigationAnchor.target !== '_self')
    ) {
      return;
    }
    event.preventDefault();
    captureNavigationOrigin(navigationAnchor);
    flushPendingUrlWrites();
    if (navigationAnchor.hasAttribute('data-koba-context-open')) {
      contextRoute?.open(navigationAnchor);
      return;
    }
    if (navigationAnchor.hasAttribute('data-koba-context-return')) {
      const destination = contextRoute?.getReturnUrl() ?? '/';
      if (!promoteEmbeddedNavigation(destination)) {
        navigateToUrl(destination);
      }
      return;
    }
    const destination = withGlobalUrlState(
      navigationAnchor.dataset.kobaBaseHref ??
        navigationAnchor.getAttribute('href') ??
        '/'
    );
    if (!promoteEmbeddedNavigation(destination)) {
      navigateToUrl(destination);
    }
  });
  const scheduleHrefSync = (): void => {
    window.queueMicrotask(() => syncGlobalNavigationHrefs());
  };
  window.addEventListener(KOBA_ENVIRONMENT_STATE_EVENT, scheduleHrefSync);
  window.addEventListener(COMPARE_STATE_EVENT, scheduleHrefSync);
  syncGlobalNavigationHrefs();
};

const bootstrap = async (): Promise<void> => {
  const initialSnapshot = await initializeEmbeddedFrame();
  if (!embedded) {
    contextRouteController = createContextRouteController();
  }
  initializeEnvironmentState(initialSnapshot?.snapshot.environment);
  const bootstrapLifecycle = new AbortController();
  const initialContextRoute = parseScenarioRoute(
    new URL(contextRouteController?.effectiveLocation().href ?? window.location.href)
  );
  const manifestPromise = fetchKobaManifest();
  let validationContextCoordinator: ValidationContextCoordinator | undefined;
  let scenarioController: ScenarioRouteController | undefined;
  let activeEnvironmentCommit: AbortController | undefined;
  let disposeEnvironmentController: (() => void) | undefined;
  const scenarioSettlementTracker = embedded
    ? createScenarioFrameSettlementTracker()
    : undefined;
  const handlePageHide = (event: PageTransitionEvent): void => {
    if (event.persisted) {
      return;
    }
    bootstrapLifecycle.abort();
    activeEnvironmentCommit?.abort();
    scenarioSettlementTracker?.dispose();
    scenarioController?.dispose();
    validationContextCoordinator?.dispose();
    contextRouteController?.dispose();
    viewportController?.dispose();
    disposeEnvironmentController?.();
    window.removeEventListener('pagehide', handlePageHide);
  };
  window.addEventListener('pagehide', handlePageHide);
  if (!embedded) {
    validationContextCoordinator = createValidationContextCoordinator({
      initialMode:
        contextRouteController?.isActive() ? 'page' : 'summary',
      environment: getEnvironmentPresenterPort(),
      createSourceController: async (signal) => {
        await waitForAbortable(manifestPromise, signal);
        return createDsSourceController({ signal });
      }
    });
    contextRouteController?.sync();
  }
  let manifest: Awaited<ReturnType<typeof fetchKobaManifest>>;
  try {
    manifest = await waitForAbortable(
      manifestPromise,
      bootstrapLifecycle.signal
    );
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      return;
    }
    throw error;
  }
  const catalog = manifest?.components ?? [];
  const scenarioCatalog = manifest
    ? compileScenarioCatalog(KOBA_SCENARIO_DEFINITIONS, manifest)
    : createUnavailableScenarioCatalog();

  const routes = constructRoutes(layoutTemplate, {
    loaders: {},
    props: {
      catalog,
      isCompare: true
    }
  });
  if (contextRouteController) {
    retainLayoutRoutesOnContext(
      routes,
      contextRouteController.effectiveLocation
    );
  }

  const constructedApplications = constructApplications({
    routes,
    loadApp: ({ name }) => import(/* @vite-ignore */ name)
  });
  const applications = constructedApplications.map((application) => {
    return {
      ...application,
      activeWhen: guardApplicationActivity(
        application.activeWhen,
        (location) =>
          shouldUseViewportFrame(
            contextRouteController?.effectiveLocation(location).pathname ??
              location.pathname
          )
      )
    };
  });

  const layoutEngine = constructLayoutEngine({ routes, applications });
  let activePath = window.location.pathname;
  const effectiveUrl = (): URL =>
    new URL(
      contextRouteController?.effectiveLocation().href ?? window.location.href
    );
  const routeIdentity = (): string => {
    const url = effectiveUrl();
    const route = parseScenarioRoute(url);
    return route.kind === 'detail' || route.kind === 'unknown'
      ? `${url.pathname}?runtime=${route.runtime}`
      : url.pathname;
  };
  let activeRouteIdentity = routeIdentity();
  let firstViewportSync = true;

  const syncShellScreens = (): void => {
    const nextPath = window.location.pathname;
    const pathnameChanged = nextPath !== activePath;
    const nextRouteIdentity = routeIdentity();
    const routeChanged = nextRouteIdentity !== activeRouteIdentity;
    const contextRoute = contextRouteController?.sync();
    syncActiveNavigationLink();
    syncDocumentTitle();
    void validationContextCoordinator?.sync(
      contextRoute?.active ? 'page' : 'summary'
    );
    if (contextRoute?.active) {
      // A rota validada continua montada, mas o router fica oculto e inert.
      // O navegador não redimensiona um browsing context sem caixa de layout;
      // por isso o snapshot do frame é aplicado somente após o retorno.
      activePath = nextPath;
      activeRouteIdentity = nextRouteIdentity;
      syncGlobalNavigationHrefs();
      return;
    }
    syncEnvironmentContext(catalog);
    const currentScenarioRoute = parseScenarioRoute(
      effectiveUrl()
    );
    const initialScenarioFocus =
      firstViewportSync &&
      (currentScenarioRoute.kind === 'detail' ||
        currentScenarioRoute.kind === 'unknown');
    const framed =
      viewportController?.sync({
        routeChanged,
        focusContent:
          !contextRoute?.exited &&
          (pathnameChanged || initialScenarioFocus)
      }) ?? false;
    if (viewportController) {
      firstViewportSync = false;
    }
    if (framed) {
      suspendCompareScreen();
      suspendWcScreen();
    } else {
      syncCompareScreen(catalog);
      syncInventoryScreen(catalog, inventorySnapshot);
      syncWcScreen(catalog);
    }
    syncGlobalNavigationHrefs();
    if (
      pathnameChanged &&
      !(contextRoute?.exited && contextRoute.returned) &&
      !framed &&
      !embedded &&
      parseScenarioRoute(effectiveUrl()).kind === 'outside'
    ) {
      activePath = nextPath;
      activeRouteIdentity = nextRouteIdentity;
      window.requestAnimationFrame(focusRouteHeading);
    } else {
      activePath = nextPath;
      activeRouteIdentity = nextRouteIdentity;
    }
  };

  const applyEmbeddedSnapshot = async (
    envelope: EmbeddedViewportSnapshot
  ): Promise<void> => {
    const { revision: frameRevision, snapshot } = envelope;
    activeEnvironmentCommit?.abort();
    const controller = new AbortController();
    activeEnvironmentCommit = controller;
    const route = parseScenarioRoute(effectiveUrl());
    const scenarioSnapshot =
      route.kind === 'detail' || route.kind === 'unknown';
    if (scenarioSnapshot) {
      scenarioSettlementTracker?.arm(frameRevision);
      applyEnvironmentStateFromParent(snapshot.environment);
      await triggerAppChange();
      if (controller.signal.aborted) {
        return;
      }
      syncShellScreens();
      if (controller.signal.aborted) {
        return;
      }
      applyEnvironmentStateFromParent(snapshot.environment);
      commitScenarioEnvironmentFromParent();
      const execution = ensureScenarioController()?.getCurrentExecution();
      if (!execution || !scenarioSettlementTracker) {
        throw new Error(
          'O cenário do snapshot não produziu uma execução correlacionável.'
        );
      }
      scenarioSettlementTracker.observeExecution(execution);
      await scenarioSettlementTracker.wait(frameRevision);
      if (controller.signal.aborted) {
        return;
      }
      if (activeEnvironmentCommit === controller) {
        activeEnvironmentCommit = undefined;
      }
      return;
    }
    const committed = waitForRuntimeEnvironmentCommit(
      snapshot.environment.locale,
      validationRuntimesForPath(
        effectiveUrl().pathname,
        catalog,
        snapshot.environment
      ),
      5_000,
      controller.signal
    );
    applyEnvironmentStateFromParent(snapshot.environment);
    await triggerAppChange();
    if (controller.signal.aborted) {
      return;
    }
    syncShellScreens();
    // O primeiro evento pode anteceder o listener de uma runtime que acabou de
    // montar. A reaplicação após o sync é idempotente e garante que
    // todas as runtimes tenham a oportunidade de confirmar o mesmo snapshot.
    applyEnvironmentStateFromParent(snapshot.environment);
    await committed;
    if (activeEnvironmentCommit === controller) {
      activeEnvironmentCommit = undefined;
    }
  };

  const ensureScenarioController = (): ScenarioRouteController | undefined => {
    if (scenarioController) {
      return scenarioController;
    }
    const main = document.getElementById('koba-main-content');
    if (!(main instanceof HTMLElement)) {
      return undefined;
    }
    scenarioController = createScenarioRouteController({
      catalog: scenarioCatalog,
      main,
      getEnvironmentState: getCurrentEnvironmentState,
      navigate: navigateToUrl,
      replaceUrl: (href) => {
        history.replaceState(history.state, '', href);
      },
      announceEnvironmentStatus,
      setEnvironmentContext: setScenarioEnvironmentContext,
      sessionId:
        globalThis.crypto?.randomUUID?.() ??
        `koba-scenario-${Date.now().toString(36)}`,
      embedded,
      isFramedParent: () => !embedded && shouldUseViewportFrame(),
      prepareFramedEnvironmentCommit: (environment, announcement) => {
        viewportController?.prepareScenarioEnvironmentCommit(
          environment,
          announcement
        );
      },
      onExecutionBegin: (execution) => {
        const route = parseScenarioRoute(effectiveUrl());
        if (
          (route.kind === 'detail' || route.kind === 'unknown') &&
          route.scenarioKey === execution.scenarioKey &&
          route.runtime === execution.runtime
        ) {
          scenarioSettlementTracker?.observeExecution(execution);
        }
      },
      requestEmbeddedRuntimeChange: postEmbeddedScenarioRuntimeRequest
    });
    return scenarioController;
  };
  const routeCause = (event: Event): ScenarioRouteCause => {
    const originalEvent = (
      event as CustomEvent<{
        readonly originalEvent?: PopStateEvent & {
          readonly singleSpaTrigger?: string;
        };
      }>
    ).detail?.originalEvent;
    if (!originalEvent) {
      return 'initial';
    }
    return originalEvent.type === 'popstate' &&
      originalEvent.singleSpaTrigger === undefined
      ? 'popstate'
      : 'navigation';
  };

  bindShellNavigation(
    (origin) => {
      ensureScenarioController()?.captureNavigationOrigin(origin);
    },
    contextRouteController
  );
  disposeEnvironmentController = mountEnvironmentController(catalog, {
    renderBar: false
  });
  applications.forEach(registerApplication);
  createScenarioRuntimeApplications(
    scenarioCatalog,
    (runtime, location) => scenarioController?.getRequest(runtime, location),
    {
      isBlocked: (location) => shouldUseViewportFrame(location.pathname)
    }
  )
    .map((application) => {
      if (!contextRouteController) {
        return application;
      }
      return {
        ...application,
        activeWhen: retainActivityOnContext(
          application.activeWhen,
          contextRouteController.effectiveLocation
        ),
        customProps: (applicationName: string, location: Location) =>
          application.customProps(
            applicationName,
            contextRouteController!.effectiveLocation(location)
          )
      };
    })
    .forEach(registerApplication);
  layoutEngine.activate();
  window.addEventListener('single-spa:before-routing-event', (event) => {
    if (contextRouteController?.isActive()) {
      return;
    }
    ensureScenarioController()?.stage(
      effectiveUrl(),
      routeCause(event)
    );
  });
  window.addEventListener('single-spa:before-mount-routing-event', () => {
    if (contextRouteController?.isActive()) {
      return;
    }
    ensureScenarioController()?.commit();
  });
  window.addEventListener('single-spa:routing-event', syncShellScreens);
  window.addEventListener(KOBA_ENVIRONMENT_STATE_EVENT, syncShellScreens);
  const initialRoute = parseScenarioRoute(effectiveUrl());
  if (
    embedded &&
    initialSnapshot &&
    (initialRoute.kind === 'detail' || initialRoute.kind === 'unknown')
  ) {
    scenarioSettlementTracker?.arm(initialSnapshot.revision);
  }
  start({ urlRerouteOnly: true });
  if (!embedded) {
    viewportController = mountViewportController(catalog, scenarioCatalog);
  }
  syncShellScreens();
  if (embedded) {
    await triggerAppChange();
    syncShellScreens();
    if (initialSnapshot) {
      try {
        await applyEmbeddedSnapshot(initialSnapshot);
      } catch {
        return;
      }
    }
    markEmbeddedFrameBootstrapped();
    setEmbeddedSnapshotHandler(applyEmbeddedSnapshot);
  }
};

void bootstrap();
