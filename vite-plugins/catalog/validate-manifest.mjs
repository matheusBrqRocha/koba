const RUNTIMES = Object.freeze(['wc', 'react', 'angular']);
const STATUSES = new Set(['ready', 'partial', 'unavailable']);
const PACKAGE_NAMES = new Set([
  '@gol-smiles/tangerina-web-core',
  '@gol-smiles/tangerina-react',
  '@gol-smiles/tangerina-angular',
  '@gol-smiles/tangerina-fonts',
  '@gol-smiles/tangerina-token'
]);
const ABSOLUTE_PATH_PATTERN =
  /(?:^|[\s"'(])(?:\/Users\/|\/home\/|\/private\/|[A-Za-z]:\\)/;

const isObject = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const nonEmptyString = (value) =>
  typeof value === 'string' && value.trim().length > 0;

const push = (diagnostics, path, message) => {
  diagnostics.push({ path, message });
};

const inspectForAbsolutePaths = (value, path, diagnostics) => {
  if (typeof value === 'string') {
    if (ABSOLUTE_PATH_PATTERN.test(value)) {
      push(diagnostics, path, 'não pode expor caminho absoluto local');
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) =>
      inspectForAbsolutePaths(item, `${path}[${index}]`, diagnostics)
    );
    return;
  }
  if (isObject(value)) {
    Object.entries(value).forEach(([key, item]) =>
      inspectForAbsolutePaths(item, `${path}.${key}`, diagnostics)
    );
  }
};

const validateArtifact = (artifact, diagnostics) => {
  if (!isObject(artifact)) {
    push(diagnostics, 'artifact', 'deve ser um objeto');
    return;
  }
  if (!['local', 'published'].includes(artifact.kind)) {
    push(diagnostics, 'artifact.kind', 'deve ser local ou published');
  }
  for (const key of ['id', 'label']) {
    if (!nonEmptyString(artifact[key])) {
      push(diagnostics, `artifact.${key}`, 'texto não vazio esperado');
    }
  }
  if (!Array.isArray(artifact.packages) || artifact.packages.length !== 5) {
    push(
      diagnostics,
      'artifact.packages',
      'deve conter exatamente os cinco pacotes do Tangerina'
    );
    return;
  }
  const names = new Set();
  artifact.packages.forEach((item, index) => {
    if (!isObject(item)) {
      push(diagnostics, `artifact.packages[${index}]`, 'objeto esperado');
      return;
    }
    if (!PACKAGE_NAMES.has(item.name)) {
      push(
        diagnostics,
        `artifact.packages[${index}].name`,
        'pacote não reconhecido'
      );
    }
    if (names.has(item.name)) {
      push(
        diagnostics,
        `artifact.packages[${index}].name`,
        'pacote duplicado'
      );
    }
    names.add(item.name);
    if (!nonEmptyString(item.version)) {
      push(
        diagnostics,
        `artifact.packages[${index}].version`,
        'versão não vazia esperada'
      );
    }
    if (!['local', 'registry', 'tarball'].includes(item.source)) {
      push(
        diagnostics,
        `artifact.packages[${index}].source`,
        'origem inválida'
      );
    }
  });
};

const validateRuntime = (binding, path, diagnostics) => {
  if (!isObject(binding)) {
    push(diagnostics, path, 'binding de runtime esperado');
    return;
  }
  if (typeof binding.available !== 'boolean') {
    push(diagnostics, `${path}.available`, 'boolean esperado');
  }
  if (!nonEmptyString(binding.packageName)) {
    push(diagnostics, `${path}.packageName`, 'pacote obrigatório');
  }
  if (!['custom-element', 'named-export', 'directive'].includes(binding.kind)) {
    push(diagnostics, `${path}.kind`, 'tipo de binding inválido');
  }
  if (!nonEmptyString(binding.name)) {
    push(diagnostics, `${path}.name`, 'símbolo obrigatório');
  }
};

const validateComponent = (component, index, diagnostics) => {
  const path = `components[${index}]`;
  if (!isObject(component)) {
    push(diagnostics, path, 'objeto esperado');
    return;
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(component.key ?? '')) {
    push(diagnostics, `${path}.key`, 'chave kebab-case esperada');
  }
  if (!/^tgr-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(component.tag ?? '')) {
    push(diagnostics, `${path}.tag`, 'tag tgr-* válida esperada');
  }
  for (const key of ['name', 'reactExport', 'category']) {
    if (!nonEmptyString(component[key])) {
      push(diagnostics, `${path}.${key}`, 'texto não vazio esperado');
    }
  }
  if (!STATUSES.has(component.status)) {
    push(diagnostics, `${path}.status`, 'status inválido');
  }
  for (const key of ['props', 'events', 'slots', 'presets']) {
    if (!Array.isArray(component[key])) {
      push(diagnostics, `${path}.${key}`, 'array esperado');
    }
  }
  if (!Array.isArray(component.presets) || component.presets.length === 0) {
    push(diagnostics, `${path}.presets`, 'ao menos um preset esperado');
  }
  if (!isObject(component.initialArgs)) {
    push(diagnostics, `${path}.initialArgs`, 'objeto esperado');
  }
  if (!isObject(component.routes)) {
    push(diagnostics, `${path}.routes`, 'objeto esperado');
  } else {
    for (const runtime of [...RUNTIMES, 'compare']) {
      const prefix = runtime === 'compare' ? '/compare/' : `/${runtime}/`;
      if (
        typeof component.routes[runtime] !== 'string' ||
        !component.routes[runtime].startsWith(prefix)
      ) {
        push(
          diagnostics,
          `${path}.routes.${runtime}`,
          `rota ${prefix} esperada`
        );
      }
    }
  }
  if (!isObject(component.runtimes)) {
    push(diagnostics, `${path}.runtimes`, 'objeto esperado');
  } else {
    RUNTIMES.forEach((runtime) =>
      validateRuntime(
        component.runtimes[runtime],
        `${path}.runtimes.${runtime}`,
        diagnostics
      )
    );
    const available = RUNTIMES.filter(
      (runtime) => component.runtimes[runtime]?.available === true
    ).length;
    const expectedStatus =
      available === 3 ? 'ready' : available === 0 ? 'unavailable' : 'partial';
    if (component.status !== expectedStatus) {
      push(
        diagnostics,
        `${path}.status`,
        `deve ser ${expectedStatus} para a cobertura informada`
      );
    }
  }
};

const validateSummary = (summary, components, diagnostics) => {
  if (!isObject(summary)) {
    push(diagnostics, 'summary', 'objeto esperado');
    return;
  }
  if (summary.componentCount !== components.length) {
    push(
      diagnostics,
      'summary.componentCount',
      'deve corresponder à quantidade de componentes'
    );
  }
  for (const status of STATUSES) {
    const expected = components.filter(
      (component) => component?.status === status
    ).length;
    if (summary[status] !== expected) {
      push(
        diagnostics,
        `summary.${status}`,
        `deve ser ${expected} para os componentes informados`
      );
    }
  }
  if (!isObject(summary.runtimes)) {
    push(diagnostics, 'summary.runtimes', 'objeto esperado');
    return;
  }
  for (const runtime of RUNTIMES) {
    const coverage = summary.runtimes[runtime];
    const expected = components.filter(
      (component) => component?.runtimes?.[runtime]?.available === true
    ).length;
    if (
      !isObject(coverage) ||
      coverage.available !== expected ||
      coverage.missing !== components.length - expected
    ) {
      push(
        diagnostics,
        `summary.runtimes.${runtime}`,
        'cobertura não corresponde aos componentes'
      );
    }
  }
};

export const validateKobaManifest = (candidate) => {
  const diagnostics = [];
  if (!isObject(candidate)) {
    return {
      ok: false,
      diagnostics: [{ path: '$', message: 'objeto esperado' }]
    };
  }
  if (candidate.schemaVersion !== 1) {
    push(diagnostics, 'schemaVersion', 'deve ser 1');
  }
  validateArtifact(candidate.artifact, diagnostics);
  const components = Array.isArray(candidate.components)
    ? candidate.components
    : [];
  if (!Array.isArray(candidate.components)) {
    push(diagnostics, 'components', 'array esperado');
  }
  components.forEach((component, index) =>
    validateComponent(component, index, diagnostics)
  );

  const seenKeys = new Set();
  const seenTags = new Set();
  components.forEach((component, index) => {
    if (seenKeys.has(component.key)) {
      push(diagnostics, `components[${index}].key`, 'chave duplicada');
    }
    if (seenTags.has(component.tag)) {
      push(diagnostics, `components[${index}].tag`, 'tag duplicada');
    }
    seenKeys.add(component.key);
    seenTags.add(component.tag);
  });

  validateSummary(candidate.summary, components, diagnostics);
  if (!Array.isArray(candidate.diagnostics)) {
    push(diagnostics, 'diagnostics', 'array esperado');
  }
  inspectForAbsolutePaths(candidate, '$', diagnostics);
  return diagnostics.length === 0
    ? { ok: true, diagnostics: [] }
    : { ok: false, diagnostics };
};

export const assertKobaManifest = (candidate) => {
  const validation = validateKobaManifest(candidate);
  if (!validation.ok) {
    const error = new TypeError(
      `Manifesto normalizado inválido: ${validation.diagnostics
        .map((diagnostic) => `${diagnostic.path} ${diagnostic.message}`)
        .join('; ')}`
    );
    error.diagnostics = validation.diagnostics;
    throw error;
  }
  return candidate;
};
