import type { CatalogComponent } from './types';

const escapeHtml = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');

export const storybookReferenceMarkup = (
  component: CatalogComponent
): string =>
  component.storybook
    ? `<p class="koba-component-reference">
         Documentação canônica:
         <a href="${escapeHtml(component.storybook.url)}" target="_blank" rel="noreferrer">
           <span>abrir ${escapeHtml(component.name)} no Storybook</span>
           <span class="koba-external-link__icon" aria-hidden="true">↗</span>
           <span class="koba-visually-hidden">(abre em nova aba)</span>
         </a>
       </p>`
    : '';
