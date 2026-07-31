import * as TangerinaReact from '@gol-smiles/tangerina-react';
import {
  KOBA_SCENARIO_COMPONENT_EVENT,
  KOBA_SCENARIO_EXECUTION_REQUEST_EVENT,
  KOBA_SCENARIO_READY_EVENT,
  KOBA_SCENARIO_SETTLED_EVENT,
  fingerprintScenarioRenderPlan,
  type ScenarioEventDetail,
  type ScenarioExecutionSignal,
  type ScenarioPlanNode
} from '@koba/contract';
import { createElement, useLayoutEffect, type ComponentType } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import {
  defineScenarioAdapterConformance,
  type ScenarioAdapterConformanceDriver
} from '../../../../tests/helpers/scenarioAdapterConformance';
import {
  createScenarioAdapterRequest,
  createScenarioAdapterSemanticRequest,
  emulateEmbeddedDocumentWithoutFocus
} from '../../../../tests/helpers/scenarioAdapterFixture';
import {
  createReactScenarioAdapter,
  mountReactScenarioApplication
} from '../scenarios/reactScenarioAdapter';
import { resolveReactScenarioExport } from '../scenarios/reactScenarioRenderer';
import {
  mountReactScenarioLifecycle,
  unmountReactScenarioLifecycle
} from '../scenarios/reactScenarioLifecycle';

const childrenOf = (node: ScenarioPlanNode): readonly ScenarioPlanNode[] => {
  if (
    node.kind === 'section' ||
    node.kind === 'stack' ||
    node.kind === 'row' ||
    node.kind === 'grid'
  ) {
    return node.children;
  }
  return node.kind === 'component'
    ? node.slots.flatMap((slot) => slot.children)
    : [];
};

const findNode = (root: ScenarioPlanNode, id: string): ScenarioPlanNode | null => {
  if (root.id === id) {
    return root;
  }
  for (const child of childrenOf(root)) {
    const found = findNode(child, id);
    if (found) {
      return found;
    }
  }
  return null;
};

const deepestActiveElement = (): Element | null => {
  let active: Element | null = document.activeElement;
  while (active instanceof HTMLElement && active.shadowRoot?.activeElement) {
    active = active.shadowRoot.activeElement;
  }
  return active;
};

const waitForSettledRevision = (
  target: EventTarget,
  revision: number
): Promise<void> =>
  new Promise((resolve) => {
    const listener = (event: Event): void => {
      if ((event as CustomEvent).detail?.revision !== revision) {
        return;
      }
      target.removeEventListener(KOBA_SCENARIO_SETTLED_EVENT, listener);
      resolve();
    };
    target.addEventListener(KOBA_SCENARIO_SETTLED_EVENT, listener);
  });

const createDriver = (): ScenarioAdapterConformanceDriver => {
  const container = document.createElement('div');
  document.body.append(container);
  const eventTarget = new EventTarget();
  const signals: ScenarioExecutionSignal[] = [];
  const eventRecords: ScenarioEventDetail[] = [];
  let request = createScenarioAdapterRequest('react', 1, 'pt-BR');
  const adapter = createReactScenarioAdapter(container, { eventTarget });

  eventTarget.addEventListener(KOBA_SCENARIO_READY_EVENT, (event) => {
    signals.push({ type: 'ready', detail: (event as CustomEvent).detail });
  });
  eventTarget.addEventListener(KOBA_SCENARIO_SETTLED_EVENT, (event) => {
    signals.push({ type: 'settled', detail: (event as CustomEvent).detail });
  });
  eventTarget.addEventListener(KOBA_SCENARIO_COMPONENT_EVENT, (event) => {
    eventRecords.push((event as CustomEvent).detail);
  });

  const element = (nodeId: string): HTMLElement | null => {
    const node = findNode(request.plan.root, nodeId);
    if (!node) {
      return null;
    }
    const candidate = document.getElementById(node.domId);
    return candidate instanceof HTMLElement && container.contains(candidate)
      ? candidate
      : null;
  };

  return {
    container,
    signals,
    eventRecords,
    mount: async (nextRequest) => {
      request = nextRequest;
      await adapter.mount(nextRequest);
    },
    update: async (nextRequest) => {
      await adapter.update(nextRequest);
      const state = adapter.getState();
      if (
        state.status === 'active' &&
        state.latest.revision === nextRequest.revision
      ) {
        request = nextRequest;
      }
    },
    dispose: () => {
      adapter.dispose();
      container.remove();
    },
    element,
    readComponentProp: (nodeId, prop) => {
      const host = element(nodeId);
      return host ? Reflect.get(host, prop) : undefined;
    },
    readRootLang: () =>
      container.firstElementChild instanceof HTMLElement
        ? container.firstElementChild.lang
        : null,
    readHostLang: (nodeId) => element(nodeId)?.lang ?? null,
    focus: (nodeId) => {
      const host = element(nodeId);
      const internal = host?.shadowRoot?.querySelector<HTMLElement>(
        'button, a, input, select, textarea, [tabindex]'
      );
      (internal ?? host)?.focus();
    },
    activeNodeId: () => {
      const active = document.activeElement;
      if (!(active instanceof HTMLElement)) {
        return null;
      }
      return (
        active.dataset.kobaScenarioNode ??
        active.closest<HTMLElement>('[data-koba-scenario-node]')?.dataset
          .kobaScenarioNode ??
        null
      );
    },
    activeElementIdentity: deepestActiveElement,
    dispatchDeclaredEvent: (nodeId, eventName, detail) => {
      const node = findNode(request.plan.root, nodeId);
      const declared =
        node?.kind === 'component'
          ? node.component.events.find((event) => event.event === eventName)
          : undefined;
      element(nodeId)?.dispatchEvent(
        new CustomEvent(eventName, {
          bubbles: declared?.bubbles ?? true,
          cancelable: declared?.cancelable ?? false,
          composed: declared?.composed ?? true,
          detail
        })
      );
    }
  };
};

beforeEach(() => {
  document.body.replaceChildren();
});

defineScenarioAdapterConformance({
  runtime: 'react',
  createDriver,
  createRequest: (revision, locale) =>
    createScenarioAdapterRequest('react', revision, locale),
  focusNodeId: 'continue-action',
  eventNodeId: 'continue-action',
  localizedProps: [
    { nodeId: 'continue-action', prop: 'label' },
    { nodeId: 'back-action', prop: 'label' },
    { nodeId: 'validation-loading', prop: 'ariaLabel' }
  ]
});

it('resolves and executes the real named React export', async () => {
  const driver = createDriver();
  await driver.mount(createScenarioAdapterRequest('react', 1, 'pt-BR'));
  const button = driver.element('continue-action');

  expect(resolveReactScenarioExport('TgrButton')).toBe(
    TangerinaReact.TgrButton
  );
  expect(customElements.get('tgr-button')).toBeDefined();
  expect(button?.constructor).toBe(customElements.get('tgr-button'));
  expect(button?.shadowRoot?.textContent).toContain('Continuar');

  await driver.dispose();
});

it.each([
  [
    'wrong physical tag',
    ((props: Record<string, unknown>) =>
      createElement('div', props)) as ComponentType<Record<string, unknown>>
  ],
  [
    'missing physical host',
    (() => null) as ComponentType<Record<string, unknown>>
  ]
])('rejects a React export with %s', async (_label, replacement) => {
  const container = document.createElement('div');
  document.body.append(container);
  const eventTarget = new EventTarget();
  const signals: ScenarioExecutionSignal[] = [];
  eventTarget.addEventListener(KOBA_SCENARIO_READY_EVENT, (event) => {
    signals.push({ type: 'ready', detail: (event as CustomEvent).detail });
  });
  eventTarget.addEventListener(KOBA_SCENARIO_SETTLED_EVENT, (event) => {
    signals.push({ type: 'settled', detail: (event as CustomEvent).detail });
  });
  const adapter = createReactScenarioAdapter(container, {
    eventTarget,
    resolveComponent: (name) =>
      name === 'TgrButton' ? replacement : resolveReactScenarioExport(name)
  });

  await adapter.mount(createScenarioAdapterRequest('react', 1, 'pt-BR'));

  expect(container.childElementCount).toBe(0);
  expect(adapter.getState()).toMatchObject({
    status: 'failed',
    latest: { revision: 1 }
  });
  expect(signals).toHaveLength(1);
  expect(signals[0]).toMatchObject({
    type: 'settled',
    detail: {
      revision: 1,
      status: 'error',
      error: { code: 'RENDERER_FAILURE' }
    }
  });
});

it('renders real default and named React children without wrappers', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const request = createScenarioAdapterSemanticRequest('react');
  const adapter = createReactScenarioAdapter(container);
  await adapter.mount(request);
  const card = findNode(request.plan.root, 'review-card');
  if (card?.kind !== 'component') {
    throw new Error('Missing semantic React card fixture.');
  }
  const cardElement = container.querySelector<HTMLElement>(`#${card.domId}`);
  const expectedChildren = card.slots.flatMap((slot) =>
    slot.children.map((child) =>
      container.querySelector<HTMLElement>(`#${child.domId}`)
    )
  );

  expect([...cardElement!.children]).toEqual(expectedChildren);
  card.slots.forEach((slot) => {
    slot.children.forEach((child) => {
      expect(container.querySelector<HTMLElement>(`#${child.domId}`)?.slot).toBe(
        slot.name
      );
    });
  });
  expect(card.slots[0].children).toHaveLength(2);
  expect(card.slots[1].children).toHaveLength(2);

  adapter.dispose();
});

it('rejects a missing React export even when the raw custom element exists', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const request = structuredClone(
    createScenarioAdapterRequest('react', 1, 'pt-BR')
  );
  const button = findNode(request.plan.root, 'continue-action');
  if (
    button?.kind !== 'component' ||
    button.component.binding.runtime !== 'react'
  ) {
    throw new Error('Missing React button binding fixture.');
  }
  Object.assign(button.component.binding, { name: 'MissingReactExport' });
  Object.assign(request.plan, {
    fingerprint: fingerprintScenarioRenderPlan(request.plan)
  });
  Object.assign(request, { planFingerprint: request.plan.fingerprint });
  const adapter = createReactScenarioAdapter(container);

  expect(customElements.get(button.component.tag)).toBeDefined();
  await adapter.mount(request);

  expect(resolveReactScenarioExport('MissingReactExport')).toBeNull();
  expect(container.childElementCount).toBe(0);
  expect(adapter.getState()).toMatchObject({
    status: 'failed',
    latest: { revision: 1 }
  });
});

it('preserves the original CustomEvent detail and attributes nested events once', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const eventTarget = new EventTarget();
  const records: ScenarioEventDetail[] = [];
  eventTarget.addEventListener(KOBA_SCENARIO_COMPONENT_EVENT, (event) => {
    records.push((event as CustomEvent).detail);
  });
  const request = createScenarioAdapterRequest('react', 1, 'pt-BR');
  const button = findNode(request.plan.root, 'continue-action');
  const card = findNode(request.plan.root, 'review-card');
  if (button?.kind !== 'component' || card?.kind !== 'component') {
    throw new Error('Missing nested React event fixture.');
  }
  const eventName = button.component.events[0].event;
  expect(card.component.events.some((event) => event.event === eventName)).toBe(
    true
  );
  const adapter = createReactScenarioAdapter(container, { eventTarget });
  await adapter.mount(request);
  const detail = { nested: true };
  const original = new CustomEvent(eventName, {
    bubbles: true,
    composed: true,
    detail
  });

  container
    .querySelector(`[data-koba-scenario-node="${button.id}"]`)
    ?.dispatchEvent(original);

  expect(records).toHaveLength(1);
  expect(records[0]).toMatchObject({
    nodeId: button.id,
    componentKey: button.component.key,
    event: eventName
  });
  expect(records[0].detail).toBe(detail);
});

it('consumes in-place execution events and removes the boundary on dispose', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const requestTarget = new EventTarget();
  const eventTarget = new EventTarget();
  const application = mountReactScenarioApplication(
    container,
    createScenarioAdapterRequest('react', 1, 'pt-BR'),
    { requestTarget, eventTarget }
  );
  await application.ready;
  const initialButton = container.querySelector<HTMLElement>(
    '[data-koba-scenario-node="continue-action"]'
  );

  const settled = waitForSettledRevision(eventTarget, 2);
  requestTarget.dispatchEvent(
    new CustomEvent(KOBA_SCENARIO_EXECUTION_REQUEST_EVENT, {
      detail: createScenarioAdapterRequest('react', 2, 'en-US')
    })
  );
  await settled;

  expect(
    container.querySelector('[data-koba-scenario-node="continue-action"]')
  ).toBe(initialButton);
  expect(Reflect.get(initialButton!, 'label')).toBe('Continue');
  expect(application.getState()).toMatchObject({
    status: 'active',
    latest: { revision: 2 }
  });

  application.dispose();
  requestTarget.dispatchEvent(
    new CustomEvent(KOBA_SCENARIO_EXECUTION_REQUEST_EVENT, {
      detail: createScenarioAdapterRequest('react', 3, 'es')
    })
  );
  expect(container.childElementCount).toBe(0);
  expect(application.getState().status).toBe('disposed');
});

it('rejects a tampered request without mutating the DOM', async () => {
  const container = document.createElement('div');
  const sentinel = document.createElement('p');
  sentinel.textContent = 'preserve me';
  container.append(sentinel);
  document.body.append(container);
  const eventTarget = new EventTarget();
  const signals: ScenarioExecutionSignal[] = [];
  eventTarget.addEventListener(KOBA_SCENARIO_SETTLED_EVENT, (event) => {
    signals.push({ type: 'settled', detail: (event as CustomEvent).detail });
  });
  const request = structuredClone(
    createScenarioAdapterRequest('react', 1, 'pt-BR')
  );
  Object.assign(request.environment, { locale: 'en-US' });

  const adapter = createReactScenarioAdapter(container, { eventTarget });
  await adapter.mount(request);

  expect([...container.childNodes]).toEqual([sentinel]);
  expect(adapter.getState().status).toBe('idle');
  expect(signals).toHaveLength(1);
  expect(signals[0]).toMatchObject({
    type: 'settled',
    detail: {
      revision: 1,
      status: 'error',
      error: { code: 'INVALID_EXECUTION_REQUEST' }
    }
  });
});

it('rejects a non-React execution before mutating the DOM', async () => {
  const container = document.createElement('div');
  const sentinel = document.createElement('p');
  sentinel.textContent = 'preserve runtime boundary';
  container.append(sentinel);
  document.body.append(container);
  const eventTarget = new EventTarget();
  const signals: ScenarioExecutionSignal[] = [];
  eventTarget.addEventListener(KOBA_SCENARIO_SETTLED_EVENT, (event) => {
    signals.push({ type: 'settled', detail: (event as CustomEvent).detail });
  });
  const adapter = createReactScenarioAdapter(container, { eventTarget });

  await adapter.mount(createScenarioAdapterRequest('wc', 1, 'pt-BR'));

  expect([...container.childNodes]).toEqual([sentinel]);
  expect(adapter.getState().status).toBe('idle');
  expect(signals).toHaveLength(1);
  expect(signals[0]).toMatchObject({
    type: 'settled',
    detail: {
      runtime: 'wc',
      status: 'error',
      error: { code: 'INVALID_EXECUTION_REQUEST' }
    }
  });
});

it('turns component readiness rejection into a safe renderer failure', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const eventTarget = new EventTarget();
  const signals: ScenarioExecutionSignal[] = [];
  eventTarget.addEventListener(KOBA_SCENARIO_SETTLED_EVENT, (event) => {
    signals.push({ type: 'settled', detail: (event as CustomEvent).detail });
  });
  const nativeReflectGet = Reflect.get;
  const readiness = vi.spyOn(Reflect, 'get').mockImplementation(
    (target: object, propertyKey: PropertyKey, receiver?: unknown) => {
      if (
        target instanceof HTMLElement &&
        target.tagName === 'TGR-BUTTON' &&
        propertyKey === 'componentOnReady'
      ) {
        return () => Promise.reject(new Error('Rejected React hydration.'));
      }
      return receiver === undefined
        ? nativeReflectGet(target, propertyKey)
        : nativeReflectGet(target, propertyKey, receiver);
    }
  );
  const adapter = createReactScenarioAdapter(container, { eventTarget });

  try {
    await adapter.mount(createScenarioAdapterRequest('react', 1, 'pt-BR'));
  } finally {
    readiness.mockRestore();
  }

  expect(container.childElementCount).toBe(0);
  expect(adapter.getState().status).toBe('failed');
  expect(signals).toHaveLength(1);
  expect(signals[0]).toMatchObject({
    type: 'settled',
    detail: {
      revision: 1,
      status: 'error',
      error: { code: 'RENDERER_FAILURE' }
    }
  });
});

it('emits React readiness only after every physical host is hydrated', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const eventTarget = new EventTarget();
  let readySnapshot:
    | { readonly hydrated: boolean; readonly buttonText: string }
    | undefined;
  eventTarget.addEventListener(KOBA_SCENARIO_READY_EVENT, () => {
    const hosts = [
      ...container.querySelectorAll<HTMLElement>('[data-koba-scenario-node]')
    ];
    const button = container.querySelector<HTMLElement>(
      '[data-koba-scenario-node="continue-action"]'
    );
    readySnapshot = {
      hydrated: hosts.every((host) => host.classList.contains('hydrated')),
      buttonText: button?.shadowRoot?.textContent?.trim() ?? ''
    };
  });
  const adapter = createReactScenarioAdapter(container, { eventTarget });

  await adapter.mount(createScenarioAdapterRequest('react', 1, 'pt-BR'));

  expect(readySnapshot).toEqual({
    hydrated: true,
    buttonText: expect.stringContaining('Continuar')
  });
});

it('settles React rendering while the document is hidden', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const visibility = Object.getOwnPropertyDescriptor(document, 'visibilityState');
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    value: 'hidden'
  });
  const adapter = createReactScenarioAdapter(container);

  try {
    await adapter.mount(createScenarioAdapterRequest('react', 1, 'pt-BR'));
  } finally {
    if (visibility) {
      Object.defineProperty(document, 'visibilityState', visibility);
    } else {
      Reflect.deleteProperty(document, 'visibilityState');
    }
  }

  expect(adapter.getState()).toMatchObject({
    status: 'active',
    latest: { revision: 1 }
  });
});

it('uses a timed fallback when React requestAnimationFrame is throttled', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const requestFrame = vi
    .spyOn(window, 'requestAnimationFrame')
    .mockImplementation(() => 91);
  let cancelledFrame: number | null = null;
  const cancelFrame = vi
    .spyOn(window, 'cancelAnimationFrame')
    .mockImplementation((frame) => {
      cancelledFrame = frame;
    });
  const adapter = createReactScenarioAdapter(container);

  try {
    await adapter.mount(createScenarioAdapterRequest('react', 1, 'pt-BR'));
  } finally {
    requestFrame.mockRestore();
    cancelFrame.mockRestore();
  }

  expect(adapter.getState()).toMatchObject({
    status: 'active',
    latest: { revision: 1 }
  });
  expect(cancelledFrame).toBe(91);
});

it('rebuilds the committed React tree after an update effect throws', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const eventTarget = new EventTarget();
  const signals: ScenarioExecutionSignal[] = [];
  eventTarget.addEventListener(KOBA_SCENARIO_SETTLED_EVENT, (event) => {
    signals.push({ type: 'settled', detail: (event as CustomEvent).detail });
  });
  const adapter = createReactScenarioAdapter(container, { eventTarget });
  await adapter.mount(createScenarioAdapterRequest('react', 1, 'pt-BR'));
  const previousButton = container.querySelector<HTMLElement>(
    '[data-koba-scenario-node="continue-action"]'
  );
  const previousControl = previousButton?.shadowRoot?.querySelector<HTMLElement>(
    'button, a, input, select, textarea, [tabindex]'
  );
  previousControl?.focus();
  let currentLabel = Reflect.get(previousButton!, 'label');
  Object.defineProperty(previousButton!, 'label', {
    configurable: true,
    get: () => currentLabel,
    set: (value: unknown) => {
      if (value === 'Continue') {
        throw new TypeError('Rejected React wrapper property effect.');
      }
      currentLabel = value;
    }
  });
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const suppressExpectedError = (event: ErrorEvent): void => {
    if (event.error instanceof TypeError) {
      event.preventDefault();
    }
  };
  window.addEventListener('error', suppressExpectedError);

  try {
    await adapter.update(createScenarioAdapterRequest('react', 2, 'en-US'));
  } finally {
    window.removeEventListener('error', suppressExpectedError);
    consoleError.mockRestore();
  }

  const restoredButton = container.querySelector<HTMLElement>(
    '[data-koba-scenario-node="continue-action"]'
  );
  expect(restoredButton).not.toBe(previousButton);
  expect(Reflect.get(restoredButton!, 'label')).toBe('Continuar');
  expect(deepestActiveElement()).not.toBe(previousControl);
  expect(deepestActiveElement()?.tagName).toBe(previousControl?.tagName);
  expect(container.firstElementChild?.getAttribute('lang')).toBe('pt-BR');
  expect(adapter.getState()).toMatchObject({
    status: 'failed',
    latest: { revision: 2 },
    committed: { revision: 1, environment: { locale: 'pt-BR' } }
  });
  expect(signals.at(-1)).toMatchObject({
    type: 'settled',
    detail: {
      revision: 2,
      status: 'error',
      error: { code: 'ENVIRONMENT_UPDATE_FAILURE' }
    }
  });
});

it('discards a contaminated React root when an update is superseded', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const adapter = createReactScenarioAdapter(container);
  await adapter.mount(createScenarioAdapterRequest('react', 1, 'pt-BR'));
  const previousButton = container.querySelector<HTMLElement>(
    '[data-koba-scenario-node="continue-action"]'
  );
  const previousBackButton = container.querySelector<HTMLElement>(
    '[data-koba-scenario-node="back-action"]'
  );
  const previousControl = previousButton?.shadowRoot?.querySelector<HTMLElement>(
    'button, a, input, select, textarea, [tabindex]'
  );
  previousControl?.focus();
  const neverSettles = new Promise<never>(() => undefined);
  const nativeReflectGet = Reflect.get;
  const readiness = vi.spyOn(Reflect, 'get').mockImplementation(
    (target: object, propertyKey: PropertyKey, receiver?: unknown) => {
      if (target === previousButton && propertyKey === 'componentOnReady') {
        return () => neverSettles;
      }
      return receiver === undefined
        ? nativeReflectGet(target, propertyKey)
        : nativeReflectGet(target, propertyKey, receiver);
    }
  );
  let currentLabel = Reflect.get(previousButton!, 'label');
  Object.defineProperty(previousButton!, 'label', {
    configurable: true,
    get: () => currentLabel,
    set: (value: unknown) => {
      if (value === 'Continue') {
        previousBackButton?.setAttribute(
          'data-superseded-react-effect',
          'revision-2'
        );
      }
      currentLabel = value;
    }
  });

  try {
    const revision2 = adapter.update(
      createScenarioAdapterRequest('react', 2, 'en-US')
    );
    expect(
      previousBackButton?.getAttribute('data-superseded-react-effect')
    ).toBe('revision-2');
    const revision3 = adapter.update(
      createScenarioAdapterRequest('react', 3, 'es')
    );
    await revision2;
    await revision3;
  } finally {
    readiness.mockRestore();
  }

  const committedButton = container.querySelector<HTMLElement>(
    '[data-koba-scenario-node="continue-action"]'
  );
  const committedBackButton = container.querySelector<HTMLElement>(
    '[data-koba-scenario-node="back-action"]'
  );
  expect(committedButton).not.toBe(previousButton);
  expect(committedBackButton).not.toBe(previousBackButton);
  expect(
    committedBackButton?.hasAttribute('data-superseded-react-effect')
  ).toBe(false);
  expect(deepestActiveElement()?.tagName).toBe(previousControl?.tagName);
  expect(adapter.getState()).toMatchObject({
    status: 'active',
    latest: { revision: 3 },
    committed: { environment: { locale: 'es' } }
  });
});

it('rejects invalid pending transitions without cancelling valid React work', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const eventTarget = new EventTarget();
  const signals: ScenarioExecutionSignal[] = [];
  eventTarget.addEventListener(KOBA_SCENARIO_SETTLED_EVENT, (event) => {
    signals.push({ type: 'settled', detail: (event as CustomEvent).detail });
  });
  let release!: () => void;
  const barrier = new Promise<void>((resolve) => {
    release = resolve;
  });
  const nativeReflectGet = Reflect.get;
  let blockedHost: HTMLElement | null = null;
  const readiness = vi.spyOn(Reflect, 'get').mockImplementation(
    (target: object, propertyKey: PropertyKey, receiver?: unknown) => {
      if (
        target instanceof HTMLElement &&
        target.tagName === 'TGR-BUTTON' &&
        propertyKey === 'componentOnReady'
      ) {
        blockedHost ??= target;
        if (target === blockedHost) {
          return () => barrier;
        }
      }
      return receiver === undefined
        ? nativeReflectGet(target, propertyKey)
        : nativeReflectGet(target, propertyKey, receiver);
    }
  );
  const adapter = createReactScenarioAdapter(container, { eventTarget });

  try {
    const mounting = adapter.mount(
      createScenarioAdapterRequest('react', 1, 'pt-BR')
    );
    await adapter.update(
      createScenarioAdapterRequest('react', 2, 'en-US')
    );
    expect(adapter.getState()).toMatchObject({
      status: 'pending',
      latest: { revision: 1 }
    });
    release();
    await mounting;
  } finally {
    readiness.mockRestore();
  }

  expect(adapter.getState()).toMatchObject({
    status: 'active',
    latest: { revision: 1 }
  });
  expect(
    signals.map((signal) => [
      signal.detail.revision,
      signal.type === 'settled' ? signal.detail.status : 'ready-signal'
    ])
  ).toEqual([
    [2, 'error'],
    [1, 'ready']
  ]);
});

it('keeps an unsettled React update when a direct mount is rejected', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const eventTarget = new EventTarget();
  const settled: Array<readonly [number, string]> = [];
  eventTarget.addEventListener(KOBA_SCENARIO_SETTLED_EVENT, (event) => {
    const detail = (event as CustomEvent).detail;
    settled.push([detail.revision, detail.status]);
  });
  const adapter = createReactScenarioAdapter(container, { eventTarget });
  await adapter.mount(createScenarioAdapterRequest('react', 1, 'pt-BR'));
  settled.length = 0;
  const button = container.querySelector<HTMLElement>(
    '[data-koba-scenario-node="continue-action"]'
  );
  let release!: () => void;
  const barrier = new Promise<void>((resolve) => {
    release = resolve;
  });
  const nativeReflectGet = Reflect.get;
  const readiness = vi.spyOn(Reflect, 'get').mockImplementation(
    (target: object, propertyKey: PropertyKey, receiver?: unknown) => {
      if (target === button && propertyKey === 'componentOnReady') {
        return () => barrier;
      }
      return receiver === undefined
        ? nativeReflectGet(target, propertyKey)
        : nativeReflectGet(target, propertyKey, receiver);
    }
  );

  try {
    const updating = adapter.update(
      createScenarioAdapterRequest('react', 2, 'en-US')
    );
    await adapter.mount(createScenarioAdapterRequest('react', 3, 'es'));
    expect(adapter.getState()).toMatchObject({
      status: 'pending',
      latest: { revision: 2 },
      committed: { revision: 1 }
    });
    release();
    await updating;
  } finally {
    readiness.mockRestore();
  }

  expect(adapter.getState()).toMatchObject({
    status: 'active',
    latest: { revision: 2 },
    committed: { environment: { locale: 'en-US' } }
  });
  expect(settled).toEqual([
    [3, 'error'],
    [2, 'ready']
  ]);
});

it('rejects retry while React is active without changing the committed tree', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const eventTarget = new EventTarget();
  const signals: ScenarioExecutionSignal[] = [];
  eventTarget.addEventListener(KOBA_SCENARIO_SETTLED_EVENT, (event) => {
    signals.push({ type: 'settled', detail: (event as CustomEvent).detail });
  });
  const adapter = createReactScenarioAdapter(container, { eventTarget });
  await adapter.mount(createScenarioAdapterRequest('react', 1, 'pt-BR'));
  signals.length = 0;
  const root = container.firstElementChild;

  await adapter.retry(createScenarioAdapterRequest('react', 2, 'en-US'));

  expect(container.firstElementChild).toBe(root);
  expect(adapter.getState()).toMatchObject({
    status: 'active',
    latest: { revision: 1 },
    committed: { environment: { locale: 'pt-BR' } }
  });
  expect(signals).toHaveLength(1);
  expect(signals[0]).toMatchObject({
    type: 'settled',
    detail: {
      revision: 2,
      status: 'error',
      error: { code: 'INVALID_EXECUTION_REQUEST' }
    }
  });
});

it('defers unmount safely when dispose is called from a React commit effect', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const eventTarget = new EventTarget();
  const signals: ScenarioExecutionSignal[] = [];
  eventTarget.addEventListener(KOBA_SCENARIO_READY_EVENT, (event) => {
    signals.push({ type: 'ready', detail: (event as CustomEvent).detail });
  });
  eventTarget.addEventListener(KOBA_SCENARIO_SETTLED_EVENT, (event) => {
    signals.push({ type: 'settled', detail: (event as CustomEvent).detail });
  });
  const adapter = createReactScenarioAdapter(container, { eventTarget });
  let disposed = false;
  await adapter.mount(createScenarioAdapterRequest('react', 1, 'pt-BR'));
  signals.length = 0;
  const button = container.querySelector<HTMLElement>(
    '[data-koba-scenario-node="continue-action"]'
  );
  let currentLabel = Reflect.get(button!, 'label');
  Object.defineProperty(button!, 'label', {
    configurable: true,
    get: () => currentLabel,
    set: (value: unknown) => {
      if (!disposed && value === 'Continue') {
        disposed = true;
        adapter.dispose();
      }
      currentLabel = value;
    }
  });

  await adapter.update(createScenarioAdapterRequest('react', 2, 'en-US'));

  expect(disposed).toBe(true);
  expect(adapter.getState().status).toBe('disposed');
  expect(container.childElementCount).toBe(0);
  expect(signals).toHaveLength(0);
});

it('owns the verified request after mount instead of retaining sender references', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const request = structuredClone(
    createScenarioAdapterRequest('react', 1, 'pt-BR')
  );
  const adapter = createReactScenarioAdapter(container);
  await adapter.mount(request);
  const button = container.querySelector<HTMLElement>(
    '[data-koba-scenario-node="continue-action"]'
  );
  const component = findNode(request.plan.root, 'continue-action');
  if (component?.kind !== 'component') {
    throw new Error('Missing React continue action fixture.');
  }

  Object.assign(request.environment, { locale: 'en-US' });
  (component.localizedProps.label as Record<string, string>)['pt-BR'] =
    'Mutated outside the adapter';

  expect(button?.lang).toBe('pt-BR');
  expect(Reflect.get(button!, 'label')).toBe('Continuar');
  expect(adapter.getState()).toMatchObject({
    status: 'active',
    committed: { environment: { locale: 'pt-BR' } }
  });
});

it('keeps application.ready pending until a superseding revision settles', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const requestTarget = new EventTarget();
  const eventTarget = new EventTarget();
  const signals: ScenarioExecutionSignal[] = [];
  eventTarget.addEventListener(KOBA_SCENARIO_READY_EVENT, (event) => {
    signals.push({ type: 'ready', detail: (event as CustomEvent).detail });
  });
  eventTarget.addEventListener(KOBA_SCENARIO_SETTLED_EVENT, (event) => {
    signals.push({ type: 'settled', detail: (event as CustomEvent).detail });
  });
  const neverSettles = new Promise<never>(() => undefined);
  const nativeReflectGet = Reflect.get;
  let blockedHost: HTMLElement | null = null;
  const readiness = vi.spyOn(Reflect, 'get').mockImplementation(
    (target: object, propertyKey: PropertyKey, receiver?: unknown) => {
      if (
        target instanceof HTMLElement &&
        target.tagName === 'TGR-BUTTON' &&
        propertyKey === 'componentOnReady'
      ) {
        blockedHost ??= target;
        if (target === blockedHost) {
          return () => neverSettles;
        }
      }
      return receiver === undefined
        ? nativeReflectGet(target, propertyKey)
        : nativeReflectGet(target, propertyKey, receiver);
    }
  );
  const application = mountReactScenarioApplication(
    container,
    createScenarioAdapterRequest('react', 1, 'pt-BR'),
    { requestTarget, eventTarget }
  );

  try {
    requestTarget.dispatchEvent(
      new CustomEvent(KOBA_SCENARIO_EXECUTION_REQUEST_EVENT, {
        detail: createScenarioAdapterRequest('react', 2, 'en-US')
      })
    );
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error('React application did not reach quiescence.')),
        500
      );
      application.ready.then(
        () => {
          clearTimeout(timeout);
          resolve();
        },
        (error: unknown) => {
          clearTimeout(timeout);
          reject(error);
        }
      );
    });
  } finally {
    readiness.mockRestore();
  }

  expect(application.getState()).toMatchObject({
    status: 'active',
    latest: { revision: 2 },
    committed: { revision: 2, environment: { locale: 'en-US' } }
  });
  expect(signals.map(({ type, detail }) => [type, detail.revision])).toEqual([
    ['ready', 2],
    ['settled', 2]
  ]);
  application.dispose();
});

it('suppresses stale revisions in a reentrant React request burst', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const requestTarget = new EventTarget();
  const eventTarget = new EventTarget();
  const settledRevisions: number[] = [];
  eventTarget.addEventListener(KOBA_SCENARIO_SETTLED_EVENT, (event) => {
    settledRevisions.push((event as CustomEvent).detail.revision);
  });
  const application = mountReactScenarioApplication(
    container,
    createScenarioAdapterRequest('react', 1, 'pt-BR'),
    { requestTarget, eventTarget }
  );
  await application.ready;
  const button = container.querySelector<HTMLElement>(
    '[data-koba-scenario-node="continue-action"]'
  );
  let currentLabel = Reflect.get(button!, 'label');
  let dispatched = false;
  Object.defineProperty(button!, 'label', {
    configurable: true,
    get: () => currentLabel,
    set: (value: unknown) => {
      if (!dispatched && value === 'Continue') {
        dispatched = true;
        [
          createScenarioAdapterRequest('react', 4, 'es'),
          createScenarioAdapterRequest('react', 3, 'pt-BR')
        ].forEach((request) =>
          requestTarget.dispatchEvent(
            new CustomEvent(KOBA_SCENARIO_EXECUTION_REQUEST_EVENT, {
              detail: request
            })
          )
        );
      }
      currentLabel = value;
    }
  });

  const settled = waitForSettledRevision(eventTarget, 4);
  requestTarget.dispatchEvent(
    new CustomEvent(KOBA_SCENARIO_EXECUTION_REQUEST_EVENT, {
      detail: createScenarioAdapterRequest('react', 2, 'en-US')
    })
  );
  await settled;

  expect(application.getState()).toMatchObject({
    status: 'active',
    latest: { revision: 4 },
    committed: { environment: { locale: 'es' } }
  });
  expect(settledRevisions).toEqual([1, 4]);
  application.dispose();
});

it('retries a failed React update from the next execution request', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const requestTarget = new EventTarget();
  const eventTarget = new EventTarget();
  const application = mountReactScenarioApplication(
    container,
    createScenarioAdapterRequest('react', 1, 'pt-BR'),
    { requestTarget, eventTarget }
  );
  await application.ready;
  const button = container.querySelector<HTMLElement>(
    '[data-koba-scenario-node="continue-action"]'
  );
  const nativeReflectGet = Reflect.get;
  const readiness = vi.spyOn(Reflect, 'get').mockImplementation(
    (target: object, propertyKey: PropertyKey, receiver?: unknown) => {
      if (target === button && propertyKey === 'componentOnReady') {
        return () => Promise.reject(new Error('Rejected React update.'));
      }
      return receiver === undefined
        ? nativeReflectGet(target, propertyKey)
        : nativeReflectGet(target, propertyKey, receiver);
    }
  );

  try {
    const failed = waitForSettledRevision(eventTarget, 2);
    requestTarget.dispatchEvent(
      new CustomEvent(KOBA_SCENARIO_EXECUTION_REQUEST_EVENT, {
        detail: createScenarioAdapterRequest('react', 2, 'en-US')
      })
    );
    await failed;
  } finally {
    readiness.mockRestore();
  }
  expect(application.getState()).toMatchObject({
    status: 'failed',
    committed: { revision: 1 }
  });

  const retried = waitForSettledRevision(eventTarget, 3);
  requestTarget.dispatchEvent(
    new CustomEvent(KOBA_SCENARIO_EXECUTION_REQUEST_EVENT, {
      detail: createScenarioAdapterRequest('react', 3, 'es')
    })
  );
  await retried;

  expect(application.getState()).toMatchObject({
    status: 'active',
    latest: { revision: 3 },
    committed: { environment: { locale: 'es' } }
  });
  expect(container.firstElementChild?.getAttribute('lang')).toBe('es');
  application.dispose();
});

it.each([
  ['restores the scenario focus', 'scenario'],
  ['keeps focus claimed by the shell', 'shell'],
  ['does not reclaim focus from the parent frame', 'parent']
] as const)(
  'supersedes a request during React recovery and %s',
  async (_label, focusOwner) => {
    const container = document.createElement('div');
    const shellControl = document.createElement('button');
    shellControl.textContent = 'Shell recovery control';
    document.body.append(container, shellControl);
    const requestTarget = new EventTarget();
    const eventTarget = new EventTarget();
    const settledRevisions: number[] = [];
    eventTarget.addEventListener(KOBA_SCENARIO_SETTLED_EVENT, (event) => {
      settledRevisions.push((event as CustomEvent).detail.revision);
    });
    const RealButton = resolveReactScenarioExport('TgrButton');
    if (!RealButton) {
      throw new Error('Missing real TgrButton React export.');
    }
    let dispatchDuringRecovery = false;
    const ReentrantButton = (props: Record<string, unknown>) => {
      useLayoutEffect(() => {
        if (!dispatchDuringRecovery) {
          return;
        }
        dispatchDuringRecovery = false;
        if (focusOwner === 'shell') {
          shellControl.focus();
        }
        requestTarget.dispatchEvent(
          new CustomEvent(KOBA_SCENARIO_EXECUTION_REQUEST_EVENT, {
            detail: createScenarioAdapterRequest('react', 3, 'es')
          })
        );
      }, []);
      return createElement(RealButton, props);
    };
    const application = mountReactScenarioApplication(
      container,
      createScenarioAdapterRequest('react', 1, 'pt-BR'),
      {
        requestTarget,
        eventTarget,
        resolveComponent: (name) =>
          name === 'TgrButton'
            ? ReentrantButton
            : resolveReactScenarioExport(name)
      }
    );
    await application.ready;
    const previousButton = container.querySelector<HTMLElement>(
      '[data-koba-scenario-node="continue-action"]'
    );
    const previousControl =
      previousButton?.shadowRoot?.querySelector<HTMLElement>(
        'button, [tabindex]'
      );
    expect(previousControl).toBeInstanceOf(HTMLElement);
    previousControl?.focus();
    const nativeReflectGet = Reflect.get;
    const readiness = vi.spyOn(Reflect, 'get').mockImplementation(
      (target: object, propertyKey: PropertyKey, receiver?: unknown) => {
        if (target === previousButton && propertyKey === 'componentOnReady') {
          return () => Promise.reject(new Error('Trigger React recovery.'));
        }
        return receiver === undefined
          ? nativeReflectGet(target, propertyKey)
          : nativeReflectGet(target, propertyKey, receiver);
      }
    );

    const restoreEmbeddedFocus =
      focusOwner === 'parent'
        ? emulateEmbeddedDocumentWithoutFocus(document)
        : () => undefined;
    try {
      dispatchDuringRecovery = true;
      const settled = waitForSettledRevision(eventTarget, 3);
      requestTarget.dispatchEvent(
        new CustomEvent(KOBA_SCENARIO_EXECUTION_REQUEST_EVENT, {
          detail: createScenarioAdapterRequest('react', 2, 'en-US')
        })
      );
      await settled;
    } finally {
      readiness.mockRestore();
      restoreEmbeddedFocus();
    }

    expect(application.getState()).toMatchObject({
      status: 'active',
      latest: { revision: 3 },
      committed: { environment: { locale: 'es' } }
    });
    expect(settledRevisions).toEqual([1, 3]);
    if (focusOwner === 'shell') {
      expect(document.activeElement).toBe(shellControl);
    } else if (focusOwner === 'parent') {
      expect(container.contains(document.activeElement)).toBe(false);
    } else {
      expect(
        document.activeElement instanceof HTMLElement
          ? document.activeElement.dataset.kobaScenarioNode
          : null
      ).toBe('continue-action');
      expect(deepestActiveElement()?.tagName).toBe(previousControl?.tagName);
    }
    application.dispose();
  }
);

it('does not restore React scenario focus after the user focuses the shell', async () => {
  const container = document.createElement('div');
  const shellControl = document.createElement('button');
  shellControl.textContent = 'Shell control';
  document.body.append(container, shellControl);
  const adapter = createReactScenarioAdapter(container);
  await adapter.mount(createScenarioAdapterRequest('react', 1, 'pt-BR'));
  const button = container.querySelector<HTMLElement>(
    '[data-koba-scenario-node="continue-action"]'
  );
  button?.shadowRoot
    ?.querySelector<HTMLElement>('button, [tabindex]')
    ?.focus();
  let rejectReadiness!: (reason: unknown) => void;
  const barrier = new Promise<never>((_resolve, reject) => {
    rejectReadiness = reject;
  });
  const nativeReflectGet = Reflect.get;
  const readiness = vi.spyOn(Reflect, 'get').mockImplementation(
    (target: object, propertyKey: PropertyKey, receiver?: unknown) => {
      if (target === button && propertyKey === 'componentOnReady') {
        return () => barrier;
      }
      return receiver === undefined
        ? nativeReflectGet(target, propertyKey)
        : nativeReflectGet(target, propertyKey, receiver);
    }
  );

  try {
    const update = adapter.update(
      createScenarioAdapterRequest('react', 2, 'en-US')
    );
    shellControl.focus();
    rejectReadiness(new Error('Delayed React renderer failure.'));
    await update;
  } finally {
    readiness.mockRestore();
  }

  expect(document.activeElement).toBe(shellControl);
  expect(adapter.getState()).toMatchObject({
    status: 'failed',
    committed: { revision: 1 }
  });
});

it('does not steal shell focus while the committed React tree rebuilds', async () => {
  const container = document.createElement('div');
  const shellControl = document.createElement('button');
  shellControl.textContent = 'Shell control during rebuild';
  document.body.append(container, shellControl);
  const adapter = createReactScenarioAdapter(container);
  await adapter.mount(createScenarioAdapterRequest('react', 1, 'pt-BR'));
  const previousButton = container.querySelector<HTMLElement>(
    '[data-koba-scenario-node="continue-action"]'
  );
  previousButton?.shadowRoot
    ?.querySelector<HTMLElement>('button, [tabindex]')
    ?.focus();
  let releaseRecovery!: () => void;
  const recoveryBarrier = new Promise<void>((resolve) => {
    releaseRecovery = resolve;
  });
  let recoveryStartedResolve!: () => void;
  const recoveryStarted = new Promise<void>((resolve) => {
    recoveryStartedResolve = resolve;
  });
  const nativeReflectGet = Reflect.get;
  let recoveryObserved = false;
  const readiness = vi.spyOn(Reflect, 'get').mockImplementation(
    (target: object, propertyKey: PropertyKey, receiver?: unknown) => {
      if (
        target instanceof HTMLElement &&
        target.dataset.kobaScenarioNode === 'continue-action' &&
        propertyKey === 'componentOnReady'
      ) {
        if (target === previousButton) {
          return () => Promise.reject(new Error('Trigger React rebuild.'));
        }
        return () => {
          if (!recoveryObserved) {
            recoveryObserved = true;
            recoveryStartedResolve();
          }
          return recoveryBarrier;
        };
      }
      return receiver === undefined
        ? nativeReflectGet(target, propertyKey)
        : nativeReflectGet(target, propertyKey, receiver);
    }
  );

  try {
    const update = adapter.update(
      createScenarioAdapterRequest('react', 2, 'en-US')
    );
    await recoveryStarted;
    shellControl.focus();
    releaseRecovery();
    await update;
  } finally {
    readiness.mockRestore();
  }

  expect(document.activeElement).toBe(shellControl);
  expect(adapter.getState()).toMatchObject({
    status: 'failed',
    committed: { revision: 1 }
  });
});

it('stops React settlement when a ready listener disposes the adapter', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const eventTarget = new EventTarget();
  const emitted: string[] = [];
  const adapter = createReactScenarioAdapter(container, { eventTarget });
  eventTarget.addEventListener(KOBA_SCENARIO_READY_EVENT, () => {
    emitted.push('ready');
    adapter.dispose();
  });
  eventTarget.addEventListener(KOBA_SCENARIO_SETTLED_EVENT, () => {
    emitted.push('settled');
  });

  await adapter.mount(createScenarioAdapterRequest('react', 1, 'pt-BR'));

  expect(emitted).toEqual(['ready']);
  expect(adapter.getState().status).toBe('disposed');
  expect(container.childElementCount).toBe(0);
});

it('supports a fresh React scenario mount without duplicate event listeners', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const eventTarget = new EventTarget();
  const records: ScenarioEventDetail[] = [];
  eventTarget.addEventListener(KOBA_SCENARIO_COMPONENT_EVENT, (event) => {
    records.push((event as CustomEvent).detail);
  });
  const first = mountReactScenarioApplication(
    container,
    createScenarioAdapterRequest('react', 1, 'pt-BR'),
    { eventTarget }
  );
  await first.ready;
  first.dispose();

  const second = mountReactScenarioApplication(
    container,
    createScenarioAdapterRequest('react', 1, 'en-US', 'second-react-session'),
    { eventTarget }
  );
  await second.ready;
  container
    .querySelector('[data-koba-scenario-node="continue-action"]')
    ?.dispatchEvent(
      new CustomEvent('tgrClick', { bubbles: true, composed: true })
    );

  expect(records).toHaveLength(1);
  expect(records[0].sessionId).toBe('second-react-session');
  second.dispose();
});

it('isolates the inactive scenario lifecycle from the existing React root', async () => {
  const applicationName = 'koba-react-scenario-test';
  const mountContainer = document.createElement('div');
  mountContainer.id = `single-spa-application:${applicationName}`;
  document.body.append(mountContainer);
  const props = {
    name: applicationName,
    scenarioExecution: createScenarioAdapterRequest('react', 1, 'pt-BR')
  };

  await mountReactScenarioLifecycle(props);

  expect(
    mountContainer.querySelector('[data-koba-react-scenario-host]')
  ).not.toBeNull();
  expect(
    mountContainer.querySelector(
      '[data-koba-scenario-node="continue-action"]'
    )
  ).not.toBeNull();
  expect(mountContainer.textContent).not.toContain('Playground React');

  unmountReactScenarioLifecycle();

  expect(mountContainer).toBeEmptyDOMElement();
});
