import {
  KOBA_SCENARIO_EXECUTION_REQUEST_EVENT,
  fingerprintScenarioEnvironment,
  type EnvironmentState,
  type KobaRuntime,
  type ScenarioExecutionContext,
  type ScenarioExecutionRequestDetail,
  type VerifiedScenarioExecutionRequestDetail
} from '@koba/contract';
import type {
  ScenarioEnvironmentContext
} from '../environment/environmentController';
import type {
  CompiledScenarioCatalog,
  CompiledScenarioCatalogEntry
} from './scenarioCatalog';
import { MANIFEST_UNAVAILABLE_SCENARIO_ARTIFACT_ID } from './scenarioCatalog';
import {
  createScenarioExecutionCoordinator,
  type ScenarioExecutionCoordinator
} from './scenarioExecutionCoordinator';
import { focusScenarioTarget, type ScenarioFocusIntent } from './scenarioFocusCoordinator';
import {
  canonicalScenarioHref,
  parseScenarioRoute,
  type ScenarioRoute
} from './scenarioRoute';
import { SCENARIO_APPLICATION_NAMES } from './scenarioRuntimeApplications';
import {
  renderScenarioCatalogScreen,
  renderScenarioDetailScreen,
  renderManifestUnavailableScenarioScreen,
  renderUnknownScenarioScreen,
  type MountedScenarioDetail
} from './scenarioScreen';

export type ScenarioRouteCause = 'initial' | 'navigation' | 'popstate';

export interface ScenarioRouteController {
  captureNavigationOrigin(origin: Element | null): void;
  stage(url: URL, cause: ScenarioRouteCause): void;
  commit(): void;
  getRequest(
    runtime: KobaRuntime,
    location: Location
  ): ScenarioExecutionRequestDetail | undefined;
  getCurrentExecution(
    location?: Location
  ): ScenarioExecutionRequestDetail | ScenarioExecutionContext | undefined;
  dispose(): void;
}

export interface ScenarioRouteControllerOptions {
  readonly catalog: CompiledScenarioCatalog;
  readonly main: HTMLElement;
  readonly eventTarget?: EventTarget;
  readonly getEnvironmentState: () => EnvironmentState;
  readonly navigate: (href: string) => void;
  readonly replaceUrl: (href: string) => void;
  readonly announceEnvironmentStatus: (
    message: string,
    kind?: 'failure' | 'confirmation'
  ) => void;
  readonly setEnvironmentContext: (
    context: ScenarioEnvironmentContext | undefined
  ) => void;
  readonly sessionId: string;
  readonly embedded?: boolean;
  readonly isFramedParent?: () => boolean;
  readonly prepareFramedEnvironmentCommit?: (
    environment: EnvironmentState,
    announcement: string
  ) => void;
  readonly onExecutionBegin?: (
    execution: ScenarioExecutionRequestDetail | ScenarioExecutionContext
  ) => void;
  readonly requestEmbeddedRuntimeChange?: (
    scenarioKey: string,
    runtime: KobaRuntime
  ) => boolean;
}

interface StagedRouteBase {
  readonly signature: string;
  readonly cause: ScenarioRouteCause;
  readonly focus: {
    readonly origin: Element | null;
    readonly previousActive: HTMLElement | null;
    readonly wasInsideMount: boolean;
  };
}

type StagedRoute =
  | (StagedRouteBase & {
      readonly kind: 'canonicalizing';
      readonly route: ScenarioRoute;
    })
  | (StagedRouteBase & {
      readonly kind: 'outside';
      readonly route: Extract<ScenarioRoute, { kind: 'outside' }>;
    })
  | (StagedRouteBase & {
      readonly kind: 'catalog';
      readonly route: Extract<ScenarioRoute, { kind: 'catalog' }>;
    })
  | (StagedRouteBase & {
      readonly kind: 'unknown';
      readonly route: Extract<ScenarioRoute, { kind: 'unknown' }>;
      readonly context: ScenarioExecutionContext;
    })
  | (StagedRouteBase & {
      readonly kind: 'manifest-unavailable';
      readonly route: Extract<ScenarioRoute, { kind: 'detail' }>;
      readonly context: ScenarioExecutionContext;
    })
  | (StagedRouteBase & {
      readonly kind: 'framed';
      readonly route:
        | Extract<ScenarioRoute, { kind: 'detail' }>
        | Extract<ScenarioRoute, { kind: 'unknown' }>;
      readonly componentKeys: readonly string[];
      readonly blocked: boolean;
    })
  | (StagedRouteBase & {
      readonly kind: 'detail';
      readonly route: Extract<ScenarioRoute, { kind: 'detail' }>;
      readonly entry: CompiledScenarioCatalogEntry;
      readonly execution:
        | ScenarioExecutionRequestDetail
        | ScenarioExecutionContext;
      readonly ready: boolean;
    });

interface ActiveDetail {
  readonly kind: 'detail';
  readonly entry: CompiledScenarioCatalogEntry;
  readonly screen: MountedScenarioDetail;
  readonly coordinator: ScenarioExecutionCoordinator;
  runtime: KobaRuntime;
  execution: ScenarioExecutionRequestDetail | ScenarioExecutionContext;
  host?: HTMLElement;
}

interface ActiveTerminal {
  readonly kind: 'terminal';
  readonly coordinator: ScenarioExecutionCoordinator;
  readonly scenarioKey: string;
  readonly runtime: KobaRuntime;
  readonly execution: ScenarioExecutionContext;
  cancelAnnouncement?: () => void;
}

type ActiveRoute = ActiveDetail | ActiveTerminal;

const executionEnvironment = (
  state: EnvironmentState,
  runtime: KobaRuntime,
  embedded: boolean
): EnvironmentState => ({
  ...state,
  viewport: embedded ? state.viewport : 'fluid',
  runtimes: [runtime]
});

const hrefForLocation = (location: Location): URL => new URL(location.href);

const isExecutionRequest = (
  execution: ScenarioExecutionRequestDetail | ScenarioExecutionContext
): execution is ScenarioExecutionRequestDetail =>
  'planFingerprint' in execution &&
  'plan' in execution &&
  'environment' in execution;

export const createScenarioRouteController = (
  options: ScenarioRouteControllerOptions
): ScenarioRouteController => {
  const {
    catalog,
    main,
    getEnvironmentState,
    navigate,
    replaceUrl,
    announceEnvironmentStatus,
    setEnvironmentContext,
    sessionId,
    embedded = false,
    isFramedParent = () => false,
    prepareFramedEnvironmentCommit = () => {},
    onExecutionBegin,
    requestEmbeddedRuntimeChange = () => false
  } = options;
  const ownerDocument = main.ownerDocument;
  const eventTarget = options.eventTarget ?? ownerDocument.defaultView ?? window;
  let revision = 0;
  let staged: StagedRoute | undefined;
  let active: ActiveRoute | undefined;
  let committedSignature: string | undefined;
  let invalidRuntimeSource: string | undefined;
  let navigationOrigin: Element | null = null;
  let disposed = false;

  const container = (): HTMLElement | undefined => {
    const candidate = ownerDocument.getElementById('koba-scenario-root');
    return candidate instanceof HTMLElement ? candidate : undefined;
  };

  const nextContext = (
    scenarioKey: string,
    runtime: KobaRuntime,
    environment: EnvironmentState
  ): ScenarioExecutionContext => ({
    sessionId,
    revision: ++revision,
    scenarioKey,
    runtime,
    environmentFingerprint: fingerprintScenarioEnvironment(environment)
  });

  const dispatchRequest = (
    request: VerifiedScenarioExecutionRequestDetail
  ): void => {
    eventTarget.dispatchEvent(
      new CustomEvent(KOBA_SCENARIO_EXECUTION_REQUEST_EVENT, {
        detail: request
      })
    );
  };

  const removeHost = (route: ActiveDetail): void => {
    route.host?.remove();
    delete route.host;
  };

  const retireActive = (): void => {
    if (!active) {
      return;
    }
    if (active.kind === 'detail') {
      removeHost(active);
      active.screen.dispose();
    } else {
      active.cancelAnnouncement?.();
    }
    active.coordinator.dispose();
    active = undefined;
    container()?.replaceChildren();
  };

  const makeHost = (
    screen: MountedScenarioDetail,
    runtime: KobaRuntime
  ): HTMLElement => {
    const host = ownerDocument.createElement('div');
    host.id = `single-spa-application:${SCENARIO_APPLICATION_NAMES[runtime]}`;
    host.dataset.kobaScenarioRuntimeHost = runtime;
    screen.mountPoint.append(host);
    return host;
  };

  const makeCoordinator = (
    screen?: MountedScenarioDetail
  ): ScenarioExecutionCoordinator =>
    createScenarioExecutionCoordinator({
      screen,
      eventTarget,
      ownerDocument,
      main,
      embedded,
      announceEnvironmentSuccess: (message) => {
        announceEnvironmentStatus(message);
      },
      announceEnvironmentFailure: () => {
        announceEnvironmentStatus(
          'Não foi possível atualizar o ambiente do cenário.',
          'failure'
        );
      },
      onExecutionBegin
    });

  const routeIntent = (
    screen: MountedScenarioDetail,
    origin: Element | null
  ): ScenarioFocusIntent => ({
    kind: 'route',
    origin,
    target: screen.focusTargets.pageTitle
  });

  const beginEnvironmentCommit = (
    route: ActiveDetail,
    environment: EnvironmentState,
    announcement?: string
  ): boolean => {
    const result = route.entry.runtimes[route.runtime];
    if (result.status !== 'ready') {
      announceEnvironmentStatus(
        'Não foi possível atualizar o ambiente do cenário.',
        'failure'
      );
      return false;
    }
    if (
      isExecutionRequest(route.execution) &&
      route.execution.environmentFingerprint ===
        fingerprintScenarioEnvironment(environment)
    ) {
      return true;
    }
    const context = nextContext(route.entry.key, route.runtime, environment);
    const request: ScenarioExecutionRequestDetail = {
      ...context,
      planFingerprint: result.plan.fingerprint,
      plan: result.plan,
      environment
    };
    const accepted = route.coordinator.begin({
      operation: 'environment',
      request,
      announcement,
      intent: { kind: 'none' },
      start: dispatchRequest
    });
    if (!accepted) {
      announceEnvironmentStatus(
        'Não foi possível atualizar o ambiente do cenário.',
        'failure'
      );
      return false;
    }
    route.execution = request;
    if (
      staged?.kind === 'detail' &&
      staged.entry.key === route.entry.key &&
      staged.route.runtime === route.runtime
    ) {
      staged = { ...staged, execution: request };
    }
    return true;
  };

  const environmentContextFor = (
    route: ActiveDetail
  ): ScenarioEnvironmentContext =>
    route.entry.runtimes[route.runtime].status === 'ready'
      ? {
          kind: 'executable',
          runtime: route.runtime,
          componentKeys: route.entry.componentCoverage.uniqueComponentKeys,
          executionViewport: embedded ? 'current' : 'fluid',
          ...(!embedded
            ? { prepareFramedCommit: prepareFramedEnvironmentCommit }
            : {}),
          requestCommit: (
            environment: EnvironmentState,
            announcement?: string
          ) => {
            beginEnvironmentCommit(route, environment, announcement);
          }
        }
      : {
          kind: 'terminal',
          runtime: route.runtime,
          componentKeys: route.entry.componentCoverage.uniqueComponentKeys
        };

  const retry = (
    route: ActiveDetail,
    origin: HTMLButtonElement
  ): void => {
    const result = route.entry.runtimes[route.runtime];
    if (result.status !== 'ready') {
      throw new Error('Scenario runtime unavailable.');
    }
    const environment = executionEnvironment(
      getEnvironmentState(),
      route.runtime,
      embedded
    );
    const context = nextContext(route.entry.key, route.runtime, environment);
    const request: ScenarioExecutionRequestDetail = {
      ...context,
      planFingerprint: result.plan.fingerprint,
      plan: result.plan,
      environment
    };
    if (
      !route.coordinator.begin({
        operation: 'retry',
        request,
        intent: {
          kind: 'retry',
          origin,
          successTarget: route.screen.canvasTitle
        },
        start: dispatchRequest
      })
    ) {
      throw new Error('Scenario retry rejected.');
    }
    route.execution = request;
  };

  const runtimeChange = (runtime: KobaRuntime): void => {
    if (embedded) {
      const current = active?.kind === 'detail' ? active : undefined;
      if (!current) {
        return;
      }
      requestEmbeddedRuntimeChange(current.entry.key, runtime);
      current.screen.focusTargets.runtimeSelect.value = current.runtime;
      return;
    }
    const target = new URL(ownerDocument.defaultView?.location.href ?? '/');
    target.searchParams.set('runtime', runtime);
    navigate(`${target.pathname}${target.search}${target.hash}`);
  };

  const mountDetail = (
    pending: Extract<StagedRoute, { kind: 'detail' }>,
    slot: HTMLElement
  ): void => {
    const previous =
      active?.kind === 'detail' && active.entry.key === pending.entry.key
        ? active
        : undefined;
    if (!previous) {
      retireActive();
      const screen = renderScenarioDetailScreen(slot, {
        catalog,
        entry: pending.entry,
        runtime: pending.route.runtime,
        onRuntimeChange: (runtime) => runtimeChange(runtime),
        onRetry: ({ origin }) => {
          const current = active;
          if (current?.kind !== 'detail') {
            throw new Error('Scenario route is no longer active.');
          }
          retry(current, origin);
        }
      });
      const coordinator = makeCoordinator(screen);
      const current: ActiveDetail = {
        kind: 'detail',
        entry: pending.entry,
        screen,
        coordinator,
        runtime: pending.route.runtime,
        execution: pending.execution
      };
      active = current;
      if (pending.ready) {
        let host: HTMLElement | undefined;
        const accepted = coordinator.begin({
          operation: 'mount',
          request: pending.execution,
          intent: routeIntent(screen, pending.focus.origin),
          start: () => {
            host = makeHost(screen, pending.route.runtime);
          }
        });
        if (accepted && host) {
          current.host = host;
        }
      } else {
        const result = pending.entry.runtimes[pending.route.runtime];
        if (result.status === 'blocked') {
          coordinator.beginTerminal({
            operation: 'blocked-mount',
            context: pending.execution,
            diagnostics: result.diagnostics,
            intent: routeIntent(screen, pending.focus.origin)
          });
        }
      }
      setEnvironmentContext(environmentContextFor(current));
      return;
    }

    const oldHost = previous.host;
    const disposePrevious = (): void => {
      oldHost?.remove();
      if (previous.host === oldHost) {
        delete previous.host;
      }
    };
    const select = previous.screen.focusTargets.runtimeSelect;
    const popstateIntent: ScenarioFocusIntent = {
      kind: 'popstate',
      previousActive: pending.focus.previousActive,
      wasInsideMount: pending.focus.wasInsideMount,
      fallbacks: [
        select,
        previous.screen.focusTargets.pageTitle,
        previous.screen.canvasTitle
      ]
    };
    if (pending.ready) {
      let nextHost: HTMLElement | undefined;
      const accepted = previous.coordinator.begin({
        operation: pending.cause === 'popstate' ? 'popstate' : 'runtime-switch',
        request: pending.execution,
        intent:
          pending.cause === 'popstate'
            ? popstateIntent
            : { kind: 'switch', preserve: select },
        disposePrevious,
        start: () => {
          nextHost = makeHost(previous.screen, pending.route.runtime);
        }
      });
      if (!accepted) {
        nextHost?.remove();
        return;
      }
      if (nextHost) {
        previous.host = nextHost;
      }
    } else {
      const result = pending.entry.runtimes[pending.route.runtime];
      if (result.status !== 'blocked') {
        return;
      }
      previous.coordinator.beginTerminal({
        operation:
          pending.cause === 'popstate'
            ? 'blocked-popstate'
            : 'blocked-switch',
        context: pending.execution,
        diagnostics: result.diagnostics,
        intent:
          pending.cause === 'popstate'
            ? popstateIntent
            : { kind: 'switch', preserve: select },
        disposePrevious
      });
    }
    previous.runtime = pending.route.runtime;
    previous.execution = pending.execution;
    setEnvironmentContext(environmentContextFor(previous));
  };

  const stage = (sourceUrl: URL, cause: ScenarioRouteCause): void => {
    if (disposed) {
      return;
    }
    const sourceHref = `${sourceUrl.pathname}${sourceUrl.search}${sourceUrl.hash}`;
    const sourceRoute = parseScenarioRoute(sourceUrl);
    const previousActive =
      ownerDocument.activeElement instanceof HTMLElement
        ? ownerDocument.activeElement
        : null;
    const focus = {
      origin: cause === 'navigation' ? navigationOrigin : null,
      previousActive,
      wasInsideMount:
        active?.kind === 'detail'
          ? active.screen.mountPoint.contains(previousActive)
          : false
    };
    navigationOrigin = null;
    const canonicalHref = canonicalScenarioHref(sourceUrl);
    if (canonicalHref !== sourceHref) {
      replaceUrl(canonicalHref);
      if (
        (sourceRoute.kind === 'detail' || sourceRoute.kind === 'unknown') &&
        !sourceRoute.runtimeWasCanonical &&
        sourceUrl.searchParams.has('runtime') &&
        invalidRuntimeSource !== sourceHref
      ) {
        invalidRuntimeSource = sourceHref;
        announceEnvironmentStatus(
          'Runtime inválida. O cenário foi aberto em Web Component.'
        );
      }
      staged = {
        kind: 'canonicalizing',
        route: sourceRoute,
        signature: `canonicalizing:${canonicalHref}`,
        cause,
        focus
      };
      return;
    }
    const canonicalUrl = new URL(canonicalHref, sourceUrl);
    const route = parseScenarioRoute(canonicalUrl);
    if (
      (sourceRoute.kind !== 'detail' && sourceRoute.kind !== 'unknown') ||
      sourceRoute.runtimeWasCanonical
    ) {
      invalidRuntimeSource = undefined;
    }
    if (route.kind === 'outside') {
      staged = {
        kind: 'outside',
        route,
        signature: 'outside',
        cause,
        focus
      };
      return;
    }
    if (route.kind === 'catalog') {
      staged = {
        kind: 'catalog',
        route,
        signature: 'catalog',
        cause,
        focus
      };
      return;
    }
    if (isFramedParent()) {
      const entry =
        route.kind === 'detail'
          ? catalog.entries.find(
              (candidate) => candidate.key === route.scenarioKey
            )
          : undefined;
      const signature = `framed:${route.scenarioKey}:${route.runtime}`;
      if (staged?.signature === signature) {
        staged = { ...staged, cause, focus };
        return;
      }
      staged = {
        kind: 'framed',
        route,
        componentKeys: entry?.componentCoverage.uniqueComponentKeys ?? [],
        blocked:
          !entry ||
          catalog.artifact.id === MANIFEST_UNAVAILABLE_SCENARIO_ARTIFACT_ID ||
          entry.runtimes[route.runtime].status === 'blocked',
        signature,
        cause,
        focus
      };
      return;
    }
    const environment = executionEnvironment(
      getEnvironmentState(),
      route.runtime,
      embedded
    );
    const environmentFingerprint = fingerprintScenarioEnvironment(environment);
    if (route.kind === 'unknown') {
      const signature = `unknown:${route.scenarioKey}:${route.runtime}${
        embedded ? `:${environmentFingerprint}` : ''
      }`;
      if (staged?.signature === signature) {
        staged = { ...staged, cause, focus };
        return;
      }
      staged = {
        kind: 'unknown',
        route,
        context: nextContext(route.scenarioKey, route.runtime, environment),
        signature,
        cause,
        focus
      };
      return;
    }
    if (
      catalog.artifact.id === MANIFEST_UNAVAILABLE_SCENARIO_ARTIFACT_ID
    ) {
      const signature = `manifest-unavailable:${route.scenarioKey}:${route.runtime}${
        embedded ? `:${environmentFingerprint}` : ''
      }`;
      if (staged?.signature === signature) {
        staged = { ...staged, cause, focus };
        return;
      }
      staged = {
        kind: 'manifest-unavailable',
        route,
        context: nextContext(route.scenarioKey, route.runtime, environment),
        signature,
        cause,
        focus
      };
      return;
    }
    const entry = catalog.entries.find(
      (candidate) => candidate.key === route.scenarioKey
    );
    if (!entry) {
      const unknownRoute: Extract<ScenarioRoute, { kind: 'unknown' }> = {
        kind: 'unknown',
        scenarioKey: route.scenarioKey,
        runtime: route.runtime,
        runtimeWasCanonical: route.runtimeWasCanonical
      };
      const signature = `unknown:${route.scenarioKey}:${route.runtime}${
        embedded ? `:${environmentFingerprint}` : ''
      }`;
      if (staged?.signature === signature) {
        staged = { ...staged, cause, focus };
        return;
      }
      staged = {
        kind: 'unknown',
        route: unknownRoute,
        context: nextContext(route.scenarioKey, route.runtime, environment),
        signature,
        cause,
        focus
      };
      return;
    }
    const result = entry.runtimes[route.runtime];
    const signature = `detail:${entry.key}:${route.runtime}:${
      result.status === 'ready' ? result.plan.fingerprint : 'blocked'
    }${
      embedded && result.status === 'blocked'
        ? `:${environmentFingerprint}`
        : ''
    }`;
    if (staged?.signature === signature) {
      staged = { ...staged, cause, focus };
      return;
    }
    const context = nextContext(entry.key, route.runtime, environment);
    staged = {
      kind: 'detail',
      route,
      entry,
      execution:
        result.status === 'ready'
          ? {
              ...context,
              planFingerprint: result.plan.fingerprint,
              plan: result.plan,
              environment
            }
          : context,
      ready: result.status === 'ready',
      signature,
      cause,
      focus
    };
  };

  return {
    captureNavigationOrigin: (origin) => {
      navigationOrigin = origin;
    },
    stage,
    commit: () => {
      if (disposed || !staged || committedSignature === staged.signature) {
        return;
      }
      const pending = staged;
      committedSignature = pending.signature;
      if (pending.kind === 'canonicalizing') {
        return;
      }
      if (pending.kind === 'outside') {
        retireActive();
        setEnvironmentContext(undefined);
        return;
      }
      if (pending.kind === 'framed') {
        retireActive();
        setEnvironmentContext({
          kind: 'framed',
          runtime: pending.route.runtime,
          componentKeys: pending.componentKeys,
          blocked: pending.blocked,
          prepareCommit: prepareFramedEnvironmentCommit
        });
        return;
      }
      const slot = container();
      if (!slot) {
        committedSignature = undefined;
        return;
      }
      if (pending.kind === 'catalog') {
        retireActive();
        renderScenarioCatalogScreen(slot, catalog);
        setEnvironmentContext({ kind: 'catalog', componentKeys: [] });
        const title = slot.querySelector<HTMLElement>('h1');
        if (title && !embedded) {
          title.tabIndex = -1;
          focusScenarioTarget(title);
        }
        return;
      }
      if (pending.kind === 'manifest-unavailable') {
        retireActive();
        const coordinator = makeCoordinator();
        const current: ActiveTerminal = {
          kind: 'terminal',
          coordinator,
          scenarioKey: pending.route.scenarioKey,
          runtime: pending.route.runtime,
          execution: pending.context
        };
        active = current;
        setEnvironmentContext({
          kind: 'terminal',
          runtime: pending.route.runtime,
          componentKeys: []
        });
        let unavailableScreen:
          | ReturnType<typeof renderManifestUnavailableScenarioScreen>
          | undefined;
        coordinator.beginTerminal({
          operation: 'manifest-unavailable',
          context: pending.context,
          diagnostics: [
            {
              severity: 'error',
              code: 'MANIFEST_UNAVAILABLE',
              path: 'catalog.manifest',
              message:
                'O manifesto do artefato não está disponível para compilar o cenário.'
            }
          ],
          prepare: () => {
            const screen = renderManifestUnavailableScenarioScreen(slot);
            unavailableScreen = screen;
            return {
              kind: 'route',
              origin: pending.focus.origin,
              target: screen.pageTitle
            };
          }
        });
        const view = ownerDocument.defaultView;
        if (unavailableScreen && view) {
          const frame = view.requestAnimationFrame(() => {
            if (
              active === current &&
              unavailableScreen?.status.isConnected
            ) {
              unavailableScreen.status.textContent =
                'Execução bloqueada. O manifesto do artefato está indisponível.';
            }
          });
          current.cancelAnnouncement = () => view.cancelAnimationFrame(frame);
        }
        return;
      }
      if (pending.kind === 'unknown') {
        retireActive();
        const coordinator = makeCoordinator();
        const current: ActiveTerminal = {
          kind: 'terminal',
          coordinator,
          scenarioKey: pending.route.scenarioKey,
          runtime: pending.route.runtime,
          execution: pending.context
        };
        active = current;
        setEnvironmentContext({
          kind: 'terminal',
          runtime: pending.route.runtime,
          componentKeys: []
        });
        let unknownScreen:
          | ReturnType<typeof renderUnknownScenarioScreen>
          | undefined;
        coordinator.beginTerminal({
          operation: 'unknown',
          context: pending.context,
          prepare: () => {
            const screen = renderUnknownScenarioScreen(
              slot,
              pending.route.scenarioKey
            );
            unknownScreen = screen;
            return {
              kind: 'route',
              origin: pending.focus.origin,
              target: screen.pageTitle
            };
          }
        });
        const view = ownerDocument.defaultView;
        if (unknownScreen && view) {
          const frame = view.requestAnimationFrame(() => {
            if (active === current && unknownScreen?.status.isConnected) {
              unknownScreen.status.textContent =
                'Execução bloqueada. Confira o link do cenário ou volte ao catálogo.';
            }
          });
          current.cancelAnnouncement = () => view.cancelAnimationFrame(frame);
        }
        return;
      }
      mountDetail(pending, slot);
    },
    getRequest: (runtime, location) => {
      if (disposed) {
        return undefined;
      }
      const route = parseScenarioRoute(hrefForLocation(location));
      if (
        route.kind !== 'detail' ||
        !route.runtimeWasCanonical ||
        route.runtime !== runtime
      ) {
        return undefined;
      }
      const candidate =
        active?.kind === 'detail' &&
              active.entry.key === route.scenarioKey &&
              active.runtime === runtime
            ? active.execution
          : staged?.kind === 'detail' &&
              staged.route.scenarioKey === route.scenarioKey &&
              staged.route.runtime === runtime
            ? staged.execution
            : undefined;
      return candidate && isExecutionRequest(candidate) ? candidate : undefined;
    },
    getCurrentExecution: (location = ownerDocument.defaultView!.location) => {
      if (disposed) {
        return undefined;
      }
      const route = parseScenarioRoute(hrefForLocation(location));
      if (
        (route.kind !== 'detail' && route.kind !== 'unknown') ||
        !route.runtimeWasCanonical
      ) {
        return undefined;
      }
      if (
        active?.kind === 'detail' &&
        active.entry.key === route.scenarioKey &&
        active.runtime === route.runtime
      ) {
        return active.execution;
      }
      if (
        active?.kind === 'terminal' &&
        active.scenarioKey === route.scenarioKey &&
        active.runtime === route.runtime
      ) {
        return active.execution;
      }
      return undefined;
    },
    dispose: () => {
      if (disposed) {
        return;
      }
      disposed = true;
      staged = undefined;
      committedSignature = undefined;
      retireActive();
      setEnvironmentContext(undefined);
    }
  };
};
