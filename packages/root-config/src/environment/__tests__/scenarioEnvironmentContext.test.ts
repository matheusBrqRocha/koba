import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  defaultEnvironmentState,
  type CatalogComponent,
  type EnvironmentState
} from '@koba/contract';
import manifest from '../../../public/koba-manifest.json';
import {
  getCurrentEnvironmentState,
  getEnvironmentPresenterPort,
  getParticipatingEnvironmentRuntimes,
  applyEnvironmentStateFromParent,
  commitScenarioEnvironmentFromParent,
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
  const dispose = mountEnvironmentController(catalog, { renderBar: true });
  const requestCommit = vi.fn();
  setScenarioEnvironmentContext({
    kind: 'executable',
    runtime: 'react',
    componentKeys: ['card', 'button'],
    executionViewport: 'fluid',
    requestCommit
  });
  const next: EnvironmentState = {
    ...defaultEnvironmentState(),
    brand: 'smiles',
    locale: 'en-US',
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

it('projeta o preset real e solicita commit sem anúncio no child embedded', () => {
  const dispose = mountEnvironmentController(catalog, { renderBar: false });
  const requestCommit = vi.fn();
  setScenarioEnvironmentContext({
    kind: 'executable',
    runtime: 'angular',
    componentKeys: ['card', 'button'],
    executionViewport: 'current',
    requestCommit
  });
  const next: EnvironmentState = {
    ...defaultEnvironmentState(),
    locale: 'es',
    viewport: 'tablet'
  };

  applyEnvironmentStateFromParent(next);
  commitScenarioEnvironmentFromParent();

  expect(requestCommit).toHaveBeenCalledWith(
    { ...next, runtimes: ['angular'] },
    undefined
  );
  dispose();
});

it('prepara o anúncio framed antes do evento e não inicia request fluid transitório', () => {
  const dispose = mountEnvironmentController(catalog, { renderBar: true });
  const order: string[] = [];
  const prepareCommit = vi.fn(() => order.push('prepare'));
  const requestCommit = vi.fn();
  const onEnvironment = (): void => {
    order.push('event');
  };
  window.addEventListener('koba:environment-state', onEnvironment);
  setScenarioEnvironmentContext({
    kind: 'framed',
    runtime: 'wc',
    componentKeys: ['card'],
    blocked: false,
    prepareCommit
  });

  setEnvironmentState(
    { ...defaultEnvironmentState(), viewport: 'mobile', brand: 'smiles' },
    'Ambiente do cenário atualizado.'
  );

  expect(order.slice(-2)).toEqual(['prepare', 'event']);
  expect(prepareCommit).toHaveBeenCalledOnce();
  expect(requestCommit).not.toHaveBeenCalled();

  setScenarioEnvironmentContext({
    kind: 'executable',
    runtime: 'wc',
    componentKeys: ['card'],
    executionViewport: 'fluid',
    prepareFramedCommit: prepareCommit,
    requestCommit
  });
  setEnvironmentState(
    { ...defaultEnvironmentState(), viewport: 'tablet' },
    'Aplicar tablet.'
  );
  expect(order.slice(-2)).toEqual(['prepare', 'event']);
  expect(prepareCommit).toHaveBeenCalledTimes(2);
  expect(requestCommit).not.toHaveBeenCalled();
  expect(
    document.querySelector('[data-environment-status]')?.textContent
  ).toBe('');
  window.removeEventListener('koba:environment-state', onEnvironment);
  dispose();
});

it('confirma na tela de contexto que o snapshot fixed será aplicado ao voltar', () => {
  const dispose = mountEnvironmentController(catalog, { renderBar: false });
  const prepareCommit = vi.fn();
  const announcements: string[] = [];
  const unsubscribe = getEnvironmentPresenterPort().subscribe((snapshot) => {
    if (snapshot.announcement) {
      announcements.push(snapshot.announcement.message);
    }
  });
  setScenarioEnvironmentContext({
    kind: 'framed',
    runtime: 'react',
    componentKeys: ['card'],
    blocked: false,
    prepareCommit
  });
  history.replaceState(null, '', '/context');

  setEnvironmentState(
    { ...defaultEnvironmentState(), viewport: 'mobile', locale: 'en-US' },
    'Ambiente do cenário atualizado: GOL · en-US · Claro · Mobile.'
  );

  expect(prepareCommit).toHaveBeenCalledOnce();
  expect(announcements.at(-1)).toBe(
    'Alteração preparada para o cenário: GOL · en-US · Claro · Mobile. A validação será sincronizada ao voltar.'
  );
  unsubscribe();
  dispose();
});
