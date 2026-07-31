import type { ScenarioJsonValue } from './types';

export const isScenarioPlainRecord = (
  value: unknown
): value is Record<string, unknown> => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
};

export class ScenarioJsonProjectionError extends TypeError {
  readonly path: string;

  constructor(path: string, message: string) {
    super(message);
    this.name = 'ScenarioJsonProjectionError';
    this.path = path;
  }
}

export interface ScenarioJsonProjectionLimits {
  readonly maxDepth: number;
  readonly maxEntries: number;
  readonly maxTotalStringLength: number;
}

export const SCENARIO_JSON_PROJECTION_LIMITS: ScenarioJsonProjectionLimits =
  Object.freeze({
    maxDepth: 64,
    maxEntries: 20_000,
    maxTotalStringLength: 1_000_000
  });

interface ScenarioJsonProjectionState {
  readonly limits?: ScenarioJsonProjectionLimits;
  readonly seen: Set<object>;
  entries: number;
  totalStringLength: number;
}

const consumeProjectionBudget = (
  state: ScenarioJsonProjectionState,
  value: unknown,
  path: string,
  depth: number
): void => {
  if (!state.limits) {
    return;
  }
  state.entries += 1;
  if (state.entries > state.limits.maxEntries) {
    throw new ScenarioJsonProjectionError(
      path,
      `Scenario JSON exceeds ${state.limits.maxEntries} entries.`
    );
  }
  if (depth > state.limits.maxDepth) {
    throw new ScenarioJsonProjectionError(
      path,
      `Scenario JSON exceeds depth ${state.limits.maxDepth}.`
    );
  }
  if (typeof value === 'string') {
    state.totalStringLength += value.length;
    if (state.totalStringLength > state.limits.maxTotalStringLength) {
      throw new ScenarioJsonProjectionError(
        path,
        `Scenario JSON exceeds ${state.limits.maxTotalStringLength} string characters.`
      );
    }
  }
};

const projectScenarioJsonValue = (
  value: unknown,
  state: ScenarioJsonProjectionState,
  path: string,
  depth: number
): ScenarioJsonValue => {
  consumeProjectionBudget(state, value, path, depth);
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new ScenarioJsonProjectionError(
        path,
        'Scenario JSON accepts only finite numbers.'
      );
    }
    return value;
  }
  if (typeof value !== 'object') {
    throw new ScenarioJsonProjectionError(
      path,
      'Scenario JSON accepts only JSON values.'
    );
  }
  if (state.seen.has(value)) {
    throw new ScenarioJsonProjectionError(path, 'Scenario JSON cannot contain cycles.');
  }
  state.seen.add(value);
  try {
    if (Array.isArray(value)) {
      if (Object.getOwnPropertySymbols(value).length > 0) {
        throw new ScenarioJsonProjectionError(
          path,
          'Scenario JSON arrays cannot contain symbol properties.'
        );
      }
      const extraKeys = Object.getOwnPropertyNames(value)
        .filter((key) => key !== 'length')
        .filter(
          (key) =>
            !/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= value.length
        );
      if (extraKeys.length > 0) {
        throw new ScenarioJsonProjectionError(
          `${path}.${extraKeys[0]}`,
          'Scenario JSON arrays cannot contain named properties.'
        );
      }
      const result: ScenarioJsonValue[] = [];
      for (let index = 0; index < value.length; index += 1) {
        const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
        if (!descriptor || !descriptor.enumerable || !('value' in descriptor)) {
          throw new ScenarioJsonProjectionError(
            `${path}[${index}]`,
            'Scenario JSON arrays must be dense data arrays.'
          );
        }
        result.push(
          projectScenarioJsonValue(
            descriptor.value,
            state,
            `${path}[${index}]`,
            depth + 1
          )
        );
      }
      return result;
    }
    if (!isScenarioPlainRecord(value)) {
      throw new ScenarioJsonProjectionError(
        path,
        'Scenario JSON objects must be plain records.'
      );
    }
    if (Object.getOwnPropertySymbols(value).length > 0) {
      throw new ScenarioJsonProjectionError(
        path,
        'Scenario JSON objects cannot contain symbol properties.'
      );
    }
    const descriptors = Object.getOwnPropertyDescriptors(value);
    return Object.fromEntries(
      Object.entries(descriptors).map(([key, descriptor]) => {
        if (state.limits) {
          state.totalStringLength += key.length;
          if (state.totalStringLength > state.limits.maxTotalStringLength) {
            throw new ScenarioJsonProjectionError(
              `${path}.${key}`,
              `Scenario JSON exceeds ${state.limits.maxTotalStringLength} string characters.`
            );
          }
        }
        if (!descriptor.enumerable || !('value' in descriptor)) {
          throw new ScenarioJsonProjectionError(
            `${path}.${key}`,
            'Scenario JSON objects must contain only enumerable data properties.'
          );
        }
        return [
          key,
          projectScenarioJsonValue(
            descriptor.value,
            state,
            `${path}.${key}`,
            depth + 1
          )
        ];
      })
    );
  } finally {
    state.seen.delete(value);
  }
};

export const projectScenarioJson = (value: unknown): ScenarioJsonValue =>
  projectScenarioJsonValue(
    value,
    { seen: new Set(), entries: 0, totalStringLength: 0 },
    '$',
    0
  );

export const projectScenarioJsonWithLimits = (
  value: unknown,
  limits: ScenarioJsonProjectionLimits = SCENARIO_JSON_PROJECTION_LIMITS
): ScenarioJsonValue =>
  projectScenarioJsonValue(
    value,
    { limits, seen: new Set(), entries: 0, totalStringLength: 0 },
    '$',
    0
  );

export const deepFreezeScenarioValue = <T>(value: T): T => {
  if (typeof value !== 'object' || value === null) {
    return value;
  }
  Object.values(value).forEach((item) => deepFreezeScenarioValue(item));
  return Object.isFrozen(value) ? value : Object.freeze(value);
};

export const compareUnicodeCodePoints = (left: string, right: string): number => {
  const leftPoints = Array.from(left, (character) => character.codePointAt(0) ?? 0);
  const rightPoints = Array.from(right, (character) => character.codePointAt(0) ?? 0);
  const sharedLength = Math.min(leftPoints.length, rightPoints.length);
  for (let index = 0; index < sharedLength; index += 1) {
    const difference = leftPoints[index] - rightPoints[index];
    if (difference !== 0) {
      return difference;
    }
  }
  return leftPoints.length - rightPoints.length;
};

const serializeCanonicalScenarioJson = (value: ScenarioJsonValue): string => {
  if (Array.isArray(value)) {
    return `[${value.map(serializeCanonicalScenarioJson).join(',')}]`;
  }
  if (typeof value === 'object' && value !== null) {
    const record = value as { readonly [key: string]: ScenarioJsonValue };
    const fields = Object.keys(value)
      .sort(compareUnicodeCodePoints)
      .map(
        (key) =>
          `${JSON.stringify(key)}:${serializeCanonicalScenarioJson(record[key])}`
      );
    return `{${fields.join(',')}}`;
  }
  const serialized = JSON.stringify(value);
  if (serialized === undefined) {
    throw new ScenarioJsonProjectionError(
      '$',
      'Scenario JSON accepts only serializable primitive values.'
    );
  }
  return serialized;
};

export const canonicalScenarioJson = (value: unknown): string =>
  serializeCanonicalScenarioJson(projectScenarioJson(value));
