import { fireEvent, getByRole } from '@testing-library/dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { EVENT_STREAM_CAP, formatEventDetail } from '@koba/contract';
import { createScenarioEventInspector } from '../scenarioEventInspector';

beforeEach(() => {
  document.body.replaceChildren();
});

it('captures bounded text snapshots without creating live regions or injected DOM', () => {
  const inspector = createScenarioEventInspector(document);
  document.body.append(inspector.root);
  const payload = {
    value: '<button autofocus id="injected">x</button>'
  };

  inspector.append({
    event: 'tgrClick',
    nodeId: 'continue-action',
    componentKey: 'button',
    detail: payload
  });
  payload.value = 'mutated after capture';

  expect(inspector.root.querySelectorAll('[aria-live],[role="status"]')).toHaveLength(0);
  expect(
    inspector.root.querySelector('[data-scenario-event-stream]')?.getAttribute('role')
  ).toBe('list');
  expect(inspector.root.querySelector('#injected')).toBeNull();
  expect(
    inspector.root.querySelector('.koba-scenario-inspector__event-detail')
      ?.textContent
  ).toBe(
    formatEventDetail({
      value: '<button autofocus id="injected">x</button>'
    })
  );
  expect(inspector.root.textContent).not.toContain('mutated after capture');
  expect(inspector.root.querySelectorAll('[data-scenario-event-stream] > li')).toHaveLength(1);
  expect(inspector.root.querySelector('summary')?.textContent).toContain(
    '1 evento observado'
  );
});

it('keeps only the latest bounded records while preserving the total count', () => {
  const inspector = createScenarioEventInspector(document);
  document.body.append(inspector.root);

  for (let index = 1; index <= EVENT_STREAM_CAP + 2; index += 1) {
    inspector.append({
      event: `event-${index}`,
      nodeId: `node-${index}`,
      componentKey: 'button',
      detail: index
    });
  }

  const records = inspector.root.querySelectorAll(
    '[data-scenario-event-stream] > li'
  );
  expect(records).toHaveLength(EVENT_STREAM_CAP);
  expect(records[0]?.textContent).toContain(`event-${EVENT_STREAM_CAP + 2}`);
  expect(records[records.length - 1]?.textContent).toContain('event-3');
  expect(inspector.root.querySelector('summary')?.textContent).toContain(
    `${EVENT_STREAM_CAP + 2} eventos observados`
  );
});

it('turns a hostile opaque detail into inert fallback text without throwing', () => {
  const inspector = createScenarioEventInspector(document);
  document.body.append(inspector.root);
  const detail = new Proxy({}, {
    get: () => {
      throw new Error('hostile detail');
    }
  });

  expect(() =>
    inspector.append({
      event: 'tgrClick',
      nodeId: 'continue-action',
      componentKey: 'button',
      detail
    })
  ).not.toThrow();
  expect(inspector.root.textContent).toContain('[Detalhe indisponível]');
});

it('clears the stream and returns focus to the persistent inspector heading', () => {
  const inspector = createScenarioEventInspector(document);
  document.body.append(inspector.root);
  inspector.append({
    event: 'tgrClick',
    nodeId: 'continue-action',
    componentKey: 'button',
    detail: { value: true }
  });
  const heading = getByRole(inspector.root, 'heading', {
    name: 'Eventos do cenário'
  });
  const clear = getByRole(inspector.root, 'button', {
    name: 'Limpar eventos'
  });
  const focus = vi.spyOn(heading, 'focus');
  clear.focus();

  fireEvent.click(clear);

  expect(document.activeElement).toBe(heading);
  expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  expect(clear.hidden).toBe(true);
  expect(inspector.root.querySelectorAll('[data-scenario-event-stream] > li')).toHaveLength(0);
  expect(inspector.root.querySelector('summary')?.textContent).toContain(
    '0 eventos observados'
  );
});

it('disconnects its clear action and removes only its own root on dispose', () => {
  const inspector = createScenarioEventInspector(document);
  const sibling = document.createElement('p');
  document.body.append(inspector.root, sibling);

  inspector.dispose();
  inspector.append({
    event: 'late',
    nodeId: 'late-node',
    componentKey: 'button',
    detail: null
  });

  expect(inspector.root.isConnected).toBe(false);
  expect(sibling.isConnected).toBe(true);
  expect(inspector.root.querySelectorAll('[data-scenario-event-stream] > li')).toHaveLength(0);
});
