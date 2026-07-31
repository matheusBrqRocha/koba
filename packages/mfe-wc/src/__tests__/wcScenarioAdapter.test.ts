import { defineCustomElements } from '@gol-smiles/tangerina-web-core/components';
import {
  KOBA_SCENARIO_COMPONENT_EVENT,
  KOBA_SCENARIO_EXECUTION_REQUEST_EVENT,
  KOBA_SCENARIO_READY_EVENT,
  KOBA_SCENARIO_SETTLED_EVENT,
  verifyScenarioExecutionRequest,
  type ScenarioEventDetail,
  type ScenarioExecutionSignal,
  type ScenarioPlanNode
} from '@koba/contract';
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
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
  createWcScenarioAdapter,
  mountWcScenarioApplication
} from '../scenarios/wcScenarioAdapter';
import { createWcScenarioTree } from '../scenarios/wcScenarioRenderer';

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
  let request = createScenarioAdapterRequest('wc', 1, 'pt-BR');
  const adapter = createWcScenarioAdapter(container, { eventTarget });

  eventTarget.addEventListener(KOBA_SCENARIO_READY_EVENT, (event) => {
    signals.push({
      type: 'ready',
      detail: (event as CustomEvent).detail
    });
  });
  eventTarget.addEventListener(KOBA_SCENARIO_SETTLED_EVENT, (event) => {
    signals.push({
      type: 'settled',
      detail: (event as CustomEvent).detail
    });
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

beforeAll(() => {
  defineCustomElements();
});

beforeEach(() => {
  document.body.replaceChildren();
});

defineScenarioAdapterConformance({
  runtime: 'wc',
  createDriver,
  createRequest: (revision, locale) =>
    createScenarioAdapterRequest('wc', revision, locale),
  focusNodeId: 'continue-action',
  eventNodeId: 'continue-action',
  localizedProps: [
    { nodeId: 'continue-action', prop: 'label' },
    { nodeId: 'back-action', prop: 'label' },
    { nodeId: 'validation-loading', prop: 'ariaLabel' }
  ]
});

it('uses the registered Tangerina constructor selected by the WC binding', async () => {
  const driver = createDriver();
  const request = createScenarioAdapterRequest('wc', 1, 'pt-BR');
  await driver.mount(request);
  const button = driver.element('continue-action');

  expect(customElements.get('tgr-button')).toBeDefined();
  expect(button?.constructor).toBe(customElements.get('tgr-button'));

  await driver.dispose();
});

it('consumes in-place execution events and removes that boundary on dispose', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const requestTarget = new EventTarget();
  const eventTarget = new EventTarget();
  const application = mountWcScenarioApplication(
    container,
    createScenarioAdapterRequest('wc', 1, 'pt-BR'),
    { requestTarget, eventTarget }
  );
  await application.ready;
  const initialButton = container.querySelector<HTMLElement>(
    '[data-koba-scenario-node="continue-action"]'
  );

  const settled = waitForSettledRevision(eventTarget, 2);
  requestTarget.dispatchEvent(
    new CustomEvent(KOBA_SCENARIO_EXECUTION_REQUEST_EVENT, {
      detail: createScenarioAdapterRequest('wc', 2, 'en-US')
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
      detail: createScenarioAdapterRequest('wc', 3, 'es')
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
    createScenarioAdapterRequest('wc', 1, 'pt-BR')
  );
  Object.assign(request.environment, { locale: 'en-US' });

  const adapter = createWcScenarioAdapter(container, { eventTarget });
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

it('reports an initial renderer failure without exposing a partial tree', async () => {
  const container = document.createElement('div');
  const eventTarget = new EventTarget();
  const signals: ScenarioExecutionSignal[] = [];
  eventTarget.addEventListener(KOBA_SCENARIO_SETTLED_EVENT, (event) => {
    signals.push({ type: 'settled', detail: (event as CustomEvent).detail });
  });
  const registeredGet = customElements.get.bind(customElements);
  const registration = vi
    .spyOn(customElements, 'get')
    .mockImplementation((name) =>
      name === 'tgr-button' ? undefined : registeredGet(name)
    );

  try {
    const adapter = createWcScenarioAdapter(container, { eventTarget });
    await adapter.mount(createScenarioAdapterRequest('wc', 1, 'pt-BR'));

    expect(container.childElementCount).toBe(0);
    expect(adapter.getState().status).toBe('failed');
    expect(signals).toHaveLength(1);
    expect(signals[0]).toMatchObject({
      type: 'settled',
      detail: {
        status: 'error',
        error: { code: 'RENDERER_FAILURE' }
      }
    });
  } finally {
    registration.mockRestore();
  }
});

it('turns an asynchronous component readiness failure into a safe renderer error', async () => {
  const container = document.createElement('div');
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
        return () =>
          Promise.reject(new Error('Simulated asynchronous render failure.'));
      }
      return receiver === undefined
        ? nativeReflectGet(target, propertyKey)
        : nativeReflectGet(target, propertyKey, receiver);
    }
  );
  const adapter = createWcScenarioAdapter(container, { eventTarget });

  try {
    await adapter.mount(createScenarioAdapterRequest('wc', 1, 'pt-BR'));
  } finally {
    readiness.mockRestore();
  }

  expect(container.childElementCount).toBe(0);
  expect(adapter.getState().status).toBe('failed');
  expect(signals).toHaveLength(1);
  expect(signals[0]).toMatchObject({
    type: 'settled',
    detail: {
      status: 'error',
      error: {
        code: 'RENDERER_FAILURE',
        message: 'Não foi possível renderizar o cenário.'
      }
    }
  });
});

it('rebuilds committed content after cross-component setter effects', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const eventTarget = new EventTarget();
  const signals: ScenarioExecutionSignal[] = [];
  eventTarget.addEventListener(KOBA_SCENARIO_SETTLED_EVENT, (event) => {
    signals.push({ type: 'settled', detail: (event as CustomEvent).detail });
  });
  const adapter = createWcScenarioAdapter(container, { eventTarget });
  const initialRequest = createScenarioAdapterRequest('wc', 1, 'pt-BR');
  await adapter.mount(initialRequest);
  const button = container.querySelector<HTMLElement>(
    '[data-koba-scenario-node="continue-action"]'
  );
  const backButton = container.querySelector<HTMLElement>(
    '[data-koba-scenario-node="back-action"]'
  );
  const loading = container.querySelector<HTMLElement>(
    '[data-koba-scenario-node="validation-loading"]'
  );
  const root = container.firstElementChild as HTMLElement;
  const title = container.querySelector<HTMLElement>(
    `#${initialRequest.plan.root.domId}--title`
  );
  const previousTitle = title?.textContent;
  const previousLabel = Reflect.get(button!, 'label');
  const previousBackLabel = Reflect.get(backButton!, 'label');
  const previousLoadingLabel = Reflect.get(loading!, 'ariaLabel');
  const focusedControl = button?.shadowRoot?.querySelector<HTMLElement>(
    'button, a, input, select, textarea, [tabindex]'
  );
  focusedControl?.focus();
  expect(button?.shadowRoot?.activeElement).toBe(focusedControl);
  const nativeReflectSet = Reflect.set;
  const set = vi.spyOn(Reflect, 'set').mockImplementation(
    (target: object, propertyKey: PropertyKey, value: unknown, receiver?: unknown) => {
      if (target === button && propertyKey === 'label' && value === 'Continue') {
        nativeReflectSet(backButton!, 'label', 'Cross-component effect');
      }
      if (
        target === loading &&
        propertyKey === 'ariaLabel' &&
        value === 'Validating information'
      ) {
        throw new TypeError('Simulated component setter failure.');
      }
      return receiver === undefined
        ? nativeReflectSet(target, propertyKey, value)
        : nativeReflectSet(target, propertyKey, value, receiver);
    }
  );

  try {
    await adapter.update(createScenarioAdapterRequest('wc', 2, 'en-US'));
  } finally {
    set.mockRestore();
  }

  const restoredButton = container.querySelector<HTMLElement>(
    '[data-koba-scenario-node="continue-action"]'
  );
  const restoredBackButton = container.querySelector<HTMLElement>(
    '[data-koba-scenario-node="back-action"]'
  );
  const restoredLoading = container.querySelector<HTMLElement>(
    '[data-koba-scenario-node="validation-loading"]'
  );
  const restoredRoot = container.firstElementChild as HTMLElement;
  const restoredTitle = container.querySelector<HTMLElement>(
    `#${initialRequest.plan.root.domId}--title`
  );
  expect(restoredButton).not.toBe(button);
  expect(restoredRoot).not.toBe(root);
  expect(restoredTitle?.textContent).toBe(previousTitle);
  expect(Reflect.get(restoredButton!, 'label')).toBe(previousLabel);
  expect(Reflect.get(restoredBackButton!, 'label')).toBe(previousBackLabel);
  expect(Reflect.get(restoredLoading!, 'ariaLabel')).toBe(previousLoadingLabel);
  expect(restoredButton?.lang).toBe('pt-BR');
  expect(restoredRoot.lang).toBe('pt-BR');
  expect(restoredRoot.dataset.kobaScenarioLocale).toBe('pt-BR');
  const restoredFocusedControl = restoredButton?.shadowRoot?.activeElement;
  expect(restoredFocusedControl).not.toBe(focusedControl);
  expect(restoredFocusedControl?.tagName).toBe(focusedControl?.tagName);
  expect(adapter.getState()).toMatchObject({
    status: 'failed',
    latest: { revision: 2 },
    committed: { revision: 1 }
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

it('rebuilds the last committed tree if a component refuses property rollback', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const adapter = createWcScenarioAdapter(container);
  await adapter.mount(createScenarioAdapterRequest('wc', 1, 'pt-BR'));
  const previousButton = container.querySelector<HTMLElement>(
    '[data-koba-scenario-node="continue-action"]'
  );
  const nativeReflectSet = Reflect.set;
  let updateFailed = false;
  const set = vi.spyOn(Reflect, 'set').mockImplementation(
    (target: object, propertyKey: PropertyKey, value: unknown, receiver?: unknown) => {
      if (
        target === previousButton &&
        propertyKey === 'label' &&
        value === 'Continue'
      ) {
        updateFailed = true;
        throw new TypeError('Simulated update failure.');
      }
      if (
        updateFailed &&
        target === previousButton &&
        propertyKey === 'label' &&
        value === 'Continuar'
      ) {
        throw new TypeError('Simulated rollback failure.');
      }
      return receiver === undefined
        ? nativeReflectSet(target, propertyKey, value)
        : nativeReflectSet(target, propertyKey, value, receiver);
    }
  );

  try {
    await adapter.update(createScenarioAdapterRequest('wc', 2, 'en-US'));
  } finally {
    set.mockRestore();
  }

  const restoredButton = container.querySelector<HTMLElement>(
    '[data-koba-scenario-node="continue-action"]'
  );
  expect(restoredButton).not.toBe(previousButton);
  expect(Reflect.get(restoredButton!, 'label')).toBe('Continuar');
  expect(container.firstElementChild?.getAttribute('lang')).toBe('pt-BR');
  expect(adapter.getState()).toMatchObject({
    status: 'failed',
    committed: { revision: 1, environment: { locale: 'pt-BR' } }
  });
});

it('renders verified IDREFs and default plus named slots in DOM order', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const request = createScenarioAdapterSemanticRequest('wc');
  const adapter = createWcScenarioAdapter(container);
  await adapter.mount(request);
  const card = findNode(request.plan.root, 'review-card');
  const heading = findNode(request.plan.root, 'review-heading');
  const copy = findNode(request.plan.root, 'review-copy');
  const supporting = findNode(request.plan.root, 'review-card-supporting-copy');
  if (
    card?.kind !== 'component' ||
    heading?.kind !== 'heading' ||
    copy?.kind !== 'text' ||
    supporting?.kind !== 'text'
  ) {
    throw new Error('Missing semantic scenario fixture.');
  }
  const cardElement = container.querySelector<HTMLElement>(`#${card.domId}`);
  const expectedChildren = card.slots.flatMap((slot) =>
    slot.children.map((child) => container.querySelector<HTMLElement>(`#${child.domId}`))
  );

  expect(cardElement?.getAttribute('aria-labelledby')).toBe(heading.domId);
  expect(cardElement?.getAttribute('aria-describedby')).toBe(copy.domId);
  expect(container.querySelector(`#${heading.domId}`)).not.toBeNull();
  expect(container.querySelector(`#${copy.domId}`)).not.toBeNull();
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
  expect(supporting.domId).toBe(card.slots[1].children[0].domId);
});

it('attributes a nested event only to the child when its parent declares the same event', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const eventTarget = new EventTarget();
  const records: ScenarioEventDetail[] = [];
  eventTarget.addEventListener(KOBA_SCENARIO_COMPONENT_EVENT, (event) => {
    records.push((event as CustomEvent).detail);
  });
  const request = createScenarioAdapterRequest('wc', 1, 'pt-BR');
  const card = findNode(request.plan.root, 'review-card');
  const button = findNode(request.plan.root, 'continue-action');
  if (card?.kind !== 'component' || button?.kind !== 'component') {
    throw new Error('Missing nested event fixture.');
  }
  const eventName = button.component.events[0].event;
  expect(card.component.events.some((event) => event.event === eventName)).toBe(
    true
  );
  const adapter = createWcScenarioAdapter(container, { eventTarget });
  await adapter.mount(request);

  container
    .querySelector(`[data-koba-scenario-node="${button.id}"]`)
    ?.dispatchEvent(
      new CustomEvent(eventName, {
        bubbles: true,
        composed: true,
        detail: { nested: true }
      })
    );

  expect(records).toHaveLength(1);
  expect(records[0]).toMatchObject({
    nodeId: button.id,
    componentKey: button.component.key,
    event: eventName
  });
});

it('applies brand and theme updates together with locale on the stable root', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const eventTarget = new EventTarget();
  let renderedLabelAtSettlement: string | null = null;
  eventTarget.addEventListener(KOBA_SCENARIO_SETTLED_EVENT, (event) => {
    if ((event as CustomEvent).detail.revision === 2) {
      renderedLabelAtSettlement = container
        .querySelector<HTMLElement>(
          '[data-koba-scenario-node="continue-action"]'
        )
        ?.shadowRoot?.textContent?.trim() ?? null;
    }
  });
  const adapter = createWcScenarioAdapter(container, { eventTarget });
  await adapter.mount(createScenarioAdapterRequest('wc', 1, 'pt-BR'));
  const root = container.firstElementChild;

  await adapter.update(
    createScenarioAdapterRequest(
      'wc',
      2,
      'en-US',
      'adapter-wc-session',
      { brand: 'smiles', theme: 'dark' }
    )
  );

  expect(container.firstElementChild).toBe(root);
  expect(root?.getAttribute('lang')).toBe('en-US');
  expect(root?.getAttribute('data-koba-scenario-brand')).toBe('smiles');
  expect(root?.getAttribute('data-koba-scenario-theme')).toBe('dark');
  expect(root?.getAttribute('data-koba-scenario-locale')).toBe('en-US');
  expect(renderedLabelAtSettlement).toContain('Continue');
});

it('emits ready only after every Tangerina host is hydrated', async () => {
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
  const adapter = createWcScenarioAdapter(container, { eventTarget });

  await adapter.mount(createScenarioAdapterRequest('wc', 1, 'pt-BR'));

  expect(readySnapshot).toEqual({
    hydrated: true,
    buttonText: expect.stringContaining('Continuar')
  });
});

it('owns and retries a newer request dispatched by a setter before the outer update fails', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const requestTarget = new EventTarget();
  const eventTarget = new EventTarget();
  const settledRevisions: number[] = [];
  eventTarget.addEventListener(KOBA_SCENARIO_SETTLED_EVENT, (event) => {
    settledRevisions.push((event as CustomEvent).detail.revision);
  });
  const application = mountWcScenarioApplication(
    container,
    createScenarioAdapterRequest('wc', 1, 'pt-BR'),
    { requestTarget, eventTarget }
  );
  await application.ready;
  const button = container.querySelector<HTMLElement>(
    '[data-koba-scenario-node="continue-action"]'
  );
  const nativeReflectSet = Reflect.set;
  let dispatched = false;
  const set = vi.spyOn(Reflect, 'set').mockImplementation(
    (target: object, propertyKey: PropertyKey, value: unknown, receiver?: unknown) => {
      if (
        !dispatched &&
        target === button &&
        propertyKey === 'label' &&
        value === 'Continue'
      ) {
        dispatched = true;
        const queuedRequest = structuredClone(
          createScenarioAdapterRequest('wc', 3, 'es')
        );
        requestTarget.dispatchEvent(
          new CustomEvent(KOBA_SCENARIO_EXECUTION_REQUEST_EVENT, {
            detail: queuedRequest
          })
        );
        Object.assign(queuedRequest.environment, { locale: 'en-US' });
        throw new TypeError('Simulated outer update failure.');
      }
      return receiver === undefined
        ? nativeReflectSet(target, propertyKey, value)
        : nativeReflectSet(target, propertyKey, value, receiver);
    }
  );

  try {
    const settled = waitForSettledRevision(eventTarget, 3);
    requestTarget.dispatchEvent(
      new CustomEvent(KOBA_SCENARIO_EXECUTION_REQUEST_EVENT, {
        detail: createScenarioAdapterRequest('wc', 2, 'en-US')
      })
    );
    await settled;
  } finally {
    set.mockRestore();
  }

  expect(application.getState()).toMatchObject({
    status: 'active',
    latest: { revision: 3 },
    committed: { environment: { locale: 'es' } }
  });
  expect(Reflect.get(button!, 'label')).toBe('Continuar');
  expect(container.firstElementChild?.getAttribute('lang')).toBe('es');
  expect(settledRevisions).toEqual([1, 3]);
});

it('suppresses pending and stale revisions in a FIFO request burst', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const requestTarget = new EventTarget();
  const eventTarget = new EventTarget();
  const settledRevisions: number[] = [];
  eventTarget.addEventListener(KOBA_SCENARIO_SETTLED_EVENT, (event) => {
    settledRevisions.push((event as CustomEvent).detail.revision);
  });
  const application = mountWcScenarioApplication(
    container,
    createScenarioAdapterRequest('wc', 1, 'pt-BR'),
    { requestTarget, eventTarget }
  );
  await application.ready;
  const button = container.querySelector<HTMLElement>(
    '[data-koba-scenario-node="continue-action"]'
  );
  const nativeReflectSet = Reflect.set;
  let dispatched = false;
  const set = vi.spyOn(Reflect, 'set').mockImplementation(
    (target: object, propertyKey: PropertyKey, value: unknown, receiver?: unknown) => {
      if (
        !dispatched &&
        target === button &&
        propertyKey === 'label' &&
        value === 'Continue'
      ) {
        dispatched = true;
        [
          createScenarioAdapterRequest('wc', 4, 'es'),
          createScenarioAdapterRequest('wc', 3, 'pt-BR')
        ].forEach((request) =>
          requestTarget.dispatchEvent(
            new CustomEvent(KOBA_SCENARIO_EXECUTION_REQUEST_EVENT, {
              detail: request
            })
          )
        );
      }
      return receiver === undefined
        ? nativeReflectSet(target, propertyKey, value)
        : nativeReflectSet(target, propertyKey, value, receiver);
    }
  );

  try {
    const settled = waitForSettledRevision(eventTarget, 4);
    requestTarget.dispatchEvent(
      new CustomEvent(KOBA_SCENARIO_EXECUTION_REQUEST_EVENT, {
        detail: createScenarioAdapterRequest('wc', 2, 'en-US')
      })
    );
    await settled;
  } finally {
    set.mockRestore();
  }

  expect(application.getState()).toMatchObject({
    status: 'active',
    latest: { revision: 4 },
    committed: { environment: { locale: 'es' } }
  });
  expect(settledRevisions).toEqual([1, 4]);
});

it('supersedes an unsettled initial mount and gates component events until commit', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const eventTarget = new EventTarget();
  const signals: ScenarioExecutionSignal[] = [];
  const records: ScenarioEventDetail[] = [];
  eventTarget.addEventListener(KOBA_SCENARIO_READY_EVENT, (event) => {
    signals.push({ type: 'ready', detail: (event as CustomEvent).detail });
  });
  eventTarget.addEventListener(KOBA_SCENARIO_SETTLED_EVENT, (event) => {
    signals.push({ type: 'settled', detail: (event as CustomEvent).detail });
  });
  eventTarget.addEventListener(KOBA_SCENARIO_COMPONENT_EVENT, (event) => {
    records.push((event as CustomEvent).detail);
  });
  let release!: () => void;
  const hydrationBarrier = new Promise<void>((resolve) => {
    release = resolve;
  });
  const nativeReflectGet = Reflect.get;
  const readiness = vi.spyOn(Reflect, 'get').mockImplementation(
    (target: object, propertyKey: PropertyKey, receiver?: unknown) => {
      if (
        target instanceof HTMLElement &&
        target.tagName === 'TGR-BUTTON' &&
        propertyKey === 'componentOnReady'
      ) {
        return () => hydrationBarrier;
      }
      return receiver === undefined
        ? nativeReflectGet(target, propertyKey)
        : nativeReflectGet(target, propertyKey, receiver);
    }
  );
  const adapter = createWcScenarioAdapter(container, { eventTarget });

  try {
    const initial = adapter.mount(
      createScenarioAdapterRequest('wc', 1, 'pt-BR')
    );
    container
      .querySelector('[data-koba-scenario-node="continue-action"]')
      ?.dispatchEvent(
        new CustomEvent('tgrClick', { bubbles: true, composed: true })
      );
    const superseding = adapter.mount(
      createScenarioAdapterRequest('wc', 2, 'en-US')
    );
    expect(adapter.getState()).toMatchObject({
      status: 'pending',
      latest: { revision: 1 }
    });
    expect(records).toHaveLength(0);

    release();
    await initial;
    await superseding;
  } finally {
    readiness.mockRestore();
  }

  expect(signals.map(({ type, detail }) => [type, detail.revision])).toEqual([
    ['ready', 2],
    ['settled', 2]
  ]);
  container
    .querySelector('[data-koba-scenario-node="continue-action"]')
    ?.dispatchEvent(
      new CustomEvent('tgrClick', { bubbles: true, composed: true })
    );
  expect(records).toHaveLength(1);
  expect(records[0]).toMatchObject({ revision: 2, nodeId: 'continue-action' });
});

it('keeps application.ready pending until a superseding initial revision settles', async () => {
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
  const application = mountWcScenarioApplication(
    container,
    createScenarioAdapterRequest('wc', 1, 'pt-BR'),
    { requestTarget, eventTarget }
  );

  try {
    requestTarget.dispatchEvent(
      new CustomEvent(KOBA_SCENARIO_EXECUTION_REQUEST_EVENT, {
        detail: createScenarioAdapterRequest('wc', 2, 'en-US')
      })
    );
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error('application.ready did not reach quiescence.')),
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

it('supersedes a candidate queued reentrantly before settlement starts', async () => {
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
  const nativeReflectSet = Reflect.set;
  let supersededHost: HTMLElement | null = null;
  let dispatched = false;
  const readiness = vi.spyOn(Reflect, 'get').mockImplementation(
    (target: object, propertyKey: PropertyKey, receiver?: unknown) => {
      if (target === supersededHost && propertyKey === 'componentOnReady') {
        return () => neverSettles;
      }
      return receiver === undefined
        ? nativeReflectGet(target, propertyKey)
        : nativeReflectGet(target, propertyKey, receiver);
    }
  );
  const set = vi.spyOn(Reflect, 'set').mockImplementation(
    (target: object, propertyKey: PropertyKey, value: unknown, receiver?: unknown) => {
      if (
        !dispatched &&
        target instanceof HTMLElement &&
        target.tagName === 'TGR-BUTTON' &&
        propertyKey === 'label' &&
        value === 'Continuar'
      ) {
        dispatched = true;
        supersededHost = target;
        requestTarget.dispatchEvent(
          new CustomEvent(KOBA_SCENARIO_EXECUTION_REQUEST_EVENT, {
            detail: createScenarioAdapterRequest('wc', 2, 'en-US')
          })
        );
      }
      return receiver === undefined
        ? nativeReflectSet(target, propertyKey, value)
        : nativeReflectSet(target, propertyKey, value, receiver);
    }
  );

  try {
    const application = mountWcScenarioApplication(
      container,
      createScenarioAdapterRequest('wc', 1, 'pt-BR'),
      { requestTarget, eventTarget }
    );
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error('Reentrant supersession did not settle.')),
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
  } finally {
    set.mockRestore();
    readiness.mockRestore();
  }
});

it('rebuilds after cancelling a contaminated in-place update', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const adapter = createWcScenarioAdapter(container);
  await adapter.mount(createScenarioAdapterRequest('wc', 1, 'pt-BR'));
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
  const nativeReflectSet = Reflect.set;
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
  const set = vi.spyOn(Reflect, 'set').mockImplementation(
    (target: object, propertyKey: PropertyKey, value: unknown, receiver?: unknown) => {
      if (
        target === previousButton &&
        propertyKey === 'label' &&
        value === 'Continue'
      ) {
        previousBackButton?.setAttribute(
          'data-superseded-setter-effect',
          'revision-2'
        );
      }
      return receiver === undefined
        ? nativeReflectSet(target, propertyKey, value)
        : nativeReflectSet(target, propertyKey, value, receiver);
    }
  );

  try {
    const revision2 = adapter.update(
      createScenarioAdapterRequest('wc', 2, 'en-US')
    );
    expect(
      previousBackButton?.getAttribute('data-superseded-setter-effect')
    ).toBe('revision-2');
    const revision3 = adapter.update(
      createScenarioAdapterRequest('wc', 3, 'es')
    );
    await revision2;
    await revision3;
  } finally {
    set.mockRestore();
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
    committedBackButton?.hasAttribute('data-superseded-setter-effect')
  ).toBe(false);
  expect(deepestActiveElement()?.tagName).toBe(previousControl?.tagName);
  expect(adapter.getState()).toMatchObject({
    status: 'active',
    latest: { revision: 3 },
    committed: { revision: 3, environment: { locale: 'es' } }
  });
});

it('rejects update during an unsettled initial mount without cancelling it', async () => {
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
  const adapter = createWcScenarioAdapter(container, { eventTarget });

  try {
    const mounting = adapter.mount(
      createScenarioAdapterRequest('wc', 1, 'pt-BR')
    );
    await adapter.update(createScenarioAdapterRequest('wc', 2, 'en-US'));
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
  expect(signals.map(({ type, detail }) => [
    type,
    detail.revision,
    type === 'settled' ? detail.status : undefined
  ])).toEqual([
    ['settled', 2, 'error'],
    ['ready', 1, undefined],
    ['settled', 1, 'ready']
  ]);
});

it('rejects mount during an unsettled update without cancelling it', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const eventTarget = new EventTarget();
  const signals: ScenarioExecutionSignal[] = [];
  eventTarget.addEventListener(KOBA_SCENARIO_SETTLED_EVENT, (event) => {
    signals.push({ type: 'settled', detail: (event as CustomEvent).detail });
  });
  const adapter = createWcScenarioAdapter(container, { eventTarget });
  await adapter.mount(createScenarioAdapterRequest('wc', 1, 'pt-BR'));
  signals.length = 0;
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
      createScenarioAdapterRequest('wc', 2, 'en-US')
    );
    await adapter.mount(createScenarioAdapterRequest('wc', 3, 'es'));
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
  expect(
    signals.map((signal) => [
      signal.detail.revision,
      signal.type === 'settled' ? signal.detail.status : 'ready-signal'
    ])
  ).toEqual([
    [3, 'error'],
    [2, 'ready']
  ]);
});

it.each([
  ['restores the scenario focus', 'scenario'],
  ['keeps focus claimed by the shell', 'shell'],
  ['does not reclaim focus from the parent frame', 'parent']
] as const)(
  'supersedes a request during WC recovery and %s',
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
    const application = mountWcScenarioApplication(
      container,
      createScenarioAdapterRequest('wc', 1, 'pt-BR'),
      { requestTarget, eventTarget }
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
    let supersedeRecovery = true;
    const readiness = vi.spyOn(Reflect, 'get').mockImplementation(
      (target: object, propertyKey: PropertyKey, receiver?: unknown) => {
        if (target === previousButton && propertyKey === 'componentOnReady') {
          return () => Promise.reject(new Error('Trigger WC recovery.'));
        }
        if (
          supersedeRecovery &&
          target instanceof HTMLElement &&
          target !== previousButton &&
          target.dataset.kobaScenarioNode === 'continue-action' &&
          propertyKey === 'componentOnReady'
        ) {
          return () => {
            supersedeRecovery = false;
            if (focusOwner === 'shell') {
              shellControl.focus();
            }
            requestTarget.dispatchEvent(
              new CustomEvent(KOBA_SCENARIO_EXECUTION_REQUEST_EVENT, {
                detail: createScenarioAdapterRequest('wc', 3, 'es')
              })
            );
            return Promise.resolve();
          };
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
      const settled = waitForSettledRevision(eventTarget, 3);
      requestTarget.dispatchEvent(
        new CustomEvent(KOBA_SCENARIO_EXECUTION_REQUEST_EVENT, {
          detail: createScenarioAdapterRequest('wc', 2, 'en-US')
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

it('does not restore canvas focus after the user moves to a shell control', async () => {
  const container = document.createElement('div');
  const shellControl = document.createElement('button');
  shellControl.textContent = 'Shell control';
  document.body.append(container, shellControl);
  const adapter = createWcScenarioAdapter(container);
  await adapter.mount(createScenarioAdapterRequest('wc', 1, 'pt-BR'));
  const scenarioButton = container.querySelector<HTMLElement>(
    '[data-koba-scenario-node="continue-action"]'
  );
  scenarioButton?.shadowRoot
    ?.querySelector<HTMLElement>('button, [tabindex]')
    ?.focus();
  let rejectReadiness!: (reason: unknown) => void;
  const readinessBarrier = new Promise<never>((_resolve, reject) => {
    rejectReadiness = reject;
  });
  const nativeReflectGet = Reflect.get;
  const readiness = vi.spyOn(Reflect, 'get').mockImplementation(
    (target: object, propertyKey: PropertyKey, receiver?: unknown) => {
      if (target === scenarioButton && propertyKey === 'componentOnReady') {
        return () => readinessBarrier;
      }
      return receiver === undefined
        ? nativeReflectGet(target, propertyKey)
        : nativeReflectGet(target, propertyKey, receiver);
    }
  );

  try {
    const update = adapter.update(
      createScenarioAdapterRequest('wc', 2, 'en-US')
    );
    shellControl.focus();
    rejectReadiness(new Error('Simulated delayed render failure.'));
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

it('does not steal shell focus while the committed WC tree rebuilds', async () => {
  const container = document.createElement('div');
  const shellControl = document.createElement('button');
  shellControl.textContent = 'Shell control during rebuild';
  document.body.append(container, shellControl);
  const adapter = createWcScenarioAdapter(container);
  await adapter.mount(createScenarioAdapterRequest('wc', 1, 'pt-BR'));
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
          return () => Promise.reject(new Error('Trigger WC rebuild.'));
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
      createScenarioAdapterRequest('wc', 2, 'en-US')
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

it('uses the timed render barrier when the document is hidden', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const adapter = createWcScenarioAdapter(container);
  await adapter.mount(createScenarioAdapterRequest('wc', 1, 'pt-BR'));
  const visibility = Object.getOwnPropertyDescriptor(document, 'visibilityState');
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    value: 'hidden'
  });

  try {
    await adapter.update(createScenarioAdapterRequest('wc', 2, 'en-US'));
  } finally {
    if (visibility) {
      Object.defineProperty(document, 'visibilityState', visibility);
    } else {
      Reflect.deleteProperty(document, 'visibilityState');
    }
  }

  expect(adapter.getState()).toMatchObject({
    status: 'active',
    latest: { revision: 2 }
  });
});

it('pauses and rearms the settlement timeout across visibility changes', async () => {
  vi.useFakeTimers();
  const visibility = Object.getOwnPropertyDescriptor(document, 'visibilityState');
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    value: 'hidden'
  });
  const nativeReflectGet = Reflect.get;
  const neverSettles = new Promise<never>(() => undefined);
  const readiness = vi.spyOn(Reflect, 'get').mockImplementation(
    (target: object, propertyKey: PropertyKey, receiver?: unknown) => {
      if (
        target instanceof HTMLElement &&
        target.tagName === 'TGR-BUTTON' &&
        propertyKey === 'componentOnReady'
      ) {
        return () => neverSettles;
      }
      return receiver === undefined
        ? nativeReflectGet(target, propertyKey)
        : nativeReflectGet(target, propertyKey, receiver);
    }
  );
  const verification = verifyScenarioExecutionRequest(
    createScenarioAdapterRequest('wc', 1, 'pt-BR')
  );
  if (verification.status !== 'verified') {
    throw new Error('Expected a verified WC scenario request.');
  }
  const tree = createWcScenarioTree(verification.request, () => undefined);
  let rejection: unknown;

  try {
    const settlement = tree.settle().catch((error: unknown) => {
      rejection = error;
    });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(rejection).toBeUndefined();

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible'
    });
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(4_999);
    expect(rejection).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    await settlement;

    expect(rejection).toBeInstanceOf(TypeError);
    expect((rejection as Error).message).toContain('timed out');
  } finally {
    tree.dispose();
    readiness.mockRestore();
    if (visibility) {
      Object.defineProperty(document, 'visibilityState', visibility);
    } else {
      Reflect.deleteProperty(document, 'visibilityState');
    }
    vi.useRealTimers();
  }
});

it('falls back when a visible requestAnimationFrame is throttled', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const requestFrame = vi
    .spyOn(window, 'requestAnimationFrame')
    .mockImplementation(() => 73);
  let cancelledFrame: number | null = null;
  const cancelFrame = vi
    .spyOn(window, 'cancelAnimationFrame')
    .mockImplementation((frame) => {
      cancelledFrame = frame;
    });
  const adapter = createWcScenarioAdapter(container);

  try {
    await adapter.mount(createScenarioAdapterRequest('wc', 1, 'pt-BR'));
  } finally {
    requestFrame.mockRestore();
    cancelFrame.mockRestore();
  }

  expect(adapter.getState()).toMatchObject({
    status: 'active',
    latest: { revision: 1 }
  });
  expect(cancelledFrame).toBe(73);
});

it('cancels a detached candidate when dispose is called from a component setter', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const eventTarget = new EventTarget();
  const records: ScenarioEventDetail[] = [];
  eventTarget.addEventListener(KOBA_SCENARIO_COMPONENT_EVENT, (event) => {
    records.push((event as CustomEvent).detail);
  });
  const adapter = createWcScenarioAdapter(container, { eventTarget });
  const nativeReflectSet = Reflect.set;
  let disposed = false;
  const captured: { button: HTMLElement | null } = { button: null };
  const set = vi.spyOn(Reflect, 'set').mockImplementation(
    (target: object, propertyKey: PropertyKey, value: unknown, receiver?: unknown) => {
      if (
        !disposed &&
        target instanceof HTMLElement &&
        target.tagName === 'TGR-BUTTON' &&
        propertyKey === 'label' &&
        value === 'Continuar'
      ) {
        disposed = true;
        captured.button = target;
        adapter.dispose();
      }
      return receiver === undefined
        ? nativeReflectSet(target, propertyKey, value)
        : nativeReflectSet(target, propertyKey, value, receiver);
    }
  );

  try {
    await adapter.mount(createScenarioAdapterRequest('wc', 1, 'pt-BR'));
  } finally {
    set.mockRestore();
  }
  captured.button?.dispatchEvent(
    new CustomEvent('tgrClick', { bubbles: true, composed: true })
  );

  expect(adapter.getState().status).toBe('disposed');
  expect(container.childElementCount).toBe(0);
  expect(records).toHaveLength(0);
});

it('stops the readiness sequence when a listener disposes during ready', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const eventTarget = new EventTarget();
  const emitted: string[] = [];
  const adapter = createWcScenarioAdapter(container, { eventTarget });
  eventTarget.addEventListener(KOBA_SCENARIO_READY_EVENT, () => {
    emitted.push('ready');
    adapter.dispose();
  });
  eventTarget.addEventListener(KOBA_SCENARIO_SETTLED_EVENT, () => {
    emitted.push('settled');
  });

  await adapter.mount(createScenarioAdapterRequest('wc', 1, 'pt-BR'));

  expect(emitted).toEqual(['ready']);
  expect(adapter.getState().status).toBe('disposed');
  expect(container.childElementCount).toBe(0);
});

it('retries a failed in-place update from the next execution request event', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const requestTarget = new EventTarget();
  const eventTarget = new EventTarget();
  const application = mountWcScenarioApplication(
    container,
    createScenarioAdapterRequest('wc', 1, 'pt-BR'),
    { requestTarget, eventTarget }
  );
  await application.ready;
  const button = container.querySelector<HTMLElement>(
    '[data-koba-scenario-node="continue-action"]'
  );
  const nativeReflectSet = Reflect.set;
  const set = vi.spyOn(Reflect, 'set').mockImplementation(
    (target: object, propertyKey: PropertyKey, value: unknown, receiver?: unknown) => {
      if (target === button && propertyKey === 'label' && value === 'Continue') {
        throw new TypeError('Simulated update failure.');
      }
      return receiver === undefined
        ? nativeReflectSet(target, propertyKey, value)
        : nativeReflectSet(target, propertyKey, value, receiver);
    }
  );
  try {
    const failed = waitForSettledRevision(eventTarget, 2);
    requestTarget.dispatchEvent(
      new CustomEvent(KOBA_SCENARIO_EXECUTION_REQUEST_EVENT, {
        detail: createScenarioAdapterRequest('wc', 2, 'en-US')
      })
    );
    await failed;
  } finally {
    set.mockRestore();
  }
  expect(application.getState().status).toBe('failed');

  const retried = waitForSettledRevision(eventTarget, 3);
  requestTarget.dispatchEvent(
    new CustomEvent(KOBA_SCENARIO_EXECUTION_REQUEST_EVENT, {
      detail: createScenarioAdapterRequest('wc', 3, 'es')
    })
  );
  await retried;

  expect(application.getState()).toMatchObject({
    status: 'active',
    latest: { revision: 3 },
    committed: { environment: { locale: 'es' } }
  });
  expect(
    Reflect.get(
      container.querySelector<HTMLElement>(
        '[data-koba-scenario-node="continue-action"]'
      )!,
      'label'
    )
  ).toBe('Continuar');
});

it('mounts from the next event after an invalid initial request leaves the app idle', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const requestTarget = new EventTarget();
  const eventTarget = new EventTarget();
  const invalid = structuredClone(
    createScenarioAdapterRequest('wc', 1, 'pt-BR')
  );
  Object.assign(invalid.environment, { locale: 'en-US' });
  const application = mountWcScenarioApplication(container, invalid, {
    requestTarget,
    eventTarget
  });
  await application.ready;
  expect(application.getState().status).toBe('idle');
  expect(container.childElementCount).toBe(0);

  const mounted = waitForSettledRevision(eventTarget, 2);
  requestTarget.dispatchEvent(
    new CustomEvent(KOBA_SCENARIO_EXECUTION_REQUEST_EVENT, {
      detail: createScenarioAdapterRequest('wc', 2, 'en-US')
    })
  );
  await mounted;

  expect(application.getState()).toMatchObject({
    status: 'active',
    latest: { revision: 2 },
    committed: { environment: { locale: 'en-US' } }
  });
  expect(container.firstElementChild?.getAttribute('lang')).toBe('en-US');
});

it('supports a fresh application mount after disposal without duplicate listeners', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const eventTarget = new EventTarget();
  const records: ScenarioEventDetail[] = [];
  eventTarget.addEventListener(KOBA_SCENARIO_COMPONENT_EVENT, (event) => {
    records.push((event as CustomEvent).detail);
  });
  const first = mountWcScenarioApplication(
    container,
    createScenarioAdapterRequest('wc', 1, 'pt-BR'),
    { eventTarget }
  );
  await first.ready;
  first.dispose();

  const second = mountWcScenarioApplication(
    container,
    createScenarioAdapterRequest('wc', 1, 'en-US', 'second-session'),
    { eventTarget }
  );
  await second.ready;

  expect(second.getState()).toMatchObject({
    status: 'active',
    committed: { sessionId: 'second-session', environment: { locale: 'en-US' } }
  });
  expect(container.firstElementChild?.getAttribute('lang')).toBe('en-US');
  container
    .querySelector('[data-koba-scenario-node="continue-action"]')
    ?.dispatchEvent(
      new CustomEvent('tgrClick', { bubbles: true, composed: true })
    );
  expect(records).toHaveLength(1);
  expect(records[0].sessionId).toBe('second-session');
  second.dispose();
});

it('owns the verified request after mount instead of retaining sender references', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const request = structuredClone(
    createScenarioAdapterRequest('wc', 1, 'pt-BR')
  );
  const adapter = createWcScenarioAdapter(container);
  await adapter.mount(request);
  const button = container.querySelector<HTMLElement>(
    '[data-koba-scenario-node="continue-action"]'
  );
  const component = findNode(request.plan.root, 'continue-action');
  if (component?.kind !== 'component') {
    throw new Error('Missing continue action fixture.');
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
