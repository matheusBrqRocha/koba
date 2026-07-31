import { describe, expect, it, vi } from 'vitest';
import {
  createDsSourceClient,
  dsSourceClientInternals
} from '../dsSourceClient';

const snapshot = {
  schemaVersion: 1 as const,
  mode: 'dev' as const,
  revision: 0,
  phase: 'ready' as const,
  active: {
    kind: 'local' as const,
    id: 'local',
    label: 'Checkout local',
    packages: []
  },
  candidates: []
};

const response = (body: unknown, ok = true): Response =>
  ({
    ok,
    status: ok ? 200 : 404,
    json: async () => body
  }) as Response;

describe('createDsSourceClient', () => {
  it('conecta localhost ao supervisor estável em 127.0.0.1', () => {
    expect(
      dsSourceClientInternals.createDevApiUrl({
        protocol: 'http:',
        hostname: 'localhost'
      })
    ).toBe('http://127.0.0.1:8999/api/ds-source');
  });

  it('prioriza o snapshot do supervisor no modo Dev', async () => {
    const fetchFn = vi.fn().mockResolvedValue(response(snapshot));
    const client = createDsSourceClient({
      fetchFn,
      location: { protocol: 'http:', hostname: 'localhost' }
    });

    await expect(client.inspect()).resolves.toEqual(snapshot);
    expect(fetchFn).toHaveBeenCalledWith(
      'http://127.0.0.1:8999/api/ds-source',
      expect.any(Object)
    );
  });

  it('usa o comprovante incorporado quando o supervisor não existe', async () => {
    const readonlySnapshot = { ...snapshot, mode: 'build-readonly' as const };
    const fetchFn = vi
      .fn()
      .mockRejectedValueOnce(new Error('supervisor indisponível'))
      .mockResolvedValueOnce(response(readonlySnapshot));
    const client = createDsSourceClient({
      fetchFn,
      location: { protocol: 'http:', hostname: 'localhost' }
    });

    await expect(client.inspect()).resolves.toEqual(readonlySnapshot);
    expect(fetchFn).toHaveBeenNthCalledWith(
      2,
      '/ds-source.json',
      expect.any(Object)
    );
  });

  it('nunca consulta o supervisor Dev em build somente leitura', async () => {
    const readonlySnapshot = { ...snapshot, mode: 'build-readonly' as const };
    const fetchFn = vi.fn().mockResolvedValue(response(readonlySnapshot));
    const client = createDsSourceClient({
      fetchFn,
      location: { protocol: 'http:', hostname: 'localhost' },
      mode: 'build-readonly'
    });

    await expect(client.inspect()).resolves.toEqual(readonlySnapshot);
    expect(fetchFn).toHaveBeenCalledOnce();
    expect(fetchFn).toHaveBeenCalledWith('/ds-source.json', expect.any(Object));
    await expect(
      client.activate(
        { candidateId: 'alpha-integrada', expectedRevision: 0 },
        vi.fn()
      )
    ).rejects.toThrow('somente leitura');
  });
});
