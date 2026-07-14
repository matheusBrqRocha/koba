import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, searchForWorkspaceRoot } from 'vite';
import vitePluginSingleSpa from 'vite-plugin-single-spa';
import { resolveDsRoot } from '../../vite-plugins/ds-root.mjs';
import { serveCatalog } from '../../vite-plugins/serve-catalog.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const designSystemRoot = resolveDsRoot(resolve(HERE, '../..'));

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
    serveCatalog({ dsRoot: designSystemRoot })
  ],
  server: {
    port: 9000,
    strictPort: true,
    fs: {
      allow: [searchForWorkspaceRoot(process.cwd()), designSystemRoot]
    }
  }
});
