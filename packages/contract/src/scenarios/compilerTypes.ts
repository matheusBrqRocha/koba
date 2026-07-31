import type { EnvironmentLocaleBinding } from '../environmentLocale';
import type { KobaRuntime, ManifestArtifact } from '../types';
import type {
  NonEmpty,
  ScenarioAlign,
  ScenarioDiagnostic,
  ScenarioGap,
  ScenarioJsonValue,
  ScenarioJustify,
  ScenarioLocalizedText,
  ScenarioSpanSpec,
  ScenarioTextNode
} from './types';

export type ScenarioLeafPropCondition =
  | { readonly kind: 'truthy'; readonly prop: string }
  | { readonly kind: 'non-empty'; readonly prop: string };

export type ScenarioPropCondition =
  | ScenarioLeafPropCondition
  | {
      readonly kind: 'any';
      readonly conditions: NonEmpty<ScenarioLeafPropCondition>;
    };

export interface ScenarioComponentProfile {
  readonly componentKey: string;
  readonly interactiveWhen: 'always' | 'never' | ScenarioPropCondition;
  readonly nameRule:
    | {
        readonly kind: 'required';
        readonly namePropsByPrecedence: NonEmpty<string>;
        readonly labelledBySatisfiesName: boolean;
      }
    | {
        readonly kind: 'conditional';
        readonly when: ScenarioPropCondition;
        readonly namePropsByPrecedence: NonEmpty<string>;
        readonly labelledBySatisfiesName: boolean;
      }
    | { readonly kind: 'decorative-allowed' };
  readonly allowedRelationships: readonly ('labelledBy' | 'describedBy')[];
  readonly urlPropNames: readonly string[];
  readonly localizedPropNames: readonly string[];
  readonly requiredLocalizedProps?: readonly {
    readonly prop: string;
    readonly when: ScenarioPropCondition;
  }[];
  readonly forbidInteractiveDescendantsWhen?: ScenarioPropCondition;
}

export type ScenarioComponentProfiles = Readonly<
  Record<string, ScenarioComponentProfile>
>;

export interface ScenarioCompileOptions {
  readonly artifact: ManifestArtifact;
}

export type ScenarioReadyRuntimeBinding =
  | Readonly<{
      readonly runtime: 'wc';
      readonly available: true;
      readonly packageName: '@gol-smiles/tangerina-web-core';
      readonly kind: 'custom-element';
      readonly name: string;
      readonly selector: string;
      readonly collectionExport?: never;
    }>
  | Readonly<{
      readonly runtime: 'react';
      readonly available: true;
      readonly packageName: '@gol-smiles/tangerina-react';
      readonly kind: 'named-export';
      readonly name: string;
      readonly selector?: never;
      readonly collectionExport?: never;
    }>
  | Readonly<{
      readonly runtime: 'angular';
      readonly available: true;
      readonly packageName: '@gol-smiles/tangerina-angular';
      readonly kind: 'directive';
      readonly name: string;
      readonly selector: string;
      readonly collectionExport: string;
    }>;

export interface ScenarioPlanEvent {
  readonly event: string;
  readonly reactProp: string;
  readonly bubbles: boolean;
  readonly cancelable: boolean;
  readonly composed: boolean;
}

export interface ScenarioPlanComponent {
  readonly key: string;
  readonly tag: string;
  readonly binding: ScenarioReadyRuntimeBinding;
  readonly localeBinding: EnvironmentLocaleBinding;
  readonly events: readonly ScenarioPlanEvent[];
}

export interface ScenarioPlanNodeBase {
  readonly id: string;
  readonly domId: string;
  readonly span?: ScenarioSpanSpec;
}

export type ScenarioPlanNode =
  | (ScenarioPlanNodeBase & {
      readonly kind: 'section';
      readonly title: ScenarioLocalizedText;
      readonly description?: ScenarioLocalizedText;
      readonly headingLevel: 3 | 4 | 5 | 6;
      readonly children: NonEmpty<ScenarioPlanNode>;
    })
  | (ScenarioPlanNodeBase & {
      readonly kind: 'heading';
      readonly text: ScenarioLocalizedText;
      readonly headingLevel: 4 | 5 | 6;
    })
  | (ScenarioPlanNodeBase & {
      readonly kind: 'text';
      readonly as: ScenarioTextNode['as'];
      readonly text: ScenarioLocalizedText;
    })
  | (ScenarioPlanNodeBase & {
      readonly kind: 'stack';
      readonly gap: ScenarioGap;
      readonly align?: ScenarioAlign;
      readonly children: NonEmpty<ScenarioPlanNode>;
    })
  | (ScenarioPlanNodeBase & {
      readonly kind: 'row';
      readonly gap: ScenarioGap;
      readonly align?: ScenarioAlign;
      readonly justify?: ScenarioJustify;
      readonly children: NonEmpty<ScenarioPlanNode>;
    })
  | (ScenarioPlanNodeBase & {
      readonly kind: 'grid';
      readonly gap: ScenarioGap;
      readonly children: NonEmpty<ScenarioPlanNode>;
    })
  | (ScenarioPlanNodeBase & {
      readonly kind: 'component';
      readonly component: ScenarioPlanComponent;
      readonly props: Readonly<Record<string, ScenarioJsonValue>>;
      readonly localizedProps: Readonly<
        Record<string, ScenarioLocalizedText>
      >;
      readonly attributes: Readonly<
        Partial<
          Record<'aria-labelledby' | 'aria-describedby', string>
        >
      >;
      readonly slots: readonly ScenarioPlanSlot[];
    });

export interface ScenarioPlanSlot {
  readonly kind: 'slot';
  readonly id: string;
  readonly name: string;
  readonly children: NonEmpty<ScenarioPlanNode>;
}

export interface ScenarioRenderPlan {
  readonly schemaVersion: 1;
  readonly compilerVersion: 1;
  readonly profileVersion: 1;
  readonly scenarioKey: string;
  readonly runtime: KobaRuntime;
  readonly fingerprint: string;
  readonly uniqueComponentCount: number;
  readonly componentInstanceCount: number;
  readonly root: ScenarioPlanNode;
  readonly warnings: readonly ScenarioDiagnostic[];
}

export type ScenarioCompileResult =
  | {
      readonly status: 'ready';
      readonly plan: ScenarioRenderPlan;
      readonly diagnostics: readonly ScenarioDiagnostic[];
    }
  | {
      readonly status: 'blocked';
      readonly diagnostics: NonEmpty<ScenarioDiagnostic>;
    };
