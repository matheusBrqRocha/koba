import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error — módulo Node ESM compartilhado com scripts
import { createDsSourceControl } from '../../scripts/ds-source/control.mjs';

const PACKAGE_NAMES = [
  '@gol-smiles/tangerina-web-core',
  '@gol-smiles/tangerina-react',
  '@gol-smiles/tangerina-angular',
  '@gol-smiles/tangerina-fonts',
  '@gol-smiles/tangerina-token'
];

const record = (id: string, kind: 'local' | 'published') => ({
  descriptorPath: `/generations/${id}.json`,
  generation: {
    schemaVersion: 1,
    kind,
    id,
    label: kind === 'local' ? 'Checkout local' : 'Alpha integrada',
    fingerprint: `sha256:${kind === 'local' ? 'a' : 'b'.repeat(1)}`.replace(
      /.$/,
      kind === 'local' ? 'a'.repeat(64) : 'b'.repeat(64)
    ),
    packages: Object.fromEntries(
      PACKAGE_NAMES.map((name) => [
        name,
        {
          name,
          root: `/packages/${id}/${name}`,
          version: '1.0.0',
          source: kind === 'local' ? 'local' : 'registry',
          ...(kind === 'published' ? { integrity: `sha512-${'A'.repeat(86)}==` } : {})
        }
      ])
    ),
    catalog: {
      docsJsonPath: `/generations/${id}/docs.json`,
      storiesDir: `/generations/${id}/stories`
    }
  }
});

const success = (value: unknown = undefined) => ({ ok: true, value });

const createHarness = ({
  preparePublished = success(record('alpha-integrada', 'published')),
  runtimeResults = [success()]
}: {
  preparePublished?: unknown;
  runtimeResults?: unknown[];
} = {}) => {
  const local = record('local', 'local');
  let activeState: unknown = null;
  let journal: unknown = null;
  const generationStore = {
    listCandidates: vi.fn().mockResolvedValue(
      success([
        {
          kind: 'local',
          id: 'local',
          label: 'Checkout local',
          availability: 'selectable',
          diagnostics: []
        },
        {
          kind: 'published',
          id: 'alpha-integrada',
          label: 'Alpha integrada',
          availability: 'selectable',
          diagnostics: []
        }
      ])
    ),
    prepareLocal: vi.fn().mockResolvedValue(success(local)),
    preparePublished: vi.fn().mockResolvedValue(preparePublished),
    readPublishedGeneration: vi.fn()
  };
  const stateStore = {
    readActive: vi.fn().mockImplementation(async () => success(activeState)),
    writeActive: vi.fn().mockImplementation(async (value) => {
      activeState = value;
      return success();
    }),
    readJournal: vi.fn().mockImplementation(async () => success(journal)),
    writeJournal: vi.fn().mockImplementation(async (value) => {
      journal = value;
      return success();
    }),
    clearJournal: vi.fn().mockImplementation(async () => {
      journal = null;
      return success();
    })
  };
  const restartWith = vi.fn();
  runtimeResults.forEach((result) => restartWith.mockResolvedValueOnce(result));
  const stableSnapshots: unknown[] = [];
  const control = createDsSourceControl({
    generationStore,
    stateStore,
    runtime: { restartWith },
    onStableSnapshot: async (snapshot: unknown) => {
      stableSnapshots.push(snapshot);
    }
  });

  return {
    control,
    generationStore,
    stateStore,
    restartWith,
    stableSnapshots,
    getActiveState: () => activeState
  };
};

describe('DsSourceControl', () => {
  it('inicializa local, expõe candidates opacos e persiste revision zero', async () => {
    const harness = createHarness();

    expect(await harness.control.initialize()).toMatchObject({ ok: true });
    const snapshot = await harness.control.inspect();

    expect(snapshot).toMatchObject({
      mode: 'dev',
      revision: 0,
      phase: 'ready',
      active: { id: 'local', kind: 'local' }
    });
    expect(snapshot.candidates.map((candidate: { id: string }) => candidate.id)).toEqual([
      'local',
      'alpha-integrada'
    ]);
    expect(harness.getActiveState()).toMatchObject({
      revision: 0,
      selection: { kind: 'local' }
    });
  });

  it('recusa revision desatualizada sem preparar ou reiniciar', async () => {
    const harness = createHarness();
    await harness.control.initialize();

    const result = await harness.control.activate({
      candidateId: 'alpha-integrada',
      expectedRevision: 9
    });

    expect(result).toMatchObject({
      ok: false,
      failure: {
        code: 'STALE_REVISION',
        candidateId: 'alpha-integrada',
        previousSourcePreserved: true
      }
    });
    expect(harness.generationStore.preparePublished).not.toHaveBeenCalled();
    expect(harness.restartWith).not.toHaveBeenCalled();
  });

  it('mantém a origem local quando preparação falha', async () => {
    const harness = createHarness({
      preparePublished: {
        ok: false,
        error: {
          code: 'INTEGRITY_MISMATCH',
          message: 'SHA-512 divergente',
          diagnostics: []
        }
      }
    });
    await harness.control.initialize();

    const result = await harness.control.activate({
      candidateId: 'alpha-integrada',
      expectedRevision: 0
    });

    expect(result).toMatchObject({
      ok: false,
      snapshot: { revision: 0, active: { id: 'local' } },
      failure: {
        code: 'INTEGRITY_MISMATCH',
        candidateId: 'alpha-integrada',
        previousSourcePreserved: true
      }
    });
    expect(harness.restartWith).not.toHaveBeenCalled();
  });

  it('promove a geração somente após restart saudável', async () => {
    const harness = createHarness();
    await harness.control.initialize();

    const result = await harness.control.activate({
      candidateId: 'alpha-integrada',
      expectedRevision: 0
    });

    expect(result).toMatchObject({
      ok: true,
      changed: true,
      snapshot: {
        revision: 1,
        phase: 'ready',
        active: { id: 'alpha-integrada', kind: 'published' }
      }
    });
    expect(harness.restartWith).toHaveBeenCalledOnce();
    expect(harness.getActiveState()).toMatchObject({
      revision: 1,
      selection: { kind: 'published', profileId: 'alpha-integrada' }
    });
  });

  it('restaura a origem anterior quando a candidata não fica saudável', async () => {
    const harness = createHarness({
      runtimeResults: [
        {
          ok: false,
          error: {
            code: 'HEALTH_CHECK_FAILED',
            message: 'Angular não respondeu',
            diagnostics: []
          }
        },
        success()
      ]
    });
    await harness.control.initialize();

    const result = await harness.control.activate({
      candidateId: 'alpha-integrada',
      expectedRevision: 0
    });

    expect(result).toMatchObject({
      ok: false,
      snapshot: { revision: 0, active: { id: 'local' } },
      failure: {
        code: 'HEALTH_CHECK_FAILED',
        candidateId: 'alpha-integrada',
        previousSourcePreserved: true
      }
    });
    expect(harness.restartWith).toHaveBeenNthCalledWith(
      1,
      '/generations/alpha-integrada.json'
    );
    expect(harness.restartWith).toHaveBeenNthCalledWith(
      2,
      '/generations/local.json'
    );
  });

  it('expõe ROLLBACK_FAILED sem anunciar preservação falsa', async () => {
    const harness = createHarness({
      runtimeResults: [
        {
          ok: false,
          error: {
            code: 'RESTART_FAILED',
            message: 'Stack candidata falhou',
            diagnostics: []
          }
        },
        {
          ok: false,
          error: {
            code: 'RESTART_FAILED',
            message: 'Stack anterior falhou',
            diagnostics: []
          }
        }
      ]
    });
    await harness.control.initialize();

    const result = await harness.control.activate({
      candidateId: 'alpha-integrada',
      expectedRevision: 0
    });

    expect(result).toMatchObject({
      ok: false,
      snapshot: { phase: 'fatal', active: { id: 'local' } },
      failure: {
        code: 'ROLLBACK_FAILED',
        candidateId: 'alpha-integrada',
        previousSourcePreserved: false,
        retryable: false
      }
    });
  });
});
