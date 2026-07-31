import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { emptyInspectorState, recordEvent, type EventInspectorState } from '@koba/contract';
import { EventLogComponent } from '../event-log.component';

const buildState = (...fires: Array<{ event: string; detail: unknown; at: number }>): EventInspectorState =>
  fires.reduce((state, fire) => recordEvent(state, { event: fire.event, detail: fire.detail }, fire.at), emptyInspectorState());

describe('EventLogComponent', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('mostra mensagem vazia quando não há eventos', () => {
    const fixture = TestBed.createComponent(EventLogComponent);
    fixture.componentRef.setInput('state', emptyInspectorState());
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Nenhum evento disparado ainda');
  });

  it('exibe contador agregado e o payload de cada disparo no stream', () => {
    const fixture = TestBed.createComponent(EventLogComponent);
    fixture.componentRef.setInput(
      'state',
      buildState(
        { event: 'tgrClick', detail: null, at: 1 },
        { event: 'tgrClick', detail: null, at: 2 },
        { event: 'tgrClick', detail: { clicked: true }, at: 3 },
        { event: 'tgrFocus', detail: {}, at: 4 }
      )
    );
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('tgrClick');
    expect(element.textContent).toContain('×3');
    expect(element.textContent).toContain('"clicked":true');
    expect(element.textContent).toContain('tgrFocus');
  });

  it('não mostra o botão limpar quando não há eventos', () => {
    const fixture = TestBed.createComponent(EventLogComponent);
    fixture.componentRef.setInput('state', emptyInspectorState());
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('.koba-angular-eventlog__clear')).toBeNull();
  });

  it('emite clear ao clicar no botão limpar', () => {
    const fixture = TestBed.createComponent(EventLogComponent);
    fixture.componentRef.setInput('state', buildState({ event: 'tgrClick', detail: null, at: 1 }));
    let emitted = false;
    fixture.componentInstance.clear.subscribe(() => {
      emitted = true;
    });
    fixture.detectChanges();

    const button = (fixture.nativeElement as HTMLElement).querySelector(
      '.koba-angular-eventlog__clear'
    ) as HTMLButtonElement;
    button.click();

    expect(emitted).toBe(true);
  });

  it('destaca o último evento disparado pelo maior lastAt', () => {
    const fixture = TestBed.createComponent(EventLogComponent);
    fixture.componentRef.setInput(
      'state',
      buildState({ event: 'tgrClick', detail: null, at: 20 }, { event: 'tgrFocus', detail: null, at: 99 })
    );
    fixture.detectChanges();

    const last = (fixture.nativeElement as HTMLElement).querySelector('.koba-angular-eventlog__last');
    expect(last?.textContent).toContain('tgrFocus');
  });
});
