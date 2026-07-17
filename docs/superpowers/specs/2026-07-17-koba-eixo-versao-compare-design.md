# Eixo de versão de framework na /compare — Design

- **Data:** 2026-07-17
- **Status:** aprovado em brainstorming (aguardando plano de implementação)
- **Base de código validada:** este repo em `main@15f65b8`.

## Objetivo

Permitir, na tela `/compare`, comparar o **mesmo componente do DS Tangerina** rodando em **versões diferentes de framework** (ex.: React 19 × Angular 20, ou React 18 × React 19), escolhidas por dois seletores. A comparação é sempre de **exatamente dois** runtimes lado a lado (espaço de tela garantido). O par selecionado é ao mesmo tempo a exibição visual e a **semente da matriz de teste** automatizada.

Hoje o eixo é fixo: um único MFE React 18 e um único Angular 20, montados por rota. Não existe noção de "versão" no modelo de estado.

## Escopo

- **Dentro:**
  - Conceito `RuntimeSpec` + catálogo estático de runtimes no `contract`.
  - `CompareState` com `left`/`right` (ids de runtime) persistidos na URL.
  - Extração de núcleos compartilhados (`mfe-react-core`, `mfe-angular-core`) e cascas finas por versão.
  - `/compare` monta dois **single-spa parcels** dinâmicos em vez de duas applications de rota.
  - Dois `<select>` de runtime no painel + cabeçalho mostrando o par.
  - Catálogo v1: React 18, React 19, Angular 19, Angular 20.
  - Ajustes das quatro suites Vitest para cobrir o eixo de versão.
- **Fora:**
  - Conjunto de versões dinâmico/sob demanda (catálogo é fixo e declarado).
  - Mais de dois painéis simultâneos.
  - Mudança no `tangerina-web-core` (DS) ou no Anemoi Service.
  - Variar versão do DS ou do wrapper (o eixo é **versão de framework**).

## Decisões tomadas

| Decisão | Escolha | Motivo |
| --- | --- | --- |
| Eixo de comparação | Versão de framework (React/Angular major) | pedido do dev; valida compat. do wrapper com o major |
| Nº de painéis | Sempre 2 | espaço de tela; combos livres (cross-framework ou mesmo framework) |
| Propósito | Visual + semente de teste | seleção dirige o render e a matriz automatizada |
| Conjunto de versões | Fixo e conhecido (catálogo declarado) | determinístico, testes estáveis; nova versão = nova entrada |
| Empacotamento | Núcleo compartilhado + cascas finas por versão | fonte única (zero drift), simétrico React/Angular, idioma pnpm-workspace |
| Montagem na /compare | single-spa **parcels** (imperativo) | monta 2 runtimes escolhidos em runtime e troca na seleção; rota não faz isso |
| Isolamento dos painéis | Mesmo DOM/CSS (parcel), **não** iframe | Koba existe pra caçar bug de integração cross-framework; iframe isolaria demais |
| Par default | `left: react-19`, `right: angular-20` | reflete o exemplo do dev |
| Fallback de id inválido na URL | volta ao default | link compartilhável robusto |

## Modelo de dados (contract)

`packages/contract/src/types.ts` (adições):

```ts
export type Framework = 'react' | 'angular';

export interface RuntimeSpec {
  readonly id: string;        // 'react-19'
  readonly framework: Framework;
  readonly version: string;   // '19'
  readonly label: string;     // 'React 19'
  readonly module: string;    // chave do import map → parcel
}

export interface CompareState {
  componentKey: string;
  props: Record<string, unknown>;
  slots: Record<string, string>;
  left: string;   // RuntimeSpec.id — default 'react-19'
  right: string;  // RuntimeSpec.id — default 'angular-20'
}
```

`packages/contract/src/` (novo módulo `runtimeCatalog.ts`):

```ts
export const RUNTIME_CATALOG: readonly RuntimeSpec[] = [
  { id: 'react-18',   framework: 'react',   version: '18', label: 'React 18',   module: '@koba/mfe-react18' },
  { id: 'react-19',   framework: 'react',   version: '19', label: 'React 19',   module: '@koba/mfe-react19' },
  { id: 'angular-19', framework: 'angular', version: '19', label: 'Angular 19', module: '@koba/mfe-angular19' },
  { id: 'angular-20', framework: 'angular', version: '20', label: 'Angular 20', module: '@koba/mfe-angular20' },
];

export const DEFAULT_LEFT = 'react-19';
export const DEFAULT_RIGHT = 'angular-20';
export const findRuntime = (id: string): RuntimeSpec | undefined =>
  RUNTIME_CATALOG.find((r) => r.id === id);
```

`compareState.ts`:
- `defaultCompareState` inclui `left: DEFAULT_LEFT`, `right: DEFAULT_RIGHT`.
- `parseCompareState` lê `left`/`right` do JSON da URL; se o id não existe em `RUNTIME_CATALOG`, cai no default.
- `serializeCompareState` inclui `left`/`right`.

## Topologia de pacotes

```
packages/
  contract/                 # + RuntimeSpec, RUNTIME_CATALOG, left/right no state
  root-config/              # shell — seletores + monta 2 parcels
  mfe-react-core/           # NOVO — fonte real React (CompareStage + stageParcel)
  mfe-angular-core/         # NOVO — fonte real Angular
  mfe-react18/              # casca: react@18.3.1, reexporta core, porta 9101
  mfe-react19/              # casca: react@19,     reexporta core, porta 9111
  mfe-angular19/            # casca: @angular@19,  reexporta core, porta 9121
  mfe-angular20/            # casca: @angular@20,  reexporta core, porta 9102
```

- Portas atuais preservadas (9101 React, 9102 Angular); novas em faixas (911x React, 912x Angular).
- Import map (`importMap.dev.json` e `importMap.json`) passa a ter as 4 entradas, cada uma resolvendo o parcel da casca.
- A casca fixa a versão de framework no seu `package.json`; o núcleo consome `react`/`@angular/*` resolvidos pelo pnpm no contexto da casca. O `link:` para os wrappers do DS permanece igual.

## Montagem na /compare (parcels)

O shell (`packages/root-config`) assume o que hoje é rota-fixa dos dois lados.

### Núcleo de cada framework expõe um parcel de stage

Cada core exporta `stageParcel` com o ciclo de vida single-spa `{ bootstrap, mount, unmount, update }`, renderizando **apenas** o `CompareStage` sob o estado compartilhado:

- React: via `single-spa-react` (`singleSpaReact({ ... }).parcel` ou lifecycles equivalentes).
- Angular: parcel manual que boota o `CompareStageComponent` no `domElement` e o atualiza em `update`.

Props do parcel: `{ domElement, componentKey, props, slots }`.

### compareScreen monta dois parcels

```
mountRuntime(pane, runtimeId, getState):
  spec   = findRuntime(runtimeId) ?? default
  mod    = await import(spec.module)        // via import map
  parcel = mountRootParcel(mod.stageParcel, { domElement: pane, ...getState() })
  return { runtimeId, parcel }

on COMPARE_STATE_EVENT:
  props/slots mudou, runtime igual  → parcel.update({ ...state })   // sem remontar
  runtime mudou                     → parcel.unmount(); mountRuntime(...)

disposeActiveSession:
  desmonta os 2 parcels + remove listeners  (estende o dispose atual)
```

### UI dos seletores

- `renderComparePanel` ganha dois `<select>` (esquerdo/direito) populados de `RUNTIME_CATALOG`; `change` publica novo `CompareState` via `publishCompareState` (mesmo evento + escrita de URL debounced já existentes).
- Cabeçalho do detalhe mostra o par selecionado (ex.: "React 19 × Angular 20") — o "o que vamos testar" explícito.

## Matriz de teste (semente)

Ajustes nas quatro suites Vitest:

- **contract:**
  - Paridade de `parseCompareState` (shell/react/angular) passa a incluir `left`/`right`.
  - Invariante nova: todo `RuntimeSpec.module` existe no import map; todo runtime expõe o contrato de parcel (`stageParcel` com os 4 lifecycles).
  - Layout do `index.html` continua válido para a montagem por parcel.
- **mfe-react-core / mfe-angular-core:** suite de stage parametrizada — o mesmo conjunto roda para cada casca que consome o core, garantindo paridade de comportamento entre majors.
- **root-config:** seletores publicam o state correto; troca de runtime remonta; troca de prop/slot chama `update`; fallback de id inválido na URL.
- **paridade de par:** para o par selecionado, os dois parcels expõem a mesma superfície (mesmas props aplicadas, mesmos eventos contados) — reaproveita o `verifyPanel`, agora ciente do runtime.

Cobertura mantém o threshold de 80%.

## Faseamento

1. **Contract + refactor sem regressão.** Extrai `mfe-*-core`; cria cascas `mfe-react18` e `mfe-angular20` (versões atuais); migra import map; troca rota-fixa por parcels. Catálogo com 2 runtimes. Comportamento idêntico ao de hoje — valida a arquitetura sem mudar UX. Testes verdes.
2. **Eixo de versão na UI.** Seletores esquerdo/direito + `left`/`right` no state/URL + cabeçalho do par. Ainda 2 runtimes.
3. **Novas versões.** Cascas `mfe-react19` + `mfe-angular19` (casca fina + entrada no catálogo/import map). Ajusta suites de paridade.

Cada fase é mergeável isolada, com testes verdes ao fim.

## Riscos e mitigações

| Risco | Mitigação |
| --- | --- |
| Peer range do wrapper do DS não cobrir um major (ex.: React 17) | catálogo v1 usa versões dentro do range; incompat. detectada é resultado válido do teste, não bug do Koba |
| Dois Reacts na mesma página | cada casca bundla seu próprio React (grafo de módulo isolado); parcels coexistem |
| Custo de N dev-servers/portas | catálogo pequeno (4); `pnpm -r --parallel dev` já sobe todos |
| Parcel Angular manual mais verboso que React | encapsulado no `mfe-angular-core`; cascas não repetem |
