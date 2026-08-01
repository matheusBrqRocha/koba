import {
  KOBA_BRANDS,
  KOBA_LOCALES,
  KOBA_RUNTIMES,
  KOBA_THEMES,
  KOBA_VIEWPORTS,
  normalizeEnvironmentState,
  type EnvironmentState
} from '../environmentState';
import type { KobaRuntime } from '../types';
import type {
  ScenarioPlanNode,
  ScenarioRenderPlan
} from './compilerTypes';
import {
  canonicalScenarioJson,
  deepFreezeScenarioValue,
  isScenarioPlainRecord,
  SCENARIO_JSON_PROJECTION_LIMITS,
  projectScenarioJsonWithLimits
} from './json';
import {
  SCENARIO_COMPILER_VERSION,
  SCENARIO_PROFILE_VERSION
} from './profiles';
import {
  isScenarioCustomElementTag,
  isScenarioIdRefAlias,
  isUnsafeScenarioPropName
} from './safety';
import type {
  ScenarioExecutionCompletionResult,
  ScenarioExecutionConstraints,
  ScenarioExecutionContext,
  ScenarioEventDetail,
  ScenarioExecutionLedger,
  ScenarioExecutionRequestDetail,
  ScenarioExecutionSignal,
  ScenarioExecutionStartResult,
  ScenarioExecutionState,
  ScenarioExecutionTransition,
  ScenarioRuntimeError,
  ScenarioRuntimeErrorCode,
  ScenarioSettledDetail,
  VerifiedScenarioExecutionRequestDetail
} from './protocolTypes';
import {
  SCENARIO_V1_LOCALES,
  type ScenarioDiagnostic,
  type ScenarioDiagnosticCode
} from './types';

const SCENARIO_SCHEMA_VERSION = 1;
const MAX_VERIFIED_PLAN_DEPTH = 16;
const MAX_VERIFIED_PLAN_ENTRIES = 400;
const SCENARIO_ID_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const MAX_JSON_STRING_ESCAPE_EXPANSION = 6;
const EXECUTION_FINGERPRINT_COPIES = 2;
const SCENARIO_EXECUTION_JSON_LIMITS = Object.freeze({
  maxDepth: SCENARIO_JSON_PROJECTION_LIMITS.maxDepth + 2,
  maxEntries: SCENARIO_JSON_PROJECTION_LIMITS.maxEntries + 100,
  maxTotalStringLength:
    SCENARIO_JSON_PROJECTION_LIMITS.maxTotalStringLength *
      (1 +
        EXECUTION_FINGERPRINT_COPIES * MAX_JSON_STRING_ESCAPE_EXPANSION) +
    SCENARIO_JSON_PROJECTION_LIMITS.maxEntries * 128 +
    100_000
});

const RUNTIME_ERROR_MESSAGES: Readonly<
  Record<ScenarioRuntimeErrorCode, string>
> = Object.freeze({
  RENDERER_FAILURE: 'Não foi possível renderizar o cenário.',
  INVALID_EXECUTION_REQUEST:
    'A solicitação de execução do cenário é inválida.',
  ENVIRONMENT_UPDATE_FAILURE:
    'Não foi possível aplicar o ambiente ao cenário.'
});

const DIAGNOSTIC_CODES = new Set<ScenarioDiagnosticCode>([
  'SCHEMA_VERSION',
  'UNKNOWN_FIELD',
  'INVALID_VALUE',
  'DEPTH_LIMIT',
  'NODE_LIMIT',
  'INVALID_NESTING',
  'UNKNOWN_SCENARIO',
  'MANIFEST_UNAVAILABLE',
  'DUPLICATE_ID',
  'PHYSICAL_ID_COLLISION',
  'INVALID_IDREF',
  'UNKNOWN_COMPONENT',
  'UNAVAILABLE_RUNTIME',
  'INVALID_RUNTIME_BINDING',
  'UNKNOWN_PROP',
  'INVALID_PROP',
  'MANAGED_LOCALE_PROP',
  'UNSAFE_URL',
  'MISSING_PROFILE',
  'INVALID_PROFILE',
  'UNKNOWN_SLOT',
  'DUPLICATE_SLOT',
  'ACCESSIBLE_NAME',
  'INTERACTIVE_DESCENDANT',
  'HEADING_OVERFLOW'
]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  isScenarioPlainRecord(value);

const hasExactKeys = (
  value: Record<string, unknown>,
  required: readonly string[],
  optional: readonly string[] = []
): boolean => {
  const names = Object.keys(value);
  const allowed = new Set([...required, ...optional]);
  return (
    required.every((key) => Object.hasOwn(value, key)) &&
    names.every((key) => allowed.has(key)) &&
    names.length >= required.length &&
    names.length <= required.length + optional.length
  );
};

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

const isScenarioId = (value: unknown): value is string =>
  typeof value === 'string' && SCENARIO_ID_PATTERN.test(value);

const isSafePropName = (name: string): boolean => {
  return (
    !isUnsafeScenarioPropName(name) &&
    !isScenarioIdRefAlias(name)
  );
};

const isRuntime = (value: unknown): value is KobaRuntime =>
  typeof value === 'string' &&
  KOBA_RUNTIMES.includes(value as KobaRuntime);

const isFiniteInteger = (value: unknown, minimum: number): value is number =>
  typeof value === 'number' &&
  Number.isSafeInteger(value) &&
  value >= minimum;

const isOneOf = <T>(
  value: unknown,
  values: readonly T[]
): value is T => values.includes(value as T);

const isLocalizedText = (value: unknown): boolean =>
  isRecord(value) &&
  hasExactKeys(value, SCENARIO_V1_LOCALES) &&
  SCENARIO_V1_LOCALES.every((locale) => isNonEmptyString(value[locale]));

const isDiagnostic = (value: unknown): value is ScenarioDiagnostic => {
  if (
    !isRecord(value) ||
    !hasExactKeys(
      value,
      ['severity', 'code', 'path', 'message'],
      ['nodeId', 'componentKey']
    )
  ) {
    return false;
  }
  return (
    (value.severity === 'error' || value.severity === 'warning') &&
    typeof value.code === 'string' &&
    DIAGNOSTIC_CODES.has(value.code as ScenarioDiagnosticCode) &&
    isNonEmptyString(value.path) &&
    isNonEmptyString(value.message) &&
    (value.nodeId === undefined || isNonEmptyString(value.nodeId)) &&
    (value.componentKey === undefined || isNonEmptyString(value.componentKey))
  );
};

const isSpan = (value: unknown): boolean => {
  if (!isRecord(value) || !hasExactKeys(value, [], ['md', 'lg'])) {
    return false;
  }
  if (!Object.hasOwn(value, 'md') && !Object.hasOwn(value, 'lg')) {
    return false;
  }
  return ['md', 'lg'].every(
    (key) =>
      value[key] === undefined ||
      (isFiniteInteger(value[key], 1) && (value[key] as number) <= 12)
  );
};

const isBinding = (value: unknown, runtime: KobaRuntime, tag: string): boolean => {
  if (!isRecord(value)) {
    return false;
  }
  if (runtime === 'wc') {
    return (
      hasExactKeys(value, [
        'runtime',
        'available',
        'packageName',
        'kind',
        'name',
        'selector'
      ]) &&
      value.runtime === 'wc' &&
      value.available === true &&
      value.packageName === '@gol-smiles/tangerina-web-core' &&
      value.kind === 'custom-element' &&
      value.name === tag &&
      value.selector === tag
    );
  }
  if (runtime === 'react') {
    return (
      hasExactKeys(value, [
        'runtime',
        'available',
        'packageName',
        'kind',
        'name'
      ]) &&
      value.runtime === 'react' &&
      value.available === true &&
      value.packageName === '@gol-smiles/tangerina-react' &&
      value.kind === 'named-export' &&
      isNonEmptyString(value.name)
    );
  }
  return (
    hasExactKeys(value, [
      'runtime',
      'available',
      'packageName',
      'kind',
      'name',
      'selector',
      'collectionExport'
    ]) &&
    value.runtime === 'angular' &&
    value.available === true &&
    value.packageName === '@gol-smiles/tangerina-angular' &&
    value.kind === 'directive' &&
    isNonEmptyString(value.name) &&
    value.selector === tag &&
    value.collectionExport === 'DIRECTIVES'
  );
};

const isPlanEvent = (value: unknown): boolean =>
  isRecord(value) &&
  hasExactKeys(value, [
    'event',
    'reactProp',
    'bubbles',
    'cancelable',
    'composed'
  ]) &&
  isNonEmptyString(value.event) &&
  isNonEmptyString(value.reactProp) &&
  typeof value.bubbles === 'boolean' &&
  typeof value.cancelable === 'boolean' &&
  typeof value.composed === 'boolean';

const isPlanComponent = (
  value: unknown,
  runtime: KobaRuntime
): boolean => {
  if (
    !isRecord(value) ||
    !hasExactKeys(value, [
      'key',
      'tag',
      'binding',
      'localeBinding',
      'events'
    ]) ||
    !isScenarioId(value.key) ||
    !isScenarioCustomElementTag(value.tag) ||
    !isOneOf(value.localeBinding, [
      'date-fns-object',
      'string-code',
      'unsupported'
    ] as const) ||
    !Array.isArray(value.events) ||
    !value.events.every(isPlanEvent) ||
    new Set(
      value.events.map((event) => (event as Record<string, unknown>).event)
    ).size !== value.events.length
  ) {
    return false;
  }
  return isBinding(value.binding, runtime, value.tag);
};

interface PlanValidationContext {
  count: number;
  readonly logicalIds: Set<string>;
  readonly domIds: Set<string>;
  readonly idReferences: string[];
  readonly componentKeys: Set<string>;
  componentInstances: number;
}

const registerPlanIdentity = (
  value: Record<string, unknown>,
  context: PlanValidationContext
): boolean => {
  if (
    !isScenarioId(value.id) ||
    !isNonEmptyString(value.domId) ||
    context.logicalIds.has(value.id) ||
    context.domIds.has(value.domId)
  ) {
    return false;
  }
  context.logicalIds.add(value.id);
  context.domIds.add(value.domId);
  return true;
};

const isPlanSlot = (
  value: unknown,
  runtime: KobaRuntime,
  depth: number,
  context: PlanValidationContext
): boolean => {
  if (
    !isRecord(value) ||
    !hasExactKeys(value, ['kind', 'id', 'name', 'children']) ||
    value.kind !== 'slot' ||
    !isScenarioId(value.id) ||
    context.logicalIds.has(value.id) ||
    typeof value.name !== 'string' ||
    !Array.isArray(value.children) ||
    value.children.length === 0
  ) {
    return false;
  }
  context.logicalIds.add(value.id);
  context.count += 1;
  return (
    context.count <= MAX_VERIFIED_PLAN_ENTRIES &&
    value.children.every((child) =>
      isPlanNode(child, runtime, depth + 1, context)
    )
  );
};

const isPlanNode = (
  value: unknown,
  runtime: KobaRuntime,
  depth: number,
  context: PlanValidationContext
): value is ScenarioPlanNode => {
  if (
    depth > MAX_VERIFIED_PLAN_DEPTH ||
    !isRecord(value) ||
    typeof value.kind !== 'string'
  ) {
    return false;
  }
  context.count += 1;
  if (
    context.count > MAX_VERIFIED_PLAN_ENTRIES ||
    !registerPlanIdentity(value, context)
  ) {
    return false;
  }
  const optionalBase = ['span'] as const;
  if (value.span !== undefined && !isSpan(value.span)) {
    return false;
  }
  if (value.kind === 'section') {
    const validSection =
      hasExactKeys(
        value,
        ['kind', 'id', 'domId', 'title', 'headingLevel', 'children'],
        [...optionalBase, 'description']
      ) &&
      isLocalizedText(value.title) &&
      (value.description === undefined || isLocalizedText(value.description)) &&
      isOneOf(value.headingLevel, [3, 4, 5, 6] as const) &&
      Array.isArray(value.children) &&
      value.children.length > 0;
    if (!validSection) {
      return false;
    }
    const derivedDomIds = [
      `${value.domId as string}--title`,
      ...(value.description === undefined
        ? []
        : [`${value.domId as string}--description`])
    ];
    if (derivedDomIds.some((domId) => context.domIds.has(domId))) {
      return false;
    }
    derivedDomIds.forEach((domId) => context.domIds.add(domId));
    return (value.children as unknown[]).every((child) =>
      isPlanNode(child, runtime, depth + 1, context)
    );
  }
  if (value.kind === 'heading') {
    return (
      hasExactKeys(
        value,
        ['kind', 'id', 'domId', 'text', 'headingLevel'],
        optionalBase
      ) &&
      isLocalizedText(value.text) &&
      isOneOf(value.headingLevel, [4, 5, 6] as const)
    );
  }
  if (value.kind === 'text') {
    return (
      hasExactKeys(value, ['kind', 'id', 'domId', 'as', 'text'], optionalBase) &&
      isOneOf(value.as, ['p', 'span', 'strong', 'small'] as const) &&
      isLocalizedText(value.text)
    );
  }
  if (value.kind === 'stack' || value.kind === 'row' || value.kind === 'grid') {
    const required = ['kind', 'id', 'domId', 'gap', 'children'];
    const optional =
      value.kind === 'row'
        ? [...optionalBase, 'align', 'justify']
        : value.kind === 'stack'
          ? [...optionalBase, 'align']
          : [...optionalBase];
    return (
      hasExactKeys(value, required, optional) &&
      isOneOf(value.gap, ['none', 'xs', 'sm', 'md', 'lg', 'xl'] as const) &&
      (value.align === undefined ||
        isOneOf(value.align, ['start', 'center', 'end', 'stretch'] as const)) &&
      (value.justify === undefined ||
        isOneOf(value.justify, ['start', 'center', 'end', 'between'] as const)) &&
      Array.isArray(value.children) &&
      value.children.length > 0 &&
      value.children.every((child) =>
        isPlanNode(child, runtime, depth + 1, context)
      )
    );
  }
  if (value.kind !== 'component') {
    return false;
  }
  if (
    !hasExactKeys(
      value,
      [
        'kind',
        'id',
        'domId',
        'component',
        'props',
        'localizedProps',
        'attributes',
        'slots'
      ],
      optionalBase
    ) ||
    !isPlanComponent(value.component, runtime) ||
    !isRecord(value.props) ||
    !Object.keys(value.props).every(isSafePropName) ||
    !isRecord(value.localizedProps) ||
    !Object.keys(value.localizedProps).every(isSafePropName) ||
    !Object.values(value.localizedProps).every(isLocalizedText) ||
    !isRecord(value.attributes) ||
    !hasExactKeys(
      value.attributes,
      [],
      ['aria-labelledby', 'aria-describedby']
    ) ||
    !Object.values(value.attributes).every(isNonEmptyString) ||
    !Array.isArray(value.slots)
  ) {
    return false;
  }
  context.componentInstances += 1;
  context.componentKeys.add(
    (value.component as { readonly key: string }).key
  );
  context.idReferences.push(
    ...Object.values(value.attributes).flatMap((reference) =>
      (reference as string).split(/\s+/).filter(Boolean)
    )
  );
  return value.slots.every((slot) =>
    isPlanSlot(slot, runtime, depth + 1, context)
  );
};

const isEnvironmentCopy = (value: unknown): value is EnvironmentState => {
  if (
    !isRecord(value) ||
    !hasExactKeys(value, [
      'version',
      'brand',
      'theme',
      'locale',
      'viewport',
      'grid',
      'runtimes'
    ]) ||
    value.version !== 3 ||
    !isOneOf(value.brand, KOBA_BRANDS) ||
    !isOneOf(value.theme, KOBA_THEMES) ||
    !isOneOf(value.locale, KOBA_LOCALES) ||
    !isOneOf(value.viewport, KOBA_VIEWPORTS) ||
    typeof value.grid !== 'boolean' ||
    !Array.isArray(value.runtimes) ||
    value.runtimes.length === 0 ||
    !value.runtimes.every(isRuntime)
  ) {
    return false;
  }
  const normalized = normalizeEnvironmentState(value);
  return (
    value.runtimes.length === normalized.runtimes.length &&
    value.runtimes.every(
      (runtime, index) => runtime === normalized.runtimes[index]
    )
  );
};

const isPlanCopy = (value: unknown): value is ScenarioRenderPlan => {
  if (
    !isRecord(value) ||
    !hasExactKeys(value, [
      'schemaVersion',
      'compilerVersion',
      'profileVersion',
      'scenarioKey',
      'runtime',
      'fingerprint',
      'uniqueComponentCount',
      'componentInstanceCount',
      'root',
      'warnings'
    ]) ||
    value.schemaVersion !== SCENARIO_SCHEMA_VERSION ||
    value.compilerVersion !== SCENARIO_COMPILER_VERSION ||
    value.profileVersion !== SCENARIO_PROFILE_VERSION ||
    !isScenarioId(value.scenarioKey) ||
    !isRuntime(value.runtime) ||
    typeof value.fingerprint !== 'string' ||
    !isFiniteInteger(value.uniqueComponentCount, 0) ||
    !isFiniteInteger(value.componentInstanceCount, 0) ||
    !Array.isArray(value.warnings) ||
    !value.warnings.every(
      (warning) => isDiagnostic(warning) && warning.severity === 'warning'
    )
  ) {
    return false;
  }
  const context: PlanValidationContext = {
    count: 0,
    logicalIds: new Set(),
    domIds: new Set(),
    idReferences: [],
    componentKeys: new Set(),
    componentInstances: 0
  };
  if (
    !isRecord(value.root) ||
    value.root.kind !== 'section' ||
    !isPlanNode(value.root, value.runtime, 0, context)
  ) {
    return false;
  }
  return (
    context.idReferences.every((reference) => context.domIds.has(reference)) &&
    context.componentKeys.size === value.uniqueComponentCount &&
    context.componentInstances === value.componentInstanceCount
  );
};

const environmentProjection = (environment: EnvironmentState) => ({
  version: environment.version,
  brand: environment.brand,
  theme: environment.theme,
  locale: environment.locale,
  viewport: environment.viewport,
  grid: environment.grid,
  runtimes: [...environment.runtimes]
});

export const fingerprintScenarioEnvironment = (
  environment: EnvironmentState
): string => canonicalScenarioJson(environmentProjection(environment));

export const fingerprintScenarioRenderPlan = (
  plan: ScenarioRenderPlan
): string => {
  const { fingerprint: _fingerprint, ...projection } = plan;
  return canonicalScenarioJson(projection);
};

const runtimeError = (
  code: ScenarioRuntimeErrorCode
): ScenarioRuntimeError =>
  deepFreezeScenarioValue({ code, message: RUNTIME_ERROR_MESSAGES[code] });

const copyLedger = (
  value: Pick<
    ScenarioExecutionLedger,
    | 'sessionId'
    | 'revision'
    | 'scenarioKey'
    | 'runtime'
    | 'environmentFingerprint'
    | 'planFingerprint'
  >
): ScenarioExecutionLedger =>
  deepFreezeScenarioValue({
    sessionId: value.sessionId,
    revision: value.revision,
    scenarioKey: value.scenarioKey,
    runtime: value.runtime,
    environmentFingerprint: value.environmentFingerprint,
    planFingerprint: value.planFingerprint
  });

const copyExecutionContext = (
  value: ScenarioExecutionContext
): ScenarioExecutionContext =>
  deepFreezeScenarioValue({
    sessionId: value.sessionId,
    revision: value.revision,
    scenarioKey: value.scenarioKey,
    runtime: value.runtime,
    environmentFingerprint: value.environmentFingerprint
  });

const ownDataValue = (
  value: Record<string, unknown>,
  key: string
): unknown => {
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  return descriptor?.enumerable && 'value' in descriptor
    ? descriptor.value
    : undefined;
};

const snapshotRequestRecord = (
  value: unknown
): Record<string, unknown> => {
  if (!isRecord(value) || Object.getOwnPropertySymbols(value).length > 0) {
    throw new TypeError('Scenario execution request must be a plain record.');
  }
  const descriptors = Object.getOwnPropertyDescriptors(value);
  return Object.fromEntries(
    Object.entries(descriptors).map(([key, descriptor]) => {
      if (!descriptor.enumerable || !('value' in descriptor)) {
        throw new TypeError(
          'Scenario execution request must contain only enumerable data properties.'
        );
      }
      return [key, descriptor.value];
    })
  );
};

const ledgerFromRecord = (
  value: Record<string, unknown>
): ScenarioExecutionLedger | null => {
  const sessionId = ownDataValue(value, 'sessionId');
  const revision = ownDataValue(value, 'revision');
  const scenarioKey = ownDataValue(value, 'scenarioKey');
  const runtime = ownDataValue(value, 'runtime');
  const environmentFingerprint = ownDataValue(
    value,
    'environmentFingerprint'
  );
  const planFingerprint = ownDataValue(value, 'planFingerprint');
  if (
    !isNonEmptyString(sessionId) ||
    !isFiniteInteger(revision, 0) ||
    !isScenarioId(scenarioKey) ||
    !isRuntime(runtime) ||
    typeof environmentFingerprint !== 'string' ||
    typeof planFingerprint !== 'string'
  ) {
    return null;
  }
  return copyLedger({
    sessionId,
    revision,
    scenarioKey,
    runtime,
    environmentFingerprint,
    planFingerprint
  });
};

const contextFromRecord = (
  value: Record<string, unknown>
): ScenarioExecutionContext | null => {
  const sessionId = ownDataValue(value, 'sessionId');
  const revision = ownDataValue(value, 'revision');
  const scenarioKey = ownDataValue(value, 'scenarioKey');
  const runtime = ownDataValue(value, 'runtime');
  const environmentFingerprint = ownDataValue(
    value,
    'environmentFingerprint'
  );
  if (
    !isNonEmptyString(sessionId) ||
    !isFiniteInteger(revision, 0) ||
    !isScenarioId(scenarioKey) ||
    !isRuntime(runtime) ||
    typeof environmentFingerprint !== 'string'
  ) {
    return null;
  }
  return copyExecutionContext({
    sessionId,
    revision,
    scenarioKey,
    runtime,
    environmentFingerprint
  });
};

export const extractScenarioExecutionLedger = (
  value: unknown
): ScenarioExecutionLedger | null => {
  try {
    return ledgerFromRecord(snapshotRequestRecord(value));
  } catch {
    return null;
  }
};

export const parseScenarioEventDetail = (
  value: unknown
): ScenarioEventDetail | null => {
  try {
    const snapshot = snapshotRequestRecord(value);
    if (
      !hasExactKeys(snapshot, [
        'sessionId',
        'revision',
        'scenarioKey',
        'runtime',
        'environmentFingerprint',
        'planFingerprint',
        'nodeId',
        'componentKey',
        'event',
        'detail'
      ])
    ) {
      return null;
    }
    const ledger = ledgerFromRecord(snapshot);
    const nodeId = ownDataValue(snapshot, 'nodeId');
    const componentKey = ownDataValue(snapshot, 'componentKey');
    const event = ownDataValue(snapshot, 'event');
    if (
      !ledger ||
      !isScenarioId(nodeId) ||
      !isScenarioId(componentKey) ||
      !isNonEmptyString(event)
    ) {
      return null;
    }
    return Object.freeze({
      ...ledger,
      nodeId,
      componentKey,
      event,
      detail: ownDataValue(snapshot, 'detail')
    });
  } catch {
    return null;
  }
};

export const parseScenarioSettledDetail = (
  value: unknown
): ScenarioSettledDetail | null => {
  try {
    const snapshot = snapshotRequestRecord(value);
    const status = ownDataValue(snapshot, 'status');
    const contextKeys = [
      'sessionId',
      'revision',
      'scenarioKey',
      'runtime',
      'environmentFingerprint'
    ] as const;
    const ledgerKeys = [
      ...contextKeys,
      'planFingerprint'
    ] as const;
    if (status === 'ready') {
      if (
        !hasExactKeys(snapshot, [
          ...ledgerKeys,
          'status',
          'diagnostics'
        ])
      ) {
        return null;
      }
    } else if (status === 'error') {
      if (
        !hasExactKeys(snapshot, [
            ...ledgerKeys,
            'status',
            'diagnostics',
            'error'
          ])
      ) {
        return null;
      }
    } else if (status === 'blocked') {
      if (
        !hasExactKeys(snapshot, [
          ...contextKeys,
          'status',
          'diagnostics'
        ])
      ) {
        return null;
      }
    } else {
      return null;
    }
    const projected = projectScenarioJsonWithLimits(snapshot);
    if (!isRecord(projected)) {
      return null;
    }
    const ledger = ledgerFromRecord(projected);
    const diagnostics = projected.diagnostics;
    if (
      !Array.isArray(diagnostics) ||
      !diagnostics.every(isDiagnostic)
    ) {
      return null;
    }
    if (status === 'blocked') {
      const context = contextFromRecord(projected);
      const firstDiagnostic = diagnostics[0];
      if (!context || !firstDiagnostic) {
        return null;
      }
      return deepFreezeScenarioValue({
        ...context,
        status: 'blocked' as const,
        diagnostics: [firstDiagnostic, ...diagnostics.slice(1)]
      });
    }
    if (!ledger) {
      return null;
    }
    if (status === 'error') {
      const error = projected.error;
      if (
        !isRecord(error) ||
        !hasExactKeys(error, ['code', 'message']) ||
        !isOneOf(error.code, [
          'RENDERER_FAILURE',
          'INVALID_EXECUTION_REQUEST',
          'ENVIRONMENT_UPDATE_FAILURE'
        ] as const) ||
        typeof error.message !== 'string'
      ) {
        return null;
      }
      return deepFreezeScenarioValue({
        ...ledger,
        status: 'error' as const,
        diagnostics,
        error: runtimeError(error.code)
      });
    }
    return deepFreezeScenarioValue({
      ...ledger,
      status: 'ready' as const,
      diagnostics
    });
  } catch {
    return null;
  }
};

export type ScenarioExecutionRequestVerification =
  | {
      readonly status: 'verified';
      readonly request: VerifiedScenarioExecutionRequestDetail;
    }
  | {
      readonly status: 'rejected';
      readonly error: ScenarioRuntimeError;
      readonly ledger?: ScenarioExecutionLedger;
    };

const rejectedVerification = (
  ledger: ScenarioExecutionLedger | null
): ScenarioExecutionRequestVerification => ({
  status: 'rejected',
  error: runtimeError('INVALID_EXECUTION_REQUEST'),
  ...(ledger ? { ledger } : {})
});

const verifyScenarioExecutionSnapshot = (
  snapshot: Record<string, unknown>,
  ledger: ScenarioExecutionLedger | null
): ScenarioExecutionRequestVerification => {
  try {
    const projected = projectScenarioJsonWithLimits(
      snapshot,
      SCENARIO_EXECUTION_JSON_LIMITS
    );
    if (
      !isRecord(projected) ||
      !hasExactKeys(projected, [
        'sessionId',
        'revision',
        'scenarioKey',
        'runtime',
        'environmentFingerprint',
        'planFingerprint',
        'plan',
        'environment'
      ]) ||
      !ledger ||
      !isPlanCopy(projected.plan) ||
      !isEnvironmentCopy(projected.environment) ||
      projected.plan.scenarioKey !== ledger.scenarioKey ||
      projected.plan.runtime !== ledger.runtime ||
      projected.plan.fingerprint !== ledger.planFingerprint ||
      fingerprintScenarioRenderPlan(projected.plan) !== ledger.planFingerprint ||
      fingerprintScenarioEnvironment(projected.environment) !==
        ledger.environmentFingerprint
    ) {
      throw new TypeError('Invalid scenario execution request.');
    }
    return {
      status: 'verified',
      request: deepFreezeScenarioValue(
        projected as unknown as VerifiedScenarioExecutionRequestDetail
      )
    };
  } catch {
    return rejectedVerification(ledger);
  }
};

export const verifyScenarioExecutionRequest = (
  value: unknown
): ScenarioExecutionRequestVerification => {
  try {
    const snapshot = snapshotRequestRecord(value);
    return verifyScenarioExecutionSnapshot(snapshot, ledgerFromRecord(snapshot));
  } catch {
    return rejectedVerification(null);
  }
};

export const scenarioExecutionLedger = (
  value: ScenarioExecutionRequestDetail | ScenarioExecutionLedger
): ScenarioExecutionLedger => copyLedger(value);

export const matchesScenarioExecutionLedger = (
  left: ScenarioExecutionLedger,
  right: ScenarioExecutionLedger
): boolean =>
  left.sessionId === right.sessionId &&
  left.revision === right.revision &&
  left.scenarioKey === right.scenarioKey &&
  left.runtime === right.runtime &&
  left.environmentFingerprint === right.environmentFingerprint &&
  left.planFingerprint === right.planFingerprint;

const matchesScenarioApplication = (
  left: ScenarioExecutionLedger,
  right: ScenarioExecutionLedger
): boolean =>
  left.sessionId === right.sessionId &&
  left.scenarioKey === right.scenarioKey &&
  left.runtime === right.runtime;

export const createScenarioExecutionState = (): ScenarioExecutionState =>
  deepFreezeScenarioValue({ status: 'idle' as const });

const invalidSignal = (
  ledger: ScenarioExecutionLedger
): Extract<ScenarioExecutionSignal, { type: 'settled' }> =>
  deepFreezeScenarioValue({
    type: 'settled' as const,
    detail: {
      ...ledger,
      status: 'error' as const,
      diagnostics: [],
      error: runtimeError('INVALID_EXECUTION_REQUEST')
    }
  });

const canStartTransition = (
  state: ScenarioExecutionState,
  transition: ScenarioExecutionTransition
): boolean => {
  if (state.status === 'idle') {
    return transition === 'mount';
  }
  if (state.status === 'active') {
    return transition === 'update';
  }
  if (state.status === 'failed') {
    return transition === 'retry';
  }
  if (state.status === 'pending') {
    return state.committed
      ? transition === 'update' || transition === 'retry'
      : transition === 'mount' || transition === 'retry';
  }
  return false;
};

export const startScenarioExecution = (
  state: ScenarioExecutionState,
  transition: ScenarioExecutionTransition,
  value: unknown,
  constraints: ScenarioExecutionConstraints = {}
): ScenarioExecutionStartResult => {
  if (state.status === 'disposed') {
    return deepFreezeScenarioValue({ status: 'ignored', state });
  }
  const latest = 'latest' in state ? state.latest : undefined;
  let snapshot: Record<string, unknown>;
  try {
    snapshot = snapshotRequestRecord(value);
  } catch {
    return deepFreezeScenarioValue({
      status: 'rejected' as const,
      state
    });
  }
  const candidateLedger = ledgerFromRecord(snapshot);
  if (
    candidateLedger &&
    latest &&
    (!matchesScenarioApplication(candidateLedger, latest) ||
      candidateLedger.revision <= latest.revision)
  ) {
    return deepFreezeScenarioValue({ status: 'ignored', state });
  }
  const verification = verifyScenarioExecutionSnapshot(
    snapshot,
    candidateLedger
  );
  if (verification.status === 'rejected') {
    if (
      verification.ledger &&
      latest &&
      (!matchesScenarioApplication(verification.ledger, latest) ||
        verification.ledger.revision <= latest.revision)
    ) {
      return deepFreezeScenarioValue({ status: 'ignored', state });
    }
    return deepFreezeScenarioValue({
      status: 'rejected' as const,
      state,
      ...(verification.ledger
        ? { signal: invalidSignal(verification.ledger) }
        : {})
    });
  }
  const ledger = scenarioExecutionLedger(verification.request);
  if (
    latest &&
    (!matchesScenarioApplication(ledger, latest) ||
      ledger.revision <= latest.revision)
  ) {
    return deepFreezeScenarioValue({ status: 'ignored', state });
  }
  if (
    constraints.runtime !== undefined &&
    verification.request.runtime !== constraints.runtime
  ) {
    return deepFreezeScenarioValue({
      status: 'rejected' as const,
      state,
      signal: invalidSignal(ledger)
    });
  }
  if (!canStartTransition(state, transition)) {
    return deepFreezeScenarioValue({
      status: 'rejected' as const,
      state,
      signal: invalidSignal(ledger)
    });
  }
  const committed =
    state.status === 'active' ||
    state.status === 'failed' ||
    state.status === 'pending'
      ? state.committed
      : undefined;
  const pending = deepFreezeScenarioValue({
    status: 'pending' as const,
    transition,
    latest: ledger,
    ...(committed ? { committed } : {}),
    request: verification.request
  });
  return deepFreezeScenarioValue({
    status: 'started' as const,
    state: pending,
    request: verification.request
  });
};

const readySignals = (
  state: Extract<ScenarioExecutionState, { status: 'pending' }>
): readonly ScenarioExecutionSignal[] => {
  const ledger = state.latest;
  const settled = {
    type: 'settled' as const,
    detail: {
      ...ledger,
      status: 'ready' as const,
      diagnostics: state.request.plan.warnings
    }
  };
  return deepFreezeScenarioValue(
    state.committed
      ? [settled]
      : [{ type: 'ready' as const, detail: { ...ledger } }, settled]
  );
};

export const completeScenarioExecution = (
  state: ScenarioExecutionState,
  ledger: ScenarioExecutionLedger
): ScenarioExecutionCompletionResult => {
  if (
    state.status !== 'pending' ||
    !matchesScenarioExecutionLedger(state.latest, ledger)
  ) {
    return deepFreezeScenarioValue({
      status: 'ignored' as const,
      state,
      signals: [] as const
    });
  }
  const active = deepFreezeScenarioValue({
    status: 'active' as const,
    latest: state.latest,
    committed: state.request
  });
  return deepFreezeScenarioValue({
    status: 'completed' as const,
    state: active,
    signals: readySignals(state)
  });
};

export const failScenarioExecution = (
  state: ScenarioExecutionState,
  ledger: ScenarioExecutionLedger,
  code: Exclude<ScenarioRuntimeErrorCode, 'INVALID_EXECUTION_REQUEST'>
): ScenarioExecutionCompletionResult => {
  if (
    state.status !== 'pending' ||
    !matchesScenarioExecutionLedger(state.latest, ledger)
  ) {
    return deepFreezeScenarioValue({
      status: 'ignored' as const,
      state,
      signals: [] as const
    });
  }
  const failed = deepFreezeScenarioValue({
    status: 'failed' as const,
    latest: state.latest,
    ...(state.committed ? { committed: state.committed } : {})
  });
  const signal = deepFreezeScenarioValue({
    type: 'settled' as const,
    detail: {
      ...state.latest,
      status: 'error' as const,
      diagnostics: state.request.plan.warnings,
      error: runtimeError(code)
    }
  });
  return deepFreezeScenarioValue({
    status: 'failed' as const,
    state: failed,
    signals: [signal] as const
  });
};

export const disposeScenarioExecution = (): ScenarioExecutionState =>
  deepFreezeScenarioValue({ status: 'disposed' as const });
