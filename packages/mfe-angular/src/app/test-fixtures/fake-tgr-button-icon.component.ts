import { ChangeDetectorRef, Component, EventEmitter, Input, Output } from '@angular/core';

@Component({
  selector: 'tgr-button-icon',
  standalone: true,
  template: '<ng-content></ng-content>'
})
export class FakeTgrButtonIcon {
  @Input() label = '';
  @Input() variant = 'default';
  @Input() locale: unknown = null;
  @Output() tgrClick = new EventEmitter<CustomEvent>();

  constructor(changeDetectorRef: ChangeDetectorRef) {
    changeDetectorRef.detach();
  }
}
