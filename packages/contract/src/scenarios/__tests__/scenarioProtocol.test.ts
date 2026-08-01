import { describe, expect, it } from 'vitest';
import {
  canonicalScenarioJson,
  completeScenarioExecution,
  createScenarioExecutionState,
  disposeScenarioExecution,
  failScenarioExecution,
  fingerprintScenarioEnvironment,
  fingerprintScenarioRenderPlan,
  parseScenarioEventDetail,
  parseScenarioSettledDetail,
  scenarioExecutionLedger,
  startScenarioExecution,
  verifyScenarioExecutionRequest,
  type EnvironmentState,
  type ScenarioExecutionRequestDetail,
  type ScenarioExecutionState,
  type ScenarioRenderPlan
} from '../..';

const localized = {
  'pt-BR': 'Continuar',
  'en-US': 'Continue',
  es: 'Continuar'
};

const makePlan = (): ScenarioRenderPlan => {
  const projection = {
    schemaVersion: 1 as const,
    compilerVersion: 1 as const,
    profileVersion: 1 as const,
    scenarioKey: 'card-action-smoke',
    runtime: 'wc' as const,
    uniqueComponentCount: 1,
    componentInstanceCount: 1,
    root: {
      kind: 'section' as const,
      id: 'root',
      domId: 'scenario-card-action-smoke-root',
      title: localized,
      headingLevel: 3 as const,
      children: [
        {
          kind: 'component' as const,
          id: 'continue',
          domId: 'scenario-card-action-smoke-continue',
          component: {
            key: 'button',
            tag: 'tgr-button',
            binding: {
              runtime: 'wc' as const,
              available: true as const,
              packageName: '@gol-smiles/tangerina-web-core' as const,
              kind: 'custom-element' as const,
              name: 'tgr-button',
              selector: 'tgr-button'
            },
            localeBinding: 'string-code' as const,
            events: [
              {
                event: 'tgrClick',
                reactProp: 'onTgrClick',
                bubbles: true,
                cancelable: true,
                composed: true
              }
            ]
          },
          props: { disabled: false },
          localizedProps: { label: localized },
          attributes: {},
          slots: []
        }
      ]
    },
    warnings: []
  };
  return {
    ...projection,
    fingerprint: canonicalScenarioJson(projection)
  };
};

const makeEnvironment = (
  locale: EnvironmentState['locale'] = 'pt-BR'
): EnvironmentState => ({
  version: 3,
  brand: 'gol',
  theme: 'light',
  locale,
  viewport: 'fluid',
  grid: false,
  runtimes: ['wc', 'react', 'angular']
});

const makeRequest = (
  revision = 1,
  locale: EnvironmentState['locale'] = 'pt-BR'
): ScenarioExecutionRequestDetail => {
  const plan = makePlan();
  const environment = makeEnvironment(locale);
  return {
    sessionId: 'page-session-1',
    revision,
    scenarioKey: plan.scenarioKey,
    runtime: plan.runtime,
    environmentFingerprint: fingerprintScenarioEnvironment(environment),
    planFingerprint: plan.fingerprint,
    plan,
    environment
  };
};

const expectStarted = (
  result: ReturnType<typeof startScenarioExecution>
) => {
  if (result.status !== 'started') {
    throw new Error(`Expected started, received ${result.status}.`);
  }
  return result;
};

const expectCompleted = (
  result: ReturnType<typeof completeScenarioExecution>
) => {
  if (result.status !== 'completed') {
    throw new Error(`Expected completed, received ${result.status}.`);
  }
  return result;
};

describe('scenario execution request integrity', () => {
  it('copies and recursively freezes the complete verified request', () => {
    const source = makeRequest();
    const verification = verifyScenarioExecutionRequest(source);
    expect(verification.status).toBe('verified');
    if (verification.status !== 'verified') {
      return;
    }

    expect(verification.request).not.toBe(source);
    expect(verification.request.plan).not.toBe(source.plan);
    expect(verification.request.environment).not.toBe(source.environment);
    expect(verification.request.environment.runtimes).not.toBe(
      source.environment.runtimes
    );
    expect(Object.isFrozen(verification.request)).toBe(true);
    expect(Object.isFrozen(verification.request.plan.root)).toBe(true);
    expect(Object.isFrozen(verification.request.environment.runtimes)).toBe(true);

    (source.environment.runtimes as string[])[0] = 'angular';
    (source.plan.root.children[0] as { id: string }).id = 'mutated';

    expect(verification.request.environment.runtimes).toEqual([
      'wc',
      'react',
      'angular'
    ]);
    expect(verification.request.plan.root.children[0].id).toBe('continue');
  });

  it('recalculates both fingerprints and rejects a tampered clone with old ledger values', () => {
    const source = structuredClone(makeRequest());
    const component = source.plan.root.children[0];
    if (component.kind !== 'component') {
      throw new Error('Expected component fixture.');
    }
    (component.props as Record<string, unknown>).disabled = true;
    Object.assign(source.environment, { locale: 'en-US' });

    const verification = verifyScenarioExecutionRequest(source);
    expect(verification).toMatchObject({
      status: 'rejected',
      error: {
        code: 'INVALID_EXECUTION_REQUEST',
        message: 'A solicitação de execução do cenário é inválida.'
      },
      ledger: {
        revision: 1,
        planFingerprint: makePlan().fingerprint
      }
    });
  });

  it.each([
    ['extra request field', (request: Record<string, unknown>) => (request.extra = true)],
    [
      'unsupported compiler version',
      (request: Record<string, unknown>) =>
        ((request.plan as Record<string, unknown>).compilerVersion = 2)
    ],
    [
      'mismatched plan runtime',
      (request: Record<string, unknown>) =>
        ((request.plan as Record<string, unknown>).runtime = 'react')
    ],
    [
      'unordered normalized runtimes',
      (request: Record<string, unknown>) =>
        ((request.environment as Record<string, unknown>).runtimes = [
          'react',
          'wc'
        ])
    ],
    [
      'unknown environment field',
      (request: Record<string, unknown>) =>
        ((request.environment as Record<string, unknown>).extra = true)
    ],
    [
      'invalid runtime binding',
      (request: Record<string, unknown>) => {
        const plan = request.plan as {
          root: { children: Array<{ component: { binding: { packageName: string } } }> };
        };
        plan.root.children[0].component.binding.packageName =
          '@gol-smiles/tangerina-react';
      }
    ],
    [
      'unsafe effective prop',
      (request: Record<string, unknown>) => {
        const plan = request.plan as {
          root: { children: Array<{ props: Record<string, unknown> }> };
        };
        plan.root.children[0].props.innerHTML = '<img src=x>';
      }
    ],
    [
      'ID namespace bypass',
      (request: Record<string, unknown>) => {
        const plan = request.plan as {
          root: { children: Array<{ props: Record<string, unknown> }> };
        };
        plan.root.children[0].props['aria-controls'] = 'foreign-id';
      }
    ],
    [
      'duplicated event subscription',
      (request: Record<string, unknown>) => {
        const plan = request.plan as {
          root: {
            children: Array<{
              component: { events: Array<Record<string, unknown>> };
            }>;
          };
        };
        plan.root.children[0].component.events.push({
          ...plan.root.children[0].component.events[0]
        });
      }
    ]
  ])('rejects closed-shape violation: %s', (_label, mutate) => {
    const request = structuredClone(makeRequest()) as unknown as Record<
      string,
      unknown
    >;
    mutate(request);
    const plan = request.plan as ScenarioRenderPlan;
    if (plan && typeof plan === 'object') {
      const { fingerprint: _fingerprint, ...projection } = plan;
      Object.assign(plan, { fingerprint: canonicalScenarioJson(projection) });
      Object.assign(request, { planFingerprint: plan.fingerprint });
    }
    const environment = request.environment as EnvironmentState;
    if (environment && typeof environment === 'object') {
      request.environmentFingerprint = canonicalScenarioJson(environment);
    }
    expect(verifyScenarioExecutionRequest(request).status).toBe('rejected');
  });

  it('rejects accessors, functions and cycles without evaluating accessors', () => {
    const accessor = makeRequest() as unknown as Record<string, unknown>;
    let reads = 0;
    Object.defineProperty(accessor, 'plan', {
      enumerable: true,
      get: () => {
        reads += 1;
        return makePlan();
      }
    });
    expect(verifyScenarioExecutionRequest(accessor).status).toBe('rejected');
    expect(reads).toBe(0);

    const withFunction = makeRequest() as unknown as Record<string, unknown>;
    (withFunction.plan as Record<string, unknown>).unsafe = () => undefined;
    expect(verifyScenarioExecutionRequest(withFunction).status).toBe('rejected');

    const cyclic = makeRequest() as unknown as Record<string, unknown>;
    cyclic.loop = cyclic;
    expect(verifyScenarioExecutionRequest(cyclic).status).toBe('rejected');
  });

  it('turns hostile Proxy traps into rejection and snapshots top-level descriptors once', () => {
    const hostile = new Proxy(
      {},
      {
        getPrototypeOf: () => {
          throw new Error('hostile trap');
        }
      }
    );
    expect(() => verifyScenarioExecutionRequest(hostile)).not.toThrow();
    expect(verifyScenarioExecutionRequest(hostile).status).toBe('rejected');
    expect(() =>
      startScenarioExecution(createScenarioExecutionState(), 'mount', hostile)
    ).not.toThrow();

    let revisionReads = 0;
    const source = makeRequest();
    const changing = new Proxy(source, {
      getOwnPropertyDescriptor: (target, key) => {
        const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
        if (key !== 'revision' || !descriptor || !('value' in descriptor)) {
          return descriptor;
        }
        revisionReads += 1;
        return { ...descriptor, value: revisionReads === 1 ? 1 : 99 };
      }
    });
    const verification = verifyScenarioExecutionRequest(changing);
    expect(verification.status).toBe('verified');
    expect(revisionReads).toBe(1);
    if (verification.status === 'verified') {
      expect(verification.request.revision).toBe(1);
    }
  });

  it('bounds recursive JSON projection before plan validation', () => {
    const request = structuredClone(makeRequest());
    const component = request.plan.root.children[0];
    if (component.kind !== 'component') {
      throw new Error('Expected component fixture.');
    }
    let nested: Record<string, unknown> = { end: true };
    for (let index = 0; index < 100; index += 1) {
      nested = { next: nested };
    }
    (component.props as Record<string, unknown>).metadata = nested;
    Object.assign(request.plan, {
      fingerprint: fingerprintScenarioRenderPlan(request.plan)
    });
    Object.assign(request, { planFingerprint: request.plan.fingerprint });

    expect(() => verifyScenarioExecutionRequest(request)).not.toThrow();
    expect(verifyScenarioExecutionRequest(request).status).toBe('rejected');
  });

  it('accepts namespaced section title and description IDREFs from compiled plans', () => {
    const request = structuredClone(makeRequest());
    Object.assign(request.plan.root, { description: localized });
    const component = request.plan.root.children[0];
    if (component.kind !== 'component') {
      throw new Error('Expected component fixture.');
    }
    Object.assign(component, {
      attributes: {
        'aria-labelledby': `${request.plan.root.domId}--title`,
        'aria-describedby': `${request.plan.root.domId}--description`
      }
    });
    Object.assign(request.plan, {
      fingerprint: fingerprintScenarioRenderPlan(request.plan)
    });
    Object.assign(request, { planFingerprint: request.plan.fingerprint });

    expect(verifyScenarioExecutionRequest(request).status).toBe('verified');
  });

  it('uses the compiler projection and normalized environment as canonical identities', () => {
    const request = makeRequest();
    expect(fingerprintScenarioRenderPlan(request.plan)).toBe(
      request.planFingerprint
    );
    expect(fingerprintScenarioEnvironment(request.environment)).toBe(
      request.environmentFingerprint
    );
  });
});

describe('scenario execution signal snapshots', () => {
  it('accepts a closed component event and snapshots its execution identity', () => {
    const ledger = scenarioExecutionLedger(makeRequest());
    const source = {
      ...ledger,
      nodeId: 'continue',
      componentKey: 'button',
      event: 'tgrClick',
      detail: { value: true }
    };

    const parsed = parseScenarioEventDetail(source);

    expect(parsed).toEqual(source);
    expect(parsed).not.toBe(source);
    expect(Object.isFrozen(parsed)).toBe(true);
  });

  it('rejects extra fields and accessors in component event envelopes without reading them', () => {
    const ledger = scenarioExecutionLedger(makeRequest());
    const withExtra = {
      ...ledger,
      nodeId: 'continue',
      componentKey: 'button',
      event: 'tgrClick',
      detail: null,
      injected: true
    };
    let reads = 0;
    const withAccessor = { ...withExtra };
    delete (withAccessor as { injected?: boolean }).injected;
    Object.defineProperty(withAccessor, 'event', {
      enumerable: true,
      get: () => {
        reads += 1;
        return 'tgrClick';
      }
    });

    expect(parseScenarioEventDetail(withExtra)).toBeNull();
    expect(parseScenarioEventDetail(withAccessor)).toBeNull();
    expect(reads).toBe(0);
  });

  it('keeps event detail opaque while copying only the validated envelope identity', () => {
    const ledger = scenarioExecutionLedger(makeRequest());
    const detail = { value: 'before formatting' };
    const parsed = parseScenarioEventDetail({
      ...ledger,
      nodeId: 'continue',
      componentKey: 'button',
      event: 'tgrClick',
      detail
    });

    expect(parsed?.detail).toBe(detail);
    expect(parsed).toMatchObject({ ...ledger, nodeId: 'continue' });
  });

  it('accepts a closed ready settlement as an immutable snapshot', () => {
    const source = {
      ...scenarioExecutionLedger(makeRequest()),
      status: 'ready',
      diagnostics: []
    };

    const parsed = parseScenarioSettledDetail(source);

    expect(parsed).toEqual(source);
    expect(parsed).not.toBe(source);
    expect(Object.isFrozen(parsed)).toBe(true);
    expect(Object.isFrozen(parsed?.diagnostics)).toBe(true);
  });

  it('accepts an error settlement but replaces its message with the safe contract copy', () => {
    const parsed = parseScenarioSettledDetail({
      ...scenarioExecutionLedger(makeRequest()),
      status: 'error',
      diagnostics: [],
      error: {
        code: 'RENDERER_FAILURE',
        message: '<button autofocus>stack and injected data</button>'
      }
    });

    expect(parsed).toMatchObject({
      status: 'error',
      error: {
        code: 'RENDERER_FAILURE',
        message: 'Não foi possível renderizar o cenário.'
      }
    });
  });

  it('accepts a blocked settlement without fabricating a plan fingerprint', () => {
    const { planFingerprint: _planFingerprint, ...context } =
      scenarioExecutionLedger(makeRequest());

    const parsed = parseScenarioSettledDetail({
      ...context,
      status: 'blocked',
      diagnostics: [
        {
          severity: 'error',
          code: 'UNAVAILABLE_RUNTIME',
          path: 'root.children[0].componentKey',
          nodeId: 'continue',
          componentKey: 'button',
          message: 'Button is unavailable.'
        }
      ]
    });

    expect(parsed).toMatchObject({ status: 'blocked', diagnostics: [{
      code: 'UNAVAILABLE_RUNTIME'
    }] });
    expect(parsed).not.toHaveProperty('planFingerprint');
  });

  it('rejects malformed terminal envelopes and nested diagnostics without evaluating accessors', () => {
    const execution = scenarioExecutionLedger(makeRequest());
    const diagnostic = {
      severity: 'error',
      code: 'UNAVAILABLE_RUNTIME',
      path: 'root.children[0].componentKey',
      message: 'Unavailable.'
    };
    const { planFingerprint: _planFingerprint, ...context } = execution;
    const malformed = [
      {
        ...execution,
        status: 'error',
        diagnostics: [],
        error: { code: 'UNKNOWN_FAILURE', message: 'unsafe' }
      },
      {
        ...execution,
        status: 'error',
        diagnostics: [],
        error: { code: 'RENDERER_FAILURE', message: 'unsafe', stack: 'secret' }
      },
      {
        ...execution,
        status: 'error',
        diagnostics: [],
        error: { code: 'RENDERER_FAILURE' }
      },
      { ...context, status: 'blocked', diagnostics: [] },
      {
        ...execution,
        status: 'blocked',
        diagnostics: [diagnostic]
      },
      { ...context, status: 'ready', diagnostics: [] },
      {
        ...execution,
        status: 'ready',
        diagnostics: [{ ...diagnostic, injected: true }]
      }
    ];
    malformed.forEach((value) => {
      expect(parseScenarioSettledDetail(value)).toBeNull();
    });

    let reads = 0;
    const accessorDiagnostic = { ...diagnostic };
    Object.defineProperty(accessorDiagnostic, 'message', {
      enumerable: true,
      get: () => {
        reads += 1;
        return 'Unavailable.';
      }
    });
    expect(
      parseScenarioSettledDetail({
        ...context,
        status: 'blocked',
        diagnostics: [accessorDiagnostic]
      })
    ).toBeNull();
    expect(reads).toBe(0);

    const symbolEnvelope = {
      ...execution,
      status: 'ready',
      diagnostics: []
    };
    Object.defineProperty(symbolEnvelope, Symbol('injected'), {
      value: true,
      enumerable: true
    });
    expect(parseScenarioSettledDetail(symbolEnvelope)).toBeNull();
    expect(
      parseScenarioSettledDetail(
        new Proxy({}, {
          getOwnPropertyDescriptor: () => {
            throw new Error('hostile trap');
          }
        })
      )
    ).toBeNull();
  });
});

describe('scenario execution monotonic ledger', () => {
  it('emits ready plus settled on first commit and only settled on update', () => {
    const mount = expectStarted(
      startScenarioExecution(createScenarioExecutionState(), 'mount', makeRequest(1))
    );
    const mounted = expectCompleted(
      completeScenarioExecution(mount.state, scenarioExecutionLedger(mount.request))
    );
    expect(mounted.signals.map((signal) => signal.type)).toEqual([
      'ready',
      'settled'
    ]);
    expect(mounted.signals[1]).toMatchObject({
      type: 'settled',
      detail: { status: 'ready', revision: 1 }
    });

    const update = expectStarted(
      startScenarioExecution(mounted.state, 'update', makeRequest(2, 'en-US'))
    );
    const updated = expectCompleted(
      completeScenarioExecution(update.state, scenarioExecutionLedger(update.request))
    );
    expect(updated.signals).toHaveLength(1);
    expect(updated.signals[0]).toMatchObject({
      type: 'settled',
      detail: { status: 'ready', revision: 2 }
    });
    expect(Object.isFrozen(updated.state)).toBe(true);
    expect(Object.isFrozen(updated.signals[0].detail)).toBe(true);
  });

  it('ignores stale A→B→A requests and late settlements from superseded work', () => {
    const first = expectStarted(
      startScenarioExecution(createScenarioExecutionState(), 'mount', makeRequest(1))
    );
    const second = expectStarted(
      startScenarioExecution(first.state, 'retry', makeRequest(2, 'en-US'))
    );

    const lateFirst = completeScenarioExecution(
      second.state,
      scenarioExecutionLedger(first.request)
    );
    expect(lateFirst.status).toBe('ignored');

    const completed = expectCompleted(
      completeScenarioExecution(second.state, scenarioExecutionLedger(second.request))
    );
    const stale = startScenarioExecution(completed.state, 'update', makeRequest(1));
    expect(stale.status).toBe('ignored');
    expect(stale.state).toBe(completed.state);

    let nestedReads = 0;
    const hostileStale = makeRequest(1) as unknown as Record<string, unknown>;
    hostileStale.plan = new Proxy(
      {},
      {
        getPrototypeOf: () => {
          nestedReads += 1;
          throw new Error('stale plan must not be traversed');
        }
      }
    );
    expect(
      startScenarioExecution(completed.state, 'update', hostileStale).status
    ).toBe('ignored');
    expect(nestedReads).toBe(0);
  });

  it('retains the last committed request after update failure and requires a newer retry', () => {
    const mount = expectStarted(
      startScenarioExecution(createScenarioExecutionState(), 'mount', makeRequest(1))
    );
    const mounted = expectCompleted(
      completeScenarioExecution(mount.state, scenarioExecutionLedger(mount.request))
    );
    const update = expectStarted(
      startScenarioExecution(mounted.state, 'update', makeRequest(2, 'en-US'))
    );
    const failed = failScenarioExecution(
      update.state,
      scenarioExecutionLedger(update.request),
      'ENVIRONMENT_UPDATE_FAILURE'
    );
    expect(failed.status).toBe('failed');
    if (failed.status !== 'failed') {
      return;
    }
    expect(failed.state.latest.revision).toBe(2);
    expect(failed.state.committed?.environment.locale).toBe('pt-BR');
    expect(failed.signals[0].detail).toMatchObject({
      status: 'error',
      revision: 2,
      error: {
        code: 'ENVIRONMENT_UPDATE_FAILURE',
        message: 'Não foi possível aplicar o ambiente ao cenário.'
      }
    });

    expect(startScenarioExecution(failed.state, 'retry', makeRequest(2)).status).toBe(
      'ignored'
    );
    const retry = expectStarted(
      startScenarioExecution(failed.state, 'retry', makeRequest(3, 'es'))
    );
    const retried = expectCompleted(
      completeScenarioExecution(retry.state, scenarioExecutionLedger(retry.request))
    );
    expect(retried.signals).toHaveLength(1);
    expect(retried.state.committed.environment.locale).toBe('es');
  });

  it('emits first readiness after an initial renderer failure is retried', () => {
    const mount = expectStarted(
      startScenarioExecution(createScenarioExecutionState(), 'mount', makeRequest(1))
    );
    const failed = failScenarioExecution(
      mount.state,
      scenarioExecutionLedger(mount.request),
      'RENDERER_FAILURE'
    );
    expect(failed.status).toBe('failed');
    if (failed.status !== 'failed') {
      return;
    }
    expect(failed.signals).toHaveLength(1);
    expect(failed.signals[0].detail.error).toEqual({
      code: 'RENDERER_FAILURE',
      message: 'Não foi possível renderizar o cenário.'
    });

    const retry = expectStarted(
      startScenarioExecution(failed.state, 'retry', makeRequest(2))
    );
    const retried = expectCompleted(
      completeScenarioExecution(retry.state, scenarioExecutionLedger(retry.request))
    );
    expect(retried.signals.map((signal) => signal.type)).toEqual([
      'ready',
      'settled'
    ]);
  });

  it('correlates invalid requests with the expected declared ledger without advancing state', () => {
    const request = structuredClone(makeRequest(1));
    const component = request.plan.root.children[0];
    if (component.kind !== 'component') {
      throw new Error('Expected component fixture.');
    }
    (component.props as Record<string, unknown>).disabled = true;

    const result = startScenarioExecution(
      createScenarioExecutionState(),
      'mount',
      request
    );
    expect(result.status).toBe('rejected');
    if (result.status !== 'rejected') {
      return;
    }
    expect(result.state.status).toBe('idle');
    expect(result.signal).toMatchObject({
      type: 'settled',
      detail: {
        status: 'error',
        revision: 1,
        planFingerprint: request.planFingerprint,
        error: { code: 'INVALID_EXECUTION_REQUEST' }
      }
    });
  });

  it('rejects a verified request outside the adapter runtime constraint', () => {
    const request = makeRequest(1);
    const result = startScenarioExecution(
      createScenarioExecutionState(),
      'mount',
      request,
      { runtime: 'react' }
    );

    expect(result.status).toBe('rejected');
    if (result.status !== 'rejected') {
      return;
    }
    expect(result.state.status).toBe('idle');
    expect(result.signal).toMatchObject({
      type: 'settled',
      detail: {
        runtime: 'wc',
        revision: 1,
        status: 'error',
        error: { code: 'INVALID_EXECUTION_REQUEST' }
      }
    });
  });

  it('ignores work after dispose and never exposes late signals', () => {
    const pending = expectStarted(
      startScenarioExecution(createScenarioExecutionState(), 'mount', makeRequest())
    );
    const disposed: ScenarioExecutionState = disposeScenarioExecution();
    expect(
      completeScenarioExecution(disposed, scenarioExecutionLedger(pending.request))
    ).toEqual({ status: 'ignored', state: disposed, signals: [] });
    expect(startScenarioExecution(disposed, 'mount', makeRequest()).status).toBe(
      'ignored'
    );
  });
});
