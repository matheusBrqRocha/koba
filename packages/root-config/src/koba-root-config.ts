import { registerApplication, start, navigateToUrl } from 'single-spa';
import { constructApplications, constructLayoutEngine, constructRoutes } from 'single-spa-layout';
import {
  COMPARE_STATE_EVENT,
  KOBA_ENVIRONMENT_STATE_EVENT
} from '@koba/contract';
import { fetchKobaManifest } from './catalog/fetchCatalog';
import { syncCompareScreen } from './compare/compareScreen';
import sampleInventorySnapshot from './inventory/sample-web-inventory.generated.json';
import { syncInventoryScreen } from './inventory/inventoryScreen';
import type { SampleInventorySnapshot } from './inventory/types';
import {
  focusRouteHeading,
  syncActiveNavigationLink,
  syncDocumentTitle
} from './navigation/shellNavigation';
import { mountDsSourceBar } from './status/dsSourceBar';
import { syncWcScreen } from './wc/wcScreen';
import {
  initializeEnvironmentState,
  mountEnvironmentController,
  syncEnvironmentContext
} from './environment/environmentController';
import {
  flushPendingUrlWrites,
  syncGlobalNavigationHrefs,
  withGlobalUrlState
} from './state/urlStateCoordinator';
import './styles/global';

const layoutTemplate = document.querySelector<HTMLTemplateElement>('#single-spa-layout');
const inventorySnapshot = sampleInventorySnapshot as unknown as SampleInventorySnapshot;

if (!layoutTemplate) {
  throw new Error('Layout template "#single-spa-layout" não encontrado no index.html');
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
    navigateToUrl(
      withGlobalUrlState(
        navigationAnchor.dataset.kobaBaseHref ??
          navigationAnchor.getAttribute('href') ??
          '/'
      )
    );
  });
  const scheduleHrefSync = (): void => {
    window.queueMicrotask(() => syncGlobalNavigationHrefs());
  };
  window.addEventListener(KOBA_ENVIRONMENT_STATE_EVENT, scheduleHrefSync);
  window.addEventListener(COMPARE_STATE_EVENT, scheduleHrefSync);
  syncGlobalNavigationHrefs();
};

const bootstrap = async (): Promise<void> => {
  initializeEnvironmentState();
  const manifest = await fetchKobaManifest();
  const catalog = manifest?.components ?? [];

  const routes = constructRoutes(layoutTemplate, {
    loaders: {},
    props: {
      catalog,
      isCompare: true
    }
  });

  const applications = constructApplications({
    routes,
    loadApp: ({ name }) => import(/* @vite-ignore */ name)
  });

  const layoutEngine = constructLayoutEngine({ routes, applications });
  let activePath = window.location.pathname;

  const syncShellScreens = (): void => {
    const nextPath = window.location.pathname;
    const routeChanged = nextPath !== activePath;
    syncActiveNavigationLink();
    syncDocumentTitle();
    syncEnvironmentContext(catalog);
    syncCompareScreen(catalog);
    syncInventoryScreen(catalog, inventorySnapshot);
    syncWcScreen(catalog);
    syncGlobalNavigationHrefs();
    if (routeChanged) {
      activePath = nextPath;
      window.requestAnimationFrame(focusRouteHeading);
    }
  };

  bindShellNavigation();
  mountEnvironmentController(catalog);
  window.addEventListener('single-spa:routing-event', syncShellScreens);

  applications.forEach(registerApplication);
  layoutEngine.activate();
  start({ urlRerouteOnly: true });
  syncShellScreens();
  void mountDsSourceBar({ manifestSummary: manifest?.summary });
};

void bootstrap();
