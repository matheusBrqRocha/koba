import {
  compareUnicodeCodePoints,
  deepFreezeScenarioValue,
  isScenarioPlainRecord as isRecord,
  projectScenarioJson,
  ScenarioJsonProjectionError
} from './json';
import { SCENARIO_V1_LOCALES } from './types';
import type {
  NonEmpty,
  ParsedScenarioDefinition,
  ScenarioAlign,
  ScenarioComponentNode,
  ScenarioDefinition,
  ScenarioDiagnostic,
  ScenarioDiagnosticCode,
  ScenarioGap,
  ScenarioGridNode,
  ScenarioHeadingNode,
  ScenarioJsonValue,
  ScenarioLocalizedText,
  ScenarioNode,
  ScenarioNodeBase,
  ScenarioParseResult,
  ScenarioRelationships,
  ScenarioRowNode,
  ScenarioSectionNode,
  ScenarioSlotNode,
  ScenarioSpan,
  ScenarioSpanSpec,
  ScenarioStackNode,
  ScenarioTextNode
} from './types';

const SCENARIO_ID_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const MAX_SCENARIO_DEPTH = 12;
const MAX_SCENARIO_NODES = 200;
const GAPS = new Set<ScenarioGap>(['none', 'xs', 'sm', 'md', 'lg', 'xl']);
const ALIGNS = new Set<ScenarioAlign>(['start', 'center', 'end', 'stretch']);
const JUSTIFY = new Set(['start', 'center', 'end', 'between'] as const);
const TEXT_ELEMENTS = new Set(['p', 'span', 'strong', 'small'] as const);
const UNSAFE_PROP_NAMES = new Set([
  'class',
  'classname',
  'dangerouslysetinnerhtml',
  'innerhtml',
  'role',
  'style',
  'tabindex'
]);

type UnknownRecord = Record<string, unknown>;

interface ParseContext {
  readonly diagnostics: ScenarioDiagnostic[];
  readonly ids: Set<string>;
  nodeCount: number;
}

interface NodePosition {
  readonly depth: number;
  readonly parentKind: ScenarioNode['kind'] | 'slot' | 'root';
  readonly root: boolean;
}

const diagnostic = (
  context: ParseContext,
  code: ScenarioDiagnosticCode,
  path: string,
  message: string,
  metadata: Pick<ScenarioDiagnostic, 'nodeId' | 'componentKey'> = {}
): void => {
  context.diagnostics.push({
    severity: 'error',
    code,
    path,
    ...metadata,
    message
  });
};

const rejectUnknownFields = (
  source: UnknownRecord,
  allowed: readonly string[],
  path: string,
  context: ParseContext
): void => {
  const accepted = new Set(allowed);
  Object.keys(source).forEach((field) => {
    if (!accepted.has(field)) {
      diagnostic(
        context,
        'UNKNOWN_FIELD',
        `${path}.${field}`,
        `Field "${field}" is not allowed.`
      );
    }
  });
};

const requiredString = (
  value: unknown,
  path: string,
  context: ParseContext,
  options: { readonly trim?: boolean; readonly pattern?: RegExp } = {}
): string | null => {
  if (typeof value !== 'string') {
    diagnostic(context, 'INVALID_VALUE', path, 'Expected a string.');
    return null;
  }
  const normalized = options.trim ? value.trim() : value;
  if (normalized.trim().length === 0) {
    diagnostic(context, 'INVALID_VALUE', path, 'Expected a non-empty string.');
    return null;
  }
  if (options.pattern && !options.pattern.test(normalized)) {
    diagnostic(
      context,
      'INVALID_VALUE',
      path,
      'Expected a canonical lowercase kebab-case identifier.'
    );
    return null;
  }
  return normalized;
};

const parseId = (
  value: unknown,
  path: string,
  context: ParseContext
): string | null => {
  const id = requiredString(value, path, context, {
    pattern: SCENARIO_ID_PATTERN
  });
  if (!id) {
    return null;
  }
  if (context.ids.has(id)) {
    diagnostic(context, 'DUPLICATE_ID', path, `Scenario node ID "${id}" is duplicated.`, {
      nodeId: id
    });
    return null;
  }
  context.ids.add(id);
  return id;
};

const parseLocalizedText = (
  value: unknown,
  path: string,
  context: ParseContext
): ScenarioLocalizedText | null => {
  if (!isRecord(value)) {
    diagnostic(context, 'INVALID_VALUE', path, 'Expected a localized text record.');
    return null;
  }
  rejectUnknownFields(value, SCENARIO_V1_LOCALES, path, context);
  const localized = {} as Record<(typeof SCENARIO_V1_LOCALES)[number], string>;
  let valid = Object.keys(value).length === SCENARIO_V1_LOCALES.length;
  SCENARIO_V1_LOCALES.forEach((locale) => {
    const text = requiredString(value[locale], `${path}.${locale}`, context);
    if (text === null) {
      valid = false;
      return;
    }
    localized[locale] = text;
  });
  return valid ? localized : null;
};

const parseSpan = (
  value: unknown,
  path: string,
  context: ParseContext
): ScenarioSpanSpec | null => {
  if (!isRecord(value)) {
    diagnostic(context, 'INVALID_VALUE', path, 'Expected a responsive span record.');
    return null;
  }
  rejectUnknownFields(value, ['md', 'lg'], path, context);
  const result: { md?: ScenarioSpan; lg?: ScenarioSpan } = {};
  let valid = true;
  (['md', 'lg'] as const).forEach((breakpoint) => {
    if (!Object.hasOwn(value, breakpoint)) {
      return;
    }
    const span = value[breakpoint];
    if (!Number.isInteger(span) || (span as number) < 1 || (span as number) > 12) {
      diagnostic(
        context,
        'INVALID_VALUE',
        `${path}.${breakpoint}`,
        'Expected an integer span from 1 through 12.'
      );
      valid = false;
      return;
    }
    result[breakpoint] = span as ScenarioSpan;
  });
  return valid ? result : null;
};

const parseNodeBase = (
  source: UnknownRecord,
  path: string,
  context: ParseContext,
  position: NodePosition
): ScenarioNodeBase | null => {
  const id = parseId(source.id, `${path}.id`, context);
  let span: ScenarioSpanSpec | null | undefined;
  if (Object.hasOwn(source, 'span')) {
    if (position.root || position.parentKind !== 'grid') {
      diagnostic(
        context,
        'INVALID_NESTING',
        `${path}.span`,
        'Span is allowed only on a direct grid child.'
      );
      span = null;
    } else {
      span = parseSpan(source.span, `${path}.span`, context);
    }
  }
  if (!id || span === null) {
    return null;
  }
  return span === undefined ? { id } : { id, span };
};

const countNode = (
  path: string,
  context: ParseContext,
  depth: number
): boolean => {
  context.nodeCount += 1;
  let valid = true;
  if (context.nodeCount === MAX_SCENARIO_NODES + 1) {
    diagnostic(
      context,
      'NODE_LIMIT',
      path,
      `Scenario exceeds the ${MAX_SCENARIO_NODES}-node limit.`
    );
    valid = false;
  }
  if (depth > MAX_SCENARIO_DEPTH) {
    diagnostic(
      context,
      'DEPTH_LIMIT',
      path,
      `Scenario exceeds the depth limit of ${MAX_SCENARIO_DEPTH}.`
    );
    valid = false;
  }
  return valid;
};

const parseChildren = (
  value: unknown,
  path: string,
  context: ParseContext,
  position: Omit<NodePosition, 'root'>
): NonEmpty<ScenarioNode> | null => {
  if (!Array.isArray(value) || value.length === 0) {
    diagnostic(context, 'INVALID_VALUE', path, 'Expected at least one child node.');
    return null;
  }
  const children = value.map((child, index) =>
    parseNode(child, `${path}[${index}]`, context, {
      ...position,
      root: false
    })
  );
  return children.every((child): child is ScenarioNode => child !== null)
    ? (children as unknown as NonEmpty<ScenarioNode>)
    : null;
};

const parseEnum = <T extends string>(
  value: unknown,
  accepted: ReadonlySet<T>,
  path: string,
  context: ParseContext
): T | null => {
  if (typeof value !== 'string' || !accepted.has(value as T)) {
    diagnostic(
      context,
      'INVALID_VALUE',
      path,
      `Expected one of: ${[...accepted].join(', ')}.`
    );
    return null;
  }
  return value as T;
};

const parseSection = (
  source: UnknownRecord,
  path: string,
  context: ParseContext,
  position: NodePosition
): ScenarioSectionNode | null => {
  rejectUnknownFields(
    source,
    ['kind', 'id', 'span', 'title', 'description', 'children'],
    path,
    context
  );
  const base = parseNodeBase(source, path, context, position);
  const title = parseLocalizedText(source.title, `${path}.title`, context);
  const description = Object.hasOwn(source, 'description')
    ? parseLocalizedText(source.description, `${path}.description`, context)
    : undefined;
  const children = parseChildren(source.children, `${path}.children`, context, {
    depth: position.depth + 1,
    parentKind: 'section'
  });
  if (!base || !title || description === null || !children) {
    return null;
  }
  return description === undefined
    ? { ...base, kind: 'section', title, children }
    : { ...base, kind: 'section', title, description, children };
};

const parseHeading = (
  source: UnknownRecord,
  path: string,
  context: ParseContext,
  position: NodePosition
): ScenarioHeadingNode | null => {
  rejectUnknownFields(source, ['kind', 'id', 'span', 'text'], path, context);
  const base = parseNodeBase(source, path, context, position);
  const text = parseLocalizedText(source.text, `${path}.text`, context);
  return base && text ? { ...base, kind: 'heading', text } : null;
};

const parseText = (
  source: UnknownRecord,
  path: string,
  context: ParseContext,
  position: NodePosition
): ScenarioTextNode | null => {
  rejectUnknownFields(source, ['kind', 'id', 'span', 'as', 'text'], path, context);
  const base = parseNodeBase(source, path, context, position);
  const as = parseEnum(source.as, TEXT_ELEMENTS, `${path}.as`, context);
  const text = parseLocalizedText(source.text, `${path}.text`, context);
  return base && as && text ? { ...base, kind: 'text', as, text } : null;
};

const parseLayout = (
  kind: 'stack' | 'row' | 'grid',
  source: UnknownRecord,
  path: string,
  context: ParseContext,
  position: NodePosition
): ScenarioStackNode | ScenarioRowNode | ScenarioGridNode | null => {
  const allowed =
    kind === 'grid'
      ? ['kind', 'id', 'span', 'gap', 'children']
      : kind === 'stack'
        ? ['kind', 'id', 'span', 'gap', 'align', 'children']
        : ['kind', 'id', 'span', 'gap', 'align', 'justify', 'children'];
  rejectUnknownFields(source, allowed, path, context);
  const base = parseNodeBase(source, path, context, position);
  const gap = parseEnum(source.gap, GAPS, `${path}.gap`, context);
  const align = Object.hasOwn(source, 'align')
    ? parseEnum(source.align, ALIGNS, `${path}.align`, context)
    : undefined;
  const justify = Object.hasOwn(source, 'justify')
    ? parseEnum(source.justify, JUSTIFY, `${path}.justify`, context)
    : undefined;
  const children = parseChildren(source.children, `${path}.children`, context, {
    depth: position.depth + 1,
    parentKind: kind
  });
  if (!base || !gap || align === null || justify === null || !children) {
    return null;
  }
  if (kind === 'grid') {
    return { ...base, kind, gap, children };
  }
  if (kind === 'stack') {
    return align === undefined
      ? { ...base, kind, gap, children }
      : { ...base, kind, gap, align, children };
  }
  return {
    ...base,
    kind,
    gap,
    ...(align === undefined ? {} : { align }),
    ...(justify === undefined ? {} : { justify }),
    children
  };
};

const normalizedUnsafePropName = (name: string): string =>
  name.replace(/[-_]/g, '').toLowerCase();

const isUnsafePropName = (name: string): boolean => {
  const normalized = normalizedUnsafePropName(name);
  return normalized.startsWith('on') || UNSAFE_PROP_NAMES.has(normalized);
};

const parseProps = (
  value: unknown,
  path: string,
  context: ParseContext
): Readonly<Record<string, ScenarioJsonValue>> | null => {
  if (!isRecord(value)) {
    diagnostic(context, 'INVALID_VALUE', path, 'Expected a props record.');
    return null;
  }
  const entries: Array<readonly [string, ScenarioJsonValue]> = [];
  let valid = true;
  Object.entries(value).forEach(([name, propValue]) => {
    if (name.trim().length === 0 || isUnsafePropName(name)) {
      diagnostic(
        context,
        'INVALID_PROP',
        `${path}.${name || '<empty>'}`,
        `Prop "${name}" is not allowed in a scenario definition.`
      );
      valid = false;
      return;
    }
    try {
      entries.push([name, projectScenarioJson(propValue)]);
    } catch (error) {
      diagnostic(
        context,
        'INVALID_PROP',
        `${path}.${name}`,
        error instanceof Error ? error.message : 'Prop is not JSON-safe.'
      );
      valid = false;
    }
  });
  return valid ? Object.fromEntries(entries) : null;
};

const parseLocalizedProps = (
  value: unknown,
  path: string,
  context: ParseContext
): Readonly<Record<string, ScenarioLocalizedText>> | null => {
  if (!isRecord(value)) {
    diagnostic(context, 'INVALID_VALUE', path, 'Expected a localized props record.');
    return null;
  }
  const entries: Array<readonly [string, ScenarioLocalizedText]> = [];
  let valid = true;
  Object.entries(value).forEach(([name, localizedValue]) => {
    if (name.trim().length === 0 || isUnsafePropName(name)) {
      diagnostic(
        context,
        'INVALID_PROP',
        `${path}.${name || '<empty>'}`,
        `Localized prop "${name}" is not allowed.`
      );
      valid = false;
      return;
    }
    const localized = parseLocalizedText(localizedValue, `${path}.${name}`, context);
    if (!localized) {
      valid = false;
      return;
    }
    entries.push([name, localized]);
  });
  return valid ? Object.fromEntries(entries) : null;
};

const parseRelationshipTargets = (
  value: unknown,
  path: string,
  context: ParseContext
): NonEmpty<string> | null => {
  if (!Array.isArray(value) || value.length === 0) {
    diagnostic(context, 'INVALID_VALUE', path, 'Expected at least one target ID.');
    return null;
  }
  const targets = value.map((target, index) =>
    requiredString(target, `${path}[${index}]`, context, {
      pattern: SCENARIO_ID_PATTERN
    })
  );
  return targets.every((target): target is string => target !== null)
    ? (targets as unknown as NonEmpty<string>)
    : null;
};

const parseRelationships = (
  value: unknown,
  path: string,
  context: ParseContext
): ScenarioRelationships | null => {
  if (!isRecord(value)) {
    diagnostic(context, 'INVALID_VALUE', path, 'Expected a relationships record.');
    return null;
  }
  rejectUnknownFields(value, ['labelledBy', 'describedBy'], path, context);
  const labelledBy = Object.hasOwn(value, 'labelledBy')
    ? parseRelationshipTargets(value.labelledBy, `${path}.labelledBy`, context)
    : undefined;
  const describedBy = Object.hasOwn(value, 'describedBy')
    ? parseRelationshipTargets(value.describedBy, `${path}.describedBy`, context)
    : undefined;
  if (labelledBy === null || describedBy === null) {
    return null;
  }
  return {
    ...(labelledBy === undefined ? {} : { labelledBy }),
    ...(describedBy === undefined ? {} : { describedBy })
  };
};

const parseSlot = (
  value: unknown,
  path: string,
  context: ParseContext,
  depth: number
): ScenarioSlotNode | null => {
  const counted = countNode(path, context, depth);
  if (!isRecord(value)) {
    diagnostic(context, 'INVALID_VALUE', path, 'Expected a slot node.');
    return null;
  }
  rejectUnknownFields(value, ['kind', 'id', 'name', 'children'], path, context);
  if (value.kind !== 'slot') {
    diagnostic(context, 'INVALID_NESTING', `${path}.kind`, 'Expected a slot node.');
  }
  const id = parseId(value.id, `${path}.id`, context);
  if (typeof value.name !== 'string') {
    diagnostic(context, 'INVALID_VALUE', `${path}.name`, 'Expected a slot name string.');
  }
  const children = parseChildren(value.children, `${path}.children`, context, {
    depth: depth + 1,
    parentKind: 'slot'
  });
  return counted && value.kind === 'slot' && id && typeof value.name === 'string' && children
    ? { kind: 'slot', id, name: value.name, children }
    : null;
};

const parseSlots = (
  value: unknown,
  path: string,
  context: ParseContext,
  depth: number
): readonly ScenarioSlotNode[] | null => {
  if (!Array.isArray(value)) {
    diagnostic(context, 'INVALID_VALUE', path, 'Expected a slots array.');
    return null;
  }
  const names = new Set<string>();
  const slots = value.map((slotValue, index) => {
    const slot = parseSlot(slotValue, `${path}[${index}]`, context, depth);
    if (slot && names.has(slot.name)) {
      diagnostic(
        context,
        'DUPLICATE_SLOT',
        `${path}[${index}].name`,
        `Slot name "${slot.name}" is duplicated.`,
        { nodeId: slot.id }
      );
      return null;
    }
    if (slot) {
      names.add(slot.name);
    }
    return slot;
  });
  return slots.every((slot): slot is ScenarioSlotNode => slot !== null)
    ? slots
    : null;
};

const parseComponent = (
  source: UnknownRecord,
  path: string,
  context: ParseContext,
  position: NodePosition
): ScenarioComponentNode | null => {
  rejectUnknownFields(
    source,
    ['kind', 'id', 'span', 'componentKey', 'props', 'localizedProps', 'relationships', 'slots'],
    path,
    context
  );
  const base = parseNodeBase(source, path, context, position);
  const componentKey = requiredString(source.componentKey, `${path}.componentKey`, context, {
    pattern: SCENARIO_ID_PATTERN
  });
  const props = Object.hasOwn(source, 'props')
    ? parseProps(source.props, `${path}.props`, context)
    : undefined;
  const localizedProps = Object.hasOwn(source, 'localizedProps')
    ? parseLocalizedProps(source.localizedProps, `${path}.localizedProps`, context)
    : undefined;
  const relationships = Object.hasOwn(source, 'relationships')
    ? parseRelationships(source.relationships, `${path}.relationships`, context)
    : undefined;
  const slots = Object.hasOwn(source, 'slots')
    ? parseSlots(source.slots, `${path}.slots`, context, position.depth + 1)
    : undefined;
  if (
    !base ||
    !componentKey ||
    props === null ||
    localizedProps === null ||
    relationships === null ||
    slots === null
  ) {
    return null;
  }
  return {
    ...base,
    kind: 'component',
    componentKey,
    ...(props === undefined ? {} : { props }),
    ...(localizedProps === undefined ? {} : { localizedProps }),
    ...(relationships === undefined ? {} : { relationships }),
    ...(slots === undefined ? {} : { slots })
  };
};

const parseNode = (
  value: unknown,
  path: string,
  context: ParseContext,
  position: NodePosition
): ScenarioNode | null => {
  const counted = countNode(path, context, position.depth);
  if (!isRecord(value)) {
    diagnostic(context, 'INVALID_VALUE', path, 'Expected a scenario node.');
    return null;
  }
  if (typeof value.kind !== 'string') {
    diagnostic(context, 'INVALID_VALUE', `${path}.kind`, 'Expected a node kind.');
    return null;
  }
  if (value.kind === 'slot') {
    diagnostic(
      context,
      'INVALID_NESTING',
      `${path}.kind`,
      'Slot nodes are allowed only inside component.slots.'
    );
    return null;
  }
  const parsed = (() => {
    switch (value.kind) {
      case 'section':
        return parseSection(value, path, context, position);
      case 'heading':
        return parseHeading(value, path, context, position);
      case 'text':
        return parseText(value, path, context, position);
      case 'stack':
      case 'row':
      case 'grid':
        return parseLayout(value.kind, value, path, context, position);
      case 'component':
        return parseComponent(value, path, context, position);
      default:
        diagnostic(
          context,
          'INVALID_VALUE',
          `${path}.kind`,
          `Unknown scenario node kind "${value.kind}".`
        );
        return null;
    }
  })();
  return counted ? parsed : null;
};

export const sortScenarioDiagnostics = (
  diagnostics: readonly ScenarioDiagnostic[]
): readonly ScenarioDiagnostic[] =>
  [...diagnostics].sort((left, right) => {
    const fields: readonly [string, string][] = [
      [left.path, right.path],
      [left.code, right.code],
      [left.nodeId ?? '', right.nodeId ?? ''],
      [left.componentKey ?? '', right.componentKey ?? ''],
      [left.severity, right.severity],
      [left.message, right.message]
    ];
    for (const [leftValue, rightValue] of fields) {
      const comparison = compareUnicodeCodePoints(leftValue, rightValue);
      if (comparison !== 0) {
        return comparison;
      }
    }
    return 0;
  });

const asBlockedResult = (
  diagnostics: readonly ScenarioDiagnostic[]
): ScenarioParseResult => ({
  status: 'blocked',
  diagnostics: sortScenarioDiagnostics(diagnostics) as NonEmpty<ScenarioDiagnostic>
});

export const parseScenario = (value: unknown): ScenarioParseResult => {
  const context: ParseContext = {
    diagnostics: [],
    ids: new Set(),
    nodeCount: 0
  };
  let projected: ScenarioJsonValue;
  try {
    projected = projectScenarioJson(value);
  } catch (error) {
    const path = error instanceof ScenarioJsonProjectionError ? error.path : '$';
    diagnostic(
      context,
      path.includes('.props.') ? 'INVALID_PROP' : 'INVALID_VALUE',
      path,
      error instanceof Error ? error.message : 'Scenario definition is not JSON-safe.'
    );
    return asBlockedResult(context.diagnostics);
  }
  if (!isRecord(projected)) {
    diagnostic(context, 'INVALID_VALUE', '$', 'Expected a scenario definition record.');
    return asBlockedResult(context.diagnostics);
  }
  const source = projected;
  rejectUnknownFields(
    source,
    ['schemaVersion', 'key', 'name', 'description', 'category', 'tags', 'root'],
    '$',
    context
  );
  if (source.schemaVersion !== 1) {
    diagnostic(context, 'SCHEMA_VERSION', '$.schemaVersion', 'Expected schemaVersion 1.');
  }
  const key = requiredString(source.key, '$.key', context, {
    pattern: SCENARIO_ID_PATTERN
  });
  const name = requiredString(source.name, '$.name', context, { trim: true });
  const description = requiredString(source.description, '$.description', context, {
    trim: true
  });
  const category = requiredString(source.category, '$.category', context, { trim: true });

  const tags: string[] = [];
  if (!Array.isArray(source.tags)) {
    diagnostic(context, 'INVALID_VALUE', '$.tags', 'Expected a tags array.');
  } else {
    const normalizedTags = new Set<string>();
    source.tags.forEach((tagValue, index) => {
      const tag = requiredString(tagValue, `$.tags[${index}]`, context, { trim: true });
      if (!tag) {
        return;
      }
      const identity = tag.toLowerCase();
      if (normalizedTags.has(identity)) {
        diagnostic(
          context,
          'INVALID_VALUE',
          `$.tags[${index}]`,
          `Tag "${tag}" is duplicated.`
        );
        return;
      }
      normalizedTags.add(identity);
      tags.push(tag);
    });
  }

  let root: ScenarioSectionNode | null = null;
  if (!isRecord(source.root) || source.root.kind !== 'section') {
    diagnostic(context, 'INVALID_NESTING', '$.root', 'Scenario root must be a section node.');
  } else {
    root = parseNode(source.root, '$.root', context, {
      depth: 1,
      parentKind: 'root',
      root: true
    }) as ScenarioSectionNode | null;
  }

  if (
    context.diagnostics.length > 0 ||
    source.schemaVersion !== 1 ||
    !key ||
    !name ||
    !description ||
    !category ||
    !Array.isArray(source.tags) ||
    !root
  ) {
    return asBlockedResult(context.diagnostics);
  }

  const definition: ScenarioDefinition = {
    schemaVersion: 1,
    key,
    name,
    description,
    category,
    tags,
    root
  };
  return {
    status: 'parsed',
    definition: deepFreezeScenarioValue(definition) as ParsedScenarioDefinition
  };
};
