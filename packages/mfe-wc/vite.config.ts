import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, searchForWorkspaceRoot } from 'vite';
import vitePluginSingleSpa from 'vite-plugin-single-spa';
import {
  resolveDsGeneration,
  toViteDsConfig
} from '../../vite-plugins/ds-generation.mjs';
import { serveCatalog } from '../../vite-plugins/serve-catalog.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const generation = resolveDsGeneration(resolve(HERE, '../..'));
const designSystem = toViteDsConfig(generation);

export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/mfe/wc/' : '/',
  plugins: [
    vitePluginSingleSpa({
      type: 'mife',
      serverPort: 9103,
      spaEntryPoints: 'src/spa.ts',
      projectId: 'koba-wc',
      cssStrategy: 'singleMife'
    }),
    serveCatalog({
      ...designSystem.catalog
    })
  ],
  resolve: {
    alias: designSystem.aliases
  },
  server: {
    strictPort: true,
    fs: {
      allow: [searchForWorkspaceRoot(process.cwd()), ...designSystem.allow]
    }
  },
  optimizeDeps: {
    exclude: ['@gol-smiles/tangerina-web-core']
  }
}));
