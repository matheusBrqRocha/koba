import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error — módulo Node ESM compartilhado com scripts
import { parseBuildArguments } from '../../scripts/ds-source/build-arguments.mjs';
// @ts-expect-error — módulo Node ESM compartilhado com scripts
import { generationToSnapshot } from '../../scripts/ds-source/generation-store.mjs';
// @ts-expect-error — módulo Node ESM compartilhado com scripts
import { runtimeSupervisorInternals } from '../../scripts/ds-source/runtime-supervisor.mjs';
// @ts-expect-error — plugin Vite ESM sem declarations
import {
  createLocalDsGeneration,
  toViteDsConfig
} from '../../vite-plugins/ds-generation.mjs';

const packageNames = [
  '@gol-smiles/tangerina-web-core',
  '@gol-smiles/tangerina-react',
  '@gol-smiles/tangerina-angular',
  '@gol-smiles/tangerina-fonts',
  '@gol-smiles/tangerina-token'
];

describe('integração da origem do DS', () => {
  it('gera aliases explícitos para os cinco pacotes e subpaths do Web Component', () => {
    const kobaRoot = resolve(__dirname, '../..');
    const generation = createLocalDsGeneration(kobaRoot);
    const viteConfig = toViteDsConfig(generation);

    expect(Object.keys(generation.packages)).toEqual(packageNames);
    expect(viteConfig.aliases).toHaveLength(packageNames.length + 5);

    const componentsAlias = viteConfig.aliases.find(
      (alias: { find: RegExp }) =>
        alias.find.test('@gol-smiles/tangerina-web-core/components')
    );
    expect(componentsAlias?.replacement).toContain(
      'packages/components/dist/components/index.js'
    );

    packageNames.forEach((packageName) => {
      expect(
        viteConfig.aliases.some(
          (alias: { find: RegExp }) => alias.find.test(packageName)
        )
      ).toBe(true);
    });
  });

  it('remove roots privados do snapshot entregue ao browser e ao QA', () => {
    const packages = Object.fromEntries(
      packageNames.map((name) => [
        name,
        {
          name,
          root: `/Users/dev/private/${name}`,
          version: '1.0.0',
          source: 'registry',
          integrity: `sha512-${'A'.repeat(86)}==`
        }
      ])
    );
    const snapshot = generationToSnapshot(
      {
        schemaVersion: 1,
        kind: 'published',
        id: 'alpha',
        label: 'Alpha',
        fingerprint: `sha256:${'a'.repeat(64)}`,
        packages,
        catalog: {
          docsJsonPath: '/Users/dev/private/docs.json',
          storiesDir: '/Users/dev/private/stories'
        }
      },
      {
        mode: 'build-readonly',
        candidates: []
      }
    );

    const serialized = JSON.stringify(snapshot);
    expect(serialized).not.toContain('/Users/dev/private');
    expect(snapshot.active.packages).toHaveLength(5);
    expect(snapshot.mode).toBe('build-readonly');
  });

  it('aceita a sintaxe pública pnpm build --profile <id>', () => {
    expect(parseBuildArguments([])).toEqual({
      profileId: undefined
    });
    expect(
      parseBuildArguments(['--profile', 'tangerina-alpha-current'])
    ).toEqual({ profileId: 'tangerina-alpha-current' });
    expect(
      parseBuildArguments(['--profile=tangerina-alpha-current'])
    ).toEqual({ profileId: 'tangerina-alpha-current' });
    expect(() => parseBuildArguments(['--profile'])).toThrow(
      '--profile requer um id'
    );
  });

  it('health checks seguem os ports reais do Koba', () => {
    expect(runtimeSupervisorInternals.HEALTH_TARGETS).toEqual([
      { name: 'root', url: 'http://localhost:9000/' },
      { name: 'React', url: 'http://localhost:9101/src/spa.tsx' },
      { name: 'Angular', url: 'http://localhost:9102/src/spa.ts' },
      { name: 'Web Component', url: 'http://localhost:9103/src/spa.ts' }
    ]);
  });
});
