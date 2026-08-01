import { describe, expect, it, vi } from 'vitest';
import {
  defaultEnvironmentState,
  fingerprintScenarioEnvironment,
  type KobaManifest,
  type KobaRuntime,
  type ScenarioExecutionRequestDetail
} from '@koba/contract';
import manifest from '../../../public/koba-manifest.json';
import { compileScenarioCatalog } from '../scenarioCatalog';
import { KOBA_SCENARIO_DEFINITIONS } from '../definitions';
import {
  SCENARIO_APPLICATION_NAMES,
  SCENARIO_RUNTIME_MODULE_NAMES,
  createScenarioRuntimeApplications
} from '../scenarioRuntimeApplications';

const catalog = compileScenarioCatalog(
  KOBA_SCENARIO_DEFINITIONS,
  manifest as KobaManifest
);
const requestFor = (runtime: KobaRuntime): ScenarioExecutionRequestDetail => {
  const result = catalog.entries[0]!.runtimes[runtime];
  if (result.status !== 'ready') {
    throw new Error(`Expected ${runtime} fixture to compile.`);
  }
  const environment = {
    ...defaultEnvironmentState(),
    viewport: 'fluid' as const,
    runtimes: [runtime]
  };
  return {
    sessionId: 'runtime-app-test',
    revision: 1,
    scenarioKey: catalog.entries[0]!.key,
    runtime,
    environmentFingerprint: fingerprintScenarioEnvironment(environment),
    planFingerprint: result.plan.fingerprint,
    plan: result.plan,
    environment
  };
};
const request = requestFor('wc');

describe('scenarioRuntimeApplications', () => {
  it('ativa exatamente a registration exclusiva selecionada em um detalhe ready', () => {
    const getRequest = vi.fn(() => request);
    const applications = createScenarioRuntimeApplications(catalog, getRequest);
    const wcLocation = new URL(
      `http://localhost/scenarios/${catalog.entries[0]!.key}?runtime=wc`
    ) as unknown as Location;

    expect(applications.map(({ name }) => name)).toEqual([
      '@koba/scenario-wc',
      '@koba/scenario-react',
      '@koba/scenario-angular'
    ]);
    expect(
      applications.filter(({ activeWhen }) => activeWhen(wcLocation)).map(({ name }) => name)
    ).toEqual(['@koba/scenario-wc']);
    expect(applications[0]!.customProps('', wcLocation)).toEqual({
      scenarioExecution: request
    });
    expect(SCENARIO_APPLICATION_NAMES.wc).not.toBe('@koba/mfe-wc');
    expect(SCENARIO_RUNTIME_MODULE_NAMES).toEqual({
      wc: '@koba/mfe-wc',
      react: '@koba/mfe-react',
      angular: '@koba/mfe-angular'
    });
  });

  it.each([
    '/scenarios',
    '/scenarios/inexistente?runtime=wc',
    `/scenarios/${catalog.entries[0]!.key}/extra?runtime=wc`
  ])('não ativa runtime em %s', (href) => {
    const applications = createScenarioRuntimeApplications(catalog, () => undefined);
    const location = new URL(href, 'http://localhost') as unknown as Location;

    expect(applications.some(({ activeWhen }) => activeWhen(location))).toBe(false);
    expect(applications.every(({ customProps }) => !('scenarioExecution' in customProps('', location)))).toBe(true);
  });

  it.each(['wc', 'react', 'angular'] as const)(
    'ativa somente %s quando a query é canônica',
    (runtime) => {
      const runtimeRequest = requestFor(runtime);
      const applications = createScenarioRuntimeApplications(
        catalog,
        () => runtimeRequest
      );
      const location = new URL(
        `http://localhost/scenarios/${catalog.entries[0]!.key}?runtime=${runtime}`
      ) as unknown as Location;

      expect(
        applications
          .filter(({ activeWhen }) => activeWhen(location))
          .map(({ name }) => name)
      ).toEqual([SCENARIO_APPLICATION_NAMES[runtime]]);
    }
  );

  it('bloqueia todas as registrations no pai fixed e mantém uma no filho', () => {
    const location = new URL(
      `http://localhost/scenarios/${catalog.entries[0]!.key}?runtime=react`
    ) as unknown as Location;
    const runtimeRequest = requestFor('react');
    const parent = createScenarioRuntimeApplications(
      catalog,
      () => runtimeRequest,
      { isBlocked: () => true }
    );
    const child = createScenarioRuntimeApplications(
      catalog,
      () => runtimeRequest,
      { isBlocked: () => false }
    );

    expect(parent.filter(({ activeWhen }) => activeWhen(location))).toEqual([]);
    expect(parent[1]!.customProps('', location)).toEqual({});
    expect(
      child.filter(({ activeWhen }) => activeWhen(location)).map(({ name }) => name)
    ).toEqual(['@koba/scenario-react']);
  });

  it.each([
    '',
    '?runtime=vue',
    '?runtime=wc&runtime=wc',
    '?runtime=wc&runtime=react'
  ])('não ativa antes de a runtime ambígua %s ser canonicalizada', (search) => {
    const applications = createScenarioRuntimeApplications(catalog, () => request);
    const location = new URL(
      `/scenarios/${catalog.entries[0]!.key}${search}`,
      'http://localhost'
    ) as unknown as Location;

    expect(applications.some(({ activeWhen }) => activeWhen(location))).toBe(false);
  });

  it('mantém o boundary de cenário fail-closed para requests ausentes ou stale', () => {
    const location = new URL(
      `http://localhost/scenarios/${catalog.entries[0]!.key}?runtime=wc`
    ) as unknown as Location;
    const absent = createScenarioRuntimeApplications(catalog, () => undefined);
    const stale = createScenarioRuntimeApplications(catalog, () => ({
      ...request,
      scenarioKey: 'outro-cenario'
    }));

    expect(absent[0]!.customProps('', location)).toEqual({
      scenarioExecution: undefined
    });
    expect(stale[0]!.customProps('', location)).toEqual({
      scenarioExecution: undefined
    });
    expect(Object.hasOwn(absent[0]!.customProps('', location), 'scenarioExecution')).toBe(
      true
    );
  });
});
