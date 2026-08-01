export type NonEmpty<T> = readonly [T, ...T[]];
export type ScenarioGap = 'none' | 'xs' | 'sm' | 'md' | 'lg' | 'xl';
export type ScenarioAlign = 'start' | 'center' | 'end' | 'stretch';
export type ScenarioJustify = 'start' | 'center' | 'end' | 'between';
export type ScenarioSpan = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

export const SCENARIO_V1_LOCALES = Object.freeze([
  'pt-BR',
  'en-US',
  'es'
] as const);
export type ScenarioLocale = (typeof SCENARIO_V1_LOCALES)[number];
export type ScenarioLocalizedText = Readonly<Record<ScenarioLocale, string>>;

export type ScenarioJsonValue =
  | null
  | boolean
  | number
  | string
  | readonly ScenarioJsonValue[]
  | { readonly [key: string]: ScenarioJsonValue };

export interface ScenarioSpanSpec {
  readonly md?: ScenarioSpan;
  readonly lg?: ScenarioSpan;
}

export interface ScenarioNodeBase {
  readonly id: string;
  readonly span?: ScenarioSpanSpec;
}

export interface ScenarioRelationships {
  readonly labelledBy?: NonEmpty<string>;
  readonly describedBy?: NonEmpty<string>;
}

export interface ScenarioSectionNode extends ScenarioNodeBase {
  readonly kind: 'section';
  readonly title: ScenarioLocalizedText;
  readonly description?: ScenarioLocalizedText;
  readonly children: NonEmpty<ScenarioNode>;
}

export interface ScenarioHeadingNode extends ScenarioNodeBase {
  readonly kind: 'heading';
  readonly text: ScenarioLocalizedText;
}

export interface ScenarioTextNode extends ScenarioNodeBase {
  readonly kind: 'text';
  readonly as: 'p' | 'span' | 'strong' | 'small';
  readonly text: ScenarioLocalizedText;
}

export interface ScenarioStackNode extends ScenarioNodeBase {
  readonly kind: 'stack';
  readonly gap: ScenarioGap;
  readonly align?: ScenarioAlign;
  readonly children: NonEmpty<ScenarioNode>;
}

export interface ScenarioRowNode extends ScenarioNodeBase {
  readonly kind: 'row';
  readonly gap: ScenarioGap;
  readonly align?: ScenarioAlign;
  readonly justify?: ScenarioJustify;
  readonly children: NonEmpty<ScenarioNode>;
}

export interface ScenarioGridNode extends ScenarioNodeBase {
  readonly kind: 'grid';
  readonly gap: ScenarioGap;
  readonly children: NonEmpty<ScenarioNode>;
}

export interface ScenarioSlotNode {
  readonly kind: 'slot';
  readonly id: string;
  readonly name: string;
  readonly children: NonEmpty<ScenarioNode>;
}

export interface ScenarioComponentNode extends ScenarioNodeBase {
  readonly kind: 'component';
  readonly componentKey: string;
  readonly props?: Readonly<Record<string, ScenarioJsonValue>>;
  readonly localizedProps?: Readonly<Record<string, ScenarioLocalizedText>>;
  readonly relationships?: ScenarioRelationships;
  readonly slots?: readonly ScenarioSlotNode[];
}

export type ScenarioNode =
  | ScenarioSectionNode
  | ScenarioHeadingNode
  | ScenarioTextNode
  | ScenarioStackNode
  | ScenarioRowNode
  | ScenarioGridNode
  | ScenarioComponentNode;

export interface ScenarioDefinition {
  readonly schemaVersion: 1;
  readonly key: string;
  readonly name: string;
  readonly description: string;
  readonly category: string;
  readonly tags: readonly string[];
  readonly root: ScenarioSectionNode;
}

export type ScenarioDiagnosticCode =
  | 'SCHEMA_VERSION'
  | 'UNKNOWN_FIELD'
  | 'INVALID_VALUE'
  | 'DEPTH_LIMIT'
  | 'NODE_LIMIT'
  | 'INVALID_NESTING'
  | 'UNKNOWN_SCENARIO'
  | 'MANIFEST_UNAVAILABLE'
  | 'DUPLICATE_ID'
  | 'PHYSICAL_ID_COLLISION'
  | 'INVALID_IDREF'
  | 'UNKNOWN_COMPONENT'
  | 'UNAVAILABLE_RUNTIME'
  | 'INVALID_RUNTIME_BINDING'
  | 'UNKNOWN_PROP'
  | 'INVALID_PROP'
  | 'MANAGED_LOCALE_PROP'
  | 'UNSAFE_URL'
  | 'MISSING_PROFILE'
  | 'INVALID_PROFILE'
  | 'UNKNOWN_SLOT'
  | 'DUPLICATE_SLOT'
  | 'ACCESSIBLE_NAME'
  | 'INTERACTIVE_DESCENDANT'
  | 'HEADING_OVERFLOW';

export interface ScenarioDiagnostic {
  readonly severity: 'error' | 'warning';
  readonly code: ScenarioDiagnosticCode;
  readonly path: string;
  readonly nodeId?: string;
  readonly componentKey?: string;
  readonly message: string;
}

declare const parsedScenarioBrand: unique symbol;

export type ParsedScenarioDefinition = ScenarioDefinition & {
  readonly [parsedScenarioBrand]: true;
};

export type ScenarioParseResult =
  | {
      readonly status: 'parsed';
      readonly definition: ParsedScenarioDefinition;
    }
  | {
      readonly status: 'blocked';
      readonly diagnostics: NonEmpty<ScenarioDiagnostic>;
    };
