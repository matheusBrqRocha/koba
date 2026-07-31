import { formatEventDetail, resolveLastEvent, sortedCounters, type EventInspectorState } from '@koba/contract';

interface EventLogProps {
  state: EventInspectorState;
  onClear: () => void;
}

const formatTime = (at: number): string => new Date(at).toLocaleTimeString('pt-BR', { hour12: false });

export const EventLog = ({ state, onClear }: EventLogProps) => (
  <div className="koba-react-eventlog" data-event-inspector>
    <div className="koba-react-eventlog__head">
      <h3 className="koba-react-eventlog__title">Event Inspector</h3>
      {state.total > 0 && (
        <button type="button" className="koba-react-eventlog__clear" onClick={onClear}>
          Limpar eventos
        </button>
      )}
    </div>
    <div className="koba-react-eventlog__content" data-event-content>
      {state.total === 0 ? (
        <p className="koba-react-eventlog__empty" role="status">
          Nenhum evento disparado ainda.
        </p>
      ) : (
        <>
        <ul className="koba-react-eventlog__counters" aria-label="Contagem de eventos">
          {sortedCounters(state.counters).map((counter) => (
            <li
              key={counter.event}
              className="koba-react-eventlog__counter"
              data-event-counter={counter.event}
            >
              <code className="koba-react-eventlog__event">{counter.event}</code>{' '}
              <span className="koba-react-eventlog__count">×{counter.count}</span>
            </li>
          ))}
        </ul>
        <p className="koba-react-eventlog__last" data-last-event>
          Último evento: <code>{resolveLastEvent(state.counters)}</code>
        </p>
        <ol
          className="koba-react-eventlog__stream"
          aria-label="Eventos recentes, do mais novo para o mais antigo"
          aria-live="polite"
        >
          {state.recent.map((fire) => (
            <li key={fire.seq} className="koba-react-eventlog__fire" data-event-entry>
              <div className="koba-react-eventlog__fire-summary">
                <span className="koba-react-eventlog__seq">#{fire.seq}</span>
                <code className="koba-react-eventlog__fire-event">{fire.event}</code>
                <time className="koba-react-eventlog__time" dateTime={new Date(fire.at).toISOString()}>
                  {formatTime(fire.at)}
                </time>
              </div>
              <pre className="koba-react-eventlog__detail" data-event-detail>
                {formatEventDetail(fire.detail)}
              </pre>
            </li>
          ))}
        </ol>
        </>
      )}
    </div>
  </div>
);
