import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { KobaLocationService } from '../koba-location.service';

const navigateTo = (url: string): void => {
  history.replaceState(null, '', url);
};

describe('KobaLocationService', () => {
  afterEach(() => {
    navigateTo('/');
    TestBed.resetTestingModule();
  });

  it('inicializa com o pathname atual', () => {
    navigateTo('/angular/button');
    const service = TestBed.inject(KobaLocationService);

    expect(service.pathname()).toBe('/angular/button');
  });

  it('sincroniza após popstate', () => {
    navigateTo('/angular');
    const service = TestBed.inject(KobaLocationService);

    navigateTo('/angular/button');
    window.dispatchEvent(new PopStateEvent('popstate'));

    expect(service.pathname()).toBe('/angular/button');
  });

  it('sincroniza após single-spa:routing-event', () => {
    navigateTo('/angular');
    const service = TestBed.inject(KobaLocationService);

    navigateTo('/compare/button');
    window.dispatchEvent(new Event('single-spa:routing-event'));

    expect(service.pathname()).toBe('/compare/button');
  });

  it('para de ouvir navegação após o destroy do injector', () => {
    navigateTo('/angular');
    const service = TestBed.inject(KobaLocationService);

    TestBed.resetTestingModule();
    navigateTo('/react');
    window.dispatchEvent(new Event('single-spa:routing-event'));

    expect(service.pathname()).toBe('/angular');
  });
});
