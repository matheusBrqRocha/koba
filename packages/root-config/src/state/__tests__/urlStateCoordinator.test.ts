import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cancelUrlParamWrite,
  flushPendingUrlWrites,
  resetUrlStateCoordinatorForTests,
  scheduleUrlParamWrite,
  syncGlobalNavigationHrefs,
  withGlobalUrlState
} from '../urlStateCoordinator';
import { withContextReturnUrl } from '../../context/contextRouteController';

describe('urlStateCoordinator', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    history.replaceState({ preserved: true }, '', '/compare/button?external=1#events');
  });

  afterEach(() => {
    resetUrlStateCoordinatorForTests();
    vi.useRealTimers();
    history.replaceState(null, '', '/');
  });

  it('preserva pathname, query externa, hash e history.state', () => {
    const replaceState = vi.spyOn(history, 'replaceState');
    scheduleUrlParamWrite('env', '{"version":1}', 0);

    expect(window.location.pathname).toBe('/compare/button');
    expect(window.location.search).toContain('external=1');
    expect(window.location.search).toContain('env=');
    expect(window.location.hash).toBe('#events');
    expect(replaceState).toHaveBeenLastCalledWith(
      { preserved: true },
      '',
      expect.stringContaining('#events')
    );
  });

  it('mescla atomicamente a escrita imediata de env com state pendente', () => {
    scheduleUrlParamWrite('state', '{"componentKey":"button"}', 250);
    scheduleUrlParamWrite('env', '{"theme":"dark"}', 0);

    const params = new URLSearchParams(window.location.search);
    expect(params.get('state')).toBe('{"componentKey":"button"}');
    expect(params.get('env')).toBe('{"theme":"dark"}');
    vi.advanceTimersByTime(250);
    expect(new URLSearchParams(window.location.search).get('external')).toBe('1');
  });

  it('cancela somente a chave solicitada', () => {
    scheduleUrlParamWrite('state', 'props', 250);
    scheduleUrlParamWrite('env', 'environment', 250);
    cancelUrlParamWrite('state');
    vi.advanceTimersByTime(250);

    const params = new URLSearchParams(window.location.search);
    expect(params.get('state')).toBeNull();
    expect(params.get('env')).toBe('environment');
  });

  it('preserva env e parâmetros globais ao navegar, mas descarta state de outra rota', () => {
    const href = withGlobalUrlState(
      '/angular/button',
      'http://localhost/compare/button?state=props&env=environment&qa=regression#events'
    );

    expect(href).toBe('/angular/button?env=environment&qa=regression');
  });

  it('mantém state em links para a mesma rota', () => {
    const href = withGlobalUrlState(
      '/compare/button#events',
      'http://localhost/compare/button?state=props&env=environment'
    );
    expect(href).toBe('/compare/button?state=props&env=environment#events');
  });

  it('materializa o ambiente nos hrefs para copiar ou abrir em nova aba', () => {
    history.replaceState(
      null,
      '',
      '/compare/button?state=props&env=environment&qa=regression'
    );
    document.body.innerHTML = `
      <a href="/inventory" data-koba-nav>Inventário</a>
      <a href="/compare/button#events" data-koba-nav>Eventos</a>`;

    syncGlobalNavigationHrefs();

    expect(
      document.querySelector<HTMLAnchorElement>('a')?.getAttribute('href')
    ).toBe('/inventory?env=environment&qa=regression');
    expect(
      document.querySelectorAll<HTMLAnchorElement>('a')[1]?.getAttribute('href')
    ).toBe('/compare/button?state=props&env=environment&qa=regression#events');
  });

  it('recalcula link da mesma rota a partir do base href após flush pendente', () => {
    history.replaceState(null, '', '/compare/button?state=old&env=environment');
    document.body.innerHTML =
      '<a href="/compare/button#events" data-koba-nav>Eventos</a>';
    syncGlobalNavigationHrefs();
    const anchor = document.querySelector<HTMLAnchorElement>('a')!;
    expect(anchor.getAttribute('href')).toContain('state=old');

    scheduleUrlParamWrite('state', 'new', 250);
    flushPendingUrlWrites();
    const destination = withGlobalUrlState(anchor.dataset.kobaBaseHref!);

    expect(destination).toContain('state=new');
    expect(destination).not.toContain('state=old');
  });

  it('mantém runtime somente no detalhe de cenário e usa WC como default de novos links', () => {
    expect(
      withGlobalUrlState(
        '/inventory',
        'http://localhost/scenarios/card-action-smoke?runtime=react&env=environment'
      )
    ).toBe('/inventory?env=environment');
    expect(
      withGlobalUrlState(
        '/scenarios/card-action-smoke',
        'http://localhost/compare/button?runtime=angular&env=environment'
      )
    ).toBe('/scenarios/card-action-smoke?env=environment&runtime=wc');
    expect(
      withGlobalUrlState(
        '/scenarios/card-action-smoke?runtime=angular',
        'http://localhost/wc/button?env=environment'
      )
    ).toBe(
      '/scenarios/card-action-smoke?runtime=angular&env=environment'
    );
  });

  it('escreve parâmetros globais no retorno sem poluir /context', () => {
    history.replaceState(
      withContextReturnUrl(
        { preserved: true },
        '/compare/button?external=1#events'
      ),
      '',
      '/context'
    );

    scheduleUrlParamWrite('env', 'environment', 0);

    expect(window.location.pathname).toBe('/context');
    expect(window.location.search).toBe('');
    expect(history.state.preserved).toBe(true);
    expect(history.state.kobaContext.returnUrl).toBe(
      '/compare/button?external=1&env=environment#events'
    );
  });

  it('mantém o acesso a /context estável e materializa o retorno atualizado', () => {
    history.replaceState(
      withContextReturnUrl({}, '/scenarios/card-action-smoke?runtime=wc&env=current'),
      '',
      '/context'
    );
    document.body.innerHTML = `
      <a href="/context?env=old" data-koba-nav data-koba-context-open>Ambiente e origem</a>
      <a href="/" data-koba-nav data-koba-context-return>Voltar</a>
      <a href="/inventory" data-koba-nav>Inventário</a>`;

    syncGlobalNavigationHrefs();

    const links = document.querySelectorAll<HTMLAnchorElement>('a');
    expect(links[0].getAttribute('href')).toBe('/context');
    expect(links[1].getAttribute('href')).toBe(
      '/scenarios/card-action-smoke?runtime=wc&env=current'
    );
    expect(links[2].getAttribute('href')).toBe('/inventory?env=current');
  });
});
