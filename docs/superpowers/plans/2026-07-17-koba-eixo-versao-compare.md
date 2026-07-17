# Eixo de versão de framework na /compare — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: implemente task-a-task, cada uma com seu ciclo TDD (test → falha → código → verde) e commit próprio. Steps usam checkbox (`- [ ]`) para tracking.

**Goal:** Na tela `/compare`, comparar o **mesmo componente do DS Tangerina** em **duas versões de framework escolhidas** (ex.: React 19 × Angular 20, ou React 18 × React 19) por dois seletores independentes. O par selecionado é a exibição visual **e** a semente da matriz de teste.

**Architecture:** Contrato ganha `RuntimeSpec` + `RUNTIME_CATALOG` e o `CompareState` ganha `left`/`right` (ids de runtime) na URL. A fonte real de cada framework migra para um **núcleo compartilhado** (`mfe-react-core`, `mfe-angular-core`); cada versão vira uma **casca fina** (`mfe-react18`, `mfe-react19`, `mfe-angular19`, `mfe-angular20`) que fixa a versão de framework no seu `package.json`, reexporta o núcleo e expõe um **parcel de stage**. A `/compare` deixa de montar duas applications de rota e passa a montar **dois single-spa parcels** dinâmicos, um por painel, trocados na seleção.

**Tech Stack:** TypeScript, single-spa 6 + single-spa-layout 3, single-spa-react 6 (parcel React), parcel Angular manual (bootstrapApplication), Vite 8/7 por pacote, pnpm workspace, Vitest 4 multiprojeto (jsdom/node).

**Spec:** `docs/superpowers/specs/2026-07-17-koba-eixo-versao-compare-design.md`

## Global Constraints

- Branch de trabalho: `feature/compare-eixo-versao` (criar a partir de `main`).
- Raiz do repo para todos os comandos: `/Users/user/Documents/projects/Koba`.
- Toda cópia de UI, mensagens e nomes de teste em **pt-BR** com acentuação correta.
- Zero dependências novas de terceiros além das **versões de framework** que cada casca precisa fixar (`react@19`, `@angular/*@19`) — resolvidas pelo pnpm no workspace.
- Portas preservadas: React 18 → **9101**, Angular 20 → **9102**. Novas: React 19 → **9111**, Angular 19 → **9121**.
- Ids de runtime canônicos: `react-18`, `react-19`, `angular-19`, `angular-20`. Módulos do import map: `@koba/mfe-react18`, `@koba/mfe-react19`, `@koba/mfe-angular19`, `@koba/mfe-angular20`.
- Par default: `left: 'react-19'`, `right: 'angular-20'`. Id inválido na URL → cai no default.
- Threshold de cobertura mantém 80%.
- Idiom da casa: contrato exporta funções puras; shell em TS puro com template strings + `querySelector`/`addEventListener`; testes co-locados em `__tests__/`; hooks React `useXxx`; Angular signals/`computed`.

## Decisão de implementação (refinamento da spec)

A spec descreve o parcel recebendo `{ domElement, componentKey, props, slots }` e `parcel.update(...)` em cada mudança de prop/slot. Para **preservar o mecanismo já testado** dos núcleos (React `useCompareStage` e Angular `CompareStateService` já escutam `COMPARE_STATE_EVENT`), este plano adota:

- **Props do parcel no mount:** `{ domElement, componentKey }` (o componente é fixo por sessão `/compare/:key`).
- **Props/slots ao vivo:** continuam via `COMPARE_STATE_EVENT` (`publishCompareState`), exatamente como hoje — os núcleos já reagem. Não há `parcel.update` no caminho quente.
- **Troca de runtime:** `parcel.unmount()` + novo `mountRuntime(...)`.
- `stageParcel` ainda expõe os 4 lifecycles (`bootstrap/mount/unmount/update`); `update` fica implementado e coberto, mas fora do caminho de dados quente.

Ganho: os testes atuais dos MFEs seguem válidos; a superfície de risco fica no shell (parcels) e no contrato. Se o revisor preferir o fluxo por `parcel.update`, é troca localizada no `mountRuntime` + nos núcleos — sinalizar antes de implementar.

---

# Fase 1 — Contrato + refactor sem regressão (2 runtimes, UX idêntica)

Objetivo da fase: catálogo com 2 runtimes (`react-18`, `angular-20`), núcleos extraídos, cascas finas criadas, `/compare` montando parcels. **Nenhuma mudança visível** — mesmo comportamento de hoje. Testes verdes ao fim.

### Task 1.1: Contract — `RuntimeSpec`, `RUNTIME_CATALOG` e `left`/`right` no `CompareState`

**Files:**
- Modify: `packages/contract/src/types.ts`
- Create: `packages/contract/src/runtimeCatalog.ts`
- Modify: `packages/contract/src/compareState.ts`
- Modify: `packages/contract/src/index.ts`
- Create: `packages/contract/src/__tests__/runtimeCatalog.test.ts`
- Modify: `packages/contract/src/__tests__/compareState.test.ts`

**Interfaces:**
- Produz (consumido por todas as tasks seguintes):
  - `type Framework = 'react' | 'angular'`
  - `interface RuntimeSpec { readonly id; readonly framework; readonly version; readonly label; readonly module }`
  - `RUNTIME_CATALOG: readonly RuntimeSpec[]` — **Fase 1 declara só `react-18` e `angular-20`**
  - `DEFAULT_LEFT`, `DEFAULT_RIGHT`, `findRuntime(id)`
  - `CompareState` com `left: string`, `right: string`
- `defaultCompareState(component)` semeia `left: DEFAULT_LEFT`, `right: DEFAULT_RIGHT`.
- `parseCompareState` lê `left`/`right`; id ausente em `RUNTIME_CATALOG` → cai no default correspondente.

> Nota de faseamento: `DEFAULT_LEFT = 'react-19'` mas `react-19` **só entra no catálogo na Fase 3**. Para não quebrar o fallback na Fase 1, defina os defaults como **os ids garantidos no catálogo atual**: use uma constante derivada — `DEFAULT_LEFT = RUNTIME_CATALOG.find(r => r.framework === 'react')!.id` e `DEFAULT_RIGHT = RUNTIME_CATALOG.find(r => r.framework === 'angular')!.id`. Na Fase 1 isso resolve para `react-18`/`angular-20`; na Fase 3, ao inserir `react-19` **na frente** de `react-18` no catálogo, o default migra para `react-19`/`angular-20` sem tocar nesta função.

- [ ] **Step 1: Testes que falham**

Criar `packages/contract/src/__tests__/runtimeCatalog.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { DEFAULT_LEFT, DEFAULT_RIGHT, RUNTIME_CATALOG, findRuntime } from '../runtimeCatalog';

describe('RUNTIME_CATALOG', () => {
  it('todo runtime tem id, framework, version, label e module únicos', () => {
    const ids = RUNTIME_CATALOG.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    const modules = RUNTIME_CATALOG.map((r) => r.module);
    expect(new Set(modules).size).toBe(modules.length);
    RUNTIME_CATALOG.forEach((r) => {
      expect(r.framework === 'react' || r.framework === 'angular').toBe(true);
      expect(r.id).toBe(`${r.framework}-${r.version}`);
      expect(r.module).toBe(`@koba/mfe-${r.framework}${r.version}`);
    });
  });

  it('tem ao menos um react e um angular', () => {
    expect(RUNTIME_CATALOG.some((r) => r.framework === 'react')).toBe(true);
    expect(RUNTIME_CATALOG.some((r) => r.framework === 'angular')).toBe(true);
  });

  it('defaults apontam para ids existentes no catálogo', () => {
    expect(findRuntime(DEFAULT_LEFT)).toBeDefined();
    expect(findRuntime(DEFAULT_RIGHT)).toBeDefined();
    expect(findRuntime(DEFAULT_LEFT)!.framework).toBe('react');
    expect(findRuntime(DEFAULT_RIGHT)!.framework).toBe('angular');
  });

  it('findRuntime devolve undefined para id desconhecido', () => {
    expect(findRuntime('svelte-5')).toBeUndefined();
  });
});
```

Acrescentar ao `compareState.test.ts` (novo `describe`), importando `DEFAULT_LEFT`/`DEFAULT_RIGHT` de `../runtimeCatalog`:

```ts
describe('left/right no CompareState', () => {
  it('defaultCompareState semeia o par default', () => {
    expect(FALLBACK.left).toBe(DEFAULT_LEFT);
    expect(FALLBACK.right).toBe(DEFAULT_RIGHT);
  });

  it('parseCompareState preserva left/right válidos vindos da URL', () => {
    const search = `?state=${encodeURIComponent(
      JSON.stringify({ componentKey: 'button-icon', left: 'angular-20', right: 'react-18' })
    )}`;
    const parsed = parseCompareState(search, FALLBACK);
    expect(parsed.left).toBe('angular-20');
    expect(parsed.right).toBe('react-18');
  });

  it('id de runtime inválido na URL cai no default', () => {
    const search = `?state=${encodeURIComponent(
      JSON.stringify({ componentKey: 'button-icon', left: 'react-99', right: 'angular-20' })
    )}`;
    const parsed = parseCompareState(search, FALLBACK);
    expect(parsed.left).toBe(DEFAULT_LEFT);
    expect(parsed.right).toBe('angular-20');
  });

  it('serializeCompareState inclui left/right', () => {
    const serialized = serializeCompareState(FALLBACK);
    const state = JSON.parse(new URLSearchParams(serialized).get('state')!);
    expect(state.left).toBe(DEFAULT_LEFT);
    expect(state.right).toBe(DEFAULT_RIGHT);
  });
});
```

Ajustar os `STATE_SAMPLES` existentes e o `toEqual` de `defaultCompareState` para incluir `left`/`right` (senão os testes atuais quebram).

- [ ] **Step 2: Rodar e ver falhar**

```bash
cd /Users/user/Documents/projects/Koba && pnpm vitest run --project contract
```

Esperado: FAIL — `runtimeCatalog` não existe; `left`/`right` ausentes.

- [ ] **Step 3: Implementar**

Criar `packages/contract/src/runtimeCatalog.ts`:

```ts
import type { RuntimeSpec } from './types';

export const RUNTIME_CATALOG: readonly RuntimeSpec[] = [
  { id: 'react-18', framework: 'react', version: '18', label: 'React 18', module: '@koba/mfe-react18' },
  { id: 'angular-20', framework: 'angular', version: '20', label: 'Angular 20', module: '@koba/mfe-angular20' }
];

export const findRuntime = (id: string): RuntimeSpec | undefined =>
  RUNTIME_CATALOG.find((runtime) => runtime.id === id);

const firstOf = (framework: RuntimeSpec['framework']): string =>
  RUNTIME_CATALOG.find((runtime) => runtime.framework === framework)!.id;

export const DEFAULT_LEFT = firstOf('react');
export const DEFAULT_RIGHT = firstOf('angular');
```

Em `types.ts`, acrescentar `Framework`, `RuntimeSpec` e os campos `left`/`right` em `CompareState`:

```ts
export type Framework = 'react' | 'angular';

export interface RuntimeSpec {
  readonly id: string;
  readonly framework: Framework;
  readonly version: string;
  readonly label: string;
  readonly module: string;
}

export interface CompareState {
  componentKey: string;
  props: Record<string, unknown>;
  slots: Record<string, string>;
  left: string;
  right: string;
}
```

Em `compareState.ts`:
- `import { DEFAULT_LEFT, DEFAULT_RIGHT, findRuntime } from './runtimeCatalog';`
- `defaultCompareState` acrescenta `left: DEFAULT_LEFT, right: DEFAULT_RIGHT`.
- Helper `const validRuntime = (id: unknown, fallback: string): string => (typeof id === 'string' && findRuntime(id) ? id : fallback);`
- No retorno de `parseCompareState`: `left: validRuntime(parsed.left, fallback.left), right: validRuntime(parsed.right, fallback.right)`.
- `serializeCompareState` não muda (serializa o objeto inteiro, que já traz `left`/`right`).

Em `index.ts`: `export * from './runtimeCatalog';`

- [ ] **Step 4: Rodar e ver passar**

```bash
cd /Users/user/Documents/projects/Koba && pnpm vitest run --project contract
```

- [ ] **Step 5: Commit**

```bash
cd /Users/user/Documents/projects/Koba
git add packages/contract/src
git commit -m "feat(contract): RuntimeSpec, RUNTIME_CATALOG e left/right no CompareState"
```

---

### Task 1.2: Extrair `mfe-react-core` e criar a casca `mfe-react18`

**Files:**
- Rename: `packages/mfe-react/` → `packages/mfe-react-core/` (`git mv`)
- Modify: `packages/mfe-react-core/package.json` (nome, react como peer, sem dev-server)
- Create: `packages/mfe-react-core/src/stageParcel.tsx`
- Create: `packages/mfe-react-core/src/index.ts` (superfície pública do núcleo)
- Modify: `packages/mfe-react-core/vitest.config.ts` (nome do projeto → `mfe-react-core`)
- Create: `packages/mfe-react18/package.json` (pin `react@18.3.1`, dep no core, port 9101)
- Create: `packages/mfe-react18/vite.config.ts` (copiado do atual, `serverPort: 9101`, `projectId: 'koba-react'`, entry `src/spa.tsx`)
- Create: `packages/mfe-react18/src/spa.tsx` (reexporta app lifecycles + `stageParcel`)
- Create: `packages/mfe-react-core/src/__tests__/stageParcel.test.tsx`

**Interfaces:**
- `mfe-react-core` exporta: os componentes atuais (`RootComponent`, `CompareStage`, etc.), um factory `createReactLifecycles({ React, ReactDOMClient })` que devolve os lifecycles de **application** (o que `spa.tsx` monta hoje), e `createStageParcel({ React, ReactDOMClient })` que devolve o objeto de **parcel** renderizando só `CompareStage`.
- `react`/`react-dom`/`single-spa-react` viram **peerDependencies** do core (a casca injeta a versão concreta).
- Casca `@koba/mfe-react18`: `src/spa.tsx` importa `React`/`ReactDOMClient` reais, chama os factories do core e reexporta `bootstrap/mount/unmount` (application) + `stageParcel` (parcel).

**Racional do parcel React:** `singleSpaReact({ React, ReactDOMClient, rootComponent })` devolve um objeto com `bootstrap/mount/unmount` que serve como **parcel config** para `mountRootParcel`. O `rootComponent` do parcel lê `componentKey` das props do parcel, encontra o componente no `kobaCatalog` (passado também via props) e renderiza `<CompareStage component={...} />`. Props/slots continuam chegando pelo `COMPARE_STATE_EVENT` (Decisão de implementação acima).

- [ ] **Step 1: Mover o núcleo e ajustar o package**

```bash
cd /Users/user/Documents/projects/Koba
git mv packages/mfe-react packages/mfe-react-core
```

`packages/mfe-react-core/package.json`:
- `"name": "@koba/mfe-react-core"`
- Remover `scripts.dev` (núcleo não sobe dev-server isolado — não tem versão de react própria).
- Mover `react`, `react-dom`, `single-spa-react` de `dependencies` para `peerDependencies`.
- Manter `@koba/contract`, `@gol-smiles/tangerina-react` (link:) e os `@types/*`, `typescript`, `vite`, `vite-plugin-single-spa` em dev (o core ainda compila em teste).

`packages/mfe-react-core/vitest.config.ts`: trocar `name: 'mfe-react'` por `name: 'mfe-react-core'`.

Remover o `src/spa.tsx` do core (a casca é dona da entrada single-spa): `git rm packages/mfe-react-core/src/spa.tsx` — o teste de contrato `mfe-entries` será reapontado na Task 1.4.

- [ ] **Step 2: Superfície pública e factories do core**

Criar `packages/mfe-react-core/src/index.ts`:

```ts
export { RootComponent } from './root.component';
export { CompareStage } from './components/CompareStage';
export { createReactLifecycles } from './lifecycles';
export { createStageParcel } from './stageParcel';
export type { CatalogComponent } from './types/catalog.types';
```

Criar `packages/mfe-react-core/src/lifecycles.ts` extraindo o que hoje está inline no `spa.tsx` (application):

```tsx
import type ReactNamespace from 'react';
import type ReactDOMClientNamespace from 'react-dom/client';
import singleSpaReact from 'single-spa-react';
import { RootComponent } from './root.component';

interface ReactDeps {
  React: typeof ReactNamespace;
  ReactDOMClient: typeof ReactDOMClientNamespace;
}

export const createReactLifecycles = ({ React, ReactDOMClient }: ReactDeps) =>
  singleSpaReact({
    React,
    ReactDOMClient,
    rootComponent: RootComponent,
    errorBoundary: (error) => <div className="koba-react-mfe__error">{String(error)}</div>
  });
```

Criar `packages/mfe-react-core/src/stageParcel.tsx`:

```tsx
import type ReactNamespace from 'react';
import type ReactDOMClientNamespace from 'react-dom/client';
import singleSpaReact from 'single-spa-react';
import { CompareStage } from './components/CompareStage';
import type { CatalogComponent } from './types/catalog.types';

interface ReactDeps {
  React: typeof ReactNamespace;
  ReactDOMClient: typeof ReactDOMClientNamespace;
}

interface StageParcelProps {
  componentKey: string;
  catalog: readonly CatalogComponent[];
}

const StageRoot = ({ componentKey, catalog }: StageParcelProps) => {
  const component = catalog.find((entry) => entry.key === componentKey);
  return component ? <CompareStage key={component.key} component={component} /> : null;
};

export const createStageParcel = ({ React, ReactDOMClient }: ReactDeps) =>
  singleSpaReact({
    React,
    ReactDOMClient,
    rootComponent: StageRoot,
    errorBoundary: (error) => <div className="koba-react-mfe__error">{String(error)}</div>
  });
```

- [ ] **Step 3: Casca `mfe-react18`**

`packages/mfe-react18/package.json`:

```json
{
  "name": "@koba/mfe-react18",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": { "dev": "vite", "build": "vite build" },
  "dependencies": {
    "@koba/contract": "workspace:*",
    "@koba/mfe-react-core": "workspace:*",
    "@gol-smiles/tangerina-react": "link:../../../tangerina-web-core/packages/components-react",
    "react": "18.3.1",
    "react-dom": "18.3.1",
    "single-spa-react": "^6.0.2"
  },
  "devDependencies": {
    "@types/react": "^18.3.12",
    "@types/react-dom": "^18.3.1",
    "typescript": "^5.9.3",
    "vite": "^8.1.4",
    "vite-plugin-single-spa": "^2.1.1"
  }
}
```

`packages/mfe-react18/vite.config.ts`: cópia do atual (`serverPort: 9101`, `projectId: 'koba-react'`, `spaEntryPoints: 'src/spa.tsx'`). Acrescentar ao `optimizeDeps.exclude` o `@koba/mfe-react-core` e garantir `server.fs.allow` cobrindo a raiz do workspace (o `searchForWorkspaceRoot` já cobre — o core é workspace dep compilado como fonte).

`packages/mfe-react18/src/spa.tsx`:

```tsx
import React from 'react';
import ReactDOMClient from 'react-dom/client';
import { cssLifecycleFactory } from 'vite-plugin-single-spa/ex';
import { createReactLifecycles, createStageParcel } from '@koba/mfe-react-core';

const reactLifecycles = createReactLifecycles({ React, ReactDOMClient });
const cssLifecycles = cssLifecycleFactory('spa');

export const bootstrap = [cssLifecycles.bootstrap, reactLifecycles.bootstrap];
export const mount = [cssLifecycles.mount, reactLifecycles.mount];
export const unmount = [cssLifecycles.unmount, reactLifecycles.unmount];

export const stageParcel = createStageParcel({ React, ReactDOMClient });
```

- [ ] **Step 4: Teste do parcel no core**

Criar `packages/mfe-react-core/src/__tests__/stageParcel.test.tsx` (usa React/ReactDOM do próprio core em dev — os `@types` e o react resolvido em teste vêm do core via peer + hoist; se o Vitest do projeto core não resolver react, inline via `server.deps` como o mfe-angular faz):

```tsx
import React from 'react';
import * as ReactDOMClient from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { createStageParcel } from '../stageParcel';
import type { CatalogComponent } from '../types/catalog.types';

const BUTTON: CatalogComponent = {
  key: 'button-icon', tag: 'tgr-button-icon', name: 'Button Icon', description: '',
  reactExport: 'TgrButtonIcon',
  props: [], events: [], slots: [{ name: '', defaultContent: '<svg></svg>' }],
  initialArgs: {}
};

afterEach(() => { document.body.innerHTML = ''; });

describe('createStageParcel', () => {
  it('expõe os 4 lifecycles do parcel', () => {
    const parcel = createStageParcel({ React, ReactDOMClient });
    expect(typeof parcel.bootstrap).toBe('function');
    expect(typeof parcel.mount).toBe('function');
    expect(typeof parcel.unmount).toBe('function');
    expect(typeof parcel.update).toBe('function');
  });

  it('monta o CompareStage do componente no domElement e desmonta limpo', async () => {
    const parcel = createStageParcel({ React, ReactDOMClient });
    const host = document.createElement('div');
    document.body.appendChild(host);

    await parcel.bootstrap({});
    await parcel.mount({ domElement: host, componentKey: 'button-icon', catalog: [BUTTON] });
    expect(host.querySelector('.koba-react-compare')).not.toBeNull();

    await parcel.unmount({ domElement: host });
    expect(host.querySelector('.koba-react-compare')).toBeNull();
  });
});
```

Se o Vitest do core não achar `react`/`react-dom` (agora peer), adicionar no `packages/mfe-react-core/vitest.config.ts` um `resolve.dedupe: ['react', 'react-dom']` e, se necessário, `test.server.deps.inline: ['@gol-smiles/tangerina-react']`. Documentar o que foi preciso.

- [ ] **Step 5: Instalar e rodar**

```bash
cd /Users/user/Documents/projects/Koba
pnpm install
pnpm vitest run --project mfe-react-core
```

Esperado: os testes movidos do antigo `mfe-react` + `stageParcel` passam sob o nome de projeto `mfe-react-core`.

- [ ] **Step 6: Commit**

```bash
cd /Users/user/Documents/projects/Koba
git add packages/mfe-react-core packages/mfe-react18 pnpm-lock.yaml
git commit -m "refactor(mfe-react): extrai mfe-react-core e cria casca mfe-react18 com stageParcel"
```

---

### Task 1.3: Extrair `mfe-angular-core` e criar a casca `mfe-angular20`

**Files:**
- Rename: `packages/mfe-angular/` → `packages/mfe-angular-core/` (`git mv`)
- Modify: `packages/mfe-angular-core/package.json` (nome, `@angular/*` como peer, sem dev-server)
- Create: `packages/mfe-angular-core/src/stageParcel.ts` (parcel manual)
- Create: `packages/mfe-angular-core/src/index.ts`
- Modify: `packages/mfe-angular-core/vitest.config.ts` (`name: 'mfe-angular-core'`)
- Create: `packages/mfe-angular20/package.json` (pin `@angular/*@20`, port 9102)
- Create: `packages/mfe-angular20/vite.config.ts` + `vite-plugins/angular-partial-linker` (mover/reaproveitar do atual)
- Create: `packages/mfe-angular20/src/spa.ts` (reexporta lifecycles + `stageParcel`)
- Create: `packages/mfe-angular-core/src/app/__tests__/stageParcel.test.ts`

**Interfaces:**
- `mfe-angular-core` exporta: `AppComponent`, `CompareStageComponent`, `appConfig`, `kobaCatalog`/`kobaIsCompare`, `createAngularLifecycles(deps)` (application, o que `spa.ts` faz hoje) e `createStageParcel(deps)` (parcel manual).
- `@angular/*`, `rxjs`, `zone.js` viram **peerDependencies** do core.

**Parcel Angular manual** — objeto `{ bootstrap, mount, unmount, update }`:
- `bootstrap`: `publishFacade(globalThis)` (idêntico ao `spa.ts` atual).
- `mount(props)`: seta `kobaCatalog`/`kobaIsCompare`; cria host `<koba-angular-root>` dentro de `props.domElement`; `bootstrapApplication(AppComponent, appConfig)`; guarda o `ApplicationRef`. `AppComponent` já resolve `compare-stage` pelo `kobaIsCompare()` + rota — reaproveita o fluxo atual sem duplicar.
- `unmount`: `applicationRef.destroy()`, remove host.
- `update`: no-op resolvido (props/slots via `COMPARE_STATE_EVENT`).

- [ ] **Step 1: Mover o núcleo e ajustar o package**

```bash
cd /Users/user/Documents/projects/Koba
git mv packages/mfe-angular packages/mfe-angular-core
git rm packages/mfe-angular-core/src/spa.ts
```

`packages/mfe-angular-core/package.json`: `"name": "@koba/mfe-angular-core"`; remover `scripts.dev`; mover `@angular/common`, `@angular/compiler`, `@angular/core`, `@angular/platform-browser`, `rxjs`, `zone.js`, `tslib` para `peerDependencies`; manter devDeps de build/teste.

`packages/mfe-angular-core/vitest.config.ts`: `name: 'mfe-angular-core'`.

Mover o `vite-plugins/angular-partial-linker` para um local compartilhável (ou copiá-lo para a casca) — decidir na implementação; o core precisa dele em teste, a casca em dev/build.

- [ ] **Step 2: `index.ts`, `createAngularLifecycles` e `stageParcel.ts`**

Criar `packages/mfe-angular-core/src/lifecycles.ts` com `createAngularLifecycles()` reproduzindo o `spa.ts` atual (`bootstrap`/`mount`/`unmount` de application, montando no container `single-spa-application:<name>`).

Criar `packages/mfe-angular-core/src/stageParcel.ts`:

```ts
import 'zone.js';
import { publishFacade } from '@angular/compiler';
import type { ApplicationRef } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { AppComponent } from './app/app.component';
import { appConfig } from './app/app.config';
import { kobaCatalog, kobaIsCompare } from './app/koba-context';
import type { CatalogComponent } from './app/types/catalog.types';

interface StageParcelProps {
  domElement: HTMLElement;
  componentKey: string;
  catalog: readonly CatalogComponent[];
}

let applicationRef: ApplicationRef | null = null;
let hostElement: HTMLElement | null = null;

export const stageParcel = {
  bootstrap: async (): Promise<void> => {
    publishFacade(globalThis);
  },
  mount: async (props: StageParcelProps): Promise<void> => {
    kobaCatalog.set(props.catalog ?? []);
    kobaIsCompare.set(true);
    hostElement = document.createElement('koba-angular-root');
    props.domElement.appendChild(hostElement);
    applicationRef = await bootstrapApplication(AppComponent, appConfig);
  },
  unmount: async (): Promise<void> => {
    applicationRef?.destroy();
    applicationRef = null;
    hostElement?.remove();
    hostElement = null;
  },
  update: async (): Promise<void> => {}
};

export const createStageParcel = () => stageParcel;
```

> A `/compare` monta o `koba-compare-stage` porque `kobaIsCompare()` é `true` e a rota `/compare/:key` resolve o `componentKey` no `AppComponent`. Como o parcel roda dentro do fluxo de rota atual, isso já funciona — validar no smoke.

`packages/mfe-angular-core/src/index.ts`: reexporta `AppComponent`, `CompareStageComponent`, `appConfig`, `kobaCatalog`, `kobaIsCompare`, `createAngularLifecycles`, `createStageParcel`.

- [ ] **Step 3: Casca `mfe-angular20`**

`package.json` fixando `@angular/*@^20.0.0`, `rxjs@~7.8.0`, `zone.js@~0.15.0`, `@koba/mfe-angular-core: workspace:*`, link do wrapper. `vite.config.ts` copiado do atual (`serverPort: 9102`, `projectId: 'koba-angular'`, `spaEntryPoints: 'src/spa.ts'`).

`packages/mfe-angular20/src/spa.ts`:

```ts
import { createAngularLifecycles, createStageParcel } from '@koba/mfe-angular-core';

const lifecycles = createAngularLifecycles();
export const bootstrap = lifecycles.bootstrap;
export const mount = lifecycles.mount;
export const unmount = lifecycles.unmount;

export const stageParcel = createStageParcel();
```

- [ ] **Step 4: Teste do parcel Angular no core**

Criar `packages/mfe-angular-core/src/app/__tests__/stageParcel.test.ts` verificando os 4 lifecycles e um mount/unmount contra um `domElement` de jsdom (seguir o padrão do `app.component.test.ts` atual para setup de zone/TestBed; se o bootstrap real for pesado em jsdom, cobrir apenas presença dos lifecycles + mount/unmount sem exceção). Documentar a escolha.

- [ ] **Step 5: Instalar e rodar**

```bash
cd /Users/user/Documents/projects/Koba
pnpm install
pnpm vitest run --project mfe-angular-core
```

- [ ] **Step 6: Commit**

```bash
cd /Users/user/Documents/projects/Koba
git add packages/mfe-angular-core packages/mfe-angular20 pnpm-lock.yaml
git commit -m "refactor(mfe-angular): extrai mfe-angular-core e cria casca mfe-angular20 com stageParcel"
```

---

### Task 1.4: `/compare` monta parcels + import map + rotas standalone + contratos

**Files:**
- Modify: `packages/root-config/src/importMap.dev.json` e `importMap.json`
- Modify: `packages/root-config/index.html` (rotas standalone → cascas; painéis `/compare` → hosts de parcel)
- Modify: `packages/root-config/src/compare/compareScreen.ts` (montar 2 parcels)
- Create: `packages/root-config/src/compare/paneMount.ts` (helper de montagem de parcel)
- Modify: `packages/root-config/src/compare/__tests__/compareScreen.test.ts`
- Create: `packages/root-config/src/compare/__tests__/paneMount.test.ts`
- Modify: `tests/contracts/mfe-entries.test.ts` e `tests/contracts/shell-layout.test.ts`
- Modify: `tests/contracts/stage-style-parity.test.ts` (novos caminhos de fonte)

**Interfaces:**
- `paneMount.ts` produz:
  - `mountRuntime(host: HTMLElement, runtimeId: string, componentKey: string, catalog, mountParcel = mountRootParcel): { runtimeId: string; parcel: Parcel }`
  - dado `runtimeId`, resolve `findRuntime(id) ?? default`, `import(spec.module)` (via import map) e `mountParcel(mod.stageParcel, { domElement: host, componentKey, catalog })`.
  - `mountParcel` e o import são injetáveis para teste.
- `compareScreen.ts` consome `mountRuntime` e o `left`/`right` do `CompareState` para montar os dois painéis; re-monta o painel cujo runtime mudou; usa `disposeActiveSession` para desmontar ambos.

- [ ] **Step 1: Import map (4 entradas; Fase 1 usa 2)**

`importMap.dev.json`:

```json
{
  "imports": {
    "@koba/mfe-react18": "http://localhost:9101/src/spa.tsx",
    "@koba/mfe-angular20": "http://localhost:9102/src/spa.ts"
  }
}
```

`importMap.json` (build):

```json
{
  "imports": {
    "@koba/mfe-react18": "/mfe/react18/spa.js",
    "@koba/mfe-angular20": "/mfe/angular20/spa.js"
  }
}
```

Ajustar o `base` de build das cascas (`/mfe/react18/`, `/mfe/angular20/`) e o `scripts/serve-prod.mjs`/`run-stack.mjs` conforme os novos diretórios de saída — verificar esses scripts e atualizar os caminhos (fora do core do plano; incluir no diff).

- [ ] **Step 2: `index.html`**

- Rotas standalone: trocar `@koba/mfe-react` → `@koba/mfe-react18` (linha ~11) e `@koba/mfe-angular` → `@koba/mfe-angular20` (linha ~14).
- Painéis `/compare` (linhas 23-28): remover as duas `<application ...>` e deixar **hosts de parcel** com id estável:

```html
<div class="koba-compare__pane koba-compare__pane--left">
  <div id="koba-compare-pane-left" class="koba-compare__pane-host"></div>
</div>
<div class="koba-compare__pane koba-compare__pane--right">
  <div id="koba-compare-pane-right" class="koba-compare__pane-host"></div>
</div>
```

(As classes `--react`/`--angular` deixam de fazer sentido — o lado agora é por seleção. Atualizar `shell.css` se essas classes carregavam cor fixa.)

- [ ] **Step 3: Testes que falham — `paneMount` e `compareScreen`**

`paneMount.test.ts`: stub de `mountParcel` (retorna `{ unmount: vi.fn().mockResolvedValue(undefined) }`) e de `import`; asserta que `mountRuntime('angular-20', ...)` importa `@koba/mfe-angular20`, chama `mountParcel` com `domElement`/`componentKey`/`catalog`, e que id inválido cai no módulo default.

`compareScreen.test.ts`: atualizar `mountCompareShell` para os novos hosts:

```ts
document.body.innerHTML = `
  <div id="koba-compare-list"></div>
  <div id="koba-compare-detail" hidden>
    <div id="koba-compare-heading"></div>
    <div id="koba-compare-pane-left"></div>
    <div id="koba-compare-pane-right"></div>
    <div id="koba-compare-panel"></div>
    <section id="koba-verify-panel"></section>
  </div>`;
```

Injetar um `mountParcel` fake em `syncCompareScreen` (via parâmetro opcional com default `mountRootParcel`) e asserir:
- monta um parcel no host esquerdo (runtime react-18) e outro no direito (angular-20) para o par default;
- ao publicar um `CompareState` com `left` diferente, o parcel esquerdo é desmontado e um novo é montado (o direito permanece);
- `disposeActiveSession` (troca de componente/saída) desmonta os dois.

- [ ] **Step 4: Rodar e ver falhar**

```bash
cd /Users/user/Documents/projects/Koba && pnpm vitest run --project root-config
```

- [ ] **Step 5: Implementar `paneMount.ts` e fiar no `compareScreen.ts`**

`paneMount.ts`:

```ts
import { mountRootParcel, type Parcel } from 'single-spa';
import { DEFAULT_LEFT, findRuntime, type CatalogComponent } from '@koba/contract';

type ParcelModule = { stageParcel: Parameters<typeof mountRootParcel>[0] };
type Importer = (module: string) => Promise<ParcelModule>;

export interface MountedRuntime {
  runtimeId: string;
  parcel: Parcel;
}

export const mountRuntime = async (
  host: HTMLElement,
  runtimeId: string,
  componentKey: string,
  catalog: readonly CatalogComponent[],
  deps: { mountParcel?: typeof mountRootParcel; importer?: Importer } = {}
): Promise<MountedRuntime> => {
  const mountParcel = deps.mountParcel ?? mountRootParcel;
  const importer = deps.importer ?? ((module) => import(/* @vite-ignore */ module));
  const spec = findRuntime(runtimeId) ?? findRuntime(DEFAULT_LEFT)!;
  const mod = await importer(spec.module);
  const parcel = mountParcel(mod.stageParcel, { domElement: host, componentKey, catalog });
  return { runtimeId: spec.id, parcel };
};
```

No `compareScreen.ts` (`mountCompareDetail`):
- Novos lookups: `#koba-compare-pane-left`, `#koba-compare-pane-right` (acrescentar ao guard).
- Guardar `left`/`right` montados (`MountedRuntime | undefined` cada).
- Montagem inicial: `mountRuntime(leftHost, initialState.left, component.key, catalog)` e idem right.
- No `stateListener`, além de atualizar `currentState`: se `detail.left !== mounted.left`, `await parcel.unmount()` + re-`mountRuntime`; idem right. (Comparar por runtimeId; props/slots não remontam — fluem pelo evento.)
- No dispose: `await left?.parcel.unmount(); await right?.parcel.unmount();` além do que já existe.
- `catalog` precisa chegar a `mountCompareDetail` — hoje `syncCompareScreen` já tem o `catalog`; passar adiante nos `CompareDetailContainers` ou como arg extra.

- [ ] **Step 6: Contratos cross-cutting**

- `tests/contracts/mfe-entries.test.ts`: reapontar os caminhos para `packages/mfe-react18/src/spa.tsx` e `packages/mfe-angular20/src/spa.ts`; acrescentar assert de que cada casca exporta `stageParcel`. Acrescentar invariante nova: **todo `RuntimeSpec.module` do `RUNTIME_CATALOG` existe no `importMap.dev.json`** (ler o JSON e cruzar).
- `tests/contracts/shell-layout.test.ts`: o layout de `/compare` agora tem `#koba-compare-pane-left` e `#koba-compare-pane-right` em vez das duas `<application>`; ajustar as asserções. Rotas standalone referenciam `@koba/mfe-react18`/`@koba/mfe-angular20`.
- `tests/contracts/stage-style-parity.test.ts`: atualizar os `readSource` para os novos caminhos (`mfe-react-core`, `mfe-angular-core`).

- [ ] **Step 7: Suíte inteira verde**

```bash
cd /Users/user/Documents/projects/Koba && pnpm test
```

Esperado: PASS nos projetos `contract`, `mfe-react-core`, `mfe-angular-core`, `root-config`, `contracts`.

- [ ] **Step 8: Smoke manual da Fase 1**

```bash
cd /Users/user/Documents/projects/Koba && pnpm dev
```

Abrir `http://localhost:9000/compare/button-icon`. Esperado: dois painéis (React 18 à esquerda, Angular 20 à direita) idênticos ao comportamento atual; mexer nas props reflete nos dois; `/react` e `/angular` standalone seguem funcionando. **Nada mudou visualmente** — só a mecânica (parcels).

- [ ] **Step 9: Commit**

```bash
cd /Users/user/Documents/projects/Koba
git add packages/root-config tests/contracts scripts
git commit -m "refactor(compare): monta a /compare com parcels e catálogo de 2 runtimes"
```

---

# Fase 2 — Eixo de versão na UI (seletores + left/right no state/URL)

Ainda 2 runtimes. Adiciona os dois `<select>` e o cabeçalho do par. A partir daqui o usuário escolhe o que testar.

### Task 2.1: Seletores de runtime no painel + cabeçalho do par

**Files:**
- Create: `packages/root-config/src/compare/runtimeSelectors.ts`
- Create: `packages/root-config/src/compare/__tests__/runtimeSelectors.test.ts`
- Modify: `packages/root-config/src/compare/compareScreen.ts` (renderizar seletores + cabeçalho do par; publicar `left`/`right`)
- Modify: `packages/root-config/index.html` (host dos seletores, se separado do painel)
- Modify: `packages/root-config/src/styles/shell.css`
- Modify: `packages/root-config/src/compare/__tests__/compareScreen.test.ts`

**Interfaces:**
- `renderRuntimeSelectors(container, state, onChange)`:
  - dois `<select>` (`[data-runtime="left"]`, `[data-runtime="right"]`) populados de `RUNTIME_CATALOG` (option `value=id`, texto `label`), com o `id` atual selecionado;
  - `change` chama `onChange({ ...state, left|right: novoId })`.
- Cabeçalho do detalhe mostra o par: `"React 18 × Angular 20"` derivado de `findRuntime(state.left).label` / `.right`.

- [ ] **Step 1: Testes que falham** — `renderRuntimeSelectors` popula ambos os selects do catálogo, marca o id atual, e `change` no select esquerdo dispara `onChange` com `left` novo e `right` intacto. No `compareScreen.test.ts`, asserir que trocar o select esquerdo publica um `CompareState` com o novo `left` e **remonta apenas o painel esquerdo** (reusa o fake `mountParcel` da Task 1.4).

- [ ] **Step 2: Rodar e ver falhar.**

```bash
cd /Users/user/Documents/projects/Koba && pnpm vitest run --project root-config
```

- [ ] **Step 3: Implementar** `runtimeSelectors.ts` (template string + listeners, idiom do `comparePanel.ts`); fiar em `mountCompareDetail`: renderizar seletores acima do painel de props, `onChange` → `publishCompareState`; atualizar `renderHeading` para incluir o par. O `stateListener` da Task 1.4 já cuida da remontagem por troca de runtime.

- [ ] **Step 4: CSS** dos seletores (seguir tokens do `shell.css`, `grid-column: 2` como o `verifyPanel`).

- [ ] **Step 5: Suíte verde + smoke** — trocar `left` para `angular-20` deixa os dois painéis Angular; cabeçalho reflete o par; URL carrega `left`/`right`; link compartilhado reabre o mesmo par.

```bash
cd /Users/user/Documents/projects/Koba && pnpm test
```

- [ ] **Step 6: Commit**

```bash
cd /Users/user/Documents/projects/Koba
git add packages/root-config
git commit -m "feat(compare): seletores de runtime por painel e cabecalho do par"
```

---

### Task 2.2: `verifyPanel` ciente do runtime (semente de teste)

**Files:**
- Modify: `packages/root-config/src/compare/verifyPanel.ts` (incluir `left`/`right` no payload do run)
- Modify: `packages/root-config/src/compare/__tests__/verifyPanel.test.ts`

**Interfaces:** o `getCurrentState()` já devolve `CompareState` com `left`/`right`; o `verifyPanel` passa o par ao `postRun` para o Anemoi rodar a matriz do par selecionado (não mais React18×Angular20 fixo). Ajustar apenas o que for necessário no client/payload e cobrir com teste (o par vai dentro do `compareState`, então pode não exigir mudança de transporte — confirmar lendo `anemoiClient.postRun`).

- [ ] **Step 1-5:** ciclo TDD + commit `feat(compare): verifyPanel usa o par de runtimes selecionado`.

---

# Fase 3 — Novas versões (React 19 + Angular 19)

Cascas finas + entradas no catálogo/import map. Núcleo intacto.

### Task 3.1: Casca `mfe-react19` (porta 9111)

**Files:**
- Create: `packages/mfe-react19/package.json` (pin `react@19`, `react-dom@19`, `@types/react@19`, dep no `@koba/mfe-react-core`, port 9111)
- Create: `packages/mfe-react19/vite.config.ts` (`serverPort: 9111`, `projectId: 'koba-react19'`, base build `/mfe/react19/`)
- Create: `packages/mfe-react19/src/spa.tsx` (idêntico ao da casca 18, com react 19)
- Modify: `packages/contract/src/runtimeCatalog.ts` (inserir `react-19` **antes** de `react-18`)
- Modify: `packages/root-config/src/importMap.dev.json` + `importMap.json` (entrada `@koba/mfe-react19`)
- Modify: `tests/contracts/mfe-entries.test.ts` (nova casca exporta `stageParcel`; módulo no import map)

**Riscos:** peer range do `@gol-smiles/tangerina-react` precisa cobrir React 19 — se não cobrir, é **resultado de teste válido**, não bug do Koba (registrar). Dois Reacts na mesma página coexistem (grafos isolados por casca).

- [ ] **Step 1: Inverter default via catálogo** — inserir `{ id: 'react-19', ... }` na frente de `react-18`. Isso migra `DEFAULT_LEFT` para `react-19` automaticamente (Task 1.1). Rodar `pnpm vitest run --project contract` e confirmar que os testes de default agora esperam `react-19` — ajustar as asserções que fixavam `react-18` como default.

- [ ] **Step 2:** criar casca + import map + `pnpm install`.

- [ ] **Step 3: Suíte de paridade parametrizada** — garantir que a suíte de stage do `mfe-react-core` roda o mesmo conjunto para a nova casca (o core é o mesmo; o que muda é a versão resolvida). Se houver teste que dependa de versão, parametrizar.

- [ ] **Step 4:** `pnpm test` verde + smoke em `http://localhost:9000/compare/button-icon` com `left=react-19`.

- [ ] **Step 5: Commit** `feat(compare): adiciona runtime React 19 (casca mfe-react19)`.

---

### Task 3.2: Casca `mfe-angular19` (porta 9121)

**Files:** análogos à Task 3.1, com `@angular/*@^19`, `serverPort: 9121`, `projectId: 'koba-angular19'`, base build `/mfe/angular19/`, entrada `angular-19` no catálogo (após `angular-20` ou antes, sem afetar o default `angular-20` — manter `angular-20` como o primeiro `angular` do catálogo para preservar `DEFAULT_RIGHT`).

**Risco Angular:** compatibilidade do wrapper `@gol-smiles/tangerina-angular` com Angular 19 (bindings/diretivas geradas pelo Stencil). Incompat. detectada = resultado de teste.

- [ ] **Step 1-5:** ciclo análogo + commit `feat(compare): adiciona runtime Angular 19 (casca mfe-angular19)`.

---

## Verificação final (fim da Fase 3)

- [ ] `pnpm test` — todos os projetos verdes; cobertura ≥ 80%.
- [ ] `pnpm dev` — os 5 dev-servers sobem (`pnpm -r --parallel dev`): root-config 9000, react18 9101, react19 9111, angular20 9102, angular19 9121.
- [ ] Smoke da matriz: para cada par notável — `react-19 × angular-20` (default), `react-18 × react-19` (mesmo framework, majors diferentes), `angular-19 × angular-20` — os dois painéis renderizam, props/slots dirigem ambos, o cabeçalho mostra o par, a URL reabre o par, e o botão Verificar dispara a matriz do par.
- [ ] `pnpm build` — as 4 cascas buildam nos caminhos `/mfe/<runtime>/`; `serve:prod` serve o import map de build.

## Notas de rollout

Cada Fase é mergeável isolada com testes verdes. Fase 1 não muda UX (baixo risco, valida a arquitetura de parcels). Fase 2 entrega o valor visível (escolher o que testar). Fase 3 é aditiva (cascas finas). Ordem entre 3.1 e 3.2 é livre.
