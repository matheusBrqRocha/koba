import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { formatEventDetail, resolveLastEvent, sortedCounters, type EventInspectorState } from '@koba/contract';

@Component({
  selector: 'koba-event-log',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="koba-angular-eventlog" data-event-inspector>
      <div class="koba-angular-eventlog__head">
        <h3 class="koba-angular-eventlog__title">Event Inspector</h3>
        @if (state().total > 0) {
          <button type="button" class="koba-angular-eventlog__clear" (click)="clear.emit()">
            Limpar eventos
          </button>
        }
      </div>
      <div class="koba-angular-eventlog__content" data-event-content>
        @if (state().total === 0) {
          <p class="koba-angular-eventlog__empty" role="status">Nenhum evento disparado ainda.</p>
        } @else {
          <ul class="koba-angular-eventlog__counters" aria-label="Contagem de eventos">
          @for (counter of counters(); track counter.event) {
            <li class="koba-angular-eventlog__counter" [attr.data-event-counter]="counter.event">
              <code class="koba-angular-eventlog__event">{{ counter.event }}</code>&nbsp;
              <span class="koba-angular-eventlog__count">×{{ counter.count }}</span>
            </li>
          }
        </ul>
        <p class="koba-angular-eventlog__last" data-last-event>
          Último evento: <code>{{ lastEvent() }}</code>
        </p>
        <ol
          class="koba-angular-eventlog__stream"
          aria-label="Eventos recentes, do mais novo para o mais antigo"
          aria-live="polite"
        >
          @for (fire of state().recent; track fire.seq) {
            <li class="koba-angular-eventlog__fire" data-event-entry>
              <div class="koba-angular-eventlog__fire-summary">
                <span class="koba-angular-eventlog__seq">#{{ fire.seq }}</span>
                <code class="koba-angular-eventlog__fire-event">{{ fire.event }}</code>
                <time class="koba-angular-eventlog__time" [attr.datetime]="toIsoTime(fire.at)">
                  {{ formatTime(fire.at) }}
                </time>
              </div>
              <pre class="koba-angular-eventlog__detail" data-event-detail>{{ formatDetail(fire.detail) }}</pre>
            </li>
          }
          </ol>
        }
      </div>
    </div>
  `,
  styles: `
    .koba-angular-eventlog {
      padding: 12px 0 0;
    }

    .koba-angular-eventlog__head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .koba-angular-eventlog__title {
      margin: 0;
      font-size: 12px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 1.2px;
      color: #686872;
    }

    .koba-angular-eventlog__clear {
      min-height: 40px;
      padding: 0 14px;
      border: 1px solid #d5d5de;
      border-radius: 8px;
      background-color: #ffffff;
      color: #460e78;
      font: inherit;
      font-size: 12px;
      font-weight: 800;
      cursor: pointer;
      transition: border-color 0.15s ease, background-color 0.15s ease;
    }

    .koba-angular-eventlog__clear:hover {
      border-color: #460e78;
      background-color: #f3ecfa;
    }

    .koba-angular-eventlog__clear:focus-visible {
      outline: 3px solid #460e78;
      outline-offset: 2px;
    }

    .koba-angular-eventlog__content {
      display: flex;
      flex-direction: column;
      gap: 12px;
      margin-top: 16px;
    }

    .koba-angular-eventlog__empty {
      margin: 0;
      font-size: 13px;
      color: #686872;
    }

    .koba-angular-eventlog__counters {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .koba-angular-eventlog__counter {
      display: inline-flex;
      align-items: baseline;
      gap: 5px;
      padding: 5px 8px;
      border: 1px solid #e4e4ea;
      border-radius: 7px;
      background-color: #fafafc;
      font-size: 12px;
      min-width: 0;
    }

    .koba-angular-eventlog__event {
      color: #460e78;
      font-weight: 800;
    }

    .koba-angular-eventlog__count {
      flex-shrink: 0;
      padding: 0;
      background-color: transparent;
      color: #8f3d0c;
      font-weight: 900;
      font-variant-numeric: tabular-nums;
    }

    .koba-angular-eventlog__last {
      margin: 0;
      font-size: 12px;
      color: #686872;
    }

    .koba-angular-eventlog__stream {
      display: flex;
      flex-direction: column;
      gap: 8px;
      margin: 0;
      padding: 12px 0 0;
      list-style: none;
      border-top: 1px solid #ececf1;
      max-height: 250px;
      overflow-y: auto;
    }

    .koba-angular-eventlog__fire {
      min-width: 0;
      padding: 10px 12px;
      border-left: 3px solid #ee7c38;
      border-radius: 0 7px 7px 0;
      background-color: #f9f7fb;
    }

    .koba-angular-eventlog__fire-summary {
      display: grid;
      grid-template-columns: auto 1fr auto;
      align-items: baseline;
      gap: 8px;
      font-size: 12px;
      min-width: 0;
    }

    .koba-angular-eventlog__seq {
      color: #777780;
      font-variant-numeric: tabular-nums;
    }

    .koba-angular-eventlog__fire-event {
      color: #460e78;
      font-weight: 800;
    }

    .koba-angular-eventlog__time {
      color: #777780;
      font-variant-numeric: tabular-nums;
    }

    .koba-angular-eventlog__detail {
      margin: 6px 0 0;
      overflow-wrap: anywhere;
      color: #44444d;
      font-family: ui-monospace, 'SF Mono', monospace;
      font-size: 11px;
      line-height: 1.5;
      text-overflow: clip;
      white-space: pre-wrap;
    }
  `
})
export class EventLogComponent {
  readonly state = input.required<EventInspectorState>();
  readonly clear = output<void>();

  protected readonly counters = computed(() => sortedCounters(this.state().counters));
  protected readonly lastEvent = computed(() => resolveLastEvent(this.state().counters));

  protected formatDetail(detail: unknown): string {
    return formatEventDetail(detail);
  }

  protected formatTime(at: number): string {
    return new Date(at).toLocaleTimeString('pt-BR', { hour12: false });
  }

  protected toIsoTime(at: number): string {
    return new Date(at).toISOString();
  }
}
