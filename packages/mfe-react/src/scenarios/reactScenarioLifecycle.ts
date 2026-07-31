import {
  mountReactScenarioApplication,
  type ReactScenarioApplication
} from './reactScenarioAdapter';

export interface ReactScenarioLifecycleProps {
  readonly name: string;
  readonly scenarioExecution: unknown;
}

let scenarioHost: HTMLElement | null = null;
let scenarioApplication: ReactScenarioApplication | null = null;

const resolveMountContainer = (applicationName: string): HTMLElement =>
  document.getElementById(`single-spa-application:${applicationName}`) ??
  document.body;

export const mountReactScenarioLifecycle = async (
  props: ReactScenarioLifecycleProps
): Promise<void> => {
  scenarioHost = document.createElement('div');
  scenarioHost.dataset.kobaReactScenarioHost = '';
  resolveMountContainer(props.name).append(scenarioHost);
  scenarioApplication = mountReactScenarioApplication(
    scenarioHost,
    props.scenarioExecution
  );
  await scenarioApplication.ready;
};

export const unmountReactScenarioLifecycle = (): void => {
  scenarioApplication?.dispose();
  scenarioApplication = null;
  scenarioHost?.remove();
  scenarioHost = null;
};
