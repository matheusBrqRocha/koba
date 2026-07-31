import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import {
  KOBA_ENVIRONMENT_STATE_EVENT,
  normalizeEnvironmentState,
  parseEnvironmentState,
  type EnvironmentState
} from '@koba/contract';

@Injectable({ providedIn: 'root' })
export class EnvironmentStateService {
  private readonly stateSignal = signal<EnvironmentState>(
    parseEnvironmentState(window.location.search)
  );
  readonly state = this.stateSignal.asReadonly();

  constructor() {
    const destroyRef = inject(DestroyRef);
    const onEnvironmentChange = (event: Event): void => {
      this.stateSignal.update((current) =>
        normalizeEnvironmentState(
          (event as CustomEvent<unknown>).detail,
          current
        )
      );
    };
    window.addEventListener(
      KOBA_ENVIRONMENT_STATE_EVENT,
      onEnvironmentChange
    );
    destroyRef.onDestroy(() =>
      window.removeEventListener(
        KOBA_ENVIRONMENT_STATE_EVENT,
        onEnvironmentChange
      )
    );
  }
}
