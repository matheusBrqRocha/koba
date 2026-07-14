import React from 'react';
import ReactDOMClient from 'react-dom/client';
import singleSpaReact from 'single-spa-react';
import { cssLifecycleFactory } from 'vite-plugin-single-spa/ex';
import { RootComponent } from './root.component';

const reactLifecycles = singleSpaReact({
  React,
  ReactDOMClient,
  rootComponent: RootComponent,
  errorBoundary: (error) => <div className="koba-react-mfe__error">{String(error)}</div>
});

const cssLifecycles = cssLifecycleFactory('spa');

export const bootstrap = [cssLifecycles.bootstrap, reactLifecycles.bootstrap];
export const mount = [cssLifecycles.mount, reactLifecycles.mount];
export const unmount = [cssLifecycles.unmount, reactLifecycles.unmount];
