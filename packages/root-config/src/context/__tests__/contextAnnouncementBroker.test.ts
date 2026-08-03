import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createContextAnnouncementBroker } from '../contextAnnouncementBroker';
import type {
  ContextAnnouncement,
  ContextAnnouncementSurface
} from '../contextTypes';

const event = (
  overrides: Partial<ContextAnnouncement> &
    Pick<ContextAnnouncement, 'eventId' | 'correlationId' | 'sequence'>
): ContextAnnouncement => ({
  producer: 'source',
  kind: 'progress',
  priority: 'polite',
  message: overrides.eventId,
  ...overrides
});

describe('createContextAnnouncementBroker', () => {
  let strip: ContextAnnouncementSurface;
  let dialog: ContextAnnouncementSurface;
  let frames: FrameRequestCallback[];

  beforeEach(() => {
    document.body.innerHTML = `
      <p id="strip-polite" role="status"></p>
      <p id="strip-assertive" role="alert"></p>
      <p id="dialog-polite" role="status"></p>
      <p id="dialog-assertive" role="alert"></p>`;
    strip = {
      polite: document.getElementById('strip-polite')!,
      assertive: document.getElementById('strip-assertive')!
    };
    dialog = {
      polite: document.getElementById('dialog-polite')!,
      assertive: document.getElementById('dialog-assertive')!
    };
    frames = [];
  });

  const setup = () =>
    createContextAnnouncementBroker({
      getSurface: (surface) => (surface === 'strip' ? strip : dialog),
      requestFrame: (callback) => {
        frames.push(callback);
        return frames.length;
      },
      cancelFrame: vi.fn()
    });

  const flushFrame = (): void => {
    const callback = frames.shift();
    callback?.(0);
  };

  it('coalesce somente progress mais novo da mesma correlação', () => {
    const broker = setup();
    broker.publish(
      event({ eventId: 'source-1', correlationId: 'source-op', sequence: 1 })
    );
    broker.publish(
      event({
        eventId: 'source-2',
        correlationId: 'source-op',
        sequence: 2,
        message: 'Validando origem…'
      })
    );

    flushFrame();

    expect(strip.polite.textContent).toBe('Validando origem…');
    expect(frames).toHaveLength(0);
  });

  it('preserva ordem entre produtores e entrega cada terminal uma vez no canal correto', () => {
    const broker = setup();
    broker.publish(
      event({
        eventId: 'environment-1',
        correlationId: 'environment-op',
        producer: 'environment',
        sequence: 1,
        kind: 'success',
        message: 'Ambiente confirmado.'
      })
    );
    broker.publish(
      event({
        eventId: 'source-1',
        correlationId: 'source-op',
        sequence: 1,
        kind: 'failure',
        priority: 'assertive',
        message: 'Origem indisponível.'
      })
    );
    broker.publish(
      event({
        eventId: 'environment-1',
        correlationId: 'environment-op',
        producer: 'environment',
        sequence: 1,
        kind: 'success',
        message: 'Ambiente confirmado.'
      })
    );

    flushFrame();
    expect(strip.polite.textContent).toBe('Ambiente confirmado.');
    expect(strip.assertive.textContent).toBe('');

    flushFrame();
    expect(strip.assertive.textContent).toBe('Origem indisponível.');
    expect(frames).toHaveLength(0);
  });

  it('terminal remove progress pendente apenas da própria correlação', () => {
    const broker = setup();
    broker.publish(
      event({ eventId: 'source-progress', correlationId: 'source-op', sequence: 1 })
    );
    broker.publish(
      event({
        eventId: 'environment-progress',
        correlationId: 'environment-op',
        producer: 'environment',
        sequence: 1,
        message: 'Aplicando ambiente…'
      })
    );
    broker.publish(
      event({
        eventId: 'source-success',
        correlationId: 'source-op',
        sequence: 2,
        kind: 'success',
        message: 'Origem confirmada.'
      })
    );

    flushFrame();
    expect(strip.polite.textContent).toBe('Aplicando ambiente…');
    flushFrame();
    expect(strip.polite.textContent).toBe('Origem confirmada.');
    expect(frames).toHaveLength(0);
  });

  it('troca a superfície atomicamente sem replay, perda ou escrita na inativa', () => {
    const broker = setup();
    broker.publish(
      event({
        eventId: 'environment-1',
        correlationId: 'environment-op',
        producer: 'environment',
        sequence: 1,
        kind: 'confirmation',
        message: 'Ambiente restaurado.'
      })
    );

    broker.setActiveSurface('dialog');
    expect(strip.polite.textContent).toBe('');
    expect(dialog.polite.textContent).toBe('');

    flushFrame();
    expect(strip.polite.textContent).toBe('');
    expect(dialog.polite.textContent).toBe('Ambiente restaurado.');

    broker.setActiveSurface('strip');
    flushFrame();
    expect(strip.polite.textContent).toBe('');
    expect(dialog.polite.textContent).toBe('');
  });

  it('suspende a entrega durante uma troca e preserva o head até a nova superfície existir', () => {
    let mountedDialog: ContextAnnouncementSurface | null = null;
    const broker = createContextAnnouncementBroker({
      getSurface: (surface) =>
        surface === 'strip' ? strip : mountedDialog,
      requestFrame: (callback) => {
        frames.push(callback);
        return frames.length;
      },
      cancelFrame: vi.fn()
    });
    broker.publish(
      event({
        eventId: 'environment-during-swap',
        correlationId: 'environment-op',
        producer: 'environment',
        sequence: 1,
        kind: 'confirmation',
        message: 'Ambiente preservado durante a troca.'
      })
    );

    broker.beginSurfaceTransition();
    flushFrame();
    expect(strip.polite.textContent).toBe('');

    broker.setActiveSurface('dialog');
    flushFrame();
    expect(strip.polite.textContent).toBe('');

    mountedDialog = dialog;
    broker.setActiveSurface('dialog');
    flushFrame();
    expect(dialog.polite.textContent).toBe(
      'Ambiente preservado durante a troca.'
    );
    expect(frames).toHaveLength(0);
  });

  it('normaliza failure como assertive mesmo se o produtor enviar prioridade inválida', () => {
    const broker = setup();
    broker.publish(
      event({
        eventId: 'source-failure',
        correlationId: 'source-op',
        sequence: 1,
        kind: 'failure',
        priority: 'polite',
        message: 'Falha de origem.'
      })
    );

    flushFrame();

    expect(strip.polite.textContent).toBe('');
    expect(strip.assertive.textContent).toBe('Falha de origem.');
  });

  it('dispara efeitos somente após a entrega aceita e nunca para duplicate ou sequence antiga', () => {
    const onDelivered = vi.fn();
    const broker = createContextAnnouncementBroker({
      getSurface: (surface) => (surface === 'strip' ? strip : dialog),
      requestFrame: (callback) => {
        frames.push(callback);
        return frames.length;
      },
      cancelFrame: vi.fn(),
      onDelivered
    });
    const accepted = event({
      eventId: 'source-confirmation-2',
      correlationId: 'source-op',
      sequence: 2,
      kind: 'confirmation',
      message: 'Origem confirmada.'
    });
    broker.publish(accepted);
    broker.publish(accepted);
    broker.publish(
      event({
        eventId: 'source-confirmation-1',
        correlationId: 'source-op',
        sequence: 1,
        kind: 'confirmation',
        message: 'Confirmação antiga.'
      })
    );

    expect(onDelivered).not.toHaveBeenCalled();
    flushFrame();

    expect(onDelivered).toHaveBeenCalledOnce();
    expect(onDelivered).toHaveBeenCalledWith(accepted, 'strip');
  });

  it('ignora sequence antiga e não escreve depois de dispose', () => {
    const cancelFrame = vi.fn();
    const broker = createContextAnnouncementBroker({
      getSurface: (surface) => (surface === 'strip' ? strip : dialog),
      requestFrame: (callback) => {
        frames.push(callback);
        return 9;
      },
      cancelFrame
    });
    broker.publish(
      event({ eventId: 'source-2', correlationId: 'source-op', sequence: 2 })
    );
    broker.publish(
      event({ eventId: 'source-1', correlationId: 'source-op', sequence: 1 })
    );
    broker.dispose();
    flushFrame();

    expect(cancelFrame).toHaveBeenCalledWith(9);
    expect(strip.polite.textContent).toBe('');
  });
});
