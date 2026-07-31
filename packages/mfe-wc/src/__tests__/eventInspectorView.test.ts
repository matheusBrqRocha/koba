import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyInspectorState, recordEvent } from '@koba/contract';
import { createEventInspectorView } from '../runtime/eventInspectorView';

describe('Event Inspector da runtime Web Component', () => {
  beforeEach(() => {
    document.body.innerHTML = '<section id="inspector"></section>';
  });

  it('expõe um estado vazio compreensível e uma região de status', () => {
    const container = document.getElementById('inspector')!;
    const view = createEventInspectorView(container, vi.fn());

    view.render(emptyInspectorState());

    expect(container.textContent).toContain('Nenhum evento disparado ainda.');
    expect(container.querySelector('[role="status"]')).not.toBeNull();
    expect(container.querySelector('button')).toBeNull();
  });

  it('resume contadores, destaca o último evento e mostra o fluxo recente', () => {
    const container = document.getElementById('inspector')!;
    const view = createEventInspectorView(container, vi.fn());
    const first = recordEvent(emptyInspectorState(), { event: 'tgrOpen', detail: { open: true } }, 1_000);
    const second = recordEvent(first, { event: 'tgrChange', detail: 'novo valor' }, 2_000);
    const state = recordEvent(second, { event: 'tgrOpen', detail: { open: false } }, 3_000);

    view.render(state);

    const counters = Array.from(container.querySelectorAll('[data-event-counter]')).map((item) =>
      item.textContent?.replace(/\s+/g, ' ').trim()
    );
    expect(counters).toEqual(['tgrChange ×1', 'tgrOpen ×2']);
    expect(container.querySelector('[data-last-event]')?.textContent).toContain('tgrOpen');
    expect(container.querySelectorAll('[data-event-fire]')).toHaveLength(3);
    expect(container.textContent).toContain('{"open":false}');
  });

  it('oferece limpar por botão nativo', () => {
    const container = document.getElementById('inspector')!;
    const onClear = vi.fn();
    const view = createEventInspectorView(container, onClear);
    const state = recordEvent(emptyInspectorState(), { event: 'tgrClick', detail: undefined }, 1_000);

    view.render(state);
    container.querySelector<HTMLButtonElement>('button')!.click();

    expect(onClear).toHaveBeenCalledOnce();
  });
});
