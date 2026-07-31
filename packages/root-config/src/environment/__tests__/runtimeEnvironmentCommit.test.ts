import { describe, expect, it } from 'vitest';
import {
  KOBA_RUNTIME_ENVIRONMENT_APPLIED_EVENT,
  defaultEnvironmentState,
  type CatalogComponent
} from '@koba/contract';
import {
  validationRuntimesForPath,
  waitForRuntimeEnvironmentCommit
} from '../runtimeEnvironmentCommit';

const COMPONENT: CatalogComponent = {
  key: 'button',
  tag: 'tgr-button',
  name: 'Button',
  description: '',
  reactExport: 'TgrButton',
  props: [],
  events: [],
  slots: [],
  initialArgs: {}
};

describe('runtimeEnvironmentCommit', () => {
  it('calcula runtimes esperadas pela rota e pelo ambiente', () => {
    const environment = {
      ...defaultEnvironmentState(),
      runtimes: ['wc', 'angular'] as const
    };

    expect(
      validationRuntimesForPath('/compare/button', [COMPONENT], environment)
    ).toEqual(['wc', 'angular']);
    expect(
      validationRuntimesForPath('/react/button', [COMPONENT], environment)
    ).toEqual(['react']);
    expect(validationRuntimesForPath('/inventory', [COMPONENT], environment)).toEqual(
      []
    );
  });

  it('resolve somente depois que todas as runtimes confirmam o mesmo locale', async () => {
    let resolved = false;
    const committed = waitForRuntimeEnvironmentCommit('es', ['wc', 'react']);
    void committed.then(() => {
      resolved = true;
    });

    window.dispatchEvent(
      new CustomEvent(KOBA_RUNTIME_ENVIRONMENT_APPLIED_EVENT, {
        detail: { runtime: 'wc', locale: 'pt-BR' }
      })
    );
    window.dispatchEvent(
      new CustomEvent(KOBA_RUNTIME_ENVIRONMENT_APPLIED_EVENT, {
        detail: { runtime: 'wc', locale: 'es' }
      })
    );
    await Promise.resolve();
    expect(resolved).toBe(false);

    window.dispatchEvent(
      new CustomEvent(KOBA_RUNTIME_ENVIRONMENT_APPLIED_EVENT, {
        detail: { runtime: 'react', locale: 'es' }
      })
    );
    await expect(committed).resolves.toBeUndefined();
  });
});
