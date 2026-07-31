export type ControlKind = 'toggle' | 'select' | 'number' | 'text' | 'json';

export interface ControlSpec {
  readonly name: string;
  readonly kind: ControlKind;
  readonly default: unknown;
  readonly options?: readonly string[];
  readonly docs?: string;
  readonly attribute?: string;
  readonly type?: string;
  readonly resolvedType?: string;
  readonly required?: boolean;
  readonly mutable?: boolean;
  readonly reflect?: boolean;
}

export interface EventSpec {
  readonly event: string;
  readonly reactProp: string;
  readonly detail?: string;
  readonly bubbles?: boolean;
  readonly cancelable?: boolean;
  readonly composed?: boolean;
  readonly docs?: string;
}

export interface SlotSpec {
  readonly name: string;
  readonly docs?: string;
  readonly defaultContent: string;
}

export interface CatalogComponent {
  readonly key: string;
  readonly tag: string;
  readonly name: string;
  readonly description: string;
  readonly reactExport: string;
  readonly props: readonly ControlSpec[];
  readonly events: readonly EventSpec[];
  readonly slots: readonly SlotSpec[];
  readonly initialArgs: Readonly<Record<string, unknown>>;
  readonly status?: KobaComponentStatus;
  readonly category?: string;
  readonly routes?: ComponentRoutes;
  readonly runtimes?: Readonly<Record<KobaRuntime, RuntimeBinding>>;
  readonly presets?: readonly ComponentPreset[];
  readonly storybook?: StorybookReference;
}

export type KobaRuntime = 'wc' | 'react' | 'angular';

export type KobaComponentStatus = 'ready' | 'partial' | 'unavailable';

export interface RuntimeBinding {
  readonly available: boolean;
  readonly packageName:
    | '@gol-smiles/tangerina-web-core'
    | '@gol-smiles/tangerina-react'
    | '@gol-smiles/tangerina-angular';
  readonly kind: 'custom-element' | 'named-export' | 'directive';
  readonly name: string;
  readonly selector?: string;
  readonly collectionExport?: string;
  readonly reason?: string;
}

export interface ComponentRoutes {
  readonly wc: string;
  readonly react: string;
  readonly angular: string;
  readonly compare: string;
}

export interface ComponentPreset {
  readonly id: string;
  readonly name: string;
  readonly args: Readonly<Record<string, unknown>>;
}

export interface StorybookReference {
  readonly title: string;
  readonly url: string;
  readonly referenceKind: 'canonical';
}

export interface NormalizedCatalogComponent extends CatalogComponent {
  readonly status: KobaComponentStatus;
  readonly category: string;
  readonly routes: ComponentRoutes;
  readonly runtimes: Readonly<Record<KobaRuntime, RuntimeBinding>>;
  readonly presets: readonly ComponentPreset[];
  readonly storybook?: StorybookReference;
}

export interface ManifestPackage {
  readonly name: string;
  readonly version: string;
  readonly source: 'local' | 'registry' | 'tarball';
  readonly integrity?: string;
}

export interface ManifestArtifact {
  readonly kind: 'local' | 'published';
  readonly id: string;
  readonly label: string;
  readonly fingerprint?: string;
  readonly branch?: string;
  readonly commit?: string;
  readonly dirty?: boolean;
  readonly buildFresh?: boolean;
  readonly builtAt?: string;
  readonly packages: readonly ManifestPackage[];
}

export interface RuntimeCoverage {
  readonly available: number;
  readonly missing: number;
}

export interface ManifestSummary {
  readonly componentCount: number;
  readonly ready: number;
  readonly partial: number;
  readonly unavailable: number;
  readonly runtimes: Readonly<Record<KobaRuntime, RuntimeCoverage>>;
}

export interface ManifestDiagnostic {
  readonly severity: 'warning';
  readonly code: 'RUNTIME_MISSING' | 'STORY_METADATA_UNAVAILABLE';
  readonly componentKey: string;
  readonly runtime?: KobaRuntime;
  readonly message: string;
}

export interface KobaManifest {
  readonly schemaVersion: 1;
  readonly artifact: ManifestArtifact;
  readonly summary: ManifestSummary;
  readonly components: readonly NormalizedCatalogComponent[];
  readonly diagnostics: readonly ManifestDiagnostic[];
}

export interface CompareState {
  componentKey: string;
  props: Record<string, unknown>;
  slots: Record<string, string>;
}

export type CompareStateChange = (state: CompareState) => void;
