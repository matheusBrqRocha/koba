import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  KobaManifest,
  ScenarioPlanNode,
  ScenarioRenderPlan
} from '@koba/contract';
import {
  defaultEnvironmentState,
  fingerprintScenarioEnvironment,
  verifyScenarioExecutionRequest
} from '@koba/contract';
import manifestJson from '../../../public/koba-manifest.json';
import { resetManifestCacheForTests } from '../../catalog/fetchCatalog';
import {
  CARD_ACTION_SMOKE_DEFINITION,
  KOBA_SCENARIO_DEFINITIONS
} from '../definitions';
import {
  compileScenarioCatalog,
  loadKobaScenarioCatalog
} from '../scenarioCatalog';

const manifest = manifestJson as KobaManifest;

const readyPlan = (
  result: ReturnType<typeof compileScenarioCatalog>['entries'][number]['runtimes']['wc']
): ScenarioRenderPlan => {
  expect(result.status).toBe('ready');
  if (result.status !== 'ready') {
    throw new Error(`Expected ready plan: ${JSON.stringify(result.diagnostics)}`);
  }
  return result.plan;
};

const planNodeChildren = (node: ScenarioPlanNode): readonly ScenarioPlanNode[] =>
  node.kind === 'section' ||
  node.kind === 'stack' ||
  node.kind === 'row' ||
  node.kind === 'grid'
    ? node.children
    : node.kind === 'component'
      ? node.slots.flatMap((slot) => slot.children)
      : [];

const findNode = (root: ScenarioPlanNode, id: string): ScenarioPlanNode => {
  if (root.id === id) {
    return root;
  }
  for (const child of planNodeChildren(root)) {
    try {
      return findNode(child, id);
    } catch {
      // Continue through the next declared branch.
    }
  }
  throw new Error(`Missing scenario plan node ${id}.`);
};

const collectNodes = (root: ScenarioPlanNode): readonly ScenarioPlanNode[] => {
  return [root, ...planNodeChildren(root).flatMap(collectNodes)];
};

describe('Koba scenario catalog', () => {
  afterEach(() => {
    resetManifestCacheForTests();
    vi.restoreAllMocks();
  });

  it('keeps the single Koba-owned smoke definition immutable and outside the DS manifest', () => {
    expect(KOBA_SCENARIO_DEFINITIONS).toEqual([
      CARD_ACTION_SMOKE_DEFINITION
    ]);
    expect(CARD_ACTION_SMOKE_DEFINITION).toMatchObject({
      key: 'card-action-smoke',
      name: 'Ação em card',
      category: 'Smoke'
    });
    expect(Object.isFrozen(KOBA_SCENARIO_DEFINITIONS)).toBe(true);
    expect(Object.isFrozen(CARD_ACTION_SMOKE_DEFINITION)).toBe(true);
    expect(Object.hasOwn(manifestJson, 'scenarios')).toBe(false);
  });

  it('compiles the real normalized artifact into three native-ready plans', () => {
    const catalog = compileScenarioCatalog(KOBA_SCENARIO_DEFINITIONS, manifest);
    expect(catalog.summary).toEqual({
      total: 1,
      ready: 1,
      blocked: 0,
      runtimes: {
        wc: { ready: 1, blocked: 0 },
        react: { ready: 1, blocked: 0 },
        angular: { ready: 1, blocked: 0 }
      }
    });
    const entry = catalog.entries[0];
    expect(entry).toMatchObject({
      key: 'card-action-smoke',
      category: 'Smoke',
      componentCoverage: {
        uniqueComponentKeys: ['button', 'card', 'loading'],
        uniqueComponentCount: 3,
        componentInstanceCount: 4
      },
      runtimeCoverage: {
        status: 'ready',
        ready: 3,
        blocked: 0,
        readyRuntimes: ['wc', 'react', 'angular']
      }
    });

    (['wc', 'react', 'angular'] as const).forEach((runtime) => {
      const plan = readyPlan(entry.runtimes[runtime]);
      const environment = defaultEnvironmentState();
      expect(
        verifyScenarioExecutionRequest({
          sessionId: 'catalog-contract',
          revision: 1,
          scenarioKey: plan.scenarioKey,
          runtime,
          environmentFingerprint:
            fingerprintScenarioEnvironment(environment),
          planFingerprint: plan.fingerprint,
          plan,
          environment
        }).status
      ).toBe('verified');
      expect(plan).toMatchObject({
        runtime,
        uniqueComponentCount: 3,
        componentInstanceCount: 4
      });
      const card = findNode(plan.root, 'review-card');
      const stack = findNode(plan.root, 'review-card-content');
      const heading = findNode(plan.root, 'review-heading');
      const copy = findNode(plan.root, 'review-copy');
      const row = findNode(plan.root, 'review-actions');
      const primary = findNode(plan.root, 'continue-action');
      const secondary = findNode(plan.root, 'back-action');
      const validationSection = findNode(plan.root, 'validation-section');
      const loading = findNode(plan.root, 'validation-loading');
      expect(card.kind === 'component' && card.props).toMatchObject({
        clickable: false,
        href: ''
      });
      expect(card.kind === 'component' && card.slots).toHaveLength(1);
      expect(
        card.kind === 'component' &&
          card.slots.map((slot) => ({
            name: slot.name,
            children: slot.children.map((child) => child.id)
          }))
      ).toEqual([{ name: '', children: ['review-card-content'] }]);
      expect(stack.kind === 'stack' && stack.children.map((node) => node.id)).toEqual([
        'review-heading',
        'review-copy',
        'review-actions'
      ]);
      expect(row.kind === 'row' && row.children.map((node) => node.id)).toEqual([
        'continue-action',
        'back-action'
      ]);
      expect(plan.root).toMatchObject({ kind: 'section', headingLevel: 3 });
      expect(heading).toMatchObject({ kind: 'heading', headingLevel: 4 });
      expect(validationSection).toMatchObject({
        kind: 'section',
        headingLevel: 4
      });
      if (
        plan.root.kind !== 'section' ||
        heading.kind !== 'heading' ||
        copy.kind !== 'text' ||
        validationSection.kind !== 'section'
      ) {
        throw new Error('Expected section, heading and text plan nodes.');
      }
      expect(plan.root.title).toEqual({
        'pt-BR': 'Revisar uma ação',
        'en-US': 'Review an action',
        es: 'Revisar una acción'
      });
      expect(plan.root.description).toEqual({
        'pt-BR': 'Confirme os dados antes de continuar.',
        'en-US': 'Confirm the information before continuing.',
        es: 'Confirma los datos antes de continuar.'
      });
      expect(heading.text).toEqual({
        'pt-BR': 'Confira sua seleção',
        'en-US': 'Review your selection',
        es: 'Revisa tu selección'
      });
      expect(copy.text).toEqual({
        'pt-BR': 'Os dados abaixo serão usados para concluir a ação.',
        'en-US': 'The information below will be used to complete the action.',
        es: 'Los datos siguientes se usarán para completar la acción.'
      });
      expect(validationSection.title).toEqual({
        'pt-BR': 'Componente em validação',
        'en-US': 'Component under validation',
        es: 'Componente en validación'
      });
      expect(primary.kind === 'component' && primary.props.variant).toBe(
        'primary'
      );
      expect(secondary.kind === 'component' && secondary.props.variant).toBe(
        'secondary'
      );
      if (
        card.kind !== 'component' ||
        primary.kind !== 'component' ||
        secondary.kind !== 'component' ||
        loading.kind !== 'component'
      ) {
        throw new Error('Expected component plan nodes.');
      }
      expect(primary.localizedProps.label).toEqual({
        'pt-BR': 'Continuar',
        'en-US': 'Continue',
        es: 'Continuar'
      });
      expect(secondary.localizedProps.label).toEqual({
        'pt-BR': 'Voltar',
        'en-US': 'Back',
        es: 'Volver'
      });
      expect(loading.localizedProps.ariaLabel).toEqual({
        'pt-BR': 'Validando dados',
        'en-US': 'Validating information',
        es: 'Validando datos'
      });
      [card, primary, secondary, loading].forEach((component) =>
        expect(component.attributes).toEqual({})
      );
      [primary, secondary].forEach((button) =>
        expect(button.component.events).toEqual([
          {
            event: 'tgrClick',
            reactProp: 'onTgrClick',
            bubbles: true,
            cancelable: true,
            composed: true
          }
        ])
      );
      const nodes = collectNodes(plan.root);
      expect(nodes).toHaveLength(10);
      expect(new Set(nodes.map((node) => node.id)).size).toBe(nodes.length);
      expect(new Set(nodes.map((node) => node.domId)).size).toBe(nodes.length);
      expect(plan.fingerprint).not.toBe('');
    });
    expect(Object.isFrozen(catalog)).toBe(true);
    expect(Object.isFrozen(catalog.entries)).toBe(true);
    expect(catalog.artifact).not.toBe(manifest.artifact);
  });

  it('returns an immutable empty catalog without inventing scenarios or runtimes', () => {
    const catalog = compileScenarioCatalog([], manifest);
    expect(catalog.entries).toEqual([]);
    expect(catalog.summary).toEqual({
      total: 0,
      ready: 0,
      blocked: 0,
      runtimes: {
        wc: { ready: 0, blocked: 0 },
        react: { ready: 0, blocked: 0 },
        angular: { ready: 0, blocked: 0 }
      }
    });
    expect(Object.isFrozen(catalog)).toBe(true);
  });

  it('keeps a missing artifact component blocked for every runtime with no partial plan', () => {
    const withoutLoading: KobaManifest = {
      ...manifest,
      components: manifest.components.filter(
        (component) => component.key !== 'loading'
      )
    };
    const catalog = compileScenarioCatalog(
      KOBA_SCENARIO_DEFINITIONS,
      withoutLoading
    );
    expect(catalog.summary).toMatchObject({ ready: 0, blocked: 1 });
    const entry = catalog.entries[0];
    expect(entry.runtimeCoverage).toMatchObject({
      status: 'blocked',
      ready: 0,
      blocked: 3
    });
    (['wc', 'react', 'angular'] as const).forEach((runtime) => {
      const result = entry.runtimes[runtime];
      expect(result.status).toBe('blocked');
      expect(result).not.toHaveProperty('plan');
      if (result.status === 'blocked') {
        expect(result.diagnostics).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              code: 'UNKNOWN_COMPONENT',
              componentKey: 'loading'
            })
          ])
        );
      }
    });
  });

  it('rejects duplicate Koba-owned keys before compiling any runtime', () => {
    expect(() =>
      compileScenarioCatalog(
        [CARD_ACTION_SMOKE_DEFINITION, CARD_ACTION_SMOKE_DEFINITION],
        manifest
      )
    ).toThrow('Duplicate Koba scenario key "card-action-smoke".');
  });

  it('loads only after a normalized manifest fetch and reports unavailable transport', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(manifest), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      })
    );
    const loaded = await loadKobaScenarioCatalog();
    expect(loaded.status).toBe('loaded');
    if (loaded.status === 'loaded') {
      expect(loaded.catalog.summary).toMatchObject({ total: 1, ready: 1 });
    }
    expect(fetch).toHaveBeenCalledWith('/koba-manifest.json', {
      cache: 'no-store'
    });

    resetManifestCacheForTests();
    vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 503 }));
    await expect(loadKobaScenarioCatalog()).resolves.toEqual({
      status: 'manifest-unavailable'
    });
  });
});
