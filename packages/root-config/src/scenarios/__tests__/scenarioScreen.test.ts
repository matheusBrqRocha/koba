import {
  fireEvent,
  getByLabelText,
  getByRole,
  queryByRole
} from '@testing-library/dom';
import { beforeEach, expect, it, vi } from 'vitest';
import type {
  KobaManifest,
  ScenarioCompileResult,
  ScenarioDiagnostic
} from '@koba/contract';
import manifestJson from '../../../public/koba-manifest.json';
import { KOBA_SCENARIO_DEFINITIONS } from '../definitions';
import {
  compileScenarioCatalog,
  createUnavailableScenarioCatalog,
  type CompiledScenarioCatalog,
  type CompiledScenarioCatalogEntry
} from '../scenarioCatalog';
import {
  renderScenarioCatalogScreen,
  renderScenarioDetailScreen,
  renderManifestUnavailableScenarioScreen,
  renderUnknownScenarioScreen
} from '../scenarioScreen';
import {
  failedScenarioState,
  readyScenarioState,
  runningScenarioState
} from '../scenarioShellState';

const manifest = manifestJson as KobaManifest;

const catalogFixture = (): CompiledScenarioCatalog =>
  compileScenarioCatalog(KOBA_SCENARIO_DEFINITIONS, manifest);

const unavailableDiagnostic: ScenarioDiagnostic = {
  severity: 'error',
  code: 'UNAVAILABLE_RUNTIME',
  path: 'root.children[0].componentKey',
  nodeId: 'review-card',
  componentKey: 'card',
  message: 'Card is unavailable in Angular.'
};

const catalogWithBlockedAngular = (): CompiledScenarioCatalog => {
  const catalog = catalogFixture();
  const entry = catalog.entries[0]!;
  const blocked = {
    status: 'blocked',
    diagnostics: [unavailableDiagnostic]
  } as const satisfies ScenarioCompileResult;
  const blockedEntry: CompiledScenarioCatalogEntry = {
    ...entry,
    runtimeCoverage: {
      status: 'blocked',
      total: 3,
      ready: 2,
      blocked: 1,
      readyRuntimes: ['wc', 'react'],
      blockedRuntimes: ['angular']
    },
    runtimes: { ...entry.runtimes, angular: blocked }
  };
  return {
    ...catalog,
    entries: [blockedEntry],
    summary: {
      ...catalog.summary,
      ready: 0,
      blocked: 1,
      runtimes: {
        ...catalog.summary.runtimes,
        angular: { ready: 0, blocked: 1 }
      }
    }
  };
};

beforeEach(() => {
  document.body.replaceChildren();
});

it('renders an operational catalog with one native canonical anchor per scenario', () => {
  const container = document.createElement('div');
  document.body.append(container);
  const catalog = catalogFixture();

  renderScenarioCatalogScreen(container, catalog);

  expect(getByRole(container, 'heading', { level: 1 }).textContent).toBe(
    'Cenários de integração'
  );
  const links = container.querySelectorAll<HTMLAnchorElement>(
    '.koba-scenario-card'
  );
  expect(links).toHaveLength(catalog.entries.length);
  expect(links[0]?.getAttribute('href')).toBe(
    '/scenarios/card-action-smoke?runtime=wc'
  );
  expect(links[0]?.getAttribute('aria-label')).toContain('Ação em card');
  expect(links[0]?.querySelectorAll('a, button, input, select, textarea')).toHaveLength(0);
  expect(links[0]?.textContent).toContain('Smoke');
  expect(links[0]?.textContent).toContain('button, card, loading');
  expect(links[0]?.textContent).toContain('3/3 runtimes prontas');
  expect(
    links[0]?.querySelector('[data-coverage-status="ready"]')
  ).toBeTruthy();
  expect(links[0]?.closest('ul')?.getAttribute('role')).toBe('list');
  expect(container.textContent).toContain(
    'sem duplicar a documentação do Storybook'
  );
});

it('renders a non-live empty catalog without inventing cards', () => {
  const container = document.createElement('div');
  document.body.append(container);
  const catalog = compileScenarioCatalog([], manifest);

  renderScenarioCatalogScreen(container, catalog);

  expect(container.querySelectorAll('.koba-scenario-card')).toHaveLength(0);
  expect(getByRole(container, 'heading', { name: 'Nenhum cenário disponível' })).toBeTruthy();
  expect(container.querySelector('[aria-live],[role="status"]')).toBeNull();
});

it('falha fechado com orientação quando o manifesto do artefato está indisponível', () => {
  const container = document.createElement('div');
  document.body.append(container);

  renderScenarioCatalogScreen(container, createUnavailableScenarioCatalog());

  expect(
    getByRole(container, 'heading', {
      name: 'Catálogo de cenários indisponível'
    })
  ).toBeTruthy();
  expect(container.textContent).toContain(
    'peça ao dev responsável para verificar a preparação do ambiente'
  );
  expect(container.querySelectorAll('.koba-scenario-card')).toHaveLength(0);
});

it('keeps canvas, heading, mount and status stable across running and ready', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const catalog = catalogFixture();
  const entry = catalog.entries[0]!;
  const screen = renderScenarioDetailScreen(container, {
    catalog,
    entry,
    runtime: 'react'
  });
  const status = container.querySelector<HTMLElement>('#koba-scenario-status')!;
  const technicalDetails = container.querySelector<HTMLDetailsElement>(
    '[data-scenario-technical-details]'
  )!;
  const marker = document.createElement('span');
  screen.mountPoint.append(marker);

  expect(container.querySelectorAll('h1')).toHaveLength(1);
  expect(container.querySelector('.koba-scenario-detail__header .koba-scenario-screen__eyebrow')).toBeNull();
  expect(screen.canvasTitle.textContent).toBe('Área de validação');
  expect(screen.canvas.getAttribute('aria-busy')).toBe('true');
  expect(status.closest('[role="group"]')?.getAttribute('aria-label')).toBe(
    'Execução do cenário'
  );
  expect(status.compareDocumentPosition(screen.canvas) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.canvas.contains(status)).toBe(false);
  expect(status.textContent).toBe('Carregando cenário em React…');
  expect(screen.canvas.textContent).not.toContain('Carregando cenário em React…');
  expect(technicalDetails.open).toBe(false);
  expect(technicalDetails.querySelector('summary')?.textContent).toBe(
    'Detalhes técnicos · 3 componentes · 4 instâncias'
  );
  expect(technicalDetails.querySelectorAll('.koba-scenario-metadata__item')).toHaveLength(4);
  expect(technicalDetails.querySelector('[data-scenario-metadata="runtime"]')).toBeNull();
  expect(technicalDetails.querySelector('[data-scenario-metadata="readiness"]')).toBeNull();
  expect(screen.canvas.compareDocumentPosition(technicalDetails) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  const originalCanvas = screen.canvas;
  const originalTitle = screen.canvasTitle;
  const originalMount = screen.mountPoint;
  const mutations: MutationRecord[] = [];
  const observer = new MutationObserver((records) => mutations.push(...records));
  observer.observe(status, { childList: true, characterData: true, subtree: true });

  screen.setState(readyScenarioState());
  await Promise.resolve();

  expect(screen.canvas).toBe(originalCanvas);
  expect(screen.canvasTitle).toBe(originalTitle);
  expect(screen.mountPoint).toBe(originalMount);
  expect(marker.isConnected).toBe(true);
  expect(screen.canvas.getAttribute('aria-busy')).toBe('false');
  expect(status.textContent).toBe('Pronto para validar em React.');
  expect(mutations.length).toBeGreaterThan(0);
  mutations.length = 0;

  screen.setState(readyScenarioState());
  await Promise.resolve();

  expect(mutations).toHaveLength(0);
  observer.disconnect();
});

it.each([
  {
    uniqueComponentCount: 1,
    componentInstanceCount: 1,
    expected: 'Detalhes técnicos · 1 componente · 1 instância'
  },
  {
    uniqueComponentCount: 0,
    componentInstanceCount: 2,
    expected: 'Detalhes técnicos · 0 componentes · 2 instâncias'
  }
])(
  'pluralizes technical coverage for $uniqueComponentCount/$componentInstanceCount',
  ({ uniqueComponentCount, componentInstanceCount, expected }) => {
    const container = document.createElement('div');
    document.body.append(container);
    const catalog = catalogFixture();
    const baseEntry = catalog.entries[0]!;
    const entry: CompiledScenarioCatalogEntry = {
      ...baseEntry,
      componentCoverage: {
        uniqueComponentKeys:
          uniqueComponentCount === 0 ? [] : ['button'],
        uniqueComponentCount,
        componentInstanceCount
      }
    };

    renderScenarioDetailScreen(container, {
      catalog,
      entry,
      runtime: 'wc'
    });

    expect(
      container.querySelector('[data-scenario-technical-details] > summary')
        ?.textContent
    ).toBe(expected);
  }
);

it('uses a native labelled runtime select and leaves event disposal order to its controller', () => {
  const container = document.createElement('div');
  document.body.append(container);
  const catalog = catalogFixture();
  const onRuntimeChange = vi.fn();
  const screen = renderScenarioDetailScreen(container, {
    catalog,
    entry: catalog.entries[0]!,
    runtime: 'wc',
    onRuntimeChange
  });
  const select = getByLabelText(container, 'Runtime em execução') as HTMLSelectElement;
  screen.appendEvent({
    event: 'tgrClick',
    nodeId: 'continue-action',
    componentKey: 'button',
    detail: { value: true }
  });

  select.value = 'angular';
  fireEvent.change(select);

  expect(onRuntimeChange).toHaveBeenCalledWith(
    'angular',
    expect.objectContaining({
      event: expect.any(Event),
      origin: select
    })
  );
  expect(select.getAttribute('aria-invalid')).toBeNull();
  expect(container.querySelectorAll('[data-scenario-event-stream] > li')).toHaveLength(1);
  screen.clearEvents();
  expect(container.querySelectorAll('[data-scenario-event-stream] > li')).toHaveLength(0);
  expect([...select.options].every((option) => !option.disabled)).toBe(true);
});

it('updates runtime evidence in place without replacing stable shell nodes', () => {
  const container = document.createElement('div');
  document.body.append(container);
  const catalog = catalogWithBlockedAngular();
  const entry = catalog.entries[0]!;
  const screen = renderScenarioDetailScreen(container, {
    catalog,
    entry,
    runtime: 'wc',
    initialState: readyScenarioState(),
    onRuntimeChange: vi.fn()
  });
  const select = getByLabelText(
    container,
    'Runtime em execução'
  ) as HTMLSelectElement;
  const status = container.querySelector<HTMLElement>(
    '#koba-scenario-status'
  )!;
  const originalSelect = select;
  const originalCanvas = screen.canvas;
  const originalTitle = screen.canvasTitle;
  const originalStatus = status;
  const originalFocusTargets = screen.focusTargets;
  const technicalDetails = container.querySelector<HTMLDetailsElement>(
    '[data-scenario-technical-details]'
  )!;
  const technicalSummary = technicalDetails.querySelector<HTMLElement>('summary')!;
  technicalDetails.open = true;
  technicalSummary.focus();

  screen.setRuntime('angular');

  expect(getByLabelText(container, 'Runtime em execução')).toBe(originalSelect);
  expect(screen.canvas).toBe(originalCanvas);
  expect(screen.canvasTitle).toBe(originalTitle);
  expect(container.querySelector('#koba-scenario-status')).toBe(originalStatus);
  expect(screen.focusTargets).toBe(originalFocusTargets);
  expect(screen.focusTargets.runtimeSelect).toBe(originalSelect);
  expect(screen.focusTargets.canvasTitle).toBe(originalTitle);
  expect(document.activeElement).toBe(technicalSummary);
  expect(technicalDetails.open).toBe(true);
  expect(select.value).toBe('angular');
  expect(select.selectedOptions[0]?.disabled).toBe(true);
  expect(screen.root.dataset.scenarioRuntime).toBe('angular');
  expect(container.querySelector('[data-scenario-metadata="runtime"]')).toBeNull();
  expect(screen.canvasTitle.textContent).toBe('Área de validação');
  expect(screen.canvas.getAttribute('aria-busy')).toBe('false');
  expect(status.textContent).toBe('Execução bloqueada em Angular.');
  expect(container.querySelector('[data-scenario-metadata="readiness"]')).toBeNull();
  expect(container.textContent).toContain('Card is unavailable in Angular.');
});

it('keeps an unavailable deep-linked runtime selected and renders static diagnostics', () => {
  const container = document.createElement('div');
  document.body.append(container);
  const catalog = catalogWithBlockedAngular();
  const entry = catalog.entries[0]!;

  renderScenarioCatalogScreen(container, catalog);
  expect(
    container.querySelector('[data-coverage-status="blocked"]')
  ).toBeTruthy();

  const screen = renderScenarioDetailScreen(container, {
    catalog,
    entry,
    runtime: 'angular',
    initialState: readyScenarioState()
  });
  const select = getByLabelText(container, 'Runtime em execução') as HTMLSelectElement;
  const selected = select.selectedOptions[0]!;
  const panel = container.querySelector<HTMLElement>(
    '[data-scenario-state-panel]'
  )!;

  expect(select.value).toBe('angular');
  expect(selected.disabled).toBe(true);
  expect(selected.textContent).toContain('indisponível');
  expect(select.getAttribute('aria-invalid')).toBeNull();
  expect(screen.canvas.getAttribute('aria-busy')).toBe('false');
  expect(container.querySelector('#koba-scenario-status')?.textContent).toBe(
    'Execução bloqueada em Angular.'
  );
  expect(panel.textContent).toContain('Card is unavailable in Angular.');
  expect(panel.textContent).toContain(
    'UNAVAILABLE_RUNTIME · root.children[0].componentKey'
  );
  expect(panel.querySelector('ul')?.getAttribute('role')).toBe('list');
  expect(panel.querySelector('[aria-live],[role="status"]')).toBeNull();
  expect(queryByRole(panel, 'button', { name: 'Tentar novamente' })).toBeNull();
});

it('keeps retry connected and leaves settlement focus to the future coordinator', () => {
  const container = document.createElement('div');
  document.body.append(container);
  const catalog = catalogFixture();
  const onRetry = vi.fn();
  const failed = failedScenarioState({
    code: 'RENDERER_FAILURE',
    message: '<button autofocus id="injected">unsafe</button>'
  });
  const screen = renderScenarioDetailScreen(container, {
    catalog,
    entry: catalog.entries[0]!,
    runtime: 'react',
    initialState: failed,
    onRetry
  });
  const retry = getByRole(container, 'button', {
    name: 'Tentar novamente'
  }) as HTMLButtonElement;
  const originalCanvas = screen.canvas;
  const hiddenObserver = new MutationObserver(() => undefined);
  hiddenObserver.observe(retry, { attributes: true, attributeFilter: ['hidden'] });
  expect(container.querySelector('#injected')).toBeNull();
  expect(container.textContent).toContain(
    '<button autofocus id="injected">unsafe</button>'
  );
  expect(retry.closest('[aria-live],[role="status"]')).toBeNull();
  retry.focus();

  fireEvent.click(retry);

  expect(onRetry).toHaveBeenCalledOnce();
  expect(retry.isConnected).toBe(true);
  expect(document.activeElement).toBe(retry);
  expect(retry.getAttribute('aria-disabled')).toBe('true');
  expect(hiddenObserver.takeRecords()).toHaveLength(0);
  expect(container.querySelector('#koba-scenario-status')?.textContent).toBe(
    'Tentando executar novamente em React…'
  );

  screen.setState(failed);
  expect(document.activeElement).toBe(retry);
  expect(retry.getAttribute('aria-disabled')).toBeNull();
  expect(hiddenObserver.takeRecords()).toHaveLength(0);
  fireEvent.click(retry);
  screen.setState(readyScenarioState());

  expect(screen.canvas).toBe(originalCanvas);
  expect(document.activeElement).not.toBe(screen.canvasTitle);
  expect(retry.hidden).toBe(true);
  expect(hiddenObserver.takeRecords()).toHaveLength(1);
  hiddenObserver.disconnect();
});

it('does not expose actions that lack a controller', () => {
  const container = document.createElement('div');
  document.body.append(container);
  const catalog = catalogFixture();
  const screen = renderScenarioDetailScreen(container, {
    catalog,
    entry: catalog.entries[0]!,
    runtime: 'wc',
    initialState: failedScenarioState({
      code: 'RENDERER_FAILURE',
      message: 'Falha controlada.'
    })
  });
  const select = getByLabelText(
    container,
    'Runtime em execução'
  ) as HTMLSelectElement;

  expect(select.disabled).toBe(true);
  expect(queryByRole(container, 'button', { name: 'Tentar novamente' })).toBeNull();
  expect(screen.canvas.getAttribute('aria-busy')).toBe('false');
});

it('renders an unknown key as inert text with one h1 and a settled canvas', () => {
  const container = document.createElement('div');
  document.body.append(container);

  const screen = renderUnknownScenarioScreen(
    container,
    '<button autofocus id="unknown-injected">x</button>'
  );

  expect(container.querySelectorAll('h1')).toHaveLength(1);
  expect(screen.pageTitle).toBe(container.querySelector('h1'));
  expect(screen.pageTitle.tabIndex).toBe(-1);
  expect(container.querySelector('#unknown-injected')).toBeNull();
  expect(container.textContent).toContain(
    '<button autofocus id="unknown-injected">x</button>'
  );
  const canvas = container.querySelector<HTMLElement>(
    '.koba-scenario-canvas'
  )!;
  const status = container.querySelector<HTMLElement>('#koba-scenario-status')!;
  expect(canvas.getAttribute('aria-busy')).toBe('false');
  expect(canvas.nextElementSibling).toBe(status);
  expect(status.textContent).toBe('');
  expect(status.getAttribute('role')).toBe('status');
  expect(status.getAttribute('aria-live')).toBe('polite');
  expect(status.getAttribute('aria-atomic')).toBe('true');
  expect(
    canvas.querySelector('[data-scenario-panel-state="blocked"] [aria-live], [data-scenario-panel-state="blocked"] [role="status"]')
  ).toBeNull();
});

it('renderiza indisponibilidade do manifesto sem chamar o cenário de desconhecido', () => {
  const container = document.createElement('div');
  document.body.append(container);

  const screen = renderManifestUnavailableScenarioScreen(container);

  expect(screen.root.dataset.scenarioManifestUnavailable).toBe('');
  expect(screen.root.dataset.scenarioUnknown).toBeUndefined();
  expect(screen.pageTitle.textContent).toBe('Cenários indisponíveis');
  expect(container.textContent).toContain('manifesto do artefato');
  expect(container.textContent).not.toContain('Cenário não encontrado');
  expect(screen.status.getAttribute('role')).toBe('status');
  expect(screen.status.textContent).toBe('');
});

it('disposes handlers and removes only the mounted detail screen', () => {
  const container = document.createElement('div');
  const sibling = document.createElement('div');
  document.body.append(container, sibling);
  const catalog = catalogFixture();
  const onRuntimeChange = vi.fn();
  const screen = renderScenarioDetailScreen(container, {
    catalog,
    entry: catalog.entries[0]!,
    runtime: 'wc',
    onRuntimeChange
  });
  const select = getByLabelText(container, 'Runtime em execução') as HTMLSelectElement;

  screen.dispose();
  select.value = 'react';
  fireEvent.change(select);
  screen.setState(runningScenarioState('switch'));

  expect(onRuntimeChange).not.toHaveBeenCalled();
  expect(screen.root.isConnected).toBe(false);
  expect(sibling.isConnected).toBe(true);
});
