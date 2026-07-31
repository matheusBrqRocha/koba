import {
  KOBA_RUNTIMES,
  KOBA_VIEWPORT_PRESETS,
  type EnvironmentState,
  type KobaBrand,
  type KobaRuntime,
  type KobaViewport
} from '@koba/contract';
import type { EnvironmentAvailability } from './environmentLayout';

interface EnvironmentBarOptions {
  readonly getState: () => EnvironmentState;
  readonly getAvailability: () => EnvironmentAvailability;
  readonly onChange: (state: EnvironmentState, announcement: string) => void;
}

export interface MountedEnvironmentBar {
  readonly refresh: () => void;
  readonly announce: (message: string) => void;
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

const summaryText = (
  state: EnvironmentState,
  availability?: EnvironmentAvailability
): string => {
  const participantCount = availability
    ? state.runtimes.filter((runtime) => availability[runtime].available).length
    : state.runtimes.length;
  return `${BRAND_LABELS[state.brand]} · ${state.theme === 'dark' ? 'Escuro' : 'Claro'} · ${
    KOBA_VIEWPORT_PRESETS[state.viewport].label
  } · Grid ${
    state.grid ? 'ligado' : 'desligado'
  } · ${participantCount} runtime${participantCount === 1 ? '' : 's'}`;
};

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
      <p class="koba-environment__status" role="status" aria-atomic="true" data-environment-status></p>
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
      <span class="koba-environment-field__label">Viewport</span>
      <select name="viewport" class="koba-environment-field__select">
        <option value="fluid">Janela atual</option>
        <option value="mobile">Mobile · 390 × 844</option>
        <option value="tablet">Tablet · 768 × 1024</option>
        <option value="desktop">Desktop · 1440 × 900</option>
      </select>
    </label>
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
    ? window.matchMedia('(min-width: 1240px)')
    : ({
        matches: true,
        media: '(min-width: 1240px)',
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
  onChange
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
  const openButton = root.querySelector<HTMLButtonElement>('[data-environment-open]')!;
  const closeButton = root.querySelector<HTMLButtonElement>('[data-environment-close]')!;
  const dialog = root.querySelector<HTMLDialogElement>('[data-environment-dialog]')!;
  const dialogContent = root.querySelector<HTMLElement>('[data-environment-dialog-content]')!;
  const media = safeMatchMedia();

  const refresh = (): void => {
    const state = getState();
    const availability = getAvailability();
    form.elements.namedItem('brand') &&
      ((form.elements.namedItem('brand') as HTMLSelectElement).value = state.brand);
    (form.elements.namedItem('viewport') as HTMLSelectElement).value =
      state.viewport;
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
    summary.textContent = summaryText(state, availability);
  };

  const moveForm = (): void => {
    const focusedControl = form.contains(document.activeElement)
      ? (document.activeElement as HTMLElement)
      : undefined;
    if (media.matches) {
      if (dialog.open) {
        typeof dialog.close === 'function' ? dialog.close() : dialog.removeAttribute('open');
      }
      desktop.append(form);
      inner.append(status);
      compact.hidden = true;
      focusedControl?.focus();
      return;
    }
    dialogContent.append(form);
    compact.hidden = false;
    if (focusedControl) {
      openButton.focus();
    }
  };

  const announce = (message: string): void => {
    status.textContent = '';
    window.requestAnimationFrame(() => {
      status.textContent = message;
    });
  };

  const onFormChange = (): void => {
    const previous = getState();
    const brand = (form.elements.namedItem('brand') as HTMLSelectElement)
      .value as KobaBrand;
    const theme = (form.elements.namedItem('theme') as HTMLInputElement).checked
      ? 'dark'
      : 'light';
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
      announce('Mantenha pelo menos uma runtime disponível como participante.');
      return;
    }

    const next: EnvironmentState = {
      version: 2,
      brand,
      theme,
      viewport,
      grid,
      runtimes
    };
    const changed =
      JSON.stringify(previous) !== JSON.stringify(next);
    if (changed) {
      onChange(next, `Ambiente atualizado: ${summaryText(next, availability)}.`);
    }
  };

  const openDialog = (): void => {
    dialogContent.append(status);
    if (typeof dialog.showModal === 'function') {
      dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
    closeButton.focus();
  };

  const closeDialog = (): void => {
    if (typeof dialog.close === 'function') {
      dialog.close();
    } else {
      dialog.removeAttribute('open');
      inner.append(status);
      openButton.focus();
    }
  };

  const onDialogClose = (): void => {
    inner.append(status);
    openButton.focus();
  };

  const onDialogClick = (event: MouseEvent): void => {
    if (event.target === dialog) {
      closeDialog();
    }
  };
  const onMediaChange = (): void => {
    moveForm();
    refresh();
  };

  form.addEventListener('change', onFormChange);
  openButton.addEventListener('click', openDialog);
  closeButton.addEventListener('click', closeDialog);
  dialog.addEventListener('click', onDialogClick);
  dialog.addEventListener('close', onDialogClose);
  media.addEventListener('change', onMediaChange);
  moveForm();
  refresh();

  return {
    refresh,
    announce,
    dispose: () => {
      form.removeEventListener('change', onFormChange);
      openButton.removeEventListener('click', openDialog);
      closeButton.removeEventListener('click', closeDialog);
      dialog.removeEventListener('click', onDialogClick);
      dialog.removeEventListener('close', onDialogClose);
      media.removeEventListener('change', onMediaChange);
      root.remove();
    }
  };
};
