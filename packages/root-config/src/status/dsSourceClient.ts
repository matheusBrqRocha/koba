import type {
  ActivateDsSourceCommand,
  ActivateDsSourceResult,
  DsSourceClient,
  DsSourceMode,
  DsSourceSnapshot
} from './dsSourceTypes';
import type { DsStatusReport } from './types';

const DEV_API_PORT = '8999';
const DEV_API_PATH = '/api/ds-source';
const BUILD_SNAPSHOT_PATH = '/ds-source.json';
const LEGACY_STATUS_PATH = '/ds-status.json';

interface ClientOptions {
  fetchFn?: typeof fetch;
  location?: Pick<Location, 'protocol' | 'hostname'>;
  pollInterval?: number;
  mode?: DsSourceMode;
}

const createDevApiUrl = (
  location: Pick<Location, 'protocol' | 'hostname'>,
  pathname = DEV_API_PATH
): string => {
  const hostname =
    !location.hostname || location.hostname === 'localhost'
      ? '127.0.0.1'
      : location.hostname;
  const protocol = location.protocol === 'https:' ? 'https:' : 'http:';
  return `${protocol}//${hostname}:${DEV_API_PORT}${pathname}`;
};

const readJson = async <T>(response: Response): Promise<T> => {
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return (await response.json()) as T;
};

const fromLegacyStatus = (report: DsStatusReport): DsSourceSnapshot => ({
  schemaVersion: 1,
  mode: 'build-readonly',
  revision: 0,
  phase: report.errors.length > 0 ? 'failed' : 'ready',
  active: {
    kind: 'local',
    id: 'local',
    label: 'Checkout local',
    branch: report.branch,
    dirty: false,
    buildFresh: report.buildFresh,
    packages: []
  },
  candidates: [],
  ...(report.errors.length > 0
    ? {
        lastFailure: {
          code: 'LEGACY_DS_GUARD',
          stage: 'validate' as const,
          message: report.errors[0],
          previousSourcePreserved: true,
          retryable: false,
          diagnostics: [...report.errors, ...report.warnings]
        }
      }
    : {})
});

export const createDsSourceClient = ({
  fetchFn = fetch,
  location = window.location,
  pollInterval = 250,
  mode = import.meta.env.DEV ? 'dev' : 'build-readonly'
}: ClientOptions = {}): DsSourceClient => {
  const devApiUrl = createDevApiUrl(location);

  const inspectDev = async (): Promise<DsSourceSnapshot> =>
    readJson<DsSourceSnapshot>(
      await fetchFn(devApiUrl, {
        cache: 'no-store',
        headers: { Accept: 'application/json' }
      })
    );

  const inspect = async (): Promise<DsSourceSnapshot> => {
    if (mode === 'build-readonly') {
      return readJson<DsSourceSnapshot>(
        await fetchFn(BUILD_SNAPSHOT_PATH, {
          cache: 'no-store',
          headers: { Accept: 'application/json' }
        })
      );
    }

    try {
      return await inspectDev();
    } catch {
      try {
        return await readJson<DsSourceSnapshot>(
          await fetchFn(BUILD_SNAPSHOT_PATH, {
            cache: 'no-store',
            headers: { Accept: 'application/json' }
          })
        );
      } catch {
        const legacy = await readJson<DsStatusReport>(
          await fetchFn(LEGACY_STATUS_PATH, {
            cache: 'no-store',
            headers: { Accept: 'application/json' }
          })
        );
        return fromLegacyStatus(legacy);
      }
    }
  };

  const activate = async (
    command: ActivateDsSourceCommand,
    onProgress: (snapshot: DsSourceSnapshot) => void
  ): Promise<ActivateDsSourceResult> => {
    if (mode !== 'dev') {
      throw new Error('Troca de origem indisponível em build somente leitura');
    }

    let polling = true;
    let pollInFlight = false;

    const interval = window.setInterval(() => {
      if (!polling || pollInFlight) {
        return;
      }
      pollInFlight = true;
      void inspectDev()
        .then(onProgress)
        .catch(() => undefined)
        .finally(() => {
          pollInFlight = false;
        });
    }, pollInterval);

    try {
      return await readJson<ActivateDsSourceResult>(
        await fetchFn(`${devApiUrl}/activate`, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(command)
        })
      );
    } finally {
      polling = false;
      window.clearInterval(interval);
    }
  };

  return { inspect, activate };
};

export const dsSourceClientInternals = {
  createDevApiUrl,
  fromLegacyStatus
};
