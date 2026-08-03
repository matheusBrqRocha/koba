import { isAbsolute, relative, resolve } from 'node:path';

const isInsideRoot = (cwd, root) => {
  const path = relative(resolve(root), resolve(cwd));
  return path === '' || (!path.startsWith('..') && !isAbsolute(path));
};

export class StackPortOwnershipError extends Error {
  constructor({ port, pid, cwd }) {
    super(
      `A porta ${port} está ocupada pelo processo ${pid} fora do Koba/Anemoi (${cwd ?? 'diretório desconhecido'}). Encerre esse processo ou escolha outra porta.`
    );
    this.name = 'StackPortOwnershipError';
    this.code = 'STACK_PORT_FOREIGN';
    this.port = port;
    this.pid = pid;
    this.cwd = cwd;
  }
}

export const createStackPortCleaner = ({
  allowedRoots,
  findListeners,
  readProcessCwd,
  signalProcess,
  isProcessAlive,
  wait,
  warn,
  graceMs = 1200,
  pollMs = 50
}) => {
  const waitForExit = async (pid) => {
    let elapsed = 0;
    while (await isProcessAlive(pid)) {
      if (elapsed >= graceMs) return false;
      await wait(pollMs);
      elapsed += pollMs;
    }
    return true;
  };

  const releasePort = async (port) => {
    const pids = await findListeners(port);
    const owned = [];

    for (const pid of pids) {
      const cwd = await readProcessCwd(pid);
      if (!cwd) {
        if (!(await isProcessAlive(pid))) continue;
        throw new StackPortOwnershipError({ port, pid, cwd });
      }
      if (!allowedRoots.some((root) => isInsideRoot(cwd, root))) {
        throw new StackPortOwnershipError({ port, pid, cwd });
      }
      owned.push({ pid, cwd });
    }

    for (const { pid } of owned) {
      warn(`porta ${port} ocupada por processo do Koba/Anemoi (pid ${pid}) — encerrando`);
      await signalProcess(pid, 'SIGTERM');
      if (await waitForExit(pid)) continue;
      warn(`processo ${pid} não encerrou com SIGTERM — usando SIGKILL`);
      await signalProcess(pid, 'SIGKILL');
      if (!(await waitForExit(pid))) {
        throw new Error(`Não foi possível encerrar o processo ${pid} na porta ${port}.`);
      }
    }
  };

  const releasePorts = async (ports) => {
    for (const port of ports) {
      await releasePort(port);
    }
  };

  return { releasePort, releasePorts };
};

const isEmptyOutput = (value) =>
  value === undefined || value === null || String(value).trim() === '';

export const isLsofNoMatch = (cause) =>
  Boolean(
    cause &&
      typeof cause === 'object' &&
      'status' in cause &&
      cause.status === 1 &&
      'stdout' in cause &&
      isEmptyOutput(cause.stdout) &&
      'stderr' in cause &&
      isEmptyOutput(cause.stderr)
  );

export const observeStackChild = (child) =>
  new Promise((resolveResult) => {
    child.once('error', (error) =>
      resolveResult({ code: null, signal: null, error })
    );
    child.once('exit', (code, signal) => resolveResult({ code, signal }));
  });

export const settleStackShutdown = async (stopOperations, cleanup) => {
  const stopResults = await Promise.allSettled(stopOperations);
  const failures = stopResults
    .filter((result) => result.status === 'rejected')
    .map((result) => result.reason);
  try {
    await cleanup();
  } catch (cause) {
    failures.push(cause);
  }
  if (failures.length > 0) {
    throw new AggregateError(failures, 'Falha ao encerrar a stack.');
  }
};

export const classifyStackChildExit = ({ code, signal }, shutdownRequested) => {
  if (shutdownRequested) return 'shutdown';
  if (code === 0 && signal === null) return 'success';
  return 'failure';
};
