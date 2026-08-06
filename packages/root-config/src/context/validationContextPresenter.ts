import {
  KOBA_LOCALE_OPTIONS,
  KOBA_RUNTIMES,
  type EnvironmentState,
  type KobaBrand,
  type KobaLocale,
  type KobaRuntime,
  type KobaViewport
} from '@koba/contract';
import type { EnvironmentUiSnapshot } from '../environment/environmentController';
import { environmentSummaryText } from '../environment/environmentBar';
import { projectDsSourcePresentation } from '../status/dsSourceController';
import type { DsSourceUiSnapshot } from '../status/dsSourceTypes';
import type {
  ContextAnnouncement,
  ContextAnnouncementSurface
} from './contextTypes';

interface ValidationContextPresenterOptions {
  readonly source: DsSourceUiSnapshot;
  readonly environment: EnvironmentUiSnapshot;
  readonly onSelectSource: (candidateId: string) => void;
  readonly onApplySource: () => void;
  readonly onRetrySource: () => void;
  readonly onCommitEnvironment: (
    state: EnvironmentState,
    announcement: string
  ) => void;
  readonly onEnvironmentValidationFailure: (message: string) => void;
}

export interface MountedValidationContextPresenter {
  renderSource(snapshot: DsSourceUiSnapshot): void;
  renderEnvironment(snapshot: EnvironmentUiSnapshot): void;
  getAnnouncementSurface(
    surface: 'strip' | 'dialog'
  ): ContextAnnouncementSurface | null;
  handleAnnouncement(
    event: ContextAnnouncement,
    surface: 'strip' | 'dialog'
  ): void;
  setLoading(loading: boolean): void;
  dispose(): void;
}

const SOURCE_KIND_LABELS = {
  local: 'Local',
  published: 'Publicado'
} as const;

const RUNTIME_LABELS: Readonly<Record<KobaRuntime, string>> = {
  wc: 'Web Component',
  react: 'React',
  angular: 'Angular'
};

const createLiveNode = (
  priority: 'polite' | 'assertive',
  className: string
): HTMLParagraphElement => {
  const node = document.createElement('p');
  node.className = `koba-sr-only ${className}`;
  node.setAttribute('role', priority === 'polite' ? 'status' : 'alert');
  node.setAttribute('aria-live', priority);
  node.setAttribute('aria-atomic', 'true');
  node.tabIndex = -1;
  return node;
};

const slidersIcon = (): string => `
  <svg class="koba-context-summary__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d="M4 7h9m4 0h3M4 17h3m4 0h9M13 4v6M7 14v6" />
  </svg>`;

const environmentFieldsMarkup = (): string => `
  <div class="koba-context-page__field-grid">
    <label class="koba-context-field">
      <span class="koba-context-field__label">Marca</span>
      <select name="brand" class="koba-context-field__control">
        <option value="gol">GOL</option>
        <option value="smiles">Smiles</option>
        <option value="clube-smiles">Clube Smiles</option>
      </select>
    </label>
    <label class="koba-context-field">
      <span class="koba-context-field__label">Idioma do componente</span>
      <select name="locale" class="koba-context-field__control" aria-describedby="koba-context-locale-help">
        ${KOBA_LOCALE_OPTIONS.map(
          ({ id, label, language }) =>
            `<option value="${id}" lang="${language}">${label}</option>`
        ).join('')}
      </select>
      <small id="koba-context-locale-help" class="koba-context-field__help" data-context-locale-help></small>
    </label>
    <label class="koba-context-field koba-context-field--wide">
      <span class="koba-context-field__label">Viewport</span>
      <select name="viewport" class="koba-context-field__control">
        <option value="fluid">Janela atual</option>
        <option value="mobile">Mobile · 390 × 844</option>
        <option value="tablet">Tablet · 768 × 1024</option>
        <option value="desktop">Desktop · 1440 × 900</option>
      </select>
    </label>
  </div>
  <fieldset class="koba-context-page__toggles">
    <legend>Aparência de apoio</legend>
    <label class="koba-context-switch">
      <input type="checkbox" name="theme" value="dark">
      <span class="koba-context-switch__track" aria-hidden="true"></span>
      <span>Tema escuro</span>
    </label>
    <label class="koba-context-switch">
      <input type="checkbox" name="grid">
      <span class="koba-context-switch__track" aria-hidden="true"></span>
      <span>Grid</span>
    </label>
  </fieldset>`;

const runtimeFieldsMarkup = (): string => `
  <fieldset class="koba-context-runtimes" data-context-runtime-controls aria-describedby="koba-context-runtime-error">
    <legend class="koba-sr-only">Runtimes participantes</legend>
    <div class="koba-context-runtimes__options">
      ${KOBA_RUNTIMES.map(
        (runtime) => `
          <label class="koba-context-runtime" data-context-runtime="${runtime}">
            <input type="checkbox" name="runtime" value="${runtime}">
            <span class="koba-context-runtime__check" aria-hidden="true">✓</span>
            <span>
              <strong>${RUNTIME_LABELS[runtime]}</strong>
              <small data-runtime-reason>Participa da comparação global</small>
            </span>
          </label>`
      ).join('')}
    </div>
  </fieldset>
  <p id="koba-context-runtime-error" class="koba-context-runtimes__error" data-context-runtime-error hidden></p>
  <p class="koba-context-page__scenario-runtime" data-context-scenario-runtime hidden>
    A runtime é escolhida na própria tela do cenário para manter uma execução por vez.
  </p>`;

const createRoot = (): {
  readonly summary: HTMLElement;
  readonly sourceKind: HTMLElement;
  readonly sourceName: HTMLElement;
  readonly sourceState: HTMLElement;
  readonly summaryNotice: HTMLElement;
  readonly summaryNoticeText: HTMLElement;
  readonly summarySurface: ContextAnnouncementSurface;
  readonly page: HTMLElement;
  readonly pageForm: HTMLFormElement;
  readonly pageSourceKind: HTMLElement;
  readonly pageSourceName: HTMLElement;
  readonly pageBranchRow: HTMLElement;
  readonly pageBranch: HTMLElement;
  readonly pageCommitRow: HTMLElement;
  readonly pageCommit: HTMLElement;
  readonly pageFingerprint: HTMLElement;
  readonly pageSourceStatus: HTMLElement;
  readonly pageSourceRecovery: HTMLElement;
  readonly pageSourceNotice: HTMLElement;
  readonly retry: HTMLButtonElement;
  readonly diagnostics: HTMLUListElement;
  readonly sourceControls: HTMLElement;
  readonly sourceSelect: HTMLSelectElement;
  readonly sourceSelectionHelp: HTMLElement;
  readonly applySource: HTMLButtonElement;
  readonly packageDetails: HTMLDetailsElement;
  readonly packageSummary: HTMLElement;
  readonly packageList: HTMLUListElement;
  readonly runtimeControls: HTMLFieldSetElement;
  readonly runtimeError: HTMLElement;
  readonly scenarioRuntime: HTMLElement;
  readonly pageSurface: ContextAnnouncementSurface;
} => {
  const summary = document.createElement('section');
  summary.id = 'koba-validation-context';
  summary.className = 'koba-context-summary';
  summary.setAttribute('aria-label', 'Origem ativa e acesso ao ambiente');
  summary.innerHTML = `
    <div class="koba-context-summary__inner">
      <div class="koba-context-summary__identity" data-context-source-group>
        <span class="koba-context-summary__badge" data-context-source-kind></span>
        <p class="koba-context-summary__copy">
          <span class="koba-context-summary__label">Origem ativa:</span>
          <strong data-context-source-name></strong>
          <span class="koba-context-summary__state" data-context-source-state></span>
        </p>
      </div>
      <a id="koba-context-open" href="/context" data-koba-nav data-koba-context-open class="koba-context-summary__open">
        ${slidersIcon()}
        <span>Ambiente e origem</span>
      </a>
    </div>
    <div class="koba-context-summary__notice" data-context-summary-notice hidden>
      <span class="koba-context-summary__notice-dot" aria-hidden="true"></span>
      <span data-context-summary-notice-text></span>
      <a id="koba-context-review-source" href="/context" data-koba-nav data-koba-context-open>Revisar origem</a>
    </div>`;

  const page = document.createElement('main');
  page.id = 'koba-context-main';
  page.className = 'koba-context-page';
  page.tabIndex = -1;
  page.hidden = true;
  page.inert = true;
  page.innerHTML = `
    <div class="koba-context-page__container">
      <a href="/" data-koba-nav data-koba-context-return class="koba-context-page__back">
        <span aria-hidden="true">←</span><span>Voltar para a validação</span>
      </a>
      <header class="koba-context-page__header">
        <p class="koba-context-page__eyebrow">Contexto global</p>
        <h1 tabindex="-1">Configurações de validação</h1>
        <p>Defina a origem do Design System e o ambiente usado pelo Koba.</p>
      </header>
      <form class="koba-context-page__layout" data-context-page-form>
        <section class="koba-context-page__section koba-context-page__section--source" aria-labelledby="koba-context-source-title">
          <div class="koba-context-page__section-heading">
            <span class="koba-context-page__section-mark" aria-hidden="true">DS</span>
            <div>
              <h2 id="koba-context-source-title">Origem do Design System</h2>
              <p>Identifica exatamente quais pacotes estão em validação.</p>
            </div>
          </div>
          <dl class="koba-context-identity">
            <div><dt>Tipo</dt><dd data-context-page-source-kind></dd></div>
            <div><dt>Origem ativa</dt><dd data-context-page-source-name></dd></div>
          </dl>
          <div class="koba-context-page__source-notice" data-context-page-source-notice>
            <span class="koba-context-page__status-mark" aria-hidden="true"></span>
            <div>
              <p id="koba-context-source-status" data-context-page-source-status></p>
              <p id="koba-context-source-recovery" data-context-page-source-recovery></p>
              <ul id="koba-context-source-diagnostics" data-context-diagnostics></ul>
            </div>
            <button type="button" class="koba-context__retry" data-context-retry aria-describedby="koba-context-source-status koba-context-source-recovery koba-context-source-diagnostics" hidden>Tentar novamente</button>
          </div>
          <div class="koba-context-source-controls" data-context-source-controls>
            <div class="koba-context-field">
              <label class="koba-context-field__label" for="koba-context-source-select">Usar origem</label>
              <select id="koba-context-source-select" name="source" class="koba-context-field__control" data-context-source-select aria-describedby="koba-context-source-selection-help"></select>
              <small id="koba-context-source-selection-help" class="koba-context-field__help" data-context-source-selection-help></small>
            </div>
            <button type="button" class="koba-context__apply-source" data-context-source-apply>Aplicar origem e recarregar Koba</button>
          </div>
          <details class="koba-context-packages">
            <summary data-context-packages-summary></summary>
            <div class="koba-context-provenance">
              <dl class="koba-context-identity koba-context-identity--technical">
                <div data-context-branch-row><dt>Branch</dt><dd class="koba-context__selectable" data-context-branch></dd></div>
                <div data-context-commit-row><dt>Commit</dt><dd class="koba-context__selectable" data-context-commit></dd></div>
                <div><dt>Fingerprint</dt><dd class="koba-context__selectable" data-context-page-fingerprint></dd></div>
              </dl>
              <ul data-context-packages-list></ul>
            </div>
          </details>
        </section>
        <section class="koba-context-page__section koba-context-page__section--environment" aria-labelledby="koba-context-environment-title">
          <div class="koba-context-page__section-heading">
            <span class="koba-context-page__section-mark" aria-hidden="true">ENV</span>
            <div>
              <h2 id="koba-context-environment-title">Ambiente do componente</h2>
              <p>As alterações abaixo são aplicadas imediatamente.</p>
            </div>
          </div>
          ${environmentFieldsMarkup()}
        </section>
        <section class="koba-context-page__section koba-context-page__section--runtimes" aria-labelledby="koba-context-runtimes-title">
          <div class="koba-context-page__section-heading">
            <span class="koba-context-page__section-mark" aria-hidden="true">RUN</span>
            <div>
              <h2 id="koba-context-runtimes-title">Runtimes da comparação</h2>
              <p>Escolha quais implementações participam da comparação global.</p>
            </div>
          </div>
          ${runtimeFieldsMarkup()}
        </section>
      </form>
    </div>`;

  const summaryPolite = createLiveNode(
    'polite',
    'koba-context-summary__status'
  );
  const summaryAssertive = createLiveNode(
    'assertive',
    'koba-context-summary__alert'
  );
  summary.append(summaryPolite, summaryAssertive);
  const pagePolite = createLiveNode('polite', 'koba-context-page__status');
  const pageAssertive = createLiveNode(
    'assertive',
    'koba-context-page__alert'
  );
  page.append(pagePolite, pageAssertive);
  page.querySelector<HTMLElement>(
    '[data-context-page-source-notice]'
  )!.tabIndex = -1;

  return {
    summary,
    sourceKind: summary.querySelector('[data-context-source-kind]')!,
    sourceName: summary.querySelector('[data-context-source-name]')!,
    sourceState: summary.querySelector('[data-context-source-state]')!,
    summaryNotice: summary.querySelector('[data-context-summary-notice]')!,
    summaryNoticeText: summary.querySelector('[data-context-summary-notice-text]')!,
    summarySurface: { polite: summaryPolite, assertive: summaryAssertive },
    page,
    pageForm: page.querySelector('[data-context-page-form]')!,
    pageSourceKind: page.querySelector('[data-context-page-source-kind]')!,
    pageSourceName: page.querySelector('[data-context-page-source-name]')!,
    pageBranchRow: page.querySelector('[data-context-branch-row]')!,
    pageBranch: page.querySelector('[data-context-branch]')!,
    pageCommitRow: page.querySelector('[data-context-commit-row]')!,
    pageCommit: page.querySelector('[data-context-commit]')!,
    pageFingerprint: page.querySelector('[data-context-page-fingerprint]')!,
    pageSourceStatus: page.querySelector('[data-context-page-source-status]')!,
    pageSourceRecovery: page.querySelector('[data-context-page-source-recovery]')!,
    pageSourceNotice: page.querySelector('[data-context-page-source-notice]')!,
    retry: page.querySelector('[data-context-retry]')!,
    diagnostics: page.querySelector('[data-context-diagnostics]')!,
    sourceControls: page.querySelector('[data-context-source-controls]')!,
    sourceSelect: page.querySelector('[data-context-source-select]')!,
    sourceSelectionHelp: page.querySelector('[data-context-source-selection-help]')!,
    applySource: page.querySelector('[data-context-source-apply]')!,
    packageDetails: page.querySelector('.koba-context-packages')!,
    packageSummary: page.querySelector('[data-context-packages-summary]')!,
    packageList: page.querySelector('[data-context-packages-list]')!,
    runtimeControls: page.querySelector('[data-context-runtime-controls]')!,
    runtimeError: page.querySelector('[data-context-runtime-error]')!,
    scenarioRuntime: page.querySelector('[data-context-scenario-runtime]')!,
    pageSurface: { polite: pagePolite, assertive: pageAssertive }
  };
};

const summaryStateText = (
  kind: ReturnType<typeof projectDsSourcePresentation>['kind']
): string => {
  switch (kind) {
    case 'busy':
      return 'atualizando origem';
    case 'stale':
      return 'build defasado';
    case 'dirty':
      return 'alterações locais';
    case 'failure':
      return 'atenção necessária';
    default:
      return '';
  }
};

const setAriaBusy = (element: HTMLElement, busy: boolean): void => {
  if (busy) {
    element.setAttribute('aria-busy', 'true');
  } else {
    element.removeAttribute('aria-busy');
  }
};

export const mountValidationContextPresenter = ({
  source,
  environment,
  onSelectSource,
  onApplySource,
  onRetrySource,
  onCommitEnvironment,
  onEnvironmentValidationFailure
}: ValidationContextPresenterOptions): MountedValidationContextPresenter => {
  document.getElementById('koba-validation-context')?.remove();
  document.getElementById('koba-context-main')?.remove();
  const elements = createRoot();
  const sourceSlot = document.getElementById('koba-ds-source-slot');
  const environmentSlot = document.getElementById('koba-environment-slot');
  const contextSlot = document.getElementById('koba-context-slot');
  sourceSlot?.replaceChildren(elements.summary);
  environmentSlot?.replaceChildren();
  contextSlot?.replaceChildren(elements.page);
  if (!elements.summary.isConnected) {
    document.querySelector('.koba-header')?.insertAdjacentElement(
      'afterend',
      elements.summary
    );
  }
  if (!elements.page.isConnected) {
    document.getElementById('koba-router-slot')?.insertAdjacentElement(
      'beforebegin',
      elements.page
    );
  }

  let sourceSnapshot = source;
  let environmentSnapshot = environment;
  let disposed = false;
  let retryFocusPending = false;
  let retryProgressFocused = false;

  const renderEnvironment = (snapshot: EnvironmentUiSnapshot): void => {
    environmentSnapshot = snapshot;
    const { state, availability, scenarioMode } = snapshot;
    const form = elements.pageForm;
    (form.elements.namedItem('brand') as HTMLSelectElement).value = state.brand;
    (form.elements.namedItem('locale') as HTMLSelectElement).value = state.locale;
    (form.elements.namedItem('viewport') as HTMLSelectElement).value = state.viewport;
    (form.elements.namedItem('theme') as HTMLInputElement).checked =
      state.theme === 'dark';
    (form.elements.namedItem('grid') as HTMLInputElement).checked = state.grid;
    const localeHelp = form.querySelector<HTMLElement>(
      '[data-context-locale-help]'
    );
    if (localeHelp) {
      localeHelp.textContent = availability.locale.message;
    }
    form
      .querySelectorAll<HTMLInputElement>('input[name="runtime"]')
      .forEach((input) => {
        const runtime = input.value as KobaRuntime;
        const available = availability[runtime].available;
        const label = input.closest<HTMLElement>('[data-context-runtime]');
        const reason = label?.querySelector<HTMLElement>('[data-runtime-reason]');
        input.checked = state.runtimes.includes(runtime);
        input.disabled = !available;
        label?.toggleAttribute('data-runtime-unavailable', !available);
        if (reason) {
          reason.textContent = available
            ? 'Participa da comparação global'
            : availability[runtime].reason ?? 'Indisponível nesta origem.';
        }
      });
    elements.runtimeControls.hidden = scenarioMode;
    elements.runtimeControls.inert = scenarioMode;
    elements.scenarioRuntime.hidden = !scenarioMode;
    if (scenarioMode) {
      elements.runtimeError.hidden = true;
      elements.runtimeError.textContent = '';
    }
  };

  const renderSource = (snapshot: DsSourceUiSnapshot): void => {
    sourceSnapshot = snapshot;
    const { source: currentSource } = snapshot;
    const { active } = currentSource;
    const presentation = projectDsSourcePresentation(snapshot);
    const kindLabel = SOURCE_KIND_LABELS[active.kind];
    const sourcePending = active.id === 'loading';
    const exceptional =
      presentation.kind === 'failure' || presentation.kind === 'stale';

    elements.summary.dataset.sourceState = presentation.kind;
    setAriaBusy(elements.summary, presentation.ariaBusy);
    elements.sourceKind.hidden = sourcePending;
    elements.sourceKind.textContent = sourcePending
      ? ''
      : kindLabel.toLocaleUpperCase('pt-BR');
    elements.sourceName.textContent = active.label;
    elements.sourceState.textContent = summaryStateText(presentation.kind);
    elements.sourceState.hidden = presentation.kind === 'healthy';
    elements.summaryNotice.hidden = !exceptional;
    elements.summaryNoticeText.textContent = exceptional
      ? presentation.message
      : '';

    elements.page.dataset.sourceState = presentation.kind;
    setAriaBusy(elements.page, presentation.ariaBusy);
    elements.pageSourceKind.textContent = sourcePending
      ? 'A identificar'
      : kindLabel;
    elements.pageSourceName.textContent = active.label;
    elements.pageBranchRow.hidden = !active.branch;
    elements.pageBranch.textContent = active.branch ?? '';
    elements.pageCommitRow.hidden = !active.commit;
    elements.pageCommit.textContent = active.commit ?? '';
    elements.pageFingerprint.textContent =
      active.fingerprint ?? 'Fingerprint indisponível';
    elements.pageSourceStatus.textContent = presentation.message;
    elements.pageSourceRecovery.textContent = presentation.recovery ?? '';
    elements.pageSourceNotice.dataset.sourceState = presentation.kind;
    elements.retry.hidden =
      !snapshot.canRetry && !(retryFocusPending && snapshot.busy);
    elements.retry.disabled = snapshot.busy;
    elements.diagnostics.replaceChildren(
      ...(currentSource.lastFailure?.diagnostics ?? []).map((diagnostic) => {
        const row = document.createElement('li');
        row.textContent =
          typeof diagnostic === 'string' ? diagnostic : diagnostic.message;
        return row;
      })
    );

    const devMode = currentSource.mode === 'dev';
    if (devMode && !elements.sourceControls.isConnected) {
      elements.packageDetails.insertAdjacentElement(
        'beforebegin',
        elements.sourceControls
      );
    } else if (!devMode) {
      elements.sourceControls.remove();
    }
    elements.sourceSelect.replaceChildren(
      ...currentSource.candidates.map((candidate) => {
        const option = document.createElement('option');
        option.value = candidate.id;
        option.textContent = candidate.label;
        option.disabled = candidate.availability !== 'selectable';
        return option;
      })
    );
    elements.sourceSelect.value = snapshot.selectedCandidateId;
    elements.sourceSelect.disabled = snapshot.busy;
    elements.applySource.disabled = !snapshot.canApply;
    setAriaBusy(elements.sourceControls, snapshot.busy);
    elements.sourceSelectionHelp.textContent = snapshot.canApply
      ? `A origem ativa continua ${active.label} até você aplicar a seleção.`
      : 'Nenhuma alteração pendente.';

    const verifiedPackages = active.packages.filter(
      ({ integrity }) => Boolean(integrity)
    ).length;
    elements.packageSummary.textContent = `Proveniência e pacotes · integridade ${verifiedPackages}/${active.packages.length}`;
    elements.packageList.replaceChildren(
      ...active.packages.map((item) => {
        const row = document.createElement('li');
        const identity = document.createElement('strong');
        identity.textContent = `${item.name} · ${item.version}`;
        const source = document.createElement('span');
        source.textContent = `Origem: ${item.source}`;
        const integrity = document.createElement('span');
        integrity.className = 'koba-context__selectable';
        integrity.textContent = item.integrity ?? 'Integridade indisponível';
        row.append(identity, source, integrity);
        return row;
      })
    );
  };

  const onFormChange = (event: Event): void => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement || target instanceof HTMLSelectElement)) {
      return;
    }
    if (target.name === 'source') {
      onSelectSource(elements.sourceSelect.value);
      return;
    }

    const form = elements.pageForm;
    const availableRuntimes = Array.from(
      form.querySelectorAll<HTMLInputElement>(
        'input[name="runtime"]:checked:not(:disabled)'
      )
    ).map((input) => input.value as KobaRuntime);
    if (!environmentSnapshot.scenarioMode && availableRuntimes.length === 0) {
      renderEnvironment(environmentSnapshot);
      elements.runtimeError.hidden = false;
      elements.runtimeError.textContent =
        'Mantenha pelo menos uma runtime disponível como participante.';
      onEnvironmentValidationFailure(
        'Mantenha pelo menos uma runtime disponível como participante.'
      );
      return;
    }
    elements.runtimeError.hidden = true;
    elements.runtimeError.textContent = '';

    const next: EnvironmentState = {
      version: 3,
      brand: (form.elements.namedItem('brand') as HTMLSelectElement)
        .value as KobaBrand,
      locale: (form.elements.namedItem('locale') as HTMLSelectElement)
        .value as KobaLocale,
      viewport: (form.elements.namedItem('viewport') as HTMLSelectElement)
        .value as KobaViewport,
      theme: (form.elements.namedItem('theme') as HTMLInputElement).checked
        ? 'dark'
        : 'light',
      grid: (form.elements.namedItem('grid') as HTMLInputElement).checked,
      runtimes: environmentSnapshot.scenarioMode
        ? environmentSnapshot.state.runtimes
        : availableRuntimes
    };
    if (JSON.stringify(next) === JSON.stringify(environmentSnapshot.state)) {
      return;
    }
    onCommitEnvironment(
      next,
      environmentSnapshot.scenarioMode
        ? `Ambiente do cenário atualizado: ${environmentSummaryText(next, undefined, {
            compact: true
          }).replace(/ · \d+ runtimes?$/, '')}.`
        : `Ambiente atualizado: ${environmentSummaryText(
            next,
            environmentSnapshot.availability
          )}.`
    );
  };

  const onApply = (): void => onApplySource();
  const onRetry = (): void => {
    if (sourceSnapshot.busy) {
      return;
    }
    retryFocusPending = document.activeElement === elements.retry;
    retryProgressFocused = false;
    onRetrySource();
  };
  elements.pageForm.addEventListener('change', onFormChange);
  elements.applySource.addEventListener('click', onApply);
  elements.retry.addEventListener('click', onRetry);

  renderSource(sourceSnapshot);
  renderEnvironment(environmentSnapshot);

  return {
    renderSource,
    renderEnvironment,
    getAnnouncementSurface: (surface) =>
      surface === 'dialog' ? elements.pageSurface : elements.summarySurface,
    handleAnnouncement: (event, surface) => {
      if (!retryFocusPending || event.producer !== 'source') {
        return;
      }
      const targetSurface =
        surface === 'dialog' ? elements.pageSurface : elements.summarySurface;
      if (event.kind === 'progress') {
        if (!retryProgressFocused) {
          retryProgressFocused = true;
          if (surface === 'dialog') {
            elements.pageSourceNotice.focus();
          } else {
            targetSurface.polite.focus();
          }
        }
        return;
      }
      retryFocusPending = false;
      retryProgressFocused = false;
      if (
        event.kind === 'failure' &&
        surface === 'dialog' &&
        !elements.retry.hidden
      ) {
        elements.retry.focus();
        return;
      }
      if (surface === 'dialog') {
        elements.pageSourceNotice.focus();
      } else {
        (event.kind === 'failure'
          ? targetSurface.assertive
          : targetSurface.polite
        ).focus();
      }
    },
    setLoading: (loading) => {
      setAriaBusy(elements.summary, loading);
      setAriaBusy(elements.page, loading);
    },
    dispose: () => {
      if (disposed) {
        return;
      }
      disposed = true;
      elements.pageForm.removeEventListener('change', onFormChange);
      elements.applySource.removeEventListener('click', onApply);
      elements.retry.removeEventListener('click', onRetry);
      elements.summary.remove();
      elements.page.remove();
    }
  };
};
