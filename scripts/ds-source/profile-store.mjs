import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { DS_PACKAGE_KEYS, DS_SOURCE_SCHEMA_VERSION } from './constants.mjs';
import { dsSourceFailure, dsSourceSuccess } from './errors.mjs';

const IDENTIFIER_PATTERN = /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/;
const NUMERIC_IDENTIFIER = String.raw`(?:0|[1-9]\d*)`;
const NON_NUMERIC_IDENTIFIER = String.raw`(?:\d*[A-Za-z-][0-9A-Za-z-]*)`;
const PRERELEASE_IDENTIFIER = `(?:${NUMERIC_IDENTIFIER}|${NON_NUMERIC_IDENTIFIER})`;
const EXACT_SEMVER_PATTERN = new RegExp(
  `^${NUMERIC_IDENTIFIER}\\.${NUMERIC_IDENTIFIER}\\.${NUMERIC_IDENTIFIER}` +
    `(?:-${PRERELEASE_IDENTIFIER}(?:\\.${PRERELEASE_IDENTIFIER})*)?` +
    String.raw`(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$`
);
const SHA512_INTEGRITY_PATTERN = /^sha512-[A-Za-z0-9+/]{86}==$/;
const packagePath = (packageName) => `packages[${JSON.stringify(packageName)}]`;

const isPlainObject = (value) => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
};

const reportUnknownKeys = (value, allowed, path, diagnostics) => {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) {
      diagnostics.push({ path: `${path}.${key}`, message: 'propriedade não permitida' });
    }
  }
};

const validateExactVersion = (value, path, diagnostics) => {
  if (typeof value !== 'string' || !EXACT_SEMVER_PATTERN.test(value)) {
    diagnostics.push({
      path,
      message: 'deve ser uma versão SemVer exata, sem tag ou range'
    });
  }
};

const validateArtifact = (artifact, path, diagnostics) => {
  if (!isPlainObject(artifact)) {
    diagnostics.push({ path, message: 'deve ser um objeto de artefato' });
    return;
  }

  if (artifact.kind === 'registry') {
    reportUnknownKeys(artifact, new Set(['kind', 'version']), path, diagnostics);
    validateExactVersion(artifact.version, `${path}.version`, diagnostics);
    return;
  }

  if (artifact.kind === 'tarball') {
    reportUnknownKeys(
      artifact,
      new Set(['kind', 'ref', 'version', 'integrity']),
      path,
      diagnostics
    );
    if (typeof artifact.ref !== 'string' || !IDENTIFIER_PATTERN.test(artifact.ref)) {
      diagnostics.push({
        path: `${path}.ref`,
        message: 'deve ser uma referência lógica em kebab/snake/dot case'
      });
    }
    validateExactVersion(artifact.version, `${path}.version`, diagnostics);
    if (
      typeof artifact.integrity !== 'string' ||
      !SHA512_INTEGRITY_PATTERN.test(artifact.integrity)
    ) {
      diagnostics.push({
        path: `${path}.integrity`,
        message: 'deve conter um digest SHA-512 completo no formato SRI'
      });
    }
    return;
  }

  diagnostics.push({
    path: `${path}.kind`,
    message: 'deve ser "registry" ou "tarball"'
  });
};

export const validateDsProfile = (candidate) => {
  const diagnostics = [];

  if (!isPlainObject(candidate)) {
    return dsSourceFailure('PROFILE_INVALID', 'Perfil deve ser um objeto JSON', [
      { path: '$', message: 'objeto esperado' }
    ]);
  }

  reportUnknownKeys(
    candidate,
    new Set(['$schema', 'schemaVersion', 'id', 'label', 'description', 'packages']),
    '$',
    diagnostics
  );

  if (candidate.schemaVersion !== DS_SOURCE_SCHEMA_VERSION) {
    diagnostics.push({
      path: 'schemaVersion',
      message: `deve ser ${DS_SOURCE_SCHEMA_VERSION}`
    });
  }

  if (typeof candidate.id !== 'string' || !IDENTIFIER_PATTERN.test(candidate.id)) {
    diagnostics.push({
      path: 'id',
      message: 'deve ser um identificador estável em kebab/snake/dot case'
    });
  }

  if (
    typeof candidate.label !== 'string' ||
    candidate.label.trim().length === 0 ||
    candidate.label.length > 120
  ) {
    diagnostics.push({
      path: 'label',
      message: 'deve ser um texto não vazio com até 120 caracteres'
    });
  }

  if (
    candidate.description !== undefined &&
    (typeof candidate.description !== 'string' ||
      candidate.description.trim().length === 0 ||
      candidate.description.length > 240)
  ) {
    diagnostics.push({
      path: 'description',
      message: 'deve ser um texto não vazio com até 240 caracteres'
    });
  }

  if (!isPlainObject(candidate.packages)) {
    diagnostics.push({ path: 'packages', message: 'deve ser um objeto' });
  } else {
    const packageKeys = Object.keys(candidate.packages);
    const expectedKeys = new Set(DS_PACKAGE_KEYS);

    for (const key of DS_PACKAGE_KEYS) {
      if (!Object.hasOwn(candidate.packages, key)) {
        diagnostics.push({
          path: packagePath(key),
          message: 'pacote obrigatório ausente'
        });
      }
    }

    for (const key of packageKeys) {
      if (!expectedKeys.has(key)) {
        diagnostics.push({
          path: packagePath(key),
          message: 'pacote não permitido'
        });
      }
    }

    for (const key of DS_PACKAGE_KEYS) {
      if (Object.hasOwn(candidate.packages, key)) {
        validateArtifact(candidate.packages[key], packagePath(key), diagnostics);
      }
    }
  }

  if (diagnostics.length > 0) {
    return dsSourceFailure(
      'PROFILE_INVALID',
      `Perfil ${typeof candidate.id === 'string' ? `"${candidate.id}" ` : ''}inválido`,
      diagnostics
    );
  }

  return dsSourceSuccess({
    schemaVersion: DS_SOURCE_SCHEMA_VERSION,
    id: candidate.id,
    label: candidate.label.trim(),
    ...(candidate.description
      ? { description: candidate.description.trim() }
      : {}),
    packages: Object.fromEntries(
      DS_PACKAGE_KEYS.map((key) => [key, Object.freeze({ ...candidate.packages[key] })])
    )
  });
};

export const readDsProfile = async (filePath) => {
  let source;
  try {
    source = await readFile(filePath, 'utf8');
  } catch (cause) {
    const code = cause && typeof cause === 'object' && cause.code === 'ENOENT'
      ? 'PROFILE_NOT_FOUND'
      : 'PROFILE_READ_FAILED';
    return dsSourceFailure(code, `Não foi possível ler o perfil em ${filePath}`, [], {
      path: filePath
    });
  }

  let candidate;
  try {
    candidate = JSON.parse(source);
  } catch {
    return dsSourceFailure('PROFILE_INVALID', `JSON inválido em ${filePath}`, [
      { path: '$', message: 'conteúdo não é JSON válido' }
    ], {
      path: filePath
    });
  }

  const result = validateDsProfile(candidate);
  if (!result.ok) {
    return {
      ok: false,
      error: Object.freeze({ ...result.error, path: filePath })
    };
  }
  return result;
};

export const readDsProfiles = async (directory) => {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (cause) {
    const code = cause && typeof cause === 'object' && cause.code === 'ENOENT'
      ? 'PROFILE_DIRECTORY_NOT_FOUND'
      : 'PROFILE_READ_FAILED';
    return dsSourceFailure(code, `Não foi possível ler perfis em ${directory}`, [], {
      path: directory
    });
  }

  const fileNames = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
    .map((entry) => entry.name)
    .sort((left, right) => left.localeCompare(right));
  const profiles = [];

  for (const fileName of fileNames) {
    const result = await readDsProfile(join(directory, fileName));
    if (!result.ok) return result;
    profiles.push(result.value);
  }

  const duplicate = profiles.find(
    (profile, index) => profiles.findIndex((other) => other.id === profile.id) !== index
  );
  if (duplicate) {
    return dsSourceFailure('PROFILE_INVALID', `ID de perfil duplicado: ${duplicate.id}`, [
      { path: 'id', message: 'cada perfil deve ter um id único' }
    ]);
  }

  return dsSourceSuccess(profiles);
};
