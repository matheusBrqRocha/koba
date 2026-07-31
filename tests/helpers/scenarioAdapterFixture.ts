import {
  compileScenario,
  defaultEnvironmentState,
  fingerprintScenarioEnvironment,
  fingerprintScenarioRenderPlan,
  verifyScenarioExecutionRequest,
  type EnvironmentState,
  type KobaManifest,
  type KobaRuntime,
  type ScenarioExecutionRequestDetail,
  type ScenarioLocalizedText,
  type ScenarioPlanNode,
  type ScenarioRenderPlan
} from '../../packages/contract/src';
import manifestJson from '../../packages/root-config/public/koba-manifest.json';
import { CARD_ACTION_SMOKE_DEFINITION } from '../../packages/root-config/src/scenarios/definitions/cardActionSmoke';

const manifest = manifestJson as KobaManifest;
const plans = new Map<KobaRuntime, ScenarioRenderPlan>();

const planFor = (runtime: KobaRuntime): ScenarioRenderPlan => {
  const cached = plans.get(runtime);
  if (cached) {
    return cached;
  }
  const result = compileScenario(
    CARD_ACTION_SMOKE_DEFINITION,
    manifest.components,
    runtime,
    { artifact: manifest.artifact }
  );
  if (result.status !== 'ready') {
    throw new Error(
      `Expected ${runtime} smoke plan: ${JSON.stringify(result.diagnostics)}`
    );
  }
  plans.set(runtime, result.plan);
  return result.plan;
};

export const createScenarioAdapterRequest = (
  runtime: KobaRuntime,
  revision: number,
  locale: EnvironmentState['locale'],
  sessionId = `adapter-${runtime}-session`,
  environmentOverride: Partial<
    Pick<EnvironmentState, 'brand' | 'theme' | 'viewport' | 'grid' | 'runtimes'>
  > = {}
): ScenarioExecutionRequestDetail => {
  const plan = planFor(runtime);
  const environment: EnvironmentState = {
    ...defaultEnvironmentState(),
    locale,
    ...environmentOverride
  };
  return {
    sessionId,
    revision,
    scenarioKey: plan.scenarioKey,
    runtime,
    environmentFingerprint: fingerprintScenarioEnvironment(environment),
    planFingerprint: plan.fingerprint,
    plan,
    environment
  };
};

const findPlanNode = (
  root: ScenarioPlanNode,
  nodeId: string
): ScenarioPlanNode | null => {
  if (root.id === nodeId) {
    return root;
  }
  const children =
    root.kind === 'section' ||
    root.kind === 'stack' ||
    root.kind === 'row' ||
    root.kind === 'grid'
      ? root.children
      : root.kind === 'component'
        ? root.slots.flatMap((slot) => slot.children)
        : [];
  for (const child of children) {
    const found = findPlanNode(child, nodeId);
    if (found) {
      return found;
    }
  }
  return null;
};

const semanticFixtureText: ScenarioLocalizedText = {
  'pt-BR': 'Ações complementares',
  'en-US': 'Supporting actions',
  es: 'Acciones complementarias'
};

export const createScenarioAdapterSemanticRequest = (
  runtime: KobaRuntime,
  revision = 1
): ScenarioExecutionRequestDetail => {
  const request = JSON.parse(
    JSON.stringify(createScenarioAdapterRequest(runtime, revision, 'pt-BR'))
  ) as ScenarioExecutionRequestDetail;
  const card = findPlanNode(request.plan.root, 'review-card');
  const heading = findPlanNode(request.plan.root, 'review-heading');
  const copy = findPlanNode(request.plan.root, 'review-copy');
  if (
    card?.kind !== 'component' ||
    heading?.kind !== 'heading' ||
    copy?.kind !== 'text'
  ) {
    throw new Error('Missing semantic adapter fixture nodes.');
  }

  Object.assign(card, {
    attributes: {
      'aria-labelledby': heading.domId,
      'aria-describedby': copy.domId
    },
    slots: [
      ...card.slots.map((slot) => ({
        ...slot,
        children: [
          ...slot.children,
          {
            kind: 'text' as const,
            id: 'review-card-default-copy',
            domId: `${card.domId}--default-copy`,
            as: 'small' as const,
            text: semanticFixtureText
          }
        ]
      })),
      {
        kind: 'slot' as const,
        id: 'review-card-supporting-slot',
        name: 'supporting',
        children: [
          {
            kind: 'text' as const,
            id: 'review-card-supporting-copy',
            domId: `${card.domId}--supporting-copy`,
            as: 'small' as const,
            text: semanticFixtureText
          },
          {
            kind: 'text' as const,
            id: 'review-card-supporting-note',
            domId: `${card.domId}--supporting-note`,
            as: 'small' as const,
            text: semanticFixtureText
          }
        ]
      }
    ]
  });
  Object.assign(request.plan, {
    fingerprint: fingerprintScenarioRenderPlan(request.plan)
  });
  Object.assign(request, {
    planFingerprint: request.plan.fingerprint
  });

  const verification = verifyScenarioExecutionRequest(request);
  if (verification.status !== 'verified') {
    throw new Error('Expected verified semantic adapter fixture.');
  }
  return verification.request;
};

export const emulateEmbeddedDocumentWithoutFocus = (
  ownerDocument: Document
): (() => void) => {
  const view = ownerDocument.defaultView;
  if (!view) {
    throw new TypeError('Expected a document with an owning window.');
  }
  const frameDescriptor = Object.getOwnPropertyDescriptor(view, 'frameElement');
  const focusDescriptor = Object.getOwnPropertyDescriptor(
    ownerDocument,
    'hasFocus'
  );
  Object.defineProperty(view, 'frameElement', {
    configurable: true,
    value: ownerDocument.createElement('iframe')
  });
  Object.defineProperty(ownerDocument, 'hasFocus', {
    configurable: true,
    value: () => false
  });
  return () => {
    if (frameDescriptor) {
      Object.defineProperty(view, 'frameElement', frameDescriptor);
    } else {
      Reflect.deleteProperty(view, 'frameElement');
    }
    if (focusDescriptor) {
      Object.defineProperty(ownerDocument, 'hasFocus', focusDescriptor);
    } else {
      Reflect.deleteProperty(ownerDocument, 'hasFocus');
    }
  };
};
