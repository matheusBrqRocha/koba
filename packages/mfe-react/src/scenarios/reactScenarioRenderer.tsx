import * as TangerinaReact from '@gol-smiles/tangerina-react';
import {
  scenarioExecutionLedger,
  withScenarioEnvironmentLocale,
  type ScenarioEventDetail,
  type ScenarioPlanNode,
  type VerifiedScenarioExecutionRequestDetail
} from '@koba/contract';
import {
  createElement,
  type ComponentType,
  type ReactElement,
  type ReactNode
} from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';

export interface ReactScenarioFocusSnapshot {
  readonly nodeId: string;
  readonly shadowPaths: readonly (readonly number[])[];
}

export interface ReactScenarioTree {
  attach(): void;
  applyRequest(request: VerifiedScenarioExecutionRequestDetail): void;
  captureFocus(): ReactScenarioFocusSnapshot | null;
  restoreFocus(snapshot: ReactScenarioFocusSnapshot | null): void;
  settle(): Promise<void>;
  cancelSettlement(): void;
  dispose(): void;
}

export type ReactScenarioEventHandler = (detail: ScenarioEventDetail) => void;

export type ReactScenarioComponent = ComponentType<Record<string, unknown>>;
export type ReactScenarioComponentResolver = (
  name: string
) => ReactScenarioComponent | null;

const WRAPPER_EXPORTS = TangerinaReact as unknown as Readonly<
  Record<string, ReactScenarioComponent | undefined>
>;
const SCENARIO_RENDER_TIMEOUT_MS = 5_000;

export const resolveReactScenarioExport = (
  name: string
): ReactScenarioComponent | null => WRAPPER_EXPORTS[name] ?? null;

export class ReactScenarioSettlementCancelledError extends TypeError {}

const nextRenderFrame = (container: HTMLElement): Promise<void> =>
  new Promise((resolve) => {
    const view = container.ownerDocument.defaultView;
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
    if (requestFrame && container.ownerDocument.visibilityState === 'visible') {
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

const validateReactBindings = (
  node: ScenarioPlanNode,
  resolveComponent: ReactScenarioComponentResolver
): void => {
  if (node.kind === 'component') {
    const binding = node.component.binding;
    if (
      binding.runtime !== 'react' ||
      binding.kind !== 'named-export' ||
      binding.packageName !== '@gol-smiles/tangerina-react' ||
      !resolveComponent(binding.name)
    ) {
      throw new TypeError(
        `React export "${binding.name}" is unavailable for scenario execution.`
      );
    }
  }
  childrenOf(node).forEach((child) =>
    validateReactBindings(child, resolveComponent)
  );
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

const commonNodeProps = (
  node: ScenarioPlanNode,
  request: VerifiedScenarioExecutionRequestDetail,
  slot: string | undefined
): Record<string, unknown> => ({
  key: node.id,
  id: node.domId,
  className: `koba-scenario-node--${node.kind}`,
  ...(slot ? { slot } : {}),
  ...(node.span?.md
    ? { 'data-koba-scenario-span-md': String(node.span.md) }
    : {}),
  ...(node.span?.lg
    ? { 'data-koba-scenario-span-lg': String(node.span.lg) }
    : {}),
  ...(node.id === request.plan.root.id
    ? {
        lang: request.environment.locale,
        'data-koba-scenario-brand': request.environment.brand,
        'data-koba-scenario-theme': request.environment.theme,
        'data-koba-scenario-locale': request.environment.locale
      }
    : {})
});

export const createReactScenarioTree = (
  container: HTMLElement,
  request: VerifiedScenarioExecutionRequestDetail,
  onEvent: ReactScenarioEventHandler,
  resolveComponent: ReactScenarioComponentResolver =
    resolveReactScenarioExport
): ReactScenarioTree => {
  if (request.runtime !== 'react') {
    throw new TypeError('React scenario renderer received a non-React plan.');
  }
  validateReactBindings(request.plan.root, resolveComponent);

  const nodes = new Map<string, HTMLElement>();
  const settlementCancellers = new Set<() => void>();
  const consumedEvents = new WeakSet<Event>();
  let currentRequest = request;
  let reactRoot: Root | null = null;
  let attached = false;
  let disposed = false;
  let applying = false;

  const renderNode = (
    node: ScenarioPlanNode,
    slot?: string
  ): ReactElement => {
    const common = commonNodeProps(node, currentRequest, slot);
    if (node.kind === 'section') {
      const children: ReactNode[] = [
        createElement(
          `h${node.headingLevel}`,
          { key: `${node.id}--title`, id: `${node.domId}--title` },
          node.title[currentRequest.environment.locale]
        )
      ];
      if (node.description) {
        children.push(
          createElement(
            'p',
            {
              key: `${node.id}--description`,
              id: `${node.domId}--description`
            },
            node.description[currentRequest.environment.locale]
          )
        );
      }
      children.push(...node.children.map((child) => renderNode(child)));
      return createElement(
        'section',
        {
          ...common,
          'aria-labelledby': `${node.domId}--title`
        },
        ...children
      );
    }
    if (node.kind === 'heading') {
      return createElement(
        `h${node.headingLevel}`,
        common,
        node.text[currentRequest.environment.locale]
      );
    }
    if (node.kind === 'text') {
      return createElement(
        node.as,
        common,
        node.text[currentRequest.environment.locale]
      );
    }
    if (
      node.kind === 'stack' ||
      node.kind === 'row' ||
      node.kind === 'grid'
    ) {
      return createElement(
        'div',
        {
          ...common,
          'data-koba-scenario-layout': node.kind,
          'data-koba-scenario-gap': node.gap,
          ...('align' in node && node.align
            ? { 'data-koba-scenario-align': node.align }
            : {}),
          ...(node.kind === 'row' && node.justify
            ? { 'data-koba-scenario-justify': node.justify }
            : {})
        },
        ...node.children.map((child) => renderNode(child))
      );
    }

    const binding = node.component.binding;
    if (binding.runtime !== 'react' || binding.kind !== 'named-export') {
      throw new TypeError(
        `React binding is unavailable for component "${node.component.key}".`
      );
    }
    const Component = resolveComponent(binding.name);
    if (!Component) {
      throw new TypeError(
        `React export "${binding.name}" is unavailable for scenario execution.`
      );
    }
    const eventHandlers = Object.fromEntries(
      node.component.events.map(({ event, reactProp }) => [
        reactProp,
        (domEvent: CustomEvent): void => {
          if (disposed || applying || consumedEvents.has(domEvent)) {
            return;
          }
          const source = firstScenarioComponentInPath(domEvent);
          if (source?.dataset.kobaScenarioNode !== node.id) {
            return;
          }
          consumedEvents.add(domEvent);
          onEvent({
            ...scenarioExecutionLedger(currentRequest),
            nodeId: node.id,
            componentKey: node.component.key,
            event,
            detail: domEvent.detail
          });
        }
      ])
    );
    const children = node.slots.flatMap((planSlot) =>
      planSlot.children.map((child) =>
        renderNode(child, planSlot.name || undefined)
      )
    );
    return createElement(
      Component,
      {
        ...effectiveComponentProps(node, currentRequest),
        ...node.attributes,
        ...common,
        ...eventHandlers,
        lang: currentRequest.environment.locale,
        'data-koba-locale': currentRequest.environment.locale,
        'data-koba-scenario-node': node.id
      },
      ...children
    );
  };

  const refreshNodes = (): void => {
    nodes.clear();
    const elementsById = new Map<string, HTMLElement[]>();
    container.querySelectorAll<HTMLElement>('[id]').forEach((element) => {
      const matches = elementsById.get(element.id) ?? [];
      matches.push(element);
      elementsById.set(element.id, matches);
    });
    let expectedCount = 0;
    const register = (node: ScenarioPlanNode): void => {
      expectedCount += 1;
      const matches = elementsById.get(node.domId) ?? [];
      if (matches.length !== 1) {
        throw new TypeError(
          `React scenario node "${node.id}" did not render exactly once.`
        );
      }
      const element = matches[0];
      if (node.kind === 'component') {
        if (
          element.tagName.toLowerCase() !== node.component.tag ||
          element.dataset.kobaScenarioNode !== node.id
        ) {
          throw new TypeError(
            `React scenario component "${node.id}" rendered an invalid host.`
          );
        }
      } else if (element.hasAttribute('data-koba-scenario-node')) {
        throw new TypeError(
          `React scenario node "${node.id}" exposed component identity.`
        );
      }
      nodes.set(node.id, element);
      childrenOf(node).forEach(register);
    };
    register(currentRequest.plan.root);
    if (
      nodes.size !== expectedCount ||
      container.childElementCount !== 1 ||
      container.firstElementChild !== nodes.get(currentRequest.plan.root.id)
    ) {
      throw new TypeError('React scenario rendered an incomplete root tree.');
    }
  };

  const renderRequest = (
    nextRequest: VerifiedScenarioExecutionRequestDetail
  ): void => {
    if (disposed || !reactRoot) {
      throw new TypeError('React scenario tree is not available.');
    }
    if (
      nextRequest.runtime !== 'react' ||
      nextRequest.planFingerprint !== currentRequest.planFingerprint
    ) {
      throw new TypeError(
        'React scenario updates require the committed plan identity.'
      );
    }
    currentRequest = nextRequest;
    applying = true;
    try {
      flushSync(() => reactRoot?.render(renderNode(nextRequest.plan.root)));
      refreshNodes();
    } finally {
      applying = false;
    }
  };

  const settle = (): Promise<void> => {
    if (disposed || !attached) {
      return Promise.reject(new TypeError('React scenario tree is disposed.'));
    }
    return new Promise<void>((resolve, reject) => {
      let finished = false;
      let timeout: ReturnType<typeof setTimeout> | undefined;
      const document = container.ownerDocument;
      const finish = (callback: () => void): void => {
        if (finished) {
          return;
        }
        finished = true;
        if (timeout !== undefined) {
          clearTimeout(timeout);
        }
        document.removeEventListener('visibilitychange', armTimeout);
        settlementCancellers.delete(cancel);
        callback();
      };
      const cancel = (): void =>
        finish(() =>
          reject(
            new ReactScenarioSettlementCancelledError(
              'React scenario settlement cancelled.'
            )
          )
        );
      function armTimeout(): void {
        if (timeout !== undefined) {
          clearTimeout(timeout);
          timeout = undefined;
        }
        if (document.visibilityState === 'hidden') {
          return;
        }
        timeout = setTimeout(
          () =>
            finish(() =>
              reject(
                new TypeError('React scenario render settlement timed out.')
              )
            ),
          SCENARIO_RENDER_TIMEOUT_MS
        );
      }
      settlementCancellers.add(cancel);
      document.addEventListener('visibilitychange', armTimeout);
      armTimeout();
      const task = (async (): Promise<void> => {
        const hosts = [
          ...container.querySelectorAll<HTMLElement>(
            '[data-koba-scenario-node]'
          )
        ];
        await Promise.all(
          hosts.map(async (host) => {
            const componentOnReady = Reflect.get(host, 'componentOnReady');
            if (typeof componentOnReady === 'function') {
              await Promise.resolve(componentOnReady.call(host));
            }
          })
        );
        await nextRenderFrame(container);
      })();
      task.then(
        () => finish(resolve),
        (error: unknown) => finish(() => reject(error))
      );
    });
  };

  const captureFocus = (): ReactScenarioFocusSnapshot | null => {
    const active = container.ownerDocument.activeElement;
    if (!(active instanceof HTMLElement)) {
      return null;
    }
    const host = active.hasAttribute('data-koba-scenario-node')
      ? active
      : active.closest<HTMLElement>('[data-koba-scenario-node]');
    const nodeId = host?.dataset.kobaScenarioNode;
    if (!host || !nodeId || !container.contains(host)) {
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
    snapshot: ReactScenarioFocusSnapshot | null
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
    attach: () => {
      if (disposed || attached) {
        throw new TypeError('React scenario tree cannot be attached.');
      }
      reactRoot = createRoot(container);
      attached = true;
      renderRequest(request);
    },
    applyRequest: renderRequest,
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
      if (reactRoot) {
        try {
          reactRoot.unmount();
        } catch {
          // The adapter still owns and clears the container after cleanup failure.
        }
        reactRoot = null;
      }
      attached = false;
      nodes.clear();
    }
  };
};
