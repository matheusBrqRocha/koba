import { describe, expect, it } from 'vitest';
import {
  effectiveKobaUrl,
  isKobaContextPath,
  kobaContextReturnUrlFromState,
  sanitizeKobaContextReturnUrl
} from '../effectiveLocation';

describe('effectiveKobaUrl', () => {
  it('mantém uma URL comum', () => {
    const url = effectiveKobaUrl(
      {
        href: 'http://localhost/wc/button?env=x',
        origin: 'http://localhost',
        pathname: '/wc/button'
      },
      {}
    );
    expect(`${url.pathname}${url.search}`).toBe('/wc/button?env=x');
  });

  it('projeta /context para o retorno interno versionado', () => {
    const url = effectiveKobaUrl(
      {
        href: 'http://localhost/context',
        origin: 'http://localhost',
        pathname: '/context'
      },
      {
        kobaContext: {
          version: 1,
          returnUrl: '/compare/button?env=current#events'
        }
      }
    );
    expect(`${url.pathname}${url.search}${url.hash}`).toBe(
      '/compare/button?env=current#events'
    );
  });

  it('falha fechado para retorno externo, recursivo ou inválido', () => {
    const location = {
      href: 'http://localhost/context',
      origin: 'http://localhost',
      pathname: '/context'
    };
    for (const returnUrl of [
      'https://malicious.example/wc',
      '/context',
      '/unsupported',
      'http://%'
    ]) {
      expect(
        effectiveKobaUrl(location, {
          kobaContext: { version: 1, returnUrl }
        }).pathname
      ).toBe('/');
    }
  });

  it('centraliza path, sanitização e leitura do retorno para shell e MFEs', () => {
    expect(isKobaContextPath('/context')).toBe(true);
    expect(isKobaContextPath('/context/details')).toBe(true);
    expect(isKobaContextPath('/compare/button')).toBe(false);
    expect(
      sanitizeKobaContextReturnUrl(
        '/react/button?env=current#events',
        'http://localhost'
      )
    ).toBe('/react/button?env=current#events');
    expect(
      sanitizeKobaContextReturnUrl(
        'javascript:alert(1)',
        'http://localhost'
      )
    ).toBe('/');
    expect(
      kobaContextReturnUrlFromState({
        kobaContext: {
          version: 1,
          returnUrl: '/angular/button?env=current'
        }
      }, 'http://localhost')
    ).toBe('/angular/button?env=current');
  });
});
