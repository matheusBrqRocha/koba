import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { effectiveKobaUrl } from '@koba/contract';

@Injectable({ providedIn: 'root' })
export class KobaLocationService {
  readonly pathname = signal(effectiveKobaUrl().pathname);

  constructor() {
    const destroyRef = inject(DestroyRef);
    const syncLocation = (): void => {
      this.pathname.set(effectiveKobaUrl().pathname);
    };
    window.addEventListener('popstate', syncLocation);
    window.addEventListener('single-spa:routing-event', syncLocation);
    destroyRef.onDestroy(() => {
      window.removeEventListener('popstate', syncLocation);
      window.removeEventListener('single-spa:routing-event', syncLocation);
    });
  }
}
