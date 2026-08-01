import {
  verifyScenarioExecutionRequest,
  type VerifiedScenarioExecutionRequestDetail,
  type KobaRuntime,
  type ScenarioExecutionRequestDetail,
  type ScenarioRuntimeCustomProps
} from '@koba/contract';
import type { LifeCycles } from 'single-spa';
import type { CompiledScenarioCatalog } from './scenarioCatalog';
import { parseScenarioRoute } from './scenarioRoute';

export const SCENARIO_APPLICATION_NAMES: Readonly<Record<KobaRuntime, string>> =
  Object.freeze({
    wc: '@koba/scenario-wc',
    react: '@koba/scenario-react',
    angular: '@koba/scenario-angular'
  });

export const SCENARIO_RUNTIME_MODULE_NAMES: Readonly<Record<KobaRuntime, string>> = Object.freeze({
  wc: '@koba/mfe-wc',
  react: '@koba/mfe-react',
  angular: '@koba/mfe-angular'
});

type ScenarioRuntimeRegistrationProps =
  | ScenarioRuntimeCustomProps
  | Readonly<{ scenarioExecution: undefined }>
  | Record<string, never>;

export interface ScenarioRuntimeApplicationRegistration {
  readonly name: string;
  readonly app: () => Promise<
    LifeCycles<Partial<ScenarioRuntimeCustomProps>>
  >;
  readonly activeWhen: (location: Location) => boolean;
  readonly customProps: (
    applicationName: string,
    location: Location
  ) => ScenarioRuntimeRegistrationProps;
}

export interface ScenarioRuntimeApplicationOptions {
  readonly isBlocked?: (location: Location) => boolean;
}

const locationUrl = (location: Location): URL => new URL(location.href);
const FAIL_CLOSED_SCENARIO_PROPS = Object.freeze({
  scenarioExecution: undefined
});

export const createScenarioRuntimeApplications = (
  catalog: CompiledScenarioCatalog,
  getRequest: (
    runtime: KobaRuntime,
    location: Location
  ) => ScenarioExecutionRequestDetail | undefined,
  { isBlocked = () => false }: ScenarioRuntimeApplicationOptions = {}
): readonly ScenarioRuntimeApplicationRegistration[] =>
  (['wc', 'react', 'angular'] as const).map((runtime) => {
    const activeWhen = (location: Location): boolean => {
      if (isBlocked(location)) {
        return false;
      }
      const route = parseScenarioRoute(locationUrl(location));
      if (
        route.kind !== 'detail' ||
        !route.runtimeWasCanonical ||
        route.runtime !== runtime
      ) {
        return false;
      }
      const entry = catalog.entries.find(
        (candidate) => candidate.key === route.scenarioKey
      );
      return entry?.runtimes[runtime].status === 'ready';
    };
    return {
      name: SCENARIO_APPLICATION_NAMES[runtime],
      app: () => {
        const moduleName = SCENARIO_RUNTIME_MODULE_NAMES[runtime];
        return import(/* @vite-ignore */ moduleName) as Promise<
          LifeCycles<Partial<ScenarioRuntimeCustomProps>>
        >;
      },
      activeWhen,
      customProps: (
        _applicationName,
        location
      ): ScenarioRuntimeRegistrationProps => {
        if (!activeWhen(location)) {
          return {};
        }
        const route = parseScenarioRoute(locationUrl(location));
        const entry =
          route.kind === 'detail'
            ? catalog.entries.find(
                (candidate) => candidate.key === route.scenarioKey
              )
            : undefined;
        const result = entry?.runtimes[runtime];
        const verification = verifyScenarioExecutionRequest(
          getRequest(runtime, location)
        );
        if (
          route.kind !== 'detail' ||
          result?.status !== 'ready' ||
          verification.status !== 'verified'
        ) {
          return FAIL_CLOSED_SCENARIO_PROPS;
        }
        const verified: VerifiedScenarioExecutionRequestDetail =
          verification.request;
        return verified.runtime === runtime &&
          verified.scenarioKey === route.scenarioKey &&
          verified.plan.runtime === runtime &&
          verified.plan.scenarioKey === route.scenarioKey &&
          verified.planFingerprint === result.plan.fingerprint
          ? { scenarioExecution: verified }
          : FAIL_CLOSED_SCENARIO_PROPS;
      }
    };
  });
