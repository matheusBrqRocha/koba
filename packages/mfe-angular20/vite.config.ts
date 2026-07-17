import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import angular from '@analogjs/vite-plugin-angular';
import { defineConfig, searchForWorkspaceRoot } from 'vite';
import vitePluginSingleSpa from 'vite-plugin-single-spa';
import { resolveDsRoot } from '../../vite-plugins/ds-root.mjs';
import { serveCatalog } from '../../vite-plugins/serve-catalog.mjs';
import { angularPartialLinker } from './vite-plugins/angular-partial-linker';

const HERE = dirname(fileURLToPath(import.meta.url));
const designSystemRoot = resolveDsRoot(resolve(HERE, '../..'));

export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/mfe/angular20/' : '/',
  plugins: [
    angularPartialLinker(),
    angular(),
    vitePluginSingleSpa({
      type: 'mife',
      serverPort: 9102,
      spaEntryPoints: 'src/spa.ts',
      projectId: 'koba-angular20',
      cssStrategy: 'singleMife'
    }),
    serveCatalog({ dsRoot: designSystemRoot })
  ],
  resolve: {
    mainFields: ['module'],
    dedupe: ['@angular/core', '@angular/common', '@angular/compiler', '@angular/platform-browser', 'rxjs', 'zone.js']
  },
  server: {
    strictPort: true,
    fs: {
      allow: [searchForWorkspaceRoot(process.cwd()), designSystemRoot]
    }
  },
  optimizeDeps: {
    exclude: ['@koba/contract', '@koba/mfe-angular-core', '@gol-smiles/tangerina-angular', '@gol-smiles/tangerina-web-core']
  }
}));
