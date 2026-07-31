import { COMPARE_STATE_EVENT, serializeCompareState } from '@koba/contract';
import type { CompareState } from '@koba/contract';
import { cancelUrlParamWrite, scheduleUrlParamWrite } from '../state/urlStateCoordinator';

export { COMPARE_STATE_EVENT, defaultCompareState, parseCompareState, serializeCompareState } from '@koba/contract';

export const publishCompareState = (state: CompareState): void => {
  window.dispatchEvent(new CustomEvent(COMPARE_STATE_EVENT, { detail: state }));
  const serialized = new URLSearchParams(serializeCompareState(state)).get('state');
  scheduleUrlParamWrite('state', serialized, 250);
};

export const cancelPendingUrlWrite = (): void => {
  cancelUrlParamWrite('state');
};
