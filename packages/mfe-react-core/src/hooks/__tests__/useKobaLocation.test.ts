import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useKobaLocation } from '../useKobaLocation';

const navigateTo = (url: string): void => {
  history.replaceState(null, '', url);
};

describe('useKobaLocation', () => {
  afterEach(() => {
    navigateTo('/');
  });

  it('lê pathname e search atuais na montagem', () => {
    navigateTo('/react/button?variant=mini');
    const { result } = renderHook(() => useKobaLocation());

    expect(result.current).toEqual({ pathname: '/react/button', search: '?variant=mini' });
  });

  it('sincroniza após popstate', () => {
    navigateTo('/react');
    const { result } = renderHook(() => useKobaLocation());

    act(() => {
      navigateTo('/angular/button');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });

    expect(result.current.pathname).toBe('/angular/button');
  });

  it('sincroniza após single-spa:routing-event', () => {
    navigateTo('/react');
    const { result } = renderHook(() => useKobaLocation());

    act(() => {
      navigateTo('/compare/button?size=sm');
      window.dispatchEvent(new Event('single-spa:routing-event'));
    });

    expect(result.current).toEqual({ pathname: '/compare/button', search: '?size=sm' });
  });

  it('remove os listeners ao desmontar', () => {
    navigateTo('/react');
    const { result, unmount } = renderHook(() => useKobaLocation());
    unmount();

    navigateTo('/angular');
    window.dispatchEvent(new Event('single-spa:routing-event'));

    expect(result.current.pathname).toBe('/react');
  });
});
