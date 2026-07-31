import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
// @ts-expect-error — módulo Node ESM compartilhado com scripts e Vite
import {
  DS_LOCAL_PACKAGE_PATHS,
  DS_PACKAGE_KEYS,
  DS_PACKAGE_NAMES
} from '../../scripts/ds-source/constants.mjs';
// @ts-expect-error — módulo Node ESM compartilhado com scripts e Vite
import { fingerprintDsSource } from '../../scripts/ds-source/identity.mjs';
// @ts-expect-error — módulo Node ESM compartilhado com scripts e Vite
import { readDsProfile } from '../../scripts/ds-source/profile-store.mjs';

const temporaryDirectories: string[] = [];

const REGISTRY_PACKAGES = {
  '@gol-smiles/tangerina-web-core': { kind: 'registry', version: '0.1.0-alpha.4' },
  '@gol-smiles/tangerina-react': { kind: 'registry', version: '0.0.2-alpha.4' },
  '@gol-smiles/tangerina-angular': { kind: 'registry', version: '0.0.2-alpha.4' },
  '@gol-smiles/tangerina-fonts': { kind: 'registry', version: '0.0.1-alpha.1' },
  '@gol-smiles/tangerina-token': { kind: 'registry', version: '0.0.1-alpha.2' }
};

const buildProfile = (packages: Record<string, unknown> = REGISTRY_PACKAGES) => ({
  schemaVersion: 1,
  id: 'example-alpha-registry',
  label: 'Exemplo alpha — registry',
  description:
    'Profile ilustrativo; substitua as versões e configure o registry da organização antes de usar.',
  packages
});

const writeFixture = async (value: unknown): Promise<string> => {
  const directory = await mkdtemp(join(tmpdir(), 'koba-ds-profile-'));
  temporaryDirectories.push(directory);
  const filePath = join(directory, 'profile.json');
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  return filePath;
};

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))
  );
});

describe('perfil de origem do Design System', () => {
  it('mantém os cinco pacotes e seus paths locais em um único contrato', () => {
    expect(DS_PACKAGE_KEYS).toEqual([
      '@gol-smiles/tangerina-web-core',
      '@gol-smiles/tangerina-react',
      '@gol-smiles/tangerina-angular',
      '@gol-smiles/tangerina-fonts',
      '@gol-smiles/tangerina-token'
    ]);
    expect(DS_PACKAGE_NAMES).toEqual(DS_PACKAGE_KEYS);
    expect(DS_LOCAL_PACKAGE_PATHS).toEqual({
      '@gol-smiles/tangerina-web-core': 'packages/components',
      '@gol-smiles/tangerina-react': 'packages/components-react',
      '@gol-smiles/tangerina-angular': 'packages/components-angular/dist',
      '@gol-smiles/tangerina-fonts': 'packages/fonts',
      '@gol-smiles/tangerina-token': 'packages/tokens'
    });
  });

  it('carrega o perfil versionado de exemplo com as versões exatas atuais', async () => {
    const result = await readDsProfile(
      resolve(__dirname, '../../config/ds-profiles/example-alpha-registry.json')
    );

    expect(result).toEqual({
      ok: true,
      value: buildProfile()
    });
  });

  it('recusa perfil que não contém exatamente os cinco pacotes', async () => {
    const missingTokens = { ...REGISTRY_PACKAGES };
    delete missingTokens['@gol-smiles/tangerina-token'];
    const missingResult = await readDsProfile(await writeFixture(buildProfile(missingTokens)));
    const extraResult = await readDsProfile(
      await writeFixture(buildProfile({ ...REGISTRY_PACKAGES, mobile: { kind: 'registry', version: '1.0.0' } }))
    );

    expect(missingResult).toMatchObject({
      ok: false,
      error: { code: 'PROFILE_INVALID' }
    });
    expect(extraResult).toMatchObject({
      ok: false,
      error: { code: 'PROFILE_INVALID' }
    });
  });

  it.each(['^1.2.3', '~1.2.3', 'latest', 'workspace:*', '1.2', 'v1.2.3', '1.2.3 || 2.0.0'])(
    'recusa versão registry não exata: %s',
    async (version) => {
      const result = await readDsProfile(
        await writeFixture(
          buildProfile({
            ...REGISTRY_PACKAGES,
            '@gol-smiles/tangerina-web-core': { kind: 'registry', version }
          })
        )
      );

      expect(result).toMatchObject({
        ok: false,
        error: {
          code: 'PROFILE_INVALID',
          diagnostics: expect.arrayContaining([
            expect.objectContaining({
              path: 'packages["@gol-smiles/tangerina-web-core"].version'
            })
          ])
        }
      });
    }
  );

  it('aceita tarball somente com ref, versão exata e integridade SHA-512', async () => {
    const validTarball = {
      kind: 'tarball',
      ref: 'web-core-alpha-4',
      version: '0.1.0-alpha.4',
      integrity: `sha512-${'A'.repeat(86)}==`
    };
    const validResult = await readDsProfile(
      await writeFixture(
        buildProfile({
          ...REGISTRY_PACKAGES,
          '@gol-smiles/tangerina-web-core': validTarball
        })
      )
    );
    const invalidResult = await readDsProfile(
      await writeFixture(
        buildProfile({
          ...REGISTRY_PACKAGES,
          '@gol-smiles/tangerina-web-core': {
            ...validTarball,
            integrity: 'sha512-incompleto'
          }
        })
      )
    );

    expect(validResult).toMatchObject({ ok: true });
    expect(invalidResult).toMatchObject({
      ok: false,
      error: {
        code: 'PROFILE_INVALID',
        diagnostics: expect.arrayContaining([
          expect.objectContaining({
            path: 'packages["@gol-smiles/tangerina-web-core"].integrity'
          })
        ])
      }
    });
  });

  it('recusa descrição vazia ou longa demais', async () => {
    const emptyResult = await readDsProfile(
      await writeFixture({ ...buildProfile(), description: '   ' })
    );
    const longResult = await readDsProfile(
      await writeFixture({ ...buildProfile(), description: 'a'.repeat(241) })
    );

    expect(emptyResult).toMatchObject({
      ok: false,
      error: { code: 'PROFILE_INVALID' }
    });
    expect(longResult).toMatchObject({
      ok: false,
      error: { code: 'PROFILE_INVALID' }
    });
  });

  it('produz o mesmo fingerprint para objetos semanticamente iguais, sem depender da ordem das chaves', () => {
    const reversedPackages = Object.fromEntries(Object.entries(REGISTRY_PACKAGES).reverse());

    expect(fingerprintDsSource(REGISTRY_PACKAGES)).toBe(fingerprintDsSource(reversedPackages));
    expect(fingerprintDsSource(REGISTRY_PACKAGES)).toMatch(/^sha256:[a-f0-9]{64}$/);
    expect(
      fingerprintDsSource({
        ...REGISTRY_PACKAGES,
        '@gol-smiles/tangerina-token': { kind: 'registry', version: '0.0.1-alpha.3' }
      })
    ).not.toBe(fingerprintDsSource(REGISTRY_PACKAGES));
  });
});
