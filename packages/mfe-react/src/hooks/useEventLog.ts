import { useCallback, useState } from 'react';
import { emptyInspectorState, recordEvent, type EventInspectorState } from '@koba/contract';

export const useEventLog = () => {
  const [state, setState] = useState<EventInspectorState>(emptyInspectorState);

  const logEvent = useCallback((event: string, detail: unknown) => {
    setState((current) => recordEvent(current, { event, detail }, Date.now()));
  }, []);

  const clear = useCallback(() => setState(emptyInspectorState), []);

  return { state, logEvent, clear };
};
