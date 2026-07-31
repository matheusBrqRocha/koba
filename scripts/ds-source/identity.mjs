import { createHash } from 'node:crypto';

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const serializeCanonical = (value, ancestors, path) => {
  if (value === null) return 'null';

  if (typeof value === 'string' || typeof value === 'boolean') {
    return JSON.stringify(value);
  }

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new TypeError(`Valor numérico não finito em ${path}`);
    }
    return JSON.stringify(value);
  }

  if (typeof value !== 'object') {
    throw new TypeError(`Valor não serializável em ${path}`);
  }

  if (ancestors.has(value)) {
    throw new TypeError(`Referência circular em ${path}`);
  }

  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      return `[${value
        .map((item, index) => serializeCanonical(item, ancestors, `${path}[${index}]`))
        .join(',')}]`;
    }

    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new TypeError(`Objeto não plano em ${path}`);
    }

    const keys = Object.keys(value).sort();
    for (const key of keys) {
      if (UNSAFE_KEYS.has(key)) {
        throw new TypeError(`Chave insegura em ${path}.${key}`);
      }
    }

    return `{${keys
      .map(
        (key) =>
          `${JSON.stringify(key)}:${serializeCanonical(value[key], ancestors, `${path}.${key}`)}`
      )
      .join(',')}}`;
  } finally {
    ancestors.delete(value);
  }
};

export const canonicalizeDsSource = (value) => serializeCanonical(value, new Set(), '$');

export const fingerprintDsSource = (value) => {
  const digest = createHash('sha256').update(canonicalizeDsSource(value), 'utf8').digest('hex');
  return `sha256:${digest}`;
};
