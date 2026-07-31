import { existsSync } from 'node:fs';
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile
} from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error — módulo Node ESM compartilhado com scripts
import {
  createDsGenerationStore,
  generationToSnapshot
} from '../../scripts/ds-source/generation-store.mjs';

const PACKAGE_NAMES = [
  '@gol-smiles/tangerina-web-core',
  '@gol-smiles/tangerina-react',
  '@gol-smiles/tangerina-angular',
  '@gol-smiles/tangerina-fonts',
  '@gol-smiles/tangerina-token'
];

const versions = {
  '@gol-smiles/tangerina-web-core': '1.2.3',
  '@gol-smiles/tangerina-react': '1.2.4',
  '@gol-smiles/tangerina-angular': '1.2.5',
  '@gol-smiles/tangerina-fonts': '1.2.6',
  '@gol-smiles/tangerina-token': '1.2.7'
};

const writeJson = async (filePath: string, value: unknown) => {
  await mkdir(join(filePath, '..'), { recursive: true });
  await writeFile(filePath, JSON.stringify(value), 'utf8');
};

const writePackage = async (
  workspaceDirectory: string,
  packageName: string
) => {
  const root = join(workspaceDirectory, 'node_modules', packageName);
  let packageJson: Record<string, unknown>;
  const files: string[] = [];

  if (packageName === '@gol-smiles/tangerina-web-core') {
    packageJson = {
      name: packageName,
      version: versions[packageName],
      exports: { '.': { import: './dist/index.js' } }
    };
    files.push(
      'dist/index.js',
      'dist/components/index.js',
      'dist/tangerina/tangerina.css'
    );
    await writeJson(join(root, 'dist/docs.json'), {
      components: [{ tag: 'tgr-button', props: [], events: [], slots: [] }]
    });
  } else if (packageName === '@gol-smiles/tangerina-react') {
    packageJson = {
      name: packageName,
      version: versions[packageName],
      exports: { '.': { import: './dist/index.mjs' } },
      peerDependencies: { react: '^18.0.0', 'react-dom': '^18.0.0' }
    };
    files.push('dist/index.mjs');
  } else if (packageName === '@gol-smiles/tangerina-angular') {
    packageJson = {
      name: packageName,
      version: versions[packageName],
      exports: {
        '.': { default: './fesm2022/gol-smiles-tangerina-angular.mjs' }
      },
      peerDependencies: { '@angular/core': '^20.0.0' }
    };
    files.push('fesm2022/gol-smiles-tangerina-angular.mjs');
  } else if (packageName === '@gol-smiles/tangerina-fonts') {
    packageJson = {
      name: packageName,
      version: versions[packageName],
      exports: { '.': './dist/fonts.css' }
    };
    files.push('dist/fonts.css');
  } else {
    packageJson = {
      name: packageName,
      version: versions[packageName],
      exports: { '.': { default: './dist/tokens.css' } }
    };
    files.push('dist/tokens.css');
  }

  await writeJson(join(root, 'package.json'), packageJson);
  await Promise.all(
    files.map(async (relativePath) => {
      const filePath = join(root, relativePath);
      await mkdir(join(filePath, '..'), { recursive: true });
      await writeFile(filePath, 'export {};\n', 'utf8');
    })
  );
};

let temporaryRoot: string;

beforeEach(async () => {
  temporaryRoot = await mkdtemp(join(tmpdir(), 'koba-ds-generation-'));
});

afterEach(async () => {
  await rm(temporaryRoot, { recursive: true, force: true });
});

describe('geração published', () => {
  it('materializa, valida e cacheia atomicamente os cinco pacotes', async () => {
    const profilesDirectory = join(temporaryRoot, 'config/ds-profiles');
    await mkdir(profilesDirectory, { recursive: true });
    await writeJson(join(profilesDirectory, 'profile-a.json'), {
      schemaVersion: 1,
      id: 'profile-a',
      label: 'Profile A',
      packages: Object.fromEntries(
        PACKAGE_NAMES.map((name) => [
          name,
          { kind: 'registry', version: versions[name as keyof typeof versions] }
        ])
      )
    });

    const runner = vi.fn().mockImplementation(
      async (_command: string, args: string[]) => {
        if (args[0] === 'view') {
          return {
            ok: true,
            stdout: JSON.stringify(`sha512-${'A'.repeat(86)}==`),
            stderr: '',
            exitCode: 0
          };
        }
        if (args[0] === 'install') {
          const workspaceDirectory = args[args.indexOf('--dir') + 1];
          await Promise.all(
            PACKAGE_NAMES.map((name) => writePackage(workspaceDirectory, name))
          );
          return { ok: true, stdout: '', stderr: '', exitCode: 0 };
        }
        throw new Error(`Comando inesperado: ${args.join(' ')}`);
      }
    );
    const store = createDsGenerationStore({
      kobaRoot: temporaryRoot,
      dsRoot: join(temporaryRoot, 'unused-local'),
      profilesDirectory,
      overridesFile: join(temporaryRoot, '.koba/overrides.json'),
      stateDirectory: join(temporaryRoot, '.koba/ds-source'),
      runner
    });

    const first = await store.preparePublished('profile-a');

    expect(first).toMatchObject({
      ok: true,
      value: {
        generation: {
          kind: 'published',
          id: 'profile-a',
          fingerprint: expect.stringMatching(/^sha256:[a-f0-9]{64}$/)
        }
      }
    });
    if (!first.ok) throw new Error('geração deveria ser válida');
    expect(existsSync(first.value.descriptorPath)).toBe(true);
    expect(Object.keys(first.value.generation.packages)).toEqual(PACKAGE_NAMES);
    expect(runner.mock.calls.filter(([, args]) => args[0] === 'install')).toHaveLength(1);

    const second = await store.preparePublished('profile-a');
    expect(second).toMatchObject({
      ok: true,
      value: { descriptorPath: first.value.descriptorPath }
    });
    expect(runner.mock.calls.filter(([, args]) => args[0] === 'install')).toHaveLength(1);

    const snapshot = generationToSnapshot(first.value.generation, {
      mode: 'build-readonly',
      candidates: []
    });
    expect(JSON.stringify(snapshot)).not.toContain(temporaryRoot);
    expect(snapshot.active.packages).toHaveLength(5);
  });

  it('recusa tarball com integridade divergente antes de instalar', async () => {
    const profilesDirectory = join(temporaryRoot, 'config/ds-profiles');
    const tarballPath = join(temporaryRoot, 'web-core.tgz');
    await mkdir(profilesDirectory, { recursive: true });
    await writeFile(tarballPath, 'conteúdo real', 'utf8');
    const actualIntegrity = `sha512-${createHash('sha512')
      .update('conteúdo real')
      .digest('base64')}`;
    await writeJson(join(profilesDirectory, 'profile-tarball.json'), {
      schemaVersion: 1,
      id: 'profile-tarball',
      label: 'Profile tarball',
      packages: Object.fromEntries(
        PACKAGE_NAMES.map((name) => [
          name,
          name === '@gol-smiles/tangerina-web-core'
            ? {
                kind: 'tarball',
                ref: 'web-core',
                version: versions[name],
                integrity: `sha512-${'B'.repeat(86)}==`
              }
            : { kind: 'registry', version: versions[name as keyof typeof versions] }
        ])
      )
    });
    await writeJson(join(temporaryRoot, '.koba/overrides.json'), {
      schemaVersion: 1,
      tarballs: { 'web-core': tarballPath }
    });
    const runner = vi.fn();
    const store = createDsGenerationStore({
      kobaRoot: temporaryRoot,
      dsRoot: join(temporaryRoot, 'unused-local'),
      profilesDirectory,
      overridesFile: join(temporaryRoot, '.koba/overrides.json'),
      stateDirectory: join(temporaryRoot, '.koba/ds-source'),
      runner
    });

    const result = await store.preparePublished('profile-tarball');

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'INTEGRITY_MISMATCH' }
    });
    expect(actualIntegrity).not.toBe(`sha512-${'B'.repeat(86)}==`);
    expect(runner).not.toHaveBeenCalled();
  });
});
