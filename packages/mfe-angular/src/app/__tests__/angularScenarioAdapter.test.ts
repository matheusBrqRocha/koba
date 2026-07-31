import { ApplicationRef, Component, EventEmitter } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DIRECTIVES } from '@gol-smiles/tangerina-angular';
import {
  KOBA_SCENARIO_COMPONENT_EVENT,
  KOBA_SCENARIO_EXECUTION_REQUEST_EVENT,
  KOBA_SCENARIO_READY_EVENT,
  KOBA_SCENARIO_SETTLED_EVENT,
  verifyScenarioExecutionRequest,
  type ScenarioExecutionRequestDetail,
  type ScenarioEventDetail,
  type ScenarioExecutionSignal,
  type ScenarioPlanNode
} from '@koba/contract';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  defineScenarioAdapterConformance,
  type ScenarioAdapterConformanceDriver
} from '../../../../../tests/helpers/scenarioAdapterConformance';
import {
  createScenarioAdapterRequest,
  createScenarioAdapterSemanticRequest,
  emulateEmbeddedDocumentWithoutFocus
} from '../../../../../tests/helpers/scenarioAdapterFixture';
import {
  createAngularScenarioAdapter,
  mountAngularScenarioApplication,
  type AngularScenarioAdapter
} from '../../scenarios/angularScenarioAdapter';
import {
  createAngularScenarioTree,
  resolveAngularScenarioDirective
} from '../../scenarios/angularScenarioRenderer';

@Component({
  selector: 'tgr-card',
  standalone: true,
  inputs: ['ariaLabel', 'clickable', 'href', 'target', 'variant'],
  template: '<div><ng-content /></div>'
})
class TgrCard {
  readonly tgrClick = new EventEmitter<CustomEvent>();
  ariaLabel: string | null = null;
  clickable = false;
  href = '';
  target = '_blank';
  variant = 'container';
}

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

const verifyRequest = (request: ScenarioExecutionRequestDetail) => {
  const verification = verifyScenarioExecutionRequest(request);
  if (verification.status !== 'verified') {
    throw new Error('Expected a verified Angular adapter fixture.');
  }
  return verification.request;
};

const createDriver = (): ScenarioAdapterConformanceDriver => {
  const container = document.createElement('div');
  document.body.append(container);
  const eventTarget = new EventTarget();
  const signals: ScenarioExecutionSignal[] = [];
  const eventRecords: ScenarioEventDetail[] = [];
  let request = createScenarioAdapterRequest('angular', 1, 'pt-BR');
  const adapter = createAngularScenarioAdapter(container, {
    applicationRef: TestBed.inject(ApplicationRef),
    eventTarget
  });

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

afterEach(() => {
  vi.restoreAllMocks();
  TestBed.resetTestingModule();
});

defineScenarioAdapterConformance({
  runtime: 'angular',
  createDriver,
  createRequest: (revision, locale) =>
    createScenarioAdapterRequest('angular', revision, locale),
  focusNodeId: 'continue-action',
  eventNodeId: 'continue-action',
  localizedProps: [
    { nodeId: 'continue-action', prop: 'label' },
    { nodeId: 'back-action', prop: 'label' },
    { nodeId: 'validation-loading', prop: 'ariaLabel' }
  ]
});

it('resolves DIRECTIVES and creates real Angular ComponentRefs', async () => {
  const applicationRef = TestBed.inject(ApplicationRef);
  const request = verifyRequest(
    createScenarioAdapterRequest('angular', 1, 'pt-BR')
  );
  const tree = createAngularScenarioTree(
    applicationRef,
    document,
    request,
    () => undefined
  );
  document.body.append(tree.root);
  await tree.settle();
  const buttonNode = findNode(request.plan.root, 'continue-action');
  if (
    buttonNode?.kind !== 'component' ||
    buttonNode.component.binding.runtime !== 'angular'
  ) {
    throw new Error('Missing Angular button fixture.');
  }
  const directive = resolveAngularScenarioDirective(
    buttonNode.component.binding.name,
    buttonNode.component.binding.collectionExport,
    buttonNode.component.binding.selector
  );
  const ref = tree.componentRefs.get(buttonNode.id);
  const host = tree.nodes.get(buttonNode.id);

  expect(DIRECTIVES).toContain(directive);
  expect(ref).toBeDefined();
  expect(ref?.instance).toBeInstanceOf(directive!);
  expect(ref?.location.nativeElement).toBe(host);
  expect(host?.constructor).toBe(customElements.get(buttonNode.component.tag));

  tree.dispose();
  tree.root.remove();
});

it('validates the generated binding name without depending on Function.name', () => {
  const request = verifyRequest(
    createScenarioAdapterRequest('angular', 1, 'pt-BR')
  );
  const buttonNode = findNode(request.plan.root, 'continue-action');
  if (
    buttonNode?.kind !== 'component' ||
    buttonNode.component.binding.runtime !== 'angular'
  ) {
    throw new Error('Missing Angular button fixture.');
  }

  const directive = resolveAngularScenarioDirective(
    buttonNode.component.binding.name,
    buttonNode.component.binding.collectionExport,
    buttonNode.component.binding.selector
  );
  expect(directive).toBeDefined();
  const nameDescriptor = Object.getOwnPropertyDescriptor(directive!, 'name');
  Object.defineProperty(directive!, 'name', {
    ...nameDescriptor,
    configurable: true,
    value: 'minified-production-name'
  });
  try {
    expect(
      resolveAngularScenarioDirective(
        buttonNode.component.binding.name,
        buttonNode.component.binding.collectionExport,
        buttonNode.component.binding.selector
      )
    ).toBe(directive);
    expect(
      resolveAngularScenarioDirective(
        'WrongDeclarativeName',
        buttonNode.component.binding.collectionExport,
        buttonNode.component.binding.selector
      )
    ).toBeNull();
  } finally {
    if (nameDescriptor) {
      Object.defineProperty(directive!, 'name', nameDescriptor);
    }
  }
});

it('projects real default and named children without Angular wrappers', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const request = createScenarioAdapterSemanticRequest('angular');
  const adapter = createAngularScenarioAdapter(container, {
    applicationRef: TestBed.inject(ApplicationRef)
  });
  await adapter.mount(request);
  const card = findNode(request.plan.root, 'review-card');
  if (card?.kind !== 'component') {
    throw new Error('Missing semantic Angular card fixture.');
  }
  const cardElement = container.querySelector<HTMLElement>(`#${card.domId}`);
  const heading = findNode(request.plan.root, 'review-heading');
  const copy = findNode(request.plan.root, 'review-copy');
  if (heading?.kind !== 'heading' || copy?.kind !== 'text') {
    throw new Error('Missing semantic Angular references.');
  }
  const expectedChildren = card.slots.flatMap((slot) =>
    slot.children.map((child) =>
      container.querySelector<HTMLElement>(`#${child.domId}`)
    )
  );

  expect([...cardElement!.children]).toEqual(expectedChildren);
  expect(cardElement?.querySelector('ng-component')).toBeNull();
  expect(cardElement?.getAttribute('aria-labelledby')).toBe(heading.domId);
  expect(cardElement?.getAttribute('aria-describedby')).toBe(copy.domId);
  expect(container.querySelector(`#${heading.domId}`)).not.toBeNull();
  expect(container.querySelector(`#${copy.domId}`)).not.toBeNull();
  card.slots.forEach((slot) => {
    slot.children.forEach((child) => {
      expect(container.querySelector<HTMLElement>(`#${child.domId}`)?.slot).toBe(
        slot.name
      );
    });
  });

  adapter.dispose();
});

it('rejects a missing Angular directive even when the raw Custom Element exists', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const eventTarget = new EventTarget();
  const signals: ScenarioExecutionSignal[] = [];
  eventTarget.addEventListener(KOBA_SCENARIO_SETTLED_EVENT, (event) => {
    signals.push({ type: 'settled', detail: (event as CustomEvent).detail });
  });
  const request = verifyRequest(
    createScenarioAdapterRequest('angular', 1, 'pt-BR')
  );
  const adapter: AngularScenarioAdapter = createAngularScenarioAdapter(
    container,
    {
      applicationRef: TestBed.inject(ApplicationRef),
      eventTarget,
      resolveDirective: (name, collectionExport, selector) =>
        name === 'TgrButton'
          ? null
          : resolveAngularScenarioDirective(name, collectionExport, selector)
    }
  );

  expect(customElements.get('tgr-button')).toBeDefined();
  await adapter.mount(request);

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

it('rejects an Angular directive that wraps projected scenario nodes before ready', async () => {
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
  const adapter = createAngularScenarioAdapter(container, {
    applicationRef: TestBed.inject(ApplicationRef),
    eventTarget,
    resolveDirective: (name, collectionExport, selector) =>
      name === 'TgrCard'
        ? (TgrCard as never)
        : resolveAngularScenarioDirective(name, collectionExport, selector)
  });

  await adapter.mount(
    createScenarioAdapterRequest('angular', 1, 'pt-BR')
  );

  expect(container.childElementCount).toBe(0);
  expect(signals).toHaveLength(1);
  expect(signals[0]).toMatchObject({
    type: 'settled',
    detail: {
      status: 'error',
      error: { code: 'RENDERER_FAILURE' }
    }
  });
});

it('attaches every ComponentRef view and detaches it deterministically', () => {
  const applicationRef = TestBed.inject(ApplicationRef);
  const attachView = vi.spyOn(applicationRef, 'attachView');
  const detachView = vi.spyOn(applicationRef, 'detachView');
  const request = verifyRequest(
    createScenarioAdapterRequest('angular', 1, 'pt-BR')
  );
  const tree = createAngularScenarioTree(
    applicationRef,
    document,
    request,
    () => undefined
  );
  const refs = [...tree.componentRefs.values()];
  const destroyRefs = refs.map((ref) => vi.spyOn(ref, 'destroy'));

  expect(refs.length).toBeGreaterThan(0);
  expect(attachView).toHaveBeenCalledTimes(refs.length);
  refs.forEach((ref) => expect(attachView).toHaveBeenCalledWith(ref.hostView));

  tree.dispose();

  expect(detachView).toHaveBeenCalledTimes(refs.length);
  refs.forEach((ref, index) => {
    expect(detachView).toHaveBeenCalledWith(ref.hostView);
    expect(destroyRefs[index]).toHaveBeenCalledOnce();
  });
});

it('updates Angular inputs through ComponentRef.setInput without replacing hosts', () => {
  const applicationRef = TestBed.inject(ApplicationRef);
  const initial = verifyRequest(
    createScenarioAdapterRequest('angular', 1, 'pt-BR')
  );
  const update = verifyRequest(
    createScenarioAdapterRequest('angular', 2, 'en-US')
  );
  const tree = createAngularScenarioTree(
    applicationRef,
    document,
    initial,
    () => undefined
  );
  const ref = tree.componentRefs.get('continue-action');
  const host = tree.nodes.get('continue-action');
  expect(ref).toBeDefined();
  const setInput = vi.spyOn(ref!, 'setInput');

  tree.applyRequest(update);

  expect(tree.nodes.get('continue-action')).toBe(host);
  expect(tree.componentRefs.get('continue-action')).toBe(ref);
  expect(setInput).toHaveBeenCalledWith('label', 'Continue');
  expect(Reflect.get(host!, 'label')).toBe('Continue');
  tree.dispose();
});

it('forwards the original nested CustomEvent once from the physical Angular source', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const eventTarget = new EventTarget();
  const records: ScenarioEventDetail[] = [];
  eventTarget.addEventListener(KOBA_SCENARIO_COMPONENT_EVENT, (event) => {
    records.push((event as CustomEvent).detail);
  });
  const request = createScenarioAdapterRequest('angular', 1, 'pt-BR');
  const adapter = createAngularScenarioAdapter(container, {
    applicationRef: TestBed.inject(ApplicationRef),
    eventTarget
  });
  await adapter.mount(request);
  const button = container.querySelector<HTMLElement>(
    '[data-koba-scenario-node="continue-action"]'
  );
  const detail = { clicked: true };
  const event = new CustomEvent('tgrClick', {
    bubbles: true,
    cancelable: true,
    composed: true,
    detail
  });

  button?.dispatchEvent(event);

  expect(records).toHaveLength(1);
  expect(records[0]).toMatchObject({
    nodeId: 'continue-action',
    componentKey: 'button',
    event: 'tgrClick'
  });
  expect(records[0].detail).toBe(detail);
  expect(Object.isFrozen(records[0])).toBe(true);
  adapter.dispose();
});

it('waits for every physical Angular host before publishing ready', async () => {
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
  vi.spyOn(Reflect, 'get').mockImplementation(
    (target: object, propertyKey: PropertyKey, receiver?: unknown) => {
      if (
        target instanceof HTMLElement &&
        target.dataset.kobaScenarioNode === 'continue-action' &&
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
  const adapter = createAngularScenarioAdapter(container, {
    applicationRef: TestBed.inject(ApplicationRef),
    eventTarget
  });

  const mounting = adapter.mount(
    createScenarioAdapterRequest('angular', 1, 'pt-BR')
  );
  await Promise.resolve();
  expect(signals).toHaveLength(0);
  expect(adapter.getState().status).toBe('pending');

  release();
  await mounting;

  expect(signals.map((signal) => signal.type)).toEqual(['ready', 'settled']);
  adapter.dispose();
});

it('rejects requests for another runtime without touching Angular DOM', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const eventTarget = new EventTarget();
  const signals: ScenarioExecutionSignal[] = [];
  eventTarget.addEventListener(KOBA_SCENARIO_SETTLED_EVENT, (event) => {
    signals.push({ type: 'settled', detail: (event as CustomEvent).detail });
  });
  const adapter = createAngularScenarioAdapter(container, {
    applicationRef: TestBed.inject(ApplicationRef),
    eventTarget
  });

  await adapter.mount(createScenarioAdapterRequest('wc', 1, 'pt-BR'));

  expect(container.childElementCount).toBe(0);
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

it('rejects a tampered Angular request before creating ComponentRefs', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const request = JSON.parse(
    JSON.stringify(createScenarioAdapterRequest('angular', 1, 'pt-BR'))
  );
  const button = findNode(request.plan.root, 'continue-action');
  if (button?.kind !== 'component') {
    throw new Error('Missing Angular button fixture.');
  }
  (button.props as Record<string, unknown>)['label'] =
    'Tampered without a fingerprint';
  const applicationRef = TestBed.inject(ApplicationRef);
  const attachView = vi.spyOn(applicationRef, 'attachView');
  const adapter = createAngularScenarioAdapter(container, { applicationRef });

  await adapter.mount(request);

  expect(container.childElementCount).toBe(0);
  expect(attachView).not.toHaveBeenCalled();
  expect(adapter.getState().status).toBe('idle');
});

it('rebuilds the committed Angular tree after an input failure and restores deep focus', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const eventTarget = new EventTarget();
  const signals: ScenarioExecutionSignal[] = [];
  eventTarget.addEventListener(KOBA_SCENARIO_SETTLED_EVENT, (event) => {
    signals.push({ type: 'settled', detail: (event as CustomEvent).detail });
  });
  const adapter = createAngularScenarioAdapter(container, {
    applicationRef: TestBed.inject(ApplicationRef),
    eventTarget
  });
  await adapter.mount(
    createScenarioAdapterRequest('angular', 1, 'pt-BR')
  );
  signals.length = 0;
  const previousButton = container.querySelector<HTMLElement>(
    '[data-koba-scenario-node="continue-action"]'
  );
  const previousControl =
    previousButton?.shadowRoot?.querySelector<HTMLElement>(
      'button, [tabindex]'
    );
  expect(previousControl).toBeInstanceOf(HTMLElement);
  previousControl?.focus();
  let currentLabel = Reflect.get(previousButton!, 'label');
  Object.defineProperty(previousButton!, 'label', {
    configurable: true,
    get: () => currentLabel,
    set: (value: unknown) => {
      if (value === 'Continue') {
        throw new Error('Simulated Angular input failure.');
      }
      currentLabel = value;
    }
  });

  await adapter.update(
    createScenarioAdapterRequest('angular', 2, 'en-US')
  );

  const restoredButton = container.querySelector<HTMLElement>(
    '[data-koba-scenario-node="continue-action"]'
  );
  expect(restoredButton).not.toBe(previousButton);
  expect(Reflect.get(restoredButton!, 'label')).toBe('Continuar');
  expect(
    document.activeElement instanceof HTMLElement
      ? document.activeElement.dataset.kobaScenarioNode
      : null
  ).toBe('continue-action');
  expect(deepestActiveElement()?.tagName).toBe(previousControl?.tagName);
  expect(adapter.getState()).toMatchObject({
    status: 'failed',
    committed: { revision: 1 }
  });
  expect(signals).toHaveLength(1);
  expect(signals[0]).toMatchObject({
    type: 'settled',
    detail: {
      revision: 2,
      status: 'error',
      error: { code: 'ENVIRONMENT_UPDATE_FAILURE' }
    }
  });
  adapter.dispose();
});

it.each([
  ['restores the scenario focus', 'scenario'],
  ['keeps focus claimed by the shell', 'shell'],
  ['does not reclaim focus from the parent frame', 'parent']
] as const)(
  'supersedes a request during Angular recovery and %s',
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
    let supersedeRecovery = false;
    const application = mountAngularScenarioApplication(
      container,
      createScenarioAdapterRequest('angular', 1, 'pt-BR'),
      {
        applicationRef: TestBed.inject(ApplicationRef),
        requestTarget,
        eventTarget,
        resolveDirective: (name, collectionExport, selector) => {
          if (supersedeRecovery) {
            supersedeRecovery = false;
            if (focusOwner === 'shell') {
              shellControl.focus();
            }
            requestTarget.dispatchEvent(
              new CustomEvent(KOBA_SCENARIO_EXECUTION_REQUEST_EVENT, {
                detail: createScenarioAdapterRequest('angular', 3, 'es')
              })
            );
          }
          return resolveAngularScenarioDirective(
            name,
            collectionExport,
            selector
          );
        }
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
    vi.spyOn(Reflect, 'get').mockImplementation(
      (target: object, propertyKey: PropertyKey, receiver?: unknown) => {
        if (target === previousButton && propertyKey === 'componentOnReady') {
          return () => Promise.reject(new Error('Trigger Angular recovery.'));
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
      supersedeRecovery = true;
      const settled = waitForSettledRevision(eventTarget, 3);
      requestTarget.dispatchEvent(
        new CustomEvent(KOBA_SCENARIO_EXECUTION_REQUEST_EVENT, {
          detail: createScenarioAdapterRequest('angular', 2, 'en-US')
        })
      );
      await settled;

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
        expect(document.hasFocus()).toBe(false);
      } else {
        expect(
          document.activeElement instanceof HTMLElement
            ? document.activeElement.dataset.kobaScenarioNode
            : null
        ).toBe('continue-action');
        expect(deepestActiveElement()?.tagName).toBe(previousControl?.tagName);
      }
    } finally {
      restoreEmbeddedFocus();
      application.dispose();
    }
  }
);

it('defers Angular view destruction when dispose is called from an input setter', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const adapter = createAngularScenarioAdapter(container, {
    applicationRef: TestBed.inject(ApplicationRef)
  });
  await adapter.mount(
    createScenarioAdapterRequest('angular', 1, 'pt-BR')
  );
  const button = container.querySelector<HTMLElement>(
    '[data-koba-scenario-node="continue-action"]'
  );
  let disposed = false;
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

  await adapter.update(
    createScenarioAdapterRequest('angular', 2, 'en-US')
  );

  expect(disposed).toBe(true);
  expect(adapter.getState().status).toBe('disposed');
  expect(container.childElementCount).toBe(0);
});

it('owns an Angular request instead of retaining sender references', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const request = JSON.parse(
    JSON.stringify(createScenarioAdapterRequest('angular', 1, 'pt-BR'))
  );
  const button = findNode(request.plan.root, 'continue-action');
  if (button?.kind !== 'component') {
    throw new Error('Missing Angular button fixture.');
  }
  let release!: () => void;
  const barrier = new Promise<void>((resolve) => {
    release = resolve;
  });
  const nativeReflectGet = Reflect.get;
  let blockedHost: HTMLElement | null = null;
  vi.spyOn(Reflect, 'get').mockImplementation(
    (target: object, propertyKey: PropertyKey, receiver?: unknown) => {
      if (
        target instanceof HTMLElement &&
        target.dataset.kobaScenarioNode === 'continue-action' &&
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
  const adapter = createAngularScenarioAdapter(container, {
    applicationRef: TestBed.inject(ApplicationRef)
  });

  const mounting = adapter.mount(request);
  request.environment.locale = 'en-US';
  (
    button.localizedProps['label'] as Record<string, string>
  )['pt-BR'] = 'Mutated outside the adapter';
  release();
  await mounting;

  const host = container.querySelector<HTMLElement>(
    '[data-koba-scenario-node="continue-action"]'
  );
  expect(host?.lang).toBe('pt-BR');
  expect(Reflect.get(host!, 'label')).toBe('Continuar');
  expect(adapter.getState()).toMatchObject({
    status: 'active',
    committed: { environment: { locale: 'pt-BR' } }
  });
  adapter.dispose();
});

it('keeps application.ready pending until a superseding Angular revision settles', async () => {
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
  vi.spyOn(Reflect, 'get').mockImplementation(
    (target: object, propertyKey: PropertyKey, receiver?: unknown) => {
      if (
        target instanceof HTMLElement &&
        target.dataset.kobaScenarioNode === 'continue-action' &&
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
  const application = mountAngularScenarioApplication(
    container,
    createScenarioAdapterRequest('angular', 1, 'pt-BR'),
    {
      applicationRef: TestBed.inject(ApplicationRef),
      requestTarget,
      eventTarget
    }
  );
  let readyResolved = false;
  void application.ready.then(() => {
    readyResolved = true;
  });
  await Promise.resolve();
  requestTarget.dispatchEvent(
    new CustomEvent(KOBA_SCENARIO_EXECUTION_REQUEST_EVENT, {
      detail: createScenarioAdapterRequest('angular', 2, 'en-US')
    })
  );
  await Promise.resolve();
  expect(readyResolved).toBe(false);

  await application.ready;

  expect(readyResolved).toBe(true);
  expect(application.getState()).toMatchObject({
    status: 'active',
    latest: { revision: 2 },
    committed: { environment: { locale: 'en-US' } }
  });
  expect(
    signals.map((signal) => [signal.type, signal.detail.revision])
  ).toEqual([
    ['ready', 2],
    ['settled', 2]
  ]);
  application.dispose();
});

it('rejects an invalid pending transition without cancelling valid Angular work', async () => {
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
  vi.spyOn(Reflect, 'get').mockImplementation(
    (target: object, propertyKey: PropertyKey, receiver?: unknown) => {
      if (
        target instanceof HTMLElement &&
        target.dataset.kobaScenarioNode === 'continue-action' &&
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
  const adapter = createAngularScenarioAdapter(container, {
    applicationRef: TestBed.inject(ApplicationRef),
    eventTarget
  });

  const mounting = adapter.mount(
    createScenarioAdapterRequest('angular', 1, 'pt-BR')
  );
  await adapter.update(
    createScenarioAdapterRequest('angular', 2, 'en-US')
  );
  expect(adapter.getState()).toMatchObject({
    status: 'pending',
    latest: { revision: 1 }
  });
  release();
  await mounting;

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
  adapter.dispose();
});

it('cancels Angular settlement and suppresses late signals after dispose', async () => {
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
  vi.spyOn(Reflect, 'get').mockImplementation(
    (target: object, propertyKey: PropertyKey, receiver?: unknown) => {
      if (
        target instanceof HTMLElement &&
        target.dataset.kobaScenarioNode === 'continue-action' &&
        propertyKey === 'componentOnReady'
      ) {
        return () => barrier;
      }
      return receiver === undefined
        ? nativeReflectGet(target, propertyKey)
        : nativeReflectGet(target, propertyKey, receiver);
    }
  );
  const adapter = createAngularScenarioAdapter(container, {
    applicationRef: TestBed.inject(ApplicationRef),
    eventTarget
  });
  const mounting = adapter.mount(
    createScenarioAdapterRequest('angular', 1, 'pt-BR')
  );

  adapter.dispose();
  release();
  await mounting;

  expect(signals).toHaveLength(0);
  expect(adapter.getState().status).toBe('disposed');
  expect(container.childElementCount).toBe(0);
});
