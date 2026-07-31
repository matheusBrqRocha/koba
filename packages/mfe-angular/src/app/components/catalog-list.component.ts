import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { runtimeCoverageText } from '@koba/contract';
import type { CatalogComponent } from '../types/catalog.types';

@Component({
  selector: 'koba-catalog-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (catalog().length === 0) {
      <p class="koba-angular-catalog__empty">
        Nenhum componente recebido do shell. Verifique o catálogo no <code>&#64;koba/root-config</code>.
      </p>
    } @else {
      <div class="koba-angular-catalog">
        @for (component of catalog(); track component.key) {
          <a [href]="basePath() + '/' + component.key" data-koba-nav class="koba-angular-catalog__card">
            <span class="koba-angular-catalog__tag">{{ component.tag }}</span>
            <span class="koba-angular-catalog__name">{{ component.name }}</span>
            <span class="koba-angular-catalog__description">{{ component.description }}</span>
            <span class="koba-angular-catalog__coverage">{{ runtimeCoverage(component) }}</span>
            <span class="koba-angular-catalog__action">{{ actionText() }} →</span>
          </a>
        }
      </div>
    }
  `,
  styles: `
    .koba-angular-catalog {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
      gap: 20px;
    }

    .koba-angular-catalog__empty {
      margin: 0;
      font-size: 14px;
      color: #686872;
    }

    .koba-angular-catalog__card {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 24px;
      border-radius: 14px;
      border: 1px solid #e4e4ea;
      background-color: #ffffff;
      text-decoration: none;
      color: #0d0d12;
      box-shadow: 0 1px 3px rgba(13, 13, 18, 0.06), 0 8px 24px rgba(13, 13, 18, 0.05);
      transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
    }

    .koba-angular-catalog__card:hover {
      transform: translateY(-3px);
      border-color: #ee7c38;
      box-shadow: 0 4px 12px rgba(13, 13, 18, 0.1), 0 16px 40px rgba(13, 13, 18, 0.12);
    }

    .koba-angular-catalog__tag {
      align-self: flex-start;
      padding: 2px 8px;
      border-radius: 5px;
      background-color: #fdf0e7;
      font-family: ui-monospace, 'SF Mono', monospace;
      font-size: 12px;
      color: #8f3d0c;
    }

    .koba-angular-catalog__name {
      font-size: 20px;
      font-weight: 800;
    }

    .koba-angular-catalog__description {
      font-size: 14px;
      line-height: 1.6;
      color: #5c5c66;
    }

    .koba-angular-catalog__coverage {
      font-size: 12px;
      line-height: 1.5;
      font-weight: 700;
      color: #5c5c66;
    }

    .koba-angular-catalog__action {
      margin-top: 10px;
      font-size: 14px;
      font-weight: 700;
      color: #16663f;
    }

    @media (prefers-reduced-motion: reduce) {
      .koba-angular-catalog__card {
        animation: none !important;
        transition: none;
      }

      .koba-angular-catalog__card:hover {
        transform: none;
      }
    }
  `
})
export class CatalogListComponent {
  readonly catalog = input.required<readonly CatalogComponent[]>();
  readonly basePath = input.required<string>();
  readonly actionText = input.required<string>();
  protected readonly runtimeCoverage = runtimeCoverageText;
}
