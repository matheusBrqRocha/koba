import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const SHELL_CSS_PATH = resolve(
  __dirname,
  '../../packages/root-config/src/styles/shell.css'
);

describe('estilos acessíveis do shell', () => {
  const css = readFileSync(SHELL_CSS_PATH, 'utf-8');

  it('mantém o skip link oculto até receber foco', () => {
    expect(css).toContain('.koba-skip-link');
    expect(css).toMatch(/\.koba-skip-link:focus-visible\s*\{/);
  });

  it('preserva contraste e foco nos modos de alto contraste do sistema', () => {
    expect(css).toContain('@media (forced-colors: active)');
    expect(css).toContain('CanvasText');
    expect(css).toContain('Highlight');
  });

  it('mantém os links da navegação com alvo mínimo de 48px no mobile', () => {
    const mobileBlock = css.slice(css.indexOf('@media (max-width: 640px)'));

    expect(mobileBlock).toMatch(/\.koba-header__link\s*\{[^}]*min-height:\s*48px/s);
  });

  it('mantém controles da origem com alvo mínimo e estados de alto contraste', () => {
    expect(css).toMatch(/--koba-source-control-height:\s*48px/);
    expect(css).toMatch(
      /\.koba-ds-source__select,\s*\.koba-ds-source__button\s*\{[^}]*min-height:\s*var\(--koba-source-control-height\)/s
    );
    expect(css).toMatch(
      /@media \(forced-colors: active\)[\s\S]*\.koba-ds-source__button/
    );
  });
});
