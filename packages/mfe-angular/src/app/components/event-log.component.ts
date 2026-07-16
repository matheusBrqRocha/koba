import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { EventLogEntry } from '../types/compare.types';

@Component({
  selector: 'koba-event-log',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="koba-angular-eventlog">
      <h4 class="koba-angular-eventlog__title">Eventos</h4>
      @if (entries().length === 0) {
        <p class="koba-angular-eventlog__empty">Nenhum evento disparado ainda.</p>
      } @else {
        <ul class="koba-angular-eventlog__list">
          @for (entry of entries(); track $index) {
            <li class="koba-angular-eventlog__item">
              <code>{{ entry.event }}</code>
              <pre>{{ toJson(entry.detail) }}</pre>
            </li>
          }
        </ul>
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

    .koba-angular-eventlog__list {
      display: flex;
      flex-direction: column;
      gap: 4px;
      margin: 0;
      padding: 0;
      list-style: none;
      max-height: 168px;
      overflow-y: auto;
    }

    .koba-angular-eventlog__item {
      display: flex;
      align-items: baseline;
      gap: 8px;
      font-size: 12px;
      min-width: 0;
    }

    .koba-angular-eventlog__item pre {
      flex: 1;
      min-width: 0;
      margin: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  `
})
export class EventLogComponent {
  readonly entries = input.required<readonly EventLogEntry[]>();

  protected toJson(value: unknown): string {
    return JSON.stringify(value);
  }
}
