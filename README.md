# Koba

Orquestrador Single-SPA para validação dos componentes do Design System Tangerina (`tangerina-web-core`) rodando nativamente em micro-frontends React e Angular.

## Arquitetura

| Pacote              | Porta | Descrição                                                            |
| ------------------- | ----- | -------------------------------------------------------------------- |
| `@koba/root-config` | 9000  | Root config Single-SPA (shell, nav, import maps, CSS global do DS)   |
| `@koba/mfe-react`   | 9101  | Micro-frontend React 18 consumindo `@gol-smiles/tangerina-react`     |
| `@koba/mfe-angular` | 9102  | Micro-frontend Angular 20 consumindo `@gol-smiles/tangerina-angular` |

Os wrappers do DS são consumidos via protocolo `link:` apontando para o checkout local de `../tangerina-web-core`. Módulos nativos ESM com import maps (sem SystemJS).

## Pré-requisito

O `tangerina-web-core` precisa estar buildado com componentes (a `main` atual não possui nenhum). Faça checkout de uma branch com componentes e rode:

```bash
pnpm ds:build
```

Observação: o build de types do wrapper React (`tsup --dts`) falha por um conflito de tipo (`ariaLabel`) no próprio DS; o JS é emitido normalmente e o Koba declara os types localmente em `packages/mfe-react/src/types/tangerina-react.d.ts`.

## Uso

```bash
pnpm install
pnpm dev            # shell em http://localhost:9000
pnpm test           # suíte de testes unitários e de contrato
pnpm test:watch     # testes em modo watch
pnpm build
pnpm serve:prod     # build de produção em http://localhost:9000
```

## Testes

Vitest multi-projeto na raiz, com quatro projetos:

| Projeto       | Escopo                                                                                                                                                                          |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `root-config` | Estado da comparação (parse/serialize/debounce da URL), painel de propriedades, sincronização da tela `/compare`, invariantes do catálogo                                       |
| `mfe-react`   | Hooks e componentes React (Testing Library) com o wrapper `TgrButton` mockado                                                                                                   |
| `mfe-angular` | Serviços com signals, roteamento interno e `CompareStageComponent` renderizando o wrapper real via TestBed (Analog)                                                             |
| `contracts`   | Paridade do `parseCompareState` entre shell/React/Angular, layout do `index.html` (cada rota monta o MFE correto com as props corretas) e isolamento dos wrappers por framework |

Os testes de contrato garantem que cada micro-frontend consome apenas o wrapper do seu framework e que o shell aponta cada rota para a application certa.
