import { beforeEach, expect, it, vi } from 'vitest';
import {
  KOBA_SCENARIO_COMPONENT_EVENT,
  KOBA_SCENARIO_SETTLED_EVENT,
  fingerprintScenarioEnvironment,
  type EnvironmentState,
  type KobaRuntime,
  type KobaManifest,
  type ScenarioEventDetail,
  type ScenarioDiagnostic,
  type ScenarioExecutionRequestDetail,
  type ScenarioSettledDetail
} from '@koba/contract';
import manifestJson from '../../../public/koba-manifest.json';
import { KOBA_SCENARIO_DEFINITIONS } from '../definitions';
import { compileScenarioCatalog } from '../scenarioCatalog';
import { createScenarioExecutionCoordinator as createRequiredScenarioExecutionCoordinator } from '../scenarioExecutionCoordinator';
import {
  renderScenarioDetailScreen,
  renderUnknownScenarioScreen
} from '../scenarioScreen';

const baseEnvironment: EnvironmentState = {
  version: 3,
  brand: 'gol',
  theme: 'light',
  locale: 'pt-BR',
  viewport: 'fluid',
  grid: false,
  runtimes: ['wc', 'react', 'angular']
};

const fixture = (
  revision = 1,
  runtime: KobaRuntime = 'wc',
  locale: EnvironmentState['locale'] = 'pt-BR'
) => {
  const catalog = compileScenarioCatalog(
    KOBA_SCENARIO_DEFINITIONS,
    manifestJson as KobaManifest
  );
  const entry = catalog.entries[0]!;
  const result = entry.runtimes[runtime];
  if (result.status !== 'ready') {
    throw new Error('Expected WC smoke plan to be ready.');
  }
  const environment = { ...baseEnvironment, locale };
  const request: ScenarioExecutionRequestDetail = {
    sessionId: 'page-session-1',
    revision,
    scenarioKey: entry.key,
    runtime,
    environmentFingerprint: fingerprintScenarioEnvironment(environment),
    planFingerprint: result.plan.fingerprint,
    plan: result.plan,
    environment
  };
  return { catalog, entry, request };
};

const settledReady = (
  request: ScenarioExecutionRequestDetail
): ScenarioSettledDetail => ({
  sessionId: request.sessionId,
  revision: request.revision,
  scenarioKey: request.scenarioKey,
  runtime: request.runtime,
  environmentFingerprint: request.environmentFingerprint,
  planFingerprint: request.planFingerprint,
  status: 'ready',
  diagnostics: []
});

const componentEvent = (
  request: ScenarioExecutionRequestDetail
): ScenarioEventDetail => ({
  sessionId: request.sessionId,
  revision: request.revision,
  scenarioKey: request.scenarioKey,
  runtime: request.runtime,
  environmentFingerprint: request.environmentFingerprint,
  planFingerprint: request.planFingerprint,
  nodeId: 'continue-action',
  componentKey: 'button',
  event: 'tgrClick',
  detail: { value: true }
});

const settledError = (
  request: ScenarioExecutionRequestDetail,
  code: 'RENDERER_FAILURE' | 'ENVIRONMENT_UPDATE_FAILURE'
): ScenarioSettledDetail => ({
  sessionId: request.sessionId,
  revision: request.revision,
  scenarioKey: request.scenarioKey,
  runtime: request.runtime,
  environmentFingerprint: request.environmentFingerprint,
  planFingerprint: request.planFingerprint,
  status: 'error',
  diagnostics: [],
  error: {
    code,
    message:
      code === 'RENDERER_FAILURE'
        ? 'Não foi possível renderizar o cenário.'
        : 'Não foi possível aplicar o ambiente ao cenário.'
  }
});

const unavailableDiagnostic: ScenarioDiagnostic = {
  severity: 'error',
  code: 'UNAVAILABLE_RUNTIME',
  path: 'root.children[0].componentKey',
  nodeId: 'review-card',
  componentKey: 'card',
  message: 'Card is unavailable in Angular.'
};

type ScenarioExecutionCoordinatorOptions = Parameters<
  typeof createRequiredScenarioExecutionCoordinator
>[0];

const createScenarioExecutionCoordinator = (
  options: Omit<
    ScenarioExecutionCoordinatorOptions,
    'announceEnvironmentFailure' | 'announceEnvironmentSuccess'
  > &
    Partial<
      Pick<
        ScenarioExecutionCoordinatorOptions,
        'announceEnvironmentFailure' | 'announceEnvironmentSuccess'
      >
    >
) =>
  createRequiredScenarioExecutionCoordinator({
    ...options,
    announceEnvironmentFailure:
      options.announceEnvironmentFailure ?? vi.fn(),
    announceEnvironmentSuccess:
      options.announceEnvironmentSuccess ?? vi.fn()
  });

beforeEach(() => {
  document.body.replaceChildren();
});

it('publica a execução aceita antes de iniciar adapter ou terminal síncrono', () => {
  const main = document.createElement('main');
  const container = document.createElement('div');
  main.append(container);
  document.body.append(main);
  const { catalog, entry, request } = fixture();
  const screen = renderScenarioDetailScreen(container, {
    catalog,
    entry,
    runtime: 'wc',
    onRuntimeChange: vi.fn(),
    onRetry: vi.fn()
  });
  const order: string[] = [];
  const coordinator = createScenarioExecutionCoordinator({
    screen,
    eventTarget: new EventTarget(),
    ownerDocument: document,
    main,
    onExecutionBegin: (execution) => {
      order.push(`begin:${execution.revision}`);
    }
  });

  coordinator.begin({
    operation: 'mount',
    request,
    intent: { kind: 'none' },
    start: () => {
      order.push('start');
    }
  });

  expect(order).toEqual(['begin:1', 'start']);
  coordinator.dispose();
});

it('records a declared component event only after the exact execution settles ready', () => {
  const main = document.createElement('main');
  const container = document.createElement('div');
  main.append(container);
  document.body.append(main);
  const { catalog, entry, request } = fixture();
  const screen = renderScenarioDetailScreen(container, {
    catalog,
    entry,
    runtime: 'wc',
    onRuntimeChange: vi.fn(),
    onRetry: vi.fn()
  });
  const eventTarget = new EventTarget();
  const coordinator = createScenarioExecutionCoordinator({
    screen,
    eventTarget,
    ownerDocument: document,
    main
  });
  coordinator.begin({
    operation: 'mount',
    request,
    intent: {
      kind: 'route',
      origin: null,
      target: screen.focusTargets.pageTitle
    },
    start: vi.fn()
  });
  const detail = componentEvent(request);

  eventTarget.dispatchEvent(
    new CustomEvent(KOBA_SCENARIO_COMPONENT_EVENT, { detail })
  );
  expect(
    container.querySelectorAll('[data-scenario-event-stream] > li')
  ).toHaveLength(0);
  eventTarget.dispatchEvent(
    new CustomEvent(KOBA_SCENARIO_SETTLED_EVENT, {
      detail: settledReady(request)
    })
  );
  eventTarget.dispatchEvent(
    new CustomEvent(KOBA_SCENARIO_COMPONENT_EVENT, { detail })
  );

  expect(
    container.querySelectorAll('[data-scenario-event-stream] > li')
  ).toHaveLength(1);
  expect(container.textContent).toContain('tgrClick');
  coordinator.dispose();
});

it('rejects every mismatched or structurally hostile component event', () => {
  const main = document.createElement('main');
  const container = document.createElement('div');
  main.append(container);
  document.body.append(main);
  const { catalog, entry, request } = fixture();
  const screen = renderScenarioDetailScreen(container, {
    catalog,
    entry,
    runtime: 'wc',
    onRuntimeChange: vi.fn(),
    onRetry: vi.fn()
  });
  const eventTarget = new EventTarget();
  const coordinator = createScenarioExecutionCoordinator({
    screen,
    eventTarget,
    ownerDocument: document,
    main
  });
  coordinator.begin({
    operation: 'mount',
    request,
    intent: { kind: 'none' },
    start: vi.fn()
  });
  eventTarget.dispatchEvent(
    new CustomEvent(KOBA_SCENARIO_SETTLED_EVENT, {
      detail: settledReady(request)
    })
  );
  const valid = componentEvent(request);
  const invalid = [
    { ...valid, sessionId: 'other-session' },
    { ...valid, revision: request.revision + 1 },
    { ...valid, scenarioKey: 'other-scenario' },
    { ...valid, runtime: 'react' },
    { ...valid, environmentFingerprint: 'other-environment' },
    { ...valid, planFingerprint: 'other-plan' },
    { ...valid, nodeId: 'unknown-node' },
    { ...valid, componentKey: 'card' },
    { ...valid, event: 'unknownEvent' },
    { ...valid, extra: true }
  ];
  invalid.forEach((detail) => {
    eventTarget.dispatchEvent(
      new CustomEvent(KOBA_SCENARIO_COMPONENT_EVENT, { detail })
    );
  });
  const getter = vi.fn(() => 'tgrClick');
  const hostile = { ...valid } as Record<string, unknown>;
  Object.defineProperty(hostile, 'event', {
    enumerable: true,
    get: getter
  });
  eventTarget.dispatchEvent(
    new CustomEvent(KOBA_SCENARIO_COMPONENT_EVENT, { detail: hostile })
  );

  expect(getter).not.toHaveBeenCalled();
  expect(
    container.querySelectorAll('[data-scenario-event-stream] > li')
  ).toHaveLength(0);
  eventTarget.dispatchEvent(
    new CustomEvent(KOBA_SCENARIO_COMPONENT_EVENT, { detail: valid })
  );
  expect(
    container.querySelectorAll('[data-scenario-event-stream] > li')
  ).toHaveLength(1);
  coordinator.dispose();
});

it('isolates event evidence across environment, retry, stale revision and disposal boundaries', () => {
  const main = document.createElement('main');
  const container = document.createElement('div');
  main.append(container);
  document.body.append(main);
  const first = fixture(1, 'wc');
  const environment = fixture(2, 'wc', 'en-US');
  const retry = fixture(3, 'wc', 'es');
  const screen = renderScenarioDetailScreen(container, {
    catalog: first.catalog,
    entry: first.entry,
    runtime: 'wc',
    onRuntimeChange: vi.fn(),
    onRetry: vi.fn()
  });
  const eventTarget = new EventTarget();
  const coordinator = createScenarioExecutionCoordinator({
    screen,
    eventTarget,
    ownerDocument: document,
    main
  });
  const dispatchReady = (request: ScenarioExecutionRequestDetail): void => {
    eventTarget.dispatchEvent(
      new CustomEvent(KOBA_SCENARIO_SETTLED_EVENT, {
        detail: settledReady(request)
      })
    );
  };
  const dispatchComponent = (
    request: ScenarioExecutionRequestDetail
  ): void => {
    eventTarget.dispatchEvent(
      new CustomEvent(KOBA_SCENARIO_COMPONENT_EVENT, {
        detail: componentEvent(request)
      })
    );
  };
  const eventCount = (): number =>
    container.querySelectorAll('[data-scenario-event-stream] > li').length;

  coordinator.begin({
    operation: 'mount',
    request: first.request,
    intent: { kind: 'none' },
    start: vi.fn()
  });
  dispatchReady(first.request);
  dispatchComponent(first.request);
  expect(eventCount()).toBe(1);

  coordinator.begin({
    operation: 'environment',
    request: environment.request,
    intent: { kind: 'none' },
    announcement: 'Ambiente atualizado.',
    start: vi.fn()
  });
  dispatchComponent(first.request);
  expect(eventCount()).toBe(1);
  dispatchReady(environment.request);
  dispatchComponent(environment.request);
  expect(eventCount()).toBe(2);
  expect(
    coordinator.begin({
      operation: 'environment',
      request: first.request,
      intent: { kind: 'none' },
      announcement: 'Ambiente anterior.',
      start: vi.fn()
    })
  ).toBe(false);
  dispatchComponent(first.request);
  expect(eventCount()).toBe(2);

  coordinator.begin({
    operation: 'retry',
    request: retry.request,
    intent: { kind: 'none' },
    start: vi.fn()
  });
  expect(eventCount()).toBe(0);
  dispatchComponent(environment.request);
  expect(eventCount()).toBe(0);
  dispatchReady(retry.request);
  dispatchComponent(retry.request);
  expect(eventCount()).toBe(1);
  coordinator.dispose();
  dispatchComponent(retry.request);
  expect(eventCount()).toBe(1);
});

it('switches runtime in dispose → clear → setRuntime → start order without replacing the select', () => {
  const main = document.createElement('main');
  const container = document.createElement('div');
  main.append(container);
  document.body.append(main);
  const first = fixture(1, 'wc');
  const second = fixture(2, 'react');
  const screen = renderScenarioDetailScreen(container, {
    catalog: first.catalog,
    entry: first.entry,
    runtime: 'wc',
    onRuntimeChange: vi.fn(),
    onRetry: vi.fn()
  });
  const eventTarget = new EventTarget();
  const coordinator = createScenarioExecutionCoordinator({
    screen,
    eventTarget,
    ownerDocument: document,
    main
  });
  coordinator.begin({
    operation: 'mount',
    request: first.request,
    intent: { kind: 'none' },
    start: vi.fn()
  });
  eventTarget.dispatchEvent(
    new CustomEvent(KOBA_SCENARIO_SETTLED_EVENT, {
      detail: settledReady(first.request)
    })
  );
  eventTarget.dispatchEvent(
    new CustomEvent(KOBA_SCENARIO_COMPONENT_EVENT, {
      detail: componentEvent(first.request)
    })
  );
  const select = screen.focusTargets.runtimeSelect;
  select.focus();
  const order: string[] = [];

  coordinator.begin({
    operation: 'runtime-switch',
    request: second.request,
    intent: { kind: 'switch', preserve: select },
    disposePrevious: () => {
      order.push(
        `dispose:${container.querySelectorAll('[data-scenario-event-stream] > li').length}`
      );
    },
    start: () => {
      order.push(
        `start:${container.querySelectorAll('[data-scenario-event-stream] > li').length}:${select.value}:${screen.canvas.getAttribute('aria-busy')}`
      );
    }
  });

  expect(order).toEqual(['dispose:1', 'start:0:react:true']);
  expect(screen.focusTargets.runtimeSelect).toBe(select);
  expect(document.activeElement).toBe(select);
  expect(container.querySelector('#koba-scenario-status')?.textContent).toBe(
    'Carregando cenário em React…'
  );
  coordinator.dispose();
});

it('retires the previous focus latch before dispose can emit a synchronous settlement', () => {
  const main = document.createElement('main');
  const container = document.createElement('div');
  main.append(container);
  document.body.append(main);
  const first = fixture(1, 'wc');
  const second = fixture(2, 'react');
  const screen = renderScenarioDetailScreen(container, {
    catalog: first.catalog,
    entry: first.entry,
    runtime: 'wc',
    onRuntimeChange: vi.fn(),
    onRetry: vi.fn()
  });
  const eventTarget = new EventTarget();
  const coordinator = createScenarioExecutionCoordinator({
    screen,
    eventTarget,
    ownerDocument: document,
    main
  });
  const staleFocus = vi.spyOn(screen.focusTargets.pageTitle, 'focus');
  coordinator.begin({
    operation: 'mount',
    request: first.request,
    intent: {
      kind: 'route',
      origin: null,
      target: screen.focusTargets.pageTitle
    },
    start: vi.fn()
  });

  coordinator.begin({
    operation: 'runtime-switch',
    request: second.request,
    intent: {
      kind: 'switch',
      preserve: screen.focusTargets.runtimeSelect
    },
    disposePrevious: () => {
      eventTarget.dispatchEvent(
        new CustomEvent(KOBA_SCENARIO_SETTLED_EVENT, {
          detail: settledReady(first.request)
        })
      );
    },
    start: vi.fn()
  });

  expect(staleFocus).not.toHaveBeenCalled();
  expect(container.querySelector('#koba-scenario-status')?.textContent).toBe(
    'Carregando cenário em React…'
  );
  coordinator.dispose();
});

it('keeps scenario announcements and committed DOM unchanged for environment settlements', () => {
  const main = document.createElement('main');
  const container = document.createElement('div');
  main.append(container);
  document.body.append(main);
  const initial = fixture(1, 'wc');
  const update = fixture(2, 'wc', 'en-US');
  const failedUpdate = fixture(3, 'wc', 'es');
  const screen = renderScenarioDetailScreen(container, {
    catalog: initial.catalog,
    entry: initial.entry,
    runtime: 'wc',
    onRuntimeChange: vi.fn(),
    onRetry: vi.fn()
  });
  const eventTarget = new EventTarget();
  const announceEnvironmentFailure = vi.fn();
  const announceEnvironmentSuccess = vi.fn();
  const coordinator = createScenarioExecutionCoordinator({
    screen,
    eventTarget,
    ownerDocument: document,
    main,
    announceEnvironmentFailure,
    announceEnvironmentSuccess
  });
  coordinator.begin({
    operation: 'mount',
    request: initial.request,
    intent: { kind: 'none' },
    start: vi.fn()
  });
  eventTarget.dispatchEvent(
    new CustomEvent(KOBA_SCENARIO_SETTLED_EVENT, {
      detail: settledReady(initial.request)
    })
  );
  const marker = document.createElement('button');
  screen.mountPoint.append(marker);
  marker.focus();
  const status = container.querySelector<HTMLElement>(
    '#koba-scenario-status'
  )!;
  const statusObserver = new MutationObserver(() => undefined);
  statusObserver.observe(status, {
    childList: true,
    characterData: true,
    subtree: true
  });

  coordinator.begin({
    operation: 'environment',
    request: update.request,
    intent: { kind: 'none' },
    announcement: 'Ambiente atualizado para en-US.',
    start: vi.fn()
  });
  expect(announceEnvironmentSuccess).not.toHaveBeenCalled();
  eventTarget.dispatchEvent(
    new CustomEvent(KOBA_SCENARIO_SETTLED_EVENT, {
      detail: settledReady(update.request)
    })
  );
  coordinator.begin({
    operation: 'environment',
    request: failedUpdate.request,
    intent: { kind: 'none' },
    announcement: 'Ambiente atualizado para es.',
    start: vi.fn()
  });
  const failure = settledError(
    failedUpdate.request,
    'ENVIRONMENT_UPDATE_FAILURE'
  );
  eventTarget.dispatchEvent(
    new CustomEvent(KOBA_SCENARIO_SETTLED_EVENT, { detail: failure })
  );
  eventTarget.dispatchEvent(
    new CustomEvent(KOBA_SCENARIO_SETTLED_EVENT, { detail: failure })
  );

  expect(statusObserver.takeRecords()).toHaveLength(0);
  expect(status.textContent).toBe('Pronto para validar em Web Component.');
  expect(marker.isConnected).toBe(true);
  expect(document.activeElement).toBe(marker);
  expect(announceEnvironmentFailure).toHaveBeenCalledOnce();
  expect(announceEnvironmentFailure).toHaveBeenCalledWith(
    'Não foi possível aplicar o ambiente ao cenário.',
    expect.objectContaining({ revision: 3 })
  );
  expect(announceEnvironmentSuccess).toHaveBeenCalledOnce();
  expect(announceEnvironmentSuccess).toHaveBeenCalledWith(
    'Ambiente atualizado para en-US.',
    expect.objectContaining({ revision: 2 })
  );
  statusObserver.disconnect();
  coordinator.dispose();
});

it('accepts only the first terminal renderer result and never announces late success', () => {
  const main = document.createElement('main');
  const container = document.createElement('div');
  main.append(container);
  document.body.append(main);
  const { catalog, entry, request } = fixture();
  const screen = renderScenarioDetailScreen(container, {
    catalog,
    entry,
    runtime: 'wc',
    onRuntimeChange: vi.fn(),
    onRetry: vi.fn()
  });
  const eventTarget = new EventTarget();
  const coordinator = createScenarioExecutionCoordinator({
    screen,
    eventTarget,
    ownerDocument: document,
    main
  });
  coordinator.begin({
    operation: 'mount',
    request,
    intent: { kind: 'none' },
    start: vi.fn()
  });
  const failure = settledError(request, 'RENDERER_FAILURE');

  eventTarget.dispatchEvent(
    new CustomEvent(KOBA_SCENARIO_SETTLED_EVENT, { detail: failure })
  );
  eventTarget.dispatchEvent(
    new CustomEvent(KOBA_SCENARIO_SETTLED_EVENT, {
      detail: settledReady(request)
    })
  );

  expect(container.querySelector('#koba-scenario-status')?.textContent).toBe(
    'Não foi possível executar o cenário em Web Component.'
  );
  expect(container.textContent).not.toContain('Pronto para validar em Web Component.');
  expect(
    container.querySelector('[data-scenario-panel-state="error"]')
  ).toBeTruthy();
  coordinator.dispose();
});

it('turns a synchronous start throw into a safe local failure without retaining thrown data', () => {
  const main = document.createElement('main');
  const container = document.createElement('div');
  main.append(container);
  document.body.append(main);
  const { catalog, entry, request } = fixture();
  const screen = renderScenarioDetailScreen(container, {
    catalog,
    entry,
    runtime: 'wc',
    onRuntimeChange: vi.fn(),
    onRetry: vi.fn()
  });
  const eventTarget = new EventTarget();
  const coordinator = createScenarioExecutionCoordinator({
    screen,
    eventTarget,
    ownerDocument: document,
    main
  });

  const started = coordinator.begin({
    operation: 'mount',
    request,
    intent: { kind: 'none' },
    start: () => {
      throw new Error('<button autofocus id="thrown">secret stack</button>');
    }
  });

  expect(started).toBe(false);
  expect(container.querySelector('#thrown')).toBeNull();
  expect(container.textContent).not.toContain('secret stack');
  expect(container.textContent).toContain(
    'Não foi possível renderizar o cenário.'
  );
  coordinator.dispose();
});

it('preserves a synchronous ready settlement when start throws afterwards', () => {
  const main = document.createElement('main');
  const container = document.createElement('div');
  main.append(container);
  document.body.append(main);
  const { catalog, entry, request } = fixture();
  const screen = renderScenarioDetailScreen(container, {
    catalog,
    entry,
    runtime: 'wc',
    onRuntimeChange: vi.fn(),
    onRetry: vi.fn()
  });
  const eventTarget = new EventTarget();
  const coordinator = createScenarioExecutionCoordinator({
    screen,
    eventTarget,
    ownerDocument: document,
    main
  });

  const started = coordinator.begin({
    operation: 'mount',
    request,
    intent: { kind: 'none' },
    start: () => {
      eventTarget.dispatchEvent(
        new CustomEvent(KOBA_SCENARIO_SETTLED_EVENT, {
          detail: settledReady(request)
        })
      );
      throw new Error('late adapter throw');
    }
  });

  expect(started).toBe(true);
  expect(container.querySelector('#koba-scenario-status')?.textContent).toBe(
    'Pronto para validar em Web Component.'
  );
  expect(
    container.querySelector('[data-scenario-panel-state="error"]')
  ).toBeNull();
  coordinator.dispose();
});

it('does not let an older throwing start corrupt a reentrant newer execution', () => {
  const main = document.createElement('main');
  const container = document.createElement('div');
  main.append(container);
  document.body.append(main);
  const first = fixture(1, 'wc');
  const second = fixture(2, 'wc', 'en-US');
  const screen = renderScenarioDetailScreen(container, {
    catalog: first.catalog,
    entry: first.entry,
    runtime: 'wc',
    onRuntimeChange: vi.fn(),
    onRetry: vi.fn()
  });
  const eventTarget = new EventTarget();
  const coordinator = createScenarioExecutionCoordinator({
    screen,
    eventTarget,
    ownerDocument: document,
    main
  });

  const firstStarted = coordinator.begin({
    operation: 'mount',
    request: first.request,
    intent: { kind: 'none' },
    start: () => {
      expect(
        coordinator.begin({
          operation: 'mount',
          request: second.request,
          intent: { kind: 'none' },
          start: vi.fn()
        })
      ).toBe(true);
      throw new Error('obsolete adapter throw');
    }
  });

  expect(firstStarted).toBe(false);
  expect(container.querySelector('#koba-scenario-status')?.textContent).toBe(
    'Carregando cenário em Web Component…'
  );
  eventTarget.dispatchEvent(
    new CustomEvent(KOBA_SCENARIO_SETTLED_EVENT, {
      detail: settledReady(second.request)
    })
  );
  expect(container.querySelector('#koba-scenario-status')?.textContent).toBe(
    'Pronto para validar em Web Component.'
  );
  coordinator.dispose();
});

it('moves focus after retry success and leaves it on retry after retry failure', () => {
  const main = document.createElement('main');
  const container = document.createElement('div');
  main.append(container);
  document.body.append(main);
  const first = fixture(1, 'wc');
  const successfulRetry = fixture(2, 'wc', 'en-US');
  const failedRetry = fixture(3, 'wc', 'es');
  const screen = renderScenarioDetailScreen(container, {
    catalog: first.catalog,
    entry: first.entry,
    runtime: 'wc',
    onRuntimeChange: vi.fn(),
    onRetry: vi.fn()
  });
  const eventTarget = new EventTarget();
  const coordinator = createScenarioExecutionCoordinator({
    screen,
    eventTarget,
    ownerDocument: document,
    main
  });
  coordinator.begin({
    operation: 'mount',
    request: first.request,
    intent: { kind: 'none' },
    start: vi.fn()
  });
  eventTarget.dispatchEvent(
    new CustomEvent(KOBA_SCENARIO_SETTLED_EVENT, {
      detail: settledError(first.request, 'RENDERER_FAILURE')
    })
  );
  const retryButton = screen.focusTargets.retryButton;
  retryButton.focus();

  coordinator.begin({
    operation: 'retry',
    request: successfulRetry.request,
    intent: {
      kind: 'retry',
      origin: retryButton,
      successTarget: screen.focusTargets.canvasTitle
    },
    start: vi.fn()
  });
  eventTarget.dispatchEvent(
    new CustomEvent(KOBA_SCENARIO_SETTLED_EVENT, {
      detail: settledReady(successfulRetry.request)
    })
  );
  expect(document.activeElement).toBe(screen.focusTargets.canvasTitle);

  screen.setState({
    status: 'error',
    diagnostics: [],
    error: {
      code: 'RENDERER_FAILURE',
      message: 'Não foi possível renderizar o cenário.'
    }
  });
  retryButton.focus();
  coordinator.begin({
    operation: 'retry',
    request: failedRetry.request,
    intent: {
      kind: 'retry',
      origin: retryButton,
      successTarget: screen.focusTargets.canvasTitle
    },
    start: vi.fn()
  });
  eventTarget.dispatchEvent(
    new CustomEvent(KOBA_SCENARIO_SETTLED_EVENT, {
      detail: settledError(failedRetry.request, 'RENDERER_FAILURE')
    })
  );

  expect(document.activeElement).toBe(retryButton);
  expect(retryButton.hidden).toBe(false);
  coordinator.dispose();
});

it('restores a safe shell focus target after popstate removes the mounted control', () => {
  const main = document.createElement('main');
  const container = document.createElement('div');
  main.append(container);
  document.body.append(main);
  const first = fixture(1, 'wc');
  const second = fixture(2, 'react');
  const screen = renderScenarioDetailScreen(container, {
    catalog: first.catalog,
    entry: first.entry,
    runtime: 'wc',
    onRuntimeChange: vi.fn(),
    onRetry: vi.fn()
  });
  const eventTarget = new EventTarget();
  const coordinator = createScenarioExecutionCoordinator({
    screen,
    eventTarget,
    ownerDocument: document,
    main
  });
  coordinator.begin({
    operation: 'mount',
    request: first.request,
    intent: { kind: 'none' },
    start: vi.fn()
  });
  eventTarget.dispatchEvent(
    new CustomEvent(KOBA_SCENARIO_SETTLED_EVENT, {
      detail: settledReady(first.request)
    })
  );
  const mountedControl = document.createElement('button');
  screen.mountPoint.append(mountedControl);
  mountedControl.focus();

  coordinator.begin({
    operation: 'popstate',
    request: second.request,
    intent: {
      kind: 'popstate',
      previousActive: mountedControl,
      wasInsideMount: true,
      fallbacks: [
        screen.focusTargets.runtimeSelect,
        screen.focusTargets.pageTitle,
        screen.focusTargets.canvasTitle
      ]
    },
    disposePrevious: () => mountedControl.remove(),
    start: vi.fn()
  });
  eventTarget.dispatchEvent(
    new CustomEvent(KOBA_SCENARIO_SETTLED_EVENT, {
      detail: settledReady(second.request)
    })
  );

  expect(mountedControl.isConnected).toBe(false);
  expect(document.activeElement).toBe(screen.focusTargets.runtimeSelect);
  coordinator.dispose();
});

it('settles a shell-owned blocked switch without fabricating a plan fingerprint', () => {
  const main = document.createElement('main');
  const container = document.createElement('div');
  main.append(container);
  document.body.append(main);
  const initial = fixture(1, 'wc');
  const screen = renderScenarioDetailScreen(container, {
    catalog: initial.catalog,
    entry: initial.entry,
    runtime: 'wc',
    onRuntimeChange: vi.fn(),
    onRetry: vi.fn()
  });
  const eventTarget = new EventTarget();
  const terminalSignals: ScenarioSettledDetail[] = [];
  eventTarget.addEventListener(KOBA_SCENARIO_SETTLED_EVENT, (event) => {
    terminalSignals.push((event as CustomEvent<ScenarioSettledDetail>).detail);
  });
  const coordinator = createScenarioExecutionCoordinator({
    screen,
    eventTarget,
    ownerDocument: document,
    main
  });
  coordinator.begin({
    operation: 'mount',
    request: initial.request,
    intent: { kind: 'none' },
    start: vi.fn()
  });
  eventTarget.dispatchEvent(
    new CustomEvent(KOBA_SCENARIO_SETTLED_EVENT, {
      detail: settledReady(initial.request)
    })
  );
  eventTarget.dispatchEvent(
    new CustomEvent(KOBA_SCENARIO_COMPONENT_EVENT, {
      detail: componentEvent(initial.request)
    })
  );
  const select = screen.focusTargets.runtimeSelect;
  select.focus();
  terminalSignals.length = 0;
  const disposePrevious = vi.fn();
  const context = {
    sessionId: initial.request.sessionId,
    revision: 2,
    scenarioKey: initial.request.scenarioKey,
    runtime: 'angular' as const,
    environmentFingerprint: initial.request.environmentFingerprint
  };

  const started = coordinator.beginTerminal({
    operation: 'blocked-switch',
    context,
    diagnostics: [unavailableDiagnostic],
    intent: { kind: 'switch', preserve: select },
    disposePrevious
  });

  expect(started).toBe(true);
  expect(disposePrevious).toHaveBeenCalledOnce();
  expect(screen.focusTargets.runtimeSelect).toBe(select);
  expect(document.activeElement).toBe(select);
  expect(select.value).toBe('angular');
  expect(screen.canvas.getAttribute('aria-busy')).toBe('false');
  expect(container.querySelector('#koba-scenario-status')?.textContent).toBe(
    'Execução bloqueada em Angular.'
  );
  expect(
    container.querySelectorAll('[data-scenario-event-stream] > li')
  ).toHaveLength(0);
  expect(terminalSignals).toHaveLength(1);
  expect(terminalSignals).toContainEqual(
    expect.objectContaining({
      revision: 2,
      runtime: 'angular',
      status: 'blocked',
      diagnostics: [unavailableDiagnostic]
    })
  );
  expect(
    terminalSignals.some((signal) => 'planFingerprint' in signal)
  ).toBe(false);
  eventTarget.dispatchEvent(
    new CustomEvent(KOBA_SCENARIO_COMPONENT_EVENT, {
      detail: componentEvent(initial.request)
    })
  );
  expect(
    container.querySelectorAll('[data-scenario-event-stream] > li')
  ).toHaveLength(0);
  coordinator.dispose();
});

it('settles an unknown-scenario shell path from context alone', () => {
  const main = document.createElement('main');
  const container = document.createElement('div');
  main.append(container);
  document.body.append(main);
  const initial = fixture();
  const eventTarget = new EventTarget();
  const terminalSignals: ScenarioSettledDetail[] = [];
  eventTarget.addEventListener(KOBA_SCENARIO_SETTLED_EVENT, (event) => {
    terminalSignals.push((event as CustomEvent<ScenarioSettledDetail>).detail);
  });
  const coordinator = createScenarioExecutionCoordinator({
    eventTarget,
    ownerDocument: document,
    main
  });
  let unknownTitle: HTMLHeadingElement | undefined;
  const prepare = vi.fn(() => {
    const unknown = renderUnknownScenarioScreen(
      container,
      'unknown-scenario'
    );
    unknownTitle = unknown.pageTitle;
    return {
      kind: 'route' as const,
      origin: null,
      target: unknown.pageTitle
    };
  });

  const started = coordinator.beginTerminal({
    operation: 'unknown',
    context: {
      sessionId: initial.request.sessionId,
      revision: 1,
      scenarioKey: 'unknown-scenario',
      runtime: 'wc',
      environmentFingerprint: initial.request.environmentFingerprint
    },
    prepare
  });

  expect(started).toBe(true);
  expect(prepare).toHaveBeenCalledOnce();
  expect(unknownTitle).toBeDefined();
  expect(document.activeElement).toBe(unknownTitle);
  expect(container.textContent).not.toContain('Pronto para validar');
  expect(terminalSignals).toHaveLength(1);
  expect(terminalSignals[0]).toEqual({
    sessionId: initial.request.sessionId,
    revision: 1,
    scenarioKey: 'unknown-scenario',
    runtime: 'wc',
    environmentFingerprint: initial.request.environmentFingerprint,
    status: 'blocked',
    diagnostics: [
      {
        severity: 'error',
        code: 'UNKNOWN_SCENARIO',
        path: 'route.scenarioKey',
        message: 'O cenário solicitado não existe no catálogo atual.'
      }
    ]
  });
  const later = fixture(2, 'wc', 'en-US');
  expect(
    coordinator.begin({
      operation: 'mount',
      request: later.request,
      intent: { kind: 'none' },
      start: vi.fn()
    })
  ).toBe(false);
  coordinator.dispose();
});
