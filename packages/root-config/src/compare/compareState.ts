import { COMPARE_STATE_EVENT, serializeCompareState } from '@koba/contract';
import type { CompareState } from '@koba/contract';

export { COMPARE_STATE_EVENT, defaultCompareState, parseCompareState, serializeCompareState } from '@koba/contract';

let urlWriteTimer: number | undefined;

export const publishCompareState = (state: CompareState): void => {
  window.dispatchEvent(new CustomEvent(COMPARE_STATE_EVENT, { detail: state }));
  window.clearTimeout(urlWriteTimer);
  urlWriteTimer = window.setTimeout(() => {
    history.replaceState(null, '', `${window.location.pathname}?${serializeCompareState(state)}`);
  }, 250);
};

export const cancelPendingUrlWrite = (): void => {
  window.clearTimeout(urlWriteTimer);
  urlWriteTimer = undefined;
};
