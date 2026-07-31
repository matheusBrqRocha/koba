export const syncActiveNavigationLink = (pathname: string = window.location.pathname): void => {
  document.querySelectorAll<HTMLAnchorElement>('a[data-koba-route]').forEach((link) => {
    const routePath = `/${link.dataset.kobaRoute}`;
    const isCurrent = pathname.startsWith(routePath);
    link.classList.toggle('koba-header__link--active', isCurrent);
    if (isCurrent) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  });
};

const ROUTE_TITLES: ReadonlyArray<readonly [prefix: string, title: string]> = [
  ['/inventory', 'Inventário de componentes · Koba'],
  ['/compare', 'Comparar componentes · Koba'],
  ['/wc', 'Web Components puros · Koba'],
  ['/angular', 'Angular · Koba'],
  ['/react', 'React · Koba']
];

export const syncDocumentTitle = (pathname: string = window.location.pathname): void => {
  document.title =
    ROUTE_TITLES.find(([prefix]) => pathname.startsWith(prefix))?.[1] ??
    'Koba · Playground do Design System Tangerina';
};

export const focusRouteHeading = (): void => {
  const heading = Array.from(
    document.querySelectorAll<HTMLElement>('main h1, main h2')
  ).find(
    (candidate) =>
      !candidate.closest('[hidden],[inert],[aria-hidden="true"]')
  );
  if (!heading) {
    return;
  }
  heading.tabIndex = -1;
  heading.focus();
};
