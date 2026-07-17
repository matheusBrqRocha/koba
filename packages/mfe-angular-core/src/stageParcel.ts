import { publishFacade } from '@angular/compiler';
import type { ApplicationRef } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { AppComponent } from './app/app.component';
import { appConfig } from './app/app.config';
import { kobaCatalog, kobaIsCompare } from './app/koba-context';
import type { CatalogComponent } from './app/types/catalog.types';

export interface StageParcelProps {
  domElement: HTMLElement;
  componentKey: string;
  catalog: readonly CatalogComponent[];
}

export const createStageParcel = () => {
  let applicationRef: ApplicationRef | null = null;
  let hostElement: HTMLElement | null = null;

  return {
    bootstrap: async (): Promise<void> => {
      publishFacade(globalThis);
    },
    mount: async (props: StageParcelProps): Promise<void> => {
      kobaCatalog.set(props.catalog ?? []);
      kobaIsCompare.set(true);
      hostElement = document.createElement('koba-angular-root');
      props.domElement.appendChild(hostElement);
      applicationRef = await bootstrapApplication(AppComponent, appConfig);
    },
    unmount: async (): Promise<void> => {
      applicationRef?.destroy();
      applicationRef = null;
      hostElement?.remove();
      hostElement = null;
    },
    update: async (): Promise<void> => {}
  };
};
