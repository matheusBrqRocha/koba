import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error The runtime configuration is an ESM module without TypeScript declarations.
import {
  KOBA_STACK_ENDPOINTS,
  KOBA_STACK_PORTS
} from '../../scripts/stack-ports.mjs';
// @ts-expect-error The runtime helper is an ESM module without TypeScript declarations.
import {
  classifyStackChildExit,
  createStackPortCleaner,
  isLsofNoMatch,
  observeStackChild,
  settleStackShutdown
} from '../../scripts/stack-process.mjs';

const ownedCwd = '/workspace/Koba/packages/root-config';

describe('Koba stack runner', () => {
  it('defines every local service port, including the DS source controller', () => {
    expect(KOBA_STACK_ENDPOINTS).toEqual({
      dsSourceControl: 8999,
      rootConfig: 9000,
      react: 9101,
      angular: 9102,
      webComponent: 9103,
      anemoi: 9200
    });
    expect(KOBA_STACK_PORTS).toEqual([8999, 9000, 9101, 9102, 9103, 9200]);
  });

  it('releases all stack listeners with SIGTERM when their cwd is owned', async () => {
    const signalProcess = vi.fn(async () => undefined);
    const cleaner = createStackPortCleaner({
      allowedRoots: ['/workspace/Koba', '/workspace/anemoi'],
      findListeners: async (port: number) => [port + 10000],
      readProcessCwd: async () => ownedCwd,
      signalProcess,
      isProcessAlive: async () => false,
      wait: async () => undefined,
      warn: vi.fn()
    });

    await cleaner.releasePorts(KOBA_STACK_PORTS);

    expect(signalProcess.mock.calls).toEqual(
      KOBA_STACK_PORTS.map((port: number) => [port + 10000, 'SIGTERM'])
    );
  });

  it('refuses to terminate a foreign listener and reports the occupied port', async () => {
    const signalProcess = vi.fn(async () => undefined);
    const cleaner = createStackPortCleaner({
      allowedRoots: ['/workspace/Koba', '/workspace/anemoi'],
      findListeners: async () => [4312],
      readProcessCwd: async () => '/workspace/another-application',
      signalProcess,
      isProcessAlive: async () => true,
      wait: async () => undefined,
      warn: vi.fn()
    });

    await expect(cleaner.releasePort(8999)).rejects.toMatchObject({
      code: 'STACK_PORT_FOREIGN',
      port: 8999,
      pid: 4312
    });
    expect(signalProcess).not.toHaveBeenCalled();
  });

  it('escalates an owned listener to SIGKILL only after the grace period', async () => {
    const signalProcess = vi.fn(async () => undefined);
    const isProcessAlive = vi
      .fn<() => Promise<boolean>>()
      .mockResolvedValueOnce(true)
      .mockResolvedValue(false);
    const cleaner = createStackPortCleaner({
      allowedRoots: ['/workspace/Koba'],
      findListeners: async () => [5500],
      readProcessCwd: async () => ownedCwd,
      signalProcess,
      isProcessAlive,
      wait: async () => undefined,
      warn: vi.fn(),
      graceMs: 0
    });

    await cleaner.releasePort(9000);

    expect(signalProcess.mock.calls).toEqual([
      [5500, 'SIGTERM'],
      [5500, 'SIGKILL']
    ]);
  });

  it('does not hide listener discovery failures', async () => {
    const cleaner = createStackPortCleaner({
      allowedRoots: ['/workspace/Koba'],
      findListeners: async () => {
        throw new Error('lsof indisponível');
      },
      readProcessCwd: async () => ownedCwd,
      signalProcess: async () => undefined,
      isProcessAlive: async () => false,
      wait: async () => undefined,
      warn: vi.fn()
    });

    await expect(cleaner.releasePort(9000)).rejects.toThrow('lsof indisponível');
  });

  it('distinguishes an empty lsof match from a real status-one failure', () => {
    expect(isLsofNoMatch({ status: 1, stdout: '', stderr: '' })).toBe(true);
    expect(
      isLsofNoMatch({ status: 1, stdout: '', stderr: 'permission denied' })
    ).toBe(false);
    expect(isLsofNoMatch({ status: 2, stdout: '', stderr: '' })).toBe(false);
  });

  it('turns a child spawn error into a failure result instead of rejecting', async () => {
    const child = new EventEmitter();
    const result = observeStackChild(child);
    const spawnError = new Error('spawn pnpm ENOENT');

    child.emit('error', spawnError);

    await expect(result).resolves.toEqual({
      code: null,
      signal: null,
      error: spawnError
    });
  });

  it('runs the port fallback even when stopping a child fails', async () => {
    const cleanup = vi.fn(async () => undefined);

    await expect(
      settleStackShutdown(
        [Promise.reject(new Error('group stop failed'))],
        cleanup
      )
    ).rejects.toThrow('Falha ao encerrar a stack');
    expect(cleanup).toHaveBeenCalledOnce();
  });

  it('accepts a child signal only after the runner requested shutdown', () => {
    expect(
      classifyStackChildExit({ code: null, signal: 'SIGTERM' }, false)
    ).toBe('failure');
    expect(
      classifyStackChildExit({ code: null, signal: 'SIGTERM' }, true)
    ).toBe('shutdown');
    expect(classifyStackChildExit({ code: 0, signal: null }, false)).toBe(
      'success'
    );
    expect(classifyStackChildExit({ code: 1, signal: null }, false)).toBe(
      'failure'
    );
  });
});
