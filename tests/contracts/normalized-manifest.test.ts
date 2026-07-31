import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterAll, describe, expect, it } from 'vitest';
// @ts-expect-error — módulo Node compartilhado com os plugins Vite
import { buildKobaManifest } from '../../vite-plugins/catalog/manifest.mjs';
// @ts-expect-error — validador JS executado também no build Node
import { validateKobaManifest } from '../../vite-plugins/catalog/validate-manifest.mjs';

const root = mkdtempSync(join(tmpdir(), 'koba-normalized-manifest-'));

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const packageNames = [
  '@gol-smiles/tangerina-web-core',
  '@gol-smiles/tangerina-react',
  '@gol-smiles/tangerina-angular',
  '@gol-smiles/tangerina-fonts',
  '@gol-smiles/tangerina-token'
] as const;
let generationCounter = 0;

const write = (path: string, source = ''): void => {
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, source);
};

const makeGeneration = ({
  wc = true,
  react = true,
  angular = true
}: {
  wc?: boolean;
  react?: boolean;
  angular?: boolean;
} = {}) => {
  const generationRoot = join(root, `generation-${generationCounter++}`);
  const packages = Object.fromEntries(
    packageNames.map((name, index) => {
      const packageRoot = join(generationRoot, String(index));
      mkdirSync(packageRoot, { recursive: true });
      write(
        join(packageRoot, 'package.json'),
        JSON.stringify({ name, version: `1.0.${index}` })
      );
      return [
        name,
        {
          name,
          root: packageRoot,
          version: `1.0.${index}`,
          source: 'local'
        }
      ];
    })
  );
  const webRoot = packages['@gol-smiles/tangerina-web-core'].root;
  const reactRoot = packages['@gol-smiles/tangerina-react'].root;
  const angularRoot = packages['@gol-smiles/tangerina-angular'].root;
  if (wc) {
    write(join(webRoot, 'dist/components/tgr-test.js'), 'export class TgrTest {}');
  }
  write(
    join(reactRoot, 'dist/index.d.ts'),
    react ? 'declare const TgrTest: unknown; export { TgrTest };' : 'export {};'
  );
  write(
    join(angularRoot, 'index.d.ts'),
    angular
      ? 'declare class TgrTest { static ɵcmp: i0.ɵɵComponentDeclaration<TgrTest, "tgr-test", never, {}, {}, never, never, true, never>; } export { DIRECTIVES };'
      : 'export { DIRECTIVES };'
  );

  return {
    schemaVersion: 1,
    kind: 'local',
    id: 'local',
    label: 'Checkout local',
    fingerprint: 'sha256:test',
    identity: {
      branch: 'feat/manifest',
      commit: 'abc123',
      dirty: false,
      buildFresh: true
    },
    packages,
    catalog: {
      docsJsonPath: join(webRoot, 'dist/docs.json'),
      storiesDir: join(generationRoot, 'stories')
    }
  };
};

const docsJson = {
  timestamp: '2026-07-30T18:29:50Z',
  components: [
    {
      tag: 'tgr-test',
      docs: 'Componente para validação.',
      readme: '',
      props: [
        {
          name: 'variant',
          attr: 'variant',
          type: '"primary" | "secondary"',
          complexType: {
            original: "'primary' | 'secondary'",
            resolved: '"primary" | "secondary"'
          },
          default: "'primary'",
          values: [
            { type: 'string', value: 'primary' },
            { type: 'string', value: 'secondary' }
          ],
          required: false,
          mutable: false,
          reflectToAttr: true,
          docs: 'Variante.'
        }
      ],
      events: [
        {
          event: 'tgrChange',
          detail: 'string',
          bubbles: true,
          cancelable: false,
          composed: true,
          docs: 'Mudança.'
        }
      ],
      slots: [{ name: '', docs: 'Conteúdo.' }]
    }
  ]
};

describe('manifesto normalizado', () => {
  it('deriva categoria, presets e referência canônica da story sem duplicar seu conteúdo', () => {
    const generation = makeGeneration();
    write(
      join(generation.catalog.storiesDir, 'tgr-test/tgr-test.stories.ts'),
      `
        const meta = {
          title: 'Inputs/Test',
          component: 'tgr-test',
          args: { variant: 'primary' },
          argTypes: {
            variant: { control: 'select', options: ['primary', 'secondary'] }
          }
        };
        export default meta;
        export const Default = {};
        export const Secondary = { args: { variant: 'secondary' } };
      `
    );

    const manifest = buildKobaManifest(docsJson, {
      generation,
      storybookBaseUrl: 'https://storybook.example/index.html'
    });

    expect(manifest.components[0]).toMatchObject({
      category: 'Inputs',
      presets: [
        {
          id: 'default',
          name: 'Default',
          args: { variant: 'primary' }
        },
        {
          id: 'secondary',
          name: 'Secondary',
          args: { variant: 'secondary' }
        }
      ],
      storybook: {
        title: 'Inputs/Test',
        url: 'https://storybook.example/index.html?path=/story/inputs-test--default',
        referenceKind: 'canonical'
      }
    });
    expect(manifest.diagnostics).toEqual([]);
  });

  it('envelopa identidade, API e cobertura dos três runtimes', () => {
    const manifest = buildKobaManifest(docsJson, {
      generation: makeGeneration(),
      storybookBaseUrl: 'https://storybook.example/index.html'
    });

    expect(manifest.schemaVersion).toBe(1);
    expect(manifest.artifact).toMatchObject({
      kind: 'local',
      branch: 'feat/manifest',
      packages: expect.arrayContaining([
        expect.objectContaining({
          name: '@gol-smiles/tangerina-react',
          version: '1.0.1'
        })
      ])
    });
    expect(manifest.summary).toEqual({
      componentCount: 1,
      ready: 1,
      partial: 0,
      unavailable: 0,
      runtimes: {
        wc: { available: 1, missing: 0 },
        react: { available: 1, missing: 0 },
        angular: { available: 1, missing: 0 }
      }
    });
    expect(manifest.components[0]).toMatchObject({
      key: 'test',
      tag: 'tgr-test',
      status: 'ready',
      category: 'Sem categoria',
      routes: {
        wc: '/wc/test',
        react: '/react/test',
        angular: '/angular/test',
        compare: '/compare/test'
      },
      props: [
        expect.objectContaining({
          name: 'variant',
          type: "'primary' | 'secondary'",
          resolvedType: '"primary" | "secondary"',
          options: ['primary', 'secondary'],
          default: 'primary',
          reflect: true
        })
      ],
      events: [
        expect.objectContaining({
          event: 'tgrChange',
          detail: 'string',
          bubbles: true,
          composed: true
        })
      ]
    });
    expect(manifest.diagnostics).toEqual([
      expect.objectContaining({ code: 'STORY_METADATA_UNAVAILABLE' })
    ]);
  });

  it('marca componente parcial e explica wrapper ausente', () => {
    const manifest = buildKobaManifest(docsJson, {
      generation: makeGeneration({ react: false }),
      storybookBaseUrl: 'https://storybook.example/index.html'
    });

    expect(manifest.components[0].status).toBe('partial');
    expect(manifest.components[0].runtimes.react).toMatchObject({
      available: false,
      packageName: '@gol-smiles/tangerina-react',
      name: 'TgrTest'
    });
    expect(manifest.summary.runtimes.react).toEqual({
      available: 0,
      missing: 1
    });
    expect(manifest.diagnostics).toContainEqual(
      expect.objectContaining({
        code: 'RUNTIME_MISSING',
        componentKey: 'test',
        runtime: 'react'
      })
    );
  });

  it('não confunde declaração TypeScript com entrypoint executável do Web Component', () => {
    const generation = makeGeneration({ wc: false });
    const webRoot =
      generation.packages['@gol-smiles/tangerina-web-core'].root;
    write(
      join(webRoot, 'dist/components/tgr-test.d.ts'),
      'export declare class TgrTest {}'
    );

    const manifest = buildKobaManifest(docsJson, { generation });

    expect(manifest.components[0].status).toBe('partial');
    expect(manifest.components[0].runtimes.wc).toMatchObject({
      available: false,
      packageName: '@gol-smiles/tangerina-web-core',
      name: 'tgr-test'
    });
  });

  it('rejeita duplicidade e caminhos absolutos', () => {
    const manifest = buildKobaManifest(docsJson, {
      generation: makeGeneration()
    });
    const candidate = {
      ...manifest,
      artifact: { ...manifest.artifact, branch: '/Users/dev/private' },
      components: [...manifest.components, manifest.components[0]],
      summary: {
        ...manifest.summary,
        componentCount: 2,
        ready: 2,
        runtimes: {
          wc: { available: 2, missing: 0 },
          react: { available: 2, missing: 0 },
          angular: { available: 2, missing: 0 }
        }
      }
    };

    const validation = validateKobaManifest(candidate);
    expect(validation.ok).toBe(false);
    expect(validation.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: 'components[1].key' }),
        expect.objectContaining({ path: 'components[1].tag' }),
        expect.objectContaining({
          path: '$.artifact.branch',
          message: 'não pode expor caminho absoluto local'
        })
      ])
    );
  });
});
