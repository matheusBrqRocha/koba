import { describe, expect, it } from 'vitest';
import {
  EVENT_STREAM_CAP,
  emptyInspectorState,
  formatEventDetail,
  recordEvent,
  resolveLastEvent,
  sortedCounters
} from '../eventInspector';

describe('recordEvent', () => {
  it('cria um contador no primeiro disparo e registra o fire no stream', () => {
    const state = recordEvent(emptyInspectorState(), { event: 'tgrChange', detail: { value: 'a' } }, 10);

    expect(state.total).toBe(1);
    expect(state.counters).toEqual([{ event: 'tgrChange', count: 1, lastDetail: { value: 'a' }, lastAt: 10 }]);
    expect(state.recent).toEqual([{ seq: 1, event: 'tgrChange', detail: { value: 'a' }, at: 10 }]);
  });

  it('incrementa o contador do mesmo evento e mantém o último detail', () => {
    const first = recordEvent(emptyInspectorState(), { event: 'tgrInput', detail: 'a' }, 1);
    const second = recordEvent(first, { event: 'tgrInput', detail: 'ab' }, 2);

    expect(second.counters).toEqual([{ event: 'tgrInput', count: 2, lastDetail: 'ab', lastAt: 2 }]);
    expect(second.total).toBe(2);
  });

  it('mantém contadores separados por nome de evento', () => {
    let state = recordEvent(emptyInspectorState(), { event: 'tgrFocus', detail: null }, 1);
    state = recordEvent(state, { event: 'tgrBlur', detail: null }, 2);

    expect(state.counters.map((counter) => counter.event)).toEqual(['tgrFocus', 'tgrBlur']);
    expect(state.total).toBe(2);
  });

  it('prepende os disparos mais recentes e limita o stream ao cap', () => {
    let state = emptyInspectorState();
    for (let index = 0; index < EVENT_STREAM_CAP + 5; index += 1) {
      state = recordEvent(state, { event: 'tgrInput', detail: index }, index);
    }

    expect(state.recent).toHaveLength(EVENT_STREAM_CAP);
    expect(state.recent[0].seq).toBe(EVENT_STREAM_CAP + 5);
    expect(state.total).toBe(EVENT_STREAM_CAP + 5);
  });

  it('não muta o estado anterior', () => {
    const before = emptyInspectorState();
    recordEvent(before, { event: 'tgrClick', detail: null }, 1);

    expect(before).toEqual({ counters: [], recent: [], total: 0 });
  });
});

describe('sortedCounters', () => {
  it('ordena os contadores por nome de evento para diff estável', () => {
    const counters = [
      { event: 'tgrFocus', count: 1, lastDetail: null, lastAt: 1 },
      { event: 'tgrBlur', count: 1, lastDetail: null, lastAt: 2 }
    ];

    expect(sortedCounters(counters).map((counter) => counter.event)).toEqual(['tgrBlur', 'tgrFocus']);
  });
});

describe('resolveLastEvent', () => {
  it('retorna string vazia sem contadores', () => {
    expect(resolveLastEvent([])).toBe('');
  });

  it('retorna o evento com maior lastAt', () => {
    expect(
      resolveLastEvent([
        { event: 'tgrClick', count: 1, lastDetail: null, lastAt: 20 },
        { event: 'tgrFocus', count: 1, lastDetail: null, lastAt: 99 }
      ])
    ).toBe('tgrFocus');
  });
});

describe('formatEventDetail', () => {
  it('formata ausência de payload como travessão', () => {
    expect(formatEventDetail(undefined)).toBe('—');
    expect(formatEventDetail(null)).toBe('—');
  });

  it('serializa objetos simples', () => {
    expect(formatEventDetail({ value: 'a', checked: true })).toBe('{"value":"a","checked":true}');
  });

  it('não quebra em referência circular', () => {
    const circular: Record<string, unknown> = { name: 'node' };
    circular.self = circular;

    expect(() => formatEventDetail(circular)).not.toThrow();
    expect(formatEventDetail(circular)).toContain('[Circular]');
  });

  it('rotula nó DOM sem serializar a árvore inteira', () => {
    const fakeNode = { nodeName: 'DIV', nodeType: 1, innerHTML: '<span></span>' };

    expect(formatEventDetail(fakeNode)).toBe('<div>');
  });

  it('trunca payloads longos', () => {
    const long = 'x'.repeat(500);

    expect(formatEventDetail(long).endsWith('…')).toBe(true);
    expect(formatEventDetail(long).length).toBeLessThan(long.length);
  });
});
