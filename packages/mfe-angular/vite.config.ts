import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import angular from '@analogjs/vite-plugin-angular';
import { defineConfig, searchForWorkspaceRoot } from 'vite';
import vitePluginSingleSpa from 'vite-plugin-single-spa';
import {
  resolveDsGeneration,
  toViteDsConfig
} from '../../vite-plugins/ds-generation.mjs';
import { serveCatalog } from '../../vite-plugins/serve-catalog.mjs';
import { angularPartialLinker } from './vite-plugins/angular-partial-linker';

const HERE = dirname(fileURLToPath(import.meta.url));
const generation = resolveDsGeneration(resolve(HERE, '../..'));
const designSystem = toViteDsConfig(generation);

export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/mfe/angular/' : '/',
  plugins: [
    angularPartialLinker(),
    angular(),
    vitePluginSingleSpa({
      type: 'mife',
      serverPort: 9102,
      spaEntryPoints: 'src/spa.ts',
      projectId: 'koba-angular',
      cssStrategy: 'singleMife'
    }),
    serveCatalog({
      ...designSystem.catalog
    })
  ],
  resolve: {
    alias: designSystem.aliases,
    mainFields: ['module'],
    dedupe: ['@angular/core', '@angular/common', '@angular/compiler', '@angular/platform-browser', 'rxjs', 'zone.js']
  },
  server: {
    strictPort: true,
    fs: {
      allow: [searchForWorkspaceRoot(process.cwd()), ...designSystem.allow]
    }
  },
  optimizeDeps: {
    exclude: ['@koba/contract', '@gol-smiles/tangerina-angular', '@gol-smiles/tangerina-web-core']
  }
}));
