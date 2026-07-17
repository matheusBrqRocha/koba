import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { EventCounter } from '../types/compare.types';
import { resolveLastEvent } from '../utils/event-counters';

@Component({
  selector: 'koba-event-log',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="koba-angular-eventlog">
      <h4 class="koba-angular-eventlog__title">Eventos</h4>
      @if (counters().length === 0) {
        <p class="koba-angular-eventlog__empty">Nenhum evento disparado ainda.</p>
      } @else {
        <ul class="koba-angular-eventlog__counters">
          @for (counter of counters(); track counter.event) {
            <li class="koba-angular-eventlog__counter">
              <code class="koba-angular-eventlog__event">{{ counter.event }}</code>
              <span class="koba-angular-eventlog__count">×{{ counter.count }}</span>
              <pre class="koba-angular-eventlog__detail">{{ toJson(counter.lastDetail) }}</pre>
            </li>
          }
        </ul>
        <p class="koba-angular-eventlog__last">Último: <code>{{ lastEvent() }}</code></p>
      }
    </div>
  `,
  styles: `
    .koba-angular-eventlog {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 12px 0 0;
    }

    .koba-angular-eventlog__title {
      margin: 0;
      font-size: 12px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 1.2px;
      color: #8a8a94;
    }

    .koba-angular-eventlog__empty {
      margin: 0;
      font-size: 13px;
      color: #8a8a94;
    }

    .koba-angular-eventlog__counters {
      display: flex;
      flex-direction: column;
      gap: 4px;
      margin: 0;
      padding: 0;
      list-style: none;
      max-height: 168px;
      overflow-y: auto;
    }

    .koba-angular-eventlog__counter {
      display: flex;
      align-items: baseline;
      gap: 8px;
      font-size: 12px;
      min-width: 0;
    }

    .koba-angular-eventlog__event {
      font-weight: 700;
    }

    .koba-angular-eventlog__count {
      flex-shrink: 0;
      padding: 1px 7px;
      border-radius: 999px;
      background-color: #fdf0e7;
      color: #ee7c38;
      font-weight: 800;
      font-variant-numeric: tabular-nums;
    }

    .koba-angular-eventlog__detail {
      flex: 1;
      min-width: 0;
      margin: 0;
      color: #8a8a94;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .koba-angular-eventlog__last {
      margin: 0;
      font-size: 11px;
      color: #8a8a94;
    }
  `
})
export class EventLogComponent {
  readonly counters = input.required<readonly EventCounter[]>();

  protected readonly lastEvent = computed(() => resolveLastEvent(this.counters()));

  protected toJson(value: unknown): string {
    return JSON.stringify(value);
  }
}
