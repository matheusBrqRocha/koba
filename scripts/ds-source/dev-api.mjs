import { createServer } from 'node:http';

const MAX_BODY_BYTES = 16 * 1024;
const API_PATH = '/api/ds-source';

const isAllowedOrigin = (origin) =>
  origin === undefined ||
  /^http:\/\/(?:localhost|127\.0\.0\.1):9000$/.test(origin);

const respondJson = (request, response, status, body) => {
  const origin = request.headers.origin;
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
    ...(isAllowedOrigin(origin) && origin
      ? { 'Access-Control-Allow-Origin': origin }
      : {})
  });
  response.end(JSON.stringify(body));
};

const readBody = async (request) => {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      throw new Error('PAYLOAD_TOO_LARGE');
    }
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
};

export const createDsSourceDevApi = ({
  control,
  host = '127.0.0.1',
  port = 8999
}) => {
  const server = createServer(async (request, response) => {
    const origin = request.headers.origin;
    if (!isAllowedOrigin(origin)) {
      respondJson(request, response, 403, {
        error: 'Origin não permitida'
      });
      return;
    }

    if (request.method === 'OPTIONS') {
      response.writeHead(204, {
        'Access-Control-Allow-Origin': origin ?? 'http://localhost:9000',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Accept',
        'Access-Control-Max-Age': '600',
        Vary: 'Origin'
      });
      response.end();
      return;
    }

    const url = new URL(request.url ?? '/', `http://${host}:${port}`);
    if (request.method === 'GET' && url.pathname === API_PATH) {
      respondJson(request, response, 200, await control.inspect());
      return;
    }

    if (
      request.method === 'POST' &&
      url.pathname === `${API_PATH}/activate`
    ) {
      let command;
      try {
        command = await readBody(request);
      } catch {
        respondJson(request, response, 400, {
          error: 'Payload JSON inválido'
        });
        return;
      }
      if (
        typeof command.candidateId !== 'string' ||
        !Number.isInteger(command.expectedRevision)
      ) {
        respondJson(request, response, 400, {
          error: 'candidateId e expectedRevision são obrigatórios'
        });
        return;
      }
      respondJson(request, response, 200, await control.activate(command));
      return;
    }

    respondJson(request, response, 404, { error: 'Not found' });
  });

  return Object.freeze({
    listen: () =>
      new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => {
          server.off('error', reject);
          resolve({ host, port });
        });
      }),
    close: () =>
      new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      })
  });
};

export const dsSourceDevApiInternals = {
  API_PATH,
  isAllowedOrigin
};
