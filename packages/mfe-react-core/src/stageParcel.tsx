import singleSpaReact from 'single-spa-react';
import { CompareStage } from './components/CompareStage';
import type { CatalogComponent } from './types/catalog.types';
import type { ReactDeps } from './lifecycles';

interface StageParcelProps {
  componentKey: string;
  catalog: readonly CatalogComponent[];
}

const StageRoot = ({ componentKey, catalog }: StageParcelProps) => {
  const component = catalog.find((entry) => entry.key === componentKey);
  return component ? <CompareStage key={component.key} component={component} /> : null;
};

export const createStageParcel = ({ React, ReactDOMClient }: ReactDeps) =>
  singleSpaReact({
    React,
    ReactDOMClient,
    rootComponent: StageRoot,
    errorBoundary: (error) => <div className="koba-react-mfe__error">{String(error)}</div>
  });
