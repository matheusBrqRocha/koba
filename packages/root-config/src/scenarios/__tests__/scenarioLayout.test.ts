import { expect, it } from 'vitest';
// @ts-expect-error The root package intentionally omits Node globals from production types.
import { readFileSync } from 'node:fs';
// @ts-expect-error The root package intentionally omits Node globals from production types.
import { resolve } from 'node:path';

declare const __dirname: string;

const css = readFileSync(
  resolve(__dirname, '../../styles/scenario-layout.css'),
  'utf8'
);
const shellCss = readFileSync(
  resolve(__dirname, '../../styles/shell.css'),
  'utf8'
);

it('ships the inactive scenario layout contract in one isolated stylesheet', () => {
  expect(css).toContain('.koba-content:has(.koba-scenario-screen)');
  expect(css).toMatch(/max-width:\s*1440px/);
  expect(css).toMatch(/max-width:\s*1360px/);
  expect(css).toMatch(/padding-inline:\s*24px/);
  expect(css).toMatch(/padding-inline:\s*40px/);
  expect(css).toMatch(/\.koba-scenario-runtime-field__select[\s\S]*?min-height:\s*48px/);
  expect(css).toMatch(/\.koba-scenario-execution-bar[\s\S]*?grid-template-columns:\s*minmax\(240px,\s*360px\)\s+minmax\(0,\s*1fr\)/);
  expect(css).toMatch(/@media \(max-width:\s*640px\)[\s\S]*?\.koba-scenario-execution-bar[\s\S]*?grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  expect(css).toMatch(/\.koba-scenario-technical__summary[\s\S]*?min-height:\s*48px/);
  expect(css).toMatch(/\.koba-scenario-technical\s*{[\s\S]*?box-shadow:\s*none/);
  expect(css).toMatch(/\.koba-scenario-detail__header \.koba-scenario-screen__title[\s\S]*?border:\s*0[\s\S]*?box-shadow:\s*none/);
  expect(shellCss).not.toContain('background-image: radial-gradient(circle at 1px 1px, #dcdce4');
  expect(css).toMatch(/\.koba-scenario-card[\s\S]*?min-height:\s*48px/);
  expect(css).toContain('@media (min-width: 768px)');
  expect(css).toContain('@media (min-width: 1024px)');
  expect(css).toMatch(/\.koba-scenario-catalog__item\s*{\s*grid-column:\s*span 6/);
  expect(css).toMatch(/\.koba-scenario-catalog__item\s*{\s*grid-column:\s*span 4/);
  expect(css).toMatch(/\.koba-scenario-node--grid > \*\s*{[\s\S]*?grid-column:\s*span 12/);
  expect(css).toMatch(/\[data-koba-scenario-gap='none'\][\s\S]*?--koba-scenario-node-gap:\s*0/);
  expect(css).toMatch(/\[data-koba-scenario-gap='xs'\][\s\S]*?--koba-scenario-node-gap:\s*8px/);
  expect(css).toMatch(/\[data-koba-scenario-gap='xl'\][\s\S]*?--koba-scenario-node-gap:\s*40px/);
  expect(css).toMatch(/row-gap:\s*var\(--koba-scenario-node-gap,\s*16px\)/);
  expect(css).toMatch(/column-gap:\s*16px/);
  expect(css).toMatch(/row-gap:\s*var\(--koba-scenario-node-gap,\s*24px\)/);
  expect(css).toMatch(/column-gap:\s*24px/);
  expect(css).toMatch(/\.koba-scenario-screen__title:focus\s*{[\s\S]*?outline:\s*none[\s\S]*?text-decoration-thickness:\s*4px/);
  expect(css).toMatch(/\.koba-scenario-canvas__title:focus,/);
  expect(css).toMatch(/\.koba-scenario-inspector__title:focus\s*{/);
  expect(css).toMatch(/scroll-margin-block-start:\s*calc\(var\(--koba-header-height\) \+ 16px\)/);
  expect(css).toContain('@media (forced-colors: active)');
  expect(css).toContain('@media (prefers-reduced-motion: reduce)');
  expect(css).toMatch(
    /html\[data-koba-embedded='true'\][\s\S]*?\.koba-scenario-detail__header[\s\S]*?margin-bottom:\s*12px/
  );
  expect(css).not.toMatch(
    /html\[data-koba-embedded='true'\]\s*:is\([^)]*\.koba-scenario-technical/
  );
  expect(css).toMatch(
    /html\[data-koba-embedded='true'\][\s\S]*?\.koba-scenario-runtime-field__help[\s\S]*?clip:\s*rect\(0,\s*0,\s*0,\s*0\)/
  );
  expect(css).not.toMatch(/\.koba-scenario-mount\s+[>+~ ]/);
  expect(css).not.toMatch(/position:\s*sticky/);
});
