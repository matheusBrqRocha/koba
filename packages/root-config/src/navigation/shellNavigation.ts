const matchesRouteSegment = (pathname: string, routePath: string): boolean =>
  pathname === routePath || pathname.startsWith(`${routePath}/`);

const revealNavigationLink = (link: HTMLAnchorElement): void => {
  const navigation = link.closest<HTMLElement>('.koba-header__nav');
  if (!navigation || navigation.scrollWidth <= navigation.clientWidth) {
    return;
  }
  const navigationRect = navigation.getBoundingClientRect();
  const linkRect = link.getBoundingClientRect();
  if (
    linkRect.left >= navigationRect.left &&
    linkRect.right <= navigationRect.right
  ) {
    return;
  }
  const centered =
    navigation.scrollLeft +
    (linkRect.left - navigationRect.left) +
    (linkRect.right - linkRect.left) / 2 -
    navigation.clientWidth / 2;
  const left = Math.min(
    Math.max(0, centered),
    navigation.scrollWidth - navigation.clientWidth
  );
  navigation.scrollTo({ left, behavior: 'auto' });
};

export const syncActiveNavigationLink = (pathname: string = window.location.pathname): void => {
  document.querySelectorAll<HTMLAnchorElement>('a[data-koba-route]').forEach((link) => {
    const routePath = `/${link.dataset.kobaRoute}`;
    const isCurrent = matchesRouteSegment(pathname, routePath);
    link.classList.toggle('koba-header__link--active', isCurrent);
    if (isCurrent) {
      link.setAttribute('aria-current', 'page');
      revealNavigationLink(link);
    } else {
      link.removeAttribute('aria-current');
    }
  });
};

const ROUTE_TITLES: ReadonlyArray<readonly [prefix: string, title: string]> = [
  ['/context', 'Configurações de validação · Koba'],
  ['/scenarios', 'Cenários de integração · Koba'],
  ['/inventory', 'Inventário de componentes · Koba'],
  ['/compare', 'Comparar componentes · Koba'],
  ['/wc', 'Web Components puros · Koba'],
  ['/angular', 'Angular · Koba'],
  ['/react', 'React · Koba']
];

export const syncDocumentTitle = (pathname: string = window.location.pathname): void => {
  if (matchesRouteSegment(pathname, '/scenarios')) {
    if (document.querySelector('[data-scenario-manifest-unavailable]')) {
      document.title = 'Cenários indisponíveis · Koba';
      return;
    }
    if (document.querySelector('[data-scenario-unknown]')) {
      document.title = 'Cenário não encontrado · Koba';
      return;
    }
    const detailTitle = document.querySelector<HTMLElement>(
      '[data-scenario-detail] h1'
    )?.textContent?.trim();
    if (detailTitle) {
      document.title = `${detailTitle} · Cenário · Koba`;
      return;
    }
  }
  document.title =
    ROUTE_TITLES.find(([prefix]) => matchesRouteSegment(pathname, prefix))?.[1] ??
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
