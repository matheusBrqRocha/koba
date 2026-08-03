import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  KOBA_SCENARIO_EXECUTION_REQUEST_EVENT,
  KOBA_SCENARIO_SETTLED_EVENT,
  defaultEnvironmentState,
  type EnvironmentState,
  type KobaRuntime,
  type KobaManifest,
  type ScenarioCompileResult,
  type ScenarioDiagnostic,
  type ScenarioExecutionContext,
  type ScenarioExecutionRequestDetail,
  type ScenarioSettledDetail
} from '@koba/contract';
import manifest from '../../../public/koba-manifest.json';
import {
  compileScenarioCatalog,
  type CompiledScenarioCatalog
} from '../scenarioCatalog';
import { createUnavailableScenarioCatalog } from '../scenarioCatalog';
import { KOBA_SCENARIO_DEFINITIONS } from '../definitions';
import { createScenarioRouteController } from '../scenarioRouteController';

const catalog = compileScenarioCatalog(
  KOBA_SCENARIO_DEFINITIONS,
  manifest as KobaManifest
);
const scenarioKey = catalog.entries[0]!.key;
const blockedDiagnostic: ScenarioDiagnostic = {
  severity: 'error',
  code: 'UNAVAILABLE_RUNTIME',
  path: 'root.children[0].componentKey',
  componentKey: 'card',
  message: 'Card indisponível no Angular deste artefato.'
};
const catalogWithBlockedAngular = (): CompiledScenarioCatalog => {
  const entry = catalog.entries[0]!;
  const blocked = {
    status: 'blocked',
    diagnostics: [blockedDiagnostic]
  } as const satisfies ScenarioCompileResult;
  return {
    ...catalog,
    entries: [
      {
        ...entry,
        runtimes: { ...entry.runtimes, angular: blocked },
        runtimeCoverage: {
          status: 'blocked' as const,
          total: 3,
          ready: 2,
          blocked: 1,
          readyRuntimes: ['wc', 'react'] as const,
          blockedRuntimes: ['angular'] as const
        }
      }
    ]
  };
};

const createFixture = (
  fixtureCatalog = catalog,
  {
    isFramedParent = () => false,
    prepareFramedEnvironmentCommit = vi.fn(),
    embedded = false,
    getEnvironmentState = defaultEnvironmentState,
    onExecutionBegin = vi.fn(),
    requestEmbeddedRuntimeChange = vi.fn(() => true)
  }: {
    readonly isFramedParent?: () => boolean;
    readonly prepareFramedEnvironmentCommit?: (
      environment: EnvironmentState,
      announcement: string
    ) => void;
    readonly embedded?: boolean;
    readonly getEnvironmentState?: () => EnvironmentState;
    readonly onExecutionBegin?: (
      execution: ScenarioExecutionRequestDetail | ScenarioExecutionContext
    ) => void;
    readonly requestEmbeddedRuntimeChange?: (
      scenarioKey: string,
      runtime: KobaRuntime
    ) => boolean;
  } = {}
) => {
  const eventTarget = new EventTarget();
  const navigate = vi.fn();
  const replaceUrl = vi.fn((href: string) => {
    history.replaceState(history.state, '', href);
  });
  const announceEnvironmentStatus = vi.fn();
  const setEnvironmentContext = vi.fn();
  const main = document.querySelector('main')!;
  const controller = createScenarioRouteController({
    catalog: fixtureCatalog,
    main,
    eventTarget,
    getEnvironmentState,
    navigate,
    replaceUrl,
    announceEnvironmentStatus,
    setEnvironmentContext,
    isFramedParent,
    prepareFramedEnvironmentCommit,
    embedded,
    onExecutionBegin,
    requestEmbeddedRuntimeChange,
    sessionId: 'route-controller-test'
  });
  return {
    controller,
    eventTarget,
    navigate,
    replaceUrl,
    announceEnvironmentStatus,
    setEnvironmentContext,
    onExecutionBegin,
    requestEmbeddedRuntimeChange
  };
};

beforeEach(() => {
  document.body.innerHTML = `
    <main id="koba-main-content">
      <section id="koba-scenario-root"></section>
    </main>`;
  history.replaceState(null, '', '/');
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
  history.replaceState(null, '', '/');
});

describe('scenarioRouteController', () => {
  it('canonicaliza o default sem ruído e prepara o detail, o host e o listener antes do primeiro mount', () => {
    history.replaceState(null, '', `/scenarios/${scenarioKey}`);
    const fixture = createFixture();

    fixture.controller.stage(new URL(window.location.href), 'initial');
    expect(
      fixture.controller.getRequest('wc', window.location as Location)
    ).toBeUndefined();
    fixture.controller.commit();
    expect(
      document.getElementById('single-spa-application:@koba/scenario-wc')
    ).toBeNull();
    fixture.controller.stage(new URL(window.location.href), 'navigation');
    const request = fixture.controller.getRequest(
      'wc',
      window.location as Location
    );
    fixture.controller.commit();

    expect(fixture.replaceUrl).toHaveBeenCalledWith(
      `/scenarios/${scenarioKey}?runtime=wc`
    );
    expect(fixture.announceEnvironmentStatus).not.toHaveBeenCalled();
    expect(request).toMatchObject({
      sessionId: 'route-controller-test',
      revision: 1,
      scenarioKey,
      runtime: 'wc',
      environment: { viewport: 'fluid', runtimes: ['wc'] }
    });
    const host = document.getElementById('single-spa-application:@koba/scenario-wc');
    expect(host).toBeTruthy();
    expect(
      document.querySelector('[data-koba-scenario-mount]')?.contains(host)
    ).toBe(true);

    fixture.eventTarget.dispatchEvent(
      new CustomEvent(KOBA_SCENARIO_SETTLED_EVENT, {
        detail: {
          sessionId: request!.sessionId,
          revision: request!.revision,
          scenarioKey,
          runtime: 'wc',
          environmentFingerprint: request!.environmentFingerprint,
          planFingerprint: request!.planFingerprint,
          status: 'ready',
          diagnostics: []
        } satisfies ScenarioSettledDetail
      })
    );

    expect(document.querySelector('#koba-scenario-status')?.textContent).toBe(
      'Pronto para validar em Web Component.'
    );
    expect(document.activeElement).toBe(
      document.querySelector('[data-scenario-detail] h1')
    );
    fixture.controller.dispose();
  });

  it('transiciona fluid → fixed → fluid na mesma rota sem remontar fixed → fixed', () => {
    history.replaceState(
      null,
      '',
      `/scenarios/${scenarioKey}?runtime=wc`
    );
    let framed = false;
    const prepareFramedEnvironmentCommit = vi.fn();
    const fixture = createFixture(catalog, {
      isFramedParent: () => framed,
      prepareFramedEnvironmentCommit
    });

    fixture.controller.stage(new URL(window.location.href), 'initial');
    fixture.controller.commit();
    expect(
      document.getElementById('single-spa-application:@koba/scenario-wc')
    ).toBeTruthy();

    framed = true;
    fixture.controller.stage(new URL(window.location.href), 'navigation');
    fixture.controller.commit();
    expect(
      document.getElementById('single-spa-application:@koba/scenario-wc')
    ).toBeNull();
    expect(
      fixture.controller.getRequest('wc', window.location as Location)
    ).toBeUndefined();
    expect(fixture.setEnvironmentContext).toHaveBeenLastCalledWith(
      expect.objectContaining({
        kind: 'framed',
        runtime: 'wc',
        prepareCommit: prepareFramedEnvironmentCommit
      })
    );
    const fixedCommitCount = fixture.setEnvironmentContext.mock.calls.length;

    fixture.controller.stage(new URL(window.location.href), 'navigation');
    fixture.controller.commit();
    expect(fixture.setEnvironmentContext).toHaveBeenCalledTimes(
      fixedCommitCount
    );

    framed = false;
    fixture.controller.stage(new URL(window.location.href), 'navigation');
    fixture.controller.commit();
    expect(
      document.getElementById('single-spa-application:@koba/scenario-wc')
    ).toBeTruthy();
    fixture.controller.dispose();
  });

  it('avisa runtime inválida uma vez e deduplica o reroute da URL canonical', () => {
    history.replaceState(
      null,
      '',
      `/scenarios/${scenarioKey}?runtime=vue`
    );
    const fixture = createFixture();

    fixture.controller.stage(new URL(window.location.href), 'initial');
    fixture.controller.commit();
    fixture.controller.stage(new URL(window.location.href), 'navigation');
    fixture.controller.commit();

    expect(fixture.replaceUrl).toHaveBeenCalledWith(
      `/scenarios/${scenarioKey}?runtime=wc`
    );
    expect(fixture.announceEnvironmentStatus).toHaveBeenCalledOnce();
    expect(fixture.announceEnvironmentStatus).toHaveBeenCalledWith(
      'Runtime inválida. O cenário foi aberto em Web Component.'
    );
    expect(
      document.querySelectorAll(
        '[id="single-spa-application:@koba/scenario-wc"]'
      )
    ).toHaveLength(1);
    expect(
      fixture.controller.getRequest('wc', window.location as Location)
    ).toMatchObject({ revision: 1 });
    fixture.controller.dispose();
  });

  it('renderiza unknown e emite um único settled blocked sem criar runtime host', () => {
    history.replaceState(
      null,
      '',
      '/scenarios/cenario-inexistente?runtime=wc'
    );
    const fixture = createFixture();
    const signals: ScenarioSettledDetail[] = [];
    fixture.eventTarget.addEventListener(KOBA_SCENARIO_SETTLED_EVENT, (event) => {
      signals.push((event as CustomEvent<ScenarioSettledDetail>).detail);
    });

    fixture.controller.stage(new URL(window.location.href), 'initial');
    fixture.controller.commit();

    expect(document.querySelector('[data-scenario-unknown]')).toBeTruthy();
    expect(document.querySelector('[id^="single-spa-application:@koba/scenario-"]')).toBeNull();
    expect(signals).toHaveLength(1);
    expect(signals[0]).toMatchObject({
      scenarioKey: 'cenario-inexistente',
      status: 'blocked',
      diagnostics: [{ code: 'UNKNOWN_SCENARIO' }]
    });
    expect(document.activeElement?.textContent).toBe('Cenário não encontrado');
    fixture.controller.dispose();
  });

  it('distingue manifesto indisponível de cenário desconhecido e falha fechado', () => {
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      callback(0);
      return 1;
    });
    history.replaceState(
      null,
      '',
      `/scenarios/${scenarioKey}?runtime=wc`
    );
    const fixture = createFixture(createUnavailableScenarioCatalog());
    const signals: ScenarioSettledDetail[] = [];
    fixture.eventTarget.addEventListener(KOBA_SCENARIO_SETTLED_EVENT, (event) => {
      signals.push((event as CustomEvent<ScenarioSettledDetail>).detail);
    });

    fixture.controller.stage(new URL(window.location.href), 'initial');
    fixture.controller.commit();

    expect(
      document.querySelector('[data-scenario-manifest-unavailable] h1')
        ?.textContent
    ).toBe('Cenários indisponíveis');
    expect(document.querySelector('#koba-scenario-status')?.textContent).toBe(
      'Execução bloqueada. O manifesto do artefato está indisponível.'
    );
    expect(signals).toHaveLength(1);
    expect(signals[0]).toMatchObject({
      scenarioKey,
      status: 'blocked',
      diagnostics: [{ code: 'MANIFEST_UNAVAILABLE' }]
    });
    expect(
      document.querySelector(
        '[id^="single-spa-application:@koba/scenario-"]'
      )
    ).toBeNull();
    expect(
      fixture.controller.getRequest('wc', window.location as Location)
    ).toBeUndefined();
    expect(fixture.setEnvironmentContext).toHaveBeenLastCalledWith({
      kind: 'terminal',
      runtime: 'wc',
      componentKeys: []
    });
    fixture.controller.dispose();
  });

  it('mantém runtime válida porém indisponível selecionada e monta zero adapters', () => {
    history.replaceState(
      null,
      '',
      `/scenarios/${scenarioKey}?runtime=angular`
    );
    const fixture = createFixture(catalogWithBlockedAngular());
    const signals: ScenarioSettledDetail[] = [];
    fixture.eventTarget.addEventListener(KOBA_SCENARIO_SETTLED_EVENT, (event) => {
      signals.push((event as CustomEvent<ScenarioSettledDetail>).detail);
    });

    fixture.controller.stage(new URL(window.location.href), 'initial');
    fixture.controller.commit();

    const runtime = document.querySelector<HTMLSelectElement>(
      '#koba-scenario-runtime'
    )!;
    expect(runtime.value).toBe('angular');
    expect(runtime.selectedOptions[0]?.disabled).toBe(true);
    expect(document.querySelector('#koba-scenario-status')?.textContent).toBe(
      'Execução bloqueada em Angular.'
    );
    expect(signals).toHaveLength(1);
    expect(signals[0]).toMatchObject({
      runtime: 'angular',
      status: 'blocked',
      diagnostics: [blockedDiagnostic]
    });
    expect(
      document.querySelector(
        '[id^="single-spa-application:@koba/scenario-"]'
      )
    ).toBeNull();
    expect(
      fixture.controller.getRequest('angular', window.location as Location)
    ).toBeUndefined();
    expect(fixture.setEnvironmentContext).toHaveBeenLastCalledWith({
      kind: 'terminal',
      runtime: 'angular',
      componentKeys: catalog.entries[0]!.componentCoverage.uniqueComponentKeys
    });
    fixture.controller.dispose();
  });

  it('anuncia a orientação do unknown no frame seguinte e cancela ao sair antes dele', () => {
    const frames: FrameRequestCallback[] = [];
    const requestAnimationFrame = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((callback) => {
        frames.push(callback);
        return frames.length;
      });
    const cancelAnimationFrame = vi
      .spyOn(window, 'cancelAnimationFrame')
      .mockImplementation(() => undefined);
    history.replaceState(
      null,
      '',
      '/scenarios/cenario-inexistente?runtime=wc'
    );
    const fixture = createFixture();
    fixture.controller.stage(new URL(window.location.href), 'initial');
    fixture.controller.commit();
    const status = document.querySelector<HTMLElement>(
      '#koba-scenario-status'
    )!;

    expect(status.textContent).toBe('');
    frames[0]!(0);
    expect(status.textContent).toBe(
      'Execução bloqueada. Confira o link do cenário ou volte ao catálogo.'
    );

    history.replaceState(null, '', '/inventory');
    fixture.controller.stage(new URL(window.location.href), 'navigation');
    fixture.controller.commit();

    history.replaceState(
      null,
      '',
      '/scenarios/cenario-inexistente?runtime=wc'
    );
    fixture.controller.stage(new URL(window.location.href), 'navigation');
    fixture.controller.commit();
    const pendingStatus = document.querySelector<HTMLElement>(
      '#koba-scenario-status'
    )!;
    history.replaceState(null, '', '/inventory');
    fixture.controller.stage(new URL(window.location.href), 'navigation');
    fixture.controller.commit();
    frames[1]!(16);

    expect(requestAnimationFrame).toHaveBeenCalledTimes(2);
    expect(cancelAnimationFrame).toHaveBeenCalledWith(2);
    expect(pendingStatus.textContent).toBe('');
    fixture.controller.dispose();
  });

  it('preserva o select e troca o host somente após o barrier de commit', () => {
    history.replaceState(
      null,
      '',
      `/scenarios/${scenarioKey}?runtime=wc`
    );
    const fixture = createFixture();
    fixture.controller.stage(new URL(window.location.href), 'initial');
    fixture.controller.commit();
    const select = document.querySelector<HTMLSelectElement>(
      '#koba-scenario-runtime'
    )!;
    select.focus();
    select.value = 'react';
    select.dispatchEvent(new Event('change', { bubbles: true }));

    expect(fixture.navigate).toHaveBeenCalledWith(
      `/scenarios/${scenarioKey}?runtime=react`
    );
    expect(document.getElementById('single-spa-application:@koba/scenario-wc')).toBeTruthy();

    history.replaceState(
      null,
      '',
      `/scenarios/${scenarioKey}?runtime=react`
    );
    fixture.controller.stage(new URL(window.location.href), 'navigation');
    fixture.controller.commit();

    expect(document.querySelector('#koba-scenario-runtime')).toBe(select);
    expect(document.activeElement).toBe(select);
    expect(document.getElementById('single-spa-application:@koba/scenario-wc')).toBeNull();
    expect(document.getElementById('single-spa-application:@koba/scenario-react')).toBeTruthy();
    expect(fixture.controller.getRequest('react', window.location as Location)).toMatchObject({
      revision: 2,
      runtime: 'react'
    });
    fixture.controller.dispose();
  });

  it('no child embedded solicita runtime ao parent e só altera após o snapshot canônico', () => {
    history.replaceState(
      null,
      '',
      `/scenarios/${scenarioKey}?runtime=wc&kobaFrame=1&kobaSession=frame`
    );
    const fixture = createFixture(catalog, { embedded: true });
    fixture.controller.stage(new URL(window.location.href), 'initial');
    fixture.controller.commit();
    const select = document.querySelector<HTMLSelectElement>(
      '#koba-scenario-runtime'
    )!;

    select.value = 'react';
    select.dispatchEvent(new Event('change', { bubbles: true }));

    expect(fixture.requestEmbeddedRuntimeChange).toHaveBeenCalledWith(
      scenarioKey,
      'react'
    );
    expect(fixture.navigate).not.toHaveBeenCalled();
    expect(select.value).toBe('wc');

    history.replaceState(
      null,
      '',
      `/scenarios/${scenarioKey}?runtime=react&kobaFrame=1&kobaSession=frame`
    );
    fixture.controller.stage(new URL(window.location.href), 'navigation');
    fixture.controller.commit();

    expect(select.value).toBe('react');
    expect(fixture.controller.getCurrentExecution()).toMatchObject({
      runtime: 'react',
      environment: { viewport: 'fluid', runtimes: ['react'] }
    });
    expect(fixture.onExecutionBegin).toHaveBeenCalledTimes(2);
    fixture.controller.dispose();
  });

  it('republica terminal embedded com fingerprint novo para cada snapshot de ambiente', () => {
    history.replaceState(
      null,
      '',
      '/scenarios/cenario-inexistente?runtime=wc&kobaFrame=1&kobaSession=frame'
    );
    let environment: EnvironmentState = {
      ...defaultEnvironmentState(),
      viewport: 'mobile'
    };
    const fixture = createFixture(catalog, {
      embedded: true,
      getEnvironmentState: () => environment
    });
    fixture.controller.stage(new URL(window.location.href), 'initial');
    fixture.controller.commit();
    const first = fixture.controller.getCurrentExecution()!;

    environment = { ...environment, brand: 'smiles' };
    fixture.controller.stage(new URL(window.location.href), 'navigation');
    fixture.controller.commit();
    const second = fixture.controller.getCurrentExecution()!;

    expect(second.revision).toBeGreaterThan(first.revision);
    expect(second.environmentFingerprint).not.toBe(
      first.environmentFingerprint
    );
    expect(fixture.onExecutionBegin).toHaveBeenCalledTimes(2);
    fixture.controller.dispose();
  });

  it('preserva o host em reroute apenas de ambiente e publica a nova revisão in-place', () => {
    history.replaceState(
      null,
      '',
      `/scenarios/${scenarioKey}?runtime=wc`
    );
    const fixture = createFixture();
    fixture.controller.stage(new URL(window.location.href), 'initial');
    fixture.controller.commit();
    const initial = fixture.controller.getRequest(
      'wc',
      window.location as Location
    )!;
    fixture.eventTarget.dispatchEvent(
      new CustomEvent(KOBA_SCENARIO_SETTLED_EVENT, {
        detail: {
          sessionId: initial.sessionId,
          revision: initial.revision,
          scenarioKey,
          runtime: 'wc',
          environmentFingerprint: initial.environmentFingerprint,
          planFingerprint: initial.planFingerprint,
          status: 'ready',
          diagnostics: []
        } satisfies ScenarioSettledDetail
      })
    );
    const host = document.getElementById(
      'single-spa-application:@koba/scenario-wc'
    )!;
    const marker = document.createElement('span');
    host.append(marker);
    const requests: unknown[] = [];
    fixture.eventTarget.addEventListener(
      KOBA_SCENARIO_EXECUTION_REQUEST_EVENT,
      (event) => requests.push((event as CustomEvent).detail)
    );
    const context = fixture.setEnvironmentContext.mock.lastCall?.[0] as {
      requestCommit: (
        environment: EnvironmentState,
        announcement: string
      ) => void;
    };
    const environment: EnvironmentState = {
      ...defaultEnvironmentState(),
      brand: 'smiles',
      locale: 'en-US',
      runtimes: ['wc']
    };

    context.requestCommit(environment, 'Ambiente atualizado para Smiles.');
    history.replaceState(
      null,
      '',
      `/scenarios/${scenarioKey}?runtime=wc&env=novo`
    );
    fixture.controller.stage(new URL(window.location.href), 'navigation');
    fixture.controller.commit();

    expect(
      document.getElementById('single-spa-application:@koba/scenario-wc')
    ).toBe(host);
    expect(host.contains(marker)).toBe(true);
    expect(requests).toHaveLength(1);
    expect(
      fixture.controller.getRequest('wc', window.location as Location)
    ).toMatchObject({ revision: 2, environment });
    fixture.controller.dispose();
  });

  it('usa o link de origem para mover foco ao h1 somente após o settlement', () => {
    const origin = document.createElement('a');
    origin.href = `/scenarios/${scenarioKey}?runtime=wc`;
    origin.textContent = 'Abrir cenário';
    document.body.prepend(origin);
    origin.focus();
    const fixture = createFixture();
    fixture.controller.captureNavigationOrigin(origin);
    history.replaceState(
      null,
      '',
      `/scenarios/${scenarioKey}?runtime=wc`
    );

    fixture.controller.stage(new URL(window.location.href), 'navigation');
    fixture.controller.commit();
    expect(document.activeElement).toBe(origin);
    const request = fixture.controller.getRequest(
      'wc',
      window.location as Location
    )!;
    fixture.eventTarget.dispatchEvent(
      new CustomEvent(KOBA_SCENARIO_SETTLED_EVENT, {
        detail: {
          sessionId: request.sessionId,
          revision: request.revision,
          scenarioKey,
          runtime: 'wc',
          environmentFingerprint: request.environmentFingerprint,
          planFingerprint: request.planFingerprint,
          status: 'ready',
          diagnostics: []
        } satisfies ScenarioSettledDetail
      })
    );

    expect(document.activeElement).toBe(
      document.querySelector('[data-scenario-detail] h1')
    );
    fixture.controller.dispose();
  });
});
