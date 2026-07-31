import { randomUUID } from 'node:crypto';
import { DS_SOURCE_SCHEMA_VERSION } from './constants.mjs';
import {
  generationToActiveState,
  generationToSnapshot
} from './generation-store.mjs';

const phaseMessage = {
  preparing: 'Preparando os cinco pacotes da origem selecionada…',
  validating: 'Validando manifesto, entrypoints, assets e wrappers…',
  restarting: 'Reiniciando o Koba com a origem validada…',
  rollback: 'Restaurando a origem anterior…'
};

const safeMessages = {
  PROFILE_NOT_FOUND: 'O profile selecionado não está mais disponível.',
  PROFILE_INVALID: 'O profile selecionado não atende ao schema do Koba.',
  PROFILE_READ_FAILED: 'O profile selecionado não pôde ser lido.',
  LOCAL_CHECKOUT_INVALID: 'O checkout local não contém uma origem válida.',
  TARBALL_OVERRIDE_MISSING: 'Um tarball do profile não possui override local válido.',
  INTEGRITY_MISMATCH: 'A integridade de um tarball não corresponde ao profile.',
  RESOLUTION_FAILED: 'Os cinco pacotes da origem não puderam ser resolvidos.',
  VALIDATION_FAILED: 'A origem não atende aos contratos obrigatórios do Koba.',
  STATE_WRITE_FAILED: 'O estado ativo não pôde ser persistido.'
};

const sanitizeDiagnostics = (diagnostics = []) =>
  diagnostics.map((diagnostic) => ({
    ...(diagnostic.packageName ? { packageName: diagnostic.packageName } : {}),
    message: diagnostic.message ?? 'Falha sem detalhe adicional'
  }));

const toFailure = (
  error,
  stage,
  {
    candidateId,
    previousSourcePreserved = true,
    retryable = true
  } = {}
) => ({
  code: error?.code ?? 'UNKNOWN_FAILURE',
  stage,
  message:
    safeMessages[error?.code] ??
    'Não foi possível aplicar a origem selecionada.',
  previousSourcePreserved,
  retryable,
  ...(candidateId ? { candidateId } : {}),
  diagnostics: sanitizeDiagnostics(error?.diagnostics)
});

export const createDsSourceControl = ({
  generationStore,
  stateStore,
  runtime,
  mode = 'dev',
  onStableSnapshot = async () => undefined
}) => {
  let activeRecord = null;
  let candidates = [];
  let revision = 0;
  let phase = 'idle';
  let operation;
  let lastFailure;
  let activationInProgress = false;

  const snapshot = () =>
    generationToSnapshot(activeRecord.generation, {
      mode,
      revision,
      candidates,
      phase,
      operation,
      lastFailure
    });

  const persistStableSnapshot = async () => {
    await onStableSnapshot(snapshot());
  };

  const fail = async (failure) => {
    lastFailure = failure;
    phase = failure.code === 'ROLLBACK_FAILED' ? 'fatal' : 'failed';
    operation = undefined;
    await persistStableSnapshot();
    return {
      ok: false,
      snapshot: snapshot(),
      failure
    };
  };

  const initialize = async () => {
    const candidatesResult = await generationStore.listCandidates();
    if (!candidatesResult.ok) return candidatesResult;
    candidates = candidatesResult.value;

    const [activeResult, journalResult] = await Promise.all([
      stateStore.readActive(),
      stateStore.readJournal()
    ]);
    if (!activeResult.ok) return activeResult;
    if (!journalResult.ok) return journalResult;

    const persisted = activeResult.value;
    let prepared;
    if (!persisted) {
      prepared = await generationStore.prepareLocal();
    } else if (persisted.selection?.kind === 'published') {
      prepared = await generationStore.readPublishedGeneration(
        persisted.fingerprint
      );
    } else {
      prepared = await generationStore.prepareLocal();
    }
    if (!prepared.ok) return prepared;

    activeRecord = prepared.value;
    revision = Number.isInteger(persisted?.revision) ? persisted.revision : 0;
    phase = 'ready';

    if (!persisted || persisted.fingerprint !== activeRecord.generation.fingerprint) {
      const writeResult = await stateStore.writeActive(
        generationToActiveState(activeRecord.generation, revision)
      );
      if (!writeResult.ok) return writeResult;
    }

    if (journalResult.value) {
      const clearResult = await stateStore.clearJournal();
      if (!clearResult.ok) return clearResult;
      lastFailure = {
        code: 'INCOMPLETE_TRANSITION_RECOVERED',
        stage: 'rollback',
        message: 'Uma troca interrompida foi descartada; a última origem confirmada foi restaurada.',
        previousSourcePreserved: true,
        retryable: false,
        diagnostics: []
      };
    }

    await persistStableSnapshot();
    return { ok: true, value: { snapshot: snapshot(), activeRecord } };
  };

  const activate = async ({ candidateId, expectedRevision }) => {
    if (mode !== 'dev') {
      return fail({
        code: 'DEV_ONLY',
        stage: 'prepare',
        message: 'Troca de origem está disponível somente no ambiente de desenvolvimento.',
        previousSourcePreserved: true,
        retryable: false,
        candidateId,
        diagnostics: []
      });
    }
    if (activationInProgress) {
      return {
        ok: false,
        snapshot: snapshot(),
        failure: {
          code: 'BUSY',
          stage: 'prepare',
          message: 'Outra troca de origem já está em andamento.',
          previousSourcePreserved: true,
          retryable: true,
          candidateId,
          diagnostics: []
        }
      };
    }
    if (expectedRevision !== revision) {
      return {
        ok: false,
        snapshot: snapshot(),
        failure: {
          code: 'STALE_REVISION',
          stage: 'prepare',
          message: 'A origem ativa mudou. Atualize a seleção antes de tentar novamente.',
          previousSourcePreserved: true,
          retryable: true,
          candidateId,
          diagnostics: []
        }
      };
    }
    if (candidateId === activeRecord.generation.id) {
      return { ok: true, changed: false, snapshot: snapshot() };
    }
    const candidate = candidates.find((item) => item.id === candidateId);
    if (!candidate) {
      return fail({
        code: 'PROFILE_NOT_FOUND',
        stage: 'resolve',
        message: 'A origem selecionada não existe.',
        previousSourcePreserved: true,
        retryable: false,
        candidateId,
        diagnostics: []
      });
    }

    activationInProgress = true;
    const operationId = randomUUID();
    const previousRecord = activeRecord;
    const previousState = generationToActiveState(
      previousRecord.generation,
      revision
    );

    try {
      phase = 'preparing';
      lastFailure = undefined;
      operation = {
        id: operationId,
        phase,
        message: phaseMessage[phase],
        candidateId
      };

      const prepared =
        candidate.kind === 'local'
          ? await generationStore.prepareLocal()
          : await generationStore.preparePublished(candidate.id);
      if (!prepared.ok) {
        return await fail(
          toFailure(prepared.error, 'prepare', { candidateId })
        );
      }

      phase = 'validating';
      operation = { ...operation, phase, message: phaseMessage[phase] };

      const journalResult = await stateStore.writeJournal({
        schemaVersion: DS_SOURCE_SCHEMA_VERSION,
        transitionId: operationId,
        startedAt: new Date().toISOString(),
        phase: 'restarting',
        previous: previousState,
        candidate: {
          selection:
            prepared.value.generation.kind === 'local'
              ? { kind: 'local' }
              : {
                  kind: 'published',
                  profileId: prepared.value.generation.id
                },
          fingerprint: prepared.value.generation.fingerprint
        }
      });
      if (!journalResult.ok) {
        return await fail(
          toFailure(journalResult.error, 'prepare', { candidateId })
        );
      }

      phase = 'restarting';
      operation = { ...operation, phase, message: phaseMessage[phase] };
      const restartResult = await runtime.restartWith(
        prepared.value.descriptorPath
      );
      if (!restartResult.ok) {
        phase = 'rollback';
        operation = { ...operation, phase, message: phaseMessage[phase] };
        const restoreResult = await runtime.restartWith(
          previousRecord.descriptorPath
        );
        await stateStore.clearJournal();
        if (!restoreResult.ok) {
          return await fail({
            code: 'ROLLBACK_FAILED',
            stage: 'rollback',
            message: 'A origem candidata falhou e a origem anterior não pôde ser reiniciada.',
            previousSourcePreserved: false,
            retryable: false,
            candidateId,
            diagnostics: sanitizeDiagnostics(restoreResult.error?.diagnostics)
          });
        }
        return await fail({
          code: restartResult.error?.code ?? 'RESTART_FAILED',
          stage: 'restart',
          message:
            restartResult.error?.message ??
            'A origem candidata não ficou saudável e foi revertida.',
          previousSourcePreserved: true,
          retryable: true,
          candidateId,
          diagnostics: sanitizeDiagnostics(restartResult.error?.diagnostics)
        });
      }

      const nextRevision = revision + 1;
      const activeWriteResult = await stateStore.writeActive(
        generationToActiveState(prepared.value.generation, nextRevision)
      );
      if (!activeWriteResult.ok) {
        phase = 'rollback';
        operation = { ...operation, phase, message: phaseMessage[phase] };
        const restoreResult = await runtime.restartWith(
          previousRecord.descriptorPath
        );
        await stateStore.clearJournal();
        if (!restoreResult.ok) {
          return await fail({
            code: 'ROLLBACK_FAILED',
            stage: 'rollback',
            message: 'A nova origem iniciou, mas o estado não foi salvo e o rollback falhou.',
            previousSourcePreserved: false,
            retryable: false,
            candidateId,
            diagnostics: []
          });
        }
        return await fail(
          toFailure(activeWriteResult.error, 'rollback', { candidateId })
        );
      }

      activeRecord = prepared.value;
      revision = nextRevision;
      phase = 'ready';
      operation = undefined;
      lastFailure = undefined;
      await stateStore.clearJournal();
      await persistStableSnapshot();
      return { ok: true, changed: true, snapshot: snapshot() };
    } finally {
      activationInProgress = false;
    }
  };

  return Object.freeze({
    initialize,
    inspect: async () => snapshot(),
    activate
  });
};
