import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import type { CompareState } from '../types/compare.types';
import { COMPARE_STATE_EVENT } from '../utils/compare-state';

@Injectable({ providedIn: 'root' })
export class CompareStateService {
  private readonly broadcastState = signal<CompareState | null>(null);
  readonly latest = this.broadcastState.asReadonly();

  constructor() {
    const destroyRef = inject(DestroyRef);
    const handleStateEvent = (event: Event): void => {
      this.broadcastState.set((event as CustomEvent<CompareState>).detail);
    };
    window.addEventListener(COMPARE_STATE_EVENT, handleStateEvent);
    destroyRef.onDestroy(() => {
      window.removeEventListener(COMPARE_STATE_EVENT, handleStateEvent);
    });
  }
}
