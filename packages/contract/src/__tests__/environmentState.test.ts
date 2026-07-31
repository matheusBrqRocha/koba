import { describe, expect, it } from 'vitest';
import {
  defaultEnvironmentState,
  isEnvironmentState,
  normalizeEnvironmentState,
  parseEnvironmentState,
  serializeEnvironmentState
} from '../environmentState';

describe('EnvironmentState', () => {
  it('oferece defaults estáveis para o ambiente de validação', () => {
    expect(defaultEnvironmentState()).toEqual({
      version: 3,
      brand: 'gol',
      theme: 'light',
      locale: 'pt-BR',
      viewport: 'fluid',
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
        locale: 'es',
        grid: true,
        runtimes: ['angular', 'wc', 'angular', 'vue']
      })
    ).toEqual({
      version: 3,
      brand: 'clube-smiles',
      theme: 'light',
      locale: 'es',
      viewport: 'fluid',
      grid: true,
      runtimes: ['wc', 'angular']
    });
  });

  it('migra URLs v1 para v3 com locale padrão e janela atual', () => {
    const legacy = {
      version: 1,
      brand: 'smiles',
      theme: 'dark',
      grid: true,
      runtimes: ['react']
    };
    const search = new URLSearchParams({
      env: JSON.stringify(legacy)
    }).toString();

    expect(parseEnvironmentState(`?${search}`)).toEqual({
      version: 3,
      brand: 'smiles',
      theme: 'dark',
      locale: 'pt-BR',
      viewport: 'fluid',
      grid: true,
      runtimes: ['react']
    });
  });

  it('migra v2 para v3 preservando o viewport e usando pt-BR', () => {
    expect(
      normalizeEnvironmentState({
        version: 2,
        brand: 'smiles',
        theme: 'dark',
        viewport: 'tablet',
        grid: false,
        runtimes: ['wc']
      })
    ).toEqual({
      version: 3,
      brand: 'smiles',
      theme: 'dark',
      locale: 'pt-BR',
      viewport: 'tablet',
      grid: false,
      runtimes: ['wc']
    });
  });

  it('migra v1 sempre para fluid mesmo com outro fallback', () => {
    const fallback = normalizeEnvironmentState({ viewport: 'desktop' });
    expect(
      normalizeEnvironmentState({ version: 1, viewport: 'mobile' }, fallback)
        .viewport
    ).toBe('fluid');
  });

  it('valida o envelope v3 estritamente', () => {
    expect(isEnvironmentState(defaultEnvironmentState())).toBe(true);
    expect(
      isEnvironmentState({ ...defaultEnvironmentState(), version: 1 })
    ).toBe(false);
    expect(
      isEnvironmentState({ ...defaultEnvironmentState(), locale: 'fr' })
    ).toBe(false);
    expect(
      isEnvironmentState({ ...defaultEnvironmentState(), runtimes: [] })
    ).toBe(false);
    expect(
      isEnvironmentState({
        ...defaultEnvironmentState(),
        runtimes: ['wc', 'wc']
      })
    ).toBe(false);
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
      locale: 'en-US',
      viewport: 'tablet',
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
