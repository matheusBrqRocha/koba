import {
  matchesScenarioExecutionLedger,
  scenarioExecutionLedger,
  type KobaLocale,
  type ScenarioEventDetail,
  type ScenarioExecutionRequestDetail,
  type ScenarioExecutionSignal,
  type ScenarioJsonValue,
  type ScenarioPlanNode
} from '../../packages/contract/src';
import { describe, expect, it } from 'vitest';

export type ScenarioAdapterEventRecord = ScenarioEventDetail;

export interface ScenarioAdapterConformanceDriver {
  readonly container: HTMLElement;
  readonly signals: readonly ScenarioExecutionSignal[];
  readonly eventRecords: readonly ScenarioAdapterEventRecord[];
  mount(request: ScenarioExecutionRequestDetail): Promise<void> | void;
  update(request: ScenarioExecutionRequestDetail): Promise<void> | void;
  dispose(): Promise<void> | void;
  element(nodeId: string): HTMLElement | null;
  readComponentProp(nodeId: string, prop: string): unknown;
  readRootLang(): string | null;
  readHostLang(nodeId: string): string | null;
  focus(nodeId: string): void;
  activeNodeId(): string | null;
  activeElementIdentity(): Element | null;
  dispatchDeclaredEvent(
    nodeId: string,
    event: string,
    detail: ScenarioJsonValue
  ): void;
}

export interface ScenarioAdapterConformanceOptions {
  readonly runtime: ScenarioExecutionRequestDetail['runtime'];
  readonly createDriver: () => ScenarioAdapterConformanceDriver;
  readonly createRequest: (
    revision: number,
    locale: KobaLocale
  ) => ScenarioExecutionRequestDetail;
  readonly focusNodeId: string;
  readonly eventNodeId: string;
  readonly localizedProps: readonly {
    readonly nodeId: string;
    readonly prop: string;
  }[];
}

const nodeChildren = (node: ScenarioPlanNode): readonly ScenarioPlanNode[] => {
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

const flattenNodes = (root: ScenarioPlanNode): readonly ScenarioPlanNode[] => [
  root,
  ...nodeChildren(root).flatMap(flattenNodes)
];

const findNode = (root: ScenarioPlanNode, id: string): ScenarioPlanNode | null =>
  flattenNodes(root).find((node) => node.id === id) ?? null;

const expectCommittedTree = (
  driver: ScenarioAdapterConformanceDriver,
  request: ScenarioExecutionRequestDetail
): void => {
  const nodes = flattenNodes(request.plan.root);
  expect(driver.readRootLang()).toBe(request.environment.locale);
  const contentRoot = driver.element(request.plan.root.id);
  expect(contentRoot?.dataset.kobaScenarioBrand).toBe(
    request.environment.brand
  );
  expect(contentRoot?.dataset.kobaScenarioTheme).toBe(
    request.environment.theme
  );
  expect(contentRoot?.dataset.kobaScenarioLocale).toBe(
    request.environment.locale
  );
  expect(
    driver.container.querySelectorAll('[data-koba-scenario-node]')
  ).toHaveLength(nodes.filter((node) => node.kind === 'component').length);
  expect(
    [...driver.container.querySelectorAll<HTMLElement>('[data-koba-scenario-node]')].map(
      (element) => element.dataset.kobaScenarioNode
    )
  ).toEqual(
    nodes.filter((node) => node.kind === 'component').map((node) => node.id)
  );
  const domIds = new Set(nodes.map((node) => node.domId));
  expect(
    [...driver.container.querySelectorAll<HTMLElement>('[id]')]
      .filter((element) => domIds.has(element.id))
      .map((element) => element.id)
  ).toEqual(nodes.map((node) => node.domId));

  nodes.forEach((node) => {
    const element = driver.element(node.id);
    expect(element, `missing node ${node.id}`).not.toBeNull();
    expect(element?.id).toBe(node.domId);
    expect(element?.classList.contains(`koba-scenario-node--${node.kind}`)).toBe(
      true
    );
    if (node.kind === 'section') {
      const titleId = `${node.domId}--title`;
      const descriptionId = `${node.domId}--description`;
      const title = driver.container.ownerDocument.getElementById(titleId);
      expect(element?.tagName).toBe('SECTION');
      expect(element?.getAttribute('aria-labelledby')).toBe(titleId);
      expect(title?.tagName).toBe(`H${node.headingLevel}`);
      expect(title?.parentElement).toBe(element);
      expect(title?.textContent).toBe(node.title[request.environment.locale]);
      if (node.description) {
        const description = driver.container.ownerDocument.getElementById(
          descriptionId
        );
        expect(description?.tagName).toBe('P');
        expect(description?.parentElement).toBe(element);
        expect(description?.textContent).toBe(
          node.description[request.environment.locale]
        );
      } else {
        expect(
          driver.container.ownerDocument.getElementById(descriptionId)
        ).toBeNull();
      }
    } else if (node.kind === 'heading') {
      expect(element?.tagName).toBe(`H${node.headingLevel}`);
      expect(element?.textContent).toBe(node.text[request.environment.locale]);
    } else if (node.kind === 'text') {
      expect(element?.tagName).toBe(node.as.toUpperCase());
      expect(element?.textContent).toBe(node.text[request.environment.locale]);
    }
    if (node.kind !== 'component') {
      return;
    }
    expect(element?.dataset.kobaScenarioNode).toBe(node.id);
    expect(driver.readHostLang(node.id)).toBe(request.environment.locale);
    Object.entries(node.props).forEach(([name, value]) => {
      expect(driver.readComponentProp(node.id, name)).toEqual(value);
    });
    if (node.component.localeBinding === 'string-code') {
      expect(driver.readComponentProp(node.id, 'locale')).toBe(
        request.environment.locale
      );
    } else if (node.component.localeBinding === 'date-fns-object') {
      expect(
        (driver.readComponentProp(node.id, 'locale') as { code?: string })?.code
      ).toBe(request.environment.locale);
    }
    Object.entries(node.attributes).forEach(([name, value]) => {
      expect(element?.getAttribute(name)).toBe(value);
      value.split(/\s+/).forEach((reference) => {
        const target = driver.container.ownerDocument.getElementById(reference);
        expect(target).not.toBeNull();
        expect(target && driver.container.contains(target)).toBe(true);
      });
    });
    node.slots.forEach((slot) => {
      slot.children.forEach((child) => {
        expect(driver.element(child.id)?.parentElement).toBe(element);
      });
    });
  });
};

const expectSuccessfulSignals = (
  signals: readonly ScenarioExecutionSignal[],
  request: ScenarioExecutionRequestDetail,
  expectedTypes: readonly ScenarioExecutionSignal['type'][]
): void => {
  expect(signals.map((signal) => signal.type)).toEqual(expectedTypes);
  signals.forEach((signal) => {
    if (signal.type === 'settled') {
      expect(signal.detail.status).toBe('ready');
    }
    expect(
      matchesScenarioExecutionLedger(
        signal.detail,
        scenarioExecutionLedger(request)
      )
    ).toBe(true);
  });
};

export const defineScenarioAdapterConformance = (
  options: ScenarioAdapterConformanceOptions
): void => {
  describe(`${options.runtime} scenario adapter conformance`, () => {
    it('mounts the complete native plan with deterministic order, slots and IDs', async () => {
      const driver = options.createDriver();
      const request = options.createRequest(1, 'pt-BR');
      await driver.mount(request);

      expectCommittedTree(driver, request);
      expectSuccessfulSignals(driver.signals, request, ['ready', 'settled']);
      options.localizedProps.forEach(({ nodeId, prop }) => {
        const node = findNode(request.plan.root, nodeId);
        expect(node?.kind).toBe('component');
        if (node?.kind === 'component') {
          expect(driver.readComponentProp(nodeId, prop)).toBe(
            node.localizedProps[prop]?.['pt-BR']
          );
        }
      });

      await driver.dispose();
      expect(driver.container.childElementCount).toBe(0);
    });

    it('updates locale in place while preserving node and focus identity', async () => {
      const driver = options.createDriver();
      const initial = options.createRequest(1, 'pt-BR');
      const update = options.createRequest(2, 'en-US');
      await driver.mount(initial);
      const focusedElement = driver.element(options.focusNodeId);
      driver.focus(options.focusNodeId);
      const focusedIdentity = driver.activeElementIdentity();
      expect(driver.activeNodeId()).toBe(options.focusNodeId);
      expect(focusedIdentity).not.toBeNull();

      await driver.update(update);

      expect(driver.element(options.focusNodeId)).toBe(focusedElement);
      expect(driver.activeNodeId()).toBe(options.focusNodeId);
      expect(driver.activeElementIdentity()).toBe(focusedIdentity);
      expectCommittedTree(driver, update);
      options.localizedProps.forEach(({ nodeId, prop }) => {
        const node = findNode(update.plan.root, nodeId);
        if (node?.kind === 'component') {
          expect(driver.readComponentProp(nodeId, prop)).toBe(
            node.localizedProps[prop]?.['en-US']
          );
        }
      });
      expectSuccessfulSignals(driver.signals.slice(-1), update, ['settled']);

      await driver.dispose();
    });

    it('attributes a declared event once to its physical source with the full ledger', async () => {
      const driver = options.createDriver();
      const request = options.createRequest(1, 'pt-BR');
      await driver.mount(request);
      const node = findNode(request.plan.root, options.eventNodeId);
      expect(node?.kind).toBe('component');
      if (node?.kind !== 'component') {
        throw new Error(`Missing event component ${options.eventNodeId}.`);
      }
      const event = node.component.events[0];
      expect(event).toBeDefined();
      driver.dispatchDeclaredEvent(node.id, event.event, { clicked: true });

      expect(driver.eventRecords).toHaveLength(1);
      expect(driver.eventRecords[0]).toMatchObject({
        nodeId: node.id,
        componentKey: node.component.key,
        event: event.event,
        detail: { clicked: true }
      });
      expect(Object.isFrozen(driver.eventRecords[0])).toBe(true);
      expect(
        matchesScenarioExecutionLedger(
          driver.eventRecords[0],
          scenarioExecutionLedger(request)
        )
      ).toBe(true);

      await driver.dispose();
    });

    it('removes nodes and listeners on dispose without accepting late work', async () => {
      const driver = options.createDriver();
      const request = options.createRequest(1, 'pt-BR');
      await driver.mount(request);
      const eventNode = findNode(request.plan.root, options.eventNodeId);
      if (eventNode?.kind !== 'component') {
        throw new Error(`Missing event component ${options.eventNodeId}.`);
      }
      const source = driver.element(eventNode.id);
      const event = eventNode.component.events[0];
      const signalCount = driver.signals.length;
      const recordCount = driver.eventRecords.length;

      await driver.dispose();
      source?.dispatchEvent(
        new CustomEvent(event.event, {
          bubbles: event.bubbles,
          cancelable: event.cancelable,
          composed: event.composed,
          detail: { late: true }
        })
      );
      await driver.update(options.createRequest(2, 'es'));

      expect(driver.container.childElementCount).toBe(0);
      expect(driver.signals).toHaveLength(signalCount);
      expect(driver.eventRecords).toHaveLength(recordCount);
    });
  });
};
