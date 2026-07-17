import { describe, expect, it } from 'vitest';
import { DEFAULT_LEFT, DEFAULT_RIGHT, RUNTIME_CATALOG, findRuntime } from '../runtimeCatalog';

describe('RUNTIME_CATALOG', () => {
  it('todo runtime tem id, framework, version, label e module coerentes e únicos', () => {
    const ids = RUNTIME_CATALOG.map((runtime) => runtime.id);
    expect(new Set(ids).size).toBe(ids.length);

    const modules = RUNTIME_CATALOG.map((runtime) => runtime.module);
    expect(new Set(modules).size).toBe(modules.length);

    RUNTIME_CATALOG.forEach((runtime) => {
      expect(runtime.framework === 'react' || runtime.framework === 'angular').toBe(true);
      expect(runtime.id).toBe(`${runtime.framework}-${runtime.version}`);
      expect(runtime.module).toBe(`@koba/mfe-${runtime.framework}${runtime.version}`);
      expect(runtime.label.length).toBeGreaterThan(0);
    });
  });

  it('tem ao menos um react e um angular', () => {
    expect(RUNTIME_CATALOG.some((runtime) => runtime.framework === 'react')).toBe(true);
    expect(RUNTIME_CATALOG.some((runtime) => runtime.framework === 'angular')).toBe(true);
  });

  it('defaults apontam para ids existentes, um react à esquerda e um angular à direita', () => {
    expect(findRuntime(DEFAULT_LEFT)).toBeDefined();
    expect(findRuntime(DEFAULT_RIGHT)).toBeDefined();
    expect(findRuntime(DEFAULT_LEFT)!.framework).toBe('react');
    expect(findRuntime(DEFAULT_RIGHT)!.framework).toBe('angular');
  });

  it('findRuntime devolve undefined para id desconhecido', () => {
    expect(findRuntime('svelte-5')).toBeUndefined();
  });
});
