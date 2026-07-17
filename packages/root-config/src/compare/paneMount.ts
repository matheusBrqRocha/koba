import { mountRootParcel, type Parcel } from 'single-spa';
import { DEFAULT_LEFT, DEFAULT_RIGHT, findRuntime } from '@koba/contract';
import type { CatalogComponent } from '../catalog/types';

type ParcelConfig = Parameters<typeof mountRootParcel>[0];

interface ParcelModule {
  stageParcel: ParcelConfig;
}

export type RuntimeImporter = (module: string) => Promise<ParcelModule>;
export type ParcelMounter = (config: ParcelConfig, props: Record<string, unknown>) => Parcel;

export interface MountRuntimeDeps {
  mountParcel?: ParcelMounter;
  importer?: RuntimeImporter;
}

export interface MountedRuntime {
  runtimeId: string;
  parcel: Parcel;
}

const fallbackFor = (side: 'left' | 'right'): string => (side === 'left' ? DEFAULT_LEFT : DEFAULT_RIGHT);

export const resolveRuntimeId = (runtimeId: string, side: 'left' | 'right'): string =>
  (findRuntime(runtimeId) ?? findRuntime(fallbackFor(side))!).id;

export const mountRuntime = async (
  host: HTMLElement,
  runtimeId: string,
  side: 'left' | 'right',
  componentKey: string,
  catalog: readonly CatalogComponent[],
  deps: MountRuntimeDeps = {}
): Promise<MountedRuntime> => {
  const mountParcel = deps.mountParcel ?? mountRootParcel;
  const importer = deps.importer ?? ((module) => import(/* @vite-ignore */ module) as Promise<ParcelModule>);
  const spec = findRuntime(runtimeId) ?? findRuntime(fallbackFor(side))!;
  const mod = await importer(spec.module);
  const parcel = mountParcel(mod.stageParcel, { domElement: host, componentKey, catalog });
  return { runtimeId: spec.id, parcel };
};
