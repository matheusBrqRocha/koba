import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const readPackageFile = (relativePath: string): string =>
  readFileSync(resolve(__dirname, '../../packages', relativePath), 'utf-8');

describe('runtime Web Component pura', () => {
  it('expõe os ciclos de vida Single-SPA em uma entrada TypeScript sem framework', () => {
    const spaEntry = readPackageFile('mfe-wc/src/spa.ts');

    expect(spaEntry).toContain('export const bootstrap');
    expect(spaEntry).toContain('export const mount');
    expect(spaEntry).toContain('export const unmount');
    expect(spaEntry).toContain('defineCustomElements');
    expect(spaEntry).not.toContain('singleSpaReact');
    expect(spaEntry).not.toContain('@angular/');
  });

  it('roda na porta 9103 e produz o artefato /mfe/wc/spa.js', () => {
    const viteConfig = readPackageFile('mfe-wc/vite.config.ts');

    expect(viteConfig).toContain('serverPort: 9103');
    expect(viteConfig).toContain("spaEntryPoints: 'src/spa.ts'");
    expect(viteConfig).toContain("base: command === 'build' ? '/mfe/wc/' : '/'");
  });

  it('consome somente os Web Components nativos do Tangerina', () => {
    const packageJson = JSON.parse(readPackageFile('mfe-wc/package.json'));

    expect(packageJson.name).toBe('@koba/mfe-wc');
    expect(packageJson.dependencies['@gol-smiles/tangerina-web-core']).toBeDefined();
    expect(packageJson.dependencies['@gol-smiles/tangerina-react']).toBeUndefined();
    expect(packageJson.dependencies['@gol-smiles/tangerina-angular']).toBeUndefined();
    expect(packageJson.dependencies.react).toBeUndefined();
    expect(packageJson.dependencies['@angular/core']).toBeUndefined();
  });

  it('está registrado nos import maps de desenvolvimento e produção', () => {
    const development = JSON.parse(readPackageFile('root-config/src/importMap.dev.json'));
    const production = JSON.parse(readPackageFile('root-config/src/importMap.json'));

    expect(development.imports['@koba/mfe-wc']).toBe('http://localhost:9103/src/spa.ts');
    expect(production.imports['@koba/mfe-wc']).toBe('/mfe/wc/spa.js');
  });
});
