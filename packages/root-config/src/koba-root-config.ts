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
import { mountDsSourceBar } from './status/dsSourceBar';
import { suspendWcScreen, syncWcScreen } from './wc/wcScreen';
import {
  applyEnvironmentStateFromParent,
  initializeEnvironmentState,
  mountEnvironmentController,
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
  promoteEmbeddedNavigation,
  setEmbeddedSnapshotHandler
} from './viewport/embeddedFrame';
import {
  mountViewportController,
  shouldUseViewportFrame,
  type MountedViewportController
} from './viewport/viewportController';
import { stripTopLevelFrameParams } from './viewport/frameProtocol';
import { guardApplicationActivity } from './viewport/applicationActivity';
import './styles/global';

const layoutTemplate = document.querySelector<HTMLTemplateElement>('#single-spa-layout');
const inventorySnapshot = sampleInventorySnapshot as unknown as SampleInventorySnapshot;
const embedded = isEmbeddedKobaFrame();
let viewportController: MountedViewportController | undefined;

if (!layoutTemplate) {
  throw new Error('Layout template "#single-spa-layout" não encontrado no index.html');
}

if (
  !embedded &&
  new URLSearchParams(window.location.search).has('kobaFrame')
) {
  history.replaceState(history.state, '', stripTopLevelFrameParams());
}

const bindShellNavigation = (): void => {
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
    flushPendingUrlWrites();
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
  initializeEnvironmentState(initialSnapshot?.environment);
  const manifest = await fetchKobaManifest();
  const catalog = manifest?.components ?? [];

  const routes = constructRoutes(layoutTemplate, {
    loaders: {},
    props: {
      catalog,
      isCompare: true
    }
  });

  const constructedApplications = constructApplications({
    routes,
    loadApp: ({ name }) => import(/* @vite-ignore */ name)
  });
  const applications = constructedApplications.map((application) => {
    return {
      ...application,
      activeWhen: guardApplicationActivity(
        application.activeWhen,
        (location) => shouldUseViewportFrame(location.pathname)
      )
    };
  });

  const layoutEngine = constructLayoutEngine({ routes, applications });
  let activePath = window.location.pathname;
  let activeEnvironmentCommit: AbortController | undefined;

  const syncShellScreens = (): void => {
    const nextPath = window.location.pathname;
    const routeChanged = nextPath !== activePath;
    syncActiveNavigationLink();
    syncDocumentTitle();
    syncEnvironmentContext(catalog);
    const framed =
      viewportController?.sync({ routeChanged }) ?? false;
    if (framed) {
      suspendCompareScreen();
      suspendWcScreen();
    } else {
      syncCompareScreen(catalog);
      syncInventoryScreen(catalog, inventorySnapshot);
      syncWcScreen(catalog);
    }
    syncGlobalNavigationHrefs();
    if (routeChanged && !framed && !embedded) {
      activePath = nextPath;
      window.requestAnimationFrame(focusRouteHeading);
    } else {
      activePath = nextPath;
    }
  };

  const applyEmbeddedSnapshot = async (
    snapshot: NonNullable<typeof initialSnapshot>
  ): Promise<void> => {
    activeEnvironmentCommit?.abort();
    const controller = new AbortController();
    activeEnvironmentCommit = controller;
    const committed = waitForRuntimeEnvironmentCommit(
      snapshot.environment.locale,
      validationRuntimesForPath(
        window.location.pathname,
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

  bindShellNavigation();
  mountEnvironmentController(catalog, { renderBar: !embedded });
  window.addEventListener('single-spa:routing-event', syncShellScreens);
  window.addEventListener(KOBA_ENVIRONMENT_STATE_EVENT, syncShellScreens);

  applications.forEach(registerApplication);
  layoutEngine.activate();
  start({ urlRerouteOnly: true });
  if (!embedded) {
    viewportController = mountViewportController(catalog);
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
  if (!embedded) {
    void mountDsSourceBar({ manifestSummary: manifest?.summary });
  }
};

void bootstrap();
