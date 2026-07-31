export interface EventLogEntry {
  readonly event: string;
  readonly detail: unknown;
}

export interface EventFire {
  readonly seq: number;
  readonly event: string;
  readonly detail: unknown;
  readonly at: number;
}

export interface EventCounter {
  readonly event: string;
  readonly count: number;
  readonly lastDetail: unknown;
  readonly lastAt: number;
}

export interface EventInspectorState {
  readonly counters: readonly EventCounter[];
  readonly recent: readonly EventFire[];
  readonly total: number;
}

export const EVENT_STREAM_CAP = 50;

const DETAIL_MAX_LENGTH = 200;

export const emptyInspectorState = (): EventInspectorState => ({ counters: [], recent: [], total: 0 });

export const recordEvent = (state: EventInspectorState, entry: EventLogEntry, at: number): EventInspectorState => {
  const seq = state.total + 1;
  const fire: EventFire = { seq, event: entry.event, detail: entry.detail, at };
  const index = state.counters.findIndex((counter) => counter.event === entry.event);
  const counters =
    index === -1
      ? [...state.counters, { event: entry.event, count: 1, lastDetail: entry.detail, lastAt: at }]
      : state.counters.map((counter, position) =>
          position === index ? { ...counter, count: counter.count + 1, lastDetail: entry.detail, lastAt: at } : counter
        );
  const recent = [fire, ...state.recent].slice(0, EVENT_STREAM_CAP);
  return { counters, recent, total: seq };
};

export const sortedCounters = (counters: readonly EventCounter[]): readonly EventCounter[] =>
  [...counters].sort((first, second) => first.event.localeCompare(second.event));

export const resolveLastEvent = (counters: readonly EventCounter[]): string =>
  counters.length === 0
    ? ''
    : counters.reduce((latest, counter) => (counter.lastAt > latest.lastAt ? counter : latest)).event;

const truncate = (value: string): string =>
  value.length > DETAIL_MAX_LENGTH ? `${value.slice(0, DETAIL_MAX_LENGTH)}…` : value;

const isDomNode = (value: unknown): value is { nodeName: string } =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as { nodeName?: unknown }).nodeName === 'string' &&
  typeof (value as { nodeType?: unknown }).nodeType === 'number';

const describePrimitive = (value: unknown): string | null => {
  if (value === undefined || value === null) return '—';
  if (typeof value === 'string') return truncate(value);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (typeof value === 'bigint') return `${value}n`;
  if (typeof value === 'symbol') return value.toString();
  if (typeof value === 'function') return `ƒ ${value.name || 'anonymous'}`;
  if (isDomNode(value)) return `<${value.nodeName.toLowerCase()}>`;
  return null;
};

export const formatEventDetail = (detail: unknown): string => {
  const primitive = describePrimitive(detail);
  if (primitive !== null) return primitive;

  const seen = new WeakSet<object>();
  try {
    const json = JSON.stringify(detail, (_key, value) => {
      if (typeof value === 'bigint') return `${value}n`;
      if (typeof value === 'function') return `ƒ ${value.name || 'anonymous'}`;
      if (isDomNode(value)) return `<${value.nodeName.toLowerCase()}>`;
      if (typeof value === 'object' && value !== null) {
        if (seen.has(value)) return '[Circular]';
        seen.add(value);
      }
      return value;
    });
    return json === undefined ? '—' : truncate(json);
  } catch {
    return String(detail);
  }
};
