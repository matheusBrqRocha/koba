import type {
  ContextAnnouncement,
  ContextAnnouncementBroker,
  ContextAnnouncementSurface
} from './contextTypes';

interface ContextAnnouncementBrokerOptions {
  readonly getSurface: (
    surface: 'strip' | 'dialog',
    producer: ContextAnnouncement['producer']
  ) => ContextAnnouncementSurface | null;
  readonly requestFrame?: (callback: FrameRequestCallback) => number;
  readonly cancelFrame?: (handle: number) => void;
  readonly onDelivered?: (
    event: ContextAnnouncement,
    surface: 'strip' | 'dialog'
  ) => void;
}

const sameOperation = (
  left: ContextAnnouncement,
  right: ContextAnnouncement
): boolean =>
  left.producer === right.producer &&
  left.correlationId === right.correlationId;

const clearSurface = (surface: ContextAnnouncementSurface | null): void => {
  if (!surface) {
    return;
  }
  surface.polite.textContent = '';
  surface.assertive.textContent = '';
};

export const createContextAnnouncementBroker = ({
  getSurface,
  requestFrame = window.requestAnimationFrame.bind(window),
  cancelFrame = window.cancelAnimationFrame.bind(window),
  onDelivered = () => {}
}: ContextAnnouncementBrokerOptions): ContextAnnouncementBroker => {
  const consumedEventIds = new Set<string>();
  const lastSequence = new Map<ContextAnnouncement['producer'], number>();
  const queue: ContextAnnouncement[] = [];
  let activeSurfaceName: 'strip' | 'dialog' = 'strip';
  let scheduledFrame: number | undefined;
  let suspended = false;
  let disposed = false;

  const activeSurfaces = (): ContextAnnouncementSurface[] => {
    const nodes = new Set<HTMLElement>();
    const surfaces: ContextAnnouncementSurface[] = [];
    (['source', 'environment'] as const).forEach((producer) => {
      const surface = getSurface(activeSurfaceName, producer);
      if (
        surface &&
        !nodes.has(surface.polite) &&
        !nodes.has(surface.assertive)
      ) {
        nodes.add(surface.polite);
        nodes.add(surface.assertive);
        surfaces.push(surface);
      }
    });
    return surfaces;
  };

  const clearActiveSurfaces = (): void => {
    activeSurfaces().forEach(clearSurface);
  };

  const cancelScheduledFrame = (): void => {
    if (scheduledFrame === undefined) {
      return;
    }
    cancelFrame(scheduledFrame);
    scheduledFrame = undefined;
  };

  const schedule = (): void => {
    if (
      disposed ||
      suspended ||
      scheduledFrame !== undefined ||
      queue.length === 0
    ) {
      return;
    }
    let firedSynchronously = false;
    let handle = -1;
    handle = requestFrame(() => {
      firedSynchronously = true;
      scheduledFrame = undefined;
      if (disposed || suspended) {
        return;
      }
      const next = queue[0];
      if (!next) {
        return;
      }
      const surface = getSurface(activeSurfaceName, next.producer);
      if (!surface) {
        return;
      }
      queue.shift();
      const priority = next.kind === 'failure' ? 'assertive' : 'polite';
      const channel =
        priority === 'assertive' ? surface.assertive : surface.polite;
      channel.textContent = '';
      channel.textContent = next.message;
      onDelivered(next, activeSurfaceName);
      schedule();
    });
    if (!firedSynchronously) {
      scheduledFrame = handle;
    }
  };

  return {
    publish: (event) => {
      if (disposed || consumedEventIds.has(event.eventId)) {
        return;
      }
      consumedEventIds.add(event.eventId);
      const producerSequence = lastSequence.get(event.producer) ?? 0;
      if (event.sequence <= producerSequence) {
        return;
      }
      lastSequence.set(event.producer, event.sequence);

      if (event.kind === 'progress') {
        const pendingIndex = queue.findIndex(
          (pending) =>
            pending.kind === 'progress' && sameOperation(pending, event)
        );
        if (pendingIndex >= 0) {
          queue.splice(pendingIndex, 1, event);
        } else {
          queue.push(event);
        }
      } else {
        for (let index = queue.length - 1; index >= 0; index -= 1) {
          if (queue[index]?.kind === 'progress' && sameOperation(queue[index]!, event)) {
            queue.splice(index, 1);
          }
        }
        queue.push(event);
      }
      schedule();
    },
    beginSurfaceTransition: () => {
      if (disposed) {
        return;
      }
      suspended = true;
      cancelScheduledFrame();
      clearActiveSurfaces();
    },
    setActiveSurface: (surface) => {
      if (disposed) {
        return;
      }
      if (!suspended) {
        clearActiveSurfaces();
      }
      activeSurfaceName = surface;
      clearActiveSurfaces();
      suspended = false;
      schedule();
    },
    dispose: () => {
      if (disposed) {
        return;
      }
      disposed = true;
      cancelScheduledFrame();
      queue.length = 0;
      clearActiveSurfaces();
    }
  };
};
