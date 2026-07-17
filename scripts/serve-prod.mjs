import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveDsRoot } from '../vite-plugins/ds-root.mjs';
import { buildCatalog } from '../vite-plugins/catalog/manifest.mjs';

const repositoryRoot = fileURLToPath(new URL('..', import.meta.url));
const shellDistDir = join(repositoryRoot, 'packages/root-config/dist');
const dsRoot = resolveDsRoot(repositoryRoot);
const docsJsonPath = join(dsRoot, 'packages/components/dist/docs.json');
const storiesDir = join(dsRoot, 'packages/components/src/components');

const microFrontendMounts = [
  { prefix: '/mfe/react18/', dir: join(repositoryRoot, 'packages/mfe-react18/dist') },
  { prefix: '/mfe/react19/', dir: join(repositoryRoot, 'packages/mfe-react19/dist') },
  { prefix: '/mfe/angular20/', dir: join(repositoryRoot, 'packages/mfe-angular20/dist') },
  { prefix: '/mfe/angular19/', dir: join(repositoryRoot, 'packages/mfe-angular19/dist') }
];

const contentTypesByExtension = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.map': 'application/json',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff'
};

const resolveRequestedFile = (pathname) => {
  const matchedMount = microFrontendMounts.find((mount) => pathname.startsWith(mount.prefix));
  if (matchedMount) {
    return join(matchedMount.dir, normalize(pathname.slice(matchedMount.prefix.length)));
  }
  const shellPath = pathname === '/' ? '/index.html' : pathname;
  return join(shellDistDir, normalize(shellPath));
};

const respondWithCatalog = (response) => {
  if (!existsSync(docsJsonPath)) {
    response.writeHead(503, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ error: `Manifesto do DS ausente em ${docsJsonPath}. Rode: pnpm ds:build` }));
    return;
  }
  try {
    const docsJson = JSON.parse(readFileSync(docsJsonPath, 'utf-8'));
    const catalog = buildCatalog(docsJson, storiesDir);
    response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify(catalog));
  } catch (error) {
    response.writeHead(500, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ error: String(error?.message ?? error) }));
  }
};

const server = createServer(async (request, response) => {
  const pathname = new URL(request.url, 'http://localhost').pathname;

  if (pathname === '/catalog.json') {
    respondWithCatalog(response);
    return;
  }

  const requestedFile = resolveRequestedFile(pathname);
  try {
    const fileContent = await readFile(requestedFile);
    response.writeHead(200, {
      'Content-Type': contentTypesByExtension[extname(requestedFile)] ?? 'application/octet-stream'
    });
    response.end(fileContent);
  } catch {
    try {
      const shellIndex = await readFile(join(shellDistDir, 'index.html'));
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      response.end(shellIndex);
    } catch {
      response.writeHead(404);
      response.end('Not found');
    }
  }
});

server.listen(9000, () => {
  console.log('Koba production shell available at http://localhost:9000');
});
