import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { DS_PACKAGE_NAMES } from './constants.mjs';
import { dsSourceFailure, dsSourceSuccess } from './errors.mjs';

const WEB_CORE = '@gol-smiles/tangerina-web-core';
const REACT = '@gol-smiles/tangerina-react';
const ANGULAR = '@gol-smiles/tangerina-angular';
const FONTS = '@gol-smiles/tangerina-fonts';
const TOKENS = '@gol-smiles/tangerina-token';

const readJson = async (filePath) => JSON.parse(await readFile(filePath, 'utf8'));

const exportTarget = (packageJson, subpath = '.') => {
  const declaration = packageJson.exports?.[subpath];
  if (typeof declaration === 'string') return declaration;
  if (!declaration || typeof declaration !== 'object') {
    return packageJson.module ?? packageJson.main;
  }
  return declaration.import ?? declaration.default ?? declaration.style ?? declaration.require;
};

const requireFile = (filePath, code, message, diagnostics) => {
  if (!existsSync(filePath)) {
    diagnostics.push({ code, path: filePath, message });
  }
};

const validateManifest = async (docsJsonPath, diagnostics) => {
  let manifest;
  try {
    manifest = await readJson(docsJsonPath);
  } catch {
    diagnostics.push({
      code: 'MANIFEST_MISSING',
      path: docsJsonPath,
      message: 'Manifesto docs.json ausente ou inválido'
    });
    return;
  }

  const components = Array.isArray(manifest?.components) ? manifest.components : [];
  if (components.length === 0) {
    diagnostics.push({
      code: 'MANIFEST_EMPTY',
      path: docsJsonPath,
      message: 'Manifesto não contém componentes'
    });
    return;
  }

  const tags = components.map((component) => component?.tag).filter(Boolean);
  if (new Set(tags).size !== tags.length) {
    diagnostics.push({
      code: 'MANIFEST_DUPLICATE_TAG',
      path: docsJsonPath,
      message: 'Manifesto contém tags duplicadas'
    });
  }
};

export const validateDsGeneration = async ({ packages, catalog, expectedVersions }) => {
  const diagnostics = [];
  const packageJsonByName = {};

  for (const packageName of DS_PACKAGE_NAMES) {
    const packageMetadata = packages[packageName];
    if (!packageMetadata?.root) {
      diagnostics.push({
        code: 'PACKAGE_MISSING',
        packageName,
        message: 'Pacote obrigatório ausente'
      });
      continue;
    }

    const packageJsonPath = join(packageMetadata.root, 'package.json');
    let packageJson;
    try {
      packageJson = await readJson(packageJsonPath);
    } catch {
      diagnostics.push({
        code: 'PACKAGE_JSON_MISSING',
        packageName,
        path: packageJsonPath,
        message: 'package.json ausente ou inválido'
      });
      continue;
    }
    packageJsonByName[packageName] = packageJson;

    if (packageJson.name !== packageName) {
      diagnostics.push({
        code: 'PACKAGE_ID_MISMATCH',
        packageName,
        path: packageJsonPath,
        message: `Nome encontrado: ${String(packageJson.name)}`
      });
    }

    const expectedVersion = expectedVersions?.[packageName] ?? packageMetadata.version;
    if (expectedVersion && packageJson.version !== expectedVersion) {
      diagnostics.push({
        code: 'PACKAGE_VERSION_MISMATCH',
        packageName,
        path: packageJsonPath,
        message: `Esperado ${expectedVersion}; encontrado ${String(packageJson.version)}`
      });
    }

    const target = exportTarget(packageJson);
    if (typeof target === 'string') {
      requireFile(
        resolve(packageMetadata.root, target),
        'PACKAGE_ENTRYPOINT_MISSING',
        'Entrypoint principal ausente',
        diagnostics
      );
    }
  }

  const webRoot = packages[WEB_CORE]?.root;
  if (webRoot) {
    requireFile(
      join(webRoot, 'dist/components/index.js'),
      'WC_COMPONENTS_ENTRYPOINT_MISSING',
      'Entrypoint de Custom Elements ausente',
      diagnostics
    );
    requireFile(
      join(webRoot, 'dist/tangerina/tangerina.css'),
      'WC_CSS_MISSING',
      'CSS global do Web Component ausente',
      diagnostics
    );
  }

  const reactPackage = packageJsonByName[REACT];
  if (reactPackage && !String(reactPackage.peerDependencies?.react ?? '').includes('18')) {
    diagnostics.push({
      code: 'REACT_PEER_INCOMPATIBLE',
      packageName: REACT,
      message: 'Wrapper React não declara compatibilidade com React 18'
    });
  }

  const angularPackage = packageJsonByName[ANGULAR];
  if (
    angularPackage &&
    !String(angularPackage.peerDependencies?.['@angular/core'] ?? '').includes('20')
  ) {
    diagnostics.push({
      code: 'ANGULAR_PEER_INCOMPATIBLE',
      packageName: ANGULAR,
      message: 'Wrapper Angular não declara compatibilidade com Angular 20'
    });
  }

  if (packages[FONTS]?.root) {
    requireFile(
      join(packages[FONTS].root, 'dist/fonts.css'),
      'FONTS_ENTRYPOINT_MISSING',
      'CSS de fontes ausente',
      diagnostics
    );
  }
  if (packages[TOKENS]?.root) {
    requireFile(
      join(packages[TOKENS].root, 'dist/tokens.css'),
      'TOKENS_ENTRYPOINT_MISSING',
      'CSS de tokens ausente',
      diagnostics
    );
  }

  await validateManifest(catalog.docsJsonPath, diagnostics);

  if (diagnostics.length > 0) {
    return dsSourceFailure(
      'VALIDATION_FAILED',
      'A origem não atende aos contratos obrigatórios do Koba',
      diagnostics
    );
  }

  return dsSourceSuccess({ packageJsonByName });
};
