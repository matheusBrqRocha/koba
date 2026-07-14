import type { EventLogEntry } from '../hooks/useEventLog';

interface EventLogProps {
  entries: readonly EventLogEntry[];
}

export const EventLog = ({ entries }: EventLogProps) => (
  <div className="koba-react-eventlog">
    <h4 className="koba-react-eventlog__title">Eventos</h4>
    {entries.length === 0 ? (
      <p className="koba-react-eventlog__empty">Nenhum evento disparado ainda.</p>
    ) : (
      <ul className="koba-react-eventlog__list">
        {entries.map((entry, index) => (
          <li key={index} className="koba-react-eventlog__item">
            <code>{entry.event}</code>
            <pre>{JSON.stringify(entry.detail)}</pre>
          </li>
        ))}
      </ul>
    )}
  </div>
);
