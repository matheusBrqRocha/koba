import { describe, expect, it } from 'vitest';
import {
  canonicalScenarioHref,
  parseScenarioRoute
} from '../scenarioRoute';

describe('scenarioRoute', () => {
  it('normaliza detalhe sem runtime para WC preservando o ambiente global', () => {
    const route = parseScenarioRoute(
      new URL(
        'http://localhost/scenarios/card-action-smoke?env=%7B%22version%22%3A3%7D#evidence'
      )
    );

    expect(route).toEqual({
      kind: 'detail',
      scenarioKey: 'card-action-smoke',
      runtime: 'wc',
      runtimeWasCanonical: false
    });
    expect(
      canonicalScenarioHref(
        new URL(
          'http://localhost/scenarios/card-action-smoke?env=%7B%22version%22%3A3%7D#evidence'
        )
      )
    ).toBe(
      '/scenarios/card-action-smoke?env=%7B%22version%22%3A3%7D&runtime=wc#evidence'
    );
  });

  it.each([
    ['runtime ausente', 'http://localhost/scenarios/key', 'wc'],
    ['runtime inválida', 'http://localhost/scenarios/key?runtime=vue', 'wc'],
    [
      'runtime duplicada',
      'http://localhost/scenarios/key?runtime=react&runtime=angular',
      'wc'
    ]
  ])('fecha %s no default canônico', (_label, href, runtime) => {
    expect(parseScenarioRoute(new URL(href))).toMatchObject({
      kind: 'detail',
      runtime,
      runtimeWasCanonical: false
    });
    expect(canonicalScenarioHref(new URL(href))).toContain('runtime=wc');
  });

  it('mantém uma runtime válida como origem da rota', () => {
    expect(
      parseScenarioRoute(
        new URL('http://localhost/scenarios/card-action-smoke?runtime=react')
      )
    ).toEqual({
      kind: 'detail',
      scenarioKey: 'card-action-smoke',
      runtime: 'react',
      runtimeWasCanonical: true
    });
  });

  it.each([
    '/scenarios//card-action-smoke?runtime=wc',
    '/scenarios/card-action-smoke/extra?runtime=wc',
    '/scenarios/card-action-smoke/?runtime=wc'
  ])('não aceita o pathname não exato %s como detalhe', (pathname) => {
    expect(parseScenarioRoute(new URL(pathname, 'http://localhost'))).toMatchObject({
      kind: 'unknown'
    });
  });

  it.each([
    '?runtime=',
    '?runtime=wc&runtime=wc',
    '?runtime=wc&runtime=react&runtime=angular'
  ])('normaliza a combinação ambígua %s para WC', (search) => {
    expect(
      parseScenarioRoute(
        new URL(`/scenarios/card-action-smoke${search}`, 'http://localhost')
      )
    ).toMatchObject({ runtime: 'wc', runtimeWasCanonical: false });
  });

  it('remove a query local do catálogo e de qualquer rota externa', () => {
    expect(
      canonicalScenarioHref(
        new URL('http://localhost/scenarios?runtime=angular&env=global')
      )
    ).toBe('/scenarios?env=global');
    expect(
      canonicalScenarioHref(
        new URL('http://localhost/compare/button?runtime=react&env=global')
      )
    ).toBe('/compare/button?env=global');
  });

  it('não trata segmento codificado como uma chave de cenário válida', () => {
    expect(
      parseScenarioRoute(
        new URL('http://localhost/scenarios/%2F?runtime=wc')
      )
    ).toEqual({
      kind: 'unknown',
      scenarioKey: '%2F',
      runtime: 'wc',
      runtimeWasCanonical: true
    });
  });
});
