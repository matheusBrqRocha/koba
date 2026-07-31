import { beforeEach, expect, it, vi } from 'vitest';

const lifecycleMocks = vi.hoisted(() => {
  const applicationRef = { destroy: vi.fn() };
  return {
    applicationRef,
    bootstrapApplication: vi.fn(async () => applicationRef),
    scenarioMount: vi.fn(async (_props: unknown) => undefined),
    scenarioUnmount: vi.fn(() => undefined)
  };
});

vi.mock('../../angularPlatform', () => ({
  bootstrapApplication: lifecycleMocks.bootstrapApplication,
  createApplication: vi.fn()
}));

vi.mock('../../scenarios/angularScenarioLifecycle', () => ({
  mountAngularScenarioLifecycle: lifecycleMocks.scenarioMount,
  unmountAngularScenarioLifecycle: lifecycleMocks.scenarioUnmount
}));

import { mount, unmount } from '../../spa';

beforeEach(() => {
  vi.clearAllMocks();
  document.body.replaceChildren();
});

it('routes an owned scenarioExecution prop exclusively through the scenario lifecycle', async () => {
  const request = { revision: 1 };
  const props = {
    name: '@koba/mfe-angular',
    scenarioExecution: request
  };

  await mount(props);
  await unmount();

  expect(lifecycleMocks.scenarioMount).toHaveBeenCalledOnce();
  expect(lifecycleMocks.scenarioMount).toHaveBeenCalledWith({
    name: '@koba/mfe-angular',
    scenarioExecution: request
  });
  expect(lifecycleMocks.scenarioUnmount).toHaveBeenCalledOnce();
  expect(lifecycleMocks.bootstrapApplication).not.toHaveBeenCalled();
  expect(lifecycleMocks.applicationRef.destroy).not.toHaveBeenCalled();
});

it('treats an explicitly undefined scenarioExecution as the scenario branch', async () => {
  const props = {
    name: '@koba/mfe-angular',
    scenarioExecution: undefined
  };

  await mount(props);
  await unmount();

  expect(lifecycleMocks.scenarioMount).toHaveBeenCalledWith({
    name: '@koba/mfe-angular',
    scenarioExecution: undefined
  });
  expect(lifecycleMocks.scenarioUnmount).toHaveBeenCalledOnce();
  expect(lifecycleMocks.bootstrapApplication).not.toHaveBeenCalled();
});

it('resets the selected branch across scenario and legacy mounts', async () => {
  const scenarioProps = {
    name: '@koba/mfe-angular',
    scenarioExecution: { revision: 1 }
  };
  const legacyProps = {
    name: '@koba/mfe-angular',
    catalog: [],
    isCompare: false
  };
  const mountContainer = document.createElement('div');
  mountContainer.id = 'single-spa-application:@koba/mfe-angular';
  document.body.append(mountContainer);

  await mount(scenarioProps);
  await unmount();
  await mount(legacyProps);
  expect(mountContainer.querySelector('koba-angular-root')).not.toBeNull();
  await unmount();

  expect(lifecycleMocks.scenarioMount).toHaveBeenCalledOnce();
  expect(lifecycleMocks.scenarioUnmount).toHaveBeenCalledOnce();
  expect(lifecycleMocks.bootstrapApplication).toHaveBeenCalledOnce();
  expect(lifecycleMocks.applicationRef.destroy).toHaveBeenCalledOnce();
  expect(mountContainer.querySelector('koba-angular-root')).toBeNull();
});

it('keeps the scenario branch selected when its mount rejects', async () => {
  const props = {
    name: '@koba/mfe-angular',
    scenarioExecution: { revision: 1 }
  };
  lifecycleMocks.scenarioMount.mockRejectedValueOnce(
    new Error('Scenario mount failed.')
  );

  await expect(mount(props)).rejects.toThrow('Scenario mount failed.');
  await unmount();

  expect(lifecycleMocks.scenarioUnmount).toHaveBeenCalledOnce();
  expect(lifecycleMocks.applicationRef.destroy).not.toHaveBeenCalled();
});
