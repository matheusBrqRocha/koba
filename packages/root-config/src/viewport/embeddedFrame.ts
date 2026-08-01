import type { CompareState, KobaRuntime } from '@koba/contract';
import {
  createViewportFrameMessage,
  getFrameSessionId,
  isEmbeddedKobaFrame,
  isValidationDetailPath,
  parseTrustedViewportMessageEvent,
  sanitizeParentNavigation,
  type ViewportSnapshot
} from './frameProtocol';
import {
  createDeferredSnapshotApplicator,
  shouldAcknowledgeInitialSnapshot
} from './deferredSnapshotApplicator';

export interface EmbeddedViewportSnapshot {
  readonly revision: number;
  readonly snapshot: ViewportSnapshot;
}

type SnapshotHandler = (
  snapshot: EmbeddedViewportSnapshot
) => void | Promise<void>;
interface PendingSnapshotApplication {
  readonly revision: number;
  readonly snapshot: ViewportSnapshot;
  readonly focusContent: boolean;
}

const embedded = isEmbeddedKobaFrame();
const sessionId = embedded ? getFrameSessionId() : null;
let revision = -1;
let initialSnapshotResolve:
  | ((snapshot: EmbeddedViewportSnapshot | null) => void)
  | undefined;
let initialSnapshotSettled = false;
let initialTimeout: number | undefined;
let listening = false;
let pendingInitialAcknowledgement:
  | { readonly revision: number; readonly focusContent: boolean }
  | undefined;

const postToParent = (
  message: ReturnType<typeof createViewportFrameMessage>
): void => {
  window.parent.postMessage(message, window.location.origin);
};

const focusEmbeddedContent = (): void => {
  const main = document.getElementById('koba-main-content');
  const heading = main?.querySelector<HTMLElement>('h1, h2');
  const target = heading ?? main;
  if (!target) {
    return;
  }
  target.tabIndex = -1;
  target.focus();
};

const normalizedSnapshotUrl = (
  snapshot: ViewportSnapshot
): string | null => {
  if (!sessionId) {
    return null;
  }
  const url = new URL(snapshot.url, window.location.origin);
  if (
    url.origin !== window.location.origin ||
    !isValidationDetailPath(url.pathname)
  ) {
    return null;
  }
  url.searchParams.set('kobaFrame', '1');
  url.searchParams.set('kobaSession', sessionId);
  return `${url.pathname}${url.search}${url.hash}`;
};

const acknowledgeSnapshot = (
  appliedRevision: number,
  focusContent: boolean
): void => {
  if (
    focusContent &&
    !window.location.pathname.startsWith('/scenarios/')
  ) {
    focusEmbeddedContent();
  }
  if (!sessionId) {
    return;
  }
  postToParent(
    createViewportFrameMessage(
      sessionId,
      appliedRevision,
      'snapshot-applied',
      {
        width: window.innerWidth,
        height: window.innerHeight
      }
    )
  );
};

const snapshotApplicator =
  createDeferredSnapshotApplicator<PendingSnapshotApplication>({
    isCurrent: (candidate) => candidate === revision,
    acknowledge: ({ revision: appliedRevision, value }) => {
      acknowledgeSnapshot(appliedRevision, value.focusContent);
    }
  });

const onParentMessage = (event: MessageEvent): void => {
  if (!sessionId) {
    return;
  }
  const message = parseTrustedViewportMessageEvent(
    event,
    window.parent,
    sessionId
  );
  if (
    !message ||
    message.revision < revision
  ) {
    return;
  }

  if (message.type === 'focus-content') {
    focusEmbeddedContent();
    postToParent(
      createViewportFrameMessage(
        sessionId,
        revision,
        'focus-applied',
        null
      )
    );
    return;
  }

  if (message.type !== 'snapshot' || message.revision === revision) {
    return;
  }

  const nextUrl = normalizedSnapshotUrl(message.payload);
  if (!nextUrl) {
    return;
  }
  revision = message.revision;
  history.replaceState(history.state, '', nextUrl);

  if (!initialSnapshotSettled) {
    initialSnapshotSettled = true;
    if (initialTimeout !== undefined) {
      window.clearTimeout(initialTimeout);
    }
    initialSnapshotResolve?.({
      revision,
      snapshot: message.payload
    });
    pendingInitialAcknowledgement = {
      revision,
      focusContent: message.payload.focusContent
    };
    return;
  }

  void snapshotApplicator
    .receive({
      revision: message.revision,
      value: {
        revision: message.revision,
        snapshot: message.payload,
        focusContent: message.payload.focusContent
      }
    })
    .catch(() => {
      // Sem ACK: o pai aplica o timeout e restaura a janela atual.
    });
};

const removeEmbeddedShell = (): void => {
  document.documentElement.dataset.kobaEmbedded = 'true';
  document.body.dataset.kobaEmbedded = 'true';
  document
    .querySelectorAll(
      '.koba-skip-link,.koba-header,#koba-ds-source-slot,#koba-environment-slot,.koba-footer'
    )
    .forEach((element) => element.remove());
};

export const initializeEmbeddedFrame = (): Promise<EmbeddedViewportSnapshot | null> => {
  if (!embedded || !sessionId) {
    return Promise.resolve(null);
  }
  removeEmbeddedShell();
  if (!listening) {
    window.addEventListener('message', onParentMessage);
    listening = true;
  }

  return new Promise((resolve) => {
    initialSnapshotResolve = resolve;
    initialTimeout = window.setTimeout(() => {
      if (!initialSnapshotSettled) {
        initialSnapshotSettled = true;
        resolve(null);
      }
    }, 6000);
    postToParent(
      createViewportFrameMessage(sessionId, 0, 'frame-ready', null)
    );
  });
};

export const setEmbeddedSnapshotHandler = (
  handler: SnapshotHandler
): void => {
  void snapshotApplicator
    .setHandler(({ revision: appliedRevision, snapshot }) =>
      handler({ revision: appliedRevision, snapshot })
    )
    .catch(() => {
      // Sem ACK: o pai aplica o timeout e restaura a janela atual.
    });
};

export const markEmbeddedFrameBootstrapped = (): void => {
  if (!pendingInitialAcknowledgement) {
    return;
  }
  const pending = pendingInitialAcknowledgement;
  pendingInitialAcknowledgement = undefined;
  if (shouldAcknowledgeInitialSnapshot(pending.revision, revision)) {
    acknowledgeSnapshot(pending.revision, pending.focusContent);
  }
};

export const postEmbeddedCompareState = (state: CompareState): boolean => {
  if (!embedded || !sessionId || revision < 0) {
    return false;
  }
  postToParent(
    createViewportFrameMessage(
      sessionId,
      revision,
      'compare-state',
      state
    )
  );
  return true;
};

export const postEmbeddedScenarioRuntimeRequest = (
  scenarioKey: string,
  runtime: KobaRuntime
): boolean => {
  if (!embedded || !sessionId || revision < 0) {
    return false;
  }
  postToParent(
    createViewportFrameMessage(
      sessionId,
      revision,
      'scenario-runtime-request',
      { scenarioKey, runtime }
    )
  );
  return true;
};

export const promoteEmbeddedNavigation = (href: string): boolean => {
  if (!embedded || !sessionId || revision < 0) {
    return false;
  }
  const url = sanitizeParentNavigation(href);
  if (!url) {
    return false;
  }
  postToParent(
    createViewportFrameMessage(sessionId, revision, 'navigate', { url })
  );
  return true;
};

export const disposeEmbeddedFrame = (): void => {
  if (listening) {
    window.removeEventListener('message', onParentMessage);
    listening = false;
  }
  if (initialTimeout !== undefined) {
    window.clearTimeout(initialTimeout);
  }
  snapshotApplicator.clear();
  pendingInitialAcknowledgement = undefined;
};

export { isEmbeddedKobaFrame };
