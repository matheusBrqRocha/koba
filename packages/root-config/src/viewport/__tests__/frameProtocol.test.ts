import { describe, expect, it } from 'vitest';
import { defaultEnvironmentState } from '@koba/contract';
import {
  buildEmbeddedFrameUrl,
  createViewportFrameMessage,
  isEmbeddedKobaFrame,
  isValidationDetailPath,
  parseViewportFrameMessage,
  parseTrustedViewportMessageEvent,
  sanitizeParentNavigation,
  stripTopLevelFrameParams
} from '../frameProtocol';

describe('frameProtocol', () => {
  it('reconhece somente detalhes executáveis', () => {
    expect(isValidationDetailPath('/compare/button')).toBe(true);
    expect(isValidationDetailPath('/wc/select')).toBe(true);
    expect(isValidationDetailPath('/scenarios/card-action-smoke')).toBe(true);
    expect(isValidationDetailPath('/compare')).toBe(false);
    expect(isValidationDetailPath('/scenarios')).toBe(false);
    expect(isValidationDetailPath('/scenarios/card-action-smoke/extra')).toBe(
      false
    );
    expect(isValidationDetailPath('/inventory/button')).toBe(false);
    expect(isValidationDetailPath('/compare/button/extra')).toBe(false);
  });

  it('exige parâmetro e browsing context filho para o modo embedded', () => {
    const child = {} as Window;
    const parent = {} as Window;
    expect(isEmbeddedKobaFrame({ search: '?kobaFrame=1' }, parent, child)).toBe(
      true
    );
    expect(isEmbeddedKobaFrame({ search: '' }, parent, child)).toBe(false);
    expect(isEmbeddedKobaFrame({ search: '?kobaFrame=1' }, child, child)).toBe(
      false
    );
  });

  it('materializa a sessão no frame e rejeita URL externa ou catálogo', () => {
    expect(
      buildEmbeddedFrameUrl(
        '/compare/button?qa=1#events',
        'session-a',
        'http://localhost'
      )
    ).toBe(
      '/compare/button?qa=1&kobaFrame=1&kobaSession=session-a#events'
    );
    expect(() =>
      buildEmbeddedFrameUrl(
        'https://example.com/compare/button',
        'session-a',
        'http://localhost'
      )
    ).toThrow();
    expect(() =>
      buildEmbeddedFrameUrl('/compare', 'session-a', 'http://localhost')
    ).toThrow();
    expect(
      buildEmbeddedFrameUrl(
        '/scenarios/card-action-smoke?runtime=react',
        'session-a',
        'http://localhost'
      )
    ).toBe(
      '/scenarios/card-action-smoke?runtime=react&kobaFrame=1&kobaSession=session-a'
    );
  });

  it('promove apenas rotas same-origin e remove parâmetros técnicos', () => {
    expect(
      sanitizeParentNavigation(
        '/wc/button?kobaFrame=1&kobaSession=old&qa=1',
        'http://localhost/compare/button'
      )
    ).toBe('/wc/button?qa=1');
    expect(
      sanitizeParentNavigation(
        'https://example.com/wc/button',
        'http://localhost/compare/button'
      )
    ).toBeNull();
    expect(
      sanitizeParentNavigation(
        '/admin',
        'http://localhost/compare/button'
      )
    ).toBeNull();
    expect(
      sanitizeParentNavigation(
        '/scenarios/card-action-smoke?runtime=angular&kobaFrame=1&kobaSession=old',
        'http://localhost/scenarios/card-action-smoke?runtime=wc'
      )
    ).toBe('/scenarios/card-action-smoke?runtime=angular');
  });

  it('limpa uma URL técnica aberta diretamente no topo', () => {
    expect(
      stripTopLevelFrameParams(
        'http://localhost/compare/button?kobaFrame=1&kobaSession=x&qa=1#events'
      )
    ).toBe('/compare/button?qa=1#events');
  });

  it('valida versão, sessão, revisão, tipo e payload', () => {
    const message = createViewportFrameMessage(
      'session-a',
      2,
      'snapshot',
      {
        url: '/compare/button',
        environment: defaultEnvironmentState(),
        focusContent: false
      }
    );
    expect(parseViewportFrameMessage(message)).toEqual(message);
    expect(parseViewportFrameMessage({ ...message, version: 99 })).toBeNull();
    expect(parseViewportFrameMessage({ ...message, sessionId: '' })).toBeNull();
    expect(parseViewportFrameMessage({ ...message, revision: -1 })).toBeNull();
    expect(
      parseViewportFrameMessage({
        ...message,
        payload: { ...message.payload, environment: { version: 2 } }
      })
    ).toBeNull();
  });

  it('valida scenario-runtime-request como payload fechado e canônico', () => {
    const message = createViewportFrameMessage(
      'session-a',
      4,
      'scenario-runtime-request',
      {
        scenarioKey: 'card-action-smoke',
        runtime: 'angular'
      }
    );

    expect(parseViewportFrameMessage(message)).toEqual(message);
    expect(
      parseViewportFrameMessage({
        ...message,
        payload: { ...message.payload, extra: true }
      })
    ).toBeNull();
    expect(
      parseViewportFrameMessage({
        ...message,
        payload: { ...message.payload, scenarioKey: 'Card Action' }
      })
    ).toBeNull();
    expect(
      parseViewportFrameMessage({
        ...message,
        payload: { ...message.payload, runtime: 'vue' }
      })
    ).toBeNull();
  });

  it('rejeita origem, source e sessão diferentes do frame atual', () => {
    const source = {} as MessageEventSource;
    const message = createViewportFrameMessage(
      'session-a',
      1,
      'frame-ready',
      null
    );
    const event = {
      data: message,
      origin: 'http://localhost',
      source
    };

    expect(
      parseTrustedViewportMessageEvent(
        event,
        source,
        'session-a',
        'http://localhost'
      )
    ).toEqual(message);
    expect(
      parseTrustedViewportMessageEvent(
        { ...event, origin: 'https://evil.example' },
        source,
        'session-a',
        'http://localhost'
      )
    ).toBeNull();
    expect(
      parseTrustedViewportMessageEvent(
        event,
        {} as MessageEventSource,
        'session-a',
        'http://localhost'
      )
    ).toBeNull();
    expect(
      parseTrustedViewportMessageEvent(
        event,
        source,
        'session-b',
        'http://localhost'
      )
    ).toBeNull();
  });
});
