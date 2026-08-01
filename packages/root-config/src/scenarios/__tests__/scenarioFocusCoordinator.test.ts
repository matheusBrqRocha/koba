import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type {
  ScenarioExecutionContext,
  ScenarioExecutionLedger,
  ScenarioSettledDetail
} from '@koba/contract';
import {
  createScenarioFocusCoordinator,
  focusScenarioTarget,
  type ScenarioFocusCoordinator
} from '../scenarioFocusCoordinator';

const coordinators: ScenarioFocusCoordinator[] = [];
const trackedCoordinator = (
  options: Parameters<typeof createScenarioFocusCoordinator>[0]
): ScenarioFocusCoordinator => {
  const coordinator = createScenarioFocusCoordinator(options);
  coordinators.push(coordinator);
  return coordinator;
};

const ledger = (revision = 1): ScenarioExecutionLedger => ({
  sessionId: 'page-session-1',
  revision,
  scenarioKey: 'card-action-smoke',
  runtime: 'wc',
  environmentFingerprint: `environment-${revision}`,
  planFingerprint: `plan-${revision}`
});

const ready = (
  execution: ScenarioExecutionLedger
): ScenarioSettledDetail => ({
  ...execution,
  status: 'ready',
  diagnostics: []
});

const blocked = (
  execution: ScenarioExecutionContext
): ScenarioSettledDetail => ({
  ...execution,
  status: 'blocked',
  diagnostics: [
    {
      severity: 'error',
      code: 'UNAVAILABLE_RUNTIME',
      path: 'root.children[0].componentKey',
      message: 'Runtime unavailable.'
    }
  ]
});

const failed = (
  execution: ScenarioExecutionLedger,
  code: 'RENDERER_FAILURE' | 'ENVIRONMENT_UPDATE_FAILURE' = 'RENDERER_FAILURE'
): ScenarioSettledDetail => ({
  ...execution,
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

beforeEach(() => {
  document.body.replaceChildren();
  vi.useFakeTimers();
});

afterEach(() => {
  coordinators.splice(0).forEach((coordinator) => coordinator.dispose());
  vi.useRealTimers();
});

it('uses one first-wins latch when settlement precedes the route watchdog', async () => {
  const main = document.createElement('main');
  const heading = document.createElement('h1');
  heading.tabIndex = -1;
  main.append(heading);
  document.body.append(main);
  const focus = vi.spyOn(heading, 'focus');
  const coordinator = trackedCoordinator({
    ownerDocument: document,
    main,
    watchdogMs: 2_000
  });
  const execution = ledger();

  coordinator.begin({
    execution,
    intent: { kind: 'route', origin: null, target: heading }
  });
  await Promise.resolve();
  coordinator.settle(ready(execution));
  vi.advanceTimersByTime(2_000);

  expect(document.activeElement).toBe(heading);
  expect(focus).toHaveBeenCalledTimes(1);
});

it.each(['pointerdown', 'keydown'] as const)(
  'cancels pending route focus after a later %s interaction',
  async (eventName) => {
    const main = document.createElement('main');
    const heading = document.createElement('h1');
    heading.tabIndex = -1;
    main.append(heading);
    document.body.append(main);
    const focus = vi.spyOn(heading, 'focus');
    const coordinator = trackedCoordinator({
      ownerDocument: document,
      main
    });
    const execution = ledger();

    coordinator.begin({
      execution,
      intent: { kind: 'route', origin: null, target: heading }
    });
    await Promise.resolve();
    document.body.dispatchEvent(
      eventName === 'keydown'
        ? new KeyboardEvent(eventName, { bubbles: true, key: 'Tab' })
        : new PointerEvent(eventName, { bubbles: true })
    );
    coordinator.settle(ready(execution));

    expect(focus).not.toHaveBeenCalled();
  }
);

it('does not arm child focus ownership or a watchdog in embedded mode', async () => {
  const main = document.createElement('main');
  const heading = document.createElement('h1');
  heading.tabIndex = -1;
  main.append(heading);
  document.body.append(main);
  const focus = vi.spyOn(heading, 'focus');
  const coordinator = trackedCoordinator({
    ownerDocument: document,
    main,
    embedded: true
  });
  const execution = ledger();

  coordinator.begin({
    execution,
    intent: { kind: 'route', origin: null, target: heading }
  });
  await Promise.resolve();
  coordinator.settle(ready(execution));

  expect(vi.getTimerCount()).toBe(0);
  expect(focus).not.toHaveBeenCalled();
});

it('focuses the stable canvas heading only after a successful retry', async () => {
  const main = document.createElement('main');
  const retry = document.createElement('button');
  const canvasTitle = document.createElement('h2');
  canvasTitle.tabIndex = -1;
  main.append(retry, canvasTitle);
  document.body.append(main);
  retry.focus();
  const focus = vi.spyOn(canvasTitle, 'focus');
  const coordinator = trackedCoordinator({
    ownerDocument: document,
    main
  });
  const execution = ledger();
  const timersBeforeRetry = vi.getTimerCount();

  coordinator.begin({
    execution,
    intent: { kind: 'retry', origin: retry, successTarget: canvasTitle }
  });
  await Promise.resolve();
  expect(vi.getTimerCount()).toBe(timersBeforeRetry);
  coordinator.settle(ready(execution));

  expect(document.activeElement).toBe(canvasTitle);
  expect(focus).toHaveBeenCalledTimes(1);
});

it('keeps the newest execution armed when an older A→B→A callback arrives', async () => {
  const main = document.createElement('main');
  const first = document.createElement('h1');
  const second = document.createElement('h1');
  first.tabIndex = -1;
  second.tabIndex = -1;
  main.append(first, second);
  document.body.append(main);
  const firstFocus = vi.spyOn(first, 'focus');
  const secondFocus = vi.spyOn(second, 'focus');
  const coordinator = trackedCoordinator({
    ownerDocument: document,
    main
  });
  const executionA = ledger(1);
  const executionB = ledger(2);

  coordinator.begin({
    execution: executionA,
    intent: { kind: 'route', origin: null, target: first }
  });
  coordinator.begin({
    execution: executionB,
    intent: { kind: 'route', origin: null, target: second }
  });
  coordinator.begin({
    execution: executionA,
    intent: { kind: 'route', origin: null, target: first }
  });
  await Promise.resolve();
  coordinator.settle(ready(executionB));

  expect(firstFocus).not.toHaveBeenCalled();
  expect(secondFocus).toHaveBeenCalledOnce();
});

it('closes a shell-owned blocked route without inventing a plan fingerprint', async () => {
  const main = document.createElement('main');
  const heading = document.createElement('h1');
  heading.tabIndex = -1;
  main.append(heading);
  document.body.append(main);
  const focus = vi.spyOn(heading, 'focus');
  const coordinator = trackedCoordinator({
    ownerDocument: document,
    main
  });
  const { planFingerprint: _planFingerprint, ...context } = ledger();

  coordinator.begin({
    execution: context,
    intent: { kind: 'route', origin: null, target: heading }
  });
  await Promise.resolve();
  coordinator.settle(blocked(context));

  expect(focus).toHaveBeenCalledOnce();
});

it('lets the watchdog win once and ignores a matching late settlement', () => {
  const main = document.createElement('main');
  const heading = document.createElement('h1');
  heading.tabIndex = -1;
  main.append(heading);
  document.body.append(main);
  const focus = vi.spyOn(heading, 'focus');
  const coordinator = trackedCoordinator({
    ownerDocument: document,
    main,
    watchdogMs: 2_000
  });
  const execution = ledger();

  coordinator.begin({
    execution,
    intent: { kind: 'route', origin: null, target: heading }
  });
  vi.advanceTimersByTime(2_000);
  coordinator.settle(ready(execution));

  expect(focus).toHaveBeenCalledOnce();
});

it('does not treat the keyboard event that begins an intent as a later interaction', () => {
  const main = document.createElement('main');
  const origin = document.createElement('a');
  const heading = document.createElement('h1');
  origin.href = '/scenarios/card-action-smoke';
  heading.tabIndex = -1;
  main.append(origin, heading);
  document.body.append(main);
  origin.focus();
  const focus = vi.spyOn(heading, 'focus');
  const coordinator = trackedCoordinator({ ownerDocument: document, main });
  const execution = ledger();
  origin.addEventListener('keydown', () => {
    coordinator.begin({
      execution,
      intent: { kind: 'route', origin, target: heading }
    });
  });

  origin.dispatchEvent(
    new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' })
  );
  coordinator.settle(ready(execution));

  expect(focus).toHaveBeenCalledOnce();
});

it('never steals focus from another connected control', () => {
  const main = document.createElement('main');
  const heading = document.createElement('h1');
  const userControl = document.createElement('button');
  heading.tabIndex = -1;
  main.append(heading, userControl);
  document.body.append(main);
  const focus = vi.spyOn(heading, 'focus');
  const coordinator = trackedCoordinator({ ownerDocument: document, main });
  const execution = ledger();
  coordinator.begin({
    execution,
    intent: { kind: 'route', origin: null, target: heading }
  });
  userControl.focus();

  coordinator.settle(ready(execution));

  expect(document.activeElement).toBe(userControl);
  expect(focus).not.toHaveBeenCalled();
});

it('rejects a settlement when any execution identity field differs', () => {
  const main = document.createElement('main');
  const heading = document.createElement('h1');
  heading.tabIndex = -1;
  main.append(heading);
  document.body.append(main);
  const focus = vi.spyOn(heading, 'focus');
  const mutations: Array<Partial<ScenarioExecutionLedger>> = [
    { sessionId: 'other-session' },
    { revision: 2 },
    { scenarioKey: 'other-scenario' },
    { runtime: 'react' },
    { environmentFingerprint: 'other-environment' },
    { planFingerprint: 'other-plan' }
  ];

  mutations.forEach((mutation) => {
    const coordinator = trackedCoordinator({ ownerDocument: document, main });
    const execution = ledger();
    coordinator.begin({
      execution,
      intent: { kind: 'route', origin: null, target: heading }
    });
    coordinator.settle(ready({ ...execution, ...mutation }));
    coordinator.cancel();
  });

  expect(focus).not.toHaveBeenCalled();
});

it('cancels timers and late settlement work on dispose', () => {
  const main = document.createElement('main');
  const heading = document.createElement('h1');
  heading.tabIndex = -1;
  main.append(heading);
  document.body.append(main);
  const focus = vi.spyOn(heading, 'focus');
  const coordinator = trackedCoordinator({ ownerDocument: document, main });
  const execution = ledger();
  coordinator.begin({
    execution,
    intent: { kind: 'route', origin: null, target: heading }
  });

  coordinator.dispose();
  vi.advanceTimersByTime(2_000);
  coordinator.settle(ready(execution));

  expect(focus).not.toHaveBeenCalled();
});

it('keeps retry focus on failure and does not create a retry watchdog', () => {
  const main = document.createElement('main');
  const retry = document.createElement('button');
  const canvasTitle = document.createElement('h2');
  canvasTitle.tabIndex = -1;
  main.append(retry, canvasTitle);
  document.body.append(main);
  retry.focus();
  const focus = vi.spyOn(canvasTitle, 'focus');
  const coordinator = trackedCoordinator({ ownerDocument: document, main });
  const execution = ledger();
  const timerCount = vi.getTimerCount();
  coordinator.begin({
    execution,
    intent: { kind: 'retry', origin: retry, successTarget: canvasTitle }
  });
  expect(vi.getTimerCount()).toBe(timerCount);

  vi.advanceTimersByTime(2_000);
  coordinator.settle(failed(execution));

  expect(document.activeElement).toBe(retry);
  expect(focus).not.toHaveBeenCalled();
});

it('uses popstate fallback only when focused mount content was removed', () => {
  const main = document.createElement('main');
  const mount = document.createElement('div');
  const previous = document.createElement('button');
  const disabledSelect = document.createElement('select');
  const pageTitle = document.createElement('h1');
  const canvasTitle = document.createElement('h2');
  disabledSelect.disabled = true;
  pageTitle.tabIndex = -1;
  canvasTitle.tabIndex = -1;
  mount.append(previous);
  main.append(mount, disabledSelect, pageTitle, canvasTitle);
  document.body.append(main);
  previous.focus();
  const pageFocus = vi.spyOn(pageTitle, 'focus');
  const canvasFocus = vi.spyOn(canvasTitle, 'focus');
  const coordinator = trackedCoordinator({ ownerDocument: document, main });
  const execution = ledger();
  const timerCount = vi.getTimerCount();
  coordinator.begin({
    execution,
    intent: {
      kind: 'popstate',
      previousActive: previous,
      wasInsideMount: true,
      fallbacks: [disabledSelect, pageTitle, canvasTitle]
    }
  });
  expect(vi.getTimerCount()).toBe(timerCount);
  previous.remove();

  coordinator.settle(ready(execution));

  expect(pageFocus).toHaveBeenCalledOnce();
  expect(canvasFocus).not.toHaveBeenCalled();
});

it('preserves a connected popstate focus target without invoking fallbacks', () => {
  const main = document.createElement('main');
  const previous = document.createElement('button');
  const pageTitle = document.createElement('h1');
  pageTitle.tabIndex = -1;
  main.append(previous, pageTitle);
  document.body.append(main);
  previous.focus();
  const pageFocus = vi.spyOn(pageTitle, 'focus');
  const coordinator = trackedCoordinator({ ownerDocument: document, main });
  const execution = ledger();
  coordinator.begin({
    execution,
    intent: {
      kind: 'popstate',
      previousActive: previous,
      wasInsideMount: false,
      fallbacks: [pageTitle]
    }
  });

  coordinator.settle(ready(execution));

  expect(document.activeElement).toBe(previous);
  expect(pageFocus).not.toHaveBeenCalled();
});

it('ignores an already queued watchdog callback from an older execution', () => {
  const main = document.createElement('main');
  const first = document.createElement('h1');
  const second = document.createElement('h1');
  first.tabIndex = -1;
  second.tabIndex = -1;
  main.append(first, second);
  document.body.append(main);
  const firstFocus = vi.spyOn(first, 'focus');
  const secondFocus = vi.spyOn(second, 'focus');
  const timer = vi.spyOn(window, 'setTimeout');
  const coordinator = trackedCoordinator({ ownerDocument: document, main });
  const executionA = ledger(1);
  const executionB = ledger(2);
  coordinator.begin({
    execution: executionA,
    intent: { kind: 'route', origin: null, target: first }
  });
  const staleWatchdog = [...timer.mock.calls]
    .reverse()
    .find((call) => call[1] === 2_000)?.[0] as (() => void) | undefined;
  expect(staleWatchdog).toBeTypeOf('function');
  coordinator.begin({
    execution: executionB,
    intent: { kind: 'route', origin: null, target: second }
  });

  staleWatchdog!();
  expect(firstFocus).not.toHaveBeenCalled();
  expect(secondFocus).not.toHaveBeenCalled();
  coordinator.settle(ready(executionB));

  expect(secondFocus).toHaveBeenCalledOnce();
});

it('does not focus a route target disconnected before settlement', () => {
  const main = document.createElement('main');
  const heading = document.createElement('h1');
  heading.tabIndex = -1;
  main.append(heading);
  document.body.append(main);
  const focus = vi.spyOn(heading, 'focus');
  const coordinator = trackedCoordinator({ ownerDocument: document, main });
  const execution = ledger();
  coordinator.begin({
    execution,
    intent: { kind: 'route', origin: null, target: heading }
  });
  heading.remove();

  coordinator.settle(ready(execution));

  expect(focus).not.toHaveBeenCalled();
});

it('focuses without implicit scroll and moves only an offscreen target to nearest', () => {
  const heading = document.createElement('h2');
  heading.tabIndex = -1;
  document.body.append(heading);
  vi.spyOn(heading, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 900,
    top: 900,
    right: 300,
    bottom: 960,
    left: 0,
    width: 300,
    height: 60,
    toJSON: () => ({})
  });
  const focus = vi.spyOn(heading, 'focus');
  const scrollIntoView = vi.fn();
  Object.assign(heading, { scrollIntoView });

  expect(focusScenarioTarget(heading)).toBe(true);

  expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  expect(scrollIntoView).toHaveBeenCalledWith({
    block: 'nearest',
    inline: 'nearest',
    behavior: 'auto'
  });
});

it('scrolls a target out from under the sticky header but leaves a clear target still', () => {
  const covered = document.createElement('h1');
  const clear = document.createElement('h2');
  covered.tabIndex = -1;
  clear.tabIndex = -1;
  document.body.append(covered, clear);
  vi.spyOn(covered, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 32,
    top: 32,
    right: 300,
    bottom: 72,
    left: 0,
    width: 300,
    height: 40,
    toJSON: () => ({})
  });
  vi.spyOn(clear, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 100,
    top: 100,
    right: 300,
    bottom: 140,
    left: 0,
    width: 300,
    height: 40,
    toJSON: () => ({})
  });
  const coveredScroll = vi.fn();
  const clearScroll = vi.fn();
  Object.assign(covered, { scrollIntoView: coveredScroll });
  Object.assign(clear, { scrollIntoView: clearScroll });

  expect(focusScenarioTarget(covered)).toBe(true);
  expect(focusScenarioTarget(clear)).toBe(true);

  expect(coveredScroll).toHaveBeenCalledWith({
    block: 'nearest',
    inline: 'nearest',
    behavior: 'auto'
  });
  expect(clearScroll).not.toHaveBeenCalled();
});

it.each(['ready', 'error', 'blocked'] as const)(
  'preserves the runtime select for a %s switch settlement',
  (status) => {
    const main = document.createElement('main');
    const select = document.createElement('select');
    main.append(select);
    document.body.append(main);
    select.focus();
    const focus = vi.spyOn(select, 'focus');
    const coordinator = trackedCoordinator({ ownerDocument: document, main });
    const execution = ledger();
    const { planFingerprint: _planFingerprint, ...context } = execution;
    coordinator.begin({
      execution: status === 'blocked' ? context : execution,
      intent: { kind: 'switch', preserve: select }
    });

    coordinator.settle(
      status === 'ready'
        ? ready(execution)
        : status === 'error'
          ? failed(execution)
          : blocked(context)
    );

    expect(select.isConnected).toBe(true);
    expect(document.activeElement).toBe(select);
    expect(focus).not.toHaveBeenCalled();
  }
);

it('falls through popstate targets to the first available canvas heading', () => {
  const main = document.createElement('main');
  const mount = document.createElement('div');
  const previous = document.createElement('button');
  const select = document.createElement('select');
  const pageTitle = document.createElement('h1');
  const hiddenGroup = document.createElement('section');
  const nestedTitle = document.createElement('h2');
  const canvasTitle = document.createElement('h2');
  select.disabled = true;
  pageTitle.hidden = true;
  hiddenGroup.hidden = true;
  nestedTitle.tabIndex = -1;
  canvasTitle.tabIndex = -1;
  mount.append(previous);
  hiddenGroup.append(nestedTitle);
  main.append(mount, select, pageTitle, hiddenGroup, canvasTitle);
  document.body.append(main);
  previous.focus();
  const canvasFocus = vi.spyOn(canvasTitle, 'focus');
  const coordinator = trackedCoordinator({ ownerDocument: document, main });
  const execution = ledger();
  coordinator.begin({
    execution,
    intent: {
      kind: 'popstate',
      previousActive: previous,
      wasInsideMount: true,
      fallbacks: [select, pageTitle, nestedTitle, canvasTitle]
    }
  });
  previous.remove();

  coordinator.settle(ready(execution));

  expect(canvasFocus).toHaveBeenCalledOnce();
});

it('cancels a pending latch explicitly without later focus', () => {
  const main = document.createElement('main');
  const heading = document.createElement('h1');
  heading.tabIndex = -1;
  main.append(heading);
  document.body.append(main);
  const focus = vi.spyOn(heading, 'focus');
  const coordinator = trackedCoordinator({ ownerDocument: document, main });
  const execution = ledger();
  coordinator.begin({
    execution,
    intent: { kind: 'route', origin: null, target: heading }
  });

  coordinator.cancel();
  vi.advanceTimersByTime(2_000);
  coordinator.settle(ready(execution));

  expect(focus).not.toHaveBeenCalled();
});
