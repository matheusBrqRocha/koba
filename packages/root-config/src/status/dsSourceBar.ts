import { createDsSourceClient } from './dsSourceClient';
import type { ManifestSummary } from '@koba/contract';
import type {
  DsSourceCandidate,
  DsSourceClient,
  DsSourceFailure,
  DsSourceIdentity,
  DsSourcePhase,
  DsSourceSnapshot
} from './dsSourceTypes';

const BAR_ID = 'koba-ds-source';
const DETAILS_ID = 'koba-ds-source-details';
const RETURN_MARKER_KEY = 'koba:ds-source:return';

interface ReturnMarker {
  url: string;
  message: string;
}

interface MountOptions {
  client?: DsSourceClient;
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  reload?: () => void;
  currentUrl?: () => string;
  requestFrame?: (callback: FrameRequestCallback) => number;
  wait?: (milliseconds: number) => Promise<void>;
  manifestSummary?: ManifestSummary;
}

export interface MountedDsSourceBar {
  dispose(): void;
}

interface BarElements {
  root: HTMLElement;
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
  alert: HTMLDivElement;
  alertMessage: HTMLParagraphElement;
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
  alert.setAttribute('role', 'alert');
  alert.setAttribute('aria-atomic', 'true');
  alert.tabIndex = -1;
  alert.hidden = true;
  const alertMessage = element('p', 'koba-ds-source__alert-message');
  const retry = element(
    'button',
    'koba-ds-source__button koba-ds-source__button--retry',
    'Tentar novamente'
  );
  retry.type = 'button';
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
  alert.append(alertMessage, alertActions, failureDetails);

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

  inner.append(identity, controls, status, alert, details);
  root.append(inner);

  return {
    root,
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
    alert,
    alertMessage,
    retry,
    failureToggle,
    failureDetails,
    failureCode,
    failureDiagnostics
  };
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

const failureMessage = (failure: DsSourceFailure): string => {
  const preservation = failure.previousSourcePreserved
    ? 'A origem anterior continua ativa.'
    : 'Não foi possível comprovar a restauração da origem anterior.';
  return `${failure.message} ${preservation}`;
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

const fallbackSnapshot = (message: string): DsSourceSnapshot => ({
  schemaVersion: 1,
  mode: 'build-readonly',
  revision: 0,
  phase: 'failed',
  active: {
    kind: 'local',
    id: 'unavailable',
    label: 'Origem indisponível',
    packages: []
  },
  candidates: [],
  lastFailure: {
    code: 'SOURCE_STATUS_UNAVAILABLE',
    stage: 'resolve',
    message,
    previousSourcePreserved: false,
    retryable: false,
    diagnostics: []
  }
});

const readReturnMarker = (
  storage: Pick<Storage, 'getItem' | 'removeItem'>,
  currentUrl: string
): ReturnMarker | null => {
  const raw = storage.getItem(RETURN_MARKER_KEY);
  if (!raw) {
    return null;
  }
  storage.removeItem(RETURN_MARKER_KEY);
  try {
    const marker = JSON.parse(raw) as ReturnMarker;
    return marker.url === currentUrl && marker.message ? marker : null;
  } catch {
    return null;
  }
};

export const mountDsSourceBar = async ({
  client = createDsSourceClient(),
  storage = window.sessionStorage,
  reload = () => window.location.reload(),
  currentUrl = () => `${window.location.pathname}${window.location.search}${window.location.hash}`,
  requestFrame = window.requestAnimationFrame.bind(window),
  wait = (milliseconds) =>
    new Promise((resolve) => window.setTimeout(resolve, milliseconds)),
  manifestSummary
}: MountOptions = {}): Promise<MountedDsSourceBar> => {
  const elements = createBarElements();
  insertBar(elements.root);

  let snapshot: DsSourceSnapshot;
  try {
    snapshot = await client.inspect();
  } catch {
    snapshot = fallbackSnapshot(
      'Não foi possível identificar a origem do Design System. Verifique o supervisor do Koba.'
    );
  }

  let selectedId = snapshot.active.id;
  let failedCandidateId: string | null = null;
  let applying = false;
  let disposed = false;
  let lastFailureAnnouncement = '';

  const render = (nextSnapshot: DsSourceSnapshot): void => {
    snapshot =
      nextSnapshot.active.manifest || !manifestSummary
        ? nextSnapshot
        : {
            ...nextSnapshot,
            active: {
              ...nextSnapshot.active,
              manifest: manifestSummary
            }
          };
    const active = snapshot.active;
    const busy =
      applying ||
      ['preparing', 'validating', 'restarting', 'rollback'].includes(snapshot.phase);

    elements.root.dataset.mode = snapshot.mode;
    elements.root.dataset.phase = snapshot.phase;
    elements.activeBadge.className = `koba-ds-source__badge koba-ds-source__badge--${active.kind}`;
    setText(elements.activeBadge, sourceKindLabel(active));
    setText(elements.activeLabel, active.label);
    setText(elements.activeMeta, sourceMeta(active));
    updateIdentityDetails(elements, active);
    updatePackages(elements, active);

    const isDev = snapshot.mode === 'dev';
    elements.controls.hidden = false;
    elements.selectField.hidden = !isDev;
    elements.apply.hidden = !isDev;

    if (isDev) {
      updateCandidates(elements.select, snapshot.candidates, selectedId);
      const hasPendingSelection = selectedId !== active.id;
      setText(
        elements.pending,
        hasPendingSelection
          ? `Alteração pendente. A origem ativa continua ${active.label}.`
          : 'Nenhuma alteração pendente.'
      );

      elements.select.disabled = busy;
      elements.apply.disabled = !hasPendingSelection && !busy;
      if (busy) {
        elements.apply.setAttribute('aria-disabled', 'true');
        setText(elements.apply, phaseMessage(snapshot.phase) || 'Aplicando origem…');
      } else {
        elements.apply.removeAttribute('aria-disabled');
        setText(elements.apply, 'Aplicar origem e recarregar Koba');
      }
      elements.controls.setAttribute('aria-busy', String(busy));
    } else {
      elements.controls.removeAttribute('aria-busy');
    }

    const progress = snapshot.operation?.message || phaseMessage(snapshot.phase);
    if (progress) {
      setText(elements.status, progress);
    } else if (!applying) {
      setText(elements.status, '');
    }

    const failure = snapshot.lastFailure;
    if (failure) {
      const announcement = `${failure.code}:${failure.message}:${failure.previousSourcePreserved}:${failure.candidateId ?? ''}:${JSON.stringify(failure.diagnostics)}`;
      if (announcement !== lastFailureAnnouncement) {
        setText(elements.alertMessage, failureMessage(failure));
        updateFailureDetails(elements, failure);
        if (
          failure.candidateId &&
          snapshot.candidates.some(
            (candidate) =>
              candidate.id === failure.candidateId &&
              candidate.availability === 'selectable'
          )
        ) {
          failedCandidateId = failure.candidateId;
        }
        lastFailureAnnouncement = announcement;
      }
      elements.alert.hidden = false;
      elements.retry.hidden = !(
        failure.retryable &&
        snapshot.mode === 'dev' &&
        failedCandidateId &&
        !busy &&
        failure.code !== 'BUSY'
      );
    } else {
      elements.alert.hidden = true;
      elements.retry.hidden = true;
      elements.failureToggle.hidden = true;
      elements.failureToggle.setAttribute('aria-expanded', 'false');
      elements.failureDetails.hidden = true;
      setText(elements.alertMessage, '');
      setText(elements.failureCode, '');
      elements.failureDiagnostics.replaceChildren();
      lastFailureAnnouncement = '';
    }
  };

  const storeReloadMarker = (
    active: DsSourceIdentity,
    message = `${active.label} está ativa. O Koba foi recarregado com a origem validada.`
  ): void => {
    storage.setItem(
      RETURN_MARKER_KEY,
      JSON.stringify({
        url: currentUrl(),
        message
      } satisfies ReturnMarker)
    );
  };

  const waitForStableSnapshot = async (
    maxAttempts = 400
  ): Promise<DsSourceSnapshot | null> => {
    for (let attempt = 0; attempt < maxAttempts && !disposed; attempt += 1) {
      await wait(500);
      if (disposed) {
        return null;
      }
      try {
        const inspected = await client.inspect();
        render(inspected);
        if (
          !['preparing', 'validating', 'restarting', 'rollback'].includes(
            inspected.phase
          )
        ) {
          return inspected;
        }
      } catch {
        // Uma indisponibilidade breve durante restart é esperada.
      }
    }
    return null;
  };

  const applySelection = async (): Promise<void> => {
    if (
      applying ||
      snapshot.mode !== 'dev' ||
      selectedId === snapshot.active.id
    ) {
      return;
    }

    applying = true;
    failedCandidateId = selectedId;
    const previousActiveId = snapshot.active.id;
    const retryHadFocus = document.activeElement === elements.retry;
    render({
      ...snapshot,
      phase: 'preparing',
      lastFailure: undefined,
      operation: {
        id: `browser-${Date.now()}`,
        phase: 'preparing',
        message: phaseMessage('preparing'),
        candidateId: selectedId
      }
    });
    if (retryHadFocus) {
      requestFrame(() => elements.status.focus());
    }

    try {
      const result = await client.activate(
        {
          candidateId: selectedId,
          expectedRevision: snapshot.revision
        },
        (progressSnapshot) => render(progressSnapshot)
      );

      if (!result.ok) {
        const failedSnapshot = {
          ...result.snapshot,
          lastFailure: result.failure
        };
        render(failedSnapshot);
        if (result.failure.code === 'BUSY') {
          const stableSnapshot = await waitForStableSnapshot();
          if (
            stableSnapshot &&
            stableSnapshot.active.id !== previousActiveId
          ) {
            storeReloadMarker(
              stableSnapshot.active,
              `${stableSnapshot.active.label} foi ativada por outra operação. O Koba foi recarregado com a origem confirmada.`
            );
            reload();
          }
        }
        return;
      }

      render(result.snapshot);
      if (!result.changed) {
        selectedId = result.snapshot.active.id;
        setText(elements.status, 'A origem selecionada já estava ativa.');
        return;
      }

      storeReloadMarker(result.snapshot.active);
      reload();
    } catch {
      const inspected = await waitForStableSnapshot(20);
      if (
        inspected &&
        inspected.phase === 'ready' &&
        inspected.active.id === selectedId
      ) {
        storeReloadMarker(
          inspected.active,
          `${inspected.active.label} está ativa. A confirmação foi recuperada após uma interrupção de comunicação.`
        );
        reload();
        return;
      }
      if (inspected?.lastFailure) {
        render(inspected);
        return;
      }
      render({
        ...(inspected ?? snapshot),
        phase: 'failed',
        lastFailure: {
          code: 'ACTIVATION_REQUEST_FAILED',
          stage: 'restart',
          message:
            'A comunicação com o supervisor foi interrompida e o estado final da troca não pôde ser confirmado.',
          previousSourcePreserved:
            inspected?.active.id === previousActiveId,
          retryable: true,
          candidateId: selectedId,
          diagnostics: []
        }
      });
    } finally {
      applying = false;
      if (!disposed) {
        render(snapshot);
      }
    }
  };

  const onSelectChange = (): void => {
    selectedId = elements.select.value;
    render(snapshot);
    const selectedCandidate = snapshot.candidates.find(
      (candidate) => candidate.id === selectedId
    );
    if (selectedId !== snapshot.active.id) {
      setText(
        elements.status,
        `Seleção pendente: ${selectedCandidate?.label ?? selectedId}. Use “Aplicar origem e recarregar Koba” para continuar.`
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
    if (failedCandidateId) {
      selectedId = failedCandidateId;
      render(snapshot);
      void applySelection();
    }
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
    void applySelection();
  };

  elements.select.addEventListener('change', onSelectChange);
  elements.apply.addEventListener('click', onApply);
  elements.detailsToggle.addEventListener('click', onDetailsToggle);
  elements.retry.addEventListener('click', onRetry);
  elements.failureToggle.addEventListener('click', onFailureToggle);

  render(snapshot);

  const returnMarker = readReturnMarker(storage, currentUrl());
  if (returnMarker) {
    setText(elements.status, returnMarker.message);
    requestFrame(() => elements.status.focus());
  }

  return {
    dispose: () => {
      disposed = true;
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
  RETURN_MARKER_KEY,
  fallbackSnapshot,
  phaseMessage,
  sourceMeta
};
