import { beforeEach, expect, it, vi } from 'vitest';

const lifecycleMocks = vi.hoisted(() => ({
  legacyBootstrap: vi.fn(async (_props: unknown) => undefined),
  legacyMount: vi.fn(async (_props: unknown) => undefined),
  legacyUnmount: vi.fn(async (_props: unknown) => undefined),
  cssBootstrap: vi.fn(async (_props: unknown) => undefined),
  cssMount: vi.fn(async (_props: unknown) => undefined),
  cssUnmount: vi.fn(async (_props: unknown) => undefined),
  scenarioMount: vi.fn(async (_props: unknown) => undefined),
  scenarioUnmount: vi.fn(() => undefined)
}));

vi.mock('single-spa-react', () => ({
  default: () => ({
    bootstrap: lifecycleMocks.legacyBootstrap,
    mount: lifecycleMocks.legacyMount,
    unmount: lifecycleMocks.legacyUnmount
  })
}));

vi.mock('../cssLifecycle', () => ({
  cssLifecycleFactory: () => ({
    bootstrap: lifecycleMocks.cssBootstrap,
    mount: lifecycleMocks.cssMount,
    unmount: lifecycleMocks.cssUnmount
  })
}));

vi.mock('../scenarios/reactScenarioLifecycle', () => ({
  mountReactScenarioLifecycle: lifecycleMocks.scenarioMount,
  unmountReactScenarioLifecycle: lifecycleMocks.scenarioUnmount
}));

import { mount, unmount } from '../spa';

type TestLifecycle = (props: Record<string, unknown>) => Promise<void>;

const mountApplication = mount[1] as unknown as TestLifecycle;
const unmountApplication = unmount[1] as unknown as TestLifecycle;

beforeEach(() => {
  vi.clearAllMocks();
});

it('routes an owned scenarioExecution prop exclusively through the scenario lifecycle', async () => {
  const request = { revision: 1 };
  const props = {
    name: '@koba/mfe-react',
    scenarioExecution: request
  };

  await mountApplication(props);
  await unmountApplication(props);

  expect(lifecycleMocks.scenarioMount).toHaveBeenCalledOnce();
  expect(lifecycleMocks.scenarioMount).toHaveBeenCalledWith({
    name: '@koba/mfe-react',
    scenarioExecution: request
  });
  expect(lifecycleMocks.scenarioUnmount).toHaveBeenCalledOnce();
  expect(lifecycleMocks.legacyMount).not.toHaveBeenCalled();
  expect(lifecycleMocks.legacyUnmount).not.toHaveBeenCalled();
});

it('treats an explicitly undefined scenarioExecution as the scenario branch', async () => {
  const props = {
    name: '@koba/mfe-react',
    scenarioExecution: undefined
  };

  await mountApplication(props);
  await unmountApplication(props);

  expect(lifecycleMocks.scenarioMount).toHaveBeenCalledWith({
    name: '@koba/mfe-react',
    scenarioExecution: undefined
  });
  expect(lifecycleMocks.scenarioUnmount).toHaveBeenCalledOnce();
  expect(lifecycleMocks.legacyMount).not.toHaveBeenCalled();
  expect(lifecycleMocks.legacyUnmount).not.toHaveBeenCalled();
});

it('resets the selected branch across scenario and legacy mounts', async () => {
  const scenarioProps = {
    name: '@koba/mfe-react',
    scenarioExecution: { revision: 1 }
  };
  const legacyProps = { name: '@koba/mfe-react' };

  await mountApplication(scenarioProps);
  await unmountApplication(scenarioProps);
  await mountApplication(legacyProps);
  await unmountApplication(legacyProps);

  expect(lifecycleMocks.scenarioMount).toHaveBeenCalledOnce();
  expect(lifecycleMocks.scenarioUnmount).toHaveBeenCalledOnce();
  expect(lifecycleMocks.legacyMount).toHaveBeenCalledOnce();
  expect(lifecycleMocks.legacyMount).toHaveBeenCalledWith(legacyProps);
  expect(lifecycleMocks.legacyUnmount).toHaveBeenCalledOnce();
  expect(lifecycleMocks.legacyUnmount).toHaveBeenCalledWith(legacyProps);
});

it('keeps the scenario branch selected when its mount rejects', async () => {
  const props = {
    name: '@koba/mfe-react',
    scenarioExecution: { revision: 1 }
  };
  lifecycleMocks.scenarioMount.mockRejectedValueOnce(
    new Error('Scenario mount failed.')
  );

  await expect(mountApplication(props)).rejects.toThrow('Scenario mount failed.');
  await unmountApplication(props);

  expect(lifecycleMocks.scenarioUnmount).toHaveBeenCalledOnce();
  expect(lifecycleMocks.legacyUnmount).not.toHaveBeenCalled();
});
