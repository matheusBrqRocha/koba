import { useCallback, useState } from 'react';

export interface EventLogEntry {
  event: string;
  detail: unknown;
}

export const useEventLog = () => {
  const [entries, setEntries] = useState<readonly EventLogEntry[]>([]);

  const logEvent = useCallback((event: string, detail: unknown) => {
    setEntries((current) => [{ event, detail }, ...current].slice(0, 20));
  }, []);

  return { entries, logEvent };
};
