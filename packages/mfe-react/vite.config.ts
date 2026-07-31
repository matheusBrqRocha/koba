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
  base: command === 'build' ? '/mfe/react/' : '/',
  plugins: [
    vitePluginSingleSpa({
      type: 'mife',
      serverPort: 9101,
      spaEntryPoints: 'src/spa.tsx',
      projectId: 'koba-react',
      cssStrategy: 'singleMife'
    }),
    serveCatalog({
      ...designSystem.catalog
    })
  ],
  resolve: {
    alias: designSystem.aliases,
    dedupe: ['react', 'react-dom']
  },
  server: {
    strictPort: true,
    fs: {
      allow: [searchForWorkspaceRoot(process.cwd()), ...designSystem.allow]
    }
  },
  optimizeDeps: {
    exclude: ['@gol-smiles/tangerina-react', '@gol-smiles/tangerina-web-core']
  }
}));
