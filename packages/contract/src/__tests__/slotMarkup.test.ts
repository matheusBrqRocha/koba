import { describe, expect, it } from 'vitest';
import type { CatalogComponent } from '../types';
import { buildSlotMarkup } from '../slotMarkup';

const componentWithSlots = (slots: CatalogComponent['slots']): CatalogComponent => ({
  key: 'x',
  tag: 'tgr-x',
  name: 'X',
  description: '',
  reactExport: 'TgrX',
  props: [],
  events: [],
  slots,
  initialArgs: {}
});

describe('buildSlotMarkup', () => {
  it('projeta o slot padrão como filho cru, sem wrapper <span>', () => {
    const component = componentWithSlots([{ name: '', defaultContent: '' }]);
    expect(buildSlotMarkup(component, { '': '<svg></svg>' })).toBe('<svg></svg>');
  });

  it('envolve slot nomeado em <span slot="...">', () => {
    const component = componentWithSlots([{ name: 'icon', defaultContent: '' }]);
    expect(buildSlotMarkup(component, { icon: '<i></i>' })).toBe('<span slot="icon"><i></i></span>');
  });

  it('usa string vazia quando o slot não tem valor', () => {
    const component = componentWithSlots([
      { name: '', defaultContent: '' },
      { name: 'end', defaultContent: '' }
    ]);
    expect(buildSlotMarkup(component, {})).toBe('<span slot="end"></span>');
  });

  it('concatena múltiplos slots na ordem do catálogo', () => {
    const component = componentWithSlots([
      { name: '', defaultContent: '' },
      { name: 'end', defaultContent: '' }
    ]);
    expect(buildSlotMarkup(component, { '': 'raw', end: 'E' })).toBe('raw<span slot="end">E</span>');
  });

  it('retorna string vazia quando não há slots', () => {
    expect(buildSlotMarkup(componentWithSlots([]), {})).toBe('');
  });
});
