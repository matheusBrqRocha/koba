import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  defaultEnvironmentState,
  type CatalogComponent,
  type EnvironmentState
} from '@koba/contract';
import manifest from '../../../public/koba-manifest.json';
import {
  getCurrentEnvironmentState,
  getParticipatingEnvironmentRuntimes,
  initializeEnvironmentState,
  mountEnvironmentController,
  setEnvironmentState,
  setScenarioEnvironmentContext
} from '../environmentController';
import { resetUrlStateCoordinatorForTests } from '../../state/urlStateCoordinator';

const catalog = manifest.components as CatalogComponent[];

beforeEach(() => {
  document.body.innerHTML = '<div id="koba-environment-slot"></div>';
  history.replaceState(null, '', '/scenarios/card-action-smoke?runtime=react');
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockReturnValue({
      matches: true,
      media: '(min-width: 1440px)',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    })
  );
  initializeEnvironmentState(defaultEnvironmentState());
});

afterEach(() => {
  resetUrlStateCoordinatorForTests();
  setScenarioEnvironmentContext(undefined);
  vi.unstubAllGlobals();
  document.body.replaceChildren();
  history.replaceState(null, '', '/');
});

it('preserva env global e solicita commit apenas para a runtime local em viewport fluido', () => {
  const dispose = mountEnvironmentController(catalog);
  const requestCommit = vi.fn();
  setScenarioEnvironmentContext({
    kind: 'executable',
    runtime: 'react',
    componentKeys: ['card', 'button'],
    requestCommit
  });
  const next: EnvironmentState = {
    ...defaultEnvironmentState(),
    brand: 'smiles',
    locale: 'en-US',
    viewport: 'mobile',
    runtimes: ['wc', 'angular']
  };

  setEnvironmentState(next, 'Ambiente atualizado para Smiles.');

  expect(getCurrentEnvironmentState()).toEqual(next);
  expect(getParticipatingEnvironmentRuntimes()).toEqual(['react']);
  expect(requestCommit).toHaveBeenCalledWith(
    {
      ...next,
      viewport: 'fluid',
      runtimes: ['react']
    },
    'Ambiente atualizado para Smiles.'
  );
  expect(
    document.querySelector('[data-environment-status]')?.textContent
  ).toBe('');
  expect(
    document.querySelector('[data-locale-support-badge]')?.textContent
  ).not.toBe('sem componente');
  dispose();
});
