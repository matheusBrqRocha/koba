import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import type { CatalogComponent } from '../types/catalog.types';
import type { CompareState, EventInspectorState, EventLogEntry } from '../types/compare.types';
import { CompareStateService } from '../services/compare-state.service';
import {
  defaultCompareState,
  emptyInspectorState,
  isRuntimeAvailable,
  parseCompareState,
  recordEvent
} from '@koba/contract';
import { EventLogComponent } from './event-log.component';
import { GenericStageComponent } from './generic-stage.component';

@Component({
  selector: 'koba-compare-stage',
  imports: [EventLogComponent, GenericStageComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="koba-angular-compare">
      <header class="koba-angular-compare__header">
        <span class="koba-angular-compare__dot" aria-hidden="true"></span>
        <span class="koba-angular-compare__framework">Angular 20</span>
        <code class="koba-angular-compare__package">&#64;gol-smiles/tangerina-angular</code>
      </header>
      <div class="koba-angular-compare__stage">
        <koba-generic-stage
          [component]="component()"
          [props]="state().props"
          [slots]="state().slots"
          (eventFired)="onEvent($event)"
        ></koba-generic-stage>
      </div>
      @if (runtimeAvailable()) {
        <koba-event-log [state]="inspector()" (clear)="onClear()"></koba-event-log>
      }
    </div>
  `,
  styles: `
    .koba-angular-compare {
      display: flex;
      flex-direction: column;
      gap: 16px;
      padding: 24px;
    }

    .koba-angular-compare__header {
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 44px;
    }

    .koba-angular-compare__dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background-color: #ee7c38;
      box-shadow: 0 0 0 4px #fdf0e7;
    }

    .koba-angular-compare__framework {
      font-size: 15px;
      font-weight: 800;
    }

    .koba-angular-compare__package {
      font-family: ui-monospace, 'SF Mono', monospace;
      font-size: 11px;
      color: #686872;
    }

    .koba-angular-compare__stage {
      display: flex;
      align-items: center;
      justify-content: safe center;
      min-height: 180px;
      padding: 24px;
      border-radius: 10px;
      border: 1px dashed #d5d5de;
      background-color: #fafafc;
      background-image: radial-gradient(circle at 1px 1px, #e2e2ea 1px, transparent 0);
      background-size: 18px 18px;
      overflow-x: auto;
    }
  `
})
export class CompareStageComponent {
  readonly component = input.required<CatalogComponent>();
  protected readonly runtimeAvailable = computed(() =>
    isRuntimeAvailable(this.component(), 'angular')
  );

  private readonly compareStateService = inject(CompareStateService);
  private readonly inspectorSignal = signal<EventInspectorState>(emptyInspectorState());
  protected readonly inspector = this.inspectorSignal.asReadonly();

  private readonly fallbackState = computed<CompareState>(() => defaultCompareState(this.component()));

  protected readonly state = computed<CompareState>(() => {
    const broadcast = this.compareStateService.latest();
    if (broadcast && broadcast.componentKey === this.component().key) {
      return broadcast;
    }
    return parseCompareState(window.location.search, this.fallbackState());
  });

  constructor() {
    effect(() => {
      this.component();
      untracked(() => this.inspectorSignal.set(emptyInspectorState()));
    });
  }

  protected onEvent(entry: EventLogEntry): void {
    this.inspectorSignal.update((current) => recordEvent(current, entry, Date.now()));
  }

  protected onClear(): void {
    this.inspectorSignal.set(emptyInspectorState());
  }
}
