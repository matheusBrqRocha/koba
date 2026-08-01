import {
  matchesScenarioExecutionLedger,
  parseScenarioSettledDetail,
  scenarioExecutionLedger,
  type ScenarioExecutionContext,
  type ScenarioExecutionLedger
} from '@koba/contract';

export type ScenarioFocusIntent =
  | {
      readonly kind: 'route';
      readonly origin: Element | null;
      readonly target: HTMLElement;
    }
  | {
      readonly kind: 'retry';
      readonly origin: HTMLButtonElement;
      readonly successTarget: HTMLElement;
    }
  | {
      readonly kind: 'switch';
      readonly preserve: HTMLSelectElement;
    }
  | {
      readonly kind: 'popstate';
      readonly previousActive: HTMLElement | null;
      readonly wasInsideMount: boolean;
      readonly fallbacks: readonly HTMLElement[];
    }
  | {
      readonly kind: 'none';
    };

export interface ScenarioFocusCoordinator {
  begin(input: {
    readonly execution: ScenarioExecutionLedger | ScenarioExecutionContext;
    readonly intent: ScenarioFocusIntent;
  }): void;
  settle(detail: unknown): void;
  cancel(): void;
  dispose(): void;
}

export const focusScenarioTarget = (target: HTMLElement): boolean => {
  if (!target.isConnected) {
    return false;
  }
  target.focus({ preventScroll: true });
  const view = target.ownerDocument.defaultView;
  const rect = target.getBoundingClientRect();
  const targetScrollMargin = view
    ? Number.parseFloat(view.getComputedStyle(target).scrollMarginBlockStart)
    : Number.NaN;
  const declaredHeaderHeight = view
    ? Number.parseFloat(
        view
          .getComputedStyle(target.ownerDocument.documentElement)
          .getPropertyValue('--koba-header-height')
      )
    : Number.NaN;
  const topClearance =
    Number.isFinite(targetScrollMargin) && targetScrollMargin > 0
    ? targetScrollMargin
    : (Number.isFinite(declaredHeaderHeight) ? declaredHeaderHeight : 64) + 16;
  if (
    view &&
    (rect.top < topClearance ||
      rect.left < 0 ||
      rect.bottom > view.innerHeight ||
      rect.right > view.innerWidth)
  ) {
    target.scrollIntoView?.({
      block: 'nearest',
      inline: 'nearest',
      behavior: 'auto'
    });
  }
  return target.ownerDocument.activeElement === target;
};

export const createScenarioFocusCoordinator = ({
  ownerDocument,
  main,
  embedded = false,
  watchdogMs = 2_000
}: {
  readonly ownerDocument: Document;
  readonly main: HTMLElement;
  readonly embedded?: boolean;
  readonly watchdogMs?: number;
}): ScenarioFocusCoordinator => {
  const view = ownerDocument.defaultView;
  let disposed = false;
  let current:
    | {
        readonly execution:
          | ScenarioExecutionLedger
          | ScenarioExecutionContext;
        readonly intent: ScenarioFocusIntent;
        closed: boolean;
        timer?: number;
      }
    | undefined;

  const clearTimer = (): void => {
    if (current?.timer !== undefined && view) {
      view.clearTimeout(current.timer);
      delete current.timer;
    }
  };

  const canApplyFocus = (origin: Element | null): boolean => {
    const active = ownerDocument.activeElement;
    return (
      active === null ||
      active === ownerDocument.body ||
      active === ownerDocument.documentElement ||
      active === main ||
      active === origin
    );
  };

  const isAvailableTarget = (target: HTMLElement): boolean =>
    target.isConnected &&
    !target.hidden &&
    !target.closest('[hidden], [inert], [aria-hidden="true"]') &&
    !(
      'disabled' in target &&
      (target as HTMLButtonElement | HTMLSelectElement).disabled
    );

  const matchesContext = (
    left: ScenarioExecutionContext,
    right: ScenarioExecutionContext
  ): boolean =>
    left.sessionId === right.sessionId &&
    left.revision === right.revision &&
    left.scenarioKey === right.scenarioKey &&
    left.runtime === right.runtime &&
    left.environmentFingerprint === right.environmentFingerprint;

  const copyExecution = (
    execution: ScenarioExecutionLedger | ScenarioExecutionContext
  ): ScenarioExecutionLedger | ScenarioExecutionContext =>
    'planFingerprint' in execution
      ? scenarioExecutionLedger(execution)
      : Object.freeze({
          sessionId: execution.sessionId,
          revision: execution.revision,
          scenarioKey: execution.scenarioKey,
          runtime: execution.runtime,
          environmentFingerprint: execution.environmentFingerprint
        });

  const resolve = (
    result: 'ready' | 'blocked' | 'error' | 'watchdog'
  ): void => {
    if (!current || current.closed) {
      return;
    }
    current.closed = true;
    clearTimer();
    let target: HTMLElement | undefined;
    let origin: Element | null = null;
    if (current.intent.kind === 'route') {
      target = current.intent.target;
      origin = current.intent.origin;
    } else if (current.intent.kind === 'retry' && result === 'ready') {
      target = current.intent.successTarget;
      origin = current.intent.origin;
    } else if (
      current.intent.kind === 'popstate' &&
      !current.intent.previousActive?.isConnected &&
      current.intent.wasInsideMount
    ) {
      target = current.intent.fallbacks.find(isAvailableTarget);
    }
    if (target && isAvailableTarget(target) && canApplyFocus(origin)) {
      focusScenarioTarget(target);
    }
  };

  const onInteraction = (): void => {
    if (current && !current.closed) {
      current.closed = true;
      clearTimer();
    }
  };
  if (!embedded) {
    ownerDocument.addEventListener('pointerdown', onInteraction, true);
    ownerDocument.addEventListener('keydown', onInteraction, true);
  }

  return {
    begin: ({ execution, intent }) => {
      if (disposed || embedded) {
        clearTimer();
        current = undefined;
        return;
      }
      const candidate = copyExecution(execution);
      if (
        current?.execution.sessionId === candidate.sessionId &&
        candidate.revision <= current.execution.revision
      ) {
        return;
      }
      clearTimer();
      current = {
        execution: candidate,
        intent,
        closed: false
      };
      if (view && intent.kind === 'route') {
        const pending = current;
        current.timer = view.setTimeout(() => {
          if (current === pending) {
            resolve('watchdog');
          }
        }, watchdogMs);
      }
    },
    settle: (detail) => {
      if (!current || current.closed || disposed) {
        return;
      }
      const parsed = parseScenarioSettledDetail(detail);
      if (!parsed) {
        return;
      }
      if ('planFingerprint' in current.execution) {
        if (
          parsed.status === 'blocked' ||
          !matchesScenarioExecutionLedger(current.execution, parsed)
        ) {
          return;
        }
      } else if (
        parsed.status !== 'blocked' ||
        !matchesContext(current.execution, parsed)
      ) {
        return;
      }
      resolve(parsed.status);
    },
    cancel: () => {
      if (!current) {
        return;
      }
      current.closed = true;
      clearTimer();
    },
    dispose: () => {
      disposed = true;
      clearTimer();
      current = undefined;
      if (!embedded) {
        ownerDocument.removeEventListener('pointerdown', onInteraction, true);
        ownerDocument.removeEventListener('keydown', onInteraction, true);
      }
    }
  };
};
