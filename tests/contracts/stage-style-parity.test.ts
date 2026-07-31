import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const readSource = (relativePath: string): string =>
  readFileSync(resolve(__dirname, '../../packages', relativePath), 'utf-8');

const REACT_STYLES = readSource('mfe-react/src/styles/mfe-react.css');
const WC_STYLES = readSource('mfe-wc/src/styles/mfe-wc.css');
const ANGULAR_PLAYGROUND = readSource('mfe-angular/src/app/pages/generic-playground.component.ts');
const ANGULAR_COMPARE = readSource('mfe-angular/src/app/components/compare-stage.component.ts');

const extractRuleBody = (source: string, selector: string): string | null => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = source.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
  return match ? match[1] : null;
};

const normalizeDeclarations = (body: string | null): string[] => {
  if (body === null) {
    return [];
  }
  return body
    .split(';')
    .map((declaration) => declaration.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .sort();
};

interface StageSurface {
  readonly name: string;
  readonly reactSelector: string;
  readonly reactSource: string;
  readonly angularSelector: string;
  readonly angularSource: string;
}

const STAGE_SURFACES: readonly StageSurface[] = [
  {
    name: 'playground',
    reactSelector: '.koba-react-playground__stage',
    reactSource: REACT_STYLES,
    angularSelector: '.koba-angular-playground__stage',
    angularSource: ANGULAR_PLAYGROUND
  },
  {
    name: 'compare',
    reactSelector: '.koba-react-compare__stage',
    reactSource: REACT_STYLES,
    angularSelector: '.koba-angular-compare__stage',
    angularSource: ANGULAR_COMPARE
  }
];

describe('paridade de estilo dos stages entre React e Angular', () => {
  STAGE_SURFACES.forEach((surface) => {
    it(`stage do ${surface.name} define a mesma regra base nos dois frameworks`, () => {
      const react = normalizeDeclarations(extractRuleBody(surface.reactSource, surface.reactSelector));
      const angular = normalizeDeclarations(extractRuleBody(surface.angularSource, surface.angularSelector));

      expect(react.length).toBeGreaterThan(0);
      expect(angular.length).toBeGreaterThan(0);
      expect(react).toEqual(angular);
    });
  });

  it('nenhum framework mantém a variante --container específica de um único componente (motor genérico)', () => {
    expect(REACT_STYLES).not.toContain('--container');
    expect(ANGULAR_PLAYGROUND).not.toContain('--container');
    expect(ANGULAR_COMPARE).not.toContain('--container');
  });

  it('alinha a altura mínima dos cabeçalhos na comparação tripla', () => {
    const headers = [
      extractRuleBody(WC_STYLES, '.koba-wc-compare__header'),
      extractRuleBody(REACT_STYLES, '.koba-react-compare__header'),
      extractRuleBody(ANGULAR_COMPARE, '.koba-angular-compare__header')
    ].map(normalizeDeclarations);

    headers.forEach((header) => {
      expect(header).toContain('min-height: 44px');
    });
  });
});
