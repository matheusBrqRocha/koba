import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const repositoryRoot = fileURLToPath(new URL('..', import.meta.url));
const shellDistDir = join(repositoryRoot, 'packages/root-config/dist');

const microFrontendMounts = [
  { prefix: '/mfe/react/', dir: join(repositoryRoot, 'packages/mfe-react/dist') },
  { prefix: '/mfe/angular/', dir: join(repositoryRoot, 'packages/mfe-angular/dist') },
  { prefix: '/mfe/wc/', dir: join(repositoryRoot, 'packages/mfe-wc/dist') }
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

const server = createServer(async (request, response) => {
  const pathname = new URL(request.url, 'http://localhost').pathname;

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
