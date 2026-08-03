import {
  KOBA_RUNTIMES,
  type KobaRuntime,
  type ScenarioDiagnostic
} from '@koba/contract';
import type {
  CompiledScenarioCatalog,
  CompiledScenarioCatalogEntry
} from './scenarioCatalog';
import { MANIFEST_UNAVAILABLE_SCENARIO_ARTIFACT_ID } from './scenarioCatalog';
import {
  createScenarioEventInspector,
  type ScenarioInspectorEvent
} from './scenarioEventInspector';
import {
  SCENARIO_RUNTIME_LABELS,
  blockedScenarioState,
  copyScenarioShellState,
  runningScenarioState,
  scenarioStatusText,
  type ScenarioShellState
} from './scenarioShellState';

export interface ScenarioScreenHandlers {
  readonly onRuntimeChange?: (
    runtime: KobaRuntime,
    activation: {
      readonly event: Event;
      readonly origin: HTMLSelectElement;
    }
  ) => void;
  readonly onRetry?: (activation: {
    readonly event: MouseEvent;
    readonly origin: HTMLButtonElement;
  }) => void;
}

export interface RenderScenarioDetailOptions extends ScenarioScreenHandlers {
  readonly catalog: CompiledScenarioCatalog;
  readonly entry: CompiledScenarioCatalogEntry;
  readonly runtime: KobaRuntime;
  readonly initialState?: ScenarioShellState;
}

export interface MountedScenarioDetail {
  readonly root: HTMLElement;
  readonly canvas: HTMLElement;
  readonly canvasTitle: HTMLHeadingElement;
  readonly mountPoint: HTMLElement;
  readonly focusTargets: {
    readonly pageTitle: HTMLHeadingElement;
    readonly runtimeSelect: HTMLSelectElement;
    readonly canvasTitle: HTMLHeadingElement;
    readonly retryButton: HTMLButtonElement;
    readonly inspectorTitle: HTMLHeadingElement;
  };
  setRuntime(
    runtime: KobaRuntime,
    state?: ScenarioShellState
  ): void;
  setState(state: ScenarioShellState): void;
  appendEvent(event: ScenarioInspectorEvent): void;
  clearEvents(): void;
  dispose(): void;
}

export interface MountedUnknownScenario {
  readonly root: HTMLElement;
  readonly pageTitle: HTMLHeadingElement;
  readonly canvas: HTMLElement;
  readonly status: HTMLParagraphElement;
}

const element = <K extends keyof HTMLElementTagNameMap>(
  ownerDocument: Document,
  tag: K,
  className?: string,
  text?: string
): HTMLElementTagNameMap[K] => {
  const node = ownerDocument.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
};

const createBackLink = (
  ownerDocument: Document,
  label = 'Todos os cenários'
): HTMLAnchorElement => {
  const link = element(
    ownerDocument,
    'a',
    'koba-scenario-screen__back',
    `← ${label}`
  );
  link.href = '/scenarios';
  link.dataset.kobaNav = '';
  return link;
};

const appendDefinition = (
  ownerDocument: Document,
  list: HTMLDListElement,
  term: string,
  value: string,
  key: string
): HTMLDivElement => {
  const group = element(
    ownerDocument,
    'div',
    'koba-scenario-metadata__item'
  );
  group.dataset.scenarioMetadata = key;
  const title = element(ownerDocument, 'dt', undefined, term);
  const description = element(ownerDocument, 'dd', undefined, value);
  group.append(title, description);
  list.append(group);
  return group;
};

const formatQuantity = (
  count: number,
  singular: string,
  plural: string
): string => `${count} ${count === 1 ? singular : plural}`;

const componentCoverageText = (
  entry: CompiledScenarioCatalogEntry
): string =>
  `${formatQuantity(entry.componentCoverage.uniqueComponentCount, 'componente', 'componentes')} · ${formatQuantity(entry.componentCoverage.componentInstanceCount, 'instância', 'instâncias')}`;

const runtimeCoverageText = (entry: CompiledScenarioCatalogEntry): string => {
  const ready = entry.runtimeCoverage.readyRuntimes.map(
    (runtime) => SCENARIO_RUNTIME_LABELS[runtime]
  );
  if (ready.length === 0) {
    return 'Nenhuma runtime pronta';
  }
  return `${ready.length}/3 runtimes prontas · ${ready.join(' · ')}`;
};

const scenarioHref = (key: string): string =>
  `/scenarios/${encodeURIComponent(key)}?runtime=wc`;

const createCatalogCard = (
  ownerDocument: Document,
  entry: CompiledScenarioCatalogEntry
): HTMLLIElement => {
  const item = element(ownerDocument, 'li', 'koba-scenario-catalog__item');
  const link = element(ownerDocument, 'a', 'koba-scenario-card');
  link.href = scenarioHref(entry.key);
  link.dataset.kobaNav = '';
  link.setAttribute(
    'aria-label',
    `${entry.name}: abrir cenário em Web Component`
  );
  const identity = element(
    ownerDocument,
    'span',
    'koba-scenario-card__identity'
  );
  identity.append(
    element(ownerDocument, 'span', 'koba-scenario-card__category', entry.category),
    element(ownerDocument, 'code', 'koba-scenario-card__key', entry.key)
  );
  const name = element(
    ownerDocument,
    'h2',
    'koba-scenario-card__name',
    entry.name
  );
  const description = element(
    ownerDocument,
    'p',
    'koba-scenario-card__description',
    entry.description
  );
  const evidence = element(
    ownerDocument,
    'span',
    'koba-scenario-card__evidence'
  );
  const coverage = element(
    ownerDocument,
    'span',
    'koba-scenario-card__coverage',
    runtimeCoverageText(entry)
  );
  coverage.dataset.coverageStatus = entry.runtimeCoverage.status;
  evidence.append(
    element(
      ownerDocument,
      'span',
      'koba-scenario-card__components',
      componentCoverageText(entry)
    ),
    element(
      ownerDocument,
      'span',
      'koba-scenario-card__component-list',
      entry.componentCoverage.uniqueComponentKeys.join(', ')
    ),
    coverage
  );
  const action = element(
    ownerDocument,
    'span',
    'koba-scenario-card__action',
    'Executar cenário →'
  );
  link.append(identity, name, description, evidence, action);
  item.append(link);
  return item;
};

export const renderScenarioCatalogScreen = (
  container: HTMLElement,
  catalog: CompiledScenarioCatalog
): void => {
  const ownerDocument = container.ownerDocument;
  const root = element(
    ownerDocument,
    'section',
    'koba-scenario-screen koba-scenario-catalog'
  );
  root.dataset.scenarioCatalog = '';
  const header = element(
    ownerDocument,
    'header',
    'koba-scenario-screen__header'
  );
  header.append(
    element(
      ownerDocument,
      'p',
      'koba-scenario-screen__eyebrow',
      'Bancada de validação'
    ),
    element(
      ownerDocument,
      'h1',
      'koba-scenario-screen__title',
      'Cenários de integração'
    ),
    element(
      ownerDocument,
      'p',
      'koba-scenario-screen__description',
      'Execute composições reproduzíveis nos consumidores reais do Tangerina e registre evidências sem duplicar a documentação do Storybook.'
    )
  );
  const summary = element(
    ownerDocument,
    'dl',
    'koba-scenario-catalog__summary'
  );
  summary.setAttribute('aria-label', 'Resumo dos cenários');
  appendDefinition(
    ownerDocument,
    summary,
    'Cenários',
    String(catalog.summary.total),
    'total'
  );
  appendDefinition(
    ownerDocument,
    summary,
    'Prontos nas três runtimes',
    String(catalog.summary.ready),
    'ready'
  );
  appendDefinition(
    ownerDocument,
    summary,
    'Com bloqueio',
    String(catalog.summary.blocked),
    'blocked'
  );
  root.append(header, summary);
  if (catalog.entries.length === 0) {
    const manifestUnavailable =
      catalog.artifact.id === MANIFEST_UNAVAILABLE_SCENARIO_ARTIFACT_ID;
    const empty = element(
      ownerDocument,
      'section',
      'koba-scenario-catalog__empty'
    );
    empty.append(
      element(
        ownerDocument,
        'h2',
        undefined,
        manifestUnavailable
          ? 'Catálogo de cenários indisponível'
          : 'Nenhum cenário disponível'
      ),
      element(
        ownerDocument,
        'p',
        undefined,
        manifestUnavailable
          ? 'O manifesto do artefato não pôde ser carregado. Recarregue o Koba ou peça ao dev responsável para verificar a preparação do ambiente.'
          : 'O Koba ainda não possui uma composição de validação para este artefato.'
      )
    );
    root.append(empty);
  } else {
    const list = element(
      ownerDocument,
      'ul',
      'koba-scenario-catalog__grid'
    );
    list.setAttribute('role', 'list');
    list.append(
      ...catalog.entries.map((entry) => createCatalogCard(ownerDocument, entry))
    );
    root.append(list);
  }
  container.replaceChildren(root);
};

const renderDiagnostics = (
  ownerDocument: Document,
  list: HTMLUListElement,
  diagnostics: readonly ScenarioDiagnostic[]
): void => {
  list.replaceChildren(
    ...diagnostics.map((diagnostic) => {
      const item = element(ownerDocument, 'li', 'koba-scenario-diagnostic');
      const message = element(
        ownerDocument,
        'span',
        'koba-scenario-diagnostic__message',
        diagnostic.message
      );
      const technical = element(
        ownerDocument,
        'code',
        'koba-scenario-diagnostic__technical',
        `${diagnostic.code} · ${diagnostic.path}`
      );
      const context = [diagnostic.componentKey, diagnostic.nodeId]
        .filter((value): value is string => value !== undefined)
        .join(' · ');
      item.append(message, technical);
      if (context) {
        item.append(
          element(
            ownerDocument,
            'span',
            'koba-scenario-diagnostic__context',
            context
          )
        );
      }
      return item;
    })
  );
  list.setAttribute('role', 'list');
};

const isRuntime = (value: string): value is KobaRuntime =>
  KOBA_RUNTIMES.some((runtime) => runtime === value);

export const renderScenarioDetailScreen = (
  container: HTMLElement,
  options: RenderScenarioDetailOptions
): MountedScenarioDetail => {
  const { catalog, entry, onRuntimeChange, onRetry } = options;
  const ownerDocument = container.ownerDocument;
  let currentRuntime = options.runtime;
  let currentCompileResult = entry.runtimes[currentRuntime];
  const normalizeState = (state: ScenarioShellState): ScenarioShellState =>
    currentCompileResult.status === 'blocked'
      ? blockedScenarioState(currentCompileResult.diagnostics)
      : copyScenarioShellState(state);
  let currentState = normalizeState(
    options.initialState ?? runningScenarioState('mount')
  );
  let disposed = false;

  const root = element(
    ownerDocument,
    'article',
    'koba-scenario-screen koba-scenario-detail'
  );
  root.dataset.scenarioDetail = entry.key;
  root.dataset.scenarioRuntime = currentRuntime;
  const header = element(
    ownerDocument,
    'header',
    'koba-scenario-screen__header koba-scenario-detail__header'
  );
  const pageTitle = element(
    ownerDocument,
    'h1',
    'koba-scenario-screen__title',
    entry.name
  );
  pageTitle.tabIndex = -1;
  header.append(
    createBackLink(ownerDocument),
    pageTitle,
    element(
      ownerDocument,
      'p',
      'koba-scenario-screen__description',
      entry.description
    )
  );

  const metadata = element(
    ownerDocument,
    'dl',
    'koba-scenario-metadata'
  );
  metadata.setAttribute('aria-label', 'Metadados da execução');
  appendDefinition(
    ownerDocument,
    metadata,
    'Schema',
    `v${entry.definition.schemaVersion}`,
    'schema'
  );
  appendDefinition(
    ownerDocument,
    metadata,
    'Componentes',
    formatQuantity(
      entry.componentCoverage.uniqueComponentCount,
      'único',
      'únicos'
    ),
    'components'
  );
  appendDefinition(
    ownerDocument,
    metadata,
    'Instâncias',
    String(entry.componentCoverage.componentInstanceCount),
    'instances'
  );
  appendDefinition(
    ownerDocument,
    metadata,
    'Artefato',
    `${catalog.artifact.label} · ${catalog.artifact.id}`,
    'artifact'
  );
  const runtimeField = element(
    ownerDocument,
    'div',
    'koba-scenario-runtime-field'
  );
  const runtimeLabel = element(
    ownerDocument,
    'label',
    'koba-scenario-runtime-field__label',
    'Runtime em execução'
  );
  runtimeLabel.htmlFor = 'koba-scenario-runtime';
  const runtimeSelect = element(
    ownerDocument,
    'select',
    'koba-scenario-runtime-field__select'
  );
  runtimeSelect.id = 'koba-scenario-runtime';
  runtimeSelect.name = 'runtime';
  runtimeSelect.disabled = onRuntimeChange === undefined;
  runtimeSelect.setAttribute('aria-describedby', 'koba-scenario-runtime-help');
  KOBA_RUNTIMES.forEach((optionRuntime) => {
    const result = entry.runtimes[optionRuntime];
    const option = element(ownerDocument, 'option');
    option.value = optionRuntime;
    option.textContent = `${SCENARIO_RUNTIME_LABELS[optionRuntime]}${
      result.status === 'blocked' ? ' — indisponível' : ''
    }`;
    option.disabled = result.status === 'blocked';
    option.selected = optionRuntime === currentRuntime;
    runtimeSelect.append(option);
  });
  const runtimeHelp = element(
    ownerDocument,
    'p',
    'koba-scenario-runtime-field__help',
    'Apenas uma runtime é executada por vez. Quando a URL aponta para uma opção indisponível, seus diagnósticos permanecem visíveis.'
  );
  runtimeHelp.id = 'koba-scenario-runtime-help';
  runtimeField.append(runtimeLabel, runtimeSelect);

  const status = element(
    ownerDocument,
    'p',
    'koba-scenario-execution__status'
  );
  status.id = 'koba-scenario-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.setAttribute('aria-atomic', 'true');
  const executionBar = element(
    ownerDocument,
    'div',
    'koba-scenario-execution-bar'
  );
  executionBar.setAttribute('role', 'group');
  executionBar.setAttribute('aria-label', 'Execução do cenário');
  executionBar.append(runtimeField, status);

  const execution = element(
    ownerDocument,
    'div',
    'koba-scenario-execution'
  );
  const canvas = element(
    ownerDocument,
    'section',
    'koba-scenario-canvas'
  );
  canvas.setAttribute('aria-labelledby', 'koba-scenario-canvas-title');
  const canvasTitle = element(
    ownerDocument,
    'h2',
    'koba-scenario-canvas__title',
    'Área de validação'
  );
  canvasTitle.id = 'koba-scenario-canvas-title';
  canvasTitle.tabIndex = -1;
  const mountPoint = element(
    ownerDocument,
    'div',
    'koba-scenario-mount'
  );
  mountPoint.dataset.kobaScenarioMount = '';
  const statePanel = element(
    ownerDocument,
    'section',
    'koba-scenario-state-panel'
  );
  statePanel.dataset.scenarioStatePanel = '';
  const stateTitle = element(
    ownerDocument,
    'h3',
    'koba-scenario-state-panel__title'
  );
  const stateMessage = element(
    ownerDocument,
    'p',
    'koba-scenario-state-panel__message'
  );
  const diagnosticList = element(
    ownerDocument,
    'ul',
    'koba-scenario-state-panel__diagnostics'
  );
  const retryButton = element(
    ownerDocument,
    'button',
    'koba-scenario-state-panel__retry',
    'Tentar novamente'
  );
  retryButton.type = 'button';
  retryButton.hidden = true;
  statePanel.append(stateTitle, stateMessage, diagnosticList, retryButton);
  canvas.append(canvasTitle, mountPoint, statePanel);
  const technicalDetails = element(
    ownerDocument,
    'details',
    'koba-scenario-technical'
  );
  technicalDetails.dataset.scenarioTechnicalDetails = '';
  const technicalSummary = element(
    ownerDocument,
    'summary',
    'koba-scenario-technical__summary',
    `Detalhes técnicos · ${componentCoverageText(entry)}`
  );
  const technicalBody = element(
    ownerDocument,
    'div',
    'koba-scenario-technical__body'
  );
  technicalBody.append(metadata, runtimeHelp);
  technicalDetails.append(technicalSummary, technicalBody);
  execution.append(canvas);
  const inspector = createScenarioEventInspector(ownerDocument);
  const evidence = element(
    ownerDocument,
    'div',
    'koba-scenario-evidence'
  );
  evidence.append(inspector.root, technicalDetails);
  root.append(header, executionBar, execution, evidence);
  container.replaceChildren(root);

  const setRetryState = (visible: boolean, disabled = false): void => {
    const hidden = !visible;
    if (retryButton.hidden !== hidden) {
      retryButton.hidden = hidden;
    }
    if (disabled) {
      if (retryButton.getAttribute('aria-disabled') !== 'true') {
        retryButton.setAttribute('aria-disabled', 'true');
      }
    } else if (retryButton.hasAttribute('aria-disabled')) {
      retryButton.removeAttribute('aria-disabled');
    }
  };

  const renderState = (state: ScenarioShellState): void => {
    currentState = normalizeState(state);
    root.dataset.scenarioState = currentState.status;
    canvas.dataset.scenarioState = currentState.status;
    canvas.setAttribute(
      'aria-busy',
      String(currentState.status === 'running')
    );
    const nextStatus = scenarioStatusText(currentState, currentRuntime);
    if (status.textContent !== nextStatus) {
      status.textContent = nextStatus;
    }
    statePanel.hidden = false;
    diagnosticList.replaceChildren();
    stateMessage.textContent = '';

    if (currentState.status === 'running') {
      if (currentState.operation === 'retry') {
        statePanel.hidden = false;
        statePanel.dataset.scenarioPanelState = 'running';
        stateTitle.textContent = scenarioStatusText(currentState, currentRuntime);
        stateMessage.textContent =
          'O último resultado permanece disponível até a nova execução terminar.';
        setRetryState(true, true);
      } else {
        statePanel.hidden = true;
        delete statePanel.dataset.scenarioPanelState;
        setRetryState(false);
      }
    } else if (currentState.status === 'ready') {
      setRetryState(false);
      if (currentState.diagnostics.length === 0) {
        statePanel.hidden = true;
        delete statePanel.dataset.scenarioPanelState;
      } else {
        statePanel.dataset.scenarioPanelState = 'ready';
        stateTitle.textContent = 'Avisos da execução';
        stateMessage.textContent =
          'O cenário foi executado, mas há observações para a validação.';
        renderDiagnostics(ownerDocument, diagnosticList, currentState.diagnostics);
      }
    } else if (currentState.status === 'blocked') {
      setRetryState(false);
      statePanel.dataset.scenarioPanelState = 'blocked';
      stateTitle.textContent = 'Execução bloqueada';
      stateMessage.textContent =
        'Esta runtime não possui um plano seguro para o artefato atual.';
      renderDiagnostics(ownerDocument, diagnosticList, currentState.diagnostics);
    } else {
      statePanel.dataset.scenarioPanelState = 'error';
      stateTitle.textContent = 'Falha ao executar o cenário';
      stateMessage.textContent = currentState.error.message;
      renderDiagnostics(ownerDocument, diagnosticList, currentState.diagnostics);
      setRetryState(onRetry !== undefined);
    }
  };

  const setRuntime = (
    nextRuntime: KobaRuntime,
    state: ScenarioShellState = runningScenarioState('switch')
  ): void => {
    currentRuntime = nextRuntime;
    currentCompileResult = entry.runtimes[currentRuntime];
    root.dataset.scenarioRuntime = currentRuntime;
    runtimeSelect.value = currentRuntime;
    renderState(state);
  };

  const onRuntimeSelect = (event: Event): void => {
    if (!isRuntime(runtimeSelect.value)) {
      return;
    }
    if (!onRuntimeChange) {
      runtimeSelect.value = currentRuntime;
      return;
    }
    onRuntimeChange(runtimeSelect.value, { event, origin: runtimeSelect });
  };
  const onRetryClick = (event: MouseEvent): void => {
    if (
      !onRetry ||
      currentState.status !== 'error' ||
      retryButton.getAttribute('aria-disabled') === 'true'
    ) {
      return;
    }
    const failedState = currentState;
    renderState(runningScenarioState('retry'));
    try {
      onRetry({ event, origin: retryButton });
    } catch {
      renderState(failedState);
      retryButton.focus();
    }
  };
  runtimeSelect.addEventListener('change', onRuntimeSelect);
  retryButton.addEventListener('click', onRetryClick);
  renderState(currentState);

  return {
    root,
    canvas,
    canvasTitle,
    mountPoint,
    focusTargets: Object.freeze({
      pageTitle,
      runtimeSelect,
      canvasTitle,
      retryButton,
      inspectorTitle: inspector.heading
    }),
    setRuntime: (runtime, state) => {
      if (!disposed) {
        setRuntime(runtime, state);
      }
    },
    setState: (state) => {
      if (!disposed) {
        renderState(state);
      }
    },
    appendEvent: (event) => inspector.append(event),
    clearEvents: () => inspector.clear(),
    dispose: () => {
      if (disposed) {
        return;
      }
      disposed = true;
      runtimeSelect.removeEventListener('change', onRuntimeSelect);
      retryButton.removeEventListener('click', onRetryClick);
      inspector.dispose();
      root.remove();
    }
  };
};

export const renderUnknownScenarioScreen = (
  container: HTMLElement,
  scenarioKey: string
): MountedUnknownScenario => {
  const ownerDocument = container.ownerDocument;
  const root = element(
    ownerDocument,
    'article',
    'koba-scenario-screen koba-scenario-detail koba-scenario-detail--unknown'
  );
  root.dataset.scenarioUnknown = '';
  const header = element(
    ownerDocument,
    'header',
    'koba-scenario-screen__header koba-scenario-detail__header'
  );
  const pageTitle = element(
    ownerDocument,
    'h1',
    'koba-scenario-screen__title',
    'Cenário não encontrado'
  );
  pageTitle.tabIndex = -1;
  header.append(
    createBackLink(ownerDocument),
    element(
      ownerDocument,
      'p',
      'koba-scenario-screen__eyebrow',
      'Bancada de validação'
    ),
    pageTitle
  );
  const requested = element(
    ownerDocument,
    'p',
    'koba-scenario-screen__description'
  );
  requested.append('Não existe um cenário com a chave ', element(ownerDocument, 'code', undefined, scenarioKey), '.');
  header.append(requested);
  const execution = element(
    ownerDocument,
    'div',
    'koba-scenario-execution'
  );
  const canvas = element(
    ownerDocument,
    'section',
    'koba-scenario-canvas'
  );
  canvas.dataset.scenarioState = 'blocked';
  canvas.setAttribute('aria-busy', 'false');
  canvas.setAttribute('aria-labelledby', 'koba-scenario-canvas-title');
  const title = element(
    ownerDocument,
    'h2',
    'koba-scenario-canvas__title',
    'Execução indisponível'
  );
  title.id = 'koba-scenario-canvas-title';
  title.tabIndex = -1;
  const panel = element(
    ownerDocument,
    'section',
    'koba-scenario-state-panel'
  );
  panel.dataset.scenarioPanelState = 'blocked';
  panel.append(
    element(ownerDocument, 'h3', 'koba-scenario-state-panel__title', 'Confira o link do cenário'),
    element(
      ownerDocument,
      'p',
      'koba-scenario-state-panel__message',
      'Volte ao catálogo e escolha uma composição disponível no artefato atual.'
    )
  );
  canvas.append(title, panel);
  const status = element(
    ownerDocument,
    'p',
    'koba-scenario-execution__status'
  );
  status.id = 'koba-scenario-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.setAttribute('aria-atomic', 'true');
  execution.append(canvas, status);
  root.append(header, execution);
  container.replaceChildren(root);
  return Object.freeze({ root, pageTitle, canvas, status });
};

export const renderManifestUnavailableScenarioScreen = (
  container: HTMLElement
): MountedUnknownScenario => {
  const screen = renderUnknownScenarioScreen(
    container,
    'manifesto-indisponivel'
  );
  delete screen.root.dataset.scenarioUnknown;
  screen.root.dataset.scenarioManifestUnavailable = '';
  screen.pageTitle.textContent = 'Cenários indisponíveis';
  const description = screen.root.querySelector<HTMLElement>(
    '.koba-scenario-screen__description'
  );
  if (description) {
    description.textContent =
      'O manifesto do artefato não pôde ser carregado. Nenhuma runtime será iniciada até o catálogo estar disponível.';
  }
  const panelTitle = screen.root.querySelector<HTMLElement>(
    '.koba-scenario-state-panel__title'
  );
  const panelMessage = screen.root.querySelector<HTMLElement>(
    '.koba-scenario-state-panel__message'
  );
  if (panelTitle) {
    panelTitle.textContent = 'Verifique a preparação do Koba';
  }
  if (panelMessage) {
    panelMessage.textContent =
      'Recarregue a página ou peça ao dev responsável para conferir o manifesto antes da validação de QA.';
  }
  return screen;
};
