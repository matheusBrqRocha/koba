import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error — módulo JS puro sem tipos, compartilhado pelo plugin Vite e pelos scripts Node
import { buildCatalog } from '../../vite-plugins/catalog/manifest.mjs';

const FIXTURES_DIR = resolve(__dirname, 'fixtures/ds');

const buildProps = () => [
  { name: 'label', type: 'string', default: undefined, values: [{ type: 'string' }, { type: 'undefined' }], docs: 'Rótulo' },
  { name: 'disabled', type: 'boolean', default: 'false', values: [{ type: 'boolean' }], docs: '' },
  {
    name: 'variant',
    type: '"default" | "container"',
    default: "'default'",
    values: [
      { type: 'string', value: 'default' },
      { type: 'string', value: 'container' }
    ],
    docs: ''
  },
  { name: 'weight', type: 'number', default: '1', values: [{ type: 'number' }], docs: '' },
  {
    name: 'metadata',
    type: 'Record<string, unknown>',
    default: undefined,
    values: [{ type: 'Record<string, unknown>' }],
    docs: ''
  }
];

// tag sem pasta correspondente em FIXTURES_DIR — exercita o caminho "sem .stories.ts"
const DOCS_JSON_NO_STORY = {
  components: [
    {
      tag: 'tgr-no-story',
      docs: '',
      readme: '# tgr-no-story\n\nSem story no fixture.',
      props: buildProps(),
      events: [{ event: 'tgrClick', detail: '{ clicked: true }' }],
      slots: [{ name: '', docs: 'Ícone do botão' }]
    }
  ]
};

// tag com fixtures/ds/tgr-button-icon/tgr-button-icon.stories.ts — exercita o overlay do Storybook
const DOCS_JSON_WITH_STORY = {
  components: [
    {
      tag: 'tgr-button-icon',
      docs: '',
      readme: '# tgr-button-icon\n\nBotão só de ícone.',
      props: buildProps(),
      events: [{ event: 'tgrClick', detail: '{ clicked: true }' }],
      slots: [{ name: '', docs: 'Ícone do botão' }]
    }
  ]
};

describe('buildCatalog (derivação do manifest do DS)', () => {
  it('deriva a key a partir da tag, sem depender de catálogo escrito à mão', () => {
    const [component] = buildCatalog(DOCS_JSON_NO_STORY, FIXTURES_DIR);
    expect(component.key).toBe('no-story');
    expect(component.tag).toBe('tgr-no-story');
  });

  it('deriva o reactExport em PascalCase da tag completa', () => {
    const [component] = buildCatalog(DOCS_JSON_NO_STORY, FIXTURES_DIR);
    expect(component.reactExport).toBe('TgrNoStory');
  });

  it('mapeia cada tipo de prop para o ControlKind correto', () => {
    const [component] = buildCatalog(DOCS_JSON_NO_STORY, FIXTURES_DIR);
    const kindByName = Object.fromEntries(component.props.map((prop: { name: string; kind: string }) => [prop.name, prop.kind]));

    expect(kindByName.label).toBe('text');
    expect(kindByName.disabled).toBe('toggle');
    expect(kindByName.variant).toBe('select');
    expect(kindByName.weight).toBe('number');
    expect(kindByName.metadata).toBe('json');
  });

  it('deriva as opções do select a partir dos values literais do manifesto', () => {
    const [component] = buildCatalog(DOCS_JSON_NO_STORY, FIXTURES_DIR);
    const variant = component.props.find((prop: { name: string }) => prop.name === 'variant');
    expect(variant.options).toEqual(['default', 'container']);
    expect(variant.default).toBe('default');
  });

  it('deriva reactProp do evento como "on" + PascalCase', () => {
    const [component] = buildCatalog(DOCS_JSON_NO_STORY, FIXTURES_DIR);
    expect(component.events).toEqual([
      expect.objectContaining({
        event: 'tgrClick',
        reactProp: 'onTgrClick',
        detail: '{ clicked: true }'
      })
    ]);
  });

  it('deriva múltiplos eventos além de click, cada um com seu reactProp', () => {
    const docsMultiEvent = {
      components: [
        {
          tag: 'tgr-input',
          docs: '',
          readme: '',
          props: [],
          events: [
            { event: 'tgrChange', detail: 'string' },
            { event: 'tgrFocus', detail: 'void' },
            { event: 'tgrBlur', detail: 'void' }
          ],
          slots: []
        }
      ]
    };
    const [component] = buildCatalog(docsMultiEvent, FIXTURES_DIR);
    expect(component.events).toEqual([
      expect.objectContaining({ event: 'tgrChange', reactProp: 'onTgrChange', detail: 'string' }),
      expect.objectContaining({ event: 'tgrFocus', reactProp: 'onTgrFocus', detail: 'void' }),
      expect.objectContaining({ event: 'tgrBlur', reactProp: 'onTgrBlur', detail: 'void' })
    ]);
  });

  it('sem .stories.ts, initialArgs cai para os defaults do manifesto e slot fica vazio', () => {
    const [component] = buildCatalog(DOCS_JSON_NO_STORY, FIXTURES_DIR);
    expect(component.initialArgs.variant).toBe('default');
    expect(component.initialArgs.disabled).toBe(false);
    expect(component.slots).toEqual([{ name: '', docs: 'Ícone do botão', defaultContent: '' }]);
  });

  it('retorna catálogo vazio quando o manifesto não builda nenhum componente', () => {
    expect(buildCatalog({ components: [] }, FIXTURES_DIR)).toEqual([]);
  });

  it('é agnóstico ao componente: uma segunda tag no manifesto também vira entrada sem código extra', () => {
    const docsWithTwo = {
      components: [
        ...DOCS_JSON_NO_STORY.components,
        {
          tag: 'tgr-loading',
          docs: '',
          readme: '',
          props: [{ name: 'inverse', type: 'boolean', default: 'false', values: [{ type: 'boolean' }], docs: '' }],
          events: [],
          slots: []
        }
      ]
    };
    const catalog = buildCatalog(docsWithTwo, FIXTURES_DIR);
    expect(catalog.map((c: { key: string }) => c.key)).toEqual(['no-story', 'loading']);
    expect(catalog[1].reactExport).toBe('TgrLoading');
  });

  describe('overlay do .stories.ts quando presente', () => {
    it('sobrepõe os defaults do manifesto com os args da story', () => {
      const [component] = buildCatalog(DOCS_JSON_WITH_STORY, FIXTURES_DIR);
      expect(component.initialArgs.label).toBe('Ação');
      expect(component.initialArgs.variant).toBe('default');
    });

    it('sobrepõe as opções do controle com o argTypes da story', () => {
      const [component] = buildCatalog(DOCS_JSON_WITH_STORY, FIXTURES_DIR);
      const variant = component.props.find((prop: { name: string }) => prop.name === 'variant');
      expect(variant.options).toEqual(['default', 'container']);
    });

    it('extrai o conteúdo do slot padrão do template da story (best-effort)', () => {
      const [component] = buildCatalog(DOCS_JSON_WITH_STORY, FIXTURES_DIR);
      const defaultSlot = component.slots.find((slot: { name: string }) => slot.name === '');
      expect(defaultSlot.defaultContent).toContain('data-fixture-icon');
    });
  });
});
