const UNSAFE_SCENARIO_PROP_NAMES = new Set([
  'class',
  'classname',
  'dangerouslysetinnerhtml',
  'innerhtml',
  'outerhtml',
  'role',
  'srcdoc',
  'style',
  'tabindex'
]);

const SCENARIO_IDREF_ALIASES = new Set([
  'id',
  'for',
  'htmlfor',
  'list',
  'arialabelledby',
  'ariadescribedby',
  'ariacontrols',
  'ariaowns',
  'ariaactivedescendant',
  'ariadetails',
  'ariaerrormessage',
  'ariaflowto',
  'form',
  'headers',
  'itemref',
  'popovertarget',
  'commandfor'
]);

const normalizeScenarioPropName = (value: string): string =>
  value.replace(/[-_]/g, '').toLowerCase();

export const isScenarioCustomElementTag = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[a-z][a-z0-9.-]*-[a-z0-9.-]+$/.test(value);

export const isUnsafeScenarioPropName = (value: string): boolean => {
  const normalized = normalizeScenarioPropName(value);
  return (
    value.trim().length === 0 ||
    normalized.startsWith('on') ||
    UNSAFE_SCENARIO_PROP_NAMES.has(normalized)
  );
};

export const isScenarioIdRefAlias = (
  value: string | undefined
): boolean =>
  typeof value === 'string' &&
  SCENARIO_IDREF_ALIASES.has(normalizeScenarioPropName(value));
