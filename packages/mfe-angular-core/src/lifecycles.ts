import { publishFacade } from '@angular/compiler';
import type { ApplicationRef } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { AppComponent } from './app/app.component';
import { appConfig } from './app/app.config';
import { kobaCatalog, kobaIsCompare } from './app/koba-context';
import type { CatalogComponent } from './app/types/catalog.types';

export interface AngularLifecycleProps {
  name: string;
  catalog?: readonly CatalogComponent[];
  isCompare?: boolean;
}

const resolveMountContainer = (applicationName: string): HTMLElement =>
  document.getElementById(`single-spa-application:${applicationName}`) ?? document.body;

export const createAngularLifecycles = () => {
  let applicationRef: ApplicationRef | null = null;
  let hostElement: HTMLElement | null = null;

  return {
    bootstrap: async (): Promise<void> => {
      publishFacade(globalThis);
    },
    mount: async (props: AngularLifecycleProps): Promise<void> => {
      kobaCatalog.set(props.catalog ?? []);
      kobaIsCompare.set(props.isCompare === true);
      hostElement = document.createElement('koba-angular-root');
      resolveMountContainer(props.name).appendChild(hostElement);
      applicationRef = await bootstrapApplication(AppComponent, appConfig);
    },
    unmount: async (): Promise<void> => {
      applicationRef?.destroy();
      applicationRef = null;
      hostElement?.remove();
      hostElement = null;
    }
  };
};
