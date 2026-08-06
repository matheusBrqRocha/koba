import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  contextReturnUrlFromState,
  createContextRouteController,
  projectContextLocation,
  retainActivityOnContext,
  retainLayoutRoutesOnContext,
  sanitizeContextReturnUrl,
  withContextReturnUrl
} from '../contextRouteController';

describe('contextRouteController', () => {
  beforeEach(() => {
    history.replaceState({}, '', '/scenarios/card-action-smoke?runtime=wc#evidence');
    document.body.innerHTML = `
      <a class="koba-skip-link" href="#koba-main-content">Pular</a>
      <section id="koba-validation-context">
        <a id="koba-context-open" href="/context" data-koba-context-open>Ambiente e origem</a>
        <a id="koba-context-review-source" href="/context" data-koba-context-open>Revisar origem</a>
      </section>
      <div id="koba-router-slot"><main id="koba-main-content"><h1>Validação</h1></main></div>
      <main id="koba-context-main" hidden inert>
        <a href="/" data-koba-context-return>Voltar</a>
        <h1 tabindex="-1">Configurações de validação</h1>
      </main>`;
  });

  it('aceita somente retorno interno e fora da própria rota de contexto', () => {
    expect(sanitizeContextReturnUrl('/wc/button?env=x#preview')).toBe(
      '/wc/button?env=x#preview'
    );
    expect(sanitizeContextReturnUrl('https://malicious.example/wc')).toBe('/');
    expect(sanitizeContextReturnUrl('/context')).toBe('/');
    expect(sanitizeContextReturnUrl('/context/details')).toBe('/');
    expect(sanitizeContextReturnUrl('/unsupported')).toBe('/');
    expect(sanitizeContextReturnUrl('')).toBe('/');
  });

  it('mescla um estado versionado sem apagar dados de outros owners', () => {
    const state = withContextReturnUrl(
      withContextReturnUrl(
        { existing: 42 },
        '/compare/button',
        window.location.origin,
        'opener',
        [12, 480]
      ),
      '/compare/button?env=abc',
      window.location.origin
    );

    expect(state.existing).toBe(42);
    expect(contextReturnUrlFromState(state)).toBe('/compare/button?env=abc');
    expect(state.kobaContext).toEqual({
      version: 1,
      returnUrl: '/compare/button?env=abc',
      openerId: 'opener',
      scrollX: 12,
      scrollY: 480
    });
  });

  it('projeta /context como a location de retorno e mantém outras locations intactas', () => {
    history.replaceState(
      withContextReturnUrl({}, '/scenarios/card-action-smoke?runtime=react#events'),
      '',
      '/context'
    );

    const projected = projectContextLocation(window.location, history.state);
    expect(projected.pathname).toBe('/scenarios/card-action-smoke');
    expect(projected.search).toBe('?runtime=react');
    expect(projected.hash).toBe('#events');
    expect(projected.href).toBe(
      `${window.location.origin}/scenarios/card-action-smoke?runtime=react#events`
    );

    history.replaceState({}, '', '/wc');
    expect(projectContextLocation(window.location, history.state)).toBe(
      window.location
    );
  });

  it('aplica a location efetiva a activities isoladas e à árvore do layout', () => {
    history.replaceState(withContextReturnUrl({}, '/react/button'), '', '/context');
    const effective = (location: Location): Location =>
      projectContextLocation(location, history.state);
    const react = vi.fn((location: Location) =>
      location.pathname.startsWith('/react')
    );
    const child = vi.fn((location: Location) =>
      location.pathname === '/react/button'
    );
    const config = {
      routes: [
        {
          type: 'route',
          activeWhen: react,
          routes: [{ type: 'route', activeWhen: child, routes: [] }]
        }
      ]
    };

    retainLayoutRoutesOnContext(config, effective);

    expect(config.routes[0].activeWhen?.(window.location)).toBe(true);
    expect(config.routes[0].routes[0].activeWhen?.(window.location)).toBe(true);
    expect(retainActivityOnContext(react, effective)(window.location)).toBe(true);
    expect(react).toHaveBeenCalledWith(
      expect.objectContaining({ pathname: '/react/button' })
    );
  });

  it('abre /context, alterna os outlets e restaura o foco no retorno', () => {
    const frames: FrameRequestCallback[] = [];
    const scrollTo = vi.fn();
    const controller = createContextRouteController({
      requestFrame: (callback) => {
        frames.push(callback);
        return frames.length;
      },
      readScroll: () => [12, 480],
      scrollTo
    });
    const opener = document.querySelector<HTMLAnchorElement>(
      '[data-koba-context-open]'
    )!;

    controller.open(opener);
    expect(window.location.pathname).toBe('/context');
    expect(controller.getReturnUrl()).toBe(
      '/scenarios/card-action-smoke?runtime=wc#evidence'
    );
    const entered = controller.sync();

    expect(entered).toMatchObject({ active: true, entered: true, exited: false });
    expect(document.getElementById('koba-router-slot')?.hasAttribute('hidden')).toBe(true);
    expect(document.getElementById('koba-router-slot')?.hasAttribute('inert')).toBe(true);
    expect(document.getElementById('koba-context-main')?.hasAttribute('hidden')).toBe(false);
    expect(document.getElementById('koba-validation-context')?.hasAttribute('hidden')).toBe(true);
    expect(document.querySelector('.koba-skip-link')?.getAttribute('href')).toBe(
      '#koba-context-main'
    );
    frames.shift()?.(0);
    expect(document.activeElement).toBe(
      document.querySelector('#koba-context-main h1')
    );

    history.pushState({}, '', '/scenarios/card-action-smoke?runtime=wc#evidence');
    const exited = controller.sync();
    expect(exited).toMatchObject({
      active: false,
      entered: false,
      exited: true,
      returned: true
    });
    expect(document.getElementById('koba-router-slot')?.hasAttribute('hidden')).toBe(false);
    expect(document.getElementById('koba-context-main')?.hasAttribute('hidden')).toBe(true);
    frames.shift()?.(0);
    expect(document.activeElement).toBe(opener);
    expect(scrollTo).toHaveBeenCalledWith(12, 480);
    controller.dispose();
  });

  it('materializa o retorno atualizado quando o navegador volta de /context', () => {
    const controller = createContextRouteController({ requestFrame: () => 1 });
    const opener = document.querySelector<HTMLAnchorElement>(
      '[data-koba-context-open]'
    )!;
    controller.open(opener);
    controller.sync();
    history.replaceState(
      withContextReturnUrl(
        history.state,
        '/scenarios/card-action-smoke?runtime=wc&env=updated'
      ),
      '',
      '/context'
    );
    controller.sync();

    history.replaceState({}, '', '/scenarios/card-action-smoke?runtime=wc');
    window.dispatchEvent(new PopStateEvent('popstate'));

    expect(window.location.href).toContain('env=updated');
    expect(controller.sync().returned).toBe(true);
    controller.dispose();
  });

  it('restaura o foco no acesso específico que abriu a tela', () => {
    const frames: FrameRequestCallback[] = [];
    const controller = createContextRouteController({
      requestFrame: (callback) => {
        frames.push(callback);
        return frames.length;
      }
    });
    const opener = document.getElementById(
      'koba-context-review-source'
    ) as HTMLAnchorElement;

    controller.open(opener);
    controller.sync();
    frames.shift()?.(0);
    history.pushState(
      {},
      '',
      '/scenarios/card-action-smoke?runtime=wc#evidence'
    );
    controller.sync();
    frames.shift()?.(0);

    expect(document.activeElement).toBe(opener);
    controller.dispose();
  });

  it('não restaura o opener ao sair para outra rota', () => {
    const frames: FrameRequestCallback[] = [];
    const controller = createContextRouteController({
      requestFrame: (callback) => {
        frames.push(callback);
        return frames.length;
      }
    });
    const opener = document.querySelector<HTMLAnchorElement>(
      '[data-koba-context-open]'
    )!;
    controller.open(opener);
    controller.sync();
    frames.shift()?.(0);

    history.pushState({}, '', '/inventory');
    expect(controller.sync()).toMatchObject({
      exited: true,
      returned: false
    });
    expect(frames).toHaveLength(0);
    expect(document.activeElement).not.toBe(opener);
    controller.dispose();
  });

  it('usa / como retorno em um deep link direto', () => {
    history.replaceState({}, '', '/context');
    const controller = createContextRouteController({
      requestFrame: () => 1
    });

    expect(controller.getReturnUrl()).toBe('/');
    expect(controller.effectiveLocation().pathname).toBe('/');
    expect(controller.sync().returnUrl).toBe('/');
    expect(
      document
        .querySelector('[data-koba-context-return]')
        ?.getAttribute('href')
    ).toBe('/');
    controller.dispose();
  });
});
