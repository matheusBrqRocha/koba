import { isAbsolute, relative, resolve } from 'node:path';
import { Transform } from 'node:stream';
import { finished } from 'node:stream/promises';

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

export const createStackOutputGate = (isShutdownRequested) => {
  let disposition = 'pending';
  let buffered = [];
  let finishStream;

  const stream = new Transform({
    transform(chunk, _encoding, callback) {
      if (!isShutdownRequested() || disposition === 'flush') {
        callback(null, chunk);
        return;
      }
      if (disposition === 'pending') buffered.push(Buffer.from(chunk));
      callback();
    },
    flush(callback) {
      if (isShutdownRequested() && disposition === 'pending') {
        finishStream = callback;
        return;
      }
      callback();
    }
  });

  const complete = (shutdownWasClean) => {
    if (disposition !== 'pending') return;
    disposition = shutdownWasClean ? 'discard' : 'flush';
    if (disposition === 'flush') {
      for (const chunk of buffered) stream.push(chunk);
    }
    buffered = [];
    if (finishStream) {
      const finish = finishStream;
      finishStream = undefined;
      finish();
    }
  };

  return { stream, complete };
};

export const forwardStackOutput = (stream, target, isShutdownRequested) => {
  const gate = createStackOutputGate(isShutdownRequested);
  stream.pipe(gate.stream).pipe(target, { end: false });
  const cleanup = () => {
    stream.unpipe(gate.stream);
    gate.stream.unpipe(target);
  };
  let finishPromise;
  const finish = (shutdownWasClean) => {
    if (finishPromise) return finishPromise;
    finishPromise = (async () => {
      const outputDelivered = finished(gate.stream, { cleanup: true });
      gate.complete(shutdownWasClean);
      stream.unpipe(gate.stream);
      stream.destroy();
      gate.stream.end();
      try {
        await outputDelivered;
      } finally {
        cleanup();
      }
    })();
    return finishPromise;
  };
  return { finish };
};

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
