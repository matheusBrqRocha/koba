import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const toPascalCase = (tag) =>
  tag
    .split('-')
    .filter(Boolean)
    .map((segment) => segment[0].toUpperCase() + segment.slice(1))
    .join('');

const toTitleCase = (tag) =>
  tag
    .replace(/^tgr-/, '')
    .split('-')
    .filter(Boolean)
    .map((segment) => segment[0].toUpperCase() + segment.slice(1))
    .join(' ');

const stripQuotes = (raw) => {
  if (typeof raw !== 'string') return raw;
  const trimmed = raw.trim();
  const match = trimmed.match(/^['"]([\s\S]*)['"]$/);
  return match ? match[1] : trimmed;
};

const deriveControlSpec = (prop) => {
  const values = Array.isArray(prop.values) ? prop.values : [];
  const literalValues = [...new Set(values.filter((value) => 'value' in value).map((value) => String(value.value)))];
  const hasBoolean = values.some((value) => value.type === 'boolean');
  const hasNumber = values.some((value) => value.type === 'number');
  const isPlainString =
    values.length > 0 &&
    values.every((value) => value.type === 'string' || value.type === 'undefined') &&
    literalValues.length === 0;

  if (literalValues.length >= 2) {
    const defaultValue = stripQuotes(prop.default);
    return {
      name: prop.name,
      kind: 'select',
      default: literalValues.includes(defaultValue) ? defaultValue : literalValues[0],
      options: literalValues,
      docs: prop.docs || undefined
    };
  }

  if (hasBoolean) {
    return { name: prop.name, kind: 'toggle', default: prop.default === 'true', docs: prop.docs || undefined };
  }

  if (hasNumber && literalValues.length === 0) {
    const parsed = Number(prop.default);
    return { name: prop.name, kind: 'number', default: Number.isFinite(parsed) ? parsed : 0, docs: prop.docs || undefined };
  }

  if (isPlainString || prop.type === 'string') {
    const defaultValue = stripQuotes(prop.default);
    return {
      name: prop.name,
      kind: 'text',
      default: defaultValue === undefined || defaultValue === 'undefined' ? '' : defaultValue,
      docs: prop.docs || undefined
    };
  }

  return { name: prop.name, kind: 'json', default: prop.default ?? null, docs: prop.docs || undefined };
};

const deriveEventSpec = (event) => ({
  event: event.event,
  reactProp: `on${event.event[0].toUpperCase()}${event.event.slice(1)}`
});

const extractBalancedBlock = (source, afterIndex) => {
  const start = source.indexOf('{', afterIndex);
  if (start === -1) return null;
  let depth = 0;
  for (let i = start; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  return null;
};

const safeEvalObjectLiteral = (code) => {
  try {
    // Object-literal-only source from a local .stories.ts file, not user input.
    return new Function(`return (${code});`)();
  } catch {
    return null;
  }
};

const extractTemplateConst = (source, identifier) => {
  const match = source.match(new RegExp(`const\\s+${identifier}\\s*=\\s*html\`([\\s\\S]*?)\`\\s*;`));
  return match ? match[1] : null;
};

const resolveTemplateRefs = (template, source, depth = 0) => {
  if (depth > 2) return template;
  return template.replace(/\$\{\s*([a-zA-Z_$][\w$]*)\s*\}/g, (_, identifier) => {
    const nested = extractTemplateConst(source, identifier);
    return nested ? resolveTemplateRefs(nested, source, depth + 1).trim() : '';
  });
};

const extractSlotDefaultContent = (source, tag) => {
  const renderIndex = source.indexOf('render:');
  if (renderIndex === -1) return {};

  const templateStart = source.indexOf('html`', renderIndex);
  if (templateStart === -1) return {};
  const bodyStart = templateStart + 'html`'.length;
  const bodyEnd = source.indexOf('`', bodyStart);
  if (bodyEnd === -1) return {};
  const template = source.slice(bodyStart, bodyEnd);

  const tagPattern = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i');
  const match = template.match(tagPattern);
  if (!match) return {};

  const inner = resolveTemplateRefs(match[1], source).trim();
  return inner ? { '': inner } : {};
};

const extractStoryOverlay = (storyPath, tag) => {
  if (!existsSync(storyPath)) {
    return { args: null, argTypes: null, slotContent: {} };
  }

  const source = readFileSync(storyPath, 'utf-8');

  const argsIndex = source.indexOf('args:');
  const argsBlock = argsIndex === -1 ? null : extractBalancedBlock(source, argsIndex);
  const args = argsBlock ? safeEvalObjectLiteral(argsBlock) : null;

  const argTypesIndex = source.indexOf('argTypes:');
  const argTypesBlock = argTypesIndex === -1 ? null : extractBalancedBlock(source, argTypesIndex);
  const argTypes = argTypesBlock ? safeEvalObjectLiteral(argTypesBlock) : null;

  return { args, argTypes, slotContent: extractSlotDefaultContent(source, tag) };
};

const applyArgTypesOverlay = (props, argTypes) => {
  if (!argTypes) return props;
  return props.map((prop) => {
    const overlay = argTypes[prop.name];
    if (!overlay || !Array.isArray(overlay.options)) return prop;
    return { ...prop, options: overlay.options.map(String) };
  });
};

const deriveDescription = (component) =>
  (component.docs || component.readme || '')
    .split('\n')
    .find((line) => line.trim() && !line.trim().startsWith('#'))
    ?.trim() ?? '';

const buildComponentEntry = (component, storiesDir) => {
  const storyPath = join(storiesDir, component.tag, `${component.tag}.stories.ts`);
  const overlay = extractStoryOverlay(storyPath, component.tag);

  const props = applyArgTypesOverlay((component.props ?? []).map(deriveControlSpec), overlay.argTypes);
  const events = (component.events ?? []).map(deriveEventSpec);
  const slots = (component.slots ?? []).map((slot) => ({
    name: slot.name ?? '',
    docs: slot.docs || undefined,
    defaultContent: overlay.slotContent[slot.name ?? ''] ?? ''
  }));

  const initialArgs = {
    ...Object.fromEntries(props.map((prop) => [prop.name, prop.default])),
    ...(overlay.args ?? {})
  };

  return {
    key: component.tag.replace(/^tgr-/, ''),
    tag: component.tag,
    name: toTitleCase(component.tag),
    description: deriveDescription(component),
    reactExport: toPascalCase(component.tag),
    props,
    events,
    slots,
    initialArgs
  };
};

/**
 * Derives Koba's whole component catalog from the DS's own build output —
 * the Stencil manifest (docs.json) plus, when present, each component's
 * .stories.ts (Storybook args/argTypes/slot seed). No per-component code.
 */
export const buildCatalog = (docsJson, storiesDir) => {
  const components = Array.isArray(docsJson?.components) ? docsJson.components : [];
  return components.map((component) => buildComponentEntry(component, storiesDir));
};
