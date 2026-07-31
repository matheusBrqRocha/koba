import { useLayoutEffect, useState } from 'react';
import {
  KOBA_ENVIRONMENT_STATE_EVENT,
  normalizeEnvironmentState,
  parseEnvironmentState,
  type EnvironmentState
} from '@koba/contract';

export const useEnvironmentState = (): EnvironmentState => {
  const [state, setState] = useState<EnvironmentState>(() =>
    parseEnvironmentState(window.location.search)
  );

  useLayoutEffect(() => {
    const onEnvironmentChange = (event: Event): void => {
      setState((current) =>
        normalizeEnvironmentState(
          (event as CustomEvent<unknown>).detail,
          current
        )
      );
    };
    window.addEventListener(
      KOBA_ENVIRONMENT_STATE_EVENT,
      onEnvironmentChange
    );
    return () =>
      window.removeEventListener(
        KOBA_ENVIRONMENT_STATE_EVENT,
        onEnvironmentChange
      );
  }, []);

  return state;
};
