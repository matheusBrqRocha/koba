import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { CatalogListComponent } from './components/catalog-list.component';
import { CompareStageComponent } from './components/compare-stage.component';
import { GenericPlaygroundComponent } from './pages/generic-playground.component';
import { KobaLocationService } from './services/koba-location.service';
import { kobaCatalog, kobaIsCompare } from './koba-context';
import type { CatalogComponent, MfeView } from './types/catalog.types';

@Component({
  selector: 'koba-angular-root',
  imports: [CatalogListComponent, CompareStageComponent, GenericPlaygroundComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @switch (view().kind) {
      @case ('compare-idle') {}
      @case ('compare-stage') {
        @if (selectedComponent(); as component) {
          <koba-compare-stage [component]="component"></koba-compare-stage>
        }
      }
      @case ('list') {
        <article class="koba-angular-mfe">
          <header class="koba-angular-mfe__header">
            <p class="koba-angular-mfe__badge">Micro-frontend Angular 20</p>
            <h2 class="koba-angular-mfe__title">Componentes disponíveis</h2>
            <p class="koba-angular-mfe__subtitle">
              Escolha um componente do Tangerina para abri-lo no playground Angular, renderizado
              nativamente via <code>&#64;gol-smiles/tangerina-angular</code>.
            </p>
          </header>
          <koba-catalog-list
            [catalog]="catalog()"
            basePath="/angular"
            actionText="Abrir playground Angular"
          ></koba-catalog-list>
        </article>
      }
      @case ('not-found') {
        <article class="koba-angular-mfe">
          <header class="koba-angular-mfe__header">
            <h2 class="koba-angular-mfe__title">Componente não encontrado</h2>
            <p class="koba-angular-mfe__subtitle">
              Esse componente não existe no catálogo.
              <a href="/angular" data-koba-nav>Ver todos os componentes</a>
            </p>
          </header>
        </article>
      }
      @default {
        @if (selectedComponent(); as component) {
          <article class="koba-angular-mfe">
            <a href="/angular" data-koba-nav class="koba-angular-mfe__back">← Todos os componentes</a>
            <header class="koba-angular-mfe__header">
              <p class="koba-angular-mfe__badge">Micro-frontend Angular 20</p>
              <h2 class="koba-angular-mfe__title">Playground Angular</h2>
              <p class="koba-angular-mfe__subtitle">
                Você está vendo o Web Component <code>{{ component.tag }}</code> do Tangerina renderizado com
                as diretivas nativas do wrapper <code>&#64;gol-smiles/tangerina-angular</code>. Use o painel de
                propriedades para experimentar todas as variações.
              </p>
            </header>
            <koba-generic-playground [component]="component"></koba-generic-playground>
          </article>
        }
      }
    }
  `,
  styles: `
    .koba-angular-mfe {
      display: flex;
      flex-direction: column;
      gap: 28px;
    }

    .koba-angular-mfe__header {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .koba-angular-mfe__badge {
      align-self: flex-start;
      margin: 0;
      padding: 5px 12px;
      border-radius: 999px;
      background-color: #fdf0e7;
      color: #c05a1a;
      font-size: 12px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 1.2px;
    }

    .koba-angular-mfe__title {
      margin: 0;
      font-size: 30px;
      letter-spacing: -0.3px;
    }

    .koba-angular-mfe__subtitle {
      margin: 0;
      max-width: 640px;
      font-size: 15px;
      line-height: 1.65;
      color: #5c5c66;
    }

    .koba-angular-mfe__subtitle code {
      padding: 1px 6px;
      border-radius: 5px;
      background-color: rgba(70, 14, 120, 0.08);
      font-family: ui-monospace, 'SF Mono', monospace;
      font-size: 0.9em;
      color: #460e78;
    }

    .koba-angular-mfe__back {
      align-self: flex-start;
      font-size: 13px;
      font-weight: 700;
      color: #c05a1a;
      text-decoration: none;
    }

    .koba-angular-mfe__back:hover {
      text-decoration: underline;
    }
  `
})
export class AppComponent {
  private readonly locationService = inject(KobaLocationService);

  protected readonly catalog = kobaCatalog.asReadonly();

  protected readonly view = computed<MfeView>(() => {
    const segments = this.locationService.pathname().split('/').filter(Boolean);
    const componentKey = segments[1];
    const isKnownComponent = componentKey
      ? kobaCatalog().some((component) => component.key === componentKey)
      : false;

    if (kobaIsCompare()) {
      return componentKey && isKnownComponent
        ? { kind: 'compare-stage', componentKey }
        : { kind: 'compare-idle' };
    }
    if (!componentKey) {
      return { kind: 'list' };
    }
    return isKnownComponent
      ? { kind: 'playground', componentKey }
      : { kind: 'not-found', componentKey };
  });

  protected readonly selectedComponent = computed<CatalogComponent | undefined>(() => {
    const view = this.view();
    if (view.kind !== 'playground' && view.kind !== 'compare-stage') {
      return undefined;
    }
    return kobaCatalog().find((component) => component.key === view.componentKey);
  });
}
