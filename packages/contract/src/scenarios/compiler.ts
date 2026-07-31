import {
  environmentLocaleBinding,
  type EnvironmentLocaleBinding
} from '../environmentLocale';
import type {
  ControlSpec,
  KobaRuntime,
  NormalizedCatalogComponent,
  RuntimeBinding
} from '../types';
import type {
  ScenarioCompileResult,
  ScenarioCompileOptions,
  ScenarioComponentProfile,
  ScenarioComponentProfiles,
  ScenarioPlanComponent,
  ScenarioPlanEvent,
  ScenarioPlanNode,
  ScenarioPlanSlot,
  ScenarioReadyRuntimeBinding,
  ScenarioRenderPlan
} from './compilerTypes';
import {
  canonicalScenarioJson,
  compareUnicodeCodePoints,
  deepFreezeScenarioValue,
  projectScenarioJsonWithLimits,
  ScenarioJsonProjectionError
} from './json';
import { sortScenarioDiagnostics } from './parser';
import { scenarioProfileProblems } from './profileValidation';
import { visitScenarioNodes } from './nodeTraversal';
import {
  SCENARIO_COMPILER_VERSION,
  SCENARIO_COMPONENT_PROFILES,
  SCENARIO_PROFILE_VERSION
} from './profiles';
import type {
  NonEmpty,
  ParsedScenarioDefinition,
  ScenarioComponentNode,
  ScenarioDiagnostic,
  ScenarioJsonValue,
  ScenarioNode,
  ScenarioSectionNode,
  ScenarioSlotNode
} from './types';
import {
  isScenarioCustomElementTag,
  isScenarioIdRefAlias as isIdRefAlias,
  isUnsafeScenarioPropName
} from './safety';

const INSTANCE_ID = 'primary';

interface LogicalTarget {
  readonly kind: ScenarioNode['kind'] | 'slot';
  readonly domId?: string;
  readonly titleId?: string;
  readonly descriptionId?: string;
}

interface InteractiveDescendant {
  readonly nodeId: string;
  readonly componentKey: string;
  readonly path: string;
}

interface CompiledNodeResult {
  readonly node: ScenarioPlanNode | null;
  readonly interactive: readonly InteractiveDescendant[];
}

interface CompileContext {
  readonly definition: ParsedScenarioDefinition;
  readonly catalogByKey: ReadonlyMap<string, NormalizedCatalogComponent>;
  readonly runtime: KobaRuntime;
  readonly profiles: ScenarioComponentProfiles;
  readonly diagnostics: ScenarioDiagnostic[];
  readonly logicalTargets: Map<string, LogicalTarget>;
  readonly physicalIds: Set<string>;
  readonly componentKeys: Set<string>;
  componentInstanceCount: number;
}

interface ResolvedComponentProps {
  readonly props: Readonly<Record<string, ScenarioJsonValue>>;
  readonly localizedProps: Readonly<
    Record<string, Readonly<Record<'pt-BR' | 'en-US' | 'es', string>>>
  >;
}

const readyCache = new Map<string, ScenarioCompileResult>();

const diagnostic = (
  context: CompileContext,
  code: ScenarioDiagnostic['code'],
  path: string,
  message: string,
  details: Pick<ScenarioDiagnostic, 'nodeId' | 'componentKey'> = {}
): void => {
  context.diagnostics.push({
    severity: 'error',
    code,
    path,
    ...details,
    message
  });
};

const physicalId = (
  definition: ParsedScenarioDefinition,
  runtime: KobaRuntime,
  nodeId: string
): string =>
  `koba-scenario--${definition.key}--${runtime}--${INSTANCE_ID}--${nodeId}`;

const registerPhysicalId = (
  value: string,
  path: string,
  nodeId: string,
  context: CompileContext
): void => {
  if (context.physicalIds.has(value)) {
    diagnostic(
      context,
      'PHYSICAL_ID_COLLISION',
      path,
      `Physical ID "${value}" is duplicated.`,
      { nodeId }
    );
    return;
  }
  context.physicalIds.add(value);
};

const indexNode = (
  node: ScenarioNode,
  path: string,
  context: CompileContext
): void => {
  const domId = physicalId(context.definition, context.runtime, node.id);
  registerPhysicalId(domId, `${path}.id`, node.id, context);
  if (node.kind === 'section') {
    const titleId = `${domId}--title`;
    const descriptionId = node.description ? `${domId}--description` : undefined;
    registerPhysicalId(titleId, `${path}.title`, node.id, context);
    if (descriptionId) {
      registerPhysicalId(descriptionId, `${path}.description`, node.id, context);
    }
    context.logicalTargets.set(node.id, {
      kind: node.kind,
      domId,
      titleId,
      ...(descriptionId ? { descriptionId } : {})
    });
  } else {
    context.logicalTargets.set(node.id, { kind: node.kind, domId });
  }

  if (
    node.kind === 'section' ||
    node.kind === 'stack' ||
    node.kind === 'row' ||
    node.kind === 'grid'
  ) {
    node.children.forEach((child, index) =>
      indexNode(child, `${path}.children[${index}]`, context)
    );
  }
  if (node.kind === 'component') {
    node.slots?.forEach((slot, slotIndex) => {
      context.logicalTargets.set(slot.id, { kind: 'slot' });
      slot.children.forEach((child, childIndex) =>
        indexNode(
          child,
          `${path}.slots[${slotIndex}].children[${childIndex}]`,
          context
        )
      );
    });
  }
};

const isNonEmptyNormalized = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.trim().length > 0 &&
  value === value.trim();

const ownScenarioProfile = (
  profiles: ScenarioComponentProfiles,
  key: string
): ScenarioComponentProfile | undefined =>
  Object.hasOwn(profiles, key) ? profiles[key] : undefined;

const ownRecordValue = <T>(
  record: Readonly<Record<string, T>>,
  key: string
): T | undefined => (Object.hasOwn(record, key) ? record[key] : undefined);

const conditionMatches = (
  condition: Exclude<
    ScenarioComponentProfile['interactiveWhen'],
    'always' | 'never'
  >,
  props: Readonly<Record<string, ScenarioJsonValue>>,
  localizedProps: Readonly<
    Record<string, Readonly<Record<'pt-BR' | 'en-US' | 'es', string>>>
  > = {}
): boolean => {
  const leaves = condition.kind === 'any' ? condition.conditions : [condition];
  return leaves.some((leaf) => {
    const value = ownRecordValue(props, leaf.prop);
    const localized = ownRecordValue(localizedProps, leaf.prop);
    if (value === undefined && localized) {
      const values = [localized['pt-BR'], localized['en-US'], localized.es];
      return leaf.kind === 'non-empty'
        ? values.every((item) => item.trim().length > 0)
        : values.every(Boolean);
    }
    return leaf.kind === 'non-empty'
      ? typeof value === 'string' && value.trim().length > 0
      : Boolean(value);
  });
};

const componentIsInteractive = (
  profile: ScenarioComponentProfile,
  resolved: ResolvedComponentProps
): boolean =>
  profile.interactiveWhen === 'always' ||
  (profile.interactiveWhen !== 'never' &&
    conditionMatches(
      profile.interactiveWhen,
      resolved.props,
      resolved.localizedProps
    ));

const controlAllowsNull = (control: ControlSpec): boolean =>
  control.default === null ||
  /(?:^|[^A-Za-z])null(?:[^A-Za-z]|$)/.test(
    `${control.type ?? ''} ${control.resolvedType ?? ''}`
  );

const copyPropValue = (
  value: unknown,
  path: string,
  context: CompileContext,
  node: ScenarioComponentNode
): ScenarioJsonValue | undefined => {
  try {
    return projectScenarioJsonWithLimits(value);
  } catch (error) {
    diagnostic(
      context,
      'INVALID_PROP',
      path,
      error instanceof ScenarioJsonProjectionError
        ? error.message
        : 'Component prop must be JSON-compatible.',
      { nodeId: node.id, componentKey: node.componentKey }
    );
    return undefined;
  }
};

const validateControlValue = (
  control: ControlSpec,
  value: ScenarioJsonValue,
  path: string,
  context: CompileContext,
  node: ScenarioComponentNode
): boolean => {
  let valid = true;
  const fail = (message: string): void => {
    valid = false;
    diagnostic(context, 'INVALID_PROP', path, message, {
      nodeId: node.id,
      componentKey: node.componentKey
    });
  };
  if (value === null) {
    if (control.required || !controlAllowsNull(control)) {
      fail(`Prop "${control.name}" does not accept null.`);
    }
    return valid;
  }
  if (control.kind === 'toggle' && typeof value !== 'boolean') {
    fail(`Prop "${control.name}" must be boolean.`);
  } else if (
    control.kind === 'number' &&
    (typeof value !== 'number' || !Number.isFinite(value))
  ) {
    fail(`Prop "${control.name}" must be a finite number.`);
  } else if (
    (control.kind === 'text' || control.kind === 'select') &&
    typeof value !== 'string'
  ) {
    fail(`Prop "${control.name}" must be a string.`);
  }
  if (
    control.options &&
    (typeof value !== 'string' || !control.options.includes(value))
  ) {
    fail(`Prop "${control.name}" must match a declared option.`);
  }
  return valid;
};

const isSafeScenarioUrl = (value: string): boolean => {
  if (value.length === 0) {
    return true;
  }
  if (
    value.trim() !== value ||
    /[\u0000-\u001f\u007f\s]/u.test(value) ||
    value.includes('\\') ||
    /^[\\/]{2}/u.test(value)
  ) {
    return false;
  }
  const scheme = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(value)?.[1]?.toLowerCase();
  return !scheme || ['http', 'https', 'mailto', 'tel'].includes(scheme);
};

const resolveComponentProps = (
  node: ScenarioComponentNode,
  path: string,
  component: NormalizedCatalogComponent,
  profile: ScenarioComponentProfile,
  localeBinding: EnvironmentLocaleBinding,
  context: CompileContext
): ResolvedComponentProps => {
  const controls = new Map(component.props.map((control) => [control.name, control]));
  const localizedNames = new Set(profile.localizedPropNames);
  const managedLocale = localeBinding !== 'unsupported' ? 'locale' : null;
  const props = Object.create(null) as Record<string, ScenarioJsonValue>;
  const localizedProps = Object.create(null) as Record<
    string,
    Readonly<Record<'pt-BR' | 'en-US' | 'es', string>>
  >;

  const setEffectiveValue = (
    name: string,
    value: unknown,
    valuePath: string,
    strictIdRef: boolean = false
  ): void => {
    const control = controls.get(name);
    if (
      isIdRefAlias(name) ||
      (control &&
        (isIdRefAlias(control.name) || isIdRefAlias(control.attribute)))
    ) {
      const emptyCatalogValue =
        value === null ||
        value === undefined ||
        (typeof value === 'string' && value.trim().length === 0);
      if (strictIdRef || !emptyCatalogValue) {
        diagnostic(
          context,
          'INVALID_IDREF',
          valuePath,
          `Prop "${name}" cannot bypass scenario ID namespacing.`,
          { nodeId: node.id, componentKey: node.componentKey }
        );
      }
      return;
    }
    if (isUnsafeScenarioPropName(name)) {
      diagnostic(
        context,
        'INVALID_PROP',
        valuePath,
        `Prop "${name}" is not safe for scenario execution.`,
        { nodeId: node.id, componentKey: node.componentKey }
      );
      return;
    }
    if (name === managedLocale || localizedNames.has(name)) {
      return;
    }
    const copied = copyPropValue(value, valuePath, context, node);
    if (copied !== undefined) {
      props[name] = copied;
    }
  };

  component.props.forEach((control, index) => {
    if (control.default !== undefined) {
      setEffectiveValue(
        control.name,
        control.default,
        `catalog.${component.key}.props[${index}].default`
      );
    }
  });

  Object.entries(component.initialArgs).forEach(([name, value]) => {
    if (!controls.has(name)) {
      diagnostic(
        context,
        'UNKNOWN_PROP',
        `catalog.${component.key}.initialArgs.${name}`,
        `Initial arg "${name}" has no matching ControlSpec.`,
        { nodeId: node.id, componentKey: node.componentKey }
      );
      return;
    }
    setEffectiveValue(
      name,
      value,
      `catalog.${component.key}.initialArgs.${name}`
    );
  });

  Object.entries(node.props ?? {}).forEach(([name, value]) => {
    const control = controls.get(name);
    const propPath = `${path}.props.${name}`;
    if (
      isIdRefAlias(name) ||
      (control &&
        (isIdRefAlias(control.name) || isIdRefAlias(control.attribute)))
    ) {
      setEffectiveValue(name, value, propPath, true);
      return;
    }
    if (name === managedLocale) {
      diagnostic(
        context,
        'MANAGED_LOCALE_PROP',
        propPath,
        'Locale is controlled by the Koba execution environment.',
        { nodeId: node.id, componentKey: node.componentKey }
      );
      return;
    }
    if (isUnsafeScenarioPropName(name)) {
      diagnostic(
        context,
        'INVALID_PROP',
        propPath,
        `Prop "${name}" is not safe for scenario execution.`,
        { nodeId: node.id, componentKey: node.componentKey }
      );
      return;
    }
    if (localizedNames.has(name)) {
      diagnostic(
        context,
        'INVALID_PROP',
        propPath,
        `Localized prop "${name}" must be authored through localizedProps.`,
        { nodeId: node.id, componentKey: node.componentKey }
      );
      return;
    }
    if (!control) {
      diagnostic(
        context,
        'UNKNOWN_PROP',
        propPath,
        `Unknown prop "${name}" for component "${component.key}".`,
        { nodeId: node.id, componentKey: node.componentKey }
      );
      return;
    }
    setEffectiveValue(name, value, propPath, true);
  });

  Object.entries(node.localizedProps ?? {}).forEach(([name, value]) => {
    const control = controls.get(name);
    const propPath = `${path}.localizedProps.${name}`;
    if (name === managedLocale) {
      diagnostic(
        context,
        'MANAGED_LOCALE_PROP',
        propPath,
        'Locale is controlled by the Koba execution environment.',
        { nodeId: node.id, componentKey: node.componentKey }
      );
      return;
    }
    if (
      isIdRefAlias(name) ||
      (control &&
        (isIdRefAlias(control.name) || isIdRefAlias(control.attribute)))
    ) {
      diagnostic(
        context,
        'INVALID_IDREF',
        propPath,
        `Localized prop "${name}" cannot contain a raw ID reference.`,
        { nodeId: node.id, componentKey: node.componentKey }
      );
      return;
    }
    if (isUnsafeScenarioPropName(name)) {
      diagnostic(
        context,
        'INVALID_PROP',
        propPath,
        `Localized prop "${name}" is not safe for scenario execution.`,
        { nodeId: node.id, componentKey: node.componentKey }
      );
      return;
    }
    if (!control) {
      diagnostic(
        context,
        'UNKNOWN_PROP',
        propPath,
        `Unknown localized prop "${name}" for component "${component.key}".`,
        { nodeId: node.id, componentKey: node.componentKey }
      );
      return;
    }
    if (!localizedNames.has(name)) {
      diagnostic(
        context,
        'INVALID_PROP',
        propPath,
        `Prop "${name}" is not declared as localized by its scenario profile.`,
        { nodeId: node.id, componentKey: node.componentKey }
      );
      return;
    }
    let valid = true;
    (['pt-BR', 'en-US', 'es'] as const).forEach((locale) => {
      if (
        !validateControlValue(
          control,
          value[locale],
          `${propPath}.${locale}`,
          context,
          node
        ) ||
        value[locale].trim().length === 0
      ) {
        valid = false;
        if (value[locale].trim().length === 0) {
          diagnostic(
            context,
            'INVALID_PROP',
            `${propPath}.${locale}`,
            `Localized prop "${name}" must be non-empty.`,
            { nodeId: node.id, componentKey: node.componentKey }
          );
        }
      }
    });
    if (valid) {
      localizedProps[name] = { ...value };
    }
  });

  component.props.forEach((control) => {
    const hasRaw = Object.hasOwn(props, control.name);
    const hasLocalized = Object.hasOwn(localizedProps, control.name);
    if (control.required && !hasRaw && !hasLocalized) {
      diagnostic(
        context,
        'INVALID_PROP',
        `${path}.props.${control.name}`,
        `Required prop "${control.name}" is missing.`,
        { nodeId: node.id, componentKey: node.componentKey }
      );
      return;
    }
    if (hasRaw) {
      validateControlValue(
        control,
        props[control.name],
        `${path}.props.${control.name}`,
        context,
        node
      );
    }
  });

  profile.urlPropNames.forEach((name) => {
    const value = ownRecordValue(props, name);
    if (typeof value === 'string' && !isSafeScenarioUrl(value)) {
      diagnostic(
        context,
        'UNSAFE_URL',
        `${path}.props.${name}`,
        `URL prop "${name}" is not an allowed relative or absolute URL.`,
        { nodeId: node.id, componentKey: node.componentKey }
      );
    }
    const localized = ownRecordValue(localizedProps, name);
    if (localized) {
      (['pt-BR', 'en-US', 'es'] as const).forEach((locale) => {
        if (!isSafeScenarioUrl(localized[locale])) {
          diagnostic(
            context,
            'UNSAFE_URL',
            `${path}.localizedProps.${name}.${locale}`,
            `Localized URL prop "${name}" is not an allowed relative or absolute URL.`,
            { nodeId: node.id, componentKey: node.componentKey }
          );
        }
      });
    }
  });

  profile.requiredLocalizedProps?.forEach((requirement) => {
    if (
      conditionMatches(requirement.when, props, localizedProps) &&
      !Object.hasOwn(localizedProps, requirement.prop)
    ) {
      diagnostic(
        context,
        'INVALID_PROP',
        `${path}.localizedProps.${requirement.prop}`,
        `Localized prop "${requirement.prop}" is required by the active component state.`,
        { nodeId: node.id, componentKey: node.componentKey }
      );
    }
  });

  return {
    props: Object.fromEntries(Object.entries(props)),
    localizedProps: Object.fromEntries(Object.entries(localizedProps))
  };
};

const validateAccessibleName = (
  node: ScenarioComponentNode,
  path: string,
  profile: ScenarioComponentProfile,
  resolved: ResolvedComponentProps,
  context: CompileContext
): void => {
  if (profile.nameRule.kind === 'decorative-allowed') {
    return;
  }
  const required =
    profile.nameRule.kind === 'required' ||
    conditionMatches(
      profile.nameRule.when,
      resolved.props,
      resolved.localizedProps
    );
  if (!required) {
    return;
  }

  let anyPresent = false;
  for (const name of profile.nameRule.namePropsByPrecedence) {
    if (Object.hasOwn(resolved.localizedProps, name)) {
      anyPresent = true;
      const localized = resolved.localizedProps[name];
      if (
        localized['pt-BR'].trim().length > 0 &&
        localized['en-US'].trim().length > 0 &&
        localized.es.trim().length > 0
      ) {
        return;
      }
      diagnostic(
        context,
        'ACCESSIBLE_NAME',
        `${path}.localizedProps.${name}`,
        `The first supplied accessible-name prop "${name}" must be non-empty in every locale.`,
        { nodeId: node.id, componentKey: node.componentKey }
      );
      return;
    }
    if (Object.hasOwn(resolved.props, name)) {
      const value = resolved.props[name];
      if (value === null) {
        continue;
      }
      anyPresent = true;
      if (typeof value === 'string' && value.trim().length > 0) {
        return;
      }
      diagnostic(
        context,
        'ACCESSIBLE_NAME',
        `${path}.props.${name}`,
        `The first supplied accessible-name prop "${name}" must be a non-empty string.`,
        { nodeId: node.id, componentKey: node.componentKey }
      );
      return;
    }
  }

  if (
    !anyPresent &&
    profile.nameRule.labelledBySatisfiesName &&
    node.relationships?.labelledBy
  ) {
    return;
  }
  diagnostic(
    context,
    'ACCESSIBLE_NAME',
    `${path}.localizedProps`,
    'Component requires a localized accessible name.',
    { nodeId: node.id, componentKey: node.componentKey }
  );
};

const validateBinding = (
  component: NormalizedCatalogComponent,
  runtime: KobaRuntime,
  path: string,
  node: ScenarioComponentNode,
  context: CompileContext
): ScenarioReadyRuntimeBinding | null => {
  const binding = component.runtimes?.[runtime] as RuntimeBinding | undefined;
  if (!binding || binding.available !== true) {
    diagnostic(
      context,
      'UNAVAILABLE_RUNTIME',
      path,
      `Component "${component.key}" is unavailable in ${runtime}.`,
      { nodeId: node.id, componentKey: node.componentKey }
    );
    return null;
  }

  let ready: ScenarioReadyRuntimeBinding | null = null;
  const hasValidTag = isScenarioCustomElementTag(component.tag);
  if (
    runtime === 'wc' &&
    hasValidTag &&
    isNonEmptyNormalized(binding.name) &&
    isNonEmptyNormalized(binding.selector) &&
    binding.packageName === '@gol-smiles/tangerina-web-core' &&
    binding.kind === 'custom-element' &&
    binding.name === component.tag &&
    binding.selector === component.tag &&
    binding.collectionExport === undefined
  ) {
    ready = {
      runtime,
      available: true,
      packageName: binding.packageName,
      kind: binding.kind,
      name: binding.name,
      selector: binding.selector
    };
  } else if (
    runtime === 'react' &&
    hasValidTag &&
    isNonEmptyNormalized(component.reactExport) &&
    isNonEmptyNormalized(binding.name) &&
    binding.packageName === '@gol-smiles/tangerina-react' &&
    binding.kind === 'named-export' &&
    binding.name === component.reactExport &&
    binding.selector === undefined &&
    binding.collectionExport === undefined
  ) {
    ready = {
      runtime,
      available: true,
      packageName: binding.packageName,
      kind: binding.kind,
      name: binding.name
    };
  } else if (
    runtime === 'angular' &&
    hasValidTag &&
    isNonEmptyNormalized(component.reactExport) &&
    isNonEmptyNormalized(binding.name) &&
    isNonEmptyNormalized(binding.selector) &&
    isNonEmptyNormalized(binding.collectionExport) &&
    binding.packageName === '@gol-smiles/tangerina-angular' &&
    binding.kind === 'directive' &&
    binding.name === component.reactExport &&
    binding.selector === component.tag &&
    binding.collectionExport === 'DIRECTIVES'
  ) {
    ready = {
      runtime,
      available: true,
      packageName: binding.packageName,
      kind: binding.kind,
      name: binding.name,
      selector: binding.selector,
      collectionExport: binding.collectionExport
    };
  }

  if (!ready) {
    diagnostic(
      context,
      'INVALID_RUNTIME_BINDING',
      path,
      `Component "${component.key}" has an incompatible ${runtime} binding.`,
      { nodeId: node.id, componentKey: node.componentKey }
    );
  }
  return ready;
};

const projectEvents = (
  component: NormalizedCatalogComponent,
  path: string,
  node: ScenarioComponentNode,
  context: CompileContext
): readonly ScenarioPlanEvent[] => {
  const events: ScenarioPlanEvent[] = [];
  const eventNames = new Set<string>();
  component.events.forEach((event, index) => {
    if (
      typeof event.event !== 'string' ||
      event.event.trim().length === 0 ||
      typeof event.reactProp !== 'string' ||
      event.reactProp.trim().length === 0
    ) {
      diagnostic(
        context,
        'INVALID_RUNTIME_BINDING',
        `${path}.events[${index}]`,
        'Component events require non-empty event and reactProp names.',
        { nodeId: node.id, componentKey: node.componentKey }
      );
      return;
    }
    const eventName = event.event.trim();
    if (eventNames.has(eventName)) {
      diagnostic(
        context,
        'INVALID_RUNTIME_BINDING',
        `${path}.events[${index}].event`,
        `Component event "${eventName}" is duplicated.`,
        { nodeId: node.id, componentKey: node.componentKey }
      );
      return;
    }
    eventNames.add(eventName);
    events.push({
      event: eventName,
      reactProp: event.reactProp.trim(),
      bubbles: event.bubbles === true,
      cancelable: event.cancelable === true,
      composed: event.composed === true
    });
  });
  return events;
};

const resolveRelationship = (
  relation: 'labelledBy' | 'describedBy',
  targetId: string,
  path: string,
  node: ScenarioComponentNode,
  context: CompileContext
): string | null => {
  const target = context.logicalTargets.get(targetId);
  if (!target) {
    diagnostic(
      context,
      'INVALID_IDREF',
      path,
      `Relationship target "${targetId}" does not exist.`,
      { nodeId: node.id, componentKey: node.componentKey }
    );
    return null;
  }
  if (target.kind === 'section') {
    const id = relation === 'labelledBy' ? target.titleId : target.descriptionId;
    if (id) {
      return id;
    }
  } else if (target.kind === 'heading' || target.kind === 'text') {
    return target.domId ?? null;
  }
  diagnostic(
    context,
    'INVALID_IDREF',
    path,
    `Relationship target "${targetId}" has no compatible textual content.`,
    { nodeId: node.id, componentKey: node.componentKey }
  );
  return null;
};

const resolveRelationships = (
  node: ScenarioComponentNode,
  path: string,
  profile: ScenarioComponentProfile,
  context: CompileContext
): Readonly<Partial<Record<'aria-labelledby' | 'aria-describedby', string>>> => {
  const attributes: Partial<
    Record<'aria-labelledby' | 'aria-describedby', string>
  > = {};
  (['labelledBy', 'describedBy'] as const).forEach((relation) => {
    const values = node.relationships?.[relation];
    if (!values) {
      return;
    }
    if (!profile.allowedRelationships.includes(relation)) {
      diagnostic(
        context,
        'INVALID_IDREF',
        `${path}.relationships.${relation}`,
        `Relationship "${relation}" is not allowed by this component profile.`,
        { nodeId: node.id, componentKey: node.componentKey }
      );
      return;
    }
    const resolved = values
      .map((target, index) =>
        resolveRelationship(
          relation,
          target,
          `${path}.relationships.${relation}[${index}]`,
          node,
          context
        )
      )
      .filter((value): value is string => value !== null);
    if (resolved.length === values.length) {
      attributes[
        relation === 'labelledBy' ? 'aria-labelledby' : 'aria-describedby'
      ] = resolved.join(' ');
    }
  });
  return attributes;
};

const compileChildren = (
  children: readonly ScenarioNode[],
  path: string,
  sectionLevel: number,
  context: CompileContext
): {
  readonly nodes: readonly ScenarioPlanNode[];
  readonly complete: boolean;
  readonly interactive: readonly InteractiveDescendant[];
} => {
  const results = children.map((child, index) =>
    compileNode(child, `${path}[${index}]`, sectionLevel, context)
  );
  return {
    nodes: results
      .map((result) => result.node)
      .filter((node): node is ScenarioPlanNode => node !== null),
    complete: results.every((result) => result.node !== null),
    interactive: results.flatMap((result) => result.interactive)
  };
};

const compileSlots = (
  slots: readonly ScenarioSlotNode[],
  path: string,
  sectionLevel: number,
  component: NormalizedCatalogComponent | undefined,
  owner: ScenarioComponentNode,
  context: CompileContext
): {
  readonly slots: readonly ScenarioPlanSlot[];
  readonly complete: boolean;
  readonly interactive: readonly InteractiveDescendant[];
} => {
  const allowedNames = new Set(component?.slots.map((slot) => slot.name) ?? []);
  const plans: ScenarioPlanSlot[] = [];
  const interactive: InteractiveDescendant[] = [];
  let complete = true;
  slots.forEach((slot, slotIndex) => {
    const slotPath = `${path}[${slotIndex}]`;
    if (component && !allowedNames.has(slot.name)) {
      complete = false;
      diagnostic(
        context,
        'UNKNOWN_SLOT',
        `${slotPath}.name`,
        `Component "${component.key}" does not declare slot "${slot.name}".`,
        { nodeId: owner.id, componentKey: owner.componentKey }
      );
    }
    const children = compileChildren(
      slot.children,
      `${slotPath}.children`,
      sectionLevel,
      context
    );
    interactive.push(...children.interactive);
    if (!children.complete) {
      complete = false;
      return;
    }
    plans.push({
      kind: 'slot',
      id: slot.id,
      name: slot.name,
      children: children.nodes as NonEmpty<ScenarioPlanNode>
    });
  });
  return { slots: plans, complete, interactive };
};

const compileComponent = (
  node: ScenarioComponentNode,
  path: string,
  sectionLevel: number,
  context: CompileContext
): CompiledNodeResult => {
  context.componentInstanceCount += 1;
  context.componentKeys.add(node.componentKey);
  const component = context.catalogByKey.get(node.componentKey);
  const profile = ownScenarioProfile(context.profiles, node.componentKey);
  const diagnosticCount = context.diagnostics.length;

  if (!component) {
    diagnostic(
      context,
      'UNKNOWN_COMPONENT',
      `${path}.componentKey`,
      `Unknown component "${node.componentKey}".`,
      { nodeId: node.id, componentKey: node.componentKey }
    );
  }
  if (component && !profile) {
    diagnostic(
      context,
      'MISSING_PROFILE',
      `${path}.componentKey`,
      `Component "${node.componentKey}" has no scenario authoring profile.`,
      { nodeId: node.id, componentKey: node.componentKey }
    );
  }

  let profileValid = false;
  if (component && profile) {
    const problems = scenarioProfileProblems(node.componentKey, profile, component);
    problems.forEach((problem, index) =>
      diagnostic(
        context,
        'INVALID_PROFILE',
        `${path}.profile[${index}]`,
        problem,
        { nodeId: node.id, componentKey: node.componentKey }
      )
    );
    profileValid = problems.length === 0;
  }

  const slots = compileSlots(
    node.slots ?? [],
    `${path}.slots`,
    sectionLevel,
    component,
    node,
    context
  );
  if (!component || !profile || !profileValid) {
    return { node: null, interactive: slots.interactive };
  }

  const localeBinding = environmentLocaleBinding(component);
  const resolved = resolveComponentProps(
    node,
    path,
    component,
    profile,
    localeBinding,
    context
  );
  const attributes = resolveRelationships(node, path, profile, context);
  validateAccessibleName(node, path, profile, resolved, context);
  const binding = validateBinding(
    component,
    context.runtime,
    `${path}.componentKey`,
    node,
    context
  );
  const events = projectEvents(component, path, node, context);

  if (
    profile.forbidInteractiveDescendantsWhen &&
    conditionMatches(
      profile.forbidInteractiveDescendantsWhen,
      resolved.props,
      resolved.localizedProps
    )
  ) {
    slots.interactive.forEach((descendant) =>
      diagnostic(
        context,
        'INTERACTIVE_DESCENDANT',
        descendant.path,
        `Interactive component "${descendant.componentKey}" cannot be nested inside active "${node.componentKey}".`,
        {
          nodeId: descendant.nodeId,
          componentKey: descendant.componentKey
        }
      )
    );
  }

  const ownInteractive: InteractiveDescendant[] = componentIsInteractive(
    profile,
    resolved
  )
    ? [{ nodeId: node.id, componentKey: node.componentKey, path }]
    : [];
  const interactive = [...ownInteractive, ...slots.interactive];
  if (
    context.diagnostics.length > diagnosticCount ||
    !slots.complete ||
    !binding
  ) {
    return { node: null, interactive };
  }

  const planComponent: ScenarioPlanComponent = {
    key: component.key,
    tag: component.tag,
    binding,
    localeBinding,
    events
  };
  return {
    node: {
      kind: 'component',
      id: node.id,
      domId: physicalId(context.definition, context.runtime, node.id),
      ...(node.span ? { span: { ...node.span } } : {}),
      component: planComponent,
      props: resolved.props,
      localizedProps: resolved.localizedProps,
      attributes,
      slots: slots.slots
    },
    interactive
  };
};

const compileNode = (
  node: ScenarioNode,
  path: string,
  sectionLevel: number,
  context: CompileContext
): CompiledNodeResult => {
  if (node.kind === 'component') {
    return compileComponent(node, path, sectionLevel, context);
  }

  const base = {
    id: node.id,
    domId: physicalId(context.definition, context.runtime, node.id),
    ...(node.span ? { span: { ...node.span } } : {})
  };
  if (node.kind === 'heading') {
    const headingLevel = sectionLevel + 1;
    if (headingLevel > 6) {
      diagnostic(
        context,
        'HEADING_OVERFLOW',
        path,
        `Heading "${node.id}" would render beyond h6.`,
        { nodeId: node.id }
      );
      return { node: null, interactive: [] };
    }
    return {
      node: {
        ...base,
        kind: 'heading',
        text: { ...node.text },
        headingLevel: headingLevel as 4 | 5 | 6
      },
      interactive: []
    };
  }
  if (node.kind === 'text') {
    return {
      node: { ...base, kind: 'text', as: node.as, text: { ...node.text } },
      interactive: []
    };
  }

  if (node.kind === 'section') {
    const headingLevel = sectionLevel + 1;
    if (headingLevel > 6) {
      diagnostic(
        context,
        'HEADING_OVERFLOW',
        path,
        `Section "${node.id}" would render beyond h6.`,
        { nodeId: node.id }
      );
      const descendants = compileChildren(
        node.children,
        `${path}.children`,
        headingLevel,
        context
      );
      return { node: null, interactive: descendants.interactive };
    }
    const children = compileChildren(
      node.children,
      `${path}.children`,
      headingLevel,
      context
    );
    return {
      node: children.complete
        ? ({
            ...base,
            kind: 'section',
            title: { ...node.title },
            ...(node.description
              ? { description: { ...node.description } }
              : {}),
            headingLevel: headingLevel as 3 | 4 | 5 | 6,
            children: children.nodes as NonEmpty<ScenarioPlanNode>
          } satisfies ScenarioPlanNode)
        : null,
      interactive: children.interactive
    };
  }

  const children = compileChildren(
    node.children,
    `${path}.children`,
    sectionLevel,
    context
  );
  if (!children.complete) {
    return { node: null, interactive: children.interactive };
  }
  if (node.kind === 'stack') {
    return {
      node: {
        ...base,
        kind: node.kind,
        gap: node.gap,
        ...(node.align ? { align: node.align } : {}),
        children: children.nodes as NonEmpty<ScenarioPlanNode>
      },
      interactive: children.interactive
    };
  }
  if (node.kind === 'row') {
    return {
      node: {
        ...base,
        kind: node.kind,
        gap: node.gap,
        ...(node.align ? { align: node.align } : {}),
        ...(node.justify ? { justify: node.justify } : {}),
        children: children.nodes as NonEmpty<ScenarioPlanNode>
      },
      interactive: children.interactive
    };
  }
  return {
    node: {
      ...base,
      kind: node.kind,
      gap: node.gap,
      children: children.nodes as NonEmpty<ScenarioPlanNode>
    },
    interactive: children.interactive
  };
};

const collectReferencedComponentKeys = (
  definition: ParsedScenarioDefinition
): readonly string[] => {
  const keys = new Set<string>();
  visitScenarioNodes(definition.root, (node) => {
    if (node.kind === 'component') {
      keys.add(node.componentKey);
    }
  });
  return [...keys].sort(compareUnicodeCodePoints);
};

const canonicalBoundedScenarioJson = (value: unknown): string =>
  canonicalScenarioJson(projectScenarioJsonWithLimits(value));

const compilerCacheKey = (
  definition: ParsedScenarioDefinition,
  catalog: readonly NormalizedCatalogComponent[],
  runtime: KobaRuntime,
  profiles: ScenarioComponentProfiles,
  options: ScenarioCompileOptions | undefined
): string | null => {
  if (!options) {
    return null;
  }
  const componentKeys = collectReferencedComponentKeys(definition);
  const catalogByKey = new Map(catalog.map((component) => [component.key, component]));
  const profileProjection = Object.fromEntries(
    componentKeys.map((key) => [key, ownScenarioProfile(profiles, key) ?? null])
  );
  const manifestProjection = componentKeys.map(
    (key) => catalogByKey.get(key) ?? null
  );
  try {
    return canonicalBoundedScenarioJson({
      compilerVersion: SCENARIO_COMPILER_VERSION,
      profileVersion: SCENARIO_PROFILE_VERSION,
      profileFingerprint: canonicalBoundedScenarioJson(profileProjection),
      definitionFingerprint: canonicalBoundedScenarioJson(definition),
      manifestProjectionFingerprint: canonicalBoundedScenarioJson({
        artifact: options.artifact,
        components: manifestProjection
      }),
      runtime
    });
  } catch {
    return null;
  }
};

const blockedResult = (
  diagnostics: readonly ScenarioDiagnostic[]
): ScenarioCompileResult => {
  const sorted = sortScenarioDiagnostics(diagnostics);
  return deepFreezeScenarioValue({
    status: 'blocked' as const,
    diagnostics: sorted as NonEmpty<ScenarioDiagnostic>
  });
};

export const compileScenarioWithProfiles = (
  definition: ParsedScenarioDefinition,
  catalog: readonly NormalizedCatalogComponent[],
  runtime: KobaRuntime,
  profiles: ScenarioComponentProfiles,
  options?: ScenarioCompileOptions
): ScenarioCompileResult => {
  const cacheKey = compilerCacheKey(
    definition,
    catalog,
    runtime,
    profiles,
    options
  );
  if (cacheKey) {
    const cached = readyCache.get(cacheKey);
    if (cached) {
      return cached;
    }
  }

  const context: CompileContext = {
    definition,
    catalogByKey: new Map(catalog.map((component) => [component.key, component])),
    runtime,
    profiles,
    diagnostics: [],
    logicalTargets: new Map(),
    physicalIds: new Set(),
    componentKeys: new Set(),
    componentInstanceCount: 0
  };
  indexNode(definition.root, '$.root', context);
  const compiled = compileNode(definition.root, '$.root', 2, context);
  const sorted = sortScenarioDiagnostics(context.diagnostics);
  const errors = sorted.filter((item) => item.severity === 'error');
  if (errors.length > 0 || !compiled.node) {
    return blockedResult(sorted);
  }

  const warnings = sorted.filter((item) => item.severity === 'warning');
  const projection = {
    schemaVersion: 1 as const,
    compilerVersion: SCENARIO_COMPILER_VERSION,
    profileVersion: SCENARIO_PROFILE_VERSION,
    scenarioKey: definition.key,
    runtime,
    uniqueComponentCount: context.componentKeys.size,
    componentInstanceCount: context.componentInstanceCount,
    root: compiled.node,
    warnings
  };
  try {
    projectScenarioJsonWithLimits(projection);
  } catch (error) {
    diagnostic(
      context,
      'INVALID_VALUE',
      '$.plan',
      error instanceof Error
        ? error.message
        : 'Compiled scenario plan exceeds its JSON safety budget.'
    );
    return blockedResult(context.diagnostics);
  }
  const plan: ScenarioRenderPlan = deepFreezeScenarioValue({
    ...projection,
    fingerprint: canonicalBoundedScenarioJson(projection)
  });
  const result: ScenarioCompileResult = deepFreezeScenarioValue({
    status: 'ready' as const,
    plan,
    diagnostics: plan.warnings
  });
  if (cacheKey) {
    readyCache.set(cacheKey, result);
  }
  return result;
};

export const compileScenario = (
  definition: ParsedScenarioDefinition,
  catalog: readonly NormalizedCatalogComponent[],
  runtime: KobaRuntime,
  options?: ScenarioCompileOptions
): ScenarioCompileResult =>
  compileScenarioWithProfiles(
    definition,
    catalog,
    runtime,
    SCENARIO_COMPONENT_PROFILES,
    options
  );

export const clearScenarioCompilerCacheForTests = (): void => {
  readyCache.clear();
};
