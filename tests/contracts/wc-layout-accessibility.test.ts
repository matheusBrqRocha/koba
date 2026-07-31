import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const readSource = (relativePath: string): string =>
  readFileSync(resolve(__dirname, '../../packages', relativePath), 'utf-8');

describe('layout e acessibilidade da bancada /wc', () => {
  const shellStyles = readSource('root-config/src/styles/shell.css');
  const runtimeStyles = readSource('mfe-wc/src/styles/mfe-wc.css');

  it('usa uma grade 8/4 que empilha estágio e controles em telas menores', () => {
    expect(shellStyles).toMatch(
      /\.koba-wc__layout\s*{[^}]*grid-template-columns:\s*minmax\(0,\s*2fr\)\s+minmax\(300px,\s*1fr\)/s
    );
    expect(shellStyles).toMatch(
      /@media\s*\(max-width:\s*1024px\)[\s\S]*?\.koba-wc__layout\s*{[^}]*grid-template-columns:\s*1fr/s
    );
  });

  it('mantém foco visível nos cards, controles e ações do Event Inspector', () => {
    expect(shellStyles).toContain('.koba-wc-catalog-card:focus-visible');
    expect(runtimeStyles).toContain('.koba-wc-events__clear:focus-visible');
  });

  it('respeita redução de movimento e modo de cores forçadas', () => {
    expect(shellStyles).toContain('@media (prefers-reduced-motion: reduce)');
    expect(runtimeStyles).toContain('@media (prefers-reduced-motion: reduce)');
    expect(shellStyles).toContain('@media (forced-colors: active)');
    expect(runtimeStyles).toContain('@media (forced-colors: active)');
  });

  it('limita o fluxo de eventos sem limitar a área de pré-visualização', () => {
    expect(runtimeStyles).toMatch(
      /\.koba-wc-events__stream\s*{[^}]*max-height:[^}]*overflow-y:\s*auto/s
    );
    expect(runtimeStyles).toMatch(
      /\.koba-wc-workbench__surface\s*{[^}]*min-height:\s*clamp\(/s
    );
  });

  it('organiza a comparação em três colunas, composição intermediária e pilha mobile', () => {
    expect(shellStyles).toMatch(
      /\.koba-compare__panes\s*{[^}]*grid-template-columns:\s*repeat\(12,\s*minmax\(0,\s*1fr\)\)/s
    );
    expect(shellStyles).toMatch(
      /\.koba-compare__pane\s*{[^}]*grid-column:\s*span 4/s
    );
    expect(shellStyles).toMatch(
      /@media\s*\(max-width:\s*1320px\)[\s\S]*?\.koba-compare__pane--wc\s*{[^}]*grid-column:\s*1\s*\/\s*-1/s
    );
    expect(shellStyles).toMatch(
      /@media\s*\(max-width:\s*820px\)[\s\S]*?\.koba-compare__pane\s*{[^}]*grid-column:\s*1\s*\/\s*-1/s
    );
  });
});
