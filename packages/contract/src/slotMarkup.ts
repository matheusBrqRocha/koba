import type { CatalogComponent } from './types';

/**
 * Slot nomeado precisa do wrapper `<span slot="...">` para o browser roteá-lo;
 * o slot padrão precisa entrar como filho cru — senão o `<span>` vira o único
 * nó atribuído e quebra layout flex/`::slotted()` que dependa dos filhos reais
 * (ex.: tgr-button-group). Fonte única para React (GenericStage) e Angular
 * (generic-stage), que projetam o mesmo estado nos dois frameworks.
 */
export const buildSlotMarkup = (component: CatalogComponent, slots: Record<string, string>): string =>
  component.slots
    .map((slot) => (slot.name ? `<span slot="${slot.name}">${slots[slot.name] ?? ''}</span>` : (slots[''] ?? '')))
    .join('');
