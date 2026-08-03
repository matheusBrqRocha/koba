import {
  KOBA_RUNTIMES,
  KOBA_LOCALE_OPTIONS,
  KOBA_VIEWPORT_PRESETS,
  type EnvironmentState,
  type KobaBrand,
  type KobaLocale,
  type KobaRuntime,
  type KobaViewport
} from '@koba/contract';
import type { EnvironmentAvailability } from './environmentLayout';
import type { ContextAnnouncementSurface } from '../context/contextTypes';

interface EnvironmentBarOptions {
  readonly getState: () => EnvironmentState;
  readonly getAvailability: () => EnvironmentAvailability;
  readonly onChange: (state: EnvironmentState, announcement: string) => void;
  readonly onValidationFailure?: (message: string) => void;
  readonly onSurfaceTransitionStart?: () => void;
  readonly onSurfaceChange?: (surface: 'strip' | 'dialog') => void;
}

export interface MountedEnvironmentBar {
  readonly refresh: () => void;
  readonly announce: (message: string) => void;
  readonly getAnnouncementSurface: (
    surface?: 'strip' | 'dialog'
  ) => ContextAnnouncementSurface;
  readonly setScenarioMode: (active: boolean) => void;
  readonly close: (options?: { readonly restoreFocus?: boolean }) => void;
  readonly dispose: () => void;
}

const BRAND_LABELS: Readonly<Record<KobaBrand, string>> = {
  gol: 'GOL',
  smiles: 'Smiles',
  'clube-smiles': 'Clube Smiles'
};

const RUNTIME_LABELS: Readonly<Record<KobaRuntime, string>> = {
  wc: 'Web Component',
  react: 'React',
  angular: 'Angular'
};

export const environmentSummaryText = (
  state: EnvironmentState,
  availability?: EnvironmentAvailability,
  { compact = false }: { readonly compact?: boolean } = {}
): string => {
  const participantCount = availability
    ? state.runtimes.filter((runtime) => availability[runtime].available).length
    : state.runtimes.length;
  const base = `${BRAND_LABELS[state.brand]} · ${state.locale} · ${
    state.theme === 'dark' ? 'Escuro' : 'Claro'
  } · ${KOBA_VIEWPORT_PRESETS[state.viewport].label}`;
  if (compact) {
    return [
      base,
      ...(state.grid ? ['Grid'] : []),
      ...(participantCount === 3
        ? []
        : [`${participantCount} runtime${participantCount === 1 ? '' : 's'}`])
    ].join(' · ');
  }
  return `${base} · Grid ${state.grid ? 'ligado' : 'desligado'} · ${
    participantCount
  } runtime${participantCount === 1 ? '' : 's'}`;
};

const scenarioAnnouncementText = (state: EnvironmentState): string =>
  `${BRAND_LABELS[state.brand]} · ${state.locale} · ${
    state.theme === 'dark' ? 'Escuro' : 'Claro'
  } · ${KOBA_VIEWPORT_PRESETS[state.viewport].label} · Grid ${
    state.grid ? 'ligado' : 'desligado'
  }`;

const createMarkup = (): HTMLElement => {
  const root = document.createElement('section');
  root.id = 'koba-environment';
  root.className = 'koba-environment';
  root.setAttribute('aria-labelledby', 'koba-environment-title');
  root.innerHTML = `
    <div class="koba-environment__inner">
      <div class="koba-environment__identity">
        <span class="koba-environment__eyebrow">Contexto global</span>
        <h2 id="koba-environment-title" class="koba-environment__title">Ambiente de validação</h2>
      </div>
      <div class="koba-environment__compact" data-environment-compact>
        <span class="koba-environment__summary" data-environment-summary></span>
        <button type="button" class="koba-environment__configure" data-environment-open aria-label="Configurar ambiente">
          <span>Configurar</span><span class="koba-environment__configure-detail"> ambiente</span>
        </button>
      </div>
      <div class="koba-environment__desktop" data-environment-desktop></div>
      <p class="koba-environment__status" role="status" aria-live="polite" aria-atomic="true" data-environment-status></p>
      <p class="koba-sr-only koba-environment__assertive-status" role="alert" aria-live="assertive" aria-atomic="true" data-environment-assertive-status></p>
    </div>
    <dialog class="koba-environment-dialog" data-environment-dialog aria-labelledby="koba-environment-dialog-title">
      <div class="koba-environment-dialog__header">
        <div>
          <span class="koba-environment__eyebrow">Contexto global</span>
          <h2 id="koba-environment-dialog-title" class="koba-environment-dialog__title">Ambiente de validação</h2>
        </div>
        <button type="button" class="koba-environment-dialog__close" data-environment-close>
          <span aria-hidden="true">×</span><span class="koba-sr-only">Fechar configurações</span>
        </button>
      </div>
      <div class="koba-environment-dialog__content" data-environment-dialog-content></div>
      <p class="koba-sr-only koba-environment-dialog__status" role="status" aria-live="polite" aria-atomic="true" data-environment-dialog-status></p>
      <p class="koba-sr-only koba-environment-dialog__assertive-status" role="alert" aria-live="assertive" aria-atomic="true" data-environment-dialog-assertive-status></p>
    </dialog>`;
  return root;
};

const createForm = (): HTMLFormElement => {
  const form = document.createElement('form');
  form.className = 'koba-environment-form';
  form.dataset.environmentForm = 'true';
  form.innerHTML = `
    <label class="koba-environment-field">
      <span class="koba-environment-field__label">Marca</span>
      <select name="brand" class="koba-environment-field__select">
        <option value="gol">GOL</option>
        <option value="smiles">Smiles</option>
        <option value="clube-smiles">Clube Smiles</option>
      </select>
    </label>
    <label class="koba-environment-field">
      <span id="koba-environment-locale-label" class="koba-environment-field__label">
        Locale do componente
        <small class="koba-environment-field__badge" data-locale-support-badge aria-hidden="true"></small>
      </span>
      <span id="koba-environment-locale-help" class="koba-sr-only" data-locale-support></span>
      <select name="locale" class="koba-environment-field__select" aria-label="Locale do componente" aria-describedby="koba-environment-locale-help">
        ${KOBA_LOCALE_OPTIONS.map(
          ({ id, label, language }) =>
            `<option value="${id}" lang="${language}">${label}</option>`
        ).join('')}
      </select>
    </label>
    <div class="koba-environment-field">
      <label id="koba-environment-viewport-label" class="koba-environment-field__label" for="koba-environment-viewport">Viewport</label>
      <select id="koba-environment-viewport" name="viewport" class="koba-environment-field__select">
        <option value="fluid">Janela atual</option>
        <option value="mobile">Mobile · 390 × 844</option>
        <option value="tablet">Tablet · 768 × 1024</option>
        <option value="desktop">Desktop · 1440 × 900</option>
      </select>
    </div>
    <label class="koba-environment-switch">
      <input type="checkbox" name="theme" value="dark">
      <span class="koba-environment-switch__track" aria-hidden="true"></span>
      <span>Tema escuro</span>
    </label>
    <label class="koba-environment-switch">
      <input type="checkbox" name="grid">
      <span class="koba-environment-switch__track" aria-hidden="true"></span>
      <span>Grid</span>
    </label>
    <fieldset class="koba-environment-runtimes" data-environment-runtimes tabindex="-1">
      <legend>Runtimes na comparação</legend>
      <div class="koba-environment-runtimes__options">
        ${KOBA_RUNTIMES.map(
          (runtime) => `
            <label class="koba-environment-runtime" data-environment-runtime="${runtime}">
              <input type="checkbox" name="runtime" value="${runtime}">
              <span>${RUNTIME_LABELS[runtime]}</span>
              <small data-runtime-reason></small>
            </label>`
        ).join('')}
      </div>
    </fieldset>`;
  return form;
};

const safeMatchMedia = (): MediaQueryList =>
  typeof window.matchMedia === 'function'
    ? window.matchMedia('(min-width: 1440px)')
    : ({
        matches: true,
        media: '(min-width: 1440px)',
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false
      } as MediaQueryList);

export const mountEnvironmentBar = ({
  getState,
  getAvailability,
  onChange,
  onValidationFailure,
  onSurfaceTransitionStart,
  onSurfaceChange
}: EnvironmentBarOptions): MountedEnvironmentBar => {
  document.getElementById('koba-environment')?.remove();
  const root = createMarkup();
  const form = createForm();
  const slot = document.getElementById('koba-environment-slot');
  slot?.append(root);
  if (!slot) {
    document.querySelector('.koba-ds-source')?.insertAdjacentElement('afterend', root);
  }
  if (!root.isConnected) {
    document.querySelector('.koba-header')?.insertAdjacentElement('afterend', root);
  }

  const desktop = root.querySelector<HTMLElement>('[data-environment-desktop]')!;
  const inner = root.querySelector<HTMLElement>('.koba-environment__inner')!;
  const compact = root.querySelector<HTMLElement>('[data-environment-compact]')!;
  const summary = root.querySelector<HTMLElement>('[data-environment-summary]')!;
  const status = root.querySelector<HTMLElement>('[data-environment-status]')!;
  const assertiveStatus = root.querySelector<HTMLElement>(
    '[data-environment-assertive-status]'
  )!;
  const openButton = root.querySelector<HTMLButtonElement>('[data-environment-open]')!;
  const closeButton = root.querySelector<HTMLButtonElement>('[data-environment-close]')!;
  const dialog = root.querySelector<HTMLDialogElement>('[data-environment-dialog]')!;
  const dialogContent = root.querySelector<HTMLElement>('[data-environment-dialog-content]')!;
  const dialogStatus = root.querySelector<HTMLElement>(
    '[data-environment-dialog-status]'
  )!;
  const dialogAssertiveStatus = root.querySelector<HTMLElement>(
    '[data-environment-dialog-assertive-status]'
  )!;
  const media = safeMatchMedia();
  let closingForDesktop = false;
  let closingTransaction = false;
  let activeSurface: 'strip' | 'dialog' = 'strip';
  let scenarioMode = false;
  let announcementFrame: number | undefined;

  const refresh = (): void => {
    const state = getState();
    const availability = getAvailability();
    form.dataset.scenarioMode = String(scenarioMode);
    form.elements.namedItem('brand') &&
      ((form.elements.namedItem('brand') as HTMLSelectElement).value = state.brand);
    (form.elements.namedItem('locale') as HTMLSelectElement).value =
      state.locale;
    const viewport = form.elements.namedItem('viewport') as HTMLSelectElement;
    viewport.value = state.viewport;
    (form.elements.namedItem('theme') as HTMLInputElement).checked = state.theme === 'dark';
    (form.elements.namedItem('grid') as HTMLInputElement).checked = state.grid;
    form.querySelectorAll<HTMLInputElement>('input[name="runtime"]').forEach((input) => {
      const runtime = input.value as KobaRuntime;
      input.checked = state.runtimes.includes(runtime);
      input.disabled = !availability[runtime].available;
      const label = input.closest<HTMLElement>('[data-environment-runtime]');
      const reason = label?.querySelector<HTMLElement>('[data-runtime-reason]');
      label?.classList.toggle('koba-environment-runtime--unavailable', input.disabled);
      if (reason) {
        reason.textContent = input.disabled ? availability[runtime].reason ?? 'Indisponível.' : '';
      }
    });
    const localeSupport = form.querySelector<HTMLElement>(
      '[data-locale-support]'
    );
    const localeBadge = form.querySelector<HTMLElement>(
      '[data-locale-support-badge]'
    );
    if (localeSupport) {
      localeSupport.textContent = availability.locale.message;
    }
    if (localeBadge) {
      localeBadge.textContent =
        availability.locale.badge ??
        (!availability.locale.componentSelected
          ? 'sem componente'
          : availability.locale.binding === 'date-fns-object'
          ? 'objeto'
          : availability.locale.binding === 'string-code'
            ? 'código'
            : 'lang apenas');
    }
    const runtimeGroup = form.querySelector<HTMLElement>(
      '[data-environment-runtimes]'
    );
    if (runtimeGroup) {
      runtimeGroup.hidden = scenarioMode;
      runtimeGroup.inert = scenarioMode;
      if (scenarioMode) {
        runtimeGroup.setAttribute('aria-hidden', 'true');
      } else {
        runtimeGroup.removeAttribute('aria-hidden');
      }
    }
    summary.textContent = scenarioMode
      ? environmentSummaryText(state, undefined, { compact: true })
          .replace(/ · \d+ runtimes?$/, '')
      : environmentSummaryText(state, availability, { compact: true });
  };

  const moveForm = (): void => {
    const focusedControl = form.contains(document.activeElement)
      ? (document.activeElement as HTMLElement)
      : undefined;
    const dialogHadFocus = dialog.contains(document.activeElement);
    if (media.matches) {
      if (dialog.open) {
        closingForDesktop = true;
        closeDialog();
        closingForDesktop = false;
      }
      desktop.append(form);
      compact.hidden = true;
      const visibleTarget =
        focusedControl ??
        (dialogHadFocus
          ? form.querySelector<HTMLElement>('select, input, button') ?? undefined
          : undefined);
      visibleTarget?.focus();
      return;
    }
    dialogContent.append(form);
    compact.hidden = false;
    if (focusedControl) {
      openButton.focus();
    }
  };

  const announce = (message: string): void => {
    if (announcementFrame !== undefined) {
      window.cancelAnimationFrame(announcementFrame);
    }
    const target = activeSurface === 'dialog' ? dialogStatus : status;
    target.textContent = '';
    announcementFrame = window.requestAnimationFrame(() => {
      announcementFrame = undefined;
      target.textContent = message;
    });
  };

  const onFormChange = (): void => {
    const previous = getState();
    const brand = (form.elements.namedItem('brand') as HTMLSelectElement)
      .value as KobaBrand;
    const theme = (form.elements.namedItem('theme') as HTMLInputElement).checked
      ? 'dark'
      : 'light';
    const locale = (form.elements.namedItem('locale') as HTMLSelectElement)
      .value as KobaLocale;
    const viewport = (form.elements.namedItem('viewport') as HTMLSelectElement)
      .value as KobaViewport;
    const grid = (form.elements.namedItem('grid') as HTMLInputElement).checked;
    const runtimes = Array.from(
      form.querySelectorAll<HTMLInputElement>('input[name="runtime"]:checked')
    ).map((input) => input.value as KobaRuntime);
    const availability = getAvailability();
    const availableRuntimes = runtimes.filter(
      (runtime) => availability[runtime].available
    );

    if (runtimes.length === 0 || availableRuntimes.length === 0) {
      refresh();
      const message =
        'Mantenha pelo menos uma runtime disponível como participante.';
      if (onValidationFailure) {
        onValidationFailure(message);
      } else {
        announce(message);
      }
      return;
    }

    const next: EnvironmentState = {
      version: 3,
      brand,
      theme,
      locale,
      viewport,
      grid,
      runtimes
    };
    const changed =
      JSON.stringify(previous) !== JSON.stringify(next);
    if (changed) {
      onChange(
        next,
        scenarioMode
          ? `Ambiente do cenário atualizado: ${scenarioAnnouncementText(next)}.`
          : `Ambiente atualizado: ${environmentSummaryText(next, availability)}.`
      );
    }
  };

  const openDialog = (): void => {
    onSurfaceTransitionStart?.();
    if (typeof dialog.showModal === 'function') {
      dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
    activeSurface = 'dialog';
    onSurfaceChange?.('dialog');
    closeButton.focus();
  };

  function closeDialog(
    { restoreFocus = true }: { readonly restoreFocus?: boolean } = {}
  ): void {
    if (!dialog.open) {
      return;
    }
    onSurfaceTransitionStart?.();
    closingTransaction = true;
    if (typeof dialog.close === 'function') {
      dialog.close();
    } else {
      dialog.removeAttribute('open');
    }
    closingTransaction = false;
    activeSurface = 'strip';
    onSurfaceChange?.('strip');
    if (!closingForDesktop && restoreFocus) {
      openButton.focus();
    }
  }

  const onDialogClose = (): void => {
    if (closingTransaction) {
      return;
    }
    if (activeSurface !== 'strip') {
      onSurfaceTransitionStart?.();
      activeSurface = 'strip';
      onSurfaceChange?.('strip');
    }
    if (closingForDesktop) {
      closingForDesktop = false;
      return;
    }
    openButton.focus();
  };

  const onDialogCancel = (event: Event): void => {
    event.preventDefault();
    closeDialog();
  };

  const onDialogClick = (event: MouseEvent): void => {
    if (event.target === dialog) {
      closeDialog();
    }
  };
  const onCloseButton = (): void => closeDialog();
  const onMediaChange = (): void => {
    moveForm();
    refresh();
  };

  form.addEventListener('change', onFormChange);
  openButton.addEventListener('click', openDialog);
  closeButton.addEventListener('click', onCloseButton);
  dialog.addEventListener('click', onDialogClick);
  dialog.addEventListener('cancel', onDialogCancel);
  dialog.addEventListener('close', onDialogClose);
  media.addEventListener('change', onMediaChange);
  moveForm();
  refresh();

  return {
    refresh,
    announce,
    getAnnouncementSurface: (surface = activeSurface) =>
      surface === 'dialog'
        ? {
            polite: dialogStatus,
            assertive: dialogAssertiveStatus
          }
        : {
            polite: status,
            assertive: assertiveStatus
          },
    close: closeDialog,
    setScenarioMode: (active) => {
      if (scenarioMode === active) {
        return;
      }
      const runtimeGroup = form.querySelector<HTMLElement>(
        '[data-environment-runtimes]'
      );
      if (
        active &&
        runtimeGroup?.contains(document.activeElement)
      ) {
        (form.elements.namedItem('locale') as HTMLSelectElement).focus();
      }
      scenarioMode = active;
      refresh();
    },
    dispose: () => {
      if (announcementFrame !== undefined) {
        window.cancelAnimationFrame(announcementFrame);
        announcementFrame = undefined;
      }
      form.removeEventListener('change', onFormChange);
      openButton.removeEventListener('click', openDialog);
      closeButton.removeEventListener('click', onCloseButton);
      dialog.removeEventListener('click', onDialogClick);
      dialog.removeEventListener('cancel', onDialogCancel);
      dialog.removeEventListener('close', onDialogClose);
      media.removeEventListener('change', onMediaChange);
      root.remove();
    }
  };
};
