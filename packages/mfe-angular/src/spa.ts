import 'zone.js';
import { publishFacade } from '@angular/compiler';
import type { ApplicationRef } from '@angular/core';
import { bootstrapApplication } from './angularPlatform';
import { AppComponent } from './app/app.component';
import { appConfig } from './app/app.config';
import { kobaCatalog, kobaIsCompare } from './app/koba-context';
import type { CatalogComponent } from './app/types/catalog.types';
import {
  mountAngularScenarioLifecycle,
  unmountAngularScenarioLifecycle
} from './scenarios/angularScenarioLifecycle';

interface SingleSpaLifecycleProps {
  name: string;
  catalog?: readonly CatalogComponent[];
  isCompare?: boolean;
  scenarioExecution?: unknown;
}

let applicationRef: ApplicationRef | null = null;
let hostElement: HTMLElement | null = null;
let mountedScenario = false;

const resolveMountContainer = (applicationName: string): HTMLElement =>
  document.getElementById(`single-spa-application:${applicationName}`) ?? document.body;

export const bootstrap = async (): Promise<void> => {
  publishFacade(globalThis);
};

export const mount = async (props: SingleSpaLifecycleProps): Promise<void> => {
  if (Object.hasOwn(props, 'scenarioExecution')) {
    mountedScenario = true;
    await mountAngularScenarioLifecycle({
      name: props.name,
      scenarioExecution: props.scenarioExecution
    });
    return;
  }
  mountedScenario = false;
  kobaCatalog.set(props.catalog ?? []);
  kobaIsCompare.set(props.isCompare === true);
  hostElement = document.createElement('koba-angular-root');
  resolveMountContainer(props.name).appendChild(hostElement);
  applicationRef = await bootstrapApplication(AppComponent, appConfig);
};

export const unmount = async (): Promise<void> => {
  if (mountedScenario) {
    unmountAngularScenarioLifecycle();
    mountedScenario = false;
    return;
  }
  applicationRef?.destroy();
  applicationRef = null;
  hostElement?.remove();
  hostElement = null;
};
