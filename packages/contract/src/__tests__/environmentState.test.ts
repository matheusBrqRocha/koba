import { describe, expect, it } from 'vitest';
import {
  defaultEnvironmentState,
  normalizeEnvironmentState,
  parseEnvironmentState,
  serializeEnvironmentState
} from '../environmentState';

describe('EnvironmentState', () => {
  it('oferece defaults estáveis para o ambiente de validação', () => {
    expect(defaultEnvironmentState()).toEqual({
      version: 1,
      brand: 'gol',
      theme: 'light',
      grid: false,
      runtimes: ['wc', 'react', 'angular']
    });
  });

  it('normaliza cada campo inválido sem descartar os campos válidos', () => {
    expect(
      normalizeEnvironmentState({
        version: 99,
        brand: 'clube-smiles',
        theme: 'sepia',
        grid: true,
        runtimes: ['angular', 'wc', 'angular', 'vue']
      })
    ).toEqual({
      version: 1,
      brand: 'clube-smiles',
      theme: 'light',
      grid: true,
      runtimes: ['wc', 'angular']
    });
  });

  it('nunca permite um ambiente sem runtime', () => {
    expect(normalizeEnvironmentState({ runtimes: [] }).runtimes).toEqual([
      'wc',
      'react',
      'angular'
    ]);
    expect(normalizeEnvironmentState({ runtimes: ['vue'] }).runtimes).toEqual([
      'wc',
      'react',
      'angular'
    ]);
  });

  it('faz roundtrip determinístico pela query env', () => {
    const state = normalizeEnvironmentState({
      brand: 'smiles',
      theme: 'dark',
      grid: true,
      runtimes: ['react', 'wc']
    });
    const search = new URLSearchParams({ env: serializeEnvironmentState(state) }).toString();

    expect(parseEnvironmentState(`?${search}`)).toEqual(state);
    expect(serializeEnvironmentState(parseEnvironmentState(`?${search}`))).toBe(
      serializeEnvironmentState(state)
    );
  });

  it('usa fallback em JSON malformado e em env ausente', () => {
    const fallback = normalizeEnvironmentState({ brand: 'smiles', runtimes: ['wc'] });
    expect(parseEnvironmentState('?env={', fallback)).toEqual(fallback);
    expect(parseEnvironmentState('?external=1', fallback)).toEqual(fallback);
  });
});
