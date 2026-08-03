import { execFileSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveDsRoot } from '../vite-plugins/ds-root.mjs';
import {
  classifyStackChildExit,
  createStackPortCleaner,
  forwardStackOutput,
  isLsofNoMatch,
  observeStackChild,
  settleStackShutdown
} from './stack-process.mjs';
import { KOBA_STACK_PORTS } from './stack-ports.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const KOBA_ROOT = resolve(HERE, '..');
const DS_ROOT = resolveDsRoot(KOBA_ROOT);
const ANEMOI_ROOT = process.env.ANEMOI_ROOT
  ? resolve(process.env.ANEMOI_ROOT)
  : resolve(KOBA_ROOT, '../anemoi');
const SKIP_DS_BUILD = process.env.SKIP_DS_BUILD === '1';

const color = {
  reset: '\x1b[0m',
  cyan: '\x1b[36m',
  yellow: '\x1b[33m',
  red: '\x1b[31m'
};
const log = (text) => console.log(`${color.cyan}==>${color.reset} ${text}`);
const warn = (text) => console.log(`${color.yellow}!!${color.reset} ${text}`);
const wait = (milliseconds) =>
  new Promise((resolveWait) => setTimeout(resolveWait, milliseconds));

const findListeners = async (port) => {
  try {
    return execFileSync(
      'lsof',
      ['-nP', '-t', `-iTCP:${port}`, '-sTCP:LISTEN'],
      { encoding: 'utf8' }
    )
      .split('\n')
      .map((line) => Number.parseInt(line.trim(), 10))
      .filter(Number.isSafeInteger);
  } catch (cause) {
    if (isLsofNoMatch(cause)) return [];
    throw cause;
  }
};

const readProcessCwd = async (pid) => {
  try {
    const output = execFileSync(
      'lsof',
      ['-a', '-p', String(pid), '-d', 'cwd', '-Fn'],
      { encoding: 'utf8' }
    );
    return output
      .split('\n')
      .find((line) => line.startsWith('n'))
      ?.slice(1);
  } catch (cause) {
    if (isLsofNoMatch(cause)) return undefined;
    throw cause;
  }
};

const signalProcess = async (pid, signal) => {
  try {
    process.kill(pid, signal);
  } catch (cause) {
    if (cause && typeof cause === 'object' && 'code' in cause && cause.code === 'ESRCH') {
      return;
    }
    throw cause;
  }
};

const isProcessAlive = async (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (cause) {
    if (cause && typeof cause === 'object' && 'code' in cause && cause.code === 'ESRCH') {
      return false;
    }
    throw cause;
  }
};

const portCleaner = createStackPortCleaner({
  allowedRoots: [KOBA_ROOT, ANEMOI_ROOT],
  findListeners,
  readProcessCwd,
  signalProcess,
  isProcessAlive,
  wait,
  warn
});

const runSync = (command, args, cwd) => {
  execFileSync(command, args, { cwd, stdio: 'inherit' });
};

const outputGates = [];
const runService = (command, args, cwd, isShutdownRequested) => {
  const child = spawn(command, args, {
    cwd,
    detached: true,
    stdio: ['inherit', 'pipe', 'pipe']
  });
  outputGates.push(
    forwardStackOutput(child.stdout, process.stdout, isShutdownRequested),
    forwardStackOutput(child.stderr, process.stderr, isShutdownRequested)
  );
  return child;
};

const signalGroup = (child, signal) => {
  if (!child.pid) return;
  try {
    process.kill(-child.pid, signal);
  } catch (cause) {
    if (cause && typeof cause === 'object' && 'code' in cause && cause.code === 'ESRCH') {
      return;
    }
    throw cause;
  }
};

const stopChildGroup = async (child, result) => {
  signalGroup(child, 'SIGTERM');
  const stopped = await Promise.race([
    result.then(() => true),
    wait(1200).then(() => false)
  ]);
  if (!stopped) signalGroup(child, 'SIGKILL');
};

if (!existsSync(DS_ROOT)) {
  console.error(
    `${color.red}Tangerina DS não encontrado em ${DS_ROOT}. Defina DS_ROOT se o checkout estiver noutro caminho.${color.reset}`
  );
  process.exit(1);
}
if (!existsSync(ANEMOI_ROOT)) {
  console.error(
    `${color.red}Anemoi não encontrado em ${ANEMOI_ROOT}. Defina ANEMOI_ROOT se o checkout estiver noutro caminho.${color.reset}`
  );
  process.exit(1);
}

log(`liberando portas ${KOBA_STACK_PORTS.join(', ')}`);
try {
  await portCleaner.releasePorts(KOBA_STACK_PORTS);
} catch (cause) {
  const message = cause instanceof Error ? cause.message : String(cause);
  console.error(`${color.red}Não foi possível preparar a stack: ${message}${color.reset}`);
  process.exit(1);
}

if (!SKIP_DS_BUILD) {
  log('build do Tangerina DS (SKIP_DS_BUILD=1 para pular)');
  runSync('pnpm', ['ds:build'], KOBA_ROOT);
} else {
  warn('build do DS pulado (SKIP_DS_BUILD=1)');
}

let requestedSignal;
let resolveSignal;
const signalRequest = new Promise((resolveRequest) => {
  resolveSignal = resolveRequest;
});
const requestShutdown = (signal) => {
  if (requestedSignal) return;
  requestedSignal = signal;
  resolveSignal(signal);
};
const onSigint = () => requestShutdown('SIGINT');
const onSigterm = () => requestShutdown('SIGTERM');
process.on('SIGINT', onSigint);
process.on('SIGTERM', onSigterm);

log(`subindo Anemoi service em ${ANEMOI_ROOT} (porta 9200)`);
const isShutdownRequested = () => Boolean(requestedSignal);
const anemoi = runService(
  'npm',
  ['run', 'service'],
  ANEMOI_ROOT,
  isShutdownRequested
);
const anemoiResult = observeStackChild(anemoi);

log(
  'subindo Koba (root-config :9000, mfe-react :9101, mfe-angular :9102, mfe-wc :9103)'
);
const koba = runService('pnpm', ['dev'], KOBA_ROOT, isShutdownRequested);
const kobaResult = observeStackChild(koba);

let shutdownPromise;
const shutdown = (reason) => {
  if (shutdownPromise) return shutdownPromise;
  shutdownPromise = (async () => {
    log(`encerrando stack (${reason})`);
    await settleStackShutdown(
      [
        stopChildGroup(koba, kobaResult),
        stopChildGroup(anemoi, anemoiResult)
      ],
      () => portCleaner.releasePorts(KOBA_STACK_PORTS)
    );
  })();
  return shutdownPromise;
};

let lifecycleFailure;
try {
  const completion = await Promise.race([
    signalRequest.then((signal) => ({ source: 'signal', signal })),
    kobaResult.then((result) => ({ source: 'koba', result })),
    anemoiResult.then((result) => ({ source: 'anemoi', result }))
  ]);

  if (completion.source === 'signal') {
    await shutdown(completion.signal);
  } else if (completion.source === 'anemoi') {
    throw new Error(
      `Anemoi encerrou antes da stack (code=${completion.result.code}, signal=${completion.result.signal}, error=${completion.result.error?.message ?? 'nenhum'}).`
    );
  } else if (
    classifyStackChildExit(completion.result, Boolean(requestedSignal)) ===
    'failure'
  ) {
    throw new Error(
      `Koba encerrou inesperadamente (code=${completion.result.code}, signal=${completion.result.signal}, error=${completion.result.error?.message ?? 'nenhum'}).`
    );
  }
} catch (cause) {
  lifecycleFailure = cause;
}

let shutdownFailure;
try {
  await shutdown(requestedSignal ?? 'fim do processo');
} catch (cause) {
  shutdownFailure = cause;
}

const shutdownWasClean = !lifecycleFailure && !shutdownFailure;
try {
  await Promise.all(outputGates.map((gate) => gate.finish(shutdownWasClean)));
} catch (cause) {
  shutdownFailure = shutdownFailure
    ? new AggregateError(
        [shutdownFailure, cause],
        'A stack encontrou erros ao encerrar serviços e canais de saída.'
      )
    : cause;
} finally {
  process.removeListener('SIGINT', onSigint);
  process.removeListener('SIGTERM', onSigterm);
}

if (lifecycleFailure && shutdownFailure) {
  throw new AggregateError(
    [lifecycleFailure, shutdownFailure],
    'A stack falhou e também encontrou erro durante o encerramento.'
  );
}
if (shutdownFailure) throw shutdownFailure;
if (lifecycleFailure) throw lifecycleFailure;
