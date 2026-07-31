import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import {
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile
} from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { resolveDsRoot } from '../../vite-plugins/ds-root.mjs';
import { buildKobaManifest } from '../../vite-plugins/catalog/manifest.mjs';
import {
  DS_LOCAL_PACKAGE_PATHS,
  DS_PACKAGE_NAMES,
  DS_SOURCE_SCHEMA_VERSION
} from './constants.mjs';
import { runCommand } from './command-runner.mjs';
import { dsSourceFailure, dsSourceSuccess } from './errors.mjs';
import { fingerprintDsSource } from './identity.mjs';
import { readDsProfile, readDsProfiles } from './profile-store.mjs';
import { validateDsGeneration } from './validators.mjs';

const WEB_CORE = '@gol-smiles/tangerina-web-core';
const GENERATION_FILE = 'generation.json';
const VALIDATED_MARKER = '.validated';
const VALIDATOR_VERSION = 1;

const safeReason = (cause) =>
  cause instanceof Error ? cause.message : 'falha desconhecida';

const readJson = async (filePath) => JSON.parse(await readFile(filePath, 'utf8'));

const attachManifestSummary = async (generation) => {
  const docsJson = await readJson(generation.catalog.docsJsonPath);
  const manifest = buildKobaManifest(docsJson, {
    generation,
    storiesDir: generation.catalog.storiesDir
  });
  generation.catalog.summary = manifest.summary;
  return generation;
};

const writeJson = async (filePath, value) => {
  await mkdir(dirname(filePath), { recursive: true });
  const temporaryPath = `${filePath}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporaryPath, `${JSON.stringify(value, null, 2)}\n`, {
      encoding: 'utf8',
      mode: 0o600,
      flag: 'wx'
    });
    await rename(temporaryPath, filePath);
  } catch (cause) {
    await rm(temporaryPath, { force: true }).catch(() => undefined);
    throw cause;
  }
};

const parsePnpmJsonValue = (value) => {
  try {
    return JSON.parse(value);
  } catch {
    return value.trim();
  }
};

const sha512ForFile = async (filePath) => {
  const content = await readFile(filePath);
  return `sha512-${createHash('sha512').update(content).digest('base64')}`;
};

const readOverrides = async (filePath) => {
  if (!existsSync(filePath)) {
    return dsSourceSuccess({ schemaVersion: DS_SOURCE_SCHEMA_VERSION, tarballs: {} });
  }

  let candidate;
  try {
    candidate = await readJson(filePath);
  } catch {
    return dsSourceFailure(
      'PROFILE_INVALID',
      'O arquivo local de overrides não contém JSON válido',
      [{ path: filePath, message: 'JSON inválido' }]
    );
  }

  if (
    candidate?.schemaVersion !== DS_SOURCE_SCHEMA_VERSION ||
    !candidate.tarballs ||
    typeof candidate.tarballs !== 'object' ||
    Array.isArray(candidate.tarballs)
  ) {
    return dsSourceFailure(
      'PROFILE_INVALID',
      'O arquivo local de overrides não atende ao schema',
      [{ path: filePath, message: 'schemaVersion ou tarballs inválido' }]
    );
  }

  return dsSourceSuccess(candidate);
};

const gitIdentity = async (root, runner) => {
  const [branch, commit, status] = await Promise.all([
    runner('git', ['-C', root, 'branch', '--show-current']),
    runner('git', ['-C', root, 'rev-parse', 'HEAD']),
    runner('git', ['-C', root, 'status', '--porcelain'])
  ]);
  return {
    branch: branch.ok ? branch.stdout || 'detached' : 'desconhecida',
    commit: commit.ok ? commit.stdout : undefined,
    dirty: status.ok ? status.stdout.length > 0 : undefined
  };
};

const toPackageMetadata = async (packageName, root, source, integrity) => {
  const packageJson = await readJson(join(root, 'package.json'));
  return {
    name: packageName,
    root,
    version: packageJson.version,
    source,
    ...(integrity ? { integrity } : {})
  };
};

const publicPackages = (generation) =>
  DS_PACKAGE_NAMES.map((packageName) => {
    const packageMetadata = generation.packages[packageName];
    return {
      name: packageName,
      version: packageMetadata.version,
      source: packageMetadata.source,
      ...(packageMetadata.integrity
        ? { integrity: packageMetadata.integrity }
        : {})
    };
  });

export const generationToSnapshot = (
  generation,
  {
    mode,
    revision = 0,
    candidates = [],
    phase = 'ready',
    operation,
    lastFailure
  }
) => ({
  schemaVersion: DS_SOURCE_SCHEMA_VERSION,
  mode,
  revision,
  phase,
  active: {
    kind: generation.kind,
    id: generation.id,
    label: generation.label,
    ...(generation.fingerprint ? { fingerprint: generation.fingerprint } : {}),
    ...(generation.identity ?? {}),
    ...(generation.catalog?.summary
      ? { manifest: generation.catalog.summary }
      : {}),
    packages: publicPackages(generation)
  },
  candidates,
  ...(operation ? { operation } : {}),
  ...(lastFailure ? { lastFailure } : {})
});

export const generationToActiveState = (generation, revision) => ({
  schemaVersion: DS_SOURCE_SCHEMA_VERSION,
  revision,
  selection:
    generation.kind === 'local'
      ? { kind: 'local' }
      : { kind: 'published', profileId: generation.id },
  fingerprint: generation.fingerprint,
  packages: Object.fromEntries(
    DS_PACKAGE_NAMES.map((packageName) => {
      const packageMetadata = generation.packages[packageName];
      return [
        packageName,
        {
          packageName,
          resolved:
            packageMetadata.source === 'local'
              ? `local:${DS_LOCAL_PACKAGE_PATHS[packageName]}`
              : `${packageMetadata.source}:${packageMetadata.version}`,
          integrity: packageMetadata.integrity ?? generation.fingerprint
        }
      ];
    })
  ),
  activatedAt: new Date().toISOString()
});

export const createDsGenerationStore = ({
  kobaRoot,
  dsRoot = resolveDsRoot(kobaRoot),
  profilesDirectory = join(kobaRoot, 'config/ds-profiles'),
  overridesFile = join(kobaRoot, '.koba/ds-source.overrides.json'),
  stateDirectory = join(kobaRoot, '.koba/ds-source'),
  runner = runCommand
}) => {
  const generationsDirectory = join(stateDirectory, 'generations');
  const localDirectory = join(stateDirectory, 'local');

  const prepareLocal = async () => {
    if (!existsSync(dsRoot)) {
      return dsSourceFailure(
        'LOCAL_CHECKOUT_INVALID',
        'Checkout local do Tangerina não encontrado',
        []
      );
    }

    const packages = {};
    try {
      for (const packageName of DS_PACKAGE_NAMES) {
        const root = join(dsRoot, DS_LOCAL_PACKAGE_PATHS[packageName]);
        packages[packageName] = await toPackageMetadata(packageName, root, 'local');
      }
    } catch (cause) {
      return dsSourceFailure(
        'LOCAL_CHECKOUT_INVALID',
        'O checkout local não contém os cinco pacotes esperados',
        [{ message: safeReason(cause) }]
      );
    }

    const identity = await gitIdentity(dsRoot, runner);
    const catalog = {
      docsJsonPath: join(packages[WEB_CORE].root, 'dist/docs.json'),
      storiesDir: join(dsRoot, 'packages/components/src/components')
    };
    const fingerprint = fingerprintDsSource({
      schemaVersion: DS_SOURCE_SCHEMA_VERSION,
      validatorVersion: VALIDATOR_VERSION,
      kind: 'local',
      identity,
      packages: Object.fromEntries(
        DS_PACKAGE_NAMES.map((packageName) => [
          packageName,
          packages[packageName].version
        ])
      )
    });
    const generation = {
      schemaVersion: DS_SOURCE_SCHEMA_VERSION,
      kind: 'local',
      id: 'local',
      label: 'Checkout local',
      fingerprint,
      identity: {
        ...identity,
        buildFresh: existsSync(catalog.docsJsonPath)
      },
      packages,
      catalog
    };

    const validation = await validateDsGeneration({ packages, catalog });
    if (!validation.ok) return validation;

    try {
      await attachManifestSummary(generation);
      await mkdir(localDirectory, { recursive: true });
      const descriptorPath = join(localDirectory, GENERATION_FILE);
      await writeJson(descriptorPath, generation);
      return dsSourceSuccess({ generation, descriptorPath });
    } catch (cause) {
      return dsSourceFailure(
        'RESOLUTION_FAILED',
        'Não foi possível persistir a geração local',
        [{ message: safeReason(cause) }]
      );
    }
  };

  const resolveRegistryArtifact = async (packageName, artifact) => {
    const specification = `${packageName}@${artifact.version}`;
    const metadata = await runner('pnpm', [
      'view',
      specification,
      'dist.integrity',
      '--json'
    ], {
      cwd: kobaRoot,
      timeout: 60_000
    });
    if (!metadata.ok) {
      return dsSourceFailure(
        'RESOLUTION_FAILED',
        `Não foi possível resolver ${packageName}@${artifact.version}`,
        [{ packageName, message: metadata.stderr || metadata.reason }]
      );
    }
    const integrity = parsePnpmJsonValue(metadata.stdout);
    if (typeof integrity !== 'string' || !integrity.startsWith('sha512-')) {
      return dsSourceFailure(
        'RESOLUTION_FAILED',
        `Registry não informou integridade SHA-512 para ${packageName}`,
        [{ packageName, message: 'dist.integrity ausente' }]
      );
    }
    return dsSourceSuccess({
      packageName,
      version: artifact.version,
      source: 'registry',
      integrity,
      installSpec: artifact.version
    });
  };

  const resolveTarballArtifact = async (packageName, artifact, overrides) => {
    const tarballPath = overrides.tarballs[artifact.ref];
    if (typeof tarballPath !== 'string' || tarballPath.length === 0) {
      return dsSourceFailure(
        'TARBALL_OVERRIDE_MISSING',
        `O tarball lógico "${artifact.ref}" não possui override local`,
        [{ packageName, message: `ref ${artifact.ref}` }]
      );
    }

    const absolutePath = resolve(tarballPath);
    let actualIntegrity;
    try {
      actualIntegrity = await sha512ForFile(absolutePath);
    } catch {
      return dsSourceFailure(
        'TARBALL_OVERRIDE_MISSING',
        `O arquivo configurado para "${artifact.ref}" não foi encontrado`,
        [{ packageName, message: `ref ${artifact.ref}` }]
      );
    }

    if (actualIntegrity !== artifact.integrity) {
      return dsSourceFailure(
        'INTEGRITY_MISMATCH',
        `A integridade do tarball "${artifact.ref}" não corresponde ao profile`,
        [{ packageName, message: 'SHA-512 divergente' }]
      );
    }

    return dsSourceSuccess({
      packageName,
      version: artifact.version,
      source: 'tarball',
      integrity: actualIntegrity,
      installSpec: `file:${absolutePath}`
    });
  };

  const preparePublished = async (profileId) => {
    const profileResult = await readDsProfile(
      join(profilesDirectory, `${profileId}.json`)
    );
    if (!profileResult.ok) return profileResult;
    const overridesResult = await readOverrides(overridesFile);
    if (!overridesResult.ok) return overridesResult;

    const resolvedArtifacts = {};
    for (const packageName of DS_PACKAGE_NAMES) {
      const artifact = profileResult.value.packages[packageName];
      const result =
        artifact.kind === 'registry'
          ? await resolveRegistryArtifact(packageName, artifact)
          : await resolveTarballArtifact(
              packageName,
              artifact,
              overridesResult.value
            );
      if (!result.ok) return result;
      resolvedArtifacts[packageName] = result.value;
    }

    const fingerprint = fingerprintDsSource({
      schemaVersion: DS_SOURCE_SCHEMA_VERSION,
      validatorVersion: VALIDATOR_VERSION,
      profileId,
      packages: Object.fromEntries(
        DS_PACKAGE_NAMES.map((packageName) => [
          packageName,
          {
            source: resolvedArtifacts[packageName].source,
            version: resolvedArtifacts[packageName].version,
            integrity: resolvedArtifacts[packageName].integrity
          }
        ])
      )
    });
    const generationDirectory = join(
      generationsDirectory,
      fingerprint.replace(':', '-')
    );
    const descriptorPath = join(generationDirectory, GENERATION_FILE);
    const markerPath = join(generationDirectory, VALIDATED_MARKER);

    if (existsSync(descriptorPath) && existsSync(markerPath)) {
      try {
        return dsSourceSuccess({
          generation: await readJson(descriptorPath),
          descriptorPath
        });
      } catch {
        // Geração corrompida é reconstruída em staging.
      }
    }

    await mkdir(generationsDirectory, { recursive: true });
    const stagingDirectory = await mkdtemp(
      join(generationsDirectory, '.staging-')
    );
    const workspaceDirectory = join(stagingDirectory, 'workspace');
    try {
      await mkdir(workspaceDirectory, { recursive: true });
      await writeJson(join(workspaceDirectory, 'package.json'), {
        name: '@koba/ds-source-generation',
        version: '0.0.0',
        private: true,
        dependencies: Object.fromEntries(
          DS_PACKAGE_NAMES.map((packageName) => [
            packageName,
            resolvedArtifacts[packageName].installSpec
          ])
        )
      });

      const installation = await runner(
        'pnpm',
        [
          'install',
          '--dir',
          workspaceDirectory,
          '--lockfile=false',
          '--ignore-scripts',
          '--strict-peer-dependencies=false',
          '--prefer-offline'
        ],
        { cwd: kobaRoot, timeout: 180_000 }
      );
      if (!installation.ok) {
        return dsSourceFailure(
          'RESOLUTION_FAILED',
          `Não foi possível materializar o profile "${profileId}"`,
          [{ message: installation.stderr || installation.reason }]
        );
      }

      const temporaryPackages = Object.fromEntries(
        await Promise.all(
          DS_PACKAGE_NAMES.map(async (packageName) => [
            packageName,
            await toPackageMetadata(
              packageName,
              join(workspaceDirectory, 'node_modules', packageName),
              resolvedArtifacts[packageName].source,
              resolvedArtifacts[packageName].integrity
            )
          ])
        )
      );
      const temporaryCatalog = {
        docsJsonPath: join(temporaryPackages[WEB_CORE].root, 'dist/docs.json'),
        storiesDir: join(temporaryPackages[WEB_CORE].root, 'src/components')
      };
      const expectedVersions = Object.fromEntries(
        DS_PACKAGE_NAMES.map((packageName) => [
          packageName,
          resolvedArtifacts[packageName].version
        ])
      );
      const validation = await validateDsGeneration({
        packages: temporaryPackages,
        catalog: temporaryCatalog,
        expectedVersions
      });
      if (!validation.ok) return validation;

      const finalPackages = Object.fromEntries(
        DS_PACKAGE_NAMES.map((packageName) => [
          packageName,
          {
            ...temporaryPackages[packageName],
            root: join(
              generationDirectory,
              'workspace/node_modules',
              packageName
            )
          }
        ])
      );
      const generation = {
        schemaVersion: DS_SOURCE_SCHEMA_VERSION,
        kind: 'published',
        id: profileResult.value.id,
        label: profileResult.value.label,
        fingerprint,
        packages: finalPackages,
        catalog: {
          docsJsonPath: join(finalPackages[WEB_CORE].root, 'dist/docs.json'),
          storiesDir: join(finalPackages[WEB_CORE].root, 'src/components'),
          summary: buildKobaManifest(
            await readJson(temporaryCatalog.docsJsonPath),
            {
              generation: {
                schemaVersion: DS_SOURCE_SCHEMA_VERSION,
                kind: 'published',
                id: profileResult.value.id,
                label: profileResult.value.label,
                fingerprint,
                packages: temporaryPackages,
                catalog: temporaryCatalog
              },
              storiesDir: temporaryCatalog.storiesDir
            }
          ).summary
        }
      };
      await writeJson(join(stagingDirectory, GENERATION_FILE), generation);
      await writeFile(join(stagingDirectory, VALIDATED_MARKER), 'validated\n', {
        encoding: 'utf8',
        mode: 0o600
      });

      if (existsSync(generationDirectory)) {
        await rm(stagingDirectory, { recursive: true, force: true });
      } else {
        await rename(stagingDirectory, generationDirectory);
      }
      return dsSourceSuccess({ generation, descriptorPath });
    } catch (cause) {
      return dsSourceFailure(
        'RESOLUTION_FAILED',
        `Falha ao preparar o profile "${profileId}"`,
        [{ message: safeReason(cause) }]
      );
    } finally {
      if (existsSync(stagingDirectory)) {
        await rm(stagingDirectory, { recursive: true, force: true }).catch(
          () => undefined
        );
      }
    }
  };

  const listCandidates = async () => {
    const profilesResult = await readDsProfiles(profilesDirectory);
    if (!profilesResult.ok) return profilesResult;
    return dsSourceSuccess([
      {
        kind: 'local',
        id: 'local',
        label: 'Checkout local',
        availability: 'selectable',
        diagnostics: []
      },
      ...profilesResult.value.map((profile) => ({
        kind: 'published',
        id: profile.id,
        label: profile.label,
        ...(profile.description ? { description: profile.description } : {}),
        availability: 'selectable',
        diagnostics: []
      }))
    ]);
  };

  const readPublishedGeneration = async (fingerprint) => {
    const descriptorPath = join(
      generationsDirectory,
      fingerprint.replace(':', '-'),
      GENERATION_FILE
    );
    try {
      return dsSourceSuccess({
        generation: await readJson(descriptorPath),
        descriptorPath
      });
    } catch {
      return dsSourceFailure(
        'RESOLUTION_FAILED',
        'A geração publicada ativa não está disponível no cache local',
        []
      );
    }
  };

  return Object.freeze({
    prepareLocal,
    preparePublished,
    listCandidates,
    readPublishedGeneration,
    paths: Object.freeze({
      profilesDirectory,
      overridesFile,
      stateDirectory,
      generationsDirectory
    })
  });
};
