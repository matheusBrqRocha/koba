import {
  scenarioExecutionLedger,
  withScenarioEnvironmentLocale,
  type ScenarioEventDetail,
  type ScenarioPlanNode,
  type VerifiedScenarioExecutionRequestDetail
} from '@koba/contract';

interface TextBinding {
  readonly element: HTMLElement;
  readonly text: Readonly<Record<'pt-BR' | 'en-US' | 'es', string>>;
}

interface ComponentBinding {
  readonly host: HTMLElement;
  readonly node: Extract<ScenarioPlanNode, { readonly kind: 'component' }>;
}

interface PropertySnapshot {
  readonly host: HTMLElement;
  readonly name: string;
  readonly hadOwn: boolean;
  readonly descriptor?: PropertyDescriptor;
  readonly value: unknown;
}

export interface WcScenarioFocusSnapshot {
  readonly nodeId: string;
  readonly shadowPaths: readonly (readonly number[])[];
}

export interface WcScenarioTree {
  readonly root: HTMLElement;
  readonly nodes: ReadonlyMap<string, HTMLElement>;
  applyRequest(request: VerifiedScenarioExecutionRequestDetail): void;
  captureFocus(): WcScenarioFocusSnapshot | null;
  restoreFocus(snapshot: WcScenarioFocusSnapshot | null): void;
  settle(): Promise<void>;
  cancelSettlement(): void;
  dispose(): void;
}

export type WcScenarioEventHandler = (detail: ScenarioEventDetail) => void;

const SCENARIO_RENDER_TIMEOUT_MS = 5_000;

export class WcScenarioSettlementCancelledError extends TypeError {}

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

const setHostProperty = (
  host: HTMLElement,
  name: string,
  value: unknown
): void => {
  if (name === '__proto__') {
    Object.defineProperty(host, name, {
      configurable: true,
      enumerable: true,
      writable: true,
      value
    });
    return;
  }
  if (!Reflect.set(host, name, value)) {
    throw new TypeError(`Unable to assign scenario prop "${name}".`);
  }
};

const restoreHostProperty = (snapshot: PropertySnapshot): boolean => {
  try {
    if (snapshot.name === '__proto__') {
      if (snapshot.hadOwn && snapshot.descriptor) {
        Object.defineProperty(snapshot.host, snapshot.name, snapshot.descriptor);
        return true;
      } else {
        return Reflect.deleteProperty(snapshot.host, snapshot.name);
      }
    }
    if (!Reflect.set(snapshot.host, snapshot.name, snapshot.value)) {
      return false;
    }
    if (!snapshot.hadOwn && Object.hasOwn(snapshot.host, snapshot.name)) {
      if (!Reflect.deleteProperty(snapshot.host, snapshot.name)) {
        return false;
      }
    } else if (snapshot.hadOwn && snapshot.descriptor) {
      Object.defineProperty(snapshot.host, snapshot.name, snapshot.descriptor);
    }
    return true;
  } catch {
    return false;
  }
};

const matchesPropertySnapshot = (snapshot: PropertySnapshot): boolean => {
  try {
    const descriptor = Object.getOwnPropertyDescriptor(
      snapshot.host,
      snapshot.name
    );
    if ((descriptor !== undefined) !== snapshot.hadOwn) {
      return false;
    }
    if (snapshot.descriptor && descriptor) {
      if (
        descriptor.configurable !== snapshot.descriptor.configurable ||
        descriptor.enumerable !== snapshot.descriptor.enumerable ||
        ('writable' in descriptor &&
          'writable' in snapshot.descriptor &&
          descriptor.writable !== snapshot.descriptor.writable) ||
        ('get' in descriptor &&
          'get' in snapshot.descriptor &&
          descriptor.get !== snapshot.descriptor.get) ||
        ('set' in descriptor &&
          'set' in snapshot.descriptor &&
          descriptor.set !== snapshot.descriptor.set)
      ) {
        return false;
      }
    }
    return Object.is(Reflect.get(snapshot.host, snapshot.name), snapshot.value);
  } catch {
    return false;
  }
};

export class WcScenarioRollbackError extends TypeError {}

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

const firstScenarioComponentInPath = (
  event: Event
): HTMLElement | null => {
  const path = event.composedPath();
  for (const target of path) {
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

export const createWcScenarioTree = (
  request: VerifiedScenarioExecutionRequestDetail,
  onEvent: WcScenarioEventHandler
): WcScenarioTree => {
  if (request.runtime !== 'wc') {
    throw new TypeError('WC scenario renderer received a non-WC plan.');
  }

  const nodes = new Map<string, HTMLElement>();
  const texts: TextBinding[] = [];
  const components: ComponentBinding[] = [];
  const cleanupListeners: Array<() => void> = [];
  const settlementCancellers = new Set<() => void>();
  const consumedEvents = new WeakSet<Event>();
  let currentRequest = request;
  let disposed = false;
  let applying = false;

  const renderNode = (node: ScenarioPlanNode): HTMLElement => {
    let element: HTMLElement;
    if (node.kind === 'section') {
      element = document.createElement('section');
      element.setAttribute('aria-labelledby', `${node.domId}--title`);
      const title = document.createElement(`h${node.headingLevel}`);
      title.id = `${node.domId}--title`;
      texts.push({ element: title, text: node.title });
      element.append(title);
      if (node.description) {
        const description = document.createElement('p');
        description.id = `${node.domId}--description`;
        texts.push({ element: description, text: node.description });
        element.append(description);
      }
      node.children.forEach((child) => element.append(renderNode(child)));
    } else if (node.kind === 'heading') {
      element = document.createElement(`h${node.headingLevel}`);
      texts.push({ element, text: node.text });
    } else if (node.kind === 'text') {
      element = document.createElement(node.as);
      texts.push({ element, text: node.text });
    } else if (
      node.kind === 'stack' ||
      node.kind === 'row' ||
      node.kind === 'grid'
    ) {
      element = document.createElement('div');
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
        binding.runtime !== 'wc' ||
        binding.kind !== 'custom-element' ||
        binding.name !== node.component.tag ||
        !customElements.get(binding.name)
      ) {
        throw new TypeError(
          `Custom Element "${node.component.tag}" is not registered for scenario execution.`
        );
      }
      element = document.createElement(binding.name);
      element.dataset.kobaScenarioNode = node.id;
      Object.entries(node.attributes).forEach(([name, value]) => {
        element.setAttribute(name, value);
      });
      node.slots.forEach((slot) => {
        slot.children.forEach((child) => {
          const childElement = renderNode(child);
          if (slot.name) {
            childElement.slot = slot.name;
          }
          element.append(childElement);
        });
      });
      const component = { host: element, node };
      components.push(component);
      node.component.events.forEach(({ event: eventName }) => {
        const listener: EventListener = (event) => {
          if (disposed || applying || consumedEvents.has(event)) {
            return;
          }
          const source = firstScenarioComponentInPath(event);
          if (source !== element) {
            return;
          }
          consumedEvents.add(event);
          onEvent({
            ...scenarioExecutionLedger(currentRequest),
            nodeId: node.id,
            componentKey: node.component.key,
            event: eventName,
            detail: event instanceof CustomEvent ? event.detail : undefined
          });
        };
        element.addEventListener(eventName, listener);
        cleanupListeners.push(() =>
          element.removeEventListener(eventName, listener)
        );
      });
    }

    element.id = node.domId;
    element.classList.add(`koba-scenario-node--${node.kind}`);
    nodes.set(node.id, element);
    if (node.span?.md) {
      element.dataset.kobaScenarioSpanMd = String(node.span.md);
    }
    if (node.span?.lg) {
      element.dataset.kobaScenarioSpanLg = String(node.span.lg);
    }
    return element;
  };

  const root = renderNode(request.plan.root);

  const applyRequest = (
    nextRequest: VerifiedScenarioExecutionRequestDetail
  ): void => {
    if (disposed) {
      return;
    }
    if (
      nextRequest.runtime !== 'wc' ||
      nextRequest.planFingerprint !== currentRequest.planFingerprint
    ) {
      throw new TypeError('WC scenario updates require the committed plan identity.');
    }
    const previousText = texts.map(({ element }) => element.textContent);
    const propertyUpdates = components.flatMap(({ host, node }) =>
      Object.entries(effectiveComponentProps(node, nextRequest)).map(
        ([name, value]) => ({ host, name, value })
      )
    );
    const snapshots: PropertySnapshot[] = [];
    const previousHostEnvironment = components.map(({ host }) => ({
      host,
      lang: host.lang,
      locale: host.dataset.kobaLocale
    }));
    const previousRootEnvironment = {
      lang: root.lang,
      brand: root.dataset.kobaScenarioBrand,
      theme: root.dataset.kobaScenarioTheme,
      locale: root.dataset.kobaScenarioLocale
    };
    applying = true;
    try {
      root.lang = nextRequest.environment.locale;
      root.dataset.kobaScenarioBrand = nextRequest.environment.brand;
      root.dataset.kobaScenarioTheme = nextRequest.environment.theme;
      root.dataset.kobaScenarioLocale = nextRequest.environment.locale;
      texts.forEach(({ element, text }) => {
        element.textContent = text[nextRequest.environment.locale];
      });
      propertyUpdates.forEach(({ host, name }) => {
        const descriptor = Object.getOwnPropertyDescriptor(host, name);
        snapshots.push({
          host,
          name,
          hadOwn: descriptor !== undefined,
          ...(descriptor ? { descriptor } : {}),
          value: Reflect.get(host, name)
        });
      });
      components.forEach(({ host }) => {
        host.lang = nextRequest.environment.locale;
        host.dataset.kobaLocale = nextRequest.environment.locale;
      });
      propertyUpdates.forEach(({ host, name, value }) =>
        setHostProperty(host, name, value)
      );
      currentRequest = nextRequest;
    } catch (error) {
      let restored = true;
      snapshots.reverse().forEach((snapshot) => {
        if (!restoreHostProperty(snapshot)) {
          restored = false;
        }
      });
      try {
        previousHostEnvironment.forEach(({ host, lang, locale }) => {
          host.lang = lang;
          if (locale === undefined) {
            delete host.dataset.kobaLocale;
          } else {
            host.dataset.kobaLocale = locale;
          }
        });
        texts.forEach(({ element }, index) => {
          element.textContent = previousText[index];
        });
        const restoreDataset = (
          name: 'kobaScenarioBrand' | 'kobaScenarioTheme' | 'kobaScenarioLocale',
          value: string | undefined
        ): void => {
          if (value === undefined) {
            delete root.dataset[name];
          } else {
            root.dataset[name] = value;
          }
        };
        restoreDataset('kobaScenarioBrand', previousRootEnvironment.brand);
        restoreDataset('kobaScenarioTheme', previousRootEnvironment.theme);
        restoreDataset('kobaScenarioLocale', previousRootEnvironment.locale);
        root.lang = previousRootEnvironment.lang;
      } catch {
        restored = false;
      }
      if (
        !snapshots.every(matchesPropertySnapshot) ||
        !previousHostEnvironment.every(
          ({ host, lang, locale }) =>
            host.lang === lang && host.dataset.kobaLocale === locale
        ) ||
        !texts.every(
          ({ element }, index) => element.textContent === previousText[index]
        ) ||
        root.lang !== previousRootEnvironment.lang ||
        root.dataset.kobaScenarioBrand !== previousRootEnvironment.brand ||
        root.dataset.kobaScenarioTheme !== previousRootEnvironment.theme ||
        root.dataset.kobaScenarioLocale !== previousRootEnvironment.locale
      ) {
        restored = false;
      }
      if (!restored) {
        throw new WcScenarioRollbackError(
          'Unable to restore the committed WC scenario tree.'
        );
      }
      throw error;
    } finally {
      applying = false;
    }
  };

  applyRequest(request);

  const settle = (): Promise<void> => {
    if (disposed) {
      return Promise.reject(new TypeError('WC scenario tree is disposed.'));
    }
    return new Promise<void>((resolve, reject) => {
      let finished = false;
      let timeout: ReturnType<typeof setTimeout> | undefined;
      const document = root.ownerDocument;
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
            new WcScenarioSettlementCancelledError(
              'WC scenario settlement cancelled.'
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
              reject(new TypeError('WC scenario render settlement timed out.'))
            ),
          SCENARIO_RENDER_TIMEOUT_MS
        );
      }
      settlementCancellers.add(cancel);
      document.addEventListener('visibilitychange', armTimeout);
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

  const captureFocus = (): WcScenarioFocusSnapshot | null => {
    const active = root.ownerDocument.activeElement;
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

  const restoreFocus = (snapshot: WcScenarioFocusSnapshot | null): void => {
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
    applyRequest,
    captureFocus,
    restoreFocus,
    settle,
    cancelSettlement: () => {
      [...settlementCancellers].forEach((cancel) => cancel());
    },
    dispose: () => {
      disposed = true;
      [...settlementCancellers].forEach((cancel) => cancel());
      cleanupListeners.splice(0).forEach((cleanup) => cleanup());
      nodes.clear();
    }
  };
};
