import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const HEALTH_TARGETS = Object.freeze([
  { name: 'root', url: 'http://localhost:9000/' },
  { name: 'React', url: 'http://localhost:9101/src/spa.tsx' },
  { name: 'Angular', url: 'http://localhost:9102/src/spa.ts' },
  { name: 'Web Component', url: 'http://localhost:9103/src/spa.ts' }
]);

const processFailure = (code, message, diagnostics = []) => ({
  ok: false,
  error: { code, message, diagnostics }
});

const waitForHealth = async ({
  fetchFn,
  attempts = 80,
  interval = 500
}) => {
  let lastDiagnostics = [];
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const results = await Promise.all(
      HEALTH_TARGETS.map(async (target) => {
        try {
          const response = await fetchFn(target.url, {
            signal: AbortSignal.timeout(2_000)
          });
          return {
            ...target,
            ok: response.ok,
            status: response.status
          };
        } catch {
          return { ...target, ok: false, status: 0 };
        }
      })
    );
    if (results.every((result) => result.ok)) {
      return { ok: true, value: results };
    }
    lastDiagnostics = results
      .filter((result) => !result.ok)
      .map((result) => ({
        runtime: result.name,
        message: result.status
          ? `respondeu HTTP ${result.status}`
          : 'não respondeu'
      }));
    await delay(interval);
  }
  return processFailure(
    'HEALTH_CHECK_FAILED',
    'Uma ou mais superfícies do Koba não ficaram saudáveis.',
    lastDiagnostics
  );
};

export const createRuntimeSupervisor = ({
  kobaRoot,
  fetchFn = fetch,
  spawnFn = spawn,
  healthCheck = waitForHealth
}) => {
  let child = null;

  const stop = async () => {
    if (!child) return { ok: true, value: undefined };
    const current = child;
    child = null;

    if (current.exitCode !== null || !current.pid) {
      return { ok: true, value: undefined };
    }

    try {
      process.kill(-current.pid, 'SIGTERM');
    } catch (cause) {
      if (cause?.code !== 'ESRCH') {
        return processFailure(
          'RESTART_FAILED',
          'Não foi possível encerrar a stack atual.'
        );
      }
    }

    const exited = await Promise.race([
      new Promise((resolve) => current.once('exit', () => resolve(true))),
      delay(5_000).then(() => false)
    ]);
    if (!exited && current.pid) {
      try {
        process.kill(-current.pid, 'SIGKILL');
      } catch {
        // O grupo pode ter encerrado entre a verificação e o SIGKILL.
      }
    }
    return { ok: true, value: undefined };
  };

  const startWith = async (descriptorPath) => {
    let nextChild;
    try {
      nextChild = spawnFn('pnpm', ['-r', '--parallel', 'dev'], {
        cwd: kobaRoot,
        env: {
          ...process.env,
          KOBA_DS_GENERATION: descriptorPath,
          KOBA_DS_MODE: 'dev'
        },
        detached: true,
        stdio: 'inherit'
      });
    } catch {
      return processFailure(
        'RESTART_FAILED',
        'Não foi possível iniciar os processos Vite.'
      );
    }

    child = nextChild;
    const earlyExit = new Promise((resolve) => {
      nextChild.once('error', () =>
        resolve(
          processFailure(
            'RESTART_FAILED',
            'O processo da stack falhou ao iniciar.'
          )
        )
      );
      nextChild.once('exit', (code) => {
        if (code !== null && code !== 0) {
          resolve(
            processFailure(
              'RESTART_FAILED',
              `A stack encerrou antes do health check (código ${code}).`
            )
          );
        }
      });
    });

    const result = await Promise.race([
      healthCheck({ fetchFn }),
      earlyExit
    ]);
    if (!result.ok) {
      await stop();
      return result;
    }
    return { ok: true, value: { descriptorPath } };
  };

  const restartWith = async (descriptorPath) => {
    const stopped = await stop();
    if (!stopped.ok) return stopped;
    return startWith(descriptorPath);
  };

  return Object.freeze({
    startWith,
    restartWith,
    stop,
    healthTargets: HEALTH_TARGETS
  });
};

export const runtimeSupervisorInternals = {
  HEALTH_TARGETS,
  waitForHealth
};
