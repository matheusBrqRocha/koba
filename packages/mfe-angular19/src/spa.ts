import 'zone.js';
import { createAngularLifecycles, createStageParcel } from '@koba/mfe-angular-core';

const lifecycles = createAngularLifecycles();

export const bootstrap = lifecycles.bootstrap;
export const mount = lifecycles.mount;
export const unmount = lifecycles.unmount;

export const stageParcel = createStageParcel();
