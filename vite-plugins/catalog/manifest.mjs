import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { assertKobaManifest } from './validate-manifest.mjs';

export const KOBA_MANIFEST_SCHEMA_VERSION = 1;

export const DEFAULT_STORYBOOK_BASE_URL =
  'http://tangerina-static.s3-website.us-east-2.amazonaws.com/storybook/index.html';

const PACKAGE_NAMES = Object.freeze([
  '@gol-smiles/tangerina-web-core',
  '@gol-smiles/tangerina-react',
  '@gol-smiles/tangerina-angular',
  '@gol-smiles/tangerina-fonts',
  '@gol-smiles/tangerina-token'
]);

const WEB_CORE = '@gol-smiles/tangerina-web-core';
const REACT = '@gol-smiles/tangerina-react';
const ANGULAR = '@gol-smiles/tangerina-angular';
const RUNTIMES = Object.freeze(['wc', 'react', 'angular']);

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

const toDisplayName = (identifier) =>
  identifier
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replaceAll('_', ' ')
    .replaceAll('-', ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

const toStoryId = (value) =>
  value
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const stripQuotes = (raw) => {
  if (typeof raw !== 'string') return raw;
  const trimmed = raw.trim();
  const match = trimmed.match(/^['"]([\s\S]*)['"]$/);
  return match ? match[1] : trimmed;
};

const parseDefaultValue = (raw, fallback) => {
  if (raw === undefined || raw === 'undefined') return fallback;
  if (raw === null || typeof raw !== 'string') return raw;

  const trimmed = raw.trim();
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (trimmed === 'null') return null;
  if (/^-?(?:\d+|\d*\.\d+)$/.test(trimmed)) return Number(trimmed);

  const unquoted = stripQuotes(trimmed);
  if (unquoted !== trimmed) return unquoted;

  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return trimmed;
    }
  }
  return trimmed;
};

const deriveControlSpec = (prop) => {
  const values = Array.isArray(prop.values) ? prop.values : [];
  const literalValues = [
    ...new Set(
      values
        .filter((value) => Object.hasOwn(value, 'value'))
        .map((value) => String(value.value))
    )
  ];
  const hasBoolean = values.some((value) => value.type === 'boolean');
  const hasNumber = values.some((value) => value.type === 'number');
  const isStringLike =
    values.length > 0 &&
    values.every((value) =>
      ['string', 'undefined', 'null'].includes(value.type)
    ) &&
    literalValues.length === 0;

  let kind = 'json';
  let fallback = null;
  if (literalValues.length >= 2) {
    kind = 'select';
    fallback = literalValues[0];
  } else if (hasBoolean) {
    kind = 'toggle';
    fallback = false;
  } else if (hasNumber && literalValues.length === 0) {
    kind = 'number';
    fallback = 0;
  } else if (isStringLike || prop.type === 'string') {
    kind = 'text';
    fallback = '';
  }

  const parsedDefault = parseDefaultValue(prop.default, fallback);
  const defaultValue =
    kind === 'select' && !literalValues.includes(String(parsedDefault))
      ? literalValues[0]
      : parsedDefault;

  return {
    name: prop.name,
    kind,
    default: defaultValue,
    ...(literalValues.length >= 2 ? { options: literalValues } : {}),
    ...(prop.docs ? { docs: prop.docs } : {}),
    ...(prop.attr ? { attribute: prop.attr } : {}),
    type: prop.complexType?.original || prop.type || 'unknown',
    resolvedType: prop.complexType?.resolved || prop.type || 'unknown',
    required: prop.required === true,
    mutable: prop.mutable === true,
    reflect: prop.reflectToAttr === true
  };
};

const deriveEventSpec = (event) => ({
  event: event.event,
  reactProp: `on${event.event[0].toUpperCase()}${event.event.slice(1)}`,
  detail: event.complexType?.original || event.detail || 'unknown',
  bubbles: event.bubbles === true,
  cancelable: event.cancelable === true,
  composed: event.composed === true,
  ...(event.docs ? { docs: event.docs } : {})
});

const extractBalancedBlock = (source, afterIndex) => {
  const start = source.indexOf('{', afterIndex);
  if (start === -1) return null;
  let depth = 0;
  let quote = null;
  let escaped = false;
  for (let index = start; index < source.length; index += 1) {
    const character = source[index];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (character === '\\') {
      escaped = true;
      continue;
    }
    if (quote) {
      if (character === quote) quote = null;
      continue;
    }
    if (character === "'" || character === '"' || character === '`') {
      quote = character;
      continue;
    }
    if (character === '{') depth += 1;
    if (character === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, index + 1);
    }
  }
  return null;
};

const safeEvalObjectLiteral = (code) => {
  try {
    // Somente literais de objetos extraídos de arquivos .stories.ts locais.
    const evaluated = new Function(`return (${code});`)();
    return JSON.parse(JSON.stringify(evaluated));
  } catch {
    return null;
  }
};

const extractObjectProperty = (source, property) => {
  const match = new RegExp(`\\b${property}\\s*:`).exec(source);
  if (!match) return null;
  const block = extractBalancedBlock(source, match.index + match[0].length);
  return block ? safeEvalObjectLiteral(block) : null;
};

const extractTemplateConst = (source, identifier) => {
  const match = source.match(
    new RegExp(`const\\s+${identifier}\\s*=\\s*html\`([\\s\\S]*?)\`\\s*;`)
  );
  return match ? match[1] : null;
};

const resolveTemplateRefs = (template, source, depth = 0) => {
  if (depth > 2) return template;
  return template.replace(
    /\$\{\s*([a-zA-Z_$][\w$]*)\s*\}/g,
    (_, identifier) => {
      const nested = extractTemplateConst(source, identifier);
      return nested
        ? resolveTemplateRefs(nested, source, depth + 1).trim()
        : '';
    }
  );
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

  const tagPattern = new RegExp(
    `<${tag}[^>]*>([\\s\\S]*?)</${tag}>`,
    'i'
  );
  const match = template.match(tagPattern);
  if (!match) return {};

  const inner = resolveTemplateRefs(match[1], source).trim();
  return inner ? { '': inner } : {};
};

const extractPresets = (source) => {
  const presets = [];
  const pattern = /export\s+const\s+([A-Za-z_$][\w$]*)[^=]*=/g;
  let match;
  while ((match = pattern.exec(source))) {
    const block = extractBalancedBlock(source, pattern.lastIndex);
    const args = block ? extractObjectProperty(block, 'args') : null;
    presets.push({
      id: toStoryId(match[1]),
      name: toDisplayName(match[1]),
      args: args ?? {}
    });
  }
  return presets;
};

const extractStoryOverlay = (storyPath, tag) => {
  if (!storyPath || !existsSync(storyPath)) {
    return {
      found: false,
      title: null,
      args: null,
      argTypes: null,
      slotContent: {},
      presets: []
    };
  }

  const source = readFileSync(storyPath, 'utf8');
  const titleMatch = source.match(/\btitle\s*:\s*['"]([^'"]+)['"]/);

  return {
    found: true,
    title: titleMatch?.[1]?.trim() || null,
    args: extractObjectProperty(source, 'args'),
    argTypes: extractObjectProperty(source, 'argTypes'),
    slotContent: extractSlotDefaultContent(source, tag),
    presets: extractPresets(source)
  };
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

const readFirstExisting = (paths) => {
  for (const path of paths) {
    if (existsSync(path)) return readFileSync(path, 'utf8');
  }
  return '';
};

const createRuntimeIndex = (generation) => {
  if (!generation?.packages) return null;

  const webCoreRoot = generation.packages[WEB_CORE]?.root;
  const reactRoot = generation.packages[REACT]?.root;
  const angularRoot = generation.packages[ANGULAR]?.root;

  const reactSource = reactRoot
    ? readFirstExisting([
        join(reactRoot, 'dist/index.d.ts'),
        join(reactRoot, 'index.d.ts')
      ])
    : '';
  const angularSource = angularRoot
    ? readFirstExisting([
        join(angularRoot, 'index.d.ts'),
        join(angularRoot, 'dist/index.d.ts')
      ])
    : '';

  const reactExports = new Set();
  for (const exportBlock of reactSource.matchAll(/export\s*\{([^}]+)\}/g)) {
    for (const rawName of exportBlock[1].split(',')) {
      const name = rawName.trim().split(/\s+as\s+/).at(-1)?.trim();
      if (name) reactExports.add(name);
    }
  }

  const angularDirectives = new Map();
  const angularPattern =
    /declare\s+class\s+([A-Za-z_$][\w$]*)[\s\S]*?ɵɵComponentDeclaration<\1,\s*"([^"]+)"/g;
  for (const directive of angularSource.matchAll(angularPattern)) {
    angularDirectives.set(directive[2], directive[1]);
  }

  return {
    hasWebComponent(tag) {
      if (!webCoreRoot) return false;
      return [
        join(webCoreRoot, 'dist/components', `${tag}.js`),
        join(webCoreRoot, 'dist/components', `${tag}.mjs`),
        join(webCoreRoot, 'dist/components', `${tag}.cjs`)
      ].some(existsSync);
    },
    reactExports,
    angularDirectives
  };
};

const availableBinding = (binding, available, reason) => ({
  ...binding,
  available,
  ...(!available && reason ? { reason } : {})
});

const deriveRuntimes = (component, runtimeIndex) => {
  const exportName = toPascalCase(component.tag);
  const assumeAvailable = runtimeIndex === null;
  const wcAvailable =
    assumeAvailable || runtimeIndex.hasWebComponent(component.tag);
  const reactAvailable =
    assumeAvailable || runtimeIndex.reactExports.has(exportName);
  const angularName = assumeAvailable
    ? exportName
    : runtimeIndex.angularDirectives.get(component.tag);

  return {
    wc: availableBinding(
      {
        packageName: WEB_CORE,
        kind: 'custom-element',
        name: component.tag,
        selector: component.tag
      },
      wcAvailable,
      `Entrypoint ${component.tag} ausente no Web Core`
    ),
    react: availableBinding(
      {
        packageName: REACT,
        kind: 'named-export',
        name: exportName
      },
      reactAvailable,
      `Export ${exportName} ausente no wrapper React`
    ),
    angular: availableBinding(
      {
        packageName: ANGULAR,
        kind: 'directive',
        name: angularName || exportName,
        selector: component.tag,
        collectionExport: 'DIRECTIVES'
      },
      Boolean(angularName),
      `Selector ${component.tag} ausente nas DIRECTIVES do wrapper Angular`
    )
  };
};

const statusForRuntimes = (runtimes) => {
  const available = RUNTIMES.filter(
    (runtime) => runtimes[runtime].available
  ).length;
  if (available === RUNTIMES.length) return 'ready';
  if (available === 0) return 'unavailable';
  return 'partial';
};

const storybookReference = (title, presets, baseUrl) => {
  if (!title || presets.length === 0 || !baseUrl) return undefined;
  const storyId = `${toStoryId(title)}--${presets[0].id}`;
  return {
    title,
    url: `${baseUrl.replace(/[?#].*$/, '')}?path=/story/${storyId}`,
    referenceKind: 'canonical'
  };
};

const buildComponentEntry = (
  component,
  { storiesDir, runtimeIndex, storybookBaseUrl }
) => {
  const storyPath = storiesDir
    ? join(storiesDir, component.tag, `${component.tag}.stories.ts`)
    : null;
  const overlay = extractStoryOverlay(storyPath, component.tag);

  const props = applyArgTypesOverlay(
    (component.props ?? []).map(deriveControlSpec),
    overlay.argTypes
  );
  const events = (component.events ?? []).map(deriveEventSpec);
  const slots = (component.slots ?? []).map((slot) => ({
    name: slot.name ?? '',
    ...(slot.docs ? { docs: slot.docs } : {}),
    defaultContent: overlay.slotContent[slot.name ?? ''] ?? ''
  }));
  const initialArgs = {
    ...Object.fromEntries(props.map((prop) => [prop.name, prop.default])),
    ...(overlay.args ?? {})
  };
  const presets =
    overlay.presets.length > 0
      ? overlay.presets.map((preset) => ({
          ...preset,
          args: { ...initialArgs, ...preset.args }
        }))
      : [{ id: 'default', name: 'Padrão', args: initialArgs }];
  const key = component.tag.replace(/^tgr-/, '');
  const runtimes = deriveRuntimes(component, runtimeIndex);
  const storybook = storybookReference(
    overlay.title,
    presets,
    storybookBaseUrl
  );

  return {
    component: {
      key,
      tag: component.tag,
      name: toTitleCase(component.tag),
      description: deriveDescription(component),
      reactExport: toPascalCase(component.tag),
      props,
      events,
      slots,
      initialArgs,
      status: statusForRuntimes(runtimes),
      category: overlay.title?.split('/')[0]?.trim() || 'Sem categoria',
      routes: {
        wc: `/wc/${key}`,
        react: `/react/${key}`,
        angular: `/angular/${key}`,
        compare: `/compare/${key}`
      },
      runtimes,
      presets,
      ...(storybook ? { storybook } : {})
    },
    storyFound: overlay.found
  };
};

const publicPackages = (generation) =>
  PACKAGE_NAMES.map((packageName) => {
    const metadata = generation.packages[packageName];
    return {
      name: packageName,
      version: metadata.version,
      source: metadata.source,
      ...(metadata.integrity ? { integrity: metadata.integrity } : {})
    };
  });

const buildArtifact = (generation, docsJson) => ({
  kind: generation.kind,
  id: generation.id,
  label: generation.label,
  ...(generation.fingerprint
    ? { fingerprint: generation.fingerprint }
    : {}),
  ...(generation.identity?.branch
    ? { branch: generation.identity.branch }
    : {}),
  ...(generation.identity?.commit
    ? { commit: generation.identity.commit }
    : {}),
  ...(generation.identity?.dirty !== undefined
    ? { dirty: generation.identity.dirty }
    : {}),
  ...(generation.identity?.buildFresh !== undefined
    ? { buildFresh: generation.identity.buildFresh }
    : {}),
  ...(docsJson.timestamp ? { builtAt: docsJson.timestamp } : {}),
  packages: publicPackages(generation)
});

const buildSummary = (components) => {
  const componentCount = components.length;
  const countStatus = (status) =>
    components.filter((component) => component.status === status).length;
  const runtimes = Object.fromEntries(
    RUNTIMES.map((runtime) => {
      const available = components.filter(
        (component) => component.runtimes[runtime].available
      ).length;
      return [runtime, { available, missing: componentCount - available }];
    })
  );

  return {
    componentCount,
    ready: countStatus('ready'),
    partial: countStatus('partial'),
    unavailable: countStatus('unavailable'),
    runtimes
  };
};

const buildDiagnostics = (entries) =>
  entries.flatMap(({ component, storyFound }) => [
    ...RUNTIMES.filter(
      (runtime) => !component.runtimes[runtime].available
    ).map((runtime) => ({
      severity: 'warning',
      code: 'RUNTIME_MISSING',
      componentKey: component.key,
      runtime,
      message: component.runtimes[runtime].reason
    })),
    ...(!storyFound
      ? [
          {
            severity: 'warning',
            code: 'STORY_METADATA_UNAVAILABLE',
            componentKey: component.key,
            message:
              'Story não distribuída; categoria, presets e link usam fallback'
          }
        ]
      : [])
  ]);

export const buildKobaManifest = (
  docsJson,
  {
    generation,
    storiesDir = generation?.catalog?.storiesDir,
    storybookBaseUrl =
      process.env.KOBA_STORYBOOK_URL || DEFAULT_STORYBOOK_BASE_URL
  } = {}
) => {
  if (!generation?.packages) {
    throw new TypeError(
      'Uma geração do Design System é obrigatória para construir o manifesto normalizado'
    );
  }

  const components = Array.isArray(docsJson?.components)
    ? docsJson.components
    : [];
  const runtimeIndex = createRuntimeIndex(generation);
  const entries = components.map((component) =>
    buildComponentEntry(component, {
      storiesDir,
      runtimeIndex,
      storybookBaseUrl
    })
  );
  const normalizedComponents = entries
    .map((entry) => entry.component)
    .sort((left, right) => left.key.localeCompare(right.key));
  const manifest = {
    schemaVersion: KOBA_MANIFEST_SCHEMA_VERSION,
    artifact: buildArtifact(generation, docsJson),
    summary: buildSummary(normalizedComponents),
    components: normalizedComponents,
    diagnostics: buildDiagnostics(entries).sort((left, right) =>
      `${left.componentKey}:${left.code}:${left.runtime ?? ''}`.localeCompare(
        `${right.componentKey}:${right.code}:${right.runtime ?? ''}`
      )
    )
  };

  assertKobaManifest(manifest);
  return manifest;
};

/**
 * Compatibilidade temporária para consumidores/testes que ainda precisam
 * somente da lista. A fonte continua sendo o mesmo normalizador.
 */
export const buildCatalog = (docsJson, storiesDir) => {
  const components = Array.isArray(docsJson?.components)
    ? docsJson.components
    : [];
  return components.map(
    (component) =>
      buildComponentEntry(component, {
        storiesDir,
        runtimeIndex: null,
        storybookBaseUrl: DEFAULT_STORYBOOK_BASE_URL
      }).component
  );
};
