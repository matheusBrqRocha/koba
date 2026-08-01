import { beforeEach, expect, it, vi } from 'vitest';

const lifecycleMocks = vi.hoisted(() => ({
  legacyDispose: vi.fn(),
  scenarioDispose: vi.fn(),
  legacyMount: vi.fn(),
  scenarioMount: vi.fn(),
  defineCustomElements: vi.fn(),
  cssBootstrap: vi.fn(async (_props: unknown) => undefined),
  cssMount: vi.fn(async (_props: unknown) => undefined),
  cssUnmount: vi.fn(async (_props: unknown) => undefined)
}));

lifecycleMocks.legacyMount.mockReturnValue({
  dispose: lifecycleMocks.legacyDispose
});
lifecycleMocks.scenarioMount.mockReturnValue({
  dispose: lifecycleMocks.scenarioDispose,
  ready: Promise.resolve()
});

vi.mock('@gol-smiles/tangerina-web-core/components', () => ({
  defineCustomElements: lifecycleMocks.defineCustomElements
}));

vi.mock('../cssLifecycle', () => ({
  cssLifecycleFactory: () => ({
    bootstrap: lifecycleMocks.cssBootstrap,
    mount: lifecycleMocks.cssMount,
    unmount: lifecycleMocks.cssUnmount
  })
}));

vi.mock('../runtime/wcApplication', () => ({
  mountWcApplication: lifecycleMocks.legacyMount
}));

vi.mock('../scenarios/wcScenarioAdapter', () => ({
  mountWcScenarioApplication: lifecycleMocks.scenarioMount
}));

import { mount, unmount } from '../spa';

type TestLifecycle = (props: Record<string, unknown>) => Promise<void>;

const mountApplication = mount[1] as unknown as TestLifecycle;
const unmountApplication = unmount[1] as unknown as TestLifecycle;

beforeEach(() => {
  vi.clearAllMocks();
  document.body.replaceChildren();
});

it('trata scenarioExecution explicitamente undefined como boundary de cenário', async () => {
  const props = {
    name: '@koba/scenario-wc',
    scenarioExecution: undefined
  };

  await mountApplication(props);
  await unmountApplication(props);

  expect(lifecycleMocks.scenarioMount).toHaveBeenCalledOnce();
  expect(lifecycleMocks.scenarioMount).toHaveBeenCalledWith(
    expect.any(HTMLElement),
    undefined
  );
  expect(lifecycleMocks.scenarioDispose).toHaveBeenCalledOnce();
  expect(lifecycleMocks.legacyMount).not.toHaveBeenCalled();
  expect(lifecycleMocks.legacyDispose).not.toHaveBeenCalled();
});
