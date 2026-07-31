import { CatalogList } from './components/CatalogList';
import { CompareStage } from './components/CompareStage';
import { GenericPlayground } from './components/GenericPlayground';
import { useMfeView } from './hooks/useMfeView';
import type { KobaMfeProps } from './types/catalog.types';
import './styles/mfe-react.css';

export const RootComponent = (props: KobaMfeProps) => {
  const catalog = props.catalog ?? [];
  const view = useMfeView(catalog, props.isCompare === true);

  if (view.kind === 'compare-idle') {
    return null;
  }

  if (view.kind === 'compare-stage') {
    const component = catalog.find((entry) => entry.key === view.componentKey);
    return component ? <CompareStage key={component.key} component={component} /> : null;
  }

  if (view.kind === 'list') {
    return (
      <article className="koba-react-mfe">
        <header className="koba-react-mfe__header">
          <p className="koba-react-mfe__badge">Micro-frontend React 18</p>
          <h2 className="koba-react-mfe__title">Componentes disponíveis</h2>
          <p className="koba-react-mfe__subtitle">
            Escolha um componente do Tangerina para abri-lo no playground React, renderizado
            nativamente via <code>@gol-smiles/tangerina-react</code>.
          </p>
        </header>
        <CatalogList catalog={catalog} basePath="/react" actionText="Abrir playground React" />
      </article>
    );
  }

  if (view.kind === 'not-found') {
    return (
      <article className="koba-react-mfe">
        <header className="koba-react-mfe__header">
          <h2 className="koba-react-mfe__title">Componente não encontrado</h2>
          <p className="koba-react-mfe__subtitle">
            <code>{view.componentKey}</code> não existe no catálogo.{' '}
            <a href="/react" data-koba-nav>
              Ver todos os componentes
            </a>
          </p>
        </header>
      </article>
    );
  }

  const component = catalog.find((entry) => entry.key === view.componentKey);

  if (!component) {
    return null;
  }

  return (
    <article className="koba-react-mfe">
      <a href="/react" data-koba-nav className="koba-react-mfe__back">
        ← Todos os componentes
      </a>
      <header className="koba-react-mfe__header">
        <p className="koba-react-mfe__badge">Micro-frontend React 18</p>
        <h2 className="koba-react-mfe__title">Playground React</h2>
        <p className="koba-react-mfe__subtitle">
          Você está vendo o Web Component <code>{component.tag}</code> do Tangerina renderizado como um
          componente React nativo, por meio do wrapper <code>@gol-smiles/tangerina-react</code>. Use o painel de
          propriedades para experimentar todas as variações.
        </p>
        {component.storybook ? (
          <p className="koba-react-mfe__reference">
            Documentação canônica:{' '}
            <a href={component.storybook.url} target="_blank" rel="noreferrer">
              <span>abrir {component.name} no Storybook</span>
              <span className="koba-external-link__icon" aria-hidden="true">
                ↗
              </span>
              <span className="koba-visually-hidden">(abre em nova aba)</span>
            </a>
          </p>
        ) : null}
      </header>
      <GenericPlayground key={component.key} component={component} />
    </article>
  );
};
