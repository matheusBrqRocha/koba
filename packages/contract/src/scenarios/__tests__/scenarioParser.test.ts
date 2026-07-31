import { describe, expect, it } from 'vitest';
import {
  canonicalScenarioJson,
  parseScenario,
  SCENARIO_V1_LOCALES,
  sortScenarioDiagnostics,
  type ParsedScenarioDefinition,
  type ScenarioDiagnostic,
  type ScenarioLocalizedText
} from '..';

const localized = (
  ptBr: string = 'Texto',
  enUs: string = 'Text',
  es: string = 'Texto'
): ScenarioLocalizedText => ({
  'pt-BR': ptBr,
  'en-US': enUs,
  es
});

const heading = (id: string) => ({
  kind: 'heading',
  id,
  text: localized()
});

const definition = () => ({
  schemaVersion: 1,
  key: 'card-action-smoke',
  name: '  Ação no card  ',
  description: '  Valida uma composição real  ',
  category: '  Smoke  ',
  tags: [' smoke ', 'Card'],
  root: {
    kind: 'section',
    id: 'root',
    title: localized('Revisar uma ação', 'Review an action', 'Revisar una acción'),
    description: localized('Descrição', 'Description', 'Descripción'),
    children: [
      {
        kind: 'grid',
        id: 'grid',
        gap: 'md',
        children: [
          {
            ...heading('grid-heading'),
            span: { md: 6, lg: 4 }
          }
        ]
      },
      {
        kind: 'stack',
        id: 'stack',
        gap: 'sm',
        align: 'stretch',
        children: [
          {
            kind: 'text',
            id: 'body-copy',
            as: 'p',
            text: localized('Conteúdo', 'Content', 'Contenido')
          },
          {
            kind: 'row',
            id: 'actions',
            gap: 'xs',
            align: 'center',
            justify: 'between',
            children: [
              {
                kind: 'component',
                id: 'card',
                componentKey: 'card',
                props: {
                  clickable: false,
                  data: { count: 2, values: [true, null, 'safe'] }
                },
                localizedProps: {
                  ariaLabel: localized('Cartão', 'Card', 'Tarjeta')
                },
                relationships: {
                  labelledBy: ['grid-heading'],
                  describedBy: ['body-copy']
                },
                slots: [
                  {
                    kind: 'slot',
                    id: 'card-default-slot',
                    name: '',
                    children: [
                      heading('slot-heading'),
                      {
                        kind: 'component',
                        id: 'slot-button',
                        componentKey: 'button',
                        localizedProps: {
                          label: localized('Continuar', 'Continue', 'Continuar')
                        }
                      }
                    ]
                  }
                ]
              }
            ]
          }
        ]
      }
    ]
  }
});

interface MutableFixtureCard {
  props: Record<string, unknown>;
  localizedProps: Record<string, unknown>;
  slots: Array<{
    kind: string;
    id: string;
    name: string;
    children: unknown[];
  }>;
}

const getFixtureCard = (
  source: ReturnType<typeof definition>
): MutableFixtureCard =>
  (
    source.root.children[1] as unknown as {
      children: readonly [unknown, { children: readonly [MutableFixtureCard] }];
    }
  ).children[1].children[0];

const expectBlockedWith = (
  value: unknown,
  code: ScenarioDiagnostic['code'],
  path?: string
): readonly ScenarioDiagnostic[] => {
  const result = parseScenario(value);
  expect(result.status).toBe('blocked');
  if (result.status !== 'blocked') {
    throw new Error('Expected a blocked scenario.');
  }
  expect(result.diagnostics).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        code,
        ...(path ? { path } : {})
      })
    ])
  );
  return result.diagnostics;
};

describe('parseScenario', () => {
  it('keeps schema v1 locales closed independently from environment evolution', () => {
    expect(SCENARIO_V1_LOCALES).toEqual(['pt-BR', 'en-US', 'es']);
    expect(Object.isFrozen(SCENARIO_V1_LOCALES)).toBe(true);
  });

  it('projects the complete closed vocabulary into an immutable normalized definition', () => {
    const source = definition();
    const result = parseScenario(source);

    expect(result.status).toBe('parsed');
    if (result.status !== 'parsed') {
      throw new Error('Expected a parsed scenario.');
    }
    expect(result.definition).toMatchObject({
      name: 'Ação no card',
      description: 'Valida uma composição real',
      category: 'Smoke',
      tags: ['smoke', 'Card']
    });
    expect(Object.isFrozen(result.definition)).toBe(true);
    expect(Object.isFrozen(result.definition.tags)).toBe(true);
    expect(Object.isFrozen(result.definition.root.children)).toBe(true);
    expect(
      Object.isFrozen(
        (result.definition.root.children[1] as { children: readonly unknown[] }).children
      )
    ).toBe(true);
  });

  it('severs author references before branding and remains stable across mutations', () => {
    const source = definition();
    const result = parseScenario(source);
    expect(result.status).toBe('parsed');
    if (result.status !== 'parsed') {
      throw new Error('Expected a parsed scenario.');
    }
    const before = canonicalScenarioJson(result.definition);

    source.name = 'Mutated author input';
    source.tags.push('later');
    source.root.children[0].id = 'mutated-grid';

    expect(result.definition.name).toBe('Ação no card');
    expect(result.definition.tags).toEqual(['smoke', 'Card']);
    expect(canonicalScenarioJson(result.definition)).toBe(before);
    expect(() => {
      (result.definition as unknown as { name: string }).name = 'forbidden';
    }).toThrow(TypeError);
  });

  it('accepts depth 12 and blocks depth 13 with root depth 1', () => {
    const nested = (leafDepth: number) => {
      let child: unknown = heading(`heading-${leafDepth}`);
      for (let depth = leafDepth - 1; depth >= 1; depth -= 1) {
        child = {
          kind: 'section',
          id: `section-${depth}`,
          title: localized(),
          children: [child]
        };
      }
      return {
        ...definition(),
        root: child
      };
    };

    expect(parseScenario(nested(12)).status).toBe('parsed');
    expectBlockedWith(nested(13), 'DEPTH_LIMIT');
  });

  it('accepts exactly 200 nodes and blocks node 201', () => {
    const withNodeCount = (count: number) => ({
      ...definition(),
      root: {
        kind: 'section',
        id: 'root',
        title: localized(),
        children: Array.from({ length: count - 1 }, (_, index) =>
          heading(`heading-${index + 1}`)
        )
      }
    });

    expect(parseScenario(withNodeCount(200)).status).toBe('parsed');
    expectBlockedWith(withNodeCount(201), 'NODE_LIMIT');
  });

  it('counts structural slots in the depth limit', () => {
    const source = definition();
    const card = getFixtureCard(source);
    expect(card.slots).toHaveLength(1);

    const slot = card.slots[0];
    let child: unknown = heading('deep-slot-heading');
    for (let depth = 0; depth < 9; depth += 1) {
      child = {
        kind: 'stack',
        id: `deep-stack-${depth}`,
        gap: 'none',
        children: [child]
      };
    }
    slot.children = [child];

    expectBlockedWith(source, 'DEPTH_LIMIT');
  });

  it('counts structural slots in the 200-node limit', () => {
    const withSlotCount = (extraHeading: boolean) => ({
      ...definition(),
      root: {
        kind: 'section',
        id: 'root',
        title: localized(),
        children: [
          {
            kind: 'component',
            id: 'slot-host',
            componentKey: 'card',
            slots: Array.from({ length: 99 }, (_, index) => ({
              kind: 'slot',
              id: `slot-${index}`,
              name: `slot-${index}`,
              children: [heading(`slot-heading-${index}`)]
            }))
          },
          ...(extraHeading ? [heading('node-201')] : [])
        ]
      }
    });

    expect(parseScenario(withSlotCount(false)).status).toBe('parsed');
    expectBlockedWith(withSlotCount(true), 'NODE_LIMIT');
  });

  it.each([
    ['schema version', { schemaVersion: 2 }, 'SCHEMA_VERSION', '$.schemaVersion'],
    ['extra definition field', { experimental: true }, 'UNKNOWN_FIELD', '$.experimental'],
    ['invalid key', { key: 'Invalid--key' }, 'INVALID_VALUE', '$.key'],
    ['empty name', { name: '   ' }, 'INVALID_VALUE', '$.name']
  ] as const)('blocks %s', (_label, patch, code, path) => {
    expectBlockedWith({ ...definition(), ...patch }, code, path);
  });

  it('requires a section root and rejects slot outside component.slots', () => {
    expectBlockedWith(
      { ...definition(), root: heading('root-heading') },
      'INVALID_NESTING',
      '$.root'
    );
    const source = definition();
    source.root.children = [
      {
        kind: 'slot',
        id: 'misplaced-slot',
        name: '',
        children: [heading('inside-misplaced-slot')]
      }
    ] as never;
    expectBlockedWith(source, 'INVALID_NESTING', '$.root.children[0].kind');
  });

  it('allows span only on a direct grid child and validates its closed values', () => {
    const misplaced = definition();
    (misplaced.root.children[1] as { span?: unknown }).span = { md: 6 };
    expectBlockedWith(misplaced, 'INVALID_NESTING', '$.root.children[1].span');

    const invalid = definition();
    const grid = invalid.root.children[0] as { children: Array<{ span: unknown }> };
    grid.children[0].span = { md: 0, xl: 12 };
    const diagnostics = expectBlockedWith(
      invalid,
      'INVALID_VALUE',
      '$.root.children[0].children[0].span.md'
    );
    expect(diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'UNKNOWN_FIELD',
          path: '$.root.children[0].children[0].span.xl'
        })
      ])
    );

    const empty = definition();
    const emptyGrid = empty.root.children[0] as {
      children: Array<{ span: unknown }>;
    };
    emptyGrid.children[0].span = {};
    expectBlockedWith(
      empty,
      'INVALID_VALUE',
      '$.root.children[0].children[0].span'
    );
  });

  it('requires exactly pt-BR, en-US and es with non-empty values', () => {
    const missing = definition();
    delete (missing.root.title as Partial<ScenarioLocalizedText>).es;
    expectBlockedWith(missing, 'INVALID_VALUE', '$.root.title.es');

    const extra = definition();
    (extra.root.title as unknown as Record<string, string>).fr = 'Texte';
    expectBlockedWith(extra, 'UNKNOWN_FIELD', '$.root.title.fr');

    const empty = definition();
    empty.root.title['en-US'] = '   ';
    expectBlockedWith(empty, 'INVALID_VALUE', '$.root.title.en-US');
  });

  it('blocks duplicate logical IDs and duplicate slot names', () => {
    const duplicateId = definition();
    duplicateId.root.children.push(heading('grid'));
    expectBlockedWith(duplicateId, 'DUPLICATE_ID');

    const duplicateSlot = definition();
    const card = getFixtureCard(duplicateSlot);
    card.slots.push({
      kind: 'slot',
      id: 'second-default-slot',
      name: '',
      children: [heading('second-slot-heading')]
    });
    expectBlockedWith(duplicateSlot, 'DUPLICATE_SLOT');
  });

  it('normalizes tags and rejects locale-independent duplicates', () => {
    const source = definition();
    source.tags = [' Smoke ', 'SMOKE'] as never;
    expectBlockedWith(source, 'INVALID_VALUE', '$.tags[1]');
  });

  it.each([
    'onClick',
    'on-click',
    'role',
    'tabIndex',
    'className',
    'style',
    'innerHTML',
    'outerHTML',
    'srcdoc'
  ])(
    'blocks unsafe author prop %s',
    (propName) => {
      const source = definition();
      const card = getFixtureCard(source);
      card.props[propName] = 'unsafe';
      expectBlockedWith(source, 'INVALID_PROP');
    }
  );

  it.each([
    ['function', () => undefined],
    ['undefined', undefined],
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['Date', new Date()]
  ])('blocks non-JSON prop value %s', (_label, invalidValue) => {
    const source = definition();
    const card = getFixtureCard(source);
    card.props.invalid = invalidValue;
    expectBlockedWith(source, 'INVALID_PROP');
  });

  it('blocks cyclic prop graphs without recursing forever', () => {
    const cycle: Record<string, unknown> = {};
    cycle.self = cycle;
    const source = definition();
    const card = getFixtureCard(source);
    card.props.invalid = cycle;
    expectBlockedWith(source, 'INVALID_PROP');
  });

  it('preserves own __proto__ keys in props and localizedProps without prototype mutation', () => {
    const source = definition();
    const card = getFixtureCard(source);
    card.props = JSON.parse('{"__proto__":{"safe":true}}') as Record<string, unknown>;
    card.localizedProps = JSON.parse(
      '{"__proto__":{"pt-BR":"Seguro","en-US":"Safe","es":"Seguro"}}'
    ) as Record<string, unknown>;

    const result = parseScenario(source);
    expect(result.status).toBe('parsed');
    if (result.status !== 'parsed') {
      throw new Error('Expected a parsed scenario.');
    }
    const parsedCard = (
      result.definition.root.children[1] as {
        children: readonly [
          unknown,
          {
            children: readonly [
              {
                props: Record<string, unknown>;
                localizedProps: Record<string, unknown>;
              }
            ];
          }
        ];
      }
    ).children[1].children[0];
    expect(Object.hasOwn(parsedCard.props, '__proto__')).toBe(true);
    expect(Object.hasOwn(parsedCard.localizedProps, '__proto__')).toBe(true);
    expect(Object.getPrototypeOf(parsedCard.props)).toBe(Object.prototype);
    expect(canonicalScenarioJson(parsedCard.props)).toBe(
      '{"__proto__":{"safe":true}}'
    );
    expect(canonicalScenarioJson(parsedCard.localizedProps)).toBe(
      '{"__proto__":{"en-US":"Safe","es":"Seguro","pt-BR":"Seguro"}}'
    );
  });

  it('blocks sparse arrays, accessors and symbol properties as non-JSON input', () => {
    const sparse = definition();
    sparse.root.children = new Array(1) as never;
    expectBlockedWith(sparse, 'INVALID_VALUE', '$.root.children[0]');

    const accessor = definition();
    Object.defineProperty(accessor, 'name', {
      enumerable: true,
      get: () => 'Should not execute'
    });
    expectBlockedWith(accessor, 'INVALID_VALUE', '$.name');

    const withSymbol = definition() as unknown as Record<PropertyKey, unknown>;
    withSymbol[Symbol('hidden')] = true;
    expectBlockedWith(withSymbol, 'INVALID_VALUE', '$');
  });

  it('rejects author-supplied heading levels as extra fields', () => {
    const source = definition();
    const grid = source.root.children[0] as { children: Array<Record<string, unknown>> };
    grid.children[0].level = 3;
    expectBlockedWith(
      source,
      'UNKNOWN_FIELD',
      '$.root.children[0].children[0].level'
    );
  });

  it('returns diagnostics in the normative stable order', () => {
    const diagnostics: ScenarioDiagnostic[] = [
      {
        severity: 'warning',
        code: 'INVALID_VALUE',
        path: '$.z',
        message: 'z'
      },
      {
        severity: 'error',
        code: 'UNKNOWN_FIELD',
        path: '$.a',
        nodeId: 'b',
        message: 'second'
      },
      {
        severity: 'error',
        code: 'UNKNOWN_FIELD',
        path: '$.a',
        nodeId: 'a',
        message: 'first'
      }
    ];

    expect(sortScenarioDiagnostics(diagnostics)).toEqual([
      diagnostics[2],
      diagnostics[1],
      diagnostics[0]
    ]);
  });

  it('does not expose diagnostics on parsed success', () => {
    const result = parseScenario(definition());
    expect(result.status).toBe('parsed');
    expect('diagnostics' in result).toBe(false);
  });
});

describe('canonicalScenarioJson', () => {
  it('sorts object keys recursively while preserving array order', () => {
    expect(
      canonicalScenarioJson({ z: 1, a: { z: 2, a: 1 }, list: [3, { b: 2, a: 1 }] })
    ).toBe('{"a":{"a":1,"z":2},"list":[3,{"a":1,"b":2}],"z":1}');
  });

  it('sorts astral and BMP keys by Unicode code point rather than UTF-16 unit', () => {
    expect(canonicalScenarioJson({ '2': 2, '10': 10, '😀': 4, '\uE000': 3 })).toBe(
      '{"10":10,"2":2,"":3,"😀":4}'
    );
  });

  it.each([undefined, Number.NaN, Number.POSITIVE_INFINITY, new Date()])(
    'rejects non-JSON canonical input %#',
    (value) => {
      expect(() => canonicalScenarioJson(value)).toThrow(TypeError);
    }
  );

  it('rejects cycles', () => {
    const cycle: Record<string, unknown> = {};
    cycle.self = cycle;
    expect(() => canonicalScenarioJson(cycle)).toThrow(TypeError);
  });
});

const assertParsedTypeOnly = (_definition: ParsedScenarioDefinition): void => undefined;
void assertParsedTypeOnly;
