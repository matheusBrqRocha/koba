import { beforeEach, expect, it, vi } from 'vitest';

const lifecycleMocks = vi.hoisted(() => {
  const applicationRef = { destroy: vi.fn() };
  const scenarioApplication = {
    ready: Promise.resolve(),
    dispose: vi.fn(),
    getState: vi.fn()
  };
  return {
    applicationRef,
    scenarioApplication,
    createApplication: vi.fn(async () => applicationRef),
    mountScenario: vi.fn(() => scenarioApplication)
  };
});

vi.mock('../../angularPlatform', () => ({
  createApplication: lifecycleMocks.createApplication
}));

vi.mock('../../scenarios/angularScenarioAdapter', () => ({
  mountAngularScenarioApplication: lifecycleMocks.mountScenario
}));

import {
  mountAngularScenarioLifecycle,
  unmountAngularScenarioLifecycle
} from '../../scenarios/angularScenarioLifecycle';

beforeEach(() => {
  unmountAngularScenarioLifecycle();
  vi.clearAllMocks();
  document.body.replaceChildren();
});

it('creates a component-less Angular application inside the single-spa mount', async () => {
  const container = document.createElement('div');
  container.id = 'single-spa-application:@koba/mfe-angular';
  document.body.append(container);
  const request = { revision: 1 };

  await mountAngularScenarioLifecycle({
    name: '@koba/mfe-angular',
    scenarioExecution: request
  });

  const host = container.querySelector<HTMLElement>(
    '[data-koba-angular-scenario-host]'
  );
  expect(host).not.toBeNull();
  expect(lifecycleMocks.createApplication).toHaveBeenCalledOnce();
  expect(lifecycleMocks.mountScenario).toHaveBeenCalledWith(host, request, {
    applicationRef: lifecycleMocks.applicationRef
  });

  unmountAngularScenarioLifecycle();

  expect(lifecycleMocks.scenarioApplication.dispose).toHaveBeenCalledOnce();
  expect(lifecycleMocks.applicationRef.destroy).toHaveBeenCalledOnce();
  expect(host?.isConnected).toBe(false);
});

it('cleans the isolated Angular application when scenario readiness rejects', async () => {
  const failedApplication = {
    ready: Promise.reject(new Error('Scenario readiness failed.')),
    dispose: vi.fn(),
    getState: vi.fn()
  };
  lifecycleMocks.mountScenario.mockReturnValueOnce(failedApplication);

  await expect(
    mountAngularScenarioLifecycle({
      name: '@koba/mfe-angular',
      scenarioExecution: { revision: 1 }
    })
  ).rejects.toThrow('Scenario readiness failed.');

  expect(failedApplication.dispose).toHaveBeenCalledOnce();
  expect(lifecycleMocks.applicationRef.destroy).toHaveBeenCalledOnce();
  expect(
    document.querySelector('[data-koba-angular-scenario-host]')
  ).toBeNull();
});
