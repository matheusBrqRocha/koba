import { execFileSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveDsRoot } from '../vite-plugins/ds-root.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const KOBA_ROOT = resolve(HERE, '..');
const DS_ROOT = resolveDsRoot(KOBA_ROOT);
const ANEMOI_ROOT = process.env.ANEMOI_ROOT ? resolve(process.env.ANEMOI_ROOT) : resolve(KOBA_ROOT, '../anemoi');

const PORTS = [9000, 9101, 9102, 9103, 9200];
const SKIP_DS_BUILD = process.env.SKIP_DS_BUILD === '1';

const color = { reset: '\x1b[0m', dim: '\x1b[2m', cyan: '\x1b[36m', yellow: '\x1b[33m', red: '\x1b[31m' };
const log = (text) => console.log(`${color.cyan}==>${color.reset} ${text}`);
const warn = (text) => console.log(`${color.yellow}!!${color.reset} ${text}`);

const freePort = (port) => {
  try {
    const pids = execFileSync('lsof', ['-ti', `tcp:${port}`], { encoding: 'utf-8' })
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    if (pids.length === 0) return;
    warn(`porta ${port} ocupada (pid ${pids.join(', ')}) — encerrando`);
    execFileSync('kill', ['-9', ...pids]);
  } catch {
    // lsof sem match sai com código != 0 — porta já está livre.
  }
};

const run = (command, args, cwd) => {
  const result = spawn(command, args, { cwd, stdio: 'inherit' });
  return result;
};

const runSync = (command, args, cwd) => {
  execFileSync(command, args, { cwd, stdio: 'inherit' });
};

if (!existsSync(DS_ROOT)) {
  console.error(`${color.red}Tangerina DS não encontrado em ${DS_ROOT}. Defina DS_ROOT se o checkout estiver noutro caminho.${color.reset}`);
  process.exit(1);
}
if (!existsSync(ANEMOI_ROOT)) {
  console.error(`${color.red}Anemoi não encontrado em ${ANEMOI_ROOT}. Defina ANEMOI_ROOT se o checkout estiver noutro caminho.${color.reset}`);
  process.exit(1);
}

log(`liberando portas ${PORTS.join(', ')}`);
PORTS.forEach(freePort);

if (!SKIP_DS_BUILD) {
  log('build do Tangerina DS (SKIP_DS_BUILD=1 para pular)');
  runSync('pnpm', ['ds:build'], KOBA_ROOT);
} else {
  warn('build do DS pulado (SKIP_DS_BUILD=1)');
}

log(`subindo Anemoi service em ${ANEMOI_ROOT} (porta 9200)`);
const anemoi = run('npm', ['run', 'service'], ANEMOI_ROOT);

let shuttingDown = false;
const stopAnemoi = (reason) => {
  if (shuttingDown) return;
  shuttingDown = true;
  log(`encerrando Anemoi (${reason})`);
  anemoi.kill('SIGTERM');
};
process.on('SIGINT', () => {
  stopAnemoi('SIGINT');
  process.exit(0);
});
process.on('SIGTERM', () => {
  stopAnemoi('SIGTERM');
  process.exit(0);
});
process.on('exit', () => stopAnemoi('exit'));

anemoi.on('exit', (code, signal) => {
  if (!shuttingDown && code !== 0) {
    warn(`Anemoi encerrou sozinho (code=${code}, signal=${signal})`);
  }
});

log('subindo Koba (root-config :9000, mfe-react :9101, mfe-angular :9102, mfe-wc :9103)');
try {
  runSync('pnpm', ['dev'], KOBA_ROOT);
} finally {
  stopAnemoi('fim do pnpm dev');
}
