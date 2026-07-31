import {
  ApplicationRef,
  createComponent,
  reflectComponentType,
  type ComponentRef,
  type Type
} from '@angular/core';
import { DIRECTIVES } from '@gol-smiles/tangerina-angular';
import {
  scenarioExecutionLedger,
  withScenarioEnvironmentLocale,
  type ScenarioEventDetail,
  type ScenarioPlanNode,
  type VerifiedScenarioExecutionRequestDetail
} from '@koba/contract';

type AngularScenarioComponent = Type<Record<string, unknown>>;

interface TextBinding {
  readonly element: HTMLElement;
  readonly text: Readonly<Record<'pt-BR' | 'en-US' | 'es', string>>;
}

interface ComponentBinding {
  readonly host: HTMLElement;
  readonly node: Extract<ScenarioPlanNode, { readonly kind: 'component' }>;
  readonly ref: ComponentRef<Record<string, unknown>>;
  attached: boolean;
}

interface AngularEventSource {
  subscribe(listener: (event: unknown) => void): { unsubscribe(): void };
}

export interface AngularScenarioFocusSnapshot {
  readonly nodeId: string;
  readonly shadowPaths: readonly (readonly number[])[];
}

export interface AngularScenarioTree {
  readonly root: HTMLElement;
  readonly nodes: ReadonlyMap<string, HTMLElement>;
  readonly componentRefs: ReadonlyMap<
    string,
    ComponentRef<Record<string, unknown>>
  >;
  applyRequest(request: VerifiedScenarioExecutionRequestDetail): void;
  captureFocus(): AngularScenarioFocusSnapshot | null;
  restoreFocus(snapshot: AngularScenarioFocusSnapshot | null): void;
  settle(): Promise<void>;
  cancelSettlement(): void;
  dispose(): void;
}

export type AngularScenarioDirectiveResolver = (
  name: string,
  collectionExport: string,
  selector: string
) => AngularScenarioComponent | null;

export type AngularScenarioEventHandler = (detail: ScenarioEventDetail) => void;

const directiveList = (DIRECTIVES ?? []) as unknown as readonly AngularScenarioComponent[];
const SCENARIO_RENDER_TIMEOUT_MS = 5_000;

export class AngularScenarioSettlementCancelledError extends TypeError {}

const selectorOf = (component: AngularScenarioComponent): string | null => {
  const selector = reflectComponentType(component)?.selector;
  return typeof selector === 'string' ? selector : null;
};

const directiveNameForSelector = (selector: string): string =>
  selector
    .split('-')
    .map((segment) =>
      segment.length > 0
        ? `${segment[0]?.toUpperCase()}${segment.slice(1)}`
        : ''
    )
    .join('');

const inputNamesOf = (
  component: AngularScenarioComponent
): ReadonlySet<string> => {
  const inputs = reflectComponentType(component)?.inputs ?? [];
  return new Set(
    inputs.flatMap(({ propName, templateName }) => [propName, templateName])
  );
};

export const resolveAngularScenarioDirective: AngularScenarioDirectiveResolver = (
  name,
  collectionExport,
  selector
) =>
  collectionExport === 'DIRECTIVES' &&
  name === directiveNameForSelector(selector)
    ? directiveList.find((component) => selectorOf(component) === selector) ??
      null
    : null;

const nextRenderFrame = (root: HTMLElement): Promise<void> =>
  new Promise((resolve) => {
    const view = root.ownerDocument.defaultView;
    const requestFrame = view?.requestAnimationFrame;
    const cancelFrame = view?.cancelAnimationFrame;
    let frame: number | undefined;
    let fallback: ReturnType<typeof setTimeout> | undefined;
    let finished = false;
    const finish = (): void => {
      if (finished) {
        return;
      }
      finished = true;
      if (fallback !== undefined) {
        clearTimeout(fallback);
      }
      if (frame !== undefined && cancelFrame) {
        cancelFrame.call(view, frame);
      }
      resolve();
    };
    fallback = setTimeout(finish, 50);
    if (requestFrame && root.ownerDocument.visibilityState === 'visible') {
      frame = requestFrame.call(view, finish);
    }
  });

const elementPath = (
  root: ParentNode,
  target: Element
): readonly number[] | null => {
  const children = [...root.children];
  for (let index = 0; index < children.length; index += 1) {
    const child = children[index];
    if (child === target) {
      return [index];
    }
    const nested = elementPath(child, target);
    if (nested) {
      return [index, ...nested];
    }
  }
  return null;
};

const elementAtPath = (
  root: ParentNode,
  path: readonly number[]
): HTMLElement | null => {
  let parent: ParentNode = root;
  let element: Element | undefined;
  for (const index of path) {
    element = parent.children.item(index) ?? undefined;
    if (!element) {
      return null;
    }
    parent = element;
  }
  return element instanceof HTMLElement ? element : null;
};

const effectiveComponentProps = (
  node: Extract<ScenarioPlanNode, { readonly kind: 'component' }>,
  request: VerifiedScenarioExecutionRequestDetail
): Readonly<Record<string, unknown>> => {
  const localized = Object.fromEntries(
    Object.entries(node.localizedProps).map(([name, value]) => [
      name,
      value[request.environment.locale]
    ])
  );
  return withScenarioEnvironmentLocale(
    node.component.localeBinding,
    { ...node.props, ...localized },
    request.environment.locale
  );
};

const firstScenarioComponentInPath = (event: Event): HTMLElement | null => {
  for (const target of event.composedPath()) {
    if (
      target instanceof HTMLElement &&
      target.hasAttribute('data-koba-scenario-node')
    ) {
      return target;
    }
  }
  let target = event.target;
  while (target instanceof Node) {
    if (
      target instanceof HTMLElement &&
      target.hasAttribute('data-koba-scenario-node')
    ) {
      return target;
    }
    target = target.parentNode;
  }
  return null;
};

const isEvent = (value: unknown): value is Event =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as Event).composedPath === 'function';

const destroyComponentBindings = (
  applicationRef: ApplicationRef,
  components: ComponentBinding[]
): void => {
  [...components].reverse().forEach((component) => {
    if (component.attached) {
      try {
        applicationRef.detachView(component.ref.hostView);
      } catch {
        // The application may already have destroyed the attached view.
      }
      component.attached = false;
    }
    try {
      component.ref.destroy();
    } catch {
      // Continue disposing the remaining independently attached views.
    }
  });
  components.length = 0;
};

export const createAngularScenarioTree = (
  applicationRef: ApplicationRef,
  ownerDocument: Document,
  request: VerifiedScenarioExecutionRequestDetail,
  onEvent: AngularScenarioEventHandler,
  resolveDirective: AngularScenarioDirectiveResolver =
    resolveAngularScenarioDirective
): AngularScenarioTree => {
  if (request.runtime !== 'angular') {
    throw new TypeError('Angular scenario renderer received a non-Angular plan.');
  }

  const nodes = new Map<string, HTMLElement>();
  const componentRefs = new Map<
    string,
    ComponentRef<Record<string, unknown>>
  >();
  const texts: TextBinding[] = [];
  const components: ComponentBinding[] = [];
  const subscriptions: Array<{ unsubscribe(): void }> = [];
  const settlementCancellers = new Set<() => void>();
  const consumedEvents = new WeakSet<Event>();
  let currentRequest = request;
  let disposed = false;
  let applying = false;

  const applyNodeIdentity = (
    element: HTMLElement,
    node: ScenarioPlanNode
  ): void => {
    element.id = node.domId;
    element.classList.add(`koba-scenario-node--${node.kind}`);
    if (node.span?.md) {
      element.dataset.kobaScenarioSpanMd = String(node.span.md);
    }
    if (node.span?.lg) {
      element.dataset.kobaScenarioSpanLg = String(node.span.lg);
    }
  };

  const bindComponentEvents = (component: ComponentBinding): void => {
    component.node.component.events.forEach(({ event: eventName }) => {
      const source = Reflect.get(
        component.ref.instance,
        eventName
      ) as AngularEventSource | undefined;
      if (!source || typeof source.subscribe !== 'function') {
        throw new TypeError(
          `Angular directive "${component.node.component.binding.name}" does not expose output "${eventName}".`
        );
      }
      subscriptions.push(
        source.subscribe((value) => {
          if (
            disposed ||
            applying ||
            !isEvent(value) ||
            consumedEvents.has(value)
          ) {
            return;
          }
          const sourceHost = firstScenarioComponentInPath(value);
          if (sourceHost !== component.host) {
            return;
          }
          consumedEvents.add(value);
          onEvent({
            ...scenarioExecutionLedger(currentRequest),
            nodeId: component.node.id,
            componentKey: component.node.component.key,
            event: eventName,
            detail: 'detail' in value ? (value as CustomEvent).detail : undefined
          });
        })
      );
    });
  };

  const renderNode = (node: ScenarioPlanNode): HTMLElement => {
    let element: HTMLElement;
    if (node.kind === 'section') {
      element = ownerDocument.createElement('section');
      element.setAttribute('aria-labelledby', `${node.domId}--title`);
      const title = ownerDocument.createElement(`h${node.headingLevel}`);
      title.id = `${node.domId}--title`;
      texts.push({ element: title, text: node.title });
      element.append(title);
      if (node.description) {
        const description = ownerDocument.createElement('p');
        description.id = `${node.domId}--description`;
        texts.push({ element: description, text: node.description });
        element.append(description);
      }
      node.children.forEach((child) => element.append(renderNode(child)));
    } else if (node.kind === 'heading') {
      element = ownerDocument.createElement(`h${node.headingLevel}`);
      texts.push({ element, text: node.text });
    } else if (node.kind === 'text') {
      element = ownerDocument.createElement(node.as);
      texts.push({ element, text: node.text });
    } else if (
      node.kind === 'stack' ||
      node.kind === 'row' ||
      node.kind === 'grid'
    ) {
      element = ownerDocument.createElement('div');
      element.dataset.kobaScenarioLayout = node.kind;
      element.dataset.kobaScenarioGap = node.gap;
      if ('align' in node && node.align) {
        element.dataset.kobaScenarioAlign = node.align;
      }
      if (node.kind === 'row' && node.justify) {
        element.dataset.kobaScenarioJustify = node.justify;
      }
      node.children.forEach((child) => element.append(renderNode(child)));
    } else {
      const binding = node.component.binding;
      if (
        binding.runtime !== 'angular' ||
        binding.kind !== 'directive' ||
        binding.packageName !== '@gol-smiles/tangerina-angular' ||
        binding.collectionExport !== 'DIRECTIVES' ||
        binding.selector !== node.component.tag
      ) {
        throw new TypeError(
          `Invalid Angular binding for scenario component "${node.component.key}".`
        );
      }
      const ComponentClass = resolveDirective(
        binding.name,
        binding.collectionExport,
        binding.selector
      );
      if (!ComponentClass || selectorOf(ComponentClass) !== binding.selector) {
        throw new TypeError(
          `Angular directive "${binding.name}" is not available in ${binding.collectionExport}.`
        );
      }

      const projectedNodes: Node[] = [];
      node.slots.forEach((slot) => {
        slot.children.forEach((child) => {
          const childElement = renderNode(child);
          if (slot.name) {
            childElement.slot = slot.name;
          }
          projectedNodes.push(childElement);
        });
      });
      element = ownerDocument.createElement(binding.selector);
      element.dataset.kobaScenarioNode = node.id;
      applyNodeIdentity(element, node);
      Object.entries(node.attributes).forEach(([name, value]) => {
        element.setAttribute(name, value);
      });
      const ref = createComponent(ComponentClass, {
        environmentInjector: applicationRef.injector,
        hostElement: element,
        projectableNodes: [projectedNodes]
      });
      const component: ComponentBinding = {
        host: element,
        node,
        ref,
        attached: false
      };
      components.push(component);
      componentRefs.set(node.id, ref);
      applicationRef.attachView(ref.hostView);
      component.attached = true;
      bindComponentEvents(component);
    }

    if (node.kind !== 'component') {
      applyNodeIdentity(element, node);
    }
    nodes.set(node.id, element);
    return element;
  };

  let root: HTMLElement;
  try {
    root = renderNode(request.plan.root);
  } catch (error) {
    subscriptions.splice(0).forEach((subscription) =>
      subscription.unsubscribe()
    );
    destroyComponentBindings(applicationRef, components);
    componentRefs.clear();
    nodes.clear();
    throw error;
  }

  const validatePhysicalTree = (): void => {
    const expectedNodes: ScenarioPlanNode[] = [];
    const visit = (node: ScenarioPlanNode): void => {
      expectedNodes.push(node);
      if (
        node.kind === 'section' ||
        node.kind === 'stack' ||
        node.kind === 'row' ||
        node.kind === 'grid'
      ) {
        node.children.forEach(visit);
      } else if (node.kind === 'component') {
        node.slots.forEach((slot) => slot.children.forEach(visit));
      }
    };
    visit(currentRequest.plan.root);
    const expectedComponentCount = expectedNodes.filter(
      (node) => node.kind === 'component'
    ).length;
    const physicalElements = [
      ...(root.matches('[id]') ? [root] : []),
      ...root.querySelectorAll<HTMLElement>('[id]')
    ];
    if (
      nodes.size !== expectedNodes.length ||
      componentRefs.size !== expectedComponentCount ||
      nodes.get(currentRequest.plan.root.id) !== root
    ) {
      throw new TypeError(
        'Angular scenario tree does not match the plan topology.'
      );
    }
    const matchesExactChildren = (
      element: HTMLElement,
      expected: readonly Element[]
    ): boolean => {
      const actual = [...element.children];
      return (
        actual.length === expected.length &&
        actual.every((child, index) => child === expected[index])
      );
    };
    const plannedChildren = (node: ScenarioPlanNode): readonly HTMLElement[] => {
      const children =
        node.kind === 'section' ||
        node.kind === 'stack' ||
        node.kind === 'row' ||
        node.kind === 'grid'
          ? node.children
          : node.kind === 'component'
            ? node.slots.flatMap((slot) => slot.children)
            : [];
      return children.map((child) => {
        const element = nodes.get(child.id);
        if (!element) {
          throw new TypeError(`Angular scenario node "${child.id}" is missing.`);
        }
        return element;
      });
    };
    expectedNodes.forEach((node) => {
      const element = nodes.get(node.id);
      if (
        !element ||
        element.id !== node.domId ||
        (element !== root && !root.contains(element)) ||
        physicalElements.filter((candidate) => candidate.id === node.domId)
          .length !== 1
      ) {
        throw new TypeError(`Angular scenario node "${node.id}" is missing.`);
      }
      if (node.kind === 'component') {
        const ref = componentRefs.get(node.id);
        if (
          !ref ||
          ref.location.nativeElement !== element ||
          element.tagName.toLowerCase() !== node.component.tag ||
          element.dataset.kobaScenarioNode !== node.id ||
          Object.entries(node.attributes).some(
            ([name, value]) => element.getAttribute(name) !== value
          )
        ) {
          throw new TypeError(
            `Angular scenario component "${node.id}" has an invalid physical host.`
          );
        }
      } else if (element.hasAttribute('data-koba-scenario-node')) {
        throw new TypeError(
          `Angular semantic node "${node.id}" cannot impersonate a component host.`
        );
      }
      const planChildren = plannedChildren(node);
      if (node.kind === 'section') {
        const title = element.children.item(0);
        const description = node.description ? element.children.item(1) : null;
        const generatedChildren = [title, description].filter(
          (child): child is Element => child !== null
        );
        if (
          !(title instanceof HTMLElement) ||
          title.id !== `${node.domId}--title` ||
          title.tagName.toLowerCase() !== `h${node.headingLevel}` ||
          (node.description &&
            (!(description instanceof HTMLElement) ||
              description.id !== `${node.domId}--description` ||
              description.tagName.toLowerCase() !== 'p')) ||
          !matchesExactChildren(element, [...generatedChildren, ...planChildren])
        ) {
          throw new TypeError(
            `Angular scenario section "${node.id}" has invalid child topology.`
          );
        }
      } else if (
        node.kind === 'stack' ||
        node.kind === 'row' ||
        node.kind === 'grid'
      ) {
        if (!matchesExactChildren(element, planChildren)) {
          throw new TypeError(
            `Angular scenario layout "${node.id}" has invalid child topology.`
          );
        }
      } else if (node.kind === 'component') {
        if (!matchesExactChildren(element, planChildren)) {
          throw new TypeError(
            `Angular scenario component "${node.id}" has invalid projected topology.`
          );
        }
        node.slots.forEach((slot) => {
          slot.children.forEach((child) => {
            if (nodes.get(child.id)?.slot !== slot.name) {
              throw new TypeError(
                `Angular scenario slot "${slot.id}" has invalid physical projection.`
              );
            }
          });
        });
      } else if (element.childElementCount !== 0) {
        throw new TypeError(
          `Angular scenario leaf "${node.id}" cannot contain physical children.`
        );
      }
    });
  };

  const applyRequest = (
    nextRequest: VerifiedScenarioExecutionRequestDetail
  ): void => {
    if (disposed) {
      return;
    }
    if (
      nextRequest.runtime !== 'angular' ||
      nextRequest.planFingerprint !== currentRequest.planFingerprint
    ) {
      throw new TypeError(
        'Angular scenario updates require the committed plan identity.'
      );
    }
    applying = true;
    try {
      root.lang = nextRequest.environment.locale;
      root.dataset.kobaScenarioBrand = nextRequest.environment.brand;
      root.dataset.kobaScenarioTheme = nextRequest.environment.theme;
      root.dataset.kobaScenarioLocale = nextRequest.environment.locale;
      texts.forEach(({ element, text }) => {
        element.textContent = text[nextRequest.environment.locale];
      });
      components.forEach(({ host, node, ref }) => {
        host.lang = nextRequest.environment.locale;
        host.dataset.kobaLocale = nextRequest.environment.locale;
        const inputs = inputNamesOf(
          ref.componentType as AngularScenarioComponent
        );
        Object.entries(effectiveComponentProps(node, nextRequest)).forEach(
          ([name, value]) => {
            if (!inputs.has(name)) {
              throw new TypeError(
                `Angular directive "${node.component.binding.name}" does not expose input "${name}".`
              );
            }
            ref.setInput(name, value);
          }
        );
        ref.changeDetectorRef.detectChanges();
      });
      currentRequest = nextRequest;
      validatePhysicalTree();
    } finally {
      applying = false;
    }
  };

  try {
    applyRequest(request);
  } catch (error) {
    subscriptions.splice(0).forEach((subscription) =>
      subscription.unsubscribe()
    );
    destroyComponentBindings(applicationRef, components);
    componentRefs.clear();
    nodes.clear();
    throw error;
  }

  const settle = (): Promise<void> => {
    if (disposed) {
      return Promise.reject(
        new TypeError('Angular scenario tree is disposed.')
      );
    }
    return new Promise<void>((resolve, reject) => {
      let finished = false;
      let timeout: ReturnType<typeof setTimeout> | undefined;
      const finish = (callback: () => void): void => {
        if (finished) {
          return;
        }
        finished = true;
        if (timeout !== undefined) {
          clearTimeout(timeout);
        }
        ownerDocument.removeEventListener('visibilitychange', armTimeout);
        settlementCancellers.delete(cancel);
        callback();
      };
      const cancel = (): void =>
        finish(() =>
          reject(
            new AngularScenarioSettlementCancelledError(
              'Angular scenario settlement cancelled.'
            )
          )
        );
      function armTimeout(): void {
        if (timeout !== undefined) {
          clearTimeout(timeout);
          timeout = undefined;
        }
        if (ownerDocument.visibilityState === 'hidden') {
          return;
        }
        timeout = setTimeout(
          () =>
            finish(() =>
              reject(
                new TypeError('Angular scenario render settlement timed out.')
              )
            ),
          SCENARIO_RENDER_TIMEOUT_MS
        );
      }
      settlementCancellers.add(cancel);
      ownerDocument.addEventListener('visibilitychange', armTimeout);
      armTimeout();
      const task = (async (): Promise<void> => {
        await Promise.all(
          components.map(async ({ host }) => {
            const componentOnReady = Reflect.get(host, 'componentOnReady');
            if (typeof componentOnReady === 'function') {
              await Promise.resolve(componentOnReady.call(host));
            }
          })
        );
        await nextRenderFrame(root);
      })();
      task.then(
        () => finish(resolve),
        (error: unknown) => finish(() => reject(error))
      );
    });
  };

  const captureFocus = (): AngularScenarioFocusSnapshot | null => {
    const active = ownerDocument.activeElement;
    if (!(active instanceof HTMLElement)) {
      return null;
    }
    const host = active.hasAttribute('data-koba-scenario-node')
      ? active
      : active.closest<HTMLElement>('[data-koba-scenario-node]');
    const nodeId = host?.dataset.kobaScenarioNode;
    if (!host || !nodeId || !root.contains(host)) {
      return null;
    }
    const shadowPaths: Array<readonly number[]> = [];
    let shadowHost = host;
    while (shadowHost.shadowRoot?.activeElement instanceof HTMLElement) {
      const shadowActive = shadowHost.shadowRoot.activeElement;
      const path = elementPath(shadowHost.shadowRoot, shadowActive);
      if (!path) {
        break;
      }
      shadowPaths.push(path);
      shadowHost = shadowActive;
    }
    return { nodeId, shadowPaths };
  };

  const restoreFocus = (
    snapshot: AngularScenarioFocusSnapshot | null
  ): void => {
    if (!snapshot || disposed) {
      return;
    }
    let target = nodes.get(snapshot.nodeId) ?? null;
    if (!target) {
      return;
    }
    for (const path of snapshot.shadowPaths) {
      const shadowRoot = target.shadowRoot;
      if (!shadowRoot) {
        break;
      }
      const shadowTarget = elementAtPath(shadowRoot, path);
      if (!shadowTarget) {
        break;
      }
      target = shadowTarget;
    }
    target.focus({ preventScroll: true });
  };

  return {
    root,
    nodes,
    componentRefs,
    applyRequest,
    captureFocus,
    restoreFocus,
    settle,
    cancelSettlement: () => {
      [...settlementCancellers].forEach((cancel) => cancel());
    },
    dispose: () => {
      if (disposed) {
        return;
      }
      disposed = true;
      [...settlementCancellers].forEach((cancel) => cancel());
      subscriptions.splice(0).forEach((subscription) =>
        subscription.unsubscribe()
      );
      destroyComponentBindings(applicationRef, components);
      componentRefs.clear();
      nodes.clear();
    }
  };
};
