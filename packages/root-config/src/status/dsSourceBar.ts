import type { ManifestSummary } from '@koba/contract';
import {
  createDsSourceFallbackSnapshot,
  createDsSourceController,
  DS_SOURCE_RETURN_MARKER_KEY,
  projectDsSourcePresentation
} from './dsSourceController';
import type {
  DsSourceCandidate,
  DsSourceClient,
  DsSourceController,
  DsSourceFailure,
  DsSourceIdentity,
  DsSourcePhase,
  DsSourceUiSnapshot
} from './dsSourceTypes';

const BAR_ID = 'koba-ds-source';
const DETAILS_ID = 'koba-ds-source-details';
interface MountOptions {
  controller?: DsSourceController;
  managed?: boolean;
  client?: DsSourceClient;
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  reload?: () => void;
  currentUrl?: () => string;
  requestFrame?: (callback: FrameRequestCallback) => number;
  cancelFrame?: (handle: number) => void;
  wait?: (milliseconds: number) => Promise<void>;
  manifestSummary?: ManifestSummary;
}

export interface MountedDsSourceBar {
  render(snapshot: DsSourceUiSnapshot): void;
  handleAnnouncement(
    announcement: NonNullable<DsSourceUiSnapshot['announcement']>
  ): void;
  getAnnouncementSurface(): {
    readonly polite: HTMLElement;
    readonly assertive: HTMLElement;
  };
  dispose(): void;
}

export interface MountedDsSourceLoadingBar {
  dispose(): void;
}

interface BarElements {
  root: HTMLElement;
  identity: HTMLElement;
  activeBadge: HTMLSpanElement;
  activeLabel: HTMLSpanElement;
  activeMeta: HTMLSpanElement;
  controls: HTMLDivElement;
  selectField: HTMLDivElement;
  select: HTMLSelectElement;
  pending: HTMLSpanElement;
  apply: HTMLButtonElement;
  detailsToggle: HTMLButtonElement;
  details: HTMLDivElement;
  identityDetails: HTMLDListElement;
  packageList: HTMLUListElement;
  status: HTMLParagraphElement;
  assertiveStatus: HTMLParagraphElement;
  alert: HTMLDivElement;
  noticeIcon: HTMLSpanElement;
  alertMessage: HTMLParagraphElement;
  recoveryMessage: HTMLParagraphElement;
  retry: HTMLButtonElement;
  failureToggle: HTMLButtonElement;
  failureDetails: HTMLDivElement;
  failureCode: HTMLParagraphElement;
  failureDiagnostics: HTMLUListElement;
}

const element = <K extends keyof HTMLElementTagNameMap>(
  tagName: K,
  className?: string,
  text?: string
): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tagName);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
};

const setText = (node: HTMLElement, value: string): void => {
  if (node.textContent !== value) {
    node.textContent = value;
  }
};

const createBarElements = (): BarElements => {
  const root = element('aside', 'koba-ds-source');
  root.id = BAR_ID;
  root.setAttribute('aria-label', 'Origem do Design System');

  const inner = element('div', 'koba-ds-source__inner');
  const identity = element('section', 'koba-ds-source__identity');
  identity.setAttribute('aria-labelledby', 'koba-ds-source-active-title');

  const identityTitle = element(
    'span',
    'koba-ds-source__field-label',
    'Origem ativa'
  );
  identityTitle.id = 'koba-ds-source-active-title';
  const identityValue = element('div', 'koba-ds-source__identity-value');
  const activeBadge = element('span', 'koba-ds-source__badge');
  const activeLabel = element('span', 'koba-ds-source__active-label');
  const activeMeta = element('span', 'koba-ds-source__meta');
  identityValue.append(activeBadge, activeLabel);
  identity.append(identityTitle, identityValue, activeMeta);

  const controls = element('div', 'koba-ds-source__controls');
  const selectField = element('div', 'koba-ds-source__select-field');
  const selectLabel = element('label', 'koba-ds-source__field-label', 'Usar origem');
  const select = element('select', 'koba-ds-source__select');
  select.id = 'koba-ds-source-selection';
  select.name = 'koba-ds-source-selection';
  selectLabel.htmlFor = select.id;
  const pending = element('span', 'koba-ds-source__pending');
  selectField.append(selectLabel, select, pending);

  const apply = element(
    'button',
    'koba-ds-source__button koba-ds-source__button--primary',
    'Aplicar origem e recarregar Koba'
  );
  apply.type = 'button';

  const detailsToggle = element(
    'button',
    'koba-ds-source__button koba-ds-source__button--secondary',
    'Ver detalhes'
  );
  detailsToggle.type = 'button';
  detailsToggle.setAttribute('aria-controls', DETAILS_ID);
  detailsToggle.setAttribute('aria-expanded', 'false');

  controls.append(selectField, apply, detailsToggle);

  const status = element('p', 'koba-ds-source__status');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-atomic', 'true');
  status.tabIndex = -1;

  const alert = element('div', 'koba-ds-source__alert');
  alert.dataset.sourceFailure = 'true';
  alert.tabIndex = -1;
  alert.hidden = true;
  const alertMessage = element('p', 'koba-ds-source__alert-message');
  alertMessage.id = 'koba-ds-source-failure-message';
  const recoveryMessage = element('p', 'koba-ds-source__recovery-message');
  recoveryMessage.id = 'koba-ds-source-recovery-message';
  const noticeIcon = element('span', 'koba-ds-source__notice-icon');
  noticeIcon.setAttribute('aria-hidden', 'true');
  const noticeText = element('div', 'koba-ds-source__notice-text');
  noticeText.append(alertMessage, recoveryMessage);
  const noticeCopy = element('div', 'koba-ds-source__notice-copy');
  noticeCopy.append(noticeIcon, noticeText);
  const retry = element(
    'button',
    'koba-ds-source__button koba-ds-source__button--retry',
    'Tentar novamente'
  );
  retry.type = 'button';
  retry.setAttribute(
    'aria-describedby',
    `${alertMessage.id} ${recoveryMessage.id}`
  );
  retry.hidden = true;
  const failureToggle = element(
    'button',
    'koba-ds-source__button koba-ds-source__button--diagnostics',
    'Ver diagnóstico'
  );
  failureToggle.type = 'button';
  failureToggle.setAttribute('aria-controls', 'koba-ds-source-failure-details');
  failureToggle.setAttribute('aria-expanded', 'false');
  failureToggle.hidden = true;
  const alertActions = element('div', 'koba-ds-source__alert-actions');
  alertActions.append(retry, failureToggle);
  const failureDetails = element('div', 'koba-ds-source__failure-details');
  failureDetails.id = 'koba-ds-source-failure-details';
  failureDetails.hidden = true;
  const failureCode = element('p', 'koba-ds-source__failure-code');
  const failureDiagnostics = element('ul', 'koba-ds-source__failure-diagnostics');
  failureDetails.append(failureCode, failureDiagnostics);
  alert.append(noticeCopy, alertActions, failureDetails);

  const assertiveStatus = element(
    'p',
    'koba-sr-only koba-ds-source__assertive-status'
  );
  assertiveStatus.setAttribute('role', 'alert');
  assertiveStatus.setAttribute('aria-atomic', 'true');

  const details = element('div', 'koba-ds-source__details');
  details.id = DETAILS_ID;
  details.hidden = true;
  const identityDetailsTitle = element(
    'h2',
    'koba-ds-source__details-title',
    'Identidade da origem ativa'
  );
  const identityDetails = element('dl', 'koba-ds-source__identity-details');
  const detailsTitle = element('h3', 'koba-ds-source__details-title', 'Pacotes da origem ativa');
  const packageList = element('ul', 'koba-ds-source__packages');
  details.append(identityDetailsTitle, identityDetails, detailsTitle, packageList);

  inner.append(identity, controls, status, assertiveStatus, alert, details);
  root.append(inner);

  return {
    root,
    identity,
    activeBadge,
    activeLabel,
    activeMeta,
    controls,
    selectField,
    select,
    pending,
    apply,
    detailsToggle,
    details,
    identityDetails,
    packageList,
    status,
    assertiveStatus,
    alert,
    noticeIcon,
    alertMessage,
    recoveryMessage,
    retry,
    failureToggle,
    failureDetails,
    failureCode,
    failureDiagnostics
  };
};

const renderLoadingState = (elements: BarElements): void => {
  elements.root.dataset.phase = 'loading';
  elements.root.dataset.sourceState = 'busy';
  elements.identity.setAttribute('aria-busy', 'true');
  setText(elements.activeBadge, 'Origem');
  setText(elements.activeLabel, 'Identificando origem do Design System');
  setText(elements.activeMeta, 'Aguarde a confirmação do supervisor do Koba.');
  setText(elements.status, 'Identificando origem do Design System…');
  elements.controls.hidden = false;
  elements.controls.inert = true;
  elements.controls.setAttribute('aria-hidden', 'true');
  elements.controls.setAttribute('aria-busy', 'true');
  elements.select.disabled = true;
  elements.apply.disabled = true;
  elements.detailsToggle.disabled = true;
  elements.alert.hidden = true;
  elements.details.hidden = true;
};

const sourceKindLabel = (source: DsSourceIdentity): string =>
  source.kind === 'local' ? 'Local' : 'Publicado';

const sourceMeta = (source: DsSourceIdentity): string => {
  if (source.kind === 'published') {
    return source.fingerprint ? `Fingerprint ${source.fingerprint}` : 'Profile publicado';
  }

  const metadata = [
    source.branch,
    source.commit ? `@${source.commit.slice(0, 8)}` : undefined,
    source.dirty === true ? 'alterações locais' : source.dirty === false ? 'checkout limpo' : undefined,
    source.buildFresh === true
      ? 'build atualizado'
      : source.buildFresh === false
        ? 'build defasado'
        : undefined
  ].filter(Boolean);
  return metadata.join(' · ');
};

const phaseMessage = (phase: DsSourcePhase): string => {
  switch (phase) {
    case 'preparing':
      return 'Preparando os cinco pacotes da origem selecionada…';
    case 'validating':
      return 'Validando manifesto, entrypoints, assets e wrappers…';
    case 'restarting':
      return 'Reiniciando o Koba com a origem validada…';
    case 'rollback':
      return 'Restaurando a origem anterior…';
    case 'fatal':
      return 'O Koba não conseguiu restaurar a origem anterior.';
    default:
      return '';
  }
};

const diagnosticText = (
  diagnostic: DsSourceFailure['diagnostics'][number]
): string =>
  typeof diagnostic === 'string'
    ? diagnostic
    : `${diagnostic.packageName ? `${diagnostic.packageName}: ` : ''}${diagnostic.message}`;

const updateIdentityDetails = (
  elements: BarElements,
  active: DsSourceIdentity
): void => {
  const entries = [
    ['Tipo', sourceKindLabel(active)],
    ['Origem', active.label],
    active.branch ? ['Branch', active.branch] : undefined,
    active.commit ? ['Commit', active.commit] : undefined,
    active.dirty !== undefined
      ? ['Checkout', active.dirty ? 'Com alterações locais' : 'Limpo']
      : undefined,
    active.buildFresh !== undefined
      ? ['Build', active.buildFresh ? 'Atualizado' : 'Defasado']
      : undefined,
    active.fingerprint ? ['Fingerprint', active.fingerprint] : undefined,
    active.manifest
      ? ['Componentes', String(active.manifest.componentCount)]
      : undefined,
    active.manifest
      ? [
          'Cobertura',
          `WC ${active.manifest.runtimes.wc.available}/${active.manifest.componentCount} · React ${active.manifest.runtimes.react.available}/${active.manifest.componentCount} · Angular ${active.manifest.runtimes.angular.available}/${active.manifest.componentCount}`
        ]
      : undefined
  ].filter((entry): entry is string[] => Boolean(entry));
  const signature = JSON.stringify(entries);
  if (elements.identityDetails.dataset.identity === signature) {
    return;
  }

  elements.identityDetails.dataset.identity = signature;
  elements.identityDetails.replaceChildren(
    ...entries.flatMap(([term, description]) => {
      const label = element('dt', 'koba-ds-source__identity-term', term);
      const value = element('dd', 'koba-ds-source__identity-description', description);
      return [label, value];
    })
  );
};

const updatePackages = (elements: BarElements, active: DsSourceIdentity): void => {
  const signature = JSON.stringify(active.packages);
  if (elements.packageList.dataset.packages === signature) {
    return;
  }
  elements.packageList.dataset.packages = signature;
  const rows = active.packages.map((packageSummary) => {
    const item = element('li', 'koba-ds-source__package');
    const name = element('code', 'koba-ds-source__package-name', packageSummary.name);
    const metadata = element(
      'span',
      'koba-ds-source__package-meta',
      `${packageSummary.version} · ${packageSummary.source}`
    );
    item.append(name, metadata);
    if (packageSummary.integrity) {
      item.append(
        element('span', 'koba-ds-source__package-integrity', packageSummary.integrity)
      );
    }
    return item;
  });

  elements.packageList.replaceChildren(...rows);
  const hasDetails = rows.length > 0;
  elements.detailsToggle.hidden = !hasDetails;
  if (!hasDetails) {
    elements.details.hidden = true;
    elements.detailsToggle.setAttribute('aria-expanded', 'false');
  }
};

const updateFailureDetails = (
  elements: BarElements,
  failure: DsSourceFailure
): void => {
  setText(
    elements.failureCode,
    `Código ${failure.code} · etapa ${failure.stage}`
  );
  elements.failureDiagnostics.replaceChildren(
    ...failure.diagnostics.map((diagnostic) =>
      element('li', undefined, diagnosticText(diagnostic))
    )
  );
  elements.failureToggle.hidden = false;
};

const updateCandidates = (
  select: HTMLSelectElement,
  candidates: readonly DsSourceCandidate[],
  selectedId: string
): void => {
  const signature = candidates
    .map((candidate) => `${candidate.id}:${candidate.label}:${candidate.availability}`)
    .join('|');
  if (select.dataset.candidates !== signature) {
    const options = candidates.map((candidate) => {
      const option = element('option');
      option.value = candidate.id;
      option.textContent = candidate.label;
      option.disabled = candidate.availability !== 'selectable';
      return option;
    });
    select.replaceChildren(...options);
    select.dataset.candidates = signature;
  }
  select.value = selectedId;
};

const insertBar = (root: HTMLElement): void => {
  const previous = document.getElementById(BAR_ID);
  previous?.remove();

  const slot = document.getElementById('koba-ds-source-slot');
  if (slot) {
    slot.append(root);
    return;
  }

  const header = document.querySelector('.koba-header');
  if (header) {
    header.insertAdjacentElement('afterend', root);
    return;
  }

  const skipLink = document.querySelector('.koba-skip-link');
  if (skipLink) {
    skipLink.insertAdjacentElement('afterend', root);
    return;
  }

  document.body.prepend(root);
};

export const mountDsSourceLoadingBar = (): MountedDsSourceLoadingBar => {
  const elements = createBarElements();
  insertBar(elements.root);
  renderLoadingState(elements);
  return {
    dispose: () => elements.root.remove()
  };
};

export const mountDsSourceBar = async ({
  controller,
  managed = false,
  client,
  storage = window.sessionStorage,
  reload = () => window.location.reload(),
  currentUrl = () => `${window.location.pathname}${window.location.search}${window.location.hash}`,
  requestFrame = window.requestAnimationFrame.bind(window),
  cancelFrame = window.cancelAnimationFrame.bind(window),
  wait = (milliseconds) =>
    new Promise((resolve) => window.setTimeout(resolve, milliseconds)),
  manifestSummary
}: MountOptions = {}): Promise<MountedDsSourceBar> => {
  const elements = createBarElements();
  insertBar(elements.root);
  renderLoadingState(elements);
  const ownsController = !controller;
  let sourceController: DsSourceController;
  try {
    sourceController =
      controller ??
      (await createDsSourceController({
        ...(client ? { client } : {}),
        storage,
        reload,
        currentUrl,
        wait
      }));
  } catch (error) {
    elements.root.remove();
    throw error;
  }

  let lastFailureAnnouncement = '';
  let lastAssertiveEventId = '';
  let lastPoliteTerminalEventId = '';
  let retryFocusPending = false;
  let retryProgressFocused = false;
  let disposed = false;
  let lastRenderedSnapshot = sourceController.getSnapshot();
  const focusFrames = new Set<number>();

  const scheduleFocus = (target: HTMLElement): void => {
    let firedSynchronously = false;
    let frameId = -1;
    frameId = requestFrame(() => {
      firedSynchronously = true;
      focusFrames.delete(frameId);
      if (!disposed && elements.root.isConnected && target.isConnected) {
        target.focus();
      }
    });
    if (!firedSynchronously) {
      focusFrames.add(frameId);
    }
  };

  const render = (uiSnapshot: DsSourceUiSnapshot): void => {
    lastRenderedSnapshot = uiSnapshot;
    const snapshot =
      uiSnapshot.source.active.manifest || !manifestSummary
        ? uiSnapshot.source
        : {
            ...uiSnapshot.source,
            active: {
              ...uiSnapshot.source.active,
              manifest: manifestSummary
            }
          };
    const active = snapshot.active;
    const busy = uiSnapshot.busy;
    const presentation = projectDsSourcePresentation({
      ...uiSnapshot,
      source: snapshot
    });

    elements.root.dataset.mode = snapshot.mode;
    elements.root.dataset.phase = snapshot.phase;
    elements.root.dataset.sourceState = presentation.kind;
    elements.root.dataset.sourceInvalid = String(
      presentation.kind === 'failure'
    );
    elements.identity.setAttribute('aria-busy', String(presentation.ariaBusy));
    elements.activeBadge.className = `koba-ds-source__badge koba-ds-source__badge--${active.kind}`;
    setText(elements.activeBadge, sourceKindLabel(active));
    setText(elements.activeLabel, active.label);
    setText(elements.activeMeta, sourceMeta(active));
    updateIdentityDetails(elements, active);
    updatePackages(elements, active);

    const isDev = snapshot.mode === 'dev';
    elements.controls.hidden = false;
    elements.controls.inert = false;
    elements.controls.removeAttribute('aria-hidden');
    elements.detailsToggle.disabled = false;
    elements.selectField.hidden = !isDev;
    elements.apply.hidden = !isDev;

    if (isDev) {
      updateCandidates(
        elements.select,
        snapshot.candidates,
        uiSnapshot.selectedCandidateId
      );
      const hasPendingSelection = uiSnapshot.selectedCandidateId !== active.id;
      setText(
        elements.pending,
        hasPendingSelection
          ? `Alteração pendente. A origem ativa continua ${active.label}.`
          : 'Nenhuma alteração pendente.'
      );

      elements.select.disabled = busy;
      elements.apply.disabled = !uiSnapshot.canApply;
      if (busy) {
        elements.apply.setAttribute('aria-disabled', 'true');
        setText(
          elements.apply,
          presentation.kind === 'busy'
            ? presentation.message
            : 'Aplicar origem e recarregar Koba'
        );
      } else {
        elements.apply.removeAttribute('aria-disabled');
        setText(elements.apply, 'Aplicar origem e recarregar Koba');
      }
      elements.controls.setAttribute('aria-busy', String(busy));
    } else {
      elements.controls.removeAttribute('aria-busy');
    }

    const edge = uiSnapshot.announcement;
    const progress =
      presentation.kind === 'busy'
        ? presentation.message
        : snapshot.operation?.message || phaseMessage(snapshot.phase);
    if (!managed && progress) {
      setText(elements.status, progress);
      lastPoliteTerminalEventId = '';
    } else if (
      !managed &&
      !busy &&
      !edge &&
      !lastPoliteTerminalEventId &&
      presentation.kind !== 'failure'
    ) {
      setText(elements.status, '');
    }

    const failure = snapshot.lastFailure;
    const hasPersistentNotice =
      presentation.kind === 'failure' || presentation.kind === 'stale';
    if (hasPersistentNotice) {
      const noticeSignature = `${presentation.kind}:${presentation.message}:${presentation.recovery ?? ''}:${failure?.code ?? ''}:${JSON.stringify(failure?.diagnostics ?? [])}`;
      if (noticeSignature !== lastFailureAnnouncement) {
        setText(elements.noticeIcon, presentation.kind === 'stale' ? '⚠' : '!');
        setText(elements.alertMessage, presentation.message);
        setText(elements.recoveryMessage, presentation.recovery ?? '');
        if (failure) {
          updateFailureDetails(elements, failure);
        } else {
          elements.failureToggle.hidden = true;
          elements.failureToggle.setAttribute('aria-expanded', 'false');
          elements.failureDetails.hidden = true;
          setText(elements.failureCode, '');
          elements.failureDiagnostics.replaceChildren();
        }
        lastFailureAnnouncement = noticeSignature;
      }
      elements.alert.hidden = false;
      elements.alert.dataset.sourceNotice = presentation.kind;
      elements.retry.hidden = !uiSnapshot.canRetry;
      elements.root.setAttribute(
        'aria-describedby',
        elements.recoveryMessage.id
      );
    } else {
      elements.alert.hidden = true;
      delete elements.alert.dataset.sourceNotice;
      elements.retry.hidden = true;
      elements.failureToggle.hidden = true;
      elements.failureToggle.setAttribute('aria-expanded', 'false');
      elements.failureDetails.hidden = true;
      setText(elements.alertMessage, '');
      setText(elements.recoveryMessage, '');
      setText(elements.failureCode, '');
      elements.failureDiagnostics.replaceChildren();
      lastFailureAnnouncement = '';
      if (!managed) {
        setText(elements.assertiveStatus, '');
      }
      elements.root.removeAttribute('aria-describedby');
    }

    if (!managed && edge?.kind === 'failure') {
      setText(elements.status, '');
      lastPoliteTerminalEventId = '';
      if (edge.eventId !== lastAssertiveEventId) {
        setText(elements.assertiveStatus, edge.message);
        lastAssertiveEventId = edge.eventId;
      }
      if (retryFocusPending) {
        retryFocusPending = false;
        retryProgressFocused = false;
        scheduleFocus(uiSnapshot.canRetry ? elements.retry : elements.alert);
      }
    } else if (!managed && edge) {
      setText(elements.status, edge.message);
      if (edge.kind === 'success' || edge.kind === 'confirmation') {
        lastPoliteTerminalEventId = edge.eventId;
      }
      if (
        retryFocusPending &&
        edge.kind === 'progress' &&
        !retryProgressFocused
      ) {
        retryProgressFocused = true;
        scheduleFocus(elements.status);
      }
      if (retryFocusPending && edge.kind === 'success') {
        retryFocusPending = false;
        retryProgressFocused = false;
        scheduleFocus(elements.status);
      }
      if (edge.kind === 'confirmation') {
        scheduleFocus(elements.status);
      }
    }

  };

  const onSelectChange = (): void => {
    lastPoliteTerminalEventId = '';
    sourceController.selectCandidate(elements.select.value);
    const nextSnapshot = sourceController.getSnapshot();
    const selectedCandidate = nextSnapshot.source.candidates.find(
      (candidate) => candidate.id === nextSnapshot.selectedCandidateId
    );
    if (
      !managed &&
      nextSnapshot.selectedCandidateId !== nextSnapshot.source.active.id
    ) {
      setText(
        elements.status,
        `Seleção pendente: ${selectedCandidate?.label ?? nextSnapshot.selectedCandidateId}. Use “Aplicar origem e recarregar Koba” para continuar.`
      );
    }
  };

  const onDetailsToggle = (): void => {
    const expanded = elements.detailsToggle.getAttribute('aria-expanded') === 'true';
    elements.detailsToggle.setAttribute('aria-expanded', String(!expanded));
    elements.details.hidden = expanded;
    setText(elements.detailsToggle, expanded ? 'Ver detalhes' : 'Ocultar detalhes');
  };

  const onRetry = (): void => {
    retryFocusPending = document.activeElement === elements.retry;
    retryProgressFocused = false;
    void sourceController.retry();
  };

  const onFailureToggle = (): void => {
    const expanded =
      elements.failureToggle.getAttribute('aria-expanded') === 'true';
    elements.failureToggle.setAttribute('aria-expanded', String(!expanded));
    elements.failureDetails.hidden = expanded;
    setText(
      elements.failureToggle,
      expanded ? 'Ver diagnóstico' : 'Ocultar diagnóstico'
    );
  };

  const onApply = (event: Event): void => {
    if (elements.apply.getAttribute('aria-disabled') === 'true') {
      event.preventDefault();
      return;
    }
    void sourceController.applySelection();
  };

  elements.select.addEventListener('change', onSelectChange);
  elements.apply.addEventListener('click', onApply);
  elements.detailsToggle.addEventListener('click', onDetailsToggle);
  elements.retry.addEventListener('click', onRetry);
  elements.failureToggle.addEventListener('click', onFailureToggle);

  const unsubscribe = managed
    ? () => {}
    : sourceController.subscribe(render);

  if (managed) {
    setText(elements.status, '');
    setText(elements.assertiveStatus, '');
  }

  return {
    render,
    handleAnnouncement: (edge) => {
      if (!managed) {
        return;
      }
      if (edge.kind === 'failure' && retryFocusPending) {
        retryFocusPending = false;
        retryProgressFocused = false;
        (lastRenderedSnapshot.canRetry ? elements.retry : elements.alert).focus();
      } else if (
        edge.kind === 'progress' &&
        retryFocusPending &&
        !retryProgressFocused
      ) {
        retryProgressFocused = true;
        elements.status.focus();
      } else if (edge.kind === 'success' && retryFocusPending) {
        retryFocusPending = false;
        retryProgressFocused = false;
        elements.status.focus();
      } else if (edge.kind === 'confirmation') {
        elements.status.focus();
      }
    },
    getAnnouncementSurface: () => ({
      polite: elements.status,
      assertive: elements.assertiveStatus
    }),
    dispose: () => {
      disposed = true;
      focusFrames.forEach((frameId) => cancelFrame(frameId));
      focusFrames.clear();
      unsubscribe();
      if (ownsController) {
        sourceController.dispose();
      }
      elements.select.removeEventListener('change', onSelectChange);
      elements.apply.removeEventListener('click', onApply);
      elements.detailsToggle.removeEventListener('click', onDetailsToggle);
      elements.retry.removeEventListener('click', onRetry);
      elements.failureToggle.removeEventListener('click', onFailureToggle);
      elements.root.remove();
    }
  };
};

export const dsSourceBarInternals = {
  BAR_ID,
  RETURN_MARKER_KEY: DS_SOURCE_RETURN_MARKER_KEY,
  fallbackSnapshot: createDsSourceFallbackSnapshot,
  phaseMessage,
  sourceMeta
};
