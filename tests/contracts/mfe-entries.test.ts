import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const readPackageFile = (relativePath: string): string =>
  readFileSync(resolve(__dirname, '../../packages', relativePath), 'utf-8');

const catalogModules = (): string[] => {
  const source = readPackageFile('contract/src/runtimeCatalog.ts');
  return Array.from(source.matchAll(/module:\s*'([^']+)'/g), (match) => match[1]);
};

describe('entradas Single-SPA das cascas de runtime', () => {
  it('a casca react18 exporta bootstrap/mount/unmount e stageParcel', () => {
    const spaEntry = readPackageFile('mfe-react18/src/spa.tsx');

    expect(spaEntry).toContain('export const bootstrap');
    expect(spaEntry).toContain('export const mount');
    expect(spaEntry).toContain('export const unmount');
    expect(spaEntry).toContain('export const stageParcel');
    expect(spaEntry).toContain('@koba/mfe-react-core');
  });

  it('a casca angular20 exporta bootstrap/mount/unmount e stageParcel', () => {
    const spaEntry = readPackageFile('mfe-angular20/src/spa.ts');

    expect(spaEntry).toContain('export const bootstrap');
    expect(spaEntry).toContain('export const mount');
    expect(spaEntry).toContain('export const unmount');
    expect(spaEntry).toContain('export const stageParcel');
    expect(spaEntry).toContain('@koba/mfe-angular-core');
  });

  it('os núcleos expõem os factories de lifecycles e de parcel', () => {
    const reactCore = readPackageFile('mfe-react-core/src/index.ts');
    const angularCore = readPackageFile('mfe-angular-core/src/index.ts');

    expect(reactCore).toContain('createReactLifecycles');
    expect(reactCore).toContain('createStageParcel');
    expect(angularCore).toContain('createAngularLifecycles');
    expect(angularCore).toContain('createStageParcel');
  });

  it('a casca react19 fixa react 19, reexporta o núcleo e expõe stageParcel', () => {
    const spaEntry = readPackageFile('mfe-react19/src/spa.tsx');
    const packageJson = JSON.parse(readPackageFile('mfe-react19/package.json'));

    expect(spaEntry).toContain('export const stageParcel');
    expect(spaEntry).toContain('@koba/mfe-react-core');
    expect(packageJson.dependencies.react).toMatch(/^19\./);
    expect(packageJson.dependencies['@koba/mfe-react-core']).toBe('workspace:*');
  });

  it('a casca angular19 fixa Angular 19, reexporta o núcleo e expõe stageParcel', () => {
    const spaEntry = readPackageFile('mfe-angular19/src/spa.ts');
    const packageJson = JSON.parse(readPackageFile('mfe-angular19/package.json'));

    expect(spaEntry).toContain('export const stageParcel');
    expect(spaEntry).toContain('@koba/mfe-angular-core');
    expect(packageJson.dependencies['@angular/core']).toMatch(/19/);
    expect(packageJson.dependencies['@koba/mfe-angular-core']).toBe('workspace:*');
  });

  it('as cascas Angular incluem a fonte do núcleo no tsconfig (compilador AOT scoped)', () => {
    // O @analogjs/vite-plugin-angular compila pelo tsconfig da casca; sem o núcleo no
    // include, os .ts do core saem vazios e o barrel não exporta nada.
    ['mfe-angular20', 'mfe-angular19'].forEach((shell) => {
      const tsconfig = readPackageFile(`${shell}/tsconfig.json`);
      expect(tsconfig, `${shell}/tsconfig.json`).toContain('../mfe-angular-core/src');
    });
  });

  it('cada casca roda em porta exclusiva no dev', () => {
    expect(readPackageFile('mfe-react18/vite.config.ts')).toContain('serverPort: 9101');
    expect(readPackageFile('mfe-react19/vite.config.ts')).toContain('serverPort: 9111');
    expect(readPackageFile('mfe-angular20/vite.config.ts')).toContain('serverPort: 9102');
    expect(readPackageFile('mfe-angular19/vite.config.ts')).toContain('serverPort: 9121');
  });

  it('a casca react consome o wrapper React do Tangerina, nunca o Angular', () => {
    const packageJson = JSON.parse(readPackageFile('mfe-react18/package.json'));

    expect(packageJson.dependencies['@gol-smiles/tangerina-react']).toBeDefined();
    expect(packageJson.dependencies['@gol-smiles/tangerina-angular']).toBeUndefined();
  });

  it('a casca angular consome o wrapper Angular do Tangerina, nunca o React', () => {
    const packageJson = JSON.parse(readPackageFile('mfe-angular20/package.json'));

    expect(packageJson.dependencies['@gol-smiles/tangerina-angular']).toBeDefined();
    expect(packageJson.dependencies['@gol-smiles/tangerina-react']).toBeUndefined();
  });

  it('o motor genérico React (GenericStage) importa apenas o wrapper React', () => {
    const genericStage = readPackageFile('mfe-react-core/src/components/GenericStage.tsx');

    expect(genericStage).toContain("from '@gol-smiles/tangerina-react'");
    expect(genericStage).not.toContain('tangerina-angular');
  });

  it('o motor genérico Angular (GenericStage) importa apenas o wrapper Angular', () => {
    const genericStage = readPackageFile('mfe-angular-core/src/app/components/generic-stage.component.ts');

    expect(genericStage).toContain("from '@gol-smiles/tangerina-angular'");
    expect(genericStage).not.toContain('tangerina-react');
  });

  it('todo runtime do catálogo tem seu módulo declarado nos import maps de dev e build', () => {
    const devMap = JSON.parse(readPackageFile('root-config/src/importMap.dev.json')) as {
      imports: Record<string, string>;
    };
    const buildMap = JSON.parse(readPackageFile('root-config/src/importMap.json')) as {
      imports: Record<string, string>;
    };

    const modules = catalogModules();
    expect(modules.length).toBeGreaterThan(0);
    modules.forEach((module) => {
      expect(devMap.imports[module], `${module} ausente no import map de dev`).toBeDefined();
      expect(buildMap.imports[module], `${module} ausente no import map de build`).toBeDefined();
    });
  });

  it('o root-config registra os MFEs pelos nomes usados no import map', () => {
    const rootConfig = readPackageFile('root-config/src/koba-root-config.ts');
    const indexHtml = readPackageFile('root-config/index.html');

    expect(rootConfig).toContain('constructApplications');
    expect(indexHtml).toContain('@koba/mfe-react18');
    expect(indexHtml).toContain('@koba/mfe-angular20');
  });
});
