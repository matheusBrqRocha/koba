import type { ApplicationRef } from '@angular/core';
import { createApplication } from '../angularPlatform';
import { appConfig } from '../app/app.config';
import {
  mountAngularScenarioApplication,
  type AngularScenarioApplication
} from './angularScenarioAdapter';

export interface AngularScenarioLifecycleProps {
  readonly name: string;
  readonly scenarioExecution: unknown;
}

let scenarioHost: HTMLElement | null = null;
let scenarioApplicationRef: ApplicationRef | null = null;
let scenarioApplication: AngularScenarioApplication | null = null;

const resolveMountContainer = (applicationName: string): HTMLElement =>
  document.getElementById(`single-spa-application:${applicationName}`) ??
  document.body;

const cleanup = (): void => {
  scenarioApplication?.dispose();
  scenarioApplication = null;
  scenarioApplicationRef?.destroy();
  scenarioApplicationRef = null;
  scenarioHost?.remove();
  scenarioHost = null;
};

export const mountAngularScenarioLifecycle = async (
  props: AngularScenarioLifecycleProps
): Promise<void> => {
  scenarioHost = document.createElement('div');
  scenarioHost.dataset.kobaAngularScenarioHost = '';
  resolveMountContainer(props.name).append(scenarioHost);
  try {
    scenarioApplicationRef = await createApplication(appConfig);
    scenarioApplication = mountAngularScenarioApplication(
      scenarioHost,
      props.scenarioExecution,
      { applicationRef: scenarioApplicationRef }
    );
    await scenarioApplication.ready;
  } catch (error) {
    cleanup();
    throw error;
  }
};

export const unmountAngularScenarioLifecycle = (): void => {
  cleanup();
};
