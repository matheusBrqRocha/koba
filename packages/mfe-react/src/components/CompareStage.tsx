import type { CatalogComponent } from '../types/catalog.types';
import { isRuntimeAvailable } from '@koba/contract';
import { useCompareStage } from '../hooks/useCompareStage';
import { useEventLog } from '../hooks/useEventLog';
import { EventLog } from './EventLog';
import { GenericStage } from './GenericStage';

interface CompareStageProps {
  component: CatalogComponent;
}

export const CompareStage = ({ component }: CompareStageProps) => {
  const { state } = useCompareStage(component);
  const { state: eventState, logEvent, clear: clearEvents } = useEventLog();
  const runtimeAvailable = isRuntimeAvailable(component, 'react');

  return (
    <div className="koba-react-compare">
      <header className="koba-react-compare__header">
        <span className="koba-react-compare__dot" aria-hidden="true"></span>
        <span className="koba-react-compare__framework">React 18</span>
        <code className="koba-react-compare__package">@gol-smiles/tangerina-react</code>
      </header>
      <div className="koba-react-compare__stage">
        <GenericStage component={component} props={state.props} slots={state.slots} onEvent={logEvent} />
      </div>
      {runtimeAvailable ? <EventLog state={eventState} onClear={clearEvents} /> : null}
    </div>
  );
};
