import { registerApplication, start, navigateToUrl } from 'single-spa';
import { constructApplications, constructLayoutEngine, constructRoutes } from 'single-spa-layout';
import { fetchCatalog } from './catalog/fetchCatalog';
import { syncCompareScreen } from './compare/compareScreen';
import { mountDsStatusBanner } from './status/dsStatusBanner';
import './styles/global';

const layoutTemplate = document.querySelector<HTMLTemplateElement>('#single-spa-layout');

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

const syncActiveNavigationLink = (): void => {
  const currentPath = window.location.pathname;
  document.querySelectorAll<HTMLAnchorElement>('a[data-koba-route]').forEach((link) => {
    const routePath = `/${link.dataset.kobaRoute}`;
    link.classList.toggle('koba-header__link--active', currentPath.startsWith(routePath));
  });
};

const bootstrap = async (): Promise<void> => {
  const catalog = await fetchCatalog();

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

  const syncShellScreens = (): void => {
    syncActiveNavigationLink();
    syncCompareScreen(catalog);
  };

  bindShellNavigation();
  window.addEventListener('single-spa:routing-event', syncShellScreens);

  applications.forEach(registerApplication);
  layoutEngine.activate();
  start({ urlRerouteOnly: true });
  syncShellScreens();
  void mountDsStatusBanner();
};

void bootstrap();
