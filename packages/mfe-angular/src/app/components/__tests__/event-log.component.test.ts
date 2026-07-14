import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { EventLogComponent } from '../event-log.component';

describe('EventLogComponent', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('mostra mensagem vazia quando não há eventos', () => {
    const fixture = TestBed.createComponent(EventLogComponent);
    fixture.componentRef.setInput('entries', []);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Nenhum evento disparado ainda');
  });

  it('lista cada evento com nome e detail serializado', () => {
    const fixture = TestBed.createComponent(EventLogComponent);
    fixture.componentRef.setInput('entries', [{ event: 'tgrClick', detail: { clicked: true } }]);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('tgrClick');
    expect(element.textContent).toContain('"clicked":true');
  });
});
