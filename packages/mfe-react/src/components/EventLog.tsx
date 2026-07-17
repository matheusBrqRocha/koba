import type { EventCounter } from '../hooks/useEventLog';

interface EventLogProps {
  counters: readonly EventCounter[];
}

const resolveLastEvent = (counters: readonly EventCounter[]): string =>
  counters.reduce((latest, counter) => (counter.lastAt > latest.lastAt ? counter : latest)).event;

export const EventLog = ({ counters }: EventLogProps) => (
  <div className="koba-react-eventlog">
    <h4 className="koba-react-eventlog__title">Eventos</h4>
    {counters.length === 0 ? (
      <p className="koba-react-eventlog__empty">Nenhum evento disparado ainda.</p>
    ) : (
      <>
        <ul className="koba-react-eventlog__counters">
          {counters.map((counter) => (
            <li key={counter.event} className="koba-react-eventlog__counter">
              <code className="koba-react-eventlog__event">{counter.event}</code>
              <span className="koba-react-eventlog__count">×{counter.count}</span>
              <pre className="koba-react-eventlog__detail">{JSON.stringify(counter.lastDetail)}</pre>
            </li>
          ))}
        </ul>
        <p className="koba-react-eventlog__last">
          Último: <code>{resolveLastEvent(counters)}</code>
        </p>
      </>
    )}
  </div>
);
