# Koba — Setup & How to Use

> Guia de configuração e execução do Koba. Escrito para ser lido tanto por
> desenvolvedores quanto por agentes de IA. Um agente que só tiver este arquivo
> deve conseguir subir o projeto do zero, entender os pré-requisitos e
> diagnosticar as falhas mais comuns.

## O que é o Koba

Orquestrador **Single-SPA** para validar os componentes do Design System
**Tangerina** (`tangerina-web-core`) rodando **nativamente** dentro de
micro-frontends React e Angular, lado a lado.

Não é um Storybook: enquanto o Storybook renderiza o web component cru isolado,
o Koba renderiza o componente **atravessando os wrappers de cada framework**
(`@gol-smiles/tangerina-react` e `@gol-smiles/tangerina-angular`), para caçar
bugs de integração e de paridade cross-framework.

| Pacote              | Porta | Stack            | Consome                         |
| ------------------- | ----- | ---------------- | ------------------------------- |
| `@koba/root-config` | 9000  | Single-SPA shell | import maps, CSS global do DS   |
| `@koba/mfe-react`   | 9101  | React 18         | `@gol-smiles/tangerina-react`   |
| `@koba/mfe-angular` | 9102  | Angular 20       | `@gol-smiles/tangerina-angular` |

Módulos nativos ESM com import maps (sem SystemJS). Os wrappers do DS são
consumidos via protocolo `link:` apontando para o checkout local de
`../tangerina-web-core`.

## Pré-requisitos (checklist para IA)

Antes de qualquer coisa, garanta cada item abaixo. Ordem importa.

1. **Runtime**
   - Node `>= 24.0.0`
   - pnpm `>= 9.0.0`
   - Verifique: `node -v && pnpm -v`

2. **Repositório irmão `tangerina-web-core` presente e no lugar certo**
   - Deve existir em `../tangerina-web-core` **relativo à raiz do Koba**
     (ou seja, os dois repos são irmãos no mesmo diretório pai).
   - O protocolo `link:` do Koba aponta para esse caminho — se o repo não
     estiver ali, o `pnpm install` falha ao resolver os wrappers do DS.

## Passo a passo — do zero ao shell rodando

```bash
# 1. Na raiz do Koba, com o tangerina-web-core irmão já na branch com componentes
node -v && pnpm -v                 # confirmar Node >=24 e pnpm >=9

# 2. Buildar o Design System (gera os wrappers React e Angular)
pnpm ds:build

# 3. Instalar dependências do monorepo (resolve os link: para o DS buildado)
pnpm install

# 4. Subir tudo em paralelo (shell + os dois MFEs)
pnpm dev
```

Abra **http://localhost:9000** — shell do Single-SPA. A tela `/compare`
mostra o mesmo componente do DS renderizado pelo wrapper React e pelo wrapper
Angular lado a lado.

## Scripts disponíveis

Todos rodam a partir da raiz do monorepo.

| Comando           | O que faz                                                                   |
| ----------------- | --------------------------------------------------------------------------- |
| `pnpm ds:build`   | Builda o `tangerina-web-core` (components + wrappers React/Angular)         |
| `pnpm install`    | Instala deps e resolve os `link:` para o DS local                           |
| `pnpm dev`        | Sobe shell + MFEs em paralelo (`pnpm -r --parallel dev`) — shell em `:9000` |
| `pnpm build`      | Build de produção de todos os pacotes (`pnpm -r build`)                     |
| `pnpm serve:prod` | Serve o build de produção em `:9000` (`scripts/serve-prod.mjs`)             |
| `pnpm test`       | Suíte completa (Vitest, run único)                                          |
| `pnpm test:watch` | Vitest em modo watch                                                        |

## Testes

Vitest multi-projeto configurado na raiz, com quatro projetos:

| Projeto       | Escopo                                                                                                                           |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `root-config` | Estado da comparação (parse/serialize/debounce da URL), painel de propriedades, sync da tela `/compare`, invariantes do catálogo |
| `mfe-react`   | Hooks e componentes React (Testing Library) com o wrapper `TgrButton` mockado                                                    |
| `mfe-angular` | Serviços com signals, roteamento interno e `CompareStageComponent` renderizando o wrapper real via TestBed (Analog)              |
| `contracts`   | Paridade do `parseCompareState` entre shell/React/Angular, layout do `index.html`, isolamento dos wrappers por framework         |

Os testes de contrato garantem que cada MFE consome apenas o wrapper do seu
framework e que o shell aponta cada rota para a application correta.

## Problemas conhecidos & diagnóstico (para IA)

**Sintoma → causa provável → correção.**

- **`pnpm install` falha resolvendo `@gol-smiles/tangerina-*`**
  → `../tangerina-web-core` ausente ou não buildado.
  → Confirme que o repo irmão existe e rode `pnpm ds:build` antes do install.

- **Shell sobe, mas `/compare` aparece sem componentes**
  → `tangerina-web-core` está na branch `main` (sem componentes).
  → Faça checkout de uma branch com componentes e rode `pnpm ds:build` de novo.

- **`build:react` falha durante `pnpm ds:build`**
  → Conflito de tipo (`ariaLabel`) no próprio DS ao gerar types (`tsup --dts`).
  → **É esperado e não bloqueia.** O JS do wrapper é emitido normalmente; o
  Koba declara os types localmente em
  `packages/mfe-react/src/types/tangerina-react.d.ts`. O script `ds:build`
  já engole essa falha (`build:react || true`).

- **Porta 9000/9101/9102 ocupada**
  → Outro processo usando a porta. Encerre-o ou ajuste a porta do pacote
  correspondente.

## Mapa rápido do repositório

```
Koba/
  package.json            # scripts do monorepo (dev, build, test, ds:build, serve:prod)
  pnpm-workspace.yaml      # workspaces do pnpm
  vitest.config.ts         # Vitest multi-projeto (root-config, mfe-react, mfe-angular, contracts)
  scripts/serve-prod.mjs   # serve o build de produção em :9000
  packages/
    root-config/           # shell Single-SPA (:9000), import maps, tela /compare
    mfe-react/             # MFE React 18 (:9101), wrapper tangerina-react
    mfe-angular/           # MFE Angular 20 (:9102), wrapper tangerina-angular
  ../tangerina-web-core/   # IRMÃO — Design System (fonte dos web components e wrappers)
```
