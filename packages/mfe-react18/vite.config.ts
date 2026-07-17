import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, searchForWorkspaceRoot } from 'vite';
import vitePluginSingleSpa from 'vite-plugin-single-spa';
import { resolveDsRoot } from '../../vite-plugins/ds-root.mjs';
import { serveCatalog } from '../../vite-plugins/serve-catalog.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const designSystemRoot = resolveDsRoot(resolve(HERE, '../..'));

export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/mfe/react18/' : '/',
  plugins: [
    vitePluginSingleSpa({
      type: 'mife',
      serverPort: 9101,
      spaEntryPoints: 'src/spa.tsx',
      projectId: 'koba-react18',
      cssStrategy: 'singleMife'
    }),
    serveCatalog({ dsRoot: designSystemRoot })
  ],
  resolve: {
    dedupe: ['react', 'react-dom']
  },
  server: {
    strictPort: true,
    fs: {
      allow: [searchForWorkspaceRoot(process.cwd()), designSystemRoot]
    }
  },
  optimizeDeps: {
    exclude: ['@koba/mfe-react-core', '@gol-smiles/tangerina-react', '@gol-smiles/tangerina-web-core']
  }
}));
