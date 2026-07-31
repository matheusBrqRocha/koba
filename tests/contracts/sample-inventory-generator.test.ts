import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
// @ts-expect-error — script Node compartilhado com a CLI, sem build de tipos
import { buildSampleInventory, writeSampleInventory } from '../../scripts/generate-sample-inventory.mjs';

const temporaryRoots: string[] = [];

const createSampleRoot = (): string => {
  const root = mkdtempSync(join(tmpdir(), 'koba-sample-inventory-'));
  temporaryRoots.push(root);
  return root;
};

const writeSource = (root: string, relativePath: string, source: string): void => {
  const target = join(root, 'src', relativePath);
  mkdirSync(join(target, '..'), { recursive: true });
  writeFileSync(target, source);
};

afterEach(() => {
  temporaryRoots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }));
});

describe('gerador do inventário do Sample Web', () => {
  it('mantém o snapshot real com as 97 tags únicas comprovadas no Sample Web', () => {
    const snapshotPath = resolve(
      __dirname,
      '../../packages/root-config/src/inventory/sample-web-inventory.generated.json'
    );
    const snapshot = JSON.parse(readFileSync(snapshotPath, 'utf-8'));

    expect(snapshot.entries).toHaveLength(97);
    expect(new Set(snapshot.entries.map((entry: { tag: string }) => entry.tag)).size).toBe(97);
  });

  it('extrai somente elementos tgr, remove duplicatas e reúne categorias e arquivos', () => {
    const sampleRoot = createSampleRoot();
    writeSource(
      sampleRoot,
      'components/ComponentsTabWrapper/components/ActionSection/index.tsx',
      `
        const cssClass = 'tgr-row';
        const text = 'tgr-string-only';
        export const Action = () => <tgr-button-icon label="Abrir"></tgr-button-icon>;
      `
    );
    writeSource(
      sampleRoot,
      'components/CompositionsTabWrapper/components/DetailsSection/index.tsx',
      `
        export const Details = () => (
          <tgr-modal>
            <tgr-button-icon label="Fechar"></tgr-button-icon>
          </tgr-modal>
        );
      `
    );
    writeSource(
      sampleRoot,
      'components/Header/index.tsx',
      '<tgr-button-icon label="Menu"></tgr-button-icon><tgr-floating-only></tgr-floating-only>'
    );

    const snapshot = buildSampleInventory(sampleRoot);

    expect(snapshot.schemaVersion).toBe(1);
    expect(snapshot.source).toBe('golsmiles-web-tangerina-ds-sample');
    expect(snapshot.sourceDigest).toMatch(/^[a-f0-9]{64}$/);
    expect(snapshot.entries).toEqual([
      {
        tag: 'tgr-button-icon',
        categories: ['Action', 'Detalhes'],
        sourceFiles: [
          'src/components/ComponentsTabWrapper/components/ActionSection/index.tsx',
          'src/components/CompositionsTabWrapper/components/DetailsSection/index.tsx',
          'src/components/Header/index.tsx'
        ]
      },
      {
        tag: 'tgr-floating-only',
        categories: ['Sem categoria'],
        sourceFiles: ['src/components/Header/index.tsx']
      },
      {
        tag: 'tgr-modal',
        categories: ['Detalhes'],
        sourceFiles: ['src/components/CompositionsTabWrapper/components/DetailsSection/index.tsx']
      }
    ]);
  });

  it('grava um snapshot determinístico que pode ser consumido pelo shell', () => {
    const sampleRoot = createSampleRoot();
    const outputRoot = createSampleRoot();
    const outputPath = join(outputRoot, 'sample-web-inventory.generated.json');
    writeSource(sampleRoot, 'components/ComponentsTabWrapper/components/InputsSection/index.tsx', '<tgr-input-text />');

    writeSampleInventory({ sampleRoot, outputPath });

    const generated = JSON.parse(readFileSync(outputPath, 'utf-8'));
    expect(generated.entries).toEqual([
      {
        tag: 'tgr-input-text',
        categories: ['Inputs'],
        sourceFiles: ['src/components/ComponentsTabWrapper/components/InputsSection/index.tsx']
      }
    ]);
  });

  it('falha com mensagem acionável quando o diretório src não existe', () => {
    const sampleRoot = createSampleRoot();

    expect(() => buildSampleInventory(sampleRoot)).toThrow(`Diretório do Sample Web não encontrado: ${join(sampleRoot, 'src')}`);
  });
});
