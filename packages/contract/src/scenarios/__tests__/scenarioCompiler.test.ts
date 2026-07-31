import { describe, expect, it } from 'vitest';
import {
  canonicalScenarioJson,
  compileScenario,
  defaultEnvironmentState,
  fingerprintScenarioEnvironment,
  parseScenario,
  SCENARIO_COMPONENT_PROFILES,
  verifyScenarioExecutionRequest,
  withScenarioEnvironmentLocale,
  type NormalizedCatalogComponent,
  type ManifestArtifact,
  type ParsedScenarioDefinition,
  type RuntimeBinding,
  type ScenarioCompileResult,
  type ScenarioComponentProfiles,
  type ScenarioDiagnostic,
  type ScenarioLocalizedText,
  type ScenarioPlanNode,
  type ScenarioRenderPlan
} from '../..';
import {
  clearScenarioCompilerCacheForTests,
  compileScenarioWithProfiles
} from '../compiler';

const localized = (
  ptBr: string = 'Texto',
  enUs: string = 'Text',
  es: string = 'Texto'
): ScenarioLocalizedText => ({ 'pt-BR': ptBr, 'en-US': enUs, es });

const runtimeBindings = (
  tag: string,
  reactExport: string
): Readonly<Record<'wc' | 'react' | 'angular', RuntimeBinding>> => ({
  wc: {
    available: true,
    packageName: '@gol-smiles/tangerina-web-core',
    kind: 'custom-element',
    name: tag,
    selector: tag
  },
  react: {
    available: true,
    packageName: '@gol-smiles/tangerina-react',
    kind: 'named-export',
    name: reactExport
  },
  angular: {
    available: true,
    packageName: '@gol-smiles/tangerina-angular',
    kind: 'directive',
    name: reactExport,
    selector: tag,
    collectionExport: 'DIRECTIVES'
  }
});

const catalogComponent = (
  key: 'button' | 'button-icon' | 'card' | 'loading'
): NormalizedCatalogComponent => {
  const tag = `tgr-${key}`;
  const reactExport =
    key === 'button-icon'
      ? 'TgrButtonIcon'
      : `Tgr${key[0].toUpperCase()}${key.slice(1)}`;
  const common = {
    key,
    tag,
    reactExport,
    name: key,
    description: key,
    events:
      key === 'loading'
        ? []
        : [
            {
              event: 'tgrClick',
              reactProp: 'onTgrClick',
              bubbles: true
            }
          ],
    slots:
      key === 'card' || key === 'button-icon'
        ? [{ name: '', defaultContent: '' }]
        : [],
    status: 'ready' as const,
    category: 'Ações',
    routes: {
      wc: `/wc/${key}`,
      react: `/react/${key}`,
      angular: `/angular/${key}`,
      compare: `/compare/${key}`
    },
    runtimes: runtimeBindings(tag, reactExport),
    presets: []
  };

  if (key === 'button') {
    return {
      ...common,
      props: [
        {
          name: 'ariaLabel',
          kind: 'text',
          default: null,
          type: 'string | null'
        },
        { name: 'label', kind: 'text', default: 'Control default' },
        { name: 'disabled', kind: 'toggle', default: false },
        {
          name: 'variant',
          kind: 'select',
          default: 'primary',
          options: ['primary', 'secondary']
        }
      ],
      initialArgs: {
        ariaLabel: null,
        label: 'Initial label',
        disabled: true,
        variant: 'secondary'
      }
    };
  }
  if (key === 'button-icon') {
    return {
      ...common,
      props: [
        { name: 'label', kind: 'text', default: '' },
        { name: 'notification', kind: 'toggle', default: false },
        {
          name: 'notificationLabel',
          kind: 'text',
          default: 'Control notification'
        }
      ],
      initialArgs: {
        label: 'Initial icon label',
        notification: false,
        notificationLabel: 'Initial notification'
      }
    };
  }
  if (key === 'card') {
    return {
      ...common,
      props: [
        {
          name: 'ariaLabel',
          kind: 'text',
          default: null,
          type: 'string | null'
        },
        { name: 'clickable', kind: 'toggle', default: false },
        { name: 'href', kind: 'text', default: '' },
        {
          name: 'target',
          kind: 'select',
          default: '_blank',
          options: ['_self', '_blank']
        }
      ],
      initialArgs: {
        ariaLabel: null,
        clickable: false,
        href: '',
        target: '_self'
      }
    };
  }
  return {
    ...common,
    props: [
      {
        name: 'ariaLabel',
        kind: 'text',
        default: null,
        type: 'string | null'
      },
      { name: 'inverse', kind: 'toggle', default: false }
    ],
    initialArgs: { ariaLabel: '', inverse: false }
  };
};

const catalog = (): readonly NormalizedCatalogComponent[] => [
  catalogComponent('button'),
  catalogComponent('button-icon'),
  catalogComponent('card'),
  catalogComponent('loading')
];

const compileOptions = (id: string = 'artifact-a') => ({
  artifact: {
    kind: 'local',
    id,
    label: id,
    fingerprint: `sha256:${'a'.repeat(64)}`,
    packages: []
  } satisfies ManifestArtifact
});

const componentNode = (
  id: string,
  componentKey: string,
  options: Record<string, unknown> = {}
) => ({ kind: 'component', id, componentKey, ...options });

const parsedScenario = (
  children: readonly unknown[]
): ParsedScenarioDefinition => {
  const result = parseScenario({
    schemaVersion: 1,
    key: 'compiler-smoke',
    name: 'Compiler smoke',
    description: 'Compiler contract',
    category: 'Smoke',
    tags: ['compiler'],
    root: {
      kind: 'section',
      id: 'root',
      title: localized('Cenário', 'Scenario', 'Escenario'),
      description: localized('Descrição', 'Description', 'Descripción'),
      children
    }
  });
  if (result.status !== 'parsed') {
    throw new Error(
      `Invalid compiler fixture: ${JSON.stringify(result.diagnostics)}`
    );
  }
  return result.definition;
};

const expectReady = (result: ScenarioCompileResult): ScenarioRenderPlan => {
  expect(result.status).toBe('ready');
  if (result.status !== 'ready') {
    throw new Error(`Expected ready: ${JSON.stringify(result.diagnostics)}`);
  }
  return result.plan;
};

const expectBlocked = (
  result: ScenarioCompileResult,
  code: ScenarioDiagnostic['code']
): readonly ScenarioDiagnostic[] => {
  expect(result.status).toBe('blocked');
  if (result.status !== 'blocked') {
    throw new Error('Expected blocked compilation.');
  }
  expect(result.diagnostics).toEqual(
    expect.arrayContaining([expect.objectContaining({ code })])
  );
  return result.diagnostics;
};

const findPlanNode = (root: ScenarioPlanNode, id: string): ScenarioPlanNode => {
  if (root.id === id) {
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
    try {
      return findPlanNode(child, id);
    } catch {
      // Continue through the remaining branches.
    }
  }
  throw new Error(`Plan node ${id} was not found.`);
};

const buttonNode = (id: string = 'save-button') =>
  componentNode(id, 'button', {
    props: { disabled: false },
    localizedProps: {
      label: localized('Salvar', 'Save', 'Guardar')
    }
  });

describe('scenario compiler', () => {
  it('publishes the frozen normative foundation profiles', () => {
    expect(Object.keys(SCENARIO_COMPONENT_PROFILES)).toEqual([
      'button',
      'button-icon',
      'card',
      'loading'
    ]);
    expect(SCENARIO_COMPONENT_PROFILES.card.interactiveWhen).toMatchObject({
      kind: 'any'
    });
    expect(Object.isFrozen(SCENARIO_COMPONENT_PROFILES)).toBe(true);
    expect(Object.isFrozen(SCENARIO_COMPONENT_PROFILES.card.nameRule)).toBe(
      true
    );
  });

  it.each(['wc', 'react', 'angular'] as const)(
    'compiles one immutable native-ready %s plan with equivalent semantics',
    (runtime) => {
      const definition = parsedScenario([
        {
          kind: 'heading',
          id: 'summary',
          text: localized('Resumo', 'Summary', 'Resumen')
        },
        componentNode('card', 'card', {
          props: { target: '_blank' },
          slots: [
            {
              kind: 'slot',
              id: 'card-content',
              name: '',
              children: [buttonNode()]
            }
          ]
        })
      ]);
      const result = compileScenario(definition, catalog(), runtime);
      const plan = expectReady(result);
      const card = findPlanNode(plan.root, 'card');
      const button = findPlanNode(plan.root, 'save-button');

      expect(plan).toMatchObject({
        schemaVersion: 1,
        compilerVersion: 1,
        profileVersion: 1,
        scenarioKey: 'compiler-smoke',
        runtime,
        uniqueComponentCount: 2,
        componentInstanceCount: 2
      });
      expect(plan.root.headingLevel).toBe(3);
      expect(findPlanNode(plan.root, 'summary')).toMatchObject({
        kind: 'heading',
        headingLevel: 4
      });
      expect(card).toMatchObject({
        kind: 'component',
        domId: `koba-scenario--compiler-smoke--${runtime}--primary--card`,
        props: {
          clickable: false,
          href: '',
          target: '_blank'
        },
        localizedProps: {},
        attributes: {}
      });
      expect(button).toMatchObject({
        kind: 'component',
        props: { disabled: false, variant: 'secondary' },
        localizedProps: {
          label: { 'pt-BR': 'Salvar', 'en-US': 'Save', es: 'Guardar' }
        }
      });
      if (card.kind !== 'component' || button.kind !== 'component') {
        throw new Error('Expected component plan nodes.');
      }
      expect(card.component.binding.runtime).toBe(runtime);
      expect(button.component.events).toEqual([
        {
          event: 'tgrClick',
          reactProp: 'onTgrClick',
          bubbles: true,
          cancelable: false,
          composed: false
        }
      ]);
      expect(Object.hasOwn(card.attributes, 'aria-labelledby')).toBe(false);
      expect(Object.hasOwn(card.attributes, 'aria-describedby')).toBe(false);
      expect(Object.isFrozen(plan)).toBe(true);
      expect(Object.isFrozen(button.localizedProps.label)).toBe(true);
      expect(result.status === 'ready' && result.diagnostics).toBe(
        plan.warnings
      );

      const { fingerprint: _fingerprint, ...projection } = plan;
      expect(plan.fingerprint).toBe(canonicalScenarioJson(projection));
      expect(canonicalScenarioJson(JSON.parse(JSON.stringify(projection)))).toBe(
        plan.fingerprint
      );
      const environment = defaultEnvironmentState();
      expect(
        verifyScenarioExecutionRequest({
          sessionId: 'compiler-contract',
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
    }
  );

  it('blocks catalog props and duplicate events that execution would reject', () => {
    const unsafeCatalog = catalog().map((component) =>
      component.key === 'button'
        ? {
            ...component,
            props: [
              ...component.props,
              { name: 'outerHTML', kind: 'text' as const, default: '<p>x</p>' }
            ],
            events: [...component.events, ...component.events]
          }
        : component
    );
    const result = compileScenario(
      parsedScenario([buttonNode()]),
      unsafeCatalog,
      'wc'
    );
    expect(result.status).toBe('blocked');
    if (result.status === 'blocked') {
      expect(result.diagnostics.map((diagnostic) => diagnostic.code)).toEqual(
        expect.arrayContaining(['INVALID_PROP', 'INVALID_RUNTIME_BINDING'])
      );
    }
  });

  it('keeps escaped canonical fingerprint expansion executable within envelope headroom', () => {
    const escapedPayload = '\0'.repeat(400_000);
    const escapedCatalog = catalog().map((component) =>
      component.key === 'button'
        ? {
            ...component,
            props: [
              ...component.props,
              {
                name: 'payload',
                kind: 'text' as const,
                default: escapedPayload
              }
            ]
          }
        : component
    );
    const plan = expectReady(
      compileScenario(parsedScenario([buttonNode()]), escapedCatalog, 'wc')
    );
    expect(plan.fingerprint.length).toBeGreaterThan(2_000_000);
    const environment = defaultEnvironmentState();
    expect(
      verifyScenarioExecutionRequest({
        sessionId: 'escaped-fingerprint-contract',
        revision: 1,
        scenarioKey: plan.scenarioKey,
        runtime: plan.runtime,
        environmentFingerprint: fingerprintScenarioEnvironment(environment),
        planFingerprint: plan.fingerprint,
        plan,
        environment
      }).status
    ).toBe('verified');
  });

  it('applies control default, initialArgs and scenario override in exact order', () => {
    const plan = expectReady(
      compileScenario(
        parsedScenario([
          componentNode('button', 'button', {
            props: { disabled: false, variant: 'primary' },
            localizedProps: { label: localized() }
          })
        ]),
        catalog(),
        'wc'
      )
    );
    const button = findPlanNode(plan.root, 'button');
    expect(button.kind === 'component' && button.props).toEqual({
      disabled: false,
      variant: 'primary'
    });
  });

  it('preserves declared own __proto__ props without mutating plan prototypes', () => {
    const withRawProto = catalog().map((component) =>
      component.key === 'button'
        ? {
            ...component,
            props: [
              ...component.props,
              { name: '__proto__', kind: 'json' as const, default: null }
            ]
          }
        : component
    );
    const rawPlan = expectReady(
      compileScenario(
        parsedScenario([
          componentNode('button', 'button', {
            props: JSON.parse(
              '{"__proto__":{"safe":true},"disabled":false}'
            ) as Record<string, unknown>,
            localizedProps: { label: localized() }
          })
        ]),
        withRawProto,
        'wc'
      )
    );
    const rawButton = findPlanNode(rawPlan.root, 'button');
    if (rawButton.kind !== 'component') {
      throw new Error('Expected component plan node.');
    }
    expect(Object.hasOwn(rawButton.props, '__proto__')).toBe(true);
    expect(Object.getPrototypeOf(rawButton.props)).toBe(Object.prototype);
    expect(canonicalScenarioJson(rawButton.props)).toContain(
      '"__proto__":{"safe":true}'
    );

    const withLocalizedProto = withRawProto.map((component) =>
      component.key === 'button'
        ? {
            ...component,
            props: component.props.map((control) =>
              control.name === '__proto__'
                ? { ...control, kind: 'text' as const, default: '' }
                : control
            )
          }
        : component
    );
    const profiles = {
      ...SCENARIO_COMPONENT_PROFILES,
      button: {
        ...SCENARIO_COMPONENT_PROFILES.button,
        localizedPropNames: ['ariaLabel', 'label', '__proto__']
      }
    } as ScenarioComponentProfiles;
    const localizedPlan = expectReady(
      compileScenarioWithProfiles(
        parsedScenario([
          componentNode('button', 'button', {
            localizedProps: JSON.parse(
              '{"label":{"pt-BR":"Texto","en-US":"Text","es":"Texto"},"__proto__":{"pt-BR":"Seguro","en-US":"Safe","es":"Seguro"}}'
            ) as Record<string, unknown>
          })
        ]),
        withLocalizedProto,
        'wc',
        profiles
      )
    );
    const localizedButton = findPlanNode(localizedPlan.root, 'button');
    if (localizedButton.kind !== 'component') {
      throw new Error('Expected component plan node.');
    }
    expect(Object.hasOwn(localizedButton.localizedProps, '__proto__')).toBe(
      true
    );
    expect(Object.getPrototypeOf(localizedButton.localizedProps)).toBe(
      Object.prototype
    );
  });

  it('blocks missing names, raw localized props and conditional notification text', () => {
    expectBlocked(
      compileScenario(
        parsedScenario([componentNode('button', 'button')]),
        catalog(),
        'wc'
      ),
      'ACCESSIBLE_NAME'
    );
    expectBlocked(
      compileScenario(
        parsedScenario([
          componentNode('button', 'button', { props: { label: 'Raw label' } })
        ]),
        catalog(),
        'wc'
      ),
      'INVALID_PROP'
    );
    expectBlocked(
      compileScenario(
        parsedScenario([
          componentNode('icon', 'button-icon', {
            props: { notification: true },
            localizedProps: { label: localized('Menu', 'Menu', 'Menú') }
          })
        ]),
        catalog(),
        'wc'
      ),
      'INVALID_PROP'
    );
  });

  it('does not fall through a present whitespace name to lower precedence', () => {
    const rawNameProfile: ScenarioComponentProfiles = {
      ...SCENARIO_COMPONENT_PROFILES,
      button: {
        ...SCENARIO_COMPONENT_PROFILES.button,
        localizedPropNames: []
      }
    };
    expectBlocked(
      compileScenarioWithProfiles(
        parsedScenario([
          componentNode('button', 'button', {
            props: { ariaLabel: '   ', label: 'Valid fallback' }
          })
        ]),
        catalog(),
        'wc',
        rawNameProfile
      ),
      'ACCESSIBLE_NAME'
    );
  });

  it('blocks interactive descendants only while the owning card is active', () => {
    const scenario = (clickable: boolean) =>
      parsedScenario([
        componentNode('card', 'card', {
          props: { clickable },
          ...(clickable
            ? { localizedProps: { ariaLabel: localized('Abrir', 'Open', 'Abrir') } }
            : {}),
          slots: [
            {
              kind: 'slot',
              id: 'card-slot',
              name: '',
              children: [buttonNode()]
            }
          ]
        })
      ]);

    expect(
      expectReady(compileScenario(scenario(false), catalog(), 'wc'))
    ).toBeDefined();
    expectBlocked(
      compileScenario(scenario(true), catalog(), 'wc'),
      'INTERACTIVE_DESCENDANT'
    );
  });

  it('enforces unknown, required, kind, option and slot contracts', () => {
    const requiredCatalog = catalog().map((component) =>
      component.key === 'button'
        ? {
            ...component,
            props: component.props.map((control) =>
              control.name === 'disabled'
                ? { ...control, required: true, default: undefined }
                : control
            ),
            initialArgs: { variant: 'secondary' }
          }
        : component
    ) as readonly NormalizedCatalogComponent[];
    const invalid = parsedScenario([
      componentNode('button', 'button', {
        props: { variant: 'ghost', unknown: true },
        localizedProps: { label: localized() },
        slots: [
          {
            kind: 'slot',
            id: 'unknown-slot',
            name: 'support',
            children: [
              {
                kind: 'text',
                id: 'slot-text',
                as: 'span',
                text: localized()
              }
            ]
          }
        ]
      })
    ]);
    const diagnostics = expectBlocked(
      compileScenario(invalid, requiredCatalog, 'wc'),
      'UNKNOWN_PROP'
    );
    expect(diagnostics.map((item) => item.code)).toEqual(
      expect.arrayContaining(['INVALID_PROP', 'UNKNOWN_SLOT'])
    );

    expectBlocked(
      compileScenario(
        parsedScenario([
          componentNode('loading', 'loading', {
            props: { inverse: 'yes' },
            localizedProps: { ariaLabel: localized('Carregando', 'Loading', 'Cargando') }
          })
        ]),
        catalog(),
        'wc'
      ),
      'INVALID_PROP'
    );
  });

  it.each([
    'javascript:alert(1)',
    'data:text/html,no',
    'blob:https://example.com/id',
    'file:///tmp/no',
    '//example.com/path',
    '/\\evil.example/path',
    '\\/evil.example/path',
    'https://example.com/has space'
  ])('blocks unsafe explicit URL %s', (href) => {
    expectBlocked(
      compileScenario(
        parsedScenario([
          componentNode('card', 'card', {
            props: { href },
            localizedProps: { ariaLabel: localized('Abrir', 'Open', 'Abrir') }
          })
        ]),
        catalog(),
        'wc'
      ),
      'UNSAFE_URL'
    );
  });

  it.each([
    '/relative/path',
    './relative',
    '../relative',
    '#fragment',
    'https://example.com/path',
    'mailto:qa@example.com',
    'tel:+5511999999999'
  ])('accepts safe explicit URL %s', (href) => {
    expectReady(
      compileScenario(
        parsedScenario([
          componentNode('card', 'card', {
            props: { href },
            localizedProps: { ariaLabel: localized('Abrir', 'Open', 'Abrir') }
          })
        ]),
        catalog(),
        'wc'
      )
    );
  });

  it('separates managed locale from the plan and delegates runtime projection', () => {
    const withLocale = catalog().map((component) =>
      component.key === 'button'
        ? {
            ...component,
            props: [
              ...component.props,
              {
                name: 'locale',
                kind: 'text' as const,
                default: 'pt-BR',
                type: 'string'
              }
            ],
            initialArgs: { ...component.initialArgs, locale: 'en-US' }
          }
        : component
    );
    const definition = parsedScenario([buttonNode()]);
    const plan = expectReady(compileScenario(definition, withLocale, 'wc'));
    const button = findPlanNode(plan.root, 'save-button');
    if (button.kind !== 'component') {
      throw new Error('Expected component plan node.');
    }
    expect(button.props).not.toHaveProperty('locale');
    expect(button.component.localeBinding).toBe('string-code');
    expect(
      withScenarioEnvironmentLocale(
        button.component.localeBinding,
        button.props,
        'es'
      )
    ).toMatchObject({ locale: 'es' });

    const overridden = parsedScenario([
      componentNode('button', 'button', {
        props: { locale: 'es' },
        localizedProps: { label: localized() }
      })
    ]);
    expectBlocked(
      compileScenario(overridden, withLocale, 'wc'),
      'MANAGED_LOCALE_PROP'
    );

    const profiles: ScenarioComponentProfiles = {
      ...SCENARIO_COMPONENT_PROFILES,
      button: {
        ...SCENARIO_COMPONENT_PROFILES.button,
        localizedPropNames: ['ariaLabel', 'label', 'locale']
      }
    };
    expectBlocked(
      compileScenarioWithProfiles(
        parsedScenario([
          componentNode('button', 'button', {
            localizedProps: {
              label: localized(),
              locale: localized('pt-BR', 'en-US', 'es')
            }
          })
        ]),
        withLocale,
        'wc',
        profiles
      ),
      'MANAGED_LOCALE_PROP'
    );
  });

  it('validates every locale when a future profile localizes a URL prop', () => {
    const profiles: ScenarioComponentProfiles = {
      ...SCENARIO_COMPONENT_PROFILES,
      card: {
        ...SCENARIO_COMPONENT_PROFILES.card,
        localizedPropNames: ['ariaLabel', 'href']
      }
    };
    expectBlocked(
      compileScenarioWithProfiles(
        parsedScenario([
          componentNode('card', 'card', {
            localizedProps: {
              ariaLabel: localized('Abrir', 'Open', 'Abrir'),
              href: localized(
                'javascript:alert(1)',
                'https://example.com',
                '/seguro'
              )
            }
          })
        ]),
        catalog(),
        'wc',
        profiles
      ),
      'UNSAFE_URL'
    );
  });

  it('resolves authorized IDREFs and blocks raw or non-textual targets', () => {
    const relationshipProfile: ScenarioComponentProfiles = {
      ...SCENARIO_COMPONENT_PROFILES,
      button: {
        ...SCENARIO_COMPONENT_PROFILES.button,
        nameRule: {
          kind: 'required',
          namePropsByPrecedence: ['label'],
          labelledBySatisfiesName: true
        },
        allowedRelationships: ['labelledBy', 'describedBy']
      }
    };
    const definition = parsedScenario([
      {
        kind: 'text',
        id: 'details',
        as: 'p',
        text: localized('Detalhes', 'Details', 'Detalles')
      },
      componentNode('button', 'button', {
        relationships: {
          labelledBy: ['root'],
          describedBy: ['root', 'details']
        }
      })
    ]);
    const plan = expectReady(
      compileScenarioWithProfiles(definition, catalog(), 'react', relationshipProfile)
    );
    const button = findPlanNode(plan.root, 'button');
    expect(button.kind === 'component' && button.attributes).toEqual({
      'aria-labelledby':
        'koba-scenario--compiler-smoke--react--primary--root--title',
      'aria-describedby':
        'koba-scenario--compiler-smoke--react--primary--root--description koba-scenario--compiler-smoke--react--primary--details'
    });

    const idRefCatalog = catalog().map((component) =>
      component.key === 'button'
        ? {
            ...component,
            props: [
              ...component.props,
              {
                name: 'ariaLabelledby',
                attribute: 'aria-labelledby',
                kind: 'text' as const,
                default: ''
              }
            ]
          }
        : component
    );
    expectBlocked(
      compileScenario(
        parsedScenario([
          componentNode('button', 'button', {
            props: { ariaLabelledby: 'root' },
            localizedProps: { label: localized() }
          })
        ]),
        idRefCatalog,
        'wc'
      ),
      'INVALID_IDREF'
    );

    expectBlocked(
      compileScenario(
        parsedScenario([
          componentNode('button', 'button', {
            props: { id: 'raw-id' },
            localizedProps: { label: localized() }
          })
        ]),
        catalog(),
        'wc'
      ),
      'INVALID_IDREF'
    );

    expectBlocked(
      compileScenario(
        parsedScenario([
          {
            kind: 'text',
            id: 'label-copy',
            as: 'p',
            text: localized()
          },
          componentNode('button', 'button', {
            localizedProps: { label: localized() },
            relationships: { labelledBy: ['label-copy'] }
          })
        ]),
        catalog(),
        'wc'
      ),
      'INVALID_IDREF'
    );

    const nonTextualTarget = parsedScenario([
      componentNode('card', 'card'),
      componentNode('button', 'button', {
        relationships: { describedBy: ['card'] }
      })
    ]);
    expectBlocked(
      compileScenarioWithProfiles(
        nonTextualTarget,
        catalog(),
        'wc',
        relationshipProfile
      ),
      'INVALID_IDREF'
    );

    const missingTarget = parsedScenario([
      componentNode('button', 'button', {
        relationships: { labelledBy: ['missing-copy'] }
      })
    ]);
    expectBlocked(
      compileScenarioWithProfiles(
        missingTarget,
        catalog(),
        'wc',
        relationshipProfile
      ),
      'INVALID_IDREF'
    );

    const sectionWithoutDescription = parsedScenario([
      {
        kind: 'section',
        id: 'summary-section',
        title: localized(),
        children: [
          { kind: 'text', id: 'summary-copy', as: 'p', text: localized() }
        ]
      },
      componentNode('button', 'button', {
        localizedProps: { label: localized() },
        relationships: { describedBy: ['summary-section'] }
      })
    ]);
    expectBlocked(
      compileScenarioWithProfiles(
        sectionWithoutDescription,
        catalog(),
        'wc',
        relationshipProfile
      ),
      'INVALID_IDREF'
    );
  });

  it.each([
    [
      'ControlSpec default through attribute alias',
      {
        control: {
          name: 'reference',
          attribute: 'aria-controls',
          kind: 'text' as const,
          default: 'root'
        },
        initialArg: undefined
      }
    ],
    [
      'initialArgs through attribute alias',
      {
        control: {
          name: 'reference',
          attribute: 'aria-controls',
          kind: 'text' as const,
          default: ''
        },
        initialArg: 'root'
      }
    ],
    [
      'ControlSpec default through prop-name alias',
      {
        control: {
          name: 'htmlFor',
          kind: 'text' as const,
          default: 'root'
        },
        initialArg: undefined
      }
    ],
    [
      'ARIA error message camel alias',
      {
        control: {
          name: 'ariaErrorMessage',
          kind: 'text' as const,
          default: 'error-copy'
        },
        initialArg: undefined
      }
    ],
    [
      'ARIA flow-to hyphenated attribute alias',
      {
        control: {
          name: 'flowTarget',
          attribute: 'aria-flowto',
          kind: 'text' as const,
          default: 'next-node'
        },
        initialArg: undefined
      }
    ],
    [
      'ARIA flow-to underscored prop alias',
      {
        control: {
          name: 'aria_flowto',
          kind: 'text' as const,
          default: '',
        },
        initialArg: 'next-node'
      }
    ]
  ])('blocks IDREF from effective layer: %s', (_label, fixture) => {
    const idRefCatalog = catalog().map((component) =>
      component.key === 'button'
        ? {
            ...component,
            props: [...component.props, fixture.control],
            initialArgs: {
              ...component.initialArgs,
              ...(fixture.initialArg === undefined
                ? {}
                : { [fixture.control.name]: fixture.initialArg })
            }
          }
        : component
    );
    expectBlocked(
      compileScenario(parsedScenario([buttonNode()]), idRefCatalog, 'wc'),
      'INVALID_IDREF'
    );
  });

  it('does not let inherited profile properties stand in for an own profile', () => {
    const base = catalogComponent('button');
    const constructorComponent: NormalizedCatalogComponent = {
      ...base,
      key: 'constructor',
      tag: 'tgr-constructor',
      reactExport: 'TgrConstructor',
      runtimes: runtimeBindings('tgr-constructor', 'TgrConstructor')
    };
    expectBlocked(
      compileScenario(
        parsedScenario([
          componentNode('constructor-node', 'constructor', {
            localizedProps: { label: localized() }
          })
        ]),
        [constructorComponent],
        'wc'
      ),
      'MISSING_PROFILE'
    );
  });

  it('treats an absent constructor prop as absent in conditions and URL checks', () => {
    const constructorCatalog = catalog().map((component) =>
      component.key === 'card'
        ? {
            ...component,
            props: [
              ...component.props,
              { name: 'constructor', kind: 'text' as const, default: undefined }
            ]
          }
        : component
    );
    const condition = { kind: 'truthy', prop: 'constructor' } as const;
    const profiles: ScenarioComponentProfiles = {
      ...SCENARIO_COMPONENT_PROFILES,
      card: {
        ...SCENARIO_COMPONENT_PROFILES.card,
        interactiveWhen: condition,
        nameRule: {
          kind: 'conditional',
          when: condition,
          namePropsByPrecedence: ['ariaLabel'],
          labelledBySatisfiesName: false
        },
        urlPropNames: ['constructor'],
        forbidInteractiveDescendantsWhen: condition
      }
    };
    const plan = expectReady(
      compileScenarioWithProfiles(
        parsedScenario([componentNode('card', 'card')]),
        constructorCatalog,
        'wc',
        profiles
      )
    );
    const card = findPlanNode(plan.root, 'card');
    if (card.kind !== 'component') {
      throw new Error('Expected component plan node.');
    }
    expect(Object.hasOwn(card.props, 'constructor')).toBe(false);
  });

  it('blocks missing and stale profiles before producing a plan', () => {
    const unknownProfile = parsedScenario([
      componentNode('unknown-component', 'unknown')
    ]);
    expectBlocked(
      compileScenario(unknownProfile, catalog(), 'wc'),
      'UNKNOWN_COMPONENT'
    );

    const staleCatalog = catalog().map((component) =>
      component.key === 'button'
        ? {
            ...component,
            props: component.props.filter((control) => control.name !== 'label')
          }
        : component
    );
    expectBlocked(
      compileScenario(parsedScenario([buttonNode()]), staleCatalog, 'wc'),
      'INVALID_PROFILE'
    );

    const missingProfiles: ScenarioComponentProfiles = {
      card: SCENARIO_COMPONENT_PROFILES.card
    };
    expectBlocked(
      compileScenarioWithProfiles(
        parsedScenario([buttonNode()]),
        catalog(),
        'wc',
        missingProfiles
      ),
      'MISSING_PROFILE'
    );
  });

  it.each([
    [
      'record identity',
      {
        ...SCENARIO_COMPONENT_PROFILES.button,
        componentKey: 'card'
      }
    ],
    [
      'name prop',
      {
        ...SCENARIO_COMPONENT_PROFILES.button,
        nameRule: {
          kind: 'required',
          namePropsByPrecedence: ['missing'],
          labelledBySatisfiesName: false
        }
      }
    ],
    [
      'localized prop',
      {
        ...SCENARIO_COMPONENT_PROFILES.button,
        localizedPropNames: ['ariaLabel', 'label', 'missing']
      }
    ],
    [
      'URL prop kind',
      {
        ...SCENARIO_COMPONENT_PROFILES.button,
        urlPropNames: ['disabled']
      }
    ],
    [
      'required localized membership',
      {
        ...SCENARIO_COMPONENT_PROFILES.button,
        localizedPropNames: ['ariaLabel'],
        requiredLocalizedProps: [
          {
            prop: 'label',
            when: { kind: 'truthy', prop: 'disabled' }
          }
        ]
      }
    ],
    [
      'condition prop',
      {
        ...SCENARIO_COMPONENT_PROFILES.button,
        interactiveWhen: { kind: 'truthy', prop: 'missing' }
      }
    ],
    [
      'non-empty condition kind',
      {
        ...SCENARIO_COMPONENT_PROFILES.button,
        interactiveWhen: { kind: 'non-empty', prop: 'disabled' }
      }
    ]
  ])('blocks a stale profile reference: %s', (_label, buttonProfile) => {
    const profiles = {
      ...SCENARIO_COMPONENT_PROFILES,
      button: buttonProfile
    } as unknown as ScenarioComponentProfiles;
    expectBlocked(
      compileScenarioWithProfiles(
        parsedScenario([buttonNode()]),
        catalog(),
        'wc',
        profiles
      ),
      'INVALID_PROFILE'
    );
  });

  it.each([
    ['unavailable', { available: false }],
    ['wrong package', { packageName: '@gol-smiles/tangerina-react' }],
    ['wrong kind', { kind: 'named-export' }],
    ['empty name', { name: '' }],
    ['wrong selector', { selector: 'tgr-other' }]
  ])('blocks %s WC runtime binding', (_label, override) => {
    const invalidCatalog = catalog().map((component) =>
      component.key === 'button'
        ? {
            ...component,
            runtimes: {
              ...component.runtimes,
              wc: { ...component.runtimes.wc, ...override } as RuntimeBinding
            }
          }
        : component
    );
    expectBlocked(
      compileScenario(parsedScenario([buttonNode()]), invalidCatalog, 'wc'),
      override.available === false
        ? 'UNAVAILABLE_RUNTIME'
        : 'INVALID_RUNTIME_BINDING'
    );
  });

  it.each(['wc', 'react', 'angular'] as const)(
    'blocks a non-Custom-Element tag before producing a %s ready plan',
    (runtime) => {
      const invalidCatalog = catalog().map((component) =>
        component.key === 'button'
          ? {
              ...component,
              tag: 'button',
              runtimes: runtimeBindings('button', component.reactExport)
            }
          : component
      );
      expectBlocked(
        compileScenario(parsedScenario([buttonNode()]), invalidCatalog, runtime),
        'INVALID_RUNTIME_BINDING'
      );
    }
  );

  it.each([
    ['react', { packageName: '@gol-smiles/tangerina-web-core' }],
    ['react', { kind: 'custom-element' }],
    ['react', { name: '' }],
    ['react', { selector: 'tgr-button' }],
    ['angular', { packageName: '@gol-smiles/tangerina-react' }],
    ['angular', { kind: 'named-export' }],
    ['angular', { name: 'WrongDirective' }],
    ['angular', { selector: 'tgr-other' }],
    ['angular', { collectionExport: '' }]
  ] as const)(
    'blocks incompatible %s binding projection %j',
    (runtime, override) => {
      const invalidCatalog = catalog().map((component) =>
        component.key === 'button'
          ? {
              ...component,
              runtimes: {
                ...component.runtimes,
                [runtime]: {
                  ...component.runtimes[runtime],
                  ...override
                } as RuntimeBinding
              }
            }
          : component
      );
      expectBlocked(
        compileScenario(parsedScenario([buttonNode()]), invalidCatalog, runtime),
        'INVALID_RUNTIME_BINDING'
      );
    }
  );

  it.each(['wc', 'react', 'angular'] as const)(
    'rejects mutually matching but empty %s catalog and binding metadata',
    (runtime) => {
      const invalidCatalog = catalog().map((component) => {
        if (component.key !== 'button') {
          return component;
        }
        const empty = '   ';
        const binding = component.runtimes[runtime];
        return {
          ...component,
          ...(runtime === 'wc' || runtime === 'angular'
            ? { tag: empty }
            : {}),
          ...(runtime === 'react' || runtime === 'angular'
            ? { reactExport: empty }
            : {}),
          runtimes: {
            ...component.runtimes,
            [runtime]: {
              ...binding,
              name: empty,
              ...(runtime === 'wc' || runtime === 'angular'
                ? { selector: empty }
                : {}),
              ...(runtime === 'angular' ? { collectionExport: empty } : {})
            } as RuntimeBinding
          }
        };
      });
      expectBlocked(
        compileScenario(parsedScenario([buttonNode()]), invalidCatalog, runtime),
        'INVALID_RUNTIME_BINDING'
      );
    }
  );

  it('derives headings, blocks overflow and validates unknown slots', () => {
    const overflow = parsedScenario([
      {
        kind: 'section',
        id: 'section-four',
        title: localized(),
        children: [
          {
            kind: 'section',
            id: 'section-five',
            title: localized(),
            children: [
              {
                kind: 'section',
                id: 'section-six',
                title: localized(),
                children: [
                  {
                    kind: 'heading',
                    id: 'heading-seven',
                    text: localized()
                  }
                ]
              }
            ]
          }
        ]
      }
    ]);
    expectBlocked(compileScenario(overflow, catalog(), 'wc'), 'HEADING_OVERFLOW');

    const unknownSlot = parsedScenario([
      componentNode('card', 'card', {
        slots: [
          {
            kind: 'slot',
            id: 'support-slot',
            name: 'support',
            children: [
              { kind: 'text', id: 'support-copy', as: 'p', text: localized() }
            ]
          }
        ]
      })
    ]);
    expectBlocked(compileScenario(unknownSlot, catalog(), 'wc'), 'UNKNOWN_SLOT');
  });

  it('compiles one parsed source across runtimes and guards physical ID collisions', () => {
    const definition = parsedScenario([buttonNode()]);
    const plans = (['wc', 'react', 'angular'] as const).map((runtime) =>
      expectReady(compileScenario(definition, catalog(), runtime))
    );
    plans.forEach((plan) => {
      const button = findPlanNode(plan.root, 'save-button');
      expect(button.kind === 'component' && button.props).toEqual({
        disabled: false,
        variant: 'secondary'
      });
      expect(
        button.kind === 'component' && button.localizedProps.label
      ).toEqual(localized('Salvar', 'Save', 'Guardar'));
    });
    expect(new Set(plans.map((plan) => plan.fingerprint)).size).toBe(3);

    const first = definition.root.children[0];
    const forged = {
      ...definition,
      root: {
        ...definition.root,
        children: [first, { ...first, id: first.id }]
      }
    } as ParsedScenarioDefinition;
    expectBlocked(
      compileScenario(forged, catalog(), 'wc'),
      'PHYSICAL_ID_COLLISION'
    );
  });

  it('keeps cache identity only for the complete compiler tuple', () => {
    clearScenarioCompilerCacheForTests();
    const definition = parsedScenario([buttonNode()]);
    const sourceCatalog = catalog();
    const options = compileOptions();
    const first = compileScenario(definition, sourceCatalog, 'wc', options);
    const repeated = compileScenario(definition, sourceCatalog, 'wc', options);
    const react = compileScenario(definition, sourceCatalog, 'react', options);
    const changedManifest = sourceCatalog.map((component) =>
      component.key === 'button'
        ? { ...component, description: 'Changed relevant projection' }
        : component
    );
    const changed = compileScenario(definition, changedManifest, 'wc', options);
    const changedDefinition = compileScenario(
      parsedScenario([buttonNode('other-button')]),
      sourceCatalog,
      'wc',
      options
    );
    const changedProfiles: ScenarioComponentProfiles = {
      ...SCENARIO_COMPONENT_PROFILES,
      button: {
        ...SCENARIO_COMPONENT_PROFILES.button,
        allowedRelationships: ['describedBy']
      }
    };
    const changedProfile = compileScenarioWithProfiles(
      definition,
      sourceCatalog,
      'wc',
      changedProfiles,
      options
    );
    const changedArtifact = compileScenario(
      definition,
      sourceCatalog,
      'wc',
      compileOptions('artifact-b')
    );
    const uncached = compileScenario(definition, sourceCatalog, 'wc');
    const uncachedAgain = compileScenario(definition, sourceCatalog, 'wc');

    expect(repeated).toBe(first);
    expect(react).not.toBe(first);
    expect(changed).not.toBe(first);
    expect(changedDefinition).not.toBe(first);
    expect(changedProfile).not.toBe(first);
    expect(changedArtifact).not.toBe(first);
    expect(uncachedAgain).not.toBe(uncached);
    expect(expectReady(react).fingerprint).not.toBe(
      expectReady(first).fingerprint
    );
  });

  it('keeps parsed input and every ready-plan branch immutable', () => {
    const source = {
      schemaVersion: 1,
      key: 'compiler-smoke',
      name: 'Compiler smoke',
      description: 'Compiler contract',
      category: 'Smoke',
      tags: ['compiler'],
      root: {
        kind: 'section',
        id: 'root',
        title: localized(),
        children: [buttonNode()]
      }
    };
    const parsed = parseScenario(source);
    if (parsed.status !== 'parsed') {
      throw new Error('Expected parsed scenario.');
    }
    const sourceCatalog = catalog();
    const options = compileOptions();
    const before = expectReady(
      compileScenario(parsed.definition, sourceCatalog, 'wc', options)
    );
    source.name = 'Mutated source';
    source.root.children = [];
    expect(() => {
      (
        parsed.definition.root.children[0] as unknown as {
          componentKey: string;
        }
      ).componentKey = 'card';
    }).toThrow(TypeError);
    const after = expectReady(
      compileScenario(parsed.definition, sourceCatalog, 'wc', options)
    );
    expect(after).toBe(before);
    expect(after.fingerprint).toBe(before.fingerprint);

    const assertFrozen = (value: unknown): void => {
      if (typeof value !== 'object' || value === null) {
        return;
      }
      expect(Object.isFrozen(value)).toBe(true);
      Object.values(value).forEach(assertFrozen);
    };
    assertFrozen(after);
    expect(JSON.stringify(after)).not.toContain('undefined');
  });
});
