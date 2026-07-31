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

export default defineConfig({
  plugins: [
    vitePluginSingleSpa({
      type: 'root',
      imo: false,
      importMaps: {
        type: 'importmap',
        dev: 'src/importMap.dev.json',
        build: 'src/importMap.json'
      }
    }),
    serveCatalog({
      ...designSystem.catalog
    })
  ],
  resolve: {
    alias: designSystem.aliases
  },
  server: {
    port: 9000,
    strictPort: true,
    fs: {
      allow: [searchForWorkspaceRoot(process.cwd()), ...designSystem.allow]
    }
  }
});
