# Inventário do Sample Web no Koba — Design

- **Data:** 2026-07-30
- **Status:** aprovado em brainstorming
- **Base de código validada:** `feat/compare-event-inspector@bc51338`, com alterações locais do Event Inspector preservadas

## Objetivo

Transformar as 97 tags de Web Components realmente renderizadas pelo
`golsmiles-web-tangerina-ds-sample` em um inventário de migração dentro do Koba.
A pessoa usuária deve conseguir descobrir rapidamente:

- quais componentes existiam no Sample Web;
- quais já existem no catálogo atual do Tangerina carregado pelo Koba;
- quais ainda estão disponíveis apenas no Sample Web;
- onde abrir a comparação quando o componente já está disponível.

O inventário não documenta API, variantes ou modo de uso dos componentes. Essas
responsabilidades continuam no Storybook.

## Decisões

| Tema | Escolha | Motivo |
| --- | --- | --- |
| Experiência | rota dedicada `/inventory` | não mistura componentes executáveis com o backlog de migração da tela `/compare` |
| Fonte legada | snapshot JSON versionado, gerado por script | o Koba funciona sem o repositório do Sample Web presente em runtime |
| Descoberta de tags | somente elementos `<tgr-*>` em arquivos-fonte | reproduz a contagem comprovada de 97 elementos e ignora classes CSS como `tgr-row` |
| Estado inicial | `available` ou `sample-only` | classificação objetiva derivada do catálogo atual, sem inferir substituições ou depreciações |
| Relação com catálogo | join por `tag` em memória | evita duplicar metadata do manifesto do DS |
| Controles da página | HTML nativo semântico, estilizado pelo shell | o instrumento de teste não pode depender dos componentes que está verificando |
| Layout | dashboard compacto + busca + até três filtros de status + categoria | segue os padrões do Tangerina sem transformar a página em uma galeria editorial |
| Componente disponível | card inteiro é link para `/compare/:key` | ação principal única, sem botão aninhado em card clicável |
| Componente indisponível | card estático com explicação | não apresenta affordance falsa nem link quebrado |

## Dados gerados

### Script

Criar `scripts/generate-sample-inventory.mjs`.

O script:

1. recebe `--sample-root <caminho>`;
2. usa como fallback o repositório irmão
   `../golsmiles-web-tangerina-ds-sample`;
3. percorre recursivamente `src/`;
4. considera arquivos `.ts`, `.tsx`, `.js`, `.jsx` e `.html`;
5. extrai tags com o formato `<tgr-...`;
6. normaliza e remove duplicatas;
7. registra caminhos relativos onde cada tag aparece;
8. deriva categorias a partir dos diretórios `ComponentsTabWrapper` e
   `CompositionsTabWrapper`;
9. ordena tags, categorias e arquivos para saída determinística;
10. calcula um digest do conteúdo analisado;
11. grava
    `packages/root-config/src/inventory/sample-web-inventory.generated.json`.

Adicionar o comando:

```json
"inventory:sample": "node scripts/generate-sample-inventory.mjs"
```

O snapshot não terá caminho absoluto nem timestamp, evitando diferenças
específicas da máquina.

### Formato

```ts
interface SampleInventorySnapshot {
  schemaVersion: 1;
  source: 'golsmiles-web-tangerina-ds-sample';
  sourceDigest: string;
  entries: readonly SampleInventoryEntry[];
}

interface SampleInventoryEntry {
  tag: `tgr-${string}`;
  categories: readonly string[];
  sourceFiles: readonly string[];
}
```

O snapshot inicial deve conter exatamente 97 tags únicas.

## Modelo de apresentação

Criar `packages/root-config/src/inventory/types.ts`:

```ts
type InventoryAvailability = 'available' | 'sample-only';

interface InventoryItem extends SampleInventoryEntry {
  key: string;
  name: string;
  availability: InventoryAvailability;
  catalogComponent?: CatalogComponent;
}

interface InventoryFilters {
  query: string;
  availability: 'all' | InventoryAvailability;
  category: string;
}
```

Criar `packages/root-config/src/inventory/buildInventory.ts`, módulo puro que:

- cruza snapshot e catálogo por tag;
- deriva `key` e nome legível;
- calcula disponibilidade;
- aplica busca normalizada por tag, nome e categoria;
- aplica filtros;
- calcula os totais da página.

Nenhuma regra de inventário fica acoplada ao DOM.

## Rota e integração

Adicionar ao layout Single-SPA:

```html
<route path="inventory">
  <section id="koba-inventory" class="koba-inventory"></section>
</route>
```

Adicionar `Inventário` à navegação principal com `data-koba-route="inventory"`.

Criar `packages/root-config/src/inventory/inventoryScreen.ts` com:

```ts
renderInventoryScreen(
  container: HTMLElement,
  catalog: readonly CatalogComponent[],
  snapshot: SampleInventorySnapshot
): () => void
```

O retorno remove todos os listeners instalados pela tela.

`koba-root-config.ts` chama a sincronização da tela no bootstrap e em
`single-spa:routing-event`, seguindo o ciclo de vida já usado por
`syncCompareScreen`.

## Layout e comportamento

### Cabeçalho

- eyebrow: `Migração do Sample Web`;
- título: `Inventário de componentes`;
- descrição curta explicando que a página cruza o Sample Web com o artefato
  Tangerina atualmente carregado;
- não usar hero promocional nem competir com a documentação.

### Resumo

Três indicadores compactos:

1. `97 no Sample Web`;
2. quantidade `Disponível no Koba`;
3. quantidade `Somente no Sample`.

Os números são apoio de leitura, não elementos decorativos.

### Busca e filtros

- campo `type="search"` com label visível `Buscar componente`;
- busca por nome, tag e categoria;
- grupo de três controles: `Todos`, `Disponíveis`, `Somente no Sample`;
- cada filtro usa `aria-pressed`;
- select de categoria separado;
- botão `Limpar filtros` aparece somente quando há filtro ativo;
- resultado atualizado em uma região `aria-live="polite"`;
- estado dos filtros permanece enquanto a pessoa fica na rota, sem ser
  serializado na URL nesta primeira versão.

A busca é adequada porque a coleção possui mais de 15 itens. O grupo mantém no
máximo três filtros simultâneos, respeitando a recomendação do Tangerina para
Chip Filter.

### Lista

- grid responsivo com cards de largura mínima legível;
- tag em fonte monoespaçada;
- nome humano;
- categorias;
- status sempre expresso por texto e cor;
- componente disponível: card-link para `/compare/:key`, com ação
  `Abrir comparação`;
- componente indisponível: card não interativo, com a mensagem
  `Ainda não disponível no artefato atual`;
- nenhum botão dentro de card clicável;
- resultados ordenados alfabeticamente.

### Responsividade

- desktop: resumo em três colunas e grid de cards;
- tablet: resumo e filtros quebram linha sem truncar labels;
- mobile: uma coluna, filtros roláveis ou quebrados em linhas e alvos de toque
  com pelo menos 44px;
- foco visível em links, busca, filtros, select e ação de limpar;
- respeitar `prefers-reduced-motion`.

### Direção visual

A página reutiliza tokens, tipografia e linguagem visual existentes do shell
Koba. O elemento de assinatura será a leitura de cobertura: uma faixa discreta
que conecta os três indicadores e comunica progressão do Sample Web para o
Koba. Não serão introduzidas novas famílias tipográficas nem uma paleta
paralela.

O desenho se apoia nas orientações oficiais:

- **Card Container:** conteúdo hierárquico, container neutro e uma única ação
  quando clicável;
- **Chip Filter:** seleção compacta, texto explícito e até quatro chips;
- **Input Autocomplete/search:** busca adequada para coleções com 15 ou mais
  opções.

## Estados e erros

| Situação | Comportamento |
| --- | --- |
| snapshot vazio ou inválido | callout acionável: `Inventário não gerado — execute pnpm inventory:sample` |
| catálogo atual vazio | mantém as 97 tags visíveis, todas como `Somente no Sample`, e explica que o manifesto do DS não foi carregado |
| busca sem resultados | mostra `Nenhum componente encontrado` e oferece `Limpar filtros` |
| categoria ausente | usa `Sem categoria`, sem descartar a tag |
| tag duplicada no source | gerador consolida em uma entrada e reúne arquivos/categorias |
| rota visitada repetidamente | não duplica listeners ou markup |

## Testes

### Gerador

- encontra apenas elementos `<tgr-*>`;
- ignora nomes presentes apenas em classes ou strings comuns;
- remove duplicatas;
- ordena saída de forma determinística;
- reúne categorias e arquivos;
- falha com mensagem acionável quando `src/` não existe;
- snapshot real contém exatamente 97 tags únicas.

### Domínio

- marca como `available` quando a tag existe no catálogo;
- marca como `sample-only` quando não existe;
- busca ignora caixa e acentos;
- filtros de disponibilidade e categoria podem ser combinados;
- totais representam o inventário completo, não somente a lista filtrada.

### Tela

- renderiza resumo, busca, filtros e 97 itens;
- card disponível navega para `/compare/:key`;
- card indisponível não possui link;
- atualiza resultado ao buscar e filtrar;
- mostra e executa `Limpar filtros`;
- anuncia quantidade de resultados;
- não duplica listeners após nova sincronização;
- a navegação do shell reconhece `/inventory`.

### Verificação

- `pnpm test`;
- `pnpm build`;
- inspeção visual em desktop e mobile;
- navegação somente por teclado;
- conferir contraste, foco, wrapping e estado sem resultados.

## Fora de escopo

- editar o Sample Web;
- documentar props, eventos ou variantes;
- substituir links ou conteúdo do Storybook;
- inferir automaticamente que um componente foi renomeado ou substituído;
- classificar componentes como internos, descontinuados ou substituídos;
- criar cenários ou composições;
- alterar o Event Inspector em andamento;
- persistir filtros na URL;
- adicionar Web Component puro nesta entrega.

## Faseamento

1. gerador + snapshot de 97 tags + testes;
2. modelo puro de cruzamento, busca, filtros e totais;
3. rota `/inventory`, navegação e layout responsivo;
4. testes de DOM, build e validação visual.

Cada fase deve manter os testes verdes e não modificar as alterações locais do
Event Inspector.

## Riscos e mitigação

| Risco | Mitigação |
| --- | --- |
| repositório do Sample Web não existir em outra máquina | snapshot fica versionado; o repositório externo só é necessário para regenerar |
| categorias derivadas de estrutura legada inconsistente | aceitar múltiplas categorias e fallback `Sem categoria` |
| tag nova ou removida passar despercebida | digest determinístico e comando explícito de regeneração |
| 97 cards gerarem excesso visual | busca proeminente, filtros compactos, grid responsivo e conteúdo curto |
| shell depender do DS sob teste | controles permanecem em HTML nativo semântico |
| conflito com trabalho local atual | evitar arquivos do Event Inspector e revisar o diff antes de cada alteração |
