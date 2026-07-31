import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Output,
  ViewContainerRef,
  computed,
  effect,
  inject,
  input,
  untracked,
  viewChild
} from '@angular/core';
import type { ComponentRef, OnDestroy } from '@angular/core';
import { DIRECTIVES } from '@gol-smiles/tangerina-angular';
import {
  buildSlotMarkup,
  isRuntimeAvailable,
  KOBA_RUNTIME_ENVIRONMENT_APPLIED_EVENT,
  withEnvironmentLocale
} from '@koba/contract';
import type { CatalogComponent } from '../types/catalog.types';
import type { EventLogEntry } from '../types/compare.types';
import { EnvironmentStateService } from '../services/environment-state.service';

type DynamicComponentClass = new (...args: never[]) => unknown;
type DynamicComponentRef = ComponentRef<Record<string, unknown>>;

const directiveList = (DIRECTIVES ?? []) as readonly DynamicComponentClass[];

const selectorOf = (cls: DynamicComponentClass): string | null => {
  const componentDef = (cls as { ɵcmp?: { selectors?: ReadonlyArray<ReadonlyArray<unknown>> } }).ɵcmp;
  const selector = componentDef?.selectors?.[0]?.[0];
  return typeof selector === 'string' ? selector : null;
};

const pascalCaseTag = (tag: string): string =>
  tag
    .split('-')
    .filter(Boolean)
    .map((segment) => segment[0].toUpperCase() + segment.slice(1))
    .join('');

const resolveByTag = (tag: string): DynamicComponentClass | null =>
  directiveList.find((cls) => selectorOf(cls) === tag) ??
  directiveList.find((cls) => cls.name === pascalCaseTag(tag)) ??
  null;

@Component({
  selector: 'koba-generic-stage',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container #outlet></ng-container>
    @if (!componentClass()) {
      <p class="koba-angular-stage__missing" role="status">
        <code>{{ component().tag }}</code> não está nas DIRECTIVES de <code>&#64;gol-smiles/tangerina-angular</code>
        nesta origem do DS.
      </p>
    }
  `
})
export class GenericStageComponent implements OnDestroy {
  readonly component = input.required<CatalogComponent>();
  readonly props = input.required<Record<string, unknown>>();
  readonly slots = input.required<Record<string, string>>();

  @Output() readonly eventFired = new EventEmitter<EventLogEntry>();

  private readonly outletRef = viewChild.required('outlet', { read: ViewContainerRef });
  private readonly environmentState = inject(EnvironmentStateService);

  protected readonly componentClass = computed(() =>
    isRuntimeAvailable(this.component(), 'angular')
      ? resolveByTag(this.component().tag)
      : null
  );

  private activeRef: DynamicComponentRef | null = null;
  private subscriptions: Array<{ unsubscribe: () => void }> = [];

  constructor() {
    effect(() => {
      const ComponentClass = this.componentClass();
      const container = this.outletRef();
      untracked(() => {
        const locale = this.environmentState.state().locale;
        this.teardown();
        container.clear();
        this.activeRef = null;
        if (!ComponentClass) {
          return;
        }
        const ref = container.createComponent(ComponentClass as never) as DynamicComponentRef;
        this.activeRef = ref;
        this.bindEvents(ref, this.component());
        this.setInputs(ref, this.props(), locale);
        this.applySlots(ref, this.component(), this.slots());
        ref.changeDetectorRef.detectChanges();
      });
    });

    effect(() => {
      const props = this.props();
      const locale = this.environmentState.state().locale;
      untracked(() => {
        if (this.activeRef) {
          this.setInputs(this.activeRef, props, locale);
        }
      });
    });

    effect(() => {
      const slots = this.slots();
      const component = this.component();
      untracked(() => {
        if (this.activeRef) {
          this.applySlots(this.activeRef, component, slots);
        }
      });
    });
  }

  private setInputs(
    componentRef: DynamicComponentRef,
    props: Record<string, unknown>,
    locale: import('@koba/contract').KobaLocale
  ): void {
    const effectiveProps = withEnvironmentLocale(
      this.component(),
      props,
      locale
    );
    Object.entries(effectiveProps).forEach(([key, value]) =>
      componentRef.setInput(key, value)
    );
    const host = componentRef.location.nativeElement as HTMLElement;
    host.lang = locale;
    host.dataset.kobaLocale = locale;
    componentRef.changeDetectorRef.detectChanges();
    window.dispatchEvent(
      new CustomEvent(KOBA_RUNTIME_ENVIRONMENT_APPLIED_EVENT, {
        detail: { runtime: 'angular', locale }
      })
    );
  }

  private bindEvents(componentRef: DynamicComponentRef, component: CatalogComponent): void {
    component.events.forEach(({ event }) => {
      const source = componentRef.instance[event] as
        | { subscribe?: (fn: (value: CustomEvent) => void) => { unsubscribe: () => void } }
        | undefined;
      if (source?.subscribe) {
        this.subscriptions.push(source.subscribe((domEvent) => this.eventFired.emit({ event, detail: domEvent.detail })));
      }
    });
  }

  private applySlots(componentRef: DynamicComponentRef, component: CatalogComponent, slots: Record<string, string>): void {
    const host = componentRef.location.nativeElement as HTMLElement;
    host.innerHTML = buildSlotMarkup(component, slots);
  }

  ngOnDestroy(): void {
    this.teardown();
  }

  private teardown(): void {
    this.subscriptions.forEach((subscription) => subscription.unsubscribe());
    this.subscriptions = [];
  }
}
