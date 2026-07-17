import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { EventLogComponent } from '../event-log.component';

describe('EventLogComponent', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('mostra mensagem vazia quando não há eventos', () => {
    const fixture = TestBed.createComponent(EventLogComponent);
    fixture.componentRef.setInput('counters', []);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Nenhum evento disparado ainda');
  });

  it('exibe cada evento com contador e último detail serializado', () => {
    const fixture = TestBed.createComponent(EventLogComponent);
    fixture.componentRef.setInput('counters', [
      { event: 'tgrClick', count: 3, lastDetail: { clicked: true }, lastAt: 20 },
      { event: 'tgrFocus', count: 1, lastDetail: {}, lastAt: 10 }
    ]);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('tgrClick');
    expect(element.textContent).toContain('×3');
    expect(element.textContent).toContain('"clicked":true');
    expect(element.textContent).toContain('tgrFocus');
  });

  it('destaca o último evento disparado pelo maior lastAt', () => {
    const fixture = TestBed.createComponent(EventLogComponent);
    fixture.componentRef.setInput('counters', [
      { event: 'tgrClick', count: 3, lastDetail: null, lastAt: 20 },
      { event: 'tgrFocus', count: 1, lastDetail: null, lastAt: 99 }
    ]);
    fixture.detectChanges();

    const last = (fixture.nativeElement as HTMLElement).querySelector('.koba-angular-eventlog__last');
    expect(last?.textContent).toContain('tgrFocus');
  });
});
