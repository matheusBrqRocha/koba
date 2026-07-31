import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fetchCatalog,
  fetchKobaManifest,
  isKobaManifest,
  resetManifestCacheForTests
} from '../fetchCatalog';

const component = {
  key: 'button',
  tag: 'tgr-button',
  name: 'Button',
  description: '',
  reactExport: 'TgrButton',
  props: [],
  events: [],
  slots: [],
  initialArgs: {},
  status: 'ready',
  category: 'Action',
  routes: {
    wc: '/wc/button',
    react: '/react/button',
    angular: '/angular/button',
    compare: '/compare/button'
  },
  runtimes: {
    wc: {
      available: true,
      packageName: '@gol-smiles/tangerina-web-core',
      kind: 'custom-element',
      name: 'tgr-button'
    },
    react: {
      available: true,
      packageName: '@gol-smiles/tangerina-react',
      kind: 'named-export',
      name: 'TgrButton'
    },
    angular: {
      available: true,
      packageName: '@gol-smiles/tangerina-angular',
      kind: 'directive',
      name: 'TgrButton'
    }
  },
  presets: [{ id: 'default', name: 'Padrão', args: {} }]
} as const;

const manifest = {
  schemaVersion: 1,
  artifact: {
    kind: 'local',
    id: 'local',
    label: 'Checkout local',
    packages: [
      { name: '@gol-smiles/tangerina-web-core', version: '1.0.0', source: 'local' },
      { name: '@gol-smiles/tangerina-react', version: '1.0.0', source: 'local' },
      { name: '@gol-smiles/tangerina-angular', version: '1.0.0', source: 'local' },
      { name: '@gol-smiles/tangerina-fonts', version: '1.0.0', source: 'local' },
      { name: '@gol-smiles/tangerina-token', version: '1.0.0', source: 'local' }
    ]
  },
  summary: {
    componentCount: 1,
    ready: 1,
    partial: 0,
    unavailable: 0,
    runtimes: {
      wc: { available: 1, missing: 0 },
      react: { available: 1, missing: 0 },
      angular: { available: 1, missing: 0 }
    }
  },
  components: [component],
  diagnostics: []
} as const;

describe('fetchKobaManifest', () => {
  beforeEach(() => {
    resetManifestCacheForTests();
    vi.restoreAllMocks();
  });

  it('aceita envelope versionado e projeta o catálogo', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(manifest), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      })
    );

    await expect(fetchKobaManifest()).resolves.toEqual(manifest);
    await expect(fetchCatalog()).resolves.toEqual([component]);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith('/koba-manifest.json', {
      cache: 'no-store'
    });
  });

  it('rejeita versão desconhecida, resumo incoerente e componentes duplicados', () => {
    expect(isKobaManifest({ ...manifest, schemaVersion: 2 })).toBe(false);
    expect(
      isKobaManifest({
        ...manifest,
        summary: { ...manifest.summary, componentCount: 2 }
      })
    ).toBe(false);
    expect(
      isKobaManifest({
        ...manifest,
        components: [component, component],
        summary: { ...manifest.summary, componentCount: 2 }
      })
    ).toBe(false);
  });

  it('usa catálogo vazio quando o endpoint falha', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(null, { status: 503 })
    );

    await expect(fetchKobaManifest()).resolves.toBeNull();
    await expect(fetchCatalog()).resolves.toEqual([]);
  });
});
