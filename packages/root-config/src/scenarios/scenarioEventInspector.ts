import { EVENT_STREAM_CAP, formatEventDetail } from '@koba/contract';
import { focusScenarioTarget } from './scenarioFocusCoordinator';

export interface ScenarioInspectorEvent {
  readonly event: string;
  readonly nodeId: string;
  readonly componentKey: string;
  readonly detail: unknown;
}

interface ScenarioInspectorRecord {
  readonly sequence: number;
  readonly event: string;
  readonly nodeId: string;
  readonly componentKey: string;
  readonly formattedDetail: string;
}

export interface ScenarioEventInspector {
  readonly root: HTMLDetailsElement;
  readonly heading: HTMLHeadingElement;
  append(event: ScenarioInspectorEvent): void;
  clear(options?: { readonly focusHeading?: boolean }): void;
  dispose(): void;
}

const element = <K extends keyof HTMLElementTagNameMap>(
  ownerDocument: Document,
  tag: K,
  className?: string,
  text?: string
): HTMLElementTagNameMap[K] => {
  const node = ownerDocument.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
};

const countText = (total: number): string =>
  total === 1 ? '1 evento observado' : `${total} eventos observados`;

const safeFormatEventDetail = (detail: unknown): string => {
  try {
    return formatEventDetail(detail);
  } catch {
    return '[Detalhe indisponível]';
  }
};

export const createScenarioEventInspector = (
  ownerDocument: Document = document
): ScenarioEventInspector => {
  const root = element(ownerDocument, 'details', 'koba-scenario-inspector');
  root.dataset.scenarioEventInspector = '';
  const summary = element(
    ownerDocument,
    'summary',
    'koba-scenario-inspector__summary',
    `Event Inspector · ${countText(0)}`
  );
  const body = element(ownerDocument, 'div', 'koba-scenario-inspector__body');
  const heading = element(
    ownerDocument,
    'h2',
    'koba-scenario-inspector__title',
    'Eventos do cenário'
  );
  heading.tabIndex = -1;
  const hint = element(
    ownerDocument,
    'p',
    'koba-scenario-inspector__hint',
    'O Koba registra somente eventos declarados pela composição em execução.'
  );
  const empty = element(
    ownerDocument,
    'p',
    'koba-scenario-inspector__empty',
    'Nenhum evento observado nesta execução.'
  );
  const list = element(ownerDocument, 'ol', 'koba-scenario-inspector__stream');
  list.dataset.scenarioEventStream = '';
  list.setAttribute('role', 'list');
  const clearButton = element(
    ownerDocument,
    'button',
    'koba-scenario-inspector__clear',
    'Limpar eventos'
  );
  clearButton.type = 'button';
  clearButton.hidden = true;
  body.append(heading, hint, empty, list, clearButton);
  root.append(summary, body);

  let disposed = false;
  let total = 0;
  let records: readonly ScenarioInspectorRecord[] = [];

  const render = (): void => {
    summary.textContent = `Event Inspector · ${countText(total)}`;
    empty.hidden = records.length > 0;
    clearButton.hidden = records.length === 0;
    list.replaceChildren(
      ...records.map((record) => {
        const item = element(
          ownerDocument,
          'li',
          'koba-scenario-inspector__event'
        );
        const header = element(
          ownerDocument,
          'span',
          'koba-scenario-inspector__event-header'
        );
        const name = element(
          ownerDocument,
          'code',
          'koba-scenario-inspector__event-name',
          record.event
        );
        const sequence = element(
          ownerDocument,
          'span',
          'koba-scenario-inspector__event-sequence',
          `#${record.sequence}`
        );
        const origin = element(
          ownerDocument,
          'span',
          'koba-scenario-inspector__event-origin',
          `${record.componentKey} · ${record.nodeId}`
        );
        const detail = element(
          ownerDocument,
          'code',
          'koba-scenario-inspector__event-detail',
          record.formattedDetail
        );
        header.append(name, sequence);
        item.append(header, origin, detail);
        return item;
      })
    );
  };

  const clear = ({ focusHeading = false } = {}): void => {
    if (disposed) {
      return;
    }
    records = [];
    total = 0;
    render();
    if (focusHeading) {
      focusScenarioTarget(heading);
    }
  };

  const onClear = (): void => clear({ focusHeading: true });
  clearButton.addEventListener('click', onClear);

  return {
    root,
    heading,
    append: (event) => {
      if (disposed) {
        return;
      }
      total += 1;
      const record: ScenarioInspectorRecord = Object.freeze({
        sequence: total,
        event: String(event.event),
        nodeId: String(event.nodeId),
        componentKey: String(event.componentKey),
        formattedDetail: safeFormatEventDetail(event.detail)
      });
      records = Object.freeze([record, ...records].slice(0, EVENT_STREAM_CAP));
      render();
    },
    clear,
    dispose: () => {
      if (disposed) {
        return;
      }
      disposed = true;
      clearButton.removeEventListener('click', onClear);
      records = [];
      root.remove();
    }
  };
};
