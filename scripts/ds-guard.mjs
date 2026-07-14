import { readFileSync, writeFileSync, mkdirSync, statSync, existsSync, readdirSync, watch } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, join } from 'node:path';
import { resolveDsRoot } from '../vite-plugins/ds-root.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const KOBA_ROOT = resolve(HERE, '..');
const DS_ROOT = resolveDsRoot(KOBA_ROOT);
const COMPONENTS = resolve(DS_ROOT, 'packages/components');
const DOCS_JSON = resolve(COMPONENTS, 'dist/docs.json');
const SRC_DIR = resolve(COMPONENTS, 'src/components');
const DIST_DIR = resolve(COMPONENTS, 'dist/components');
const REPORT_DIR = resolve(KOBA_ROOT, 'packages/root-config/public');
const REPORT_JSON = resolve(REPORT_DIR, 'ds-status.json');

const color = {
  reset: '[0m',
  dim: '[2m',
  red: '[31m',
  yellow: '[33m',
  green: '[32m',
  cyan: '[36m',
  bold: '[1m'
};

const paint = (code, text) => `${code}${text}${color.reset}`;

const dsBranch = () => {
  try {
    return execFileSync('git', ['-C', DS_ROOT, 'branch', '--show-current'], {
      encoding: 'utf-8'
    }).trim();
  } catch {
    return 'desconhecida';
  }
};

const loadManifest = () => {
  if (!existsSync(DOCS_JSON)) return null;
  return JSON.parse(readFileSync(DOCS_JSON, 'utf-8'));
};

const latestMtime = (dir) => {
  if (!existsSync(dir)) return 0;
  let newest = 0;
  const walk = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = join(current, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      const { mtimeMs } = statSync(full);
      if (mtimeMs > newest) newest = mtimeMs;
    }
  };
  walk(dir);
  return newest;
};

const inspect = () => {
  const branch = dsBranch();
  const errors = [];
  const warnings = [];
  const infos = [];

  const manifest = loadManifest();

  if (!manifest) {
    errors.push(
      `Manifesto do DS ausente (${DOCS_JSON}). Build do Design System nao existe — rode: pnpm ds:build`
    );
    return { branch, errors, warnings, infos, buildFresh: false };
  }

  const components = manifest.components ?? [];

  if (components.length === 0) {
    errors.push(
      `A branch "${branch}" do DS nao builda nenhum componente. Troque de branch ou rode: pnpm ds:build`
    );
  } else {
    infos.push(`Branch "${branch}" builda ${components.length} componente(s): ${components.map((c) => c.tag).join(', ')}`);
  }

  const srcMtime = latestMtime(SRC_DIR);
  const distMtime = latestMtime(DIST_DIR);
  const buildFresh = distMtime >= srcMtime;

  if (!buildFresh) {
    warnings.push(
      `Fonte do DS mais nova que o build (src > dist). Componentes/props podem estar defasados — rode: pnpm ds:build`
    );
  }

  return { branch, errors, warnings, infos, buildFresh };
};

const report = ({ branch, errors, warnings, infos, buildFresh }) => {
  const build = buildFresh ? paint(color.green, 'atualizado') : paint(color.yellow, 'defasado');
  const status = errors.length
    ? paint(color.red, 'ERRO')
    : warnings.length
      ? paint(color.yellow, 'atencao')
      : paint(color.green, 'ok');

  console.log(
    `${color.bold}[Koba · DS Guard]${color.reset} branch: ${paint(color.cyan, branch)} · build: ${build} · ${status}`
  );

  for (const message of errors) console.log(paint(color.red, `  ✖ ${message}`));
  for (const message of warnings) console.log(paint(color.yellow, `  ▲ ${message}`));
  for (const message of infos) console.log(paint(color.dim, `  · ${message}`));
};

const writeReport = (result) => {
  try {
    mkdirSync(REPORT_DIR, { recursive: true });
    writeFileSync(REPORT_JSON, JSON.stringify(result, null, 2));
  } catch {
    // relatorio e opcional; falha de escrita nao pode quebrar o guard
  }
};

const runOnce = () => {
  if (!existsSync(DS_ROOT)) {
    const missing = {
      branch: 'indisponivel',
      errors: [`DS nao encontrado em ${DS_ROOT}`],
      warnings: [],
      infos: [],
      buildFresh: false,
      available: false
    };
    console.log(
      `${color.bold}[Koba · DS Guard]${color.reset} ${paint(color.dim, `DS nao encontrado em ${DS_ROOT} — checagem ignorada.`)}`
    );
    writeReport(missing);
    return missing;
  }
  const result = inspect();
  report(result);
  writeReport({ ...result, available: true });
  return result;
};

const mode = process.argv[2] ?? 'preflight';

if (mode === 'watch') {
  runOnce();
  console.log(paint(color.dim, `[Koba · DS Guard] observando ${SRC_DIR}, ${DIST_DIR} e o manifesto...`));

  let scheduled = false;
  const targets = [SRC_DIR, DIST_DIR, resolve(COMPONENTS, 'dist')].filter(existsSync);

  const trigger = () => {
    if (scheduled) return;
    scheduled = true;
    setTimeout(() => {
      scheduled = false;
      runOnce();
    }, 300);
  };

  for (const target of targets) {
    watch(target, { recursive: true }, trigger);
  }
} else {
  const result = runOnce();
  if (result.errors.length) process.exit(1);
}
