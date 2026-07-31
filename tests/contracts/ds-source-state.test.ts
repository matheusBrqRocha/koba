import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error — módulo Node ESM compartilhado com scripts e Vite
import {
  ACTIVE_STATE_FILE,
  TRANSITION_JOURNAL_FILE,
  createDsSourceStateStore
} from '../../scripts/ds-source/state-store.mjs';

const SHA_256_A = `sha256:${'a'.repeat(64)}`;
const SHA_256_B = `sha256:${'b'.repeat(64)}`;

const activeState = {
  schemaVersion: 1,
  revision: 0,
  selection: {
    kind: 'local'
  },
  fingerprint: SHA_256_A,
  packages: {
    '@gol-smiles/tangerina-web-core': {
      packageName: '@gol-smiles/tangerina-web-core',
      resolved: 'link:packages/components',
      integrity: SHA_256_A
    },
    '@gol-smiles/tangerina-react': {
      packageName: '@gol-smiles/tangerina-react',
      resolved: 'link:packages/components-react',
      integrity: SHA_256_A
    },
    '@gol-smiles/tangerina-angular': {
      packageName: '@gol-smiles/tangerina-angular',
      resolved: 'link:packages/components-angular/dist',
      integrity: SHA_256_A
    },
    '@gol-smiles/tangerina-fonts': {
      packageName: '@gol-smiles/tangerina-fonts',
      resolved: 'link:packages/fonts',
      integrity: SHA_256_A
    },
    '@gol-smiles/tangerina-token': {
      packageName: '@gol-smiles/tangerina-token',
      resolved: 'link:packages/tokens',
      integrity: SHA_256_A
    }
  },
  activatedAt: '2026-07-30T19:30:00.000Z'
};

const journalState = {
  schemaVersion: 1,
  transitionId: 'transition-1',
  startedAt: '2026-07-30T19:31:00.000Z',
  phase: 'preparing',
  previous: activeState,
  candidate: {
    selection: {
      kind: 'published',
      profileId: 'tangerina-alpha-current'
    },
    fingerprint: SHA_256_B
  }
};

let stateDirectory: string;

beforeEach(async () => {
  stateDirectory = await mkdtemp(join(tmpdir(), 'koba-ds-state-'));
});

afterEach(async () => {
  await rm(stateDirectory, { recursive: true, force: true });
});

describe('estado local da origem do Design System', () => {
  it('trata active e journal ausentes como estado vazio, sem lançar exceção', async () => {
    const store = createDsSourceStateStore({ directory: stateDirectory });

    expect(await store.readActive()).toEqual({ ok: true, value: null });
    expect(await store.readJournal()).toEqual({ ok: true, value: null });
  });

  it('escreve e substitui active por temp + rename, sem deixar arquivo parcial', async () => {
    const store = createDsSourceStateStore({ directory: stateDirectory });
    const nextState = {
      ...activeState,
      revision: 1,
      fingerprint: SHA_256_B
    };

    expect(await store.writeActive(activeState)).toMatchObject({ ok: true });
    expect(await store.writeActive(nextState)).toMatchObject({ ok: true });
    expect(await store.readActive()).toEqual({ ok: true, value: nextState });
    expect(await readdir(stateDirectory)).toEqual([ACTIVE_STATE_FILE]);
  });

  it('preserva active anterior quando o novo valor não pode ser serializado', async () => {
    const store = createDsSourceStateStore({ directory: stateDirectory });
    await store.writeActive(activeState);
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;

    const result = await store.writeActive(cyclic);

    expect(result).toMatchObject({
      ok: false,
      error: {
        code: 'STATE_WRITE_FAILED',
        target: 'active'
      }
    });
    expect(await store.readActive()).toEqual({ ok: true, value: activeState });
    expect(await readdir(stateDirectory)).toEqual([ACTIVE_STATE_FILE]);
  });

  it('persiste e remove o journal independentemente do active', async () => {
    const store = createDsSourceStateStore({ directory: stateDirectory });
    await store.writeActive(activeState);

    expect(await store.writeJournal(journalState)).toMatchObject({ ok: true });
    expect(await store.readJournal()).toEqual({ ok: true, value: journalState });
    expect((await readdir(stateDirectory)).sort()).toEqual(
      [ACTIVE_STATE_FILE, TRANSITION_JOURNAL_FILE].sort()
    );

    expect(await store.clearJournal()).toMatchObject({ ok: true });
    expect(await store.readJournal()).toEqual({ ok: true, value: null });
    expect(await store.readActive()).toEqual({ ok: true, value: activeState });
  });

  it('devolve JSON corrompido como erro tipado de leitura', async () => {
    await writeFile(join(stateDirectory, ACTIVE_STATE_FILE), '{ inválido', 'utf8');
    const store = createDsSourceStateStore({ directory: stateDirectory });

    expect(await store.readActive()).toMatchObject({
      ok: false,
      error: {
        code: 'STATE_READ_FAILED',
        target: 'active'
      }
    });
  });
});
