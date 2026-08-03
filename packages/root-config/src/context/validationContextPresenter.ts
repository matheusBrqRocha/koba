import {
  KOBA_LOCALE_OPTIONS,
  type EnvironmentState,
  type KobaBrand,
  type KobaLocale,
  type KobaViewport
} from '@koba/contract';
import type {
  EnvironmentUiSnapshot
} from '../environment/environmentController';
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
  readonly onSurfaceTransitionStart: () => void;
  readonly onSurfaceChange: (surface: 'strip' | 'dialog') => void;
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
  close(options?: { readonly restoreFocus?: boolean }): void;
  dispose(): void;
}

const SOURCE_KIND_LABELS = {
  local: 'Local',
  published: 'Publicado'
} as const;

const sourceFingerprint = (fingerprint?: string): string =>
  fingerprint || 'Fingerprint indisponível';

const abbreviatedFingerprint = (fingerprint?: string): string => {
  if (!fingerprint) {
    return 'Fingerprint indisponível';
  }
  return fingerprint.length > 24
    ? `${fingerprint.slice(0, 20)}…`
    : fingerprint;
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

const environmentFormMarkup = (): string => `
  <label class="koba-context-field">
    <span class="koba-context-field__label">Marca</span>
    <select name="brand" class="koba-context-field__control">
      <option value="gol">GOL</option>
      <option value="smiles">Smiles</option>
      <option value="clube-smiles">Clube Smiles</option>
    </select>
  </label>
  <label class="koba-context-field">
    <span class="koba-context-field__label">Locale do componente</span>
    <select name="locale" class="koba-context-field__control" aria-describedby="koba-context-locale-help">
      ${KOBA_LOCALE_OPTIONS.map(
        ({ id, label, language }) =>
          `<option value="${id}" lang="${language}">${label}</option>`
      ).join('')}
    </select>
    <small id="koba-context-locale-help" class="koba-context-field__help" data-context-locale-help></small>
  </label>
  <label class="koba-context-field">
    <span class="koba-context-field__label">Viewport</span>
    <select name="viewport" class="koba-context-field__control">
      <option value="fluid">Janela atual</option>
      <option value="mobile">Mobile · 390 × 844</option>
      <option value="tablet">Tablet · 768 × 1024</option>
      <option value="desktop">Desktop · 1440 × 900</option>
    </select>
  </label>
  <label class="koba-context-switch">
    <input type="checkbox" name="theme" value="dark">
    <span>Tema escuro</span>
  </label>
  <label class="koba-context-switch">
    <input type="checkbox" name="grid">
    <span>Grid</span>
  </label>`;

const createRoot = (): {
  readonly root: HTMLElement;
  readonly environmentSummary: HTMLElement;
  readonly sourceGroup: HTMLElement;
  readonly sourceKind: HTMLElement;
  readonly sourceVisibleLabel: HTMLElement;
  readonly sourceFullLabel: HTMLElement;
  readonly sourceState: HTMLElement;
  readonly sourceVisibleFingerprint: HTMLElement;
  readonly sourceFullFingerprint: HTMLElement;
  readonly opener: HTMLButtonElement;
  readonly notice: HTMLElement;
  readonly noticeIcon: HTMLElement;
  readonly noticeMessage: HTMLElement;
  readonly recovery: HTMLElement;
  readonly retry: HTMLButtonElement;
  readonly diagnostics: HTMLUListElement;
  readonly stripSurface: ContextAnnouncementSurface;
  readonly dialog: HTMLDialogElement;
  readonly dialogHeading: HTMLHeadingElement;
  readonly closeButton: HTMLButtonElement;
  readonly environmentForm: HTMLFormElement;
  readonly sourceIdentity: HTMLElement;
  readonly dialogSourceLabel: HTMLElement;
  readonly dialogFingerprint: HTMLElement;
  readonly sourceControls: HTMLElement;
  readonly sourceSelect: HTMLSelectElement;
  readonly applySource: HTMLButtonElement;
  readonly packageDetails: HTMLDetailsElement;
  readonly packageSummary: HTMLElement;
  readonly packageList: HTMLUListElement;
  readonly dialogSurface: ContextAnnouncementSurface;
} => {
  const root = document.createElement('section');
  root.id = 'koba-validation-context';
  root.className = 'koba-context';
  root.setAttribute('aria-label', 'Contexto de validação');
  root.innerHTML = `
    <div class="koba-context__core">
      <div class="koba-context__summary" role="group" aria-label="Ambiente">
        <span class="koba-context__label">Ambiente</span>
        <span class="koba-context__value" data-context-environment-summary></span>
      </div>
      <div class="koba-context__summary" role="group" aria-label="Origem do Design System" data-context-source-group>
        <span class="koba-context__label">Origem</span>
        <span class="koba-context__source-line">
          <span class="koba-context__source-kind" data-context-source-kind></span>
          <span class="koba-context__source-name" aria-hidden="true" data-context-visible-source></span>
          <span class="koba-sr-only" data-context-full-source></span>
          <span class="koba-context__source-state" data-context-source-state></span>
        </span>
        <span class="koba-context__fingerprint-visual" aria-hidden="true">
          <span aria-hidden="true" data-context-visible-fingerprint></span>
        </span>
        <span class="koba-sr-only" data-context-full-fingerprint></span>
      </div>
      <button type="button" class="koba-context__configure" data-context-open>Configurar contexto</button>
    </div>
    <div class="koba-context__notice" data-context-source-notice tabindex="-1" hidden>
      <span class="koba-context__notice-icon" data-context-notice-icon aria-hidden="true"></span>
      <div class="koba-context__notice-copy">
        <p id="koba-context-source-message" data-context-notice-message></p>
        <p id="koba-context-source-recovery" data-context-recovery></p>
        <ul class="koba-context__diagnostics" data-context-diagnostics></ul>
      </div>
      <button type="button" class="koba-context__retry" data-context-retry aria-describedby="koba-context-source-message koba-context-source-recovery" hidden>Tentar novamente</button>
    </div>
    <dialog class="koba-context-dialog" aria-labelledby="koba-context-dialog-title" data-context-dialog>
      <div class="koba-context-dialog__header">
        <h2 id="koba-context-dialog-title" tabindex="-1">Configurar contexto</h2>
        <button type="button" class="koba-context-dialog__close" data-context-close>
          <span aria-hidden="true">×</span><span class="koba-sr-only">Fechar configurações</span>
        </button>
      </div>
      <div class="koba-context-dialog__body">
        <section class="koba-context-dialog__section" aria-labelledby="koba-context-environment-title">
          <h3 id="koba-context-environment-title">Ambiente</h3>
          <form class="koba-context-form" data-context-environment-form>
            ${environmentFormMarkup()}
          </form>
        </section>
        <section class="koba-context-dialog__section" aria-labelledby="koba-context-source-title">
          <h3 id="koba-context-source-title">Origem do Design System</h3>
          <dl class="koba-context-identity" data-context-source-identity>
            <dt>Origem</dt><dd data-context-dialog-source-label></dd>
            <dt>Fingerprint</dt><dd class="koba-context__selectable" data-context-full-fingerprint></dd>
          </dl>
          <div class="koba-context-source-controls" data-context-source-controls>
            <label class="koba-context-field">
              <span class="koba-context-field__label">Usar origem</span>
              <select name="source" class="koba-context-field__control" data-context-source-select></select>
            </label>
            <button type="button" class="koba-context__apply-source" data-context-source-apply>Aplicar origem e recarregar Koba</button>
          </div>
          <details class="koba-context-packages" data-context-packages>
            <summary data-context-packages-summary></summary>
            <ul data-context-packages-list></ul>
          </details>
        </section>
      </div>
    </dialog>`;

  const core = root.querySelector<HTMLElement>('.koba-context__core')!;
  const stripPolite = createLiveNode('polite', 'koba-context__strip-status');
  const stripAssertive = createLiveNode(
    'assertive',
    'koba-context__strip-alert'
  );
  core.append(stripPolite, stripAssertive);
  const dialog = root.querySelector<HTMLDialogElement>('[data-context-dialog]')!;
  const dialogPolite = createLiveNode('polite', 'koba-context__dialog-status');
  const dialogAssertive = createLiveNode(
    'assertive',
    'koba-context__dialog-alert'
  );
  dialog.append(dialogPolite, dialogAssertive);

  return {
    root,
    environmentSummary: root.querySelector('[data-context-environment-summary]')!,
    sourceGroup: root.querySelector('[data-context-source-group]')!,
    sourceKind: root.querySelector('[data-context-source-kind]')!,
    sourceVisibleLabel: root.querySelector('[data-context-visible-source]')!,
    sourceFullLabel: root.querySelector('[data-context-full-source]')!,
    sourceState: root.querySelector('[data-context-source-state]')!,
    sourceVisibleFingerprint: root.querySelector('[data-context-visible-fingerprint]')!,
    sourceFullFingerprint: root.querySelector('[data-context-full-fingerprint]')!,
    opener: root.querySelector('[data-context-open]')!,
    notice: root.querySelector('[data-context-source-notice]')!,
    noticeIcon: root.querySelector('[data-context-notice-icon]')!,
    noticeMessage: root.querySelector('[data-context-notice-message]')!,
    recovery: root.querySelector('[data-context-recovery]')!,
    retry: root.querySelector('[data-context-retry]')!,
    diagnostics: root.querySelector('[data-context-diagnostics]')!,
    stripSurface: { polite: stripPolite, assertive: stripAssertive },
    dialog,
    dialogHeading: root.querySelector('#koba-context-dialog-title')!,
    closeButton: root.querySelector('[data-context-close]')!,
    environmentForm: root.querySelector('[data-context-environment-form]')!,
    sourceIdentity: root.querySelector('[data-context-source-identity]')!,
    dialogSourceLabel: root.querySelector('[data-context-dialog-source-label]')!,
    dialogFingerprint: dialog.querySelector('[data-context-full-fingerprint]')!,
    sourceControls: root.querySelector('[data-context-source-controls]')!,
    sourceSelect: root.querySelector('[data-context-source-select]')!,
    applySource: root.querySelector('[data-context-source-apply]')!,
    packageDetails: root.querySelector('[data-context-packages]')!,
    packageSummary: root.querySelector('[data-context-packages-summary]')!,
    packageList: root.querySelector('[data-context-packages-list]')!,
    dialogSurface: { polite: dialogPolite, assertive: dialogAssertive }
  };
};

export const mountValidationContextPresenter = ({
  source,
  environment,
  onSelectSource,
  onApplySource,
  onRetrySource,
  onCommitEnvironment,
  onSurfaceTransitionStart,
  onSurfaceChange
}: ValidationContextPresenterOptions): MountedValidationContextPresenter => {
  document.getElementById('koba-validation-context')?.remove();
  const elements = createRoot();
  const sourceSlot = document.getElementById('koba-ds-source-slot');
  const environmentSlot = document.getElementById('koba-environment-slot');
  sourceSlot?.replaceChildren(elements.root);
  environmentSlot?.replaceChildren();
  if (!elements.root.isConnected) {
    document.querySelector('.koba-header')?.insertAdjacentElement(
      'afterend',
      elements.root
    );
  }

  let sourceSnapshot = source;
  let environmentSnapshot = environment;
  let activeSurface: 'strip' | 'dialog' = 'strip';
  let opener: HTMLElement | null = null;
  let restoreFocusOnClose = true;
  let closingTransaction = false;
  let retryFocusPending = false;
  let retryProgressFocused = false;
  let disposed = false;

  const renderEnvironment = (snapshot: EnvironmentUiSnapshot): void => {
    environmentSnapshot = snapshot;
    const { state, availability } = snapshot;
    elements.environmentSummary.textContent = environmentSummaryText(
      state,
      undefined,
      { compact: true }
    ).replace(/ · \d+ runtimes?$/, '');
    (elements.environmentForm.elements.namedItem('brand') as HTMLSelectElement).value =
      state.brand;
    (elements.environmentForm.elements.namedItem('locale') as HTMLSelectElement).value =
      state.locale;
    (elements.environmentForm.elements.namedItem('viewport') as HTMLSelectElement).value =
      state.viewport;
    (elements.environmentForm.elements.namedItem('theme') as HTMLInputElement).checked =
      state.theme === 'dark';
    (elements.environmentForm.elements.namedItem('grid') as HTMLInputElement).checked =
      state.grid;
    const localeHelp = elements.environmentForm.querySelector<HTMLElement>(
      '[data-context-locale-help]'
    );
    if (localeHelp) {
      localeHelp.textContent = availability.locale.message;
    }
  };

  const renderSource = (snapshot: DsSourceUiSnapshot): void => {
    sourceSnapshot = snapshot;
    const { source: currentSource } = snapshot;
    const { active } = currentSource;
    const presentation = projectDsSourcePresentation(snapshot);
    elements.sourceGroup.dataset.sourceState = presentation.kind;
    elements.sourceGroup.setAttribute('aria-busy', String(presentation.ariaBusy));
    elements.sourceKind.textContent = SOURCE_KIND_LABELS[active.kind];
    elements.sourceVisibleLabel.textContent = active.label;
    elements.sourceFullLabel.textContent = active.label;
    elements.sourceState.textContent = presentation.message;
    elements.sourceVisibleFingerprint.textContent = abbreviatedFingerprint(
      active.fingerprint
    );
    elements.sourceFullFingerprint.textContent = sourceFingerprint(
      active.fingerprint
    );
    if (active.fingerprint) {
      elements.sourceVisibleFingerprint.setAttribute('aria-hidden', 'true');
    } else {
      elements.sourceVisibleFingerprint.removeAttribute('aria-hidden');
      elements.sourceFullFingerprint.textContent = '';
    }

    elements.dialogSourceLabel.textContent = `${SOURCE_KIND_LABELS[active.kind]} · ${active.label}`;
    elements.dialogFingerprint.textContent = sourceFingerprint(active.fingerprint);
    elements.sourceControls.hidden = currentSource.mode !== 'dev';
    elements.sourceControls.inert = currentSource.mode !== 'dev';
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
    elements.sourceControls.setAttribute('aria-busy', String(snapshot.busy));

    const verifiedPackages = active.packages.filter(
      ({ integrity }) => Boolean(integrity)
    ).length;
    elements.packageSummary.textContent = `Integridade dos pacotes (${verifiedPackages}/${active.packages.length} ${
      active.packages.length === 1 ? 'comprovado' : 'comprovados'
    })`;
    elements.packageList.replaceChildren(
      ...active.packages.map((item) => {
        const row = document.createElement('li');
        const identity = document.createElement('span');
        identity.textContent = `${item.name} · ${item.version} · ${item.source}`;
        const integrity = document.createElement('span');
        integrity.className = 'koba-context__selectable';
        integrity.textContent = item.integrity ?? 'Integridade indisponível';
        row.append(identity, integrity);
        return row;
      })
    );

    const promoted = presentation.kind === 'failure' || presentation.kind === 'stale';
    elements.notice.hidden = !promoted;
    elements.notice.dataset.contextSourceNotice = presentation.kind;
    elements.noticeIcon.textContent = presentation.kind === 'stale' ? '⚠' : '!';
    elements.noticeMessage.textContent = promoted ? presentation.message : '';
    elements.recovery.textContent = promoted ? presentation.recovery ?? '' : '';
    elements.retry.hidden = !snapshot.canRetry;
    elements.diagnostics.replaceChildren(
      ...(currentSource.lastFailure?.diagnostics ?? []).map((diagnostic) => {
        const row = document.createElement('li');
        row.textContent =
          typeof diagnostic === 'string' ? diagnostic : diagnostic.message;
        return row;
      })
    );
  };

  const onEnvironmentChange = (): void => {
    const form = elements.environmentForm;
    const next: EnvironmentState = {
      ...environmentSnapshot.state,
      brand: (form.elements.namedItem('brand') as HTMLSelectElement)
        .value as KobaBrand,
      locale: (form.elements.namedItem('locale') as HTMLSelectElement)
        .value as KobaLocale,
      viewport: (form.elements.namedItem('viewport') as HTMLSelectElement)
        .value as KobaViewport,
      theme: (form.elements.namedItem('theme') as HTMLInputElement).checked
        ? 'dark'
        : 'light',
      grid: (form.elements.namedItem('grid') as HTMLInputElement).checked
    };
    onCommitEnvironment(
      next,
      `Ambiente do cenário atualizado: ${environmentSummaryText(next, undefined, {
        compact: true
      }).replace(/ · \d+ runtimes?$/, '')}.`
    );
  };

  const restoreOpener = (): void => {
    if (restoreFocusOnClose && opener?.isConnected) {
      opener.focus();
    }
    restoreFocusOnClose = true;
  };

  const close = ({ restoreFocus = true }: { readonly restoreFocus?: boolean } = {}): void => {
    if (!elements.dialog.open) {
      return;
    }
    restoreFocusOnClose = restoreFocus;
    onSurfaceTransitionStart();
    closingTransaction = true;
    if (typeof elements.dialog.close === 'function') {
      elements.dialog.close();
    } else {
      elements.dialog.removeAttribute('open');
    }
    closingTransaction = false;
    activeSurface = 'strip';
    onSurfaceChange('strip');
    restoreOpener();
  };

  const open = (): void => {
    if (elements.dialog.open) {
      return;
    }
    opener = elements.opener;
    onSurfaceTransitionStart();
    if (typeof elements.dialog.showModal === 'function') {
      elements.dialog.showModal();
    } else {
      elements.dialog.setAttribute('open', '');
    }
    activeSurface = 'dialog';
    onSurfaceChange('dialog');
    elements.dialogHeading.focus();
  };

  const onCancel = (event: Event): void => {
    event.preventDefault();
    close();
  };

  const onDialogKeydown = (event: KeyboardEvent): void => {
    if (event.key !== 'Tab') {
      return;
    }
    const controls = Array.from(
      elements.dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), select:not([disabled]), input:not([disabled]), summary, [href], [tabindex]:not([tabindex="-1"])'
      )
    ).filter(
      (control) =>
        !control.closest('[hidden]') &&
        !control.closest('[inert]') &&
        getComputedStyle(control).visibility !== 'hidden'
    );
    const first = controls[0];
    const last = controls.at(-1);
    if (!first || !last) {
      event.preventDefault();
      elements.dialogHeading.focus();
      return;
    }
    if (
      event.shiftKey &&
      (document.activeElement === first ||
        document.activeElement === elements.dialogHeading)
    ) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const onDialogClose = (): void => {
    if (closingTransaction) {
      return;
    }
    if (activeSurface !== 'strip') {
      onSurfaceTransitionStart();
      activeSurface = 'strip';
      onSurfaceChange('strip');
    }
    restoreOpener();
  };

  const onSourceSelect = (): void =>
    onSelectSource(elements.sourceSelect.value);
  const onCloseButton = (): void => close();
  const onRetry = (): void => {
    retryFocusPending = document.activeElement === elements.retry;
    retryProgressFocused = false;
    onRetrySource();
  };

  elements.environmentForm.addEventListener('change', onEnvironmentChange);
  elements.opener.addEventListener('click', open);
  elements.closeButton.addEventListener('click', onCloseButton);
  elements.dialog.addEventListener('cancel', onCancel);
  elements.dialog.addEventListener('close', onDialogClose);
  elements.dialog.addEventListener('keydown', onDialogKeydown);
  elements.sourceSelect.addEventListener('change', onSourceSelect);
  elements.applySource.addEventListener('click', onApplySource);
  elements.retry.addEventListener('click', onRetry);

  renderEnvironment(environmentSnapshot);
  renderSource(sourceSnapshot);

  return {
    renderSource,
    renderEnvironment,
    getAnnouncementSurface: (surface) =>
      surface === 'strip' ? elements.stripSurface : elements.dialogSurface,
    handleAnnouncement: (event, surface) => {
      if (!retryFocusPending || event.producer !== 'source') {
        return;
      }
      const targetSurface =
        surface === 'strip' ? elements.stripSurface : elements.dialogSurface;
      if (event.kind === 'progress') {
        if (!retryProgressFocused) {
          retryProgressFocused = true;
          targetSurface.polite.focus();
        }
        return;
      }
      retryFocusPending = false;
      retryProgressFocused = false;
      if (event.kind === 'failure') {
        if (surface === 'strip' && !elements.retry.hidden) {
          elements.retry.focus();
        } else if (surface === 'strip' && !elements.notice.hidden) {
          elements.notice.focus();
        } else {
          targetSurface.assertive.focus();
        }
        return;
      }
      targetSurface.polite.focus();
    },
    close,
    dispose: () => {
      if (disposed) {
        return;
      }
      disposed = true;
      close({ restoreFocus: false });
      elements.environmentForm.removeEventListener('change', onEnvironmentChange);
      elements.opener.removeEventListener('click', open);
      elements.closeButton.removeEventListener('click', onCloseButton);
      elements.dialog.removeEventListener('cancel', onCancel);
      elements.dialog.removeEventListener('close', onDialogClose);
      elements.dialog.removeEventListener('keydown', onDialogKeydown);
      elements.sourceSelect.removeEventListener('change', onSourceSelect);
      elements.applySource.removeEventListener('click', onApplySource);
      elements.retry.removeEventListener('click', onRetry);
      elements.root.remove();
    }
  };
};
