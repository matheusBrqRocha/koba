import { defineCustomElements } from '@gol-smiles/tangerina-web-core/components';
import type { CatalogComponent } from '@koba/contract';
import { cssLifecycleFactory } from 'vite-plugin-single-spa/ex';
import { mountWcApplication, type WcApplication } from './runtime/wcApplication';
import {
  mountWcScenarioApplication,
  type WcScenarioApplication
} from './scenarios/wcScenarioAdapter';
import './styles/mfe-wc.css';

interface SingleSpaLifecycleProps {
  readonly name: string;
  readonly catalog?: readonly CatalogComponent[];
  readonly scenarioExecution?: unknown;
}

let hostElement: HTMLElement | null = null;
let application: WcApplication | WcScenarioApplication | null = null;

const resolveMountContainer = (applicationName: string): HTMLElement =>
  document.getElementById(`single-spa-application:${applicationName}`) ?? document.body;

const bootstrapApplication = async (): Promise<void> => {
  defineCustomElements();
};

const mountApplication = async (props: SingleSpaLifecycleProps): Promise<void> => {
  hostElement = document.createElement('div');
  hostElement.dataset.catalogSize = String(props.catalog?.length ?? 0);
  resolveMountContainer(props.name).append(hostElement);
  application = Object.hasOwn(props, 'scenarioExecution')
    ? mountWcScenarioApplication(hostElement, props.scenarioExecution)
    : mountWcApplication(hostElement, props.catalog ?? []);
  if ('ready' in application) {
    await application.ready;
  }
};

const unmountApplication = async (): Promise<void> => {
  application?.dispose();
  application = null;
  hostElement?.remove();
  hostElement = null;
};

const cssLifecycles = cssLifecycleFactory('spa');

export const bootstrap = [cssLifecycles.bootstrap, bootstrapApplication];
export const mount = [cssLifecycles.mount, mountApplication];
export const unmount = [cssLifecycles.unmount, unmountApplication];
