import type { CatalogListProps } from '../types/catalog.types';
import { runtimeCoverageText } from '@koba/contract';

export const CatalogList = ({ catalog, basePath, actionText }: CatalogListProps) => {
  if (catalog.length === 0) {
    return (
      <p className="koba-react-catalog__empty">
        Nenhum componente recebido do shell. Verifique o catálogo no <code>@koba/root-config</code>.
      </p>
    );
  }

  return (
    <div className="koba-react-catalog">
      {catalog.map((component) => (
        <a
          key={component.key}
          href={`${basePath}/${component.key}`}
          data-koba-nav
          className="koba-react-catalog__card"
        >
          <span className="koba-react-catalog__tag">{component.tag}</span>
          <span className="koba-react-catalog__name">{component.name}</span>
          <span className="koba-react-catalog__description">{component.description}</span>
          <span className="koba-react-catalog__coverage">
            {runtimeCoverageText(component)}
          </span>
          <span className="koba-react-catalog__action">{actionText} →</span>
        </a>
      ))}
    </div>
  );
};
