import {
  formatEventDetail,
  resolveLastEvent,
  sortedCounters,
  type EventFire,
  type EventInspectorState
} from '@koba/contract';

export interface EventInspectorView {
  render(state: EventInspectorState): void;
  dispose(): void;
}

const formatTime = (at: number): string =>
  new Date(at).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  });

const createCounter = (event: string, count: number): HTMLLIElement => {
  const item = document.createElement('li');
  item.className = 'koba-wc-events__counter';
  item.dataset.eventCounter = event;

  const eventName = document.createElement('code');
  eventName.className = 'koba-wc-events__event';
  eventName.textContent = event;

  const total = document.createElement('span');
  total.className = 'koba-wc-events__count';
  total.textContent = `×${count}`;

  item.append(eventName, ' ', total);
  return item;
};

const createFire = (fire: EventFire): HTMLLIElement => {
  const item = document.createElement('li');
  item.className = 'koba-wc-events__fire';
  item.dataset.eventFire = '';
  item.dataset.eventEntry = '';

  const summary = document.createElement('div');
  summary.className = 'koba-wc-events__fire-summary';

  const sequence = document.createElement('span');
  sequence.className = 'koba-wc-events__sequence';
  sequence.textContent = `#${fire.seq}`;

  const eventName = document.createElement('code');
  eventName.className = 'koba-wc-events__fire-event';
  eventName.textContent = fire.event;

  const time = document.createElement('time');
  time.className = 'koba-wc-events__time';
  time.dateTime = new Date(fire.at).toISOString();
  time.textContent = formatTime(fire.at);

  const detail = document.createElement('pre');
  detail.className = 'koba-wc-events__detail';
  detail.dataset.eventDetail = '';
  detail.textContent = formatEventDetail(fire.detail);

  summary.append(sequence, eventName, time);
  item.append(summary, detail);
  return item;
};

export const createEventInspectorView = (
  container: HTMLElement,
  onClear: () => void
): EventInspectorView => {
  const render = (state: EventInspectorState): void => {
    container.className = 'koba-wc-events';
    container.dataset.eventInspector = '';
    container.innerHTML = `
      <header class="koba-wc-events__header">
        <div>
          <p class="koba-wc-events__eyebrow">Telemetria local</p>
          <h3 class="koba-wc-events__title">Event Inspector</h3>
        </div>
      </header>
      <div class="koba-wc-events__content" data-event-content></div>`;

    const header = container.querySelector<HTMLElement>('.koba-wc-events__header')!;
    const content = container.querySelector<HTMLElement>('.koba-wc-events__content')!;

    if (state.total === 0) {
      const empty = document.createElement('p');
      empty.className = 'koba-wc-events__empty';
      empty.role = 'status';
      empty.textContent = 'Nenhum evento disparado ainda.';
      content.append(empty);
      return;
    }

    const clearButton = document.createElement('button');
    clearButton.type = 'button';
    clearButton.className = 'koba-wc-events__clear';
    clearButton.textContent = 'Limpar eventos';
    clearButton.addEventListener('click', onClear, { once: true });
    header.append(clearButton);

    const counters = document.createElement('ul');
    counters.className = 'koba-wc-events__counters';
    counters.setAttribute('aria-label', 'Contagem de eventos');
    sortedCounters(state.counters).forEach((counter) => {
      counters.append(createCounter(counter.event, counter.count));
    });

    const last = document.createElement('p');
    last.className = 'koba-wc-events__last';
    last.dataset.lastEvent = '';
    last.append('Último evento: ');
    const lastName = document.createElement('code');
    lastName.textContent = resolveLastEvent(state.counters);
    last.append(lastName);

    const stream = document.createElement('ol');
    stream.className = 'koba-wc-events__stream';
    stream.setAttribute('aria-label', 'Eventos recentes, do mais novo para o mais antigo');
    stream.setAttribute('aria-live', 'polite');
    state.recent.forEach((fire) => stream.append(createFire(fire)));

    content.append(counters, last, stream);
  };

  return {
    render,
    dispose: () => container.replaceChildren()
  };
};
