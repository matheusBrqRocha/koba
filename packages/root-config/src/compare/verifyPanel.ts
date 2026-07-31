// Painel "Verificar": dispara um run de paridade no Anemoi e exibe o veredito.
// Fail-soft por contrato: nenhuma exceção escapa — a tela /compare vive sem o Anemoi.
// Smoke manual: docs/superpowers/plans/2026-07-14-koba-verify-panel.md ("Roteiro de smoke manual").
import { ANEMOI_BASE_URL } from '../config';
import type { CompareState } from './types';
import { AnemoiError, pollRun, postRun, type PollOptions, type RunStatus } from './anemoiClient';
import {
  KOBA_ENVIRONMENT_STATE_EVENT,
  defaultEnvironmentState,
  type EnvironmentState,
  type KobaRuntime
} from '@koba/contract';

export interface VerifyClient {
  postRun: (state: CompareState) => Promise<{ runId: string }>;
  pollRun: (runId: string, options: PollOptions) => Promise<RunStatus>;
}

const realClient: VerifyClient = { postRun, pollRun };

const ANEMOI_SCOPE =
  'O Anemoi atual valida GOL, tema claro, locale pt-BR, sem grid, na janela atual, com React e Angular participantes.';

export const anemoiEnvironmentCompatibility = (
  state: EnvironmentState,
  participatingRuntimes: readonly KobaRuntime[] = state.runtimes
): { readonly compatible: boolean; readonly message: string } => {
  const compatible =
    state.brand === 'gol' &&
    state.theme === 'light' &&
    state.locale === 'pt-BR' &&
    state.viewport === 'fluid' &&
    !state.grid &&
    participatingRuntimes.includes('react') &&
    participatingRuntimes.includes('angular');
  return {
    compatible,
    message: compatible
      ? ANEMOI_SCOPE
      : `${ANEMOI_SCOPE} Ajuste o ambiente para habilitar a verificação.`
  };
};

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
  client: VerifyClient = realClient,
  getEnvironmentState: () => EnvironmentState = defaultEnvironmentState,
  getParticipatingRuntimes: () => readonly KobaRuntime[] = () =>
    getEnvironmentState().runtimes
): (() => void) => {
  container.innerHTML = `
    <h3 class="koba-verify-panel__title">Verificação de paridade</h3>
    <p class="koba-verify-panel__hint">
      Dispara no Anemoi um run React×Angular com o estado atual do painel.
    </p>
    <p id="koba-verify-environment-scope" class="koba-verify-panel__scope" data-verify-scope></p>
    <button type="button" class="koba-verify-panel__button" data-verify-run aria-describedby="koba-verify-environment-scope">Verificar</button>
    <div class="koba-verify-panel__badge" role="status" aria-atomic="true" data-verify-badge></div>`;

  const button = container.querySelector<HTMLButtonElement>('[data-verify-run]');
  const badge = container.querySelector<HTMLElement>('[data-verify-badge]');
  if (!button || !badge) {
    return () => {};
  }

  let controller: AbortController | undefined;

  const syncCompatibility = (): void => {
    const compatibility = anemoiEnvironmentCompatibility(
      getEnvironmentState(),
      getParticipatingRuntimes()
    );
    button.disabled = !compatibility.compatible;
    button.setAttribute('aria-disabled', String(!compatibility.compatible));
    const scope = container.querySelector<HTMLElement>('[data-verify-scope]');
    if (scope) {
      scope.textContent = compatibility.message;
    }
    if (!compatibility.compatible) {
      controller?.abort();
      controller = undefined;
      if (badge.textContent?.trim()) {
        badge.innerHTML = badgeMarkup(
          'error',
          '↺',
          'O resultado anterior não se aplica ao ambiente atual.'
        );
      }
    }
  };

  const onEnvironmentChange = (): void => syncCompatibility();
  window.addEventListener(KOBA_ENVIRONMENT_STATE_EVENT, onEnvironmentChange);
  syncCompatibility();

  const runVerification = async (): Promise<void> => {
    if (
      !anemoiEnvironmentCompatibility(
        getEnvironmentState(),
        getParticipatingRuntimes()
      ).compatible
    ) {
      syncCompatibility();
      return;
    }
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
    window.removeEventListener(KOBA_ENVIRONMENT_STATE_EVENT, onEnvironmentChange);
  };
};
