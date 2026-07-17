import React from 'react';
import ReactDOMClient from 'react-dom/client';
import { cssLifecycleFactory } from 'vite-plugin-single-spa/ex';
import { createReactLifecycles, createStageParcel } from '@koba/mfe-react-core';

const reactLifecycles = createReactLifecycles({ React, ReactDOMClient });
const cssLifecycles = cssLifecycleFactory('spa');

export const bootstrap = [cssLifecycles.bootstrap, reactLifecycles.bootstrap];
export const mount = [cssLifecycles.mount, reactLifecycles.mount];
export const unmount = [cssLifecycles.unmount, reactLifecycles.unmount];

export const stageParcel = createStageParcel({ React, ReactDOMClient });
