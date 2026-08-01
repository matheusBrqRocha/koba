import {
  KOBA_RUNTIMES,
  isEnvironmentState,
  type CompareState,
  type EnvironmentState,
  type KobaRuntime
} from '@koba/contract';

export const KOBA_FRAME_QUERY_PARAM = 'kobaFrame';
export const KOBA_FRAME_SESSION_QUERY_PARAM = 'kobaSession';
export const KOBA_FRAME_SOURCE = 'koba-viewport-frame';
export const KOBA_FRAME_PROTOCOL_VERSION = 1;

const KOBA_ROUTE_ROOTS = new Set([
  '',
  'wc',
  'react',
  'angular',
  'compare',
  'inventory',
  'scenarios'
]);

export interface ViewportSnapshot {
  readonly url: string;
  readonly environment: EnvironmentState;
  readonly focusContent: boolean;
}

interface FrameMessageBase {
  readonly source: typeof KOBA_FRAME_SOURCE;
  readonly version: typeof KOBA_FRAME_PROTOCOL_VERSION;
  readonly sessionId: string;
  readonly revision: number;
}

export type ViewportFrameMessage =
  | (FrameMessageBase & {
      readonly type: 'frame-ready';
      readonly payload: null;
    })
  | (FrameMessageBase & {
      readonly type: 'snapshot';
      readonly payload: ViewportSnapshot;
    })
  | (FrameMessageBase & {
      readonly type: 'snapshot-applied';
      readonly payload: { readonly width: number; readonly height: number };
    })
  | (FrameMessageBase & {
      readonly type: 'compare-state';
      readonly payload: CompareState;
    })
  | (FrameMessageBase & {
      readonly type: 'navigate';
      readonly payload: { readonly url: string };
    })
  | (FrameMessageBase & {
      readonly type: 'focus-content';
      readonly payload: null;
    })
  | (FrameMessageBase & {
      readonly type: 'focus-applied';
      readonly payload: null;
    })
  | (FrameMessageBase & {
      readonly type: 'scenario-runtime-request';
      readonly payload: {
        readonly scenarioKey: string;
        readonly runtime: KobaRuntime;
      };
    });

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isCompareState = (value: unknown): value is CompareState => {
  if (
    !isRecord(value) ||
    typeof value.componentKey !== 'string' ||
    !isRecord(value.props) ||
    !isRecord(value.slots)
  ) {
    return false;
  }
  return Object.values(value.slots).every(
    (slotValue) => typeof slotValue === 'string'
  );
};

const isDimensions = (
  value: unknown
): value is { readonly width: number; readonly height: number } =>
  isRecord(value) &&
  Number.isInteger(value.width) &&
  Number.isInteger(value.height) &&
  (value.width as number) > 0 &&
  (value.height as number) > 0;

const isSnapshot = (value: unknown): value is ViewportSnapshot =>
  isRecord(value) &&
  typeof value.url === 'string' &&
  typeof value.focusContent === 'boolean' &&
  isEnvironmentState(value.environment);

const isScenarioRuntimeRequest = (
  value: unknown
): value is {
  readonly scenarioKey: string;
  readonly runtime: KobaRuntime;
} =>
  isRecord(value) &&
  Object.keys(value).length === 2 &&
  typeof value.scenarioKey === 'string' &&
  /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value.scenarioKey) &&
  KOBA_RUNTIMES.includes(value.runtime as KobaRuntime);

export const parseViewportFrameMessage = (
  value: unknown
): ViewportFrameMessage | null => {
  if (
    !isRecord(value) ||
    value.source !== KOBA_FRAME_SOURCE ||
    value.version !== KOBA_FRAME_PROTOCOL_VERSION ||
    typeof value.sessionId !== 'string' ||
    value.sessionId.length === 0 ||
    !Number.isInteger(value.revision) ||
    (value.revision as number) < 0 ||
    typeof value.type !== 'string'
  ) {
    return null;
  }

  const validPayload =
    ((value.type === 'frame-ready' ||
      value.type === 'focus-content' ||
      value.type === 'focus-applied') &&
      value.payload === null) ||
    (value.type === 'snapshot' && isSnapshot(value.payload)) ||
    (value.type === 'snapshot-applied' && isDimensions(value.payload)) ||
    (value.type === 'compare-state' && isCompareState(value.payload)) ||
    (value.type === 'scenario-runtime-request' &&
      isScenarioRuntimeRequest(value.payload)) ||
    (value.type === 'navigate' &&
      isRecord(value.payload) &&
      typeof value.payload.url === 'string');

  return validPayload ? (value as unknown as ViewportFrameMessage) : null;
};

export const parseTrustedViewportMessageEvent = (
  event: Pick<MessageEvent, 'data' | 'origin' | 'source'>,
  expectedSource: MessageEventSource | null,
  expectedSessionId: string,
  expectedOrigin: string = window.location.origin
): ViewportFrameMessage | null => {
  if (
    event.origin !== expectedOrigin ||
    event.source !== expectedSource
  ) {
    return null;
  }
  const message = parseViewportFrameMessage(event.data);
  return message?.sessionId === expectedSessionId ? message : null;
};

export const createViewportFrameMessage = <
  Type extends ViewportFrameMessage['type']
>(
  sessionId: string,
  revision: number,
  type: Type,
  payload: Extract<ViewportFrameMessage, { readonly type: Type }>['payload']
): Extract<ViewportFrameMessage, { readonly type: Type }> =>
  ({
    source: KOBA_FRAME_SOURCE,
    version: KOBA_FRAME_PROTOCOL_VERSION,
    sessionId,
    revision,
    type,
    payload
  }) as Extract<ViewportFrameMessage, { readonly type: Type }>;

export const isKobaInternalPath = (pathname: string): boolean => {
  const segments = pathname.split('/').filter(Boolean);
  return KOBA_ROUTE_ROOTS.has(segments[0] ?? '') && segments.length <= 2;
};

export const isValidationDetailPath = (pathname: string): boolean => {
  const [root, key, extra] = pathname.split('/').filter(Boolean);
  return (
    ['wc', 'react', 'angular', 'compare', 'scenarios'].includes(root ?? '') &&
    Boolean(key) &&
    !extra
  );
};

export const isEmbeddedKobaFrame = (
  locationLike: Pick<Location, 'search'> = window.location,
  parentWindow: Window = window.parent,
  currentWindow: Window = window
): boolean =>
  parentWindow !== currentWindow &&
  new URLSearchParams(locationLike.search).get(KOBA_FRAME_QUERY_PARAM) === '1';

export const getFrameSessionId = (
  search: string = window.location.search
): string | null =>
  new URLSearchParams(search).get(KOBA_FRAME_SESSION_QUERY_PARAM);

export const buildEmbeddedFrameUrl = (
  href: string,
  sessionId: string,
  origin: string = window.location.origin
): string => {
  const url = new URL(href, origin);
  if (url.origin !== origin || !isValidationDetailPath(url.pathname)) {
    throw new Error('Apenas detalhes internos do Koba podem abrir no viewport.');
  }
  url.searchParams.set(KOBA_FRAME_QUERY_PARAM, '1');
  url.searchParams.set(KOBA_FRAME_SESSION_QUERY_PARAM, sessionId);
  return `${url.pathname}${url.search}${url.hash}`;
};

export const sanitizeParentNavigation = (
  href: string,
  currentHref: string = window.location.href
): string | null => {
  const current = new URL(currentHref);
  const target = new URL(href, current);
  if (target.origin !== current.origin || !isKobaInternalPath(target.pathname)) {
    return null;
  }
  target.searchParams.delete(KOBA_FRAME_QUERY_PARAM);
  target.searchParams.delete(KOBA_FRAME_SESSION_QUERY_PARAM);
  return `${target.pathname}${target.search}${target.hash}`;
};

export const stripTopLevelFrameParams = (
  href: string = window.location.href
): string => {
  const url = new URL(href);
  url.searchParams.delete(KOBA_FRAME_QUERY_PARAM);
  url.searchParams.delete(KOBA_FRAME_SESSION_QUERY_PARAM);
  return `${url.pathname}${url.search}${url.hash}`;
};
