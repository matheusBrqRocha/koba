import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildCatalog } from './catalog/manifest.mjs';

/**
 * Serves GET /catalog.json by deriving it live from the DS build output
 * (docs.json + .stories.ts). No snapshot, no codegen step — switch the DS
 * branch, rebuild it, refresh the browser.
 */
export const serveCatalog = ({ dsRoot }) => {
  const docsJsonPath = join(dsRoot, 'packages/components/dist/docs.json');
  const storiesDir = join(dsRoot, 'packages/components/src/components');

  const respond = (res) => {
    if (!existsSync(docsJsonPath)) {
      res.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ error: `Manifesto do DS ausente em ${docsJsonPath}. Rode: pnpm ds:build` }));
      return;
    }
    try {
      const docsJson = JSON.parse(readFileSync(docsJsonPath, 'utf-8'));
      const catalog = buildCatalog(docsJson, storiesDir);
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(catalog));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ error: String(error?.message ?? error) }));
    }
  };

  return {
    name: 'koba-serve-catalog',
    configureServer(server) {
      server.middlewares.use('/catalog.json', (_req, res) => respond(res));
    }
  };
};
