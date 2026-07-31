import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildKobaManifest } from '../vite-plugins/catalog/manifest.mjs';
import { parseBuildArguments } from './ds-source/build-arguments.mjs';
import {
  createDsGenerationStore,
  generationToSnapshot
} from './ds-source/generation-store.mjs';

const KOBA_ROOT = fileURLToPath(new URL('..', import.meta.url));
const PUBLIC_DIRECTORY = join(KOBA_ROOT, 'packages/root-config/public');

const writePublicJson = async (fileName, value) => {
  const { mkdir, rename, rm, writeFile } = await import('node:fs/promises');
  await mkdir(PUBLIC_DIRECTORY, { recursive: true });
  const filePath = join(PUBLIC_DIRECTORY, fileName);
  const temporaryPath = `${filePath}.${process.pid}.tmp`;
  try {
    await writeFile(temporaryPath, `${JSON.stringify(value, null, 2)}\n`, {
      encoding: 'utf8',
      mode: 0o600
    });
    await rename(temporaryPath, filePath);
  } catch (cause) {
    await rm(temporaryPath, { force: true }).catch(() => undefined);
    throw cause;
  }
};

const runWorkspaceBuild = (descriptorPath) =>
  new Promise((resolve, reject) => {
    const child = spawn('pnpm', ['-r', '--if-present', 'build'], {
      cwd: KOBA_ROOT,
      env: {
        ...process.env,
        KOBA_DS_GENERATION: descriptorPath,
        KOBA_DS_MODE: 'build-readonly'
      },
      stdio: 'inherit'
    });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(
        new Error(
          `Build dos workspaces falhou (code=${String(code)}, signal=${String(signal)})`
        )
      );
    });
  });

const main = async () => {
  const { profileId } = parseBuildArguments(process.argv.slice(2));
  const generationStore = createDsGenerationStore({ kobaRoot: KOBA_ROOT });
  const prepared = profileId
    ? await generationStore.preparePublished(profileId)
    : await generationStore.prepareLocal();

  if (!prepared.ok) {
    console.error(`[Koba · Build] ${prepared.error.message}`);
    for (const diagnostic of prepared.error.diagnostics ?? []) {
      console.error(`  - ${diagnostic.message}`);
    }
    process.exitCode = 1;
    return;
  }

  const { generation, descriptorPath } = prepared.value;
  const manifest = JSON.parse(
    await readFile(generation.catalog.docsJsonPath, 'utf8')
  );
  const kobaManifest = buildKobaManifest(manifest, {
    generation,
    storiesDir: generation.catalog.storiesDir
  });
  const sourceSnapshot = generationToSnapshot(generation, {
    mode: 'build-readonly',
    revision: 0,
    candidates: [],
    phase: 'ready'
  });
  const snapshot = {
    ...sourceSnapshot,
    builtAt: new Date().toISOString(),
    active: {
      ...sourceSnapshot.active,
      manifest: kobaManifest.summary
    }
  };

  await Promise.all([
    writePublicJson('koba-manifest.json', kobaManifest),
    writePublicJson('ds-source.json', snapshot)
  ]);
  console.log(
    `[Koba · Build] origem ${generation.label} · ${generation.fingerprint}`
  );
  await runWorkspaceBuild(descriptorPath);
};

const isMain =
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMain) {
  try {
    await main();
  } catch (cause) {
    console.error(
      `[Koba · Build] ${cause instanceof Error ? cause.message : String(cause)}`
    );
    process.exitCode = 1;
  }
}

export const buildKobaInternals = {
  parseArguments: parseBuildArguments,
  main
};
