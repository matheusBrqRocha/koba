export interface ContextAnnouncement {
  readonly eventId: string;
  readonly correlationId: string;
  readonly producer: 'source' | 'environment';
  readonly sequence: number;
  readonly kind: 'progress' | 'success' | 'failure' | 'confirmation';
  readonly priority: 'polite' | 'assertive';
  readonly message: string;
}

export interface ContextAnnouncementSurface {
  readonly polite: HTMLElement;
  readonly assertive: HTMLElement;
}

export interface ContextAnnouncementBroker {
  publish(event: ContextAnnouncement): void;
  beginSurfaceTransition(): void;
  setActiveSurface(surface: 'strip' | 'dialog'): void;
  dispose(): void;
}
