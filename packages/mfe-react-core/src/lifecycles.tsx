import type ReactNamespace from 'react';
import type ReactDOMClientNamespace from 'react-dom/client';
import singleSpaReact from 'single-spa-react';
import { RootComponent } from './root.component';

export interface ReactDeps {
  React: typeof ReactNamespace;
  ReactDOMClient: typeof ReactDOMClientNamespace;
}

export const createReactLifecycles = ({ React, ReactDOMClient }: ReactDeps) =>
  singleSpaReact({
    React,
    ReactDOMClient,
    rootComponent: RootComponent,
    errorBoundary: (error) => <div className="koba-react-mfe__error">{String(error)}</div>
  });
