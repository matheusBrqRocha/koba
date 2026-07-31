import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output
} from '@angular/core';
import type { CatalogComponent } from '../types/catalog.types';
import { environmentVisibleControls } from '@koba/contract';

@Component({
  selector: 'koba-generic-controls',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="koba-angular-playground__controls">
      <h3 class="koba-angular-playground__controls-title">Propriedades</h3>
      <p class="koba-angular-playground__controls-hint">Ajuste os valores e veja o componente reagir na hora.</p>
      @for (prop of visibleProps(); track prop.name) {
        @switch (prop.kind) {
          @case ('toggle') {
            <label class="koba-angular-control koba-angular-control--toggle">
              <input
                class="koba-angular-control__checkbox"
                type="checkbox"
                [checked]="asBoolean(props()[prop.name])"
                (change)="propChange.emit({ name: prop.name, value: !asBoolean(props()[prop.name]) })"
              />
              <span class="koba-angular-control__toggle-text">
                <span class="koba-angular-control__heading">
                  <span class="koba-angular-control__label">{{ prop.name }}</span>
                </span>
                @if (prop.docs) {
                  <span class="koba-angular-control__description">{{ prop.docs }}</span>
                }
              </span>
            </label>
          }
          @case ('select') {
            <label class="koba-angular-control">
              <span class="koba-angular-control__heading">
                <span class="koba-angular-control__label">{{ prop.name }}</span>
              </span>
              <select
                class="koba-angular-control__field"
                [value]="props()[prop.name]"
                (change)="propChange.emit({ name: prop.name, value: selectValue($event) })"
              >
                @for (option of prop.options; track option) {
                  <option [value]="option">{{ option }}</option>
                }
              </select>
            </label>
          }
          @case ('number') {
            <label class="koba-angular-control">
              <span class="koba-angular-control__heading">
                <span class="koba-angular-control__label">{{ prop.name }}</span>
              </span>
              <input
                class="koba-angular-control__field"
                type="number"
                [value]="props()[prop.name]"
                (input)="propChange.emit({ name: prop.name, value: numberValue($event) })"
              />
            </label>
          }
          @case ('json') {
            <label class="koba-angular-control">
              <span class="koba-angular-control__heading">
                <span class="koba-angular-control__label">{{ prop.name }} (json)</span>
              </span>
              <textarea
                class="koba-angular-control__field koba-angular-control__field--json"
                rows="3"
                [value]="toJson(props()[prop.name])"
                (input)="onJsonInput(prop.name, $event)"
              ></textarea>
            </label>
          }
          @default {
            <label class="koba-angular-control">
              <span class="koba-angular-control__heading">
                <span class="koba-angular-control__label">{{ prop.name }}</span>
              </span>
              <input
                class="koba-angular-control__field"
                type="text"
                [value]="props()[prop.name]"
                (input)="propChange.emit({ name: prop.name, value: textValue($event) })"
              />
            </label>
          }
        }
      }
      @for (slot of component().slots; track slot.name) {
        <label class="koba-angular-control">
          <span class="koba-angular-control__heading">
            <span class="koba-angular-control__label">{{ slot.name ? 'Slot "' + slot.name + '"' : 'Slot padrão' }}</span>
          </span>
          <textarea
            class="koba-angular-control__field"
            rows="2"
            [value]="slots()[slot.name]"
            (input)="slotChange.emit({ name: slot.name, value: textValue($event) })"
          ></textarea>
        </label>
      }
    </div>
  `,
  styles: `
    .koba-angular-playground__controls {
      display: flex;
      flex-direction: column;
      gap: 16px;
      padding: 28px 24px;
      border-left: 1px solid #e4e4ea;
      background-color: #fafafc;
    }

    .koba-angular-playground__controls-title {
      margin: 0;
      font-size: 14px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 1.5px;
      color: #460e78;
    }

    .koba-angular-playground__controls-hint {
      margin: -8px 0 0;
      font-size: 13px;
      line-height: 1.5;
      color: #686872;
    }

    .koba-angular-control {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .koba-angular-control__heading {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex: 1;
    }

    .koba-angular-control__label {
      font-size: 13px;
      font-weight: 700;
      color: #2b2b33;
    }

    .koba-angular-control__field {
      padding: 9px 11px;
      border-radius: 8px;
      border: 1px solid #d5d5de;
      background-color: #ffffff;
      font-size: 14px;
      font-family: inherit;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;
    }

    .koba-angular-control__field:focus {
      outline: none;
      border-color: #ee7c38;
      box-shadow: 0 0 0 3px rgba(238, 124, 56, 0.2);
    }

    .koba-angular-control--toggle {
      flex-direction: row;
      align-items: flex-start;
      gap: 10px;
      padding: 10px 12px;
      border-radius: 8px;
      border: 1px solid transparent;
      cursor: pointer;
      transition: background-color 0.15s ease, border-color 0.15s ease;
    }

    .koba-angular-control--toggle:hover {
      background-color: #ffffff;
      border-color: #e4e4ea;
    }

    .koba-angular-control__checkbox {
      margin-top: 2px;
      width: 16px;
      height: 16px;
      accent-color: #460e78;
    }

    .koba-angular-control__toggle-text {
      display: flex;
      flex-direction: column;
      gap: 2px;
      flex: 1;
    }

    .koba-angular-control__description {
      font-size: 12px;
      line-height: 1.5;
      color: #686872;
    }

    @media (max-width: 820px) {
      .koba-angular-playground__controls {
        border-left: none;
        border-top: 1px solid #e4e4ea;
      }
    }
  `
})
export class GenericControlsComponent {
  readonly component = input.required<CatalogComponent>();
  readonly props = input.required<Record<string, unknown>>();
  readonly slots = input.required<Record<string, string>>();
  readonly propChange = output<{ name: string; value: unknown }>();
  readonly slotChange = output<{ name: string; value: string }>();
  protected readonly visibleProps = computed(() =>
    environmentVisibleControls(this.component())
  );

  protected asBoolean(value: unknown): boolean {
    return Boolean(value);
  }

  protected selectValue(event: Event): string {
    return (event.target as HTMLSelectElement).value;
  }

  protected textValue(event: Event): string {
    return (event.target as HTMLInputElement | HTMLTextAreaElement).value;
  }

  protected numberValue(event: Event): number {
    return Number((event.target as HTMLInputElement).value);
  }

  protected toJson(value: unknown): string {
    return JSON.stringify(value ?? null, null, 2);
  }

  protected onJsonInput(name: string, event: Event): void {
    try {
      const parsed: unknown = JSON.parse((event.target as HTMLTextAreaElement).value);
      this.propChange.emit({ name, value: parsed });
    } catch {
      // JSON inválido: ignora até o campo ficar parseável de novo.
    }
  }
}
