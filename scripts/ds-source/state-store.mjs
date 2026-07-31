import { randomUUID } from 'node:crypto';
import {
  mkdir,
  open,
  readFile,
  rename,
  rm,
  unlink
} from 'node:fs/promises';
import { basename, join } from 'node:path';
import { dsSourceFailure, dsSourceSuccess } from './errors.mjs';

export const ACTIVE_STATE_FILE = 'active.json';
export const TRANSITION_JOURNAL_FILE = 'transition.json';

const causeMessage = (cause) =>
  cause instanceof Error ? cause.message : 'falha desconhecida de filesystem';

const readJson = async (filePath, target) => {
  let source;
  try {
    source = await readFile(filePath, 'utf8');
  } catch (cause) {
    if (cause && typeof cause === 'object' && cause.code === 'ENOENT') {
      return dsSourceSuccess(null);
    }
    return dsSourceFailure(
      'STATE_READ_FAILED',
      `Não foi possível ler o estado ${target}`,
      [],
      { target, path: filePath, reason: causeMessage(cause) }
    );
  }

  try {
    return dsSourceSuccess(JSON.parse(source));
  } catch (cause) {
    return dsSourceFailure(
      'STATE_READ_FAILED',
      `O estado ${target} não contém JSON válido`,
      [{ path: filePath, message: 'conteúdo JSON corrompido' }],
      { target, path: filePath, reason: causeMessage(cause) }
    );
  }
};

const atomicWriteJson = async (directory, fileName, value, target) => {
  const filePath = join(directory, fileName);
  let serialized;
  try {
    serialized = JSON.stringify(value, null, 2);
    if (typeof serialized !== 'string') {
      throw new TypeError('valor não serializável');
    }
  } catch (cause) {
    return dsSourceFailure(
      'STATE_WRITE_FAILED',
      `Não foi possível serializar o estado ${target}`,
      [],
      { target, path: filePath, reason: causeMessage(cause) }
    );
  }

  let temporaryPath;
  let temporaryFile;
  try {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    temporaryPath = join(
      directory,
      `.${basename(fileName)}.${process.pid}.${randomUUID()}.tmp`
    );
    temporaryFile = await open(temporaryPath, 'wx', 0o600);
    await temporaryFile.writeFile(`${serialized}\n`, 'utf8');
    await temporaryFile.sync();
    await temporaryFile.close();
    temporaryFile = undefined;
    await rename(temporaryPath, filePath);
    return dsSourceSuccess(undefined);
  } catch (cause) {
    if (temporaryFile) {
      await temporaryFile.close().catch(() => undefined);
    }
    if (temporaryPath) {
      await rm(temporaryPath, { force: true }).catch(() => undefined);
    }
    return dsSourceFailure(
      'STATE_WRITE_FAILED',
      `Não foi possível persistir o estado ${target}`,
      [],
      { target, path: filePath, reason: causeMessage(cause) }
    );
  }
};

export const createDsSourceStateStore = ({ directory }) => {
  if (typeof directory !== 'string' || directory.length === 0) {
    throw new TypeError('createDsSourceStateStore requer directory');
  }

  const activePath = join(directory, ACTIVE_STATE_FILE);
  const journalPath = join(directory, TRANSITION_JOURNAL_FILE);

  return Object.freeze({
    readActive: () => readJson(activePath, 'active'),
    writeActive: (value) => atomicWriteJson(directory, ACTIVE_STATE_FILE, value, 'active'),
    readJournal: () => readJson(journalPath, 'journal'),
    writeJournal: (value) =>
      atomicWriteJson(directory, TRANSITION_JOURNAL_FILE, value, 'journal'),
    clearJournal: async () => {
      try {
        await unlink(journalPath);
        return dsSourceSuccess(undefined);
      } catch (cause) {
        if (cause && typeof cause === 'object' && cause.code === 'ENOENT') {
          return dsSourceSuccess(undefined);
        }
        return dsSourceFailure(
          'STATE_WRITE_FAILED',
          'Não foi possível remover o journal',
          [],
          { target: 'journal', path: journalPath, reason: causeMessage(cause) }
        );
      }
    }
  });
};
