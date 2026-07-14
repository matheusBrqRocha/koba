import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const readPackageFile = (relativePath: string): string =>
  readFileSync(resolve(__dirname, '../../packages', relativePath), 'utf-8');

describe('entradas Single-SPA dos MFEs', () => {
  it('mfe-react exporta bootstrap/mount/unmount em src/spa.tsx', () => {
    const spaEntry = readPackageFile('mfe-react/src/spa.tsx');

    expect(spaEntry).toContain('export const bootstrap');
    expect(spaEntry).toContain('export const mount');
    expect(spaEntry).toContain('export const unmount');
    expect(spaEntry).toContain('singleSpaReact');
  });

  it('mfe-angular exporta bootstrap/mount/unmount em src/spa.ts', () => {
    const spaEntry = readPackageFile('mfe-angular/src/spa.ts');

    expect(spaEntry).toContain('bootstrap');
    expect(spaEntry).toContain('mount');
    expect(spaEntry).toContain('unmount');
  });

  it('cada MFE roda em porta exclusiva no dev', () => {
    const reactConfig = readPackageFile('mfe-react/vite.config.ts');
    const angularConfig = readPackageFile('mfe-angular/vite.config.ts');

    expect(reactConfig).toContain('serverPort: 9101');
    expect(angularConfig).toContain('serverPort: 9102');
  });

  it('mfe-react consome o wrapper React do Tangerina, nunca o Angular', () => {
    const packageJson = JSON.parse(readPackageFile('mfe-react/package.json'));

    expect(packageJson.dependencies['@gol-smiles/tangerina-react']).toBeDefined();
    expect(packageJson.dependencies['@gol-smiles/tangerina-angular']).toBeUndefined();
  });

  it('mfe-angular consome o wrapper Angular do Tangerina, nunca o React', () => {
    const packageJson = JSON.parse(readPackageFile('mfe-angular/package.json'));

    expect(packageJson.dependencies['@gol-smiles/tangerina-angular']).toBeDefined();
    expect(packageJson.dependencies['@gol-smiles/tangerina-react']).toBeUndefined();
  });

  it('o motor genérico React (GenericStage) importa apenas o wrapper React', () => {
    const genericStage = readPackageFile('mfe-react/src/components/GenericStage.tsx');

    expect(genericStage).toContain("from '@gol-smiles/tangerina-react'");
    expect(genericStage).not.toContain('tangerina-angular');
  });

  it('o motor genérico Angular (GenericStage) importa apenas o wrapper Angular', () => {
    const genericStage = readPackageFile('mfe-angular/src/app/components/generic-stage.component.ts');

    expect(genericStage).toContain("from '@gol-smiles/tangerina-angular'");
    expect(genericStage).not.toContain('tangerina-react');
  });

  it('o root-config registra os MFEs pelos nomes usados no import map', () => {
    const rootConfig = readPackageFile('root-config/src/koba-root-config.ts');
    const indexHtml = readPackageFile('root-config/index.html');

    expect(rootConfig).toContain('constructApplications');
    expect(indexHtml).toContain('@koba/mfe-react');
    expect(indexHtml).toContain('@koba/mfe-angular');
  });
});
