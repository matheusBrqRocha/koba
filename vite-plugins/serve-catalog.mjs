import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildKobaManifest } from './catalog/manifest.mjs';

/**
 * Serves GET /koba-manifest.json by deriving it live from the active DS
 * generation. No snapshot in Dev: switch the DS branch, rebuild it and refresh.
 */
export const serveCatalog = ({
  dsRoot,
  docsJsonPath = join(dsRoot, 'packages/components/dist/docs.json'),
  storiesDir = join(dsRoot, 'packages/components/src/components'),
  generation
}) => {
  const responseHeaders = {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    ...(generation?.fingerprint
      ? { 'X-Koba-Ds-Fingerprint': generation.fingerprint }
      : {})
  };

  const respond = (res) => {
    if (!existsSync(docsJsonPath)) {
      res.writeHead(503, responseHeaders);
      res.end(
        JSON.stringify({
          error: 'Manifesto do DS ausente na origem ativa. Verifique os detalhes da origem no Koba.'
        })
      );
      return;
    }
    try {
      const docsJson = JSON.parse(readFileSync(docsJsonPath, 'utf-8'));
      const manifest = buildKobaManifest(docsJson, {
        generation,
        storiesDir
      });
      res.writeHead(200, responseHeaders);
      res.end(JSON.stringify(manifest));
    } catch (error) {
      res.writeHead(500, responseHeaders);
      res.end(
        JSON.stringify({
          error: 'Não foi possível construir o manifesto normalizado da origem ativa.'
        })
      );
    }
  };

  return {
    name: 'koba-serve-normalized-manifest',
    configureServer(server) {
      server.middlewares.use('/koba-manifest.json', (_req, res) => respond(res));
    }
  };
};
