import { DestroyRef, Injectable, inject, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class KobaLocationService {
  readonly pathname = signal(window.location.pathname);

  constructor() {
    const destroyRef = inject(DestroyRef);
    const syncLocation = (): void => {
      this.pathname.set(window.location.pathname);
    };
    window.addEventListener('popstate', syncLocation);
    window.addEventListener('single-spa:routing-event', syncLocation);
    destroyRef.onDestroy(() => {
      window.removeEventListener('popstate', syncLocation);
      window.removeEventListener('single-spa:routing-event', syncLocation);
    });
  }
}
