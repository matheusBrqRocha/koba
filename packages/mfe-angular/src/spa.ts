import 'zone.js';
import { publishFacade } from '@angular/compiler';
import type { ApplicationRef } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { AppComponent } from './app/app.component';
import { appConfig } from './app/app.config';
import { kobaCatalog, kobaIsCompare } from './app/koba-context';
import type { CatalogComponent } from './app/types/catalog.types';

interface SingleSpaLifecycleProps {
  name: string;
  catalog?: readonly CatalogComponent[];
  isCompare?: boolean;
}

let applicationRef: ApplicationRef | null = null;
let hostElement: HTMLElement | null = null;

const resolveMountContainer = (applicationName: string): HTMLElement =>
  document.getElementById(`single-spa-application:${applicationName}`) ?? document.body;

export const bootstrap = async (): Promise<void> => {
  publishFacade(globalThis);
};

export const mount = async (props: SingleSpaLifecycleProps): Promise<void> => {
  kobaCatalog.set(props.catalog ?? []);
  kobaIsCompare.set(props.isCompare === true);
  hostElement = document.createElement('koba-angular-root');
  resolveMountContainer(props.name).appendChild(hostElement);
  applicationRef = await bootstrapApplication(AppComponent, appConfig);
};

export const unmount = async (): Promise<void> => {
  applicationRef?.destroy();
  applicationRef = null;
  hostElement?.remove();
  hostElement = null;
};
