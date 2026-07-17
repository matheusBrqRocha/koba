import { ChangeDetectionStrategy, Component, input, linkedSignal } from '@angular/core';
import { EventLogComponent } from '../components/event-log.component';
import { GenericControlsComponent } from '../components/generic-controls.component';
import { GenericStageComponent } from '../components/generic-stage.component';
import type { CatalogComponent } from '../types/catalog.types';
import type { EventCounter, EventLogEntry } from '../types/compare.types';
import { accumulateEvent } from '../utils/event-counters';

@Component({
  selector: 'koba-generic-playground',
  imports: [EventLogComponent, GenericControlsComponent, GenericStageComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="koba-angular-playground">
      <div class="koba-angular-playground__preview">
        <span class="koba-angular-playground__preview-tag">Pré-visualização ao vivo</span>
        <div class="koba-angular-playground__stage">
          <koba-generic-stage
            [component]="component()"
            [props]="props()"
            [slots]="slots()"
            (eventFired)="onEvent($event)"
          ></koba-generic-stage>
        </div>
        <koba-event-log [counters]="counters()"></koba-event-log>
      </div>
      <koba-generic-controls
        [component]="component()"
        [props]="props()"
        [slots]="slots()"
        (propChange)="onPropChange($event)"
        (slotChange)="onSlotChange($event)"
      ></koba-generic-controls>
    </section>
  `,
  styles: `
    .koba-angular-playground {
      display: grid;
      grid-template-columns: 1fr 320px;
      border-radius: 14px;
      border: 1px solid #e4e4ea;
      background-color: #ffffff;
      box-shadow: 0 1px 3px rgba(13, 13, 18, 0.06), 0 8px 24px rgba(13, 13, 18, 0.05);
      overflow: hidden;
    }

    .koba-angular-playground__preview {
      display: flex;
      flex-direction: column;
      gap: 16px;
      padding: 28px 32px 24px;
    }

    .koba-angular-playground__preview-tag {
      align-self: flex-start;
      font-size: 12px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 1.2px;
      color: #8a8a94;
    }

    .koba-angular-playground__stage {
      display: flex;
      align-items: center;
      justify-content: center;
      flex: 1;
      min-height: 220px;
      padding: 32px;
      border-radius: 10px;
      border: 1px dashed #d5d5de;
      background-color: #fafafc;
      background-image: radial-gradient(circle at 1px 1px, #e2e2ea 1px, transparent 0);
      background-size: 18px 18px;
    }

    @media (max-width: 820px) {
      .koba-angular-playground {
        grid-template-columns: 1fr;
      }
    }
  `
})
export class GenericPlaygroundComponent {
  readonly component = input.required<CatalogComponent>();

  protected readonly props = linkedSignal<CatalogComponent, Record<string, unknown>>({
    source: this.component,
    computation: (component) => ({ ...component.initialArgs })
  });

  protected readonly slots = linkedSignal<CatalogComponent, Record<string, string>>({
    source: this.component,
    computation: (component) => Object.fromEntries(component.slots.map((slot) => [slot.name, slot.defaultContent]))
  });

  private readonly countersSignal = linkedSignal<CatalogComponent, EventCounter[]>({
    source: this.component,
    computation: () => []
  });
  protected readonly counters = this.countersSignal.asReadonly();

  protected onPropChange({ name, value }: { name: string; value: unknown }): void {
    this.props.update((current) => ({ ...current, [name]: value }));
  }

  protected onSlotChange({ name, value }: { name: string; value: string }): void {
    this.slots.update((current) => ({ ...current, [name]: value }));
  }

  protected onEvent(entry: EventLogEntry): void {
    this.countersSignal.update((current) => accumulateEvent(current, entry));
  }
}
