import { registerApplication, start, navigateToUrl } from 'single-spa';
import { constructApplications, constructLayoutEngine, constructRoutes } from 'single-spa-layout';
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
    event.preventDefault();
    navigateToUrl(navigationAnchor.getAttribute('href') ?? '/');
  });
};

const bootstrap = async (): Promise<void> => {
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
    syncCompareScreen(catalog);
    syncInventoryScreen(catalog, inventorySnapshot);
    syncWcScreen(catalog);
    if (routeChanged) {
      activePath = nextPath;
      window.requestAnimationFrame(focusRouteHeading);
    }
  };

  bindShellNavigation();
  window.addEventListener('single-spa:routing-event', syncShellScreens);

  applications.forEach(registerApplication);
  layoutEngine.activate();
  start({ urlRerouteOnly: true });
  syncShellScreens();
  void mountDsSourceBar({ manifestSummary: manifest?.summary });
};

void bootstrap();
