// Painel "Verificar": dispara um run de paridade no Anemoi e exibe o veredito.
// Fail-soft por contrato: nenhuma exceção escapa — a tela /compare vive sem o Anemoi.
// Smoke manual: docs/superpowers/plans/2026-07-14-koba-verify-panel.md ("Roteiro de smoke manual").
import { ANEMOI_BASE_URL } from '../config';
import type { CompareState } from './types';
import { AnemoiError, pollRun, postRun, type PollOptions, type RunStatus } from './anemoiClient';

export interface VerifyClient {
  postRun: (state: CompareState) => Promise<{ runId: string }>;
  pollRun: (runId: string, options: PollOptions) => Promise<RunStatus>;
}

const realClient: VerifyClient = { postRun, pollRun };

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

type BadgeTone = 'running' | 'passed' | 'failed' | 'error' | 'timeout' | 'offline';

const RETRY_HINT = '<span class="koba-verify-badge__hint">Clique em Verificar para tentar de novo.</span>';

const galleryLinkMarkup = (galleryUrl: string): string =>
  `<a class="koba-verify-badge__link" href="${escapeHtml(`${ANEMOI_BASE_URL}${galleryUrl}`)}" target="_blank" rel="noopener">Galeria</a>`;

const badgeMarkup = (tone: BadgeTone, icon: string, text: string, extra = ''): string => `
  <span class="koba-verify-badge koba-verify-badge--${tone}">
    <span class="koba-verify-badge__icon" aria-hidden="true">${icon}</span>
    <span class="koba-verify-badge__text">${escapeHtml(text)}</span>
    ${extra}
  </span>`;

const resultMarkup = (run: RunStatus): string => {
  const gallery = run.galleryUrl ? galleryLinkMarkup(run.galleryUrl) : '';
  if (run.status === 'passed') {
    return badgeMarkup('passed', '✓', 'Paridade OK', gallery);
  }
  if (run.status === 'failed') {
    return badgeMarkup('failed', '✗', `${run.summary?.maxMismatchPx ?? 0} px de divergência`, gallery);
  }
  return badgeMarkup('error', '⚠', run.error ?? 'Run terminou com erro.', RETRY_HINT);
};

const failureMarkup = (error: unknown): string => {
  if (error instanceof AnemoiError && error.code === 'ANEMOI_OFFLINE') {
    return badgeMarkup('offline', '⚠', error.message, RETRY_HINT);
  }
  if (error instanceof AnemoiError && error.code === 'ANEMOI_TIMEOUT') {
    return badgeMarkup('timeout', '⏱', error.message, RETRY_HINT);
  }
  const message = error instanceof Error ? error.message : 'Falha inesperada ao verificar.';
  return badgeMarkup('error', '⚠', message, RETRY_HINT);
};

export const renderVerifyPanel = (
  container: HTMLElement,
  getCurrentState: () => CompareState,
  client: VerifyClient = realClient
): (() => void) => {
  container.innerHTML = `
    <h3 class="koba-verify-panel__title">Verificação de paridade</h3>
    <p class="koba-verify-panel__hint">
      Dispara no Anemoi um run com o par de runtimes selecionado e o estado atual do painel.
    </p>
    <button type="button" class="koba-verify-panel__button" data-verify-run>Verificar</button>
    <div class="koba-verify-panel__badge" data-verify-badge></div>`;

  const button = container.querySelector<HTMLButtonElement>('[data-verify-run]');
  const badge = container.querySelector<HTMLElement>('[data-verify-badge]');
  if (!button || !badge) {
    return () => {};
  }

  let controller: AbortController | undefined;

  const runVerification = async (): Promise<void> => {
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;
    badge.innerHTML = badgeMarkup('running', '…', 'disparando run…');
    try {
      const { runId } = await client.postRun(getCurrentState());
      if (signal.aborted) {
        return;
      }
      const run = await client.pollRun(runId, {
        signal,
        onUpdate: (snapshot) => {
          if (!signal.aborted && (snapshot.status === 'queued' || snapshot.status === 'running')) {
            badge.innerHTML = badgeMarkup('running', '…', snapshot.stage ?? snapshot.status);
          }
        }
      });
      if (signal.aborted) {
        return;
      }
      badge.innerHTML = resultMarkup(run);
    } catch (error) {
      if (signal.aborted || (error instanceof DOMException && error.name === 'AbortError')) {
        return;
      }
      badge.innerHTML = failureMarkup(error);
    }
  };

  button.addEventListener('click', () => {
    void runVerification();
  });

  return () => {
    controller?.abort();
  };
};
