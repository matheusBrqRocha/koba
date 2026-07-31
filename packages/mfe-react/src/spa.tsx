import React from 'react';
import ReactDOMClient from 'react-dom/client';
import type { AppProps } from 'single-spa';
import singleSpaReact from 'single-spa-react';
import { cssLifecycleFactory } from './cssLifecycle';
import { RootComponent } from './root.component';
import {
  mountReactScenarioLifecycle,
  unmountReactScenarioLifecycle
} from './scenarios/reactScenarioLifecycle';
import type { KobaMfeProps } from './types/catalog.types';

type SingleSpaLifecycleProps = KobaMfeProps &
  AppProps & {
    readonly scenarioExecution?: unknown;
  };

const reactLifecycles = singleSpaReact({
  React,
  ReactDOMClient,
  rootComponent: RootComponent,
  errorBoundary: (error) => <div className="koba-react-mfe__error">{String(error)}</div>
});

const cssLifecycles = cssLifecycleFactory('spa');

let mountedScenario = false;

const mountApplication = async (
  props: SingleSpaLifecycleProps
): Promise<void> => {
  if (!Object.hasOwn(props, 'scenarioExecution')) {
    mountedScenario = false;
    await reactLifecycles.mount(props);
    return;
  }
  mountedScenario = true;
  await mountReactScenarioLifecycle({
    name: props.name,
    scenarioExecution: props.scenarioExecution
  });
};

const unmountApplication = async (
  props: SingleSpaLifecycleProps
): Promise<void> => {
  if (!mountedScenario) {
    await reactLifecycles.unmount(props);
    return;
  }
  unmountReactScenarioLifecycle();
  mountedScenario = false;
};

export const bootstrap = [cssLifecycles.bootstrap, reactLifecycles.bootstrap];
export const mount = [cssLifecycles.mount, mountApplication];
export const unmount = [cssLifecycles.unmount, unmountApplication];
