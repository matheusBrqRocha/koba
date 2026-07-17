import type { CatalogComponent } from '../types/catalog.types';
import { useEventLog } from '../hooks/useEventLog';
import { useGenericPlayground } from '../hooks/useGenericPlayground';
import { EventLog } from './EventLog';
import { GenericControls } from './GenericControls';
import { GenericStage } from './GenericStage';

interface GenericPlaygroundProps {
  component: CatalogComponent;
}

export const GenericPlayground = ({ component }: GenericPlaygroundProps) => {
  const { state, handlers } = useGenericPlayground(component);
  const { counters, logEvent } = useEventLog();

  return (
    <section className="koba-react-playground">
      <div className="koba-react-playground__preview">
        <span className="koba-react-playground__preview-tag">Pré-visualização ao vivo</span>
        <div className="koba-react-playground__stage">
          <GenericStage component={component} props={state.props} slots={state.slots} onEvent={logEvent} />
        </div>
        <EventLog counters={counters} />
      </div>
      <GenericControls
        component={component}
        props={state.props}
        slots={state.slots}
        onPropChange={handlers.setProp}
        onSlotChange={handlers.setSlot}
      />
    </section>
  );
};
