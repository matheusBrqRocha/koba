import {
  KOBA_SCENARIO_COMPONENT_EVENT,
  KOBA_SCENARIO_SETTLED_EVENT,
  matchesScenarioExecutionLedger,
  parseScenarioEventDetail,
  parseScenarioSettledDetail,
  scenarioExecutionLedger,
  verifyScenarioExecutionRequest,
  type ScenarioDiagnostic,
  type ScenarioExecutionContext,
  type ScenarioPlanNode,
  type ScenarioExecutionLedger,
  type ScenarioExecutionRequestDetail,
  type VerifiedScenarioExecutionRequestDetail
} from '@koba/contract';
import {
  createScenarioFocusCoordinator,
  type ScenarioFocusCoordinator,
  type ScenarioFocusIntent
} from './scenarioFocusCoordinator';
import type { MountedScenarioDetail } from './scenarioScreen';
import {
  blockedScenarioState,
  failedScenarioState,
  readyScenarioState,
  runningScenarioState
} from './scenarioShellState';

export interface ScenarioExecutionCoordinator {
  begin(input: ScenarioExecutionBeginInput): boolean;
  beginTerminal(input: ScenarioTerminalBeginInput): boolean;
  dispose(): void;
}

type ScenarioExecutionBeginBase = {
  readonly request: unknown;
  readonly intent: ScenarioFocusIntent;
  readonly start: (request: VerifiedScenarioExecutionRequestDetail) => void;
};

export type ScenarioExecutionBeginInput =
  | (ScenarioExecutionBeginBase & {
      readonly operation: 'mount' | 'retry';
    })
  | (ScenarioExecutionBeginBase & {
      readonly operation: 'environment';
      readonly announcement?: string;
    })
  | (ScenarioExecutionBeginBase & {
      readonly operation: 'runtime-switch' | 'popstate';
      readonly disposePrevious: () => void;
    });

type ScenarioTerminalBeginBase = {
  readonly context: ScenarioExecutionContext;
};

export type ScenarioTerminalBeginInput =
  | (ScenarioTerminalBeginBase & {
      readonly operation: 'blocked-mount';
      readonly diagnostics: readonly [
        ScenarioDiagnostic,
        ...ScenarioDiagnostic[]
      ];
      readonly intent: ScenarioFocusIntent;
    })
  | (ScenarioTerminalBeginBase & {
      readonly operation: 'blocked-switch' | 'blocked-popstate';
      readonly diagnostics: readonly [
        ScenarioDiagnostic,
        ...ScenarioDiagnostic[]
      ];
      readonly intent: ScenarioFocusIntent;
      readonly disposePrevious: () => void;
    })
  | (ScenarioTerminalBeginBase & {
      readonly operation: 'unknown';
      readonly prepare: () => ScenarioFocusIntent;
    })
  | (ScenarioTerminalBeginBase & {
      readonly operation: 'manifest-unavailable';
      readonly diagnostics: readonly [
        ScenarioDiagnostic,
        ...ScenarioDiagnostic[]
      ];
      readonly prepare: () => ScenarioFocusIntent;
    });

interface AllowedScenarioEvent {
  readonly componentKey: string;
  readonly events: ReadonlySet<string>;
}

const createAllowedEventIndex = (
  root: ScenarioPlanNode
): ReadonlyMap<string, AllowedScenarioEvent> => {
  const index = new Map<string, AllowedScenarioEvent>();
  const visit = (node: ScenarioPlanNode): void => {
    if (node.kind === 'component') {
      index.set(node.id, {
        componentKey: node.component.key,
        events: new Set(node.component.events.map((event) => event.event))
      });
      node.slots.forEach((slot) => slot.children.forEach(visit));
      return;
    }
    if (
      node.kind === 'section' ||
      node.kind === 'stack' ||
      node.kind === 'row' ||
      node.kind === 'grid'
    ) {
      node.children.forEach(visit);
    }
  };
  visit(root);
  return index;
};

const eventDetail = (event: Event): unknown =>
  event instanceof CustomEvent ? event.detail : undefined;

export const createScenarioExecutionCoordinator = ({
  screen,
  eventTarget,
  ownerDocument,
  main,
  embedded = false,
  announceEnvironmentFailure,
  announceEnvironmentSuccess,
  onExecutionBegin
}: {
  readonly screen?: MountedScenarioDetail;
  readonly eventTarget: EventTarget;
  readonly ownerDocument: Document;
  readonly main: HTMLElement;
  readonly embedded?: boolean;
  readonly announceEnvironmentFailure: (
    message: string,
    execution: ScenarioExecutionLedger
  ) => void;
  readonly announceEnvironmentSuccess: (
    message: string,
    execution: ScenarioExecutionLedger
  ) => void;
  readonly onExecutionBegin?: (
    execution: ScenarioExecutionRequestDetail | ScenarioExecutionContext
  ) => void;
}): ScenarioExecutionCoordinator => {
  const focus: ScenarioFocusCoordinator = createScenarioFocusCoordinator({
    ownerDocument,
    main,
    embedded
  });
  let disposed = false;
  let screenRetired = false;
  let active:
    | {
        readonly kind: 'executable';
        readonly request: VerifiedScenarioExecutionRequestDetail;
        readonly allowedEvents: ReadonlyMap<string, AllowedScenarioEvent>;
        readonly operation: ScenarioExecutionBeginInput['operation'];
        readonly environmentAnnouncement?: string;
        ready: boolean;
        settled: boolean;
      }
    | {
        readonly kind: 'terminal';
        readonly execution: ScenarioExecutionContext;
        readonly ready: false;
        readonly settled: true;
      }
    | undefined;
  let latestExecution:
    | ScenarioExecutionLedger
    | ScenarioExecutionContext
    | undefined;

  const isNewerExecution = (candidate: ScenarioExecutionContext): boolean =>
    latestExecution?.sessionId !== candidate.sessionId ||
    candidate.revision > latestExecution.revision;

  const onSettled = (event: Event): void => {
    if (
      !active ||
      active.kind !== 'executable' ||
      active.settled ||
      disposed
    ) {
      return;
    }
    const detail = parseScenarioSettledDetail(eventDetail(event));
    const ledger = scenarioExecutionLedger(active.request);
    if (
      !detail ||
      detail.status === 'blocked' ||
      !matchesScenarioExecutionLedger(ledger, detail)
    ) {
      return;
    }
    active.settled = true;
    active.ready = detail.status === 'ready';
    if (active.operation === 'environment') {
      if (detail.status === 'ready') {
        if (active.environmentAnnouncement) {
          announceEnvironmentSuccess(active.environmentAnnouncement, ledger);
        }
      } else {
        announceEnvironmentFailure(detail.error.message, ledger);
      }
    } else if (detail.status === 'ready') {
      screen?.setState(readyScenarioState(active.request.plan.warnings));
    } else {
      screen?.setState(
        failedScenarioState(detail.error, active.request.plan.warnings)
      );
    }
    focus.settle(detail);
  };

  const onComponentEvent = (event: Event): void => {
    if (!active || active.kind !== 'executable' || !active.ready || disposed) {
      return;
    }
    const detail = parseScenarioEventDetail(eventDetail(event));
    if (
      !detail ||
      !matchesScenarioExecutionLedger(
        scenarioExecutionLedger(active.request),
        detail
      )
    ) {
      return;
    }
    const allowed = active.allowedEvents.get(detail.nodeId);
    if (
      !allowed ||
      allowed.componentKey !== detail.componentKey ||
      !allowed.events.has(detail.event)
    ) {
      return;
    }
    screen?.appendEvent({
      event: detail.event,
      nodeId: detail.nodeId,
      componentKey: detail.componentKey,
      detail: detail.detail
    });
  };

  eventTarget.addEventListener(KOBA_SCENARIO_SETTLED_EVENT, onSettled);
  eventTarget.addEventListener(KOBA_SCENARIO_COMPONENT_EVENT, onComponentEvent);

  return {
    begin: (input) => {
      if (disposed || screenRetired || !screen) {
        return false;
      }
      const verification = verifyScenarioExecutionRequest(input.request);
      if (verification.status !== 'verified') {
        return false;
      }
      if (!isNewerExecution(verification.request)) {
        return false;
      }
      const ledger = scenarioExecutionLedger(verification.request);
      const pending = {
        kind: 'executable' as const,
        request: verification.request,
        allowedEvents: createAllowedEventIndex(verification.request.plan.root),
        operation: input.operation,
        ...(input.operation === 'environment' && input.announcement
          ? { environmentAnnouncement: input.announcement }
          : {}),
        ready: false,
        settled: false
      };
      active = pending;
      latestExecution = ledger;
      onExecutionBegin?.(verification.request);
      if (
        input.operation === 'runtime-switch' ||
        input.operation === 'popstate'
      ) {
        input.disposePrevious();
        if (active !== pending || disposed || screenRetired) {
          return false;
        }
        screen.clearEvents();
        screen.setRuntime(
          verification.request.runtime,
          runningScenarioState('switch')
        );
      } else if (input.operation === 'retry') {
        screen.clearEvents();
        screen.setState(runningScenarioState('retry'));
      } else if (input.operation === 'mount') {
        screen.clearEvents();
        screen.setState(runningScenarioState('mount'));
      }
      focus.begin({
        execution: ledger,
        intent: input.intent
      });
      try {
        input.start(verification.request);
      } catch {
        if (active !== pending) {
          return false;
        }
        if (pending.settled) {
          return true;
        }
        const environmentFailure = input.operation === 'environment';
        const error = environmentFailure
          ? {
              code: 'ENVIRONMENT_UPDATE_FAILURE' as const,
              message: 'Não foi possível aplicar o ambiente ao cenário.'
            }
          : {
              code: 'RENDERER_FAILURE' as const,
              message: 'Não foi possível renderizar o cenário.'
            };
        const failure = {
          ...ledger,
          status: 'error' as const,
          diagnostics: verification.request.plan.warnings,
          error
        };
        pending.settled = true;
        if (environmentFailure) {
          announceEnvironmentFailure(error.message, ledger);
        } else {
          screen.setState(
            failedScenarioState(error, verification.request.plan.warnings)
          );
        }
        focus.settle(failure);
        return false;
      }
      return true;
    },
    beginTerminal: (input) => {
      if (disposed || screenRetired) {
        return false;
      }
      const shellOwnedTerminal =
        input.operation === 'unknown' ||
        input.operation === 'manifest-unavailable';
      if (!shellOwnedTerminal && !screen) {
        return false;
      }
      const diagnostics: readonly [
        ScenarioDiagnostic,
        ...ScenarioDiagnostic[]
      ] =
        input.operation === 'unknown'
          ? [
              {
                severity: 'error',
                code: 'UNKNOWN_SCENARIO',
                path: 'route.scenarioKey',
                message: 'O cenário solicitado não existe no catálogo atual.'
              }
            ]
          : input.diagnostics;
      const detail = parseScenarioSettledDetail({
        sessionId: input.context.sessionId,
        revision: input.context.revision,
        scenarioKey: input.context.scenarioKey,
        runtime: input.context.runtime,
        environmentFingerprint: input.context.environmentFingerprint,
        status: 'blocked',
        diagnostics
      });
      if (
        !detail ||
        detail.status !== 'blocked' ||
        !isNewerExecution(detail)
      ) {
        return false;
      }
      const execution: ScenarioExecutionContext = Object.freeze({
        sessionId: detail.sessionId,
        revision: detail.revision,
        scenarioKey: detail.scenarioKey,
        runtime: detail.runtime,
        environmentFingerprint: detail.environmentFingerprint
      });
      const pending = {
        kind: 'terminal' as const,
        execution,
        ready: false as const,
        settled: true as const
      };
      active = pending;
      latestExecution = execution;
      onExecutionBegin?.(execution);
      if (
        input.operation === 'blocked-switch' ||
        input.operation === 'blocked-popstate'
      ) {
        input.disposePrevious();
        if (active !== pending || disposed || screenRetired) {
          return false;
        }
        screen!.clearEvents();
        screen!.setRuntime(
          detail.runtime,
          blockedScenarioState(detail.diagnostics)
        );
      } else if (input.operation === 'blocked-mount') {
        screen!.clearEvents();
        screen!.setRuntime(
          detail.runtime,
          blockedScenarioState(detail.diagnostics)
        );
      }
      if (shellOwnedTerminal) {
        screenRetired = true;
      }
      const intent =
        shellOwnedTerminal ? input.prepare() : input.intent;
      if (active !== pending || disposed) {
        return false;
      }
      focus.begin({ execution, intent });
      eventTarget.dispatchEvent(
        new CustomEvent(KOBA_SCENARIO_SETTLED_EVENT, { detail })
      );
      focus.settle(detail);
      return true;
    },
    dispose: () => {
      if (disposed) {
        return;
      }
      disposed = true;
      active = undefined;
      latestExecution = undefined;
      focus.dispose();
      eventTarget.removeEventListener(KOBA_SCENARIO_SETTLED_EVENT, onSettled);
      eventTarget.removeEventListener(
        KOBA_SCENARIO_COMPONENT_EVENT,
        onComponentEvent
      );
    }
  };
};
