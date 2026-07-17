import { describe, expect, it, vi } from 'vitest';
import type { CatalogComponent } from '../../catalog/types';
import { mountRuntime, resolveRuntimeId } from '../paneMount';

const CATALOG: readonly CatalogComponent[] = [
  {
    key: 'button-icon',
    tag: 'tgr-button-icon',
    name: 'Button Icon',
    description: '',
    reactExport: 'TgrButtonIcon',
    props: [],
    events: [],
    slots: [],
    initialArgs: {}
  }
];

const fakeDeps = () => {
  const unmount = vi.fn().mockResolvedValue(undefined);
  const mountParcel = vi.fn(() => ({ unmount }) as never);
  const importer = vi.fn(async (module: string) => ({ stageParcel: { module } as never }));
  return { unmount, mountParcel, importer };
};

describe('resolveRuntimeId', () => {
  it('mantém um id válido', () => {
    expect(resolveRuntimeId('angular-20', 'right')).toBe('angular-20');
  });

  it('id inválido cai no default do lado', () => {
    expect(resolveRuntimeId('react-99', 'left')).toBe('react-19');
    expect(resolveRuntimeId('nao-existe', 'right')).toBe('angular-20');
  });
});

describe('mountRuntime', () => {
  it('importa o módulo do runtime e monta o parcel no host', async () => {
    const host = document.createElement('div');
    const { mountParcel, importer } = fakeDeps();

    const mounted = await mountRuntime(host, 'angular-20', 'right', 'button-icon', CATALOG, { mountParcel, importer });

    expect(importer).toHaveBeenCalledWith('@koba/mfe-angular20');
    expect(mountParcel).toHaveBeenCalledTimes(1);
    const [config, props] = mountParcel.mock.calls[0];
    expect((config as { module: string }).module).toBe('@koba/mfe-angular20');
    expect(props.domElement).toBe(host);
    expect(props.componentKey).toBe('button-icon');
    expect(props.catalog).toBe(CATALOG);
    expect(mounted.runtimeId).toBe('angular-20');
  });

  it('id inválido monta o módulo default do lado', async () => {
    const host = document.createElement('div');
    const { importer } = fakeDeps();

    const mounted = await mountRuntime(host, 'react-99', 'left', 'button-icon', CATALOG, {
      mountParcel: vi.fn(() => ({ unmount: vi.fn() }) as never),
      importer
    });

    expect(importer).toHaveBeenCalledWith('@koba/mfe-react19');
    expect(mounted.runtimeId).toBe('react-19');
  });
});
