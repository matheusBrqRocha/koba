# Koba Declarative Scenario Foundation — Design

**Date:** 2026-07-31
**Status:** approved under the user's explicit autonomous-delivery mandate
**Scope:** roadmap items 25 (`/scenarios/:key`) and 27 (declarative scenario schema), both P0

## 1. Outcome

Koba will gain a Koba-owned catalog of integration scenarios. One immutable scenario
definition will be parsed once and compiled once per runtime, then mounted by exactly one
real consumer at a time: Web Component, React wrapper, or Angular wrapper.

The canonical detail URL is:

```text
/scenarios/:key?runtime=wc|react|angular
```

The route enables reproducible validation of composition, wrapper integration, slots,
environment propagation, events, focus, responsive behavior, and missing artifacts. It does not document component
APIs, expose Controls, render a variants gallery, edit stories, or replace Storybook.

## 2. Evidence and constraints

- The sample web contains nine hand-written compositions and 27 distinct component tags
  across those compositions.
- Most of those tags do not exist in the local DS artifact currently loaded by Koba.
- The current artifact exposes `button`, `button-icon`, `card`, and `loading` in WC,
  React, and Angular.
- Koba already owns normalized component metadata, environment state, URL coordination,
  real viewport frames, event normalization, and native runtime resolution.
- Existing routes understand only components. Scenario support must be added explicitly to
  navigation, availability, viewport protocol, locale commit, focus, and document title.

The sample is an inventory and migration source, not code to copy. Its global selectors,
anonymous listeners, raw HTML, manual timers, and JavaScript responsive branching are not
accepted as scenario-authoring patterns.

## 3. Alternatives considered

### A. Shared compiler and native adapters — selected

`parseScenario(definition)` validates authoring once;
`compileScenario(parsedDefinition, catalog, runtime)` returns a renderer-neutral plan or
blocking diagnostics for each native binding. WC, React, and Angular adapters only mount
that plan through their native consumer mechanism.

This keeps semantic decisions in one place, prevents partial evidence, and still proves
the real wrappers.

### B. Three independent scenario implementations — rejected

Writing the same scenario in DOM code, TSX, and Angular templates would repeat the sample's
main limitation: drift would be authored rather than detected.

### C. Shell-only Custom Element renderer — rejected

It is simpler, but React and Angular would become visual labels around the WC baseline.
That would produce false wrapper evidence.

## 4. Ownership and module boundaries

### `@koba/contract`

Owns:

- schema v1 types;
- parser and structural validation of unknown input;
- compile diagnostics;
- compiler from definition plus manifest to runtime plan;
- runtime, ready, and event protocol types;
- stable namespace and ID/IDREF resolution;
- pure coverage helpers.

It does not own scenario content or browser rendering.

### Root config

Owns:

- Koba-authored scenario definitions;
- compilation of the scenario catalog after the DS manifest is loaded;
- `/scenarios` catalog and `/scenarios/:key` shell;
- runtime selection and URL normalization;
- navigation, status, focus, event inspector, and diagnostics;
- scenario-aware environment and viewport decisions.

Scenario definitions remain separate from `KobaManifest`. They describe Koba validation
content, not metadata distributed by the DS artifact.

### Runtime adapters

WC, React, and Angular each own only:

- mounting the compiled plan with their real runtime binding;
- applying props, slots, locale, and stable IDs;
- forwarding declared events with node identity;
- reconciling environment changes without remounting the tree;
- deterministic cleanup.

The adapters do not parse paths, validate authoring rules, decide layout semantics, or
silently repair blocked plans.

Successful sequential environment updates with the same plan fingerprint reconcile
in-place. A superseded or failed revision that has already invoked component setters is a
safety exception: its tree is treated as contaminated and discarded, then the winning or
last committed request is rebuilt from the verified plan. Logical focus is restored only
while focus ownership remains inside the scenario; focus moved to the shell is never stolen.

## 5. Schema v1

Every definition is immutable and has:

```ts
interface ScenarioDefinition {
  readonly schemaVersion: 1;
  readonly key: string;
  readonly name: string;
  readonly description: string;
  readonly category: string;
  readonly tags: readonly string[];
  readonly root: ScenarioSectionNode;
}
```

Keys and node IDs use `^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$`, which forbids double and trailing
hyphens. The root is always a non-empty `section`.
Node IDs are unique across the complete tree.
Definition `name`, `description`, and `category` must remain non-empty after trim. Tags are
trimmed, non-empty, and unique by locale-independent lowercase comparison.
The parser has `additionalProperties: false` behavior, a maximum depth of 12, and a
maximum of 200 nodes per scenario.

### Closed node vocabulary

- `section`: named content region; renders its visible title at the correct heading level;
- `heading`: explicit heading for content that is not a section title;
- `text`: semantic `p`, `span`, `strong`, or `small` content;
- `stack`: vertical neutral layout;
- `row`: horizontal layout with controlled wrapping and alignment;
- `grid`: Tangerina-aligned 12-column responsive layout;
- `component`: a manifest `componentKey`, JSON-serializable props, relationships, and
  zero or more slot nodes;
- `slot`: named or default ordered children projected as real nodes.

No node accepts raw HTML, JavaScript, callbacks, free CSS classes, inline styles, arbitrary
pixel values, `role`, or `tabIndex`. Props whose names begin with `on` and unsafe URL
schemes are rejected.

The following discriminated union is normative. `NonEmpty<T>` means at least one item;
`ScenarioJsonValue` is JSON-only (`null`, boolean, finite number, string, array, or object).

```ts
type NonEmpty<T> = readonly [T, ...T[]];
type ScenarioGap = 'none' | 'xs' | 'sm' | 'md' | 'lg' | 'xl';
type ScenarioAlign = 'start' | 'center' | 'end' | 'stretch';
type ScenarioJustify = 'start' | 'center' | 'end' | 'between';
type ScenarioSpan = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;
type ScenarioLocalizedText = Readonly<{
  'pt-BR': string;
  'en-US': string;
  es: string;
}>;
type ScenarioJsonValue =
  | null
  | boolean
  | number
  | string
  | readonly ScenarioJsonValue[]
  | { readonly [key: string]: ScenarioJsonValue };

interface ScenarioSpanSpec {
  readonly md?: ScenarioSpan;
  readonly lg?: ScenarioSpan;
}

interface ScenarioNodeBase {
  readonly id: string;
  readonly span?: ScenarioSpanSpec;
}

interface ScenarioRelationships {
  readonly labelledBy?: NonEmpty<string>;
  readonly describedBy?: NonEmpty<string>;
}

interface ScenarioSectionNode extends ScenarioNodeBase {
  readonly kind: 'section';
  readonly title: ScenarioLocalizedText;
  readonly description?: ScenarioLocalizedText;
  readonly children: NonEmpty<ScenarioNode>;
}

interface ScenarioHeadingNode extends ScenarioNodeBase {
  readonly kind: 'heading';
  readonly text: ScenarioLocalizedText;
}

interface ScenarioTextNode extends ScenarioNodeBase {
  readonly kind: 'text';
  readonly as: 'p' | 'span' | 'strong' | 'small';
  readonly text: ScenarioLocalizedText;
}

interface ScenarioStackNode extends ScenarioNodeBase {
  readonly kind: 'stack';
  readonly gap: ScenarioGap;
  readonly align?: ScenarioAlign;
  readonly children: NonEmpty<ScenarioNode>;
}

interface ScenarioRowNode extends ScenarioNodeBase {
  readonly kind: 'row';
  readonly gap: ScenarioGap;
  readonly align?: ScenarioAlign;
  readonly justify?: ScenarioJustify;
  readonly children: NonEmpty<ScenarioNode>;
}

interface ScenarioGridNode extends ScenarioNodeBase {
  readonly kind: 'grid';
  readonly gap: ScenarioGap;
  readonly children: NonEmpty<ScenarioNode>;
}

interface ScenarioSlotNode {
  readonly kind: 'slot';
  readonly id: string;
  readonly name: string;
  readonly children: NonEmpty<ScenarioNode>;
}

interface ScenarioComponentNode extends ScenarioNodeBase {
  readonly kind: 'component';
  readonly componentKey: string;
  readonly props?: Readonly<Record<string, ScenarioJsonValue>>;
  readonly localizedProps?: Readonly<Record<string, ScenarioLocalizedText>>;
  readonly relationships?: ScenarioRelationships;
  readonly slots?: readonly ScenarioSlotNode[];
}

type ScenarioNode =
  | ScenarioSectionNode
  | ScenarioHeadingNode
  | ScenarioTextNode
  | ScenarioStackNode
  | ScenarioRowNode
  | ScenarioGridNode
  | ScenarioComponentNode;
```

`slot` is legal only inside `component.slots`; it is structural and receives no physical
DOM ID. Its logical ID remains globally unique for diagnostics. Slot nodes count toward
both the 200-node and depth-12 limits. Slot names are unique inside one component node; one
slot structure carries all ordered children for that name. `span` is rejected on the root
and is meaningful only for a direct grid child.

Every `pt-BR`, `en-US`, and `es` value in `title`, optional `description`, `heading.text`,
`text.text`, and `localizedProps` must remain non-empty after `trim()`; missing/extra locale
keys are errors. `heading` has no author-supplied level: the compiler always derives it from
section depth. A supplied `level` is an extra-field error and a derived level beyond `h6`
blocks the plan.

Mock data from the broader roadmap item 27 is deliberately excluded from schema v1. The
first foundation uses deterministic literals. A later version can add JSON data binding
together with named interactions, without introducing expressions or callbacks now.

### Layout tokens

Gaps use `none | xs | sm | md | lg | xl`. Alignment and justification use closed enums.
SM is always a flexible single-column flow. The 12-column grid starts at MD; grid children
can declare responsive spans from 1 through 12 for MD and LG only. Adapters derive internal
CSS variables from validated integers; authors cannot inject CSS. A v1 `row` always wraps;
authors cannot disable wrapping and create an avoidable reflow failure. Its children use
`min-width: 0` and controls that no longer fit stack in DOM order. XL inherits LG spans.

Root config owns one global `scenario-layout.css` loaded for every runtime. Adapters emit
only the normative `koba-scenario-node--<kind>` classes and validated data attributes; they
do not ship runtime-specific layout CSS. The mapping is fixed:

| Token | Value |
| --- | ---: |
| `none` | 0 |
| `xs` | 8 px |
| `sm` | 16 px |
| `md` | 24 px |
| `lg` | 32 px |
| `xl` | 40 px |

SM is `<768px`, MD is `768–1023px`, LG is `1024–1439px`, and XL is `>=1440px`.
Grid is one flexible column on SM, then 12 columns with 16 px gutter on MD and 24 px on
LG/XL. Row is flex-wrap in every breakpoint; below 480 px, direct children that cannot fit
take the full row. All scenario layout children have `min-width: 0`. Unsupported CSS custom
properties fall back to span 12 and the mapped gap value rather than changing semantics.

The DOM order is always the visual and tab order. `stack`, `row`, and `grid` create no
landmark, role, accessible name, or tab stop.

### Slots

`slot.children` accepts the same declarative node tree, including nested component nodes.
Adapters create real nodes and assign `slot` to the projected root. `innerHTML` and the
existing string `buildSlotMarkup` path are not used for scenarios.

The slot node itself creates no wrapper and no DOM ID. Every root child of a named slot
receives the same `slot` attribute; default-slot children receive none. Multiple children
keep their declared order. Reconciliation preserves both component hosts and focused
slotted descendants across successful sequential environment changes. The contaminated-tree
exception defined for runtime adapters may replace those physical nodes after a failed or
superseded revision while restoring equivalent logical focus.

This is necessary to preserve component identity, validate ID relationships, exercise
interactive slotted content, and support future sample compositions.

### IDs and accessibility relationships

Every rendered node receives a physical ID derived from:

```text
koba-scenario--<scenarioKey>--<runtime>--<instanceId>--<nodeId>
```

`instanceId` is `primary` in v1 and is already reserved for the future comparison route.
Logical IDs cannot contain `--`, so generated suffixes such as `--title` cannot collide
with another node. The compiler tests node/title IDs as one global physical-ID set.

The schema expresses relationships using logical node IDs. The compiler validates all
targets and resolves only profile-authorized `labelledBy` and `describedBy`
into namespaced physical references. `controls`, `owns`, `activeDescendant`, `list`, and label `for`
are deferred until the schema has native/composite control semantics.

Raw `id`, `for`, `htmlFor`, and IDREF attributes in component props are rejected so authors
cannot bypass namespacing. Each component host also receives `data-koba-scenario-node`.
Detection checks both `ControlSpec.name` and `ControlSpec.attribute`, normalizing case and
hyphen/underscore/camel aliases (for example `aria-labelledby`, `ariaLabelledby`, and
`aria_labelledby`). Only schema relationships may create IDREF attributes.

### Component authoring profiles

The normalized manifest does not describe conditional accessible-name or descendant rules.
Schema v1 therefore requires a Koba-owned `ScenarioComponentProfile` for every component
used by a scenario:

```ts
type ScenarioLeafPropCondition =
  | { readonly kind: 'truthy'; readonly prop: string }
  | { readonly kind: 'non-empty'; readonly prop: string };

type ScenarioPropCondition =
  | ScenarioLeafPropCondition
  | { readonly kind: 'any'; readonly conditions: NonEmpty<ScenarioLeafPropCondition> };

interface ScenarioComponentProfile {
  readonly componentKey: string;
  readonly interactiveWhen: 'always' | 'never' | ScenarioPropCondition;
  readonly nameRule:
    | { readonly kind: 'required'; readonly namePropsByPrecedence: NonEmpty<string>; readonly labelledBySatisfiesName: boolean }
    | { readonly kind: 'conditional'; readonly when: ScenarioPropCondition; readonly namePropsByPrecedence: NonEmpty<string>; readonly labelledBySatisfiesName: boolean }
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
```

Name props are evaluated in declared precedence order. Null or absent values continue to
the next prop. Profile-localized name props are evaluated independently for all three
locales. The first present localized map must have a non-empty value in every locale;
whitespace is a compile error and never falls through to a lower-precedence name. `labelledBy` satisfies a
name rule only when the profile opts in and no name prop is present. Every supplied relationship
must be listed in `allowedRelationships`. `labelledBy` and `describedBy` targets must be
non-empty `heading`, `text`, section title, or section description content; layout, slot,
and component targets are errors.

When a relation targets a section ID, `labelledBy` resolves to its generated title ID and
`describedBy` resolves to its generated description ID; the latter is an error when the
section has no description. Heading/text targets resolve to their own physical node ID.

The foundation profile values are normative:

```ts
const SCENARIO_COMPONENT_PROFILES = {
  button: {
    componentKey: 'button',
    interactiveWhen: 'always',
    nameRule: { kind: 'required', namePropsByPrecedence: ['ariaLabel', 'label'], labelledBySatisfiesName: false },
    allowedRelationships: [],
    urlPropNames: [],
    localizedPropNames: ['ariaLabel', 'label']
  },
  'button-icon': {
    componentKey: 'button-icon',
    interactiveWhen: 'always',
    nameRule: { kind: 'required', namePropsByPrecedence: ['label'], labelledBySatisfiesName: false },
    allowedRelationships: [],
    urlPropNames: [],
    localizedPropNames: ['label', 'notificationLabel'],
    requiredLocalizedProps: [{ prop: 'notificationLabel', when: { kind: 'truthy', prop: 'notification' } }]
  },
  card: {
    componentKey: 'card',
    interactiveWhen: { kind: 'any', conditions: [{ kind: 'truthy', prop: 'clickable' }, { kind: 'non-empty', prop: 'href' }] },
    nameRule: { kind: 'conditional', when: { kind: 'any', conditions: [{ kind: 'truthy', prop: 'clickable' }, { kind: 'non-empty', prop: 'href' }] }, namePropsByPrecedence: ['ariaLabel'], labelledBySatisfiesName: false },
    allowedRelationships: [],
    urlPropNames: ['href'],
    localizedPropNames: ['ariaLabel'],
    forbidInteractiveDescendantsWhen: { kind: 'any', conditions: [{ kind: 'truthy', prop: 'clickable' }, { kind: 'non-empty', prop: 'href' }] }
  },
  loading: {
    componentKey: 'loading',
    interactiveWhen: 'never',
    nameRule: { kind: 'required', namePropsByPrecedence: ['ariaLabel'], labelledBySatisfiesName: false },
    allowedRelationships: [],
    urlPropNames: [],
    localizedPropNames: ['ariaLabel']
  }
} as const satisfies Readonly<Record<string, ScenarioComponentProfile>>;
```

Interactive descendants are detected from their own component profile, never inferred from
events or name rules. Card declares `href` as its only URL-valued prop; the other foundation
profiles declare none.

A missing profile is a compile error, not a heuristic warning. This makes name checks
deterministic and forces future migrated components to declare their integration semantics.
Before a profile can validate a scenario node, it is itself validated against the loaded
artifact. The profile record key, `profile.componentKey`, and loaded catalog component key
must be identical. Every prop named by `namePropsByPrecedence`, `urlPropNames`,
`localizedPropNames`, `requiredLocalizedProps`, or a condition must still exist as a
`ControlSpec`. Localized and name props must accept strings (`text` or string-valued
`select`); URL props must accept strings; `non-empty` conditions require a string-valued
control; and `truthy` conditions require a control kind whose normalized value can be
evaluated without coercing an object. Every required localized prop must also be declared
in `localizedPropNames`. An incompatible or stale profile emits `INVALID_PROFILE` and
blocks the plan, so Koba cannot produce evidence against assumptions that the artifact no
longer satisfies.

## 6. Compilation

```ts
declare const parsedScenarioBrand: unique symbol;
type ParsedScenarioDefinition = ScenarioDefinition & {
  readonly [parsedScenarioBrand]: true;
};

type ScenarioParseResult =
  | { readonly status: 'parsed'; readonly definition: ParsedScenarioDefinition }
  | { readonly status: 'blocked'; readonly diagnostics: NonEmpty<ScenarioDiagnostic> };

parseScenario(definition: unknown): ScenarioParseResult;

compileScenario(
  definition: ParsedScenarioDefinition,
  catalog: readonly NormalizedCatalogComponent[],
  runtime: KobaRuntime
): ScenarioCompileResult
```

`parseScenario` performs structural parsing, metadata/limit/nesting checks, logical ID
collection, and JSON safety once. Schema v1 structural parsing is binary: a successful parse
has no diagnostics, and every parser diagnostic is an error in the blocked result. This is
why only the branded definition crosses the compiler boundary. The parser never returns or
brands the author's object: it projects the closed schema into a new plain-JSON structure,
applies all normalization such as trimming tags, recursively freezes every object/array,
and only then exposes that frozen copy as `ParsedScenarioDefinition` (the brand is
compile-time only). Mutation of the source after parsing and direct mutation attempts on the
parsed value therefore cannot change any runtime compile or definition fingerprint. For each runtime,
`compileScenario` then performs:

1. physical ID and IDREF resolution;
2. component and slot resolution against the normalized manifest;
3. runtime binding availability and runtime/package/kind/required-field compatibility checks;
4. prop name, serializability, safe-URL, and profile-driven accessibility checks;
5. heading hierarchy derivation;
6. immutable render-plan creation.

Component props are normalized in the same deterministic order already used by Koba:
every `ControlSpec.default`, then `component.initialArgs`, then the scenario overrides.
Managed locale and profile-localized defaults are removed from that merged value before
profile validation and plan creation. Locale remains an execution-time environment overlay
through the plan-specific helper described below. The render plan carries exactly the
remaining effective props. A non-empty string means `value.trim().length > 0`.

Before validation, the compiler removes a manifest locale default through
`withoutEnvironmentLocaleProp(component, props)` whenever `environmentLocaleBinding` is
`date-fns-object` or `string-code`. A scenario override for that managed prop is a compile
error rather than a silently ignored value. Unsupported locale-like props remain ordinary
component props. The selected environment locale never enters a plan fingerprint and is
applied only from the global execution environment.

The compiler also removes catalog defaults for every profile `localizedPropName`. Authors
must use `localizedProps` for those names; placing one in raw `props`, using an undeclared
localized name, or omitting a conditionally required localized prop is an error. The plan
carries the complete locale maps separately from raw effective props. At execution, the
adapter selects the current environment locale and assigns that string before applying the
managed component locale. Locale changes update text and props in-place without changing
node identity.

Each effective prop is checked against `ControlSpec`: required values cannot be null or
missing; a complete `localizedProps` map counts as the value of its matching control and
every locale value is checked against that control. Null is accepted only for a non-required
control whose declared type/default allows null; `toggle`, `number`, `text`/`select`, and
`json` otherwise require boolean, finite number, string, and JSON-compatible values
respectively; declared `options` require exact membership. `NaN`, `Infinity`, and
`-Infinity` are always errors. URL policy is applied only to names explicitly listed in the
component authoring profile, never by string heuristics.

Any error blocks the entire plan. Koba never renders a valid prefix and calls the scenario
successful. Diagnostics are stable and structured:

```ts
type ScenarioDiagnosticCode =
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

interface ScenarioDiagnostic {
  readonly severity: 'error' | 'warning';
  readonly code: ScenarioDiagnosticCode;
  readonly path: string;
  readonly nodeId?: string;
  readonly componentKey?: string;
  readonly message: string;
}
```

Diagnostics are sorted by `path`, then `code`, `nodeId ?? ''`,
`componentKey ?? ''`, severity (`error` before `warning`), and finally `message`, all with
Unicode code-point comparison. Tests assert exact ordering independently of traversal.

Profile-declared URL props accept relative paths, fragments, and `http:`, `https:`, `mailto:`, or
`tel:`. `javascript:`, `data:`, `blob:`, `file:`, protocol-relative URLs, control
characters, and ambiguous schemes are errors. Imported Koba assets are resolved to an
allowed relative or HTTPS URL before compilation.

Compile results and plans have one normative shape:

```ts
interface ScenarioPlanNodeBase {
  readonly kind: ScenarioNode['kind'];
  readonly id: string;
  readonly domId: string;
  readonly span?: ScenarioSpanSpec;
}

type ScenarioReadyRuntimeBinding =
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

interface ScenarioPlanEvent {
  readonly event: string;
  readonly reactProp: string;
  readonly bubbles: boolean;
  readonly cancelable: boolean;
  readonly composed: boolean;
}

interface ScenarioPlanComponent {
  readonly key: string;
  readonly tag: string;
  readonly binding: ScenarioReadyRuntimeBinding;
  readonly localeBinding: EnvironmentLocaleBinding;
  readonly events: readonly ScenarioPlanEvent[];
}

declare function withScenarioEnvironmentLocale(
  binding: EnvironmentLocaleBinding,
  props: Readonly<Record<string, ScenarioJsonValue>>,
  locale: KobaLocale
): Readonly<Record<string, unknown>>;

type ScenarioPlanNode =
  | (ScenarioPlanNodeBase & { readonly kind: 'section'; readonly title: ScenarioLocalizedText; readonly description?: ScenarioLocalizedText; readonly headingLevel: 3 | 4 | 5 | 6; readonly children: NonEmpty<ScenarioPlanNode> })
  | (ScenarioPlanNodeBase & { readonly kind: 'heading'; readonly text: ScenarioLocalizedText; readonly headingLevel: 4 | 5 | 6; readonly children?: never })
  | (ScenarioPlanNodeBase & { readonly kind: 'text'; readonly as: ScenarioTextNode['as']; readonly text: ScenarioLocalizedText })
  | (ScenarioPlanNodeBase & { readonly kind: 'stack'; readonly gap: ScenarioGap; readonly align?: ScenarioAlign; readonly children: NonEmpty<ScenarioPlanNode> })
  | (ScenarioPlanNodeBase & { readonly kind: 'row'; readonly gap: ScenarioGap; readonly align?: ScenarioAlign; readonly justify?: ScenarioJustify; readonly children: NonEmpty<ScenarioPlanNode> })
  | (ScenarioPlanNodeBase & { readonly kind: 'grid'; readonly gap: ScenarioGap; readonly children: NonEmpty<ScenarioPlanNode> })
  | (ScenarioPlanNodeBase & { readonly kind: 'component'; readonly component: ScenarioPlanComponent; readonly props: Readonly<Record<string, ScenarioJsonValue>>; readonly localizedProps: Readonly<Record<string, ScenarioLocalizedText>>; readonly attributes: Readonly<Partial<Record<'aria-labelledby' | 'aria-describedby', string>>>; readonly slots: readonly ScenarioPlanSlot[] });

interface ScenarioPlanSlot {
  readonly kind: 'slot';
  readonly id: string;
  readonly name: string;
  readonly children: NonEmpty<ScenarioPlanNode>;
}

interface ScenarioRenderPlan {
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

type ScenarioCompileResult =
  | { readonly status: 'ready'; readonly plan: ScenarioRenderPlan; readonly diagnostics: readonly ScenarioDiagnostic[] }
  | { readonly status: 'blocked'; readonly diagnostics: NonEmpty<ScenarioDiagnostic> };
```

The source definition is parsed once. It is then compiled once per runtime because native
bindings and availability differ. Plans contain only plain JSON data: optional fields and
attributes are omitted rather than stored as `undefined`, and event flags are normalized to
explicit booleans. After assigning the fingerprint, the compiler recursively freezes every
object and array; every cached plan is that deep-frozen value, never a mutable pre-freeze
reference. Plans may be cached only by the
canonical tuple `{ compilerVersion, profileVersion, profileFingerprint,
definitionFingerprint, manifestProjectionFingerprint, runtime }`. Compiler and profile
versions are explicit v1 constants; the manifest projection includes artifact identity and
all metadata for components referenced by the definition.

Definition, plan, and environment fingerprints use Koba's exact
canonical JSON algorithm: recursively sort object keys lexicographically, preserve array
order, encode only finite JSON values with no whitespace, and compare the resulting string
byte-for-byte. No implementation-specific hash or insertion order can accept stale evidence.

Plan fingerprint input is the complete ready plan projection except its own `fingerprint`
field. The projection includes schema/compiler/profile versions, runtime, scenario key,
counts, normalized root with the resolved available runtime binding/locale binding/event
projection, and sorted warnings. A ready plan never contains the optional runtime map or
mutable/full catalog entry. The fingerprint is computed once from that projection and then
assigned, so it is never self-referential.

Before creating that projection, the compiler validates the binding as the closed union
above and requires every `name`, `selector`, and `collectionExport` present in its variant
to remain non-empty after trim. The binding `runtime` must equal the plan runtime. WC
`name`/`selector` must equal the normalized component tag; React `name` must equal its
normalized React export; Angular must provide its generated directive name, selector, and
collection export (`DIRECTIVES` for the v1 artifact). A missing runtime remains
`UNAVAILABLE_RUNTIME`; an available but structurally or semantically incompatible binding
is `INVALID_RUNTIME_BINDING`. Neither can produce a ready plan.

The contract implementation adds `withScenarioEnvironmentLocale`. For
`date-fns-object` it assigns `resolveDateFnsLocale(locale)`, for `string-code` it assigns the
locale code, and for `unsupported` it returns the raw props unchanged. Existing
`withEnvironmentLocale(component, props, locale)` delegates through
`environmentLocaleBinding(component)` to the same helper, so adapters consume only the
closed plan and never re-query or cast the catalog.

Runtime-specific compiler diagnostics use the one normative sort. A ready result's
`diagnostics` and `plan.warnings` are the same sorted warning sequence, which is included in
the plan fingerprint. Any parser or compiler error blocks the result and produces no partial
plan. Warnings may be displayed, but only an error blocks execution. The root config
compiles all definitions for all three runtimes after fetching the manifest and passes the
resulting catalog to the applications.

## 7. Native adapter behavior

### WC

Requires a `custom-element` binding whose package/name match the WC artifact and
`component.tag`, creates that actual custom element, assigns properties rather than
stringifying them, appends real slot nodes, and listens to the projected declared events.

### React

Requires a `named-export` binding, resolves `component.binding.name` from
`component.binding.packageName` (`@gol-smiles/tangerina-react` in v1), and creates keyed
React elements. Slot nodes are React children; named projected roots receive the `slot`
prop.

### Angular

Requires a `directive` binding and validates `component.binding.name` against the stable
generated-name convention derived from `component.binding.selector` (`tgr-button` becomes
`TgrButton`). It resolves the physical directive from
`component.binding.collectionExport` (`DIRECTIVES` in v1) by public Angular selector
metadata, never by minifiable `Function.name`. It uses Angular `createComponent` with the
application environment injector and stable host elements, sets inputs through
`ComponentRef.setInput`, attaches output subscriptions, and projects real child nodes.
Views are attached and detached explicitly.

Using `document.createElement()` for Angular DS hosts without a generated Angular
`ComponentRef` is forbidden because it would only test WC.

### Reconciliation

Each adapter keys nodes by `node.id`. Brand and theme update the surrounding context;
locale updates each DS host; grid updates only the canvas overlay. These changes do not
recreate focused nodes. Changing the selected runtime disposes the old adapter before
mounting the new one.

### Execution correlation

Every route, runtime, or environment revision receives an exact execution context. Top-level
navigation uses a page session plus a local monotonic ledger; an embedded viewport uses the
existing frame session and snapshot revision.

```ts
interface ScenarioExecutionContext {
  readonly sessionId: string;
  readonly revision: number;
  readonly scenarioKey: string;
  readonly runtime: KobaRuntime;
  readonly environmentFingerprint: string;
}

interface ScenarioReadyDetail extends ScenarioExecutionContext {
  readonly planFingerprint: string;
}

interface ScenarioExecutionRequestDetail extends ScenarioExecutionContext {
  readonly planFingerprint: string;
  readonly plan: ScenarioRenderPlan;
  readonly environment: Readonly<EnvironmentState>;
}

interface ScenarioRuntimeCustomProps {
  readonly scenarioExecution: ScenarioExecutionRequestDetail;
}

type ScenarioRuntimeErrorCode =
  | 'RENDERER_FAILURE'
  | 'INVALID_EXECUTION_REQUEST'
  | 'ENVIRONMENT_UPDATE_FAILURE';

interface ScenarioRuntimeError {
  readonly code: ScenarioRuntimeErrorCode;
  readonly message: string;
}

type ScenarioSettledDetail =
  | (ScenarioExecutionContext & {
      readonly status: 'ready';
      readonly planFingerprint: string;
      readonly diagnostics: readonly ScenarioDiagnostic[];
    })
  | (ScenarioExecutionContext & {
      readonly status: 'blocked';
      readonly diagnostics: NonEmpty<ScenarioDiagnostic>;
    })
  | (ScenarioExecutionContext & {
      readonly status: 'error';
      readonly planFingerprint: string;
      readonly diagnostics: readonly ScenarioDiagnostic[];
      readonly error: ScenarioRuntimeError;
    });
```

On initial Single-SPA mount, root config passes `ScenarioRuntimeCustomProps` with the
complete normalized environment, immutable plan, context, and fingerprint. For an in-place
environment update it publishes `koba:scenario-execution-request` with the exact same
`ScenarioExecutionRequestDetail` shape. The detail is rejected unless its runtime/scenario
match the active application, its `planFingerprint` equals `plan.fingerprint`, and its
`environmentFingerprint` equals the canonical fingerprint of `environment`.

Before any DOM mutation, the adapter validates the complete request's closed shape and JSON
safety and creates its own plain deep copies of context, plan, and normalized environment.
It recalculates the canonical plan projection with the fingerprint field excluded and the
environment fingerprint from those copies, requiring both to equal the declared fields. It
also requires supported schema/compiler/profile versions and exact scenario/runtime
agreement with the context. Only that verified request copy is recursively frozen and
retained by the adapter; it never retains any object/array from the event or custom props,
including `environment.runtimes`. A failed check performs no tree mutation and emits correlated `settled:error`
with the active requested fingerprint and `INVALID_EXECUTION_REQUEST`; root config ignores
it unless that fingerprint is the one it requested. Mutating the sender's plan or
environment after dispatch therefore cannot change rendered evidence. An adapter
emits `koba:scenario-ready` only after an executable tree is committed, then emits one
`koba:scenario-settled` with `ready`. Renderer failure emits only `settled:error` with the
current plan fingerprint and a typed, user-safe error; stacks, thrown values, and raw DOM
content never enter `message`.

Initial mount emits the correlated ready/settled pair. An in-place environment revision
updates existing nodes and emits only `settled:ready` for the new revision, so it cannot
retrigger route focus or a second readiness announcement.

A blocked parse/compile result never mounts an adapter. The shell renders diagnostics and
emits `settled:blocked` itself and, by type, cannot attach a plan fingerprint. An unknown
scenario detail is the same shell-owned terminal protocol state: it emits one
`UNKNOWN_SCENARIO` error diagnostic with `path: 'route.scenarioKey'`, no node/component ID,
and a correlated `settled:blocked`, allowing a parent frame to ACK and focus its `h1`
instead of timing out. A known detail whose artifact manifest could not be loaded emits
`MANIFEST_UNAVAILABLE` at `catalog.manifest` as a distinct shell-owned terminal, mounts no
adapter, and never falls back to a stale local manifest. Both ready and error settlements
require the active requested plan fingerprint: ready and renderer errors refer to the
verified plan, while `INVALID_EXECUTION_REQUEST` refers to the expected ledger fingerprint
without claiming a tree was executed. Late events whose session, revision, scenario,
runtime, environment fingerprint, or plan fingerprint do not match the active execution
are ignored. Dispose cancels pending work and watchdogs.

## 8. Route, runtime selection, and URL

`/scenarios` shows the Koba scenario catalog. `/scenarios/:key` shows one focused execution.

`runtime=wc` is the deterministic default. The local runtime selector is a labelled native
`select` with label **Runtime em execução**, at least 48 px high and full-width on SM. A valid but unavailable runtime remains selected and shows its blocking
diagnostic; Koba does not silently claim another runtime. An unknown runtime value is
canonicalized to `wc` and announced once.

Unavailable options are identified in their option text and repeated in the persistent
canvas diagnostic. They are disabled for new selection; a deep link that already requests
one stays canonical and visible instead of falling back. On scenario routes, the global
**Runtimes na comparação** fieldset is hidden and inert because it does not participate.
`env.runtimes` is ignored for scenario execution. The local `runtime` query is the single
source of truth and the locale/frame handshake waits exactly that runtime when its plan is
ready.

In fluid mode the select writes the canonical top-level query directly. In embedded mode it
never mutates or executes a runtime query locally. It posts a trusted
`scenario-runtime-request` frame message carrying `scenarioKey` and the requested
`KobaRuntime` under the current frame session/revision. The parent accepts it only when the
message belongs to the current `/scenarios/:key` route and ledger revision, then pushes a
canonical top-level URL with that runtime, preserves global `env`, advances the route and
snapshot ledgers, and sends a new snapshot with `focusContent: false`. Only that snapshot
updates the child's frame URL and selected adapter. Invalid/stale requests are ignored and
never desynchronize the URLs. Malformed, untrusted, or stale messages are ignored without
surfacing injected data; a well-formed current request that conflicts with the active route
updates the persistent frame status with a generic error.

Parent and child URLs must therefore have the same scenario key/runtime after removing
`kobaFrame`/`kobaSession`. Parent back/forward that changes only runtime sends another
non-focusing snapshot; reload starts from the parent's canonical runtime. A later
locale/theme snapshot is built from that same parent URL and cannot restore an older
runtime. Switching to a different scenario key remains ordinary promoted navigation and
may request content focus after settlement/ACK.

Only the selected runtime application is active. Single-SPA activity is filtered by route
and query; the other two runtimes are not mounted and are not merely hidden.

`env` remains global. `runtime` is route-owned and is removed when navigating outside
`/scenarios`. Reload, back, forward, and shared links preserve both the scenario and the
global environment.

## 9. Shell and layout

The detail page uses:

1. return link and scenario identity;
2. one `h1` with concise validation description;
3. compact operational metadata in a wrapping `dl`: schema version, unique components,
   component instances, runtime, artifact, and readiness;
4. labelled runtime `select`;
5. one named, full-width scenario canvas with an `h2` such as **Execução em React**;
6. persistent execution status or blocking diagnostics;
7. a non-sticky Event Inspector below the canvas.

The catalog uses Tangerina spans: 12/12 on SM, 6/12 on MD, and 4/12 on LG/XL. Cards expose
name, summary, category, components used, and runtime coverage without becoming a variants
gallery. The operational metadata uses wrapping flex layout and never truncates keys or status. The
page does not repeat global brand, theme, locale, viewport, grid, or source controls.

Each catalog card is one native anchor to its canonical
`/scenarios/:key?runtime=wc` URL, with an accessible name containing the scenario name,
visible focus in default/forced colors, at least a 48 px target, and no nested interactive
element. `div` plus click/keypress emulation is forbidden. Tab and Enter use native anchor
behavior and the existing SPA navigation interception.

The runtime select is full-width only on SM. From MD onward its field occupies at most four
grid columns and 360 px, while metadata wraps beside or above it.

The canvas keeps a stable minimum height during first mount and runtime switches. While a
renderer is pending it exposes `aria-busy="true"` and text such as **Carregando cenário em
React…** without inserting an
animated skeleton. Scenario pages override the current 1080 px shell width. The outer page is at most 1440 px,
with 40 px horizontal padding at MD/LG and 24 px at SM, leaving a maximum 1360 px content
canvas. The scenario grid uses 16 px MD gutters and 24 px LG gutters. All grid children use
`min-width: 0`; keys and diagnostics wrap safely. At 390 px there is no document-level
horizontal overflow.

No sidebar is sticky. The future comparison route owns multi-pane layout.

The canvas is a stable `<section aria-labelledby="koba-scenario-canvas-title">` whose `h2`
has `id="koba-scenario-canvas-title"` and `tabindex="-1"`. Mounting, ready, blocked, error,
and retry reuse that same section and heading. `aria-busy` is removed or set to `false` in
every settled state. One `<p id="koba-scenario-status" role="status" aria-live="polite"
aria-atomic="true">` is an immediate sibling of the canvas, never its descendant or the
descendant of any other `aria-busy` subtree. It reports loading and settlement; ready and
environment commit never create two Koba-shell announcements. Live regions owned by a DS
component inside the canvas remain observable artifact behavior: Koba neither disables nor
restyles them, and evidence records their output separately from shell announcements.

That scenario status changes only for initial mount, runtime switch, retry, or renderer
failure. An environment-only `settled:ready` is protocol evidence and does not mutate the
scenario live region; the global environment controller owns locale/theme announcements.
Environment failures are also announced once by that controller while the scenario status
remains unchanged.

## 10. Focus, announcements, and events

The shell renders the route heading immediately. For explicit link navigation or initial
load, focus occurs after the current execution settles or a two-second watchdog expires.
Settlement and watchdog share a per-revision first-wins latch. Whichever resolves focus
intent first closes the latch; a late settle can update status but never refocus.

That latch is used only by the top-level fluid route. When the initial frame snapshot marks
a scenario as embedded, the child disables its initial route-focus latch and watchdog. The
parent viewport controller is the sole owner of a snapshot-revision focus latch: it waits
for the matching child settlement and resulting ACK, then focuses the same-origin inner
`h1` only if no later user interaction occurred and focus is still at the captured parent
origin/body/main/frame. A two-second parent transport timeout focuses the titled iframe
element and announces the failure; it never focuses the inner `h1` before ACK. Environment
ACKs do not reopen this latch, and a runtime switch initiated inside the frame remains
focused on the child select: the parent owns URL/snapshot coordination but sends
`focusContent: false`, and the child performs no focus restoration beyond retaining that
connected select.

The focus target is applied only if there has been no keyboard/pointer interaction and
focus is still `body`, `main`, the captured navigation-origin element, or a removed origin.
The click/Enter that starts link navigation or retry is captured as that revision's origin
before the latch opens and does not cancel its own focus intent; only subsequent interaction
does. This rule is identical for pointer and keyboard activation.
Runtime switch preserves the select. Popstate preserves a connected focused element; if the
old runtime removes it, fallback is the runtime select, then page `h1`, then canvas `h2`.
Successful retry focuses the stable canvas `h2`; blocked/error on a switch still preserves
the select. Retry always advances the execution revision. All focus work is cancelled by a
newer revision or dispose.

The shell owns the only page `h1`, and the canvas owns `h2`. A top-level schema `section`
therefore starts at `h3`; nested sections increment one level up to `h6`. Explicit
`heading` nodes receive the next derived level automatically. The compiler carries this
base level so all adapters produce the same hierarchy.

Every declarative section maps exactly to
`<section id="<nodeDomId>" aria-labelledby="<nodeDomId>--title">` followed by its visible
heading. An optional description uses `<nodeDomId>--description`. No explicit
`role="region"` is added. Layout and slot nodes do not change heading
depth. A tree that would exceed `h6` is blocked; levels are never clamped. Not-found and
error states update the existing page `h1` instead of inserting a second one.

The scenario root is not live. Component events are not announced automatically.

Adapters forward declared events as:

```ts
interface ScenarioEventDetail extends ScenarioExecutionContext {
  readonly planFingerprint: string;
  readonly nodeId: string;
  readonly componentKey: string;
  readonly event: string;
  readonly detail: unknown;
}
```

For bubbling/composed events from nested scenario components, the adapter inspects
`event.composedPath()` and assigns the event to the first element carrying
`data-koba-scenario-node`. Only that matching node handler may forward it, and a per-mount
`WeakSet<Event>` marks the original DOM event as consumed. A button `tgrClick` bubbling
through a card is therefore recorded once for the button, never again for the card. React
and Angular output adapters must preserve and inspect the original `CustomEvent` rather
than manufacture an uncorrelated event.

The shell creates a scenario-specific inspector and reuses only Koba's bounded
`formatEventDetail`; it does not reuse the current runtime inspector views because they have
live streams. The inspector is a non-sticky disclosure below the canvas whose summary
contains the event count. Its stream and ancestors have no `aria-live` or `role="status"`;
the DS component remains responsible for interaction announcements. Clearing events moves
focus from the disappearing clear button to its persistent, visible `tabindex="-1"`
inspector heading. Switching runtime clears
the stream after disposing old listeners while focus remains on the runtime select.

The inspector records only events whose complete execution context and plan fingerprint
match the active ledger. Events queued by an old runtime, retry, or environment revision are
discarded even when scenario key and runtime happen to match again.

Inspector nodes are built with DOM APIs and payloads are assigned through `textContent`.
Neither event names nor formatted details ever enter `innerHTML`. A payload such as
`<button autofocus id="injected">x</button>` must remain inert text, create no element/ID/
live region, and preserve focus.

The route exposes no keyboard behavior for layout nodes. Enter, Space, arrow keys, Escape,
focus traps, and roving tabindex remain owned by native controls and DS components.

The main header gains a **Cenários** destination immediately after **Comparar**, using
`data-koba-route="scenarios"`. It participates in `aria-current`, the
mobile horizontal navigation, and active-item visibility; entering a scenario never leaves
the active header link outside the scrollable nav viewport.

## 11. Environment and viewport integration

Scenario detail routes become validation detail paths. Fixed viewport presets therefore
frame the complete route in the existing same-origin browsing context.

Component routes keep the existing locale commit handshake. Scenario frames instead await
the exact `koba:scenario-settled` session, revision, environment fingerprint, scenario, and
runtime. A ready plan is settled by its selected adapter; a blocked plan is settled by the
shell without mounting a runtime; a renderer error settles as error. The outer frame ACK is
published only for the current revision, including rapid A→B→A environment changes.

The viewport protocol adds the closed `scenario-runtime-request` message described in
section 8. Its parser requires a canonical non-empty scenario key and exactly
`wc | react | angular`; trusted-event validation still enforces origin, source window,
session, and current revision. Generic `navigate` is not used for an in-frame runtime
switch because it carries route-navigation focus semantics.

In a scenario frame, `#koba-scenario-status` inside the frame owns scenario
loading/settlement announcements. The parent viewport's visual ACK status does not enter a
live region for those transitions; the parent announces only transport timeout/failure when
the inner scenario cannot do so. The parent global environment controller still owns one
locale/theme announcement, while the inner scenario status remains unchanged. Initial
keyboard focus enters the frame's route `h1` only after the matching inner settlement and
outer ACK; switching runtime preserves the select inside the frame. This ownership prevents
the viewport shell and scenario shell from announcing the same transition.

Brand and theme reach the scenario context, grid belongs to the canvas overlay, and locale
reaches every DS host through `withScenarioEnvironmentLocale(planComponent.localeBinding,
props, locale)`. Locale availability aggregates all
component instances: one shared binding is shown directly, mixed bindings show **misto**,
and a blocked/missing plan shows the explicit diagnostic rather than **sem componente**.
The frame title and viewport metadata name the scenario and selected runtime, not a component.

Shell headings, controls, and status remain `pt-BR`. Inside the canvas, the stable scenario
content root receives `lang=<environment.locale>` and every visible/accessible authored
string is selected from `ScenarioLocalizedText`. DS host `lang`, its localized textual props,
and projected child strings therefore agree. A projected child keeps the selected `lang`
even when it crosses a shadow/slot boundary; Portuguese text is never placed under an
`en-US`/`es` host.

Anemoi remains outside this delivery. Scenario verification cannot be sent until its API
has an explicit scenario contract.

## 12. First scenario

The foundation ships one smoke scenario authored only with components present in the
current artifact:

```text
card-action-smoke
└── section: Revisar uma ação
    ├── card
    │   └── default slot
    │       └── stack
    │           ├── heading
    │           ├── text
    │           └── row
    │               ├── primary button
    │               └── secondary button
    └── section: Componente em validação
        └── loading with an accessible label
```

The card is not interactive, so interactive controls inside its slot are valid. This
fixture proves nested slots, repeated component keys with unique identities, events,
heading order, layout, and the three native adapters.

Its normative accessible result is `h1` shell → `h2` canvas → `h3` root section → `h4`
content heading. Both buttons and loading have verified accessible names, the card is
non-interactive in all runtimes, and the tab order is equivalent. No nested-interactive
violation is accepted.

The loading component sits under the visible **Componente em validação** subsection and is
styled as scenario content. It is never placed in or labelled as Koba's operational loading
status, so QA cannot mistake the permanent fixture for a pending renderer.

The fixture supplies complete localized maps for section/content headings, body copy,
**Continuar / Continue / Continuar**, **Voltar / Back / Volver**, the validation subsection,
and the loading accessible label. Compiler tests assert all three keys; E2E checks rendered
language and accessible names in `pt-BR`, `en-US`, and `es` for every runtime. Because
`tgr-loading` owns a DS `role="status"`, its locale-change announcement is recorded as
artifact evidence and is not counted as a duplicate Koba-shell announcement.

It is not presented as one of the migrated sample compositions. The nine sample
compositions remain separately tracked migration work.

## 13. Error states

- unknown scenario: explicit `h1`, requested key, and return link;
- empty scenario catalog: informative empty state;
- invalid schema: no runtime tree, ordered diagnostics by path;
- missing component or runtime binding: complete plan blocked;
- renderer exception: shell and runtime selector remain usable with a retry action;
- failed retry: the scenario status owns the single live announcement; a persistent static
  error panel shows the sanitized message with a visible heading but has no `role="alert"`,
  `role="status"`, or `aria-live`, and focus remains on the connected retry button;
- successful retry: focus moves from the removed retry button to the stable
  `#koba-scenario-canvas-title` `h2`;
- environment update failure: previous visible tree remains and status explains uncertainty.

Mounting and runtime-switch transitions preserve the canvas height and selector, set
`aria-busy="true"`, and end busy state on ready, blocked, or error.

No error state redirects silently or substitutes a different scenario/runtime.

## 14. Verification

### Contract

- accept depth 12 and exactly 200 nodes; reject depth 13 and 201 nodes, with root depth 1;
- accept every normative node kind, multiple default/named slot children, and valid MD/LG
  spans;
- reject extra fields, unknown kinds, invalid versions, empty trees, invalid IDs, duplicate
  logical/physical/title IDs, missing or non-textual IDREF targets, empty text, duplicate
  slot names, misplaced slots/spans, heading overflow, unsafe URLs, `on*` props, functions,
  `NaN`/infinities, non-JSON values, required/type/option-invalid props, unknown
  props/components/slots, missing profiles, and profile-defined name/descendant failures;
- prove active card plus button descendant is blocked, while inactive card plus the same
  named button is ready;
- prove `ariaLabel: '   '` does not fall through to a valid `label`, effective plan props are
  the validated values, and raw IDREF aliases through prop names/attributes are blocked;
- reject localized maps with a missing, extra, or whitespace-only locale value; reject a
  localized profile prop supplied through raw `props`; and enforce conditional localized
  requirements such as notification text only when the notification is enabled;
- prove exact effective-prop precedence `ControlSpec.default` → `initialArgs` → scenario
  override, followed by managed-locale/localized-default removal, including distinct values
  at every layer;
- reject stale profiles whose name, localized, URL, required-localized, or condition props
  are missing or type-incompatible with the loaded artifact, and reject any mismatch among
  profile record key, `profile.componentKey`, and catalog component key;
- call `parseScenario` once and compile its branded result for three runtimes; unknown input
  cannot call the compiler directly;
- mutate the author input after parsing and attempt direct nested mutation of the parsed
  result; the deep-frozen plain copy, three runtime compilations, and definition fingerprint
  remain unchanged;
- prove a successful parse exposes no diagnostics and a parser failure cannot produce a
  branded definition; compiler warnings remain identical in the ready result and
  `plan.warnings` and participate in the deterministic plan fingerprint;
- assert exact diagnostic code/order and cache separation by compiler/profile/definition/
  manifest/runtime fingerprints; plan fingerprint excludes its own field;
- strip managed locale defaults and reject managed locale overrides while keeping an
  unsupported locale-like prop as ordinary component input;
- apply date-fns-object, string-code, and unsupported plan locale bindings through
  `withScenarioEnvironmentLocale`, and prove the existing catalog-based helper delegates to
  the identical projection;
- parse one source and compile three runtime-specific plans with identical semantic nodes,
  resolved `available: true` native binding/event/locale projections, namespaced IDs,
  deterministic diagnostics, and stable fingerprints; unavailable bindings block instead
  of leaking an optional catalog runtime into a ready plan;
- prove every ready plan branch is frozen, absent relationship attributes are truly omitted,
  event flags are explicit booleans, and a JSON round-trip preserves the canonical
  fingerprint projection without `undefined`;
- reject every mismatched available binding combination: wrong runtime/package/kind,
  empty or absent required name/selector/collection export, WC tag mismatch, React export
  mismatch, and Angular directive metadata mismatch;
- prove a blocked result contains no partial plan.

### Runtime unit tests

- WC custom elements, React package exports, and Angular `DIRECTIVES`/`ComponentRef` are
  selected from the plan's resolved binding and asserted independently; a raw Custom
  Element cannot satisfy React or Angular tests;
- order, props, namespaced IDs/IDREFs, and multiple real default/named slot children without
  artificial wrappers;
- a slotted button is focusable exactly once and its logical/physical identity survives
  locale and theme updates;
- event source identity and no duplicated listeners after disposal/remount;
- a nested button `tgrClick` is attributed once to the button by composed path and is not
  counted by its card ancestor in WC, React, or Angular;
- focused host and focused slotted-child identity preserved across locale/theme updates;
- validate initial custom props and every in-place execution request against concrete
  environment/context/plan fingerprints before mutating a node; direct mutation of a
  compiled plan is prevented by recursive freeze, a tampered clone with the old fingerprint
  is rejected, and sender mutation of plan, environment, or `runtimes` after dispatch cannot
  affect the adapter-owned deep-frozen request copy;
- ready/error settlements always carry the current plan fingerprint, blocked settlement
  never does, and renderer errors expose only a typed code plus sanitized message;
- one correlated ready/settled pair per successful mount; no late events after dispose;
- event details carry the complete execution ledger and a late event from a discarded
  mount/retry/environment revision is ignored.

### Shell and E2E

- catalog, detail, not-found, invalid, unavailable, and retry states;
- an unknown scenario detail emits exactly one correlated `UNKNOWN_SCENARIO`
  `settled:blocked` without plan fingerprint or runtime mount in fluid and fixed modes; the
  fixed parent ACKs and focuses the inner not-found `h1` without a transport timeout;
- a manifest fetch failure emits exactly one correlated `MANIFEST_UNAVAILABLE`
  `settled:blocked`, renders a distinct unavailable screen, and mounts no runtime;
- every catalog card is reached once by Tab, activates with native Enter behavior, retains a
  visible focus indicator in forced colors, and has a target of at least 48 by 48 CSS px;
- every retry control is a native button with a target of at least 48 by 48 CSS px and a
  visible keyboard focus indicator in default and forced colors;
- blocked/error paths produce no success announcement and no runtime commit;
- SPA navigation, title, `aria-current`, header visibility, reload, back/forward, invalid
  runtime canonicalization, environment preservation, and route-owned query cleanup;
- embedded runtime selection changes the parent URL first, advances its ledger, applies only
  from the resulting `focusContent: false` snapshot, and leaves equal parent/child
  scenario/runtime queries; back, forward, reload, and a following locale/theme snapshot
  preserve that runtime without refocusing the frame or select;
- `getMountedApps()` proves exactly one scenario runtime for each `runtime=wc|react|angular`
  and proves the old runtime is unmounted before the new one settles;
- rapid WC→React→WC and environment A→B→A changes ignore stale ready/settled/ACK events;
- brand/theme context, locale hosts, grid canvas, and fixed viewport reach the selected
  adapter without remounting focused nodes;
- initial link navigation, watchdog, popstate, runtime switch, blocked switch, and retry
  by pointer/keyboard each satisfy their explicit focus intent and first-wins latch;
- event stream identifies the node, does not duplicate, contains no live ancestor, and
  returns focus to its persistent heading after clear; hostile HTML-like payload remains
  text and creates no focusable element;
- DOM order, heading levels, unique IDs, every IDREF token, accessible names/states, and tab
  sequence are compared as a normalized accessibility tree across runtimes;
- the WC/React/Angular × `pt-BR`/`en-US`/`es` matrix runs in both fluid and fixed-frame
  modes and verifies the scenario content-root `lang`, every DS host `lang`,
  projected/slotted visible strings, and localized accessible names; in fixed mode every
  case waits for the matching snapshot settlement/ACK and proves equal parent/child
  environment fingerprints. Switching among all three locales updates in place while
  preserving focused host/slotted-child identity, with no string left under the
  wrong-language host;
- the scenario status remains a canvas sibling outside every busy subtree, stays atomic, and
  mutates exactly once for each user-visible loading/settlement transition even while the
  canvas is `aria-busy="true"`; renderer and retry failures create one status mutation while
  their persistent error panels remain non-live;
- axe A/AA covers WC, React, Angular, not-found, invalid, unavailable, and retry failure;
- a fixed preset runs axe explicitly inside the same-origin iframe as well as in the parent;
- in that preset, the child initial focus/watchdog is disabled, the parent frame `h1`
  receives focus only after matching settlement/ACK, timeout focuses the iframe rather than
  premature inner content, runtime switch preserves the inner select, normalized
  headings/tab order match fluid mode, and the parent viewport status plus inner scenario
  status follow their non-duplicating ownership;
- reflow at 390 px and 320 CSS px (400% equivalent from 1280 px), plus a separate 200% text
  zoom check, without document overflow;
- 24 px SM and 40 px MD/LG page margins, 1360 px maximum content;
- shared gap values, SM/MD/LG spans, gutters, row stacking, and select width match the
  normative CSS in all three runtimes;
- the grid overlay stays `aria-hidden`, has no focusables, uses `pointer-events: none`, and
  does not cover focus indicators or dialogs;
- reduced motion removes only Koba-owned canvas/status transitions and loading chrome;
  Koba never overrides a component shadow tree, and any DS animation that remains is
  recorded as artifact evidence. Forced colors preserve shell controls, focus, status, and
  diagnostics while also exposing the component's native behavior;
- a short VoiceOver spot-check covers landmark order, one loading/settlement announcement,
  runtime switch, retry focus by keyboard, no duplicate Koba-owned locale announcement,
  pronunciation under selected `pt-BR`, `en-US`, and `es`, frame focus/status ownership, and
  scenario controls. DS-owned live-region behavior is noted separately; results are recorded
  with the automated evidence;
- locale/theme environment-only settlements cause zero mutations in the scenario live
  region and exactly one Koba-owned announcement from the global environment controller;
  DS-owned live regions remain observable and are reported separately;
- root config, WC, React, and Angular production builds pass.

### Delivery gate

The feature is not complete until the full Vitest suite, full Playwright/axe suite, three
scenario runtimes, fixed-frame scenario, four builds, `git diff --check`, layout review,
accessibility review, and independent agnostic review pass without P0/P1. `how-to-use`,
README, and the Obsidian delivery note must describe operation, limits, and evidence. No
production environment, push, or direct `main` change is part of the gate.

## 15. Explicit non-goals

- migrating all nine sample compositions;
- `/compare/scenarios/:key`;
- interaction/state-machine authoring;
- manual or hybrid scenario implementations;
- arbitrary mock servers or remote data;
- visual editor, JSON editor, code examples, API tables, stories, or Controls;
- published scenario certification or Anemoi integration;
- production deployment.

## 16. Follow-up order

1. named interactions and scenario state;
2. migrate empty state, loading, and forms as artifact coverage permits;
3. `/compare/scenarios/:key` with accessible pane namespaces;
4. scenario certification and evidence matrix;
5. remaining sample flows and overlay-heavy compositions.
