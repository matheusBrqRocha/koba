import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDsSourceControl } from './ds-source/control.mjs';
import { createDsSourceDevApi } from './ds-source/dev-api.mjs';
import { createDsGenerationStore } from './ds-source/generation-store.mjs';
import { createRuntimeSupervisor } from './ds-source/runtime-supervisor.mjs';
import { createDsSourceStateStore } from './ds-source/state-store.mjs';

const KOBA_ROOT = fileURLToPath(new URL('..', import.meta.url));
const SOURCE_STATE_DIRECTORY = join(KOBA_ROOT, '.koba/ds-source');
const PUBLIC_SNAPSHOT = join(
  KOBA_ROOT,
  'packages/root-config/public/ds-source.json'
);

const writePublicSnapshot = async (snapshot) => {
  await mkdir(dirname(PUBLIC_SNAPSHOT), { recursive: true });
  const temporaryPath = `${PUBLIC_SNAPSHOT}.${process.pid}.tmp`;
  try {
    await writeFile(temporaryPath, `${JSON.stringify(snapshot, null, 2)}\n`, {
      encoding: 'utf8',
      mode: 0o600
    });
    await rename(temporaryPath, PUBLIC_SNAPSHOT);
  } catch (cause) {
    await rm(temporaryPath, { force: true }).catch(() => undefined);
    throw cause;
  }
};

const main = async () => {
  const generationStore = createDsGenerationStore({ kobaRoot: KOBA_ROOT });
  const stateStore = createDsSourceStateStore({
    directory: SOURCE_STATE_DIRECTORY
  });
  const runtime = createRuntimeSupervisor({ kobaRoot: KOBA_ROOT });
  const control = createDsSourceControl({
    generationStore,
    stateStore,
    runtime,
    mode: 'dev',
    onStableSnapshot: writePublicSnapshot
  });

  const initialized = await control.initialize();
  if (!initialized.ok) {
    console.error(`[Koba · DS Source] ${initialized.error.message}`);
    for (const diagnostic of initialized.error.diagnostics ?? []) {
      console.error(`  - ${diagnostic.message}`);
    }
    process.exitCode = 1;
    return;
  }

  const api = createDsSourceDevApi({ control });
  await api.listen();
  console.log('[Koba · DS Source] controle disponível em http://127.0.0.1:8999');

  const started = await runtime.startWith(
    initialized.value.activeRecord.descriptorPath
  );
  if (!started.ok) {
    console.error(`[Koba · DS Source] ${started.error.message}`);
    await api.close();
    process.exitCode = 1;
    return;
  }

  console.log(
    `[Koba · DS Source] ${initialized.value.activeRecord.generation.label} ativa · ${initialized.value.activeRecord.generation.fingerprint}`
  );

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[Koba · DS Source] encerrando (${signal})`);
    await Promise.allSettled([api.close(), runtime.stop()]);
  };

  process.once('SIGINT', () => {
    void shutdown('SIGINT').then(() => process.exit(0));
  });
  process.once('SIGTERM', () => {
    void shutdown('SIGTERM').then(() => process.exit(0));
  });
};

await main();
