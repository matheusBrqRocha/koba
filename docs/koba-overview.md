# Koba — visão geral atualizada

> Atualizado em 5 de agosto de 2026. Este documento resume o produto e aponta para as
> fontes detalhadas do repositório; instruções operacionais completas permanecem em
> [Como usar o Koba](how-to-use.md).

## Resumo executivo

O Koba é a bancada de integração e validação do Tangerina Design System. Ele comprova se
os Web Components e seus wrappers funcionam em consumidores reais — Web Component puro,
React 18 e Angular 20 — com o mesmo artefato, estado e ambiente.

Seu público principal é Dev e QA. O Dev prepara a origem, o artefato, o ambiente e os
cenários; QA recebe o Koba já iniciado ou com o build servido, confirma a proveniência
exibida e executa a homologação sem precisar editar código ou escolher pacotes.

A direção de produto é substituir o antigo Sample Web por uma ferramenta mais segura,
reproduzível e diagnóstica. Essa substituição ainda não está encerrada: o Koba já oferece
comparação entre runtimes, origem controlada, contexto global, cenários e gates automatizados
de acessibilidade, mas ainda precisa ampliar a cobertura de componentes e composições.

O Koba não substitui o Storybook. O Storybook documenta API, variantes, stories, Controls
e exemplos isolados; o Koba valida integração, paridade, eventos, jornadas e comportamento
próximo do consumo real.

## O que o Koba responde

- O componente puro funciona com o artefato selecionado?
- Os wrappers React e Angular preservam propriedades, slots, eventos e comportamento?
- Os três runtimes apresentam diferenças visuais ou funcionais sob o mesmo estado?
- O componente continua correto ao variar marca, tema, locale, viewport e grid?
- Uma composição realista permanece íntegra, acessível e reproduzível entre runtimes?
- Qual origem, versão e conjunto de pacotes produziram a evidência observada?

## Papéis no fluxo

| Papel | Responsabilidade |
| --- | --- |
| Dev | Prepara checkout ou profile, compila o DS, inicia o Koba, corrige bloqueios e entrega URL, origem e fingerprint. |
| QA | Recebe o ambiente pronto, confirma a origem, escolhe runtime e contexto, executa a validação e registra evidências. |
| Storybook | Permanece como fonte canônica de API, variantes, stories, Controls e exemplos isolados. |

Em desenvolvimento, a origem pode ser trocada pela interface. Em um build entregue a QA,
a origem é congelada e sua barra funciona como evidência somente leitura.

## Capacidades implementadas

### Origem e proveniência do Design System

- checkout local ou profile publicado com cinco pacotes versionados em conjunto;
- resolução e validação da origem antes de iniciar os runtimes;
- troca transacional com rollback quando a nova geração não fica saudável;
- identidade da geração por origem, versões e fingerprint imutável;
- indicação de branch, commit e estado limpo ou sujo para checkout local;
- proteção contra mistura de pacotes pertencentes a gerações diferentes;
- build somente leitura, sem alterar a seleção persistida pelo Dev.

### Manifesto e inventário

O `/koba-manifest.json` normaliza metadata, disponibilidade e proveniência do artefato. Ele
informa componentes totais, bindings executáveis em WC/React/Angular, props, eventos,
slots, presets, diagnósticos e links de referência para o Storybook.

A rota `/inventory` cruza o snapshot das 97 tags do Sample Web com a presença no catálogo,
classificando cada item como disponível ou somente no Sample. Separadamente, o manifesto e
as telas de validação distinguem `ready`, `partial` e `unavailable` e explicam os runtimes
ausentes no artefato ativo.

### Runtimes reais

- `/wc/:componentKey`: Custom Element direto, sem wrapper;
- `/react/:componentKey`: wrapper `@gol-smiles/tangerina-react` em React 18;
- `/angular/:componentKey`: wrapper `@gol-smiles/tangerina-angular` em Angular 20;
- lifecycle Single-SPA independente para cada integração;
- isolamento de dependências e lifecycle de estilos por micro-frontend;
- registro compartilhado de Custom Elements sem duplicar a definição do componente.

### Comparação lado a lado

Em `/compare/:componentKey`, o Web Component puro aparece primeiro como baseline, seguido
por React e Angular. Um único painel fornece o mesmo estado aos três consumidores. Cada
runtime possui captura de eventos própria, mas usa o mesmo contrato visual e de payload.

Essa tela ajuda a separar três classes de problema:

1. falha no próprio Web Component;
2. divergência introduzida por um wrapper;
3. problema de integração ou ambiente compartilhado.

O painel **Verificar** integra o Anemoi de forma fail-soft para comparar React × Angular e,
quando disponível, apresentar o resultado e o link da galeria. O Web Component permanece
como baseline visual do Koba, mas ainda não participa dessa execução do Anemoi. A ação só
fica habilitada com GOL, tema claro, `pt-BR`, janela atual, grid desligado e React + Angular
participantes; o serviço ainda não recebe WC nem o restante do contexto global.

### Ambiente global reproduzível

A área **Ambiente de validação** controla:

- marca GOL, Smiles ou Clube Smiles;
- tema claro ou escuro;
- locale do componente em `pt-BR`, `en-US` ou `es`;
- runtimes ativos, quando a rota permite seleção múltipla;
- grid diagnóstico;
- viewport na janela atual ou em presets reais de 390 × 844, 768 × 1024 e
  1440 × 900 pixels CSS.

O estado v3 é preservado na URL, navegação, reload e histórico. Presets fixos executam em
iframe same-origin e confirmam o snapshot apenas após o settlement correspondente. Eles
validam integração e breakpoints; não emulam hardware ou dispositivo.

### Cenários declarativos

As rotas `/scenarios` e `/scenarios/:key` executam composições mantidas pelo próprio Koba.
Uma definition é validada e compilada para WC, React e Angular; cada runtime recebe um plano
nativo, imutável e com fingerprint. Entrada inválida ou binding ausente bloqueia a execução
sem produzir plano parcial.

No detalhe, exatamente uma runtime é montada por vez. O shell coordena troca de runtime,
foco, ambiente, retries, eventos e settlements. Em viewport fixa, o parent mantém a URL e
o child executa a composição, com protocolo fechado e correlação por sessão e revisão.

O catálogo inicial contém `card-action-smoke`, que exercita card, conteúdo em slot, heading,
texto, botões, loading, locale, eventos e nomes acessíveis.

### Eventos, foco e evidência

- Event Inspectors recebem apenas eventos reais da execução ativa;
- cada entrada é correlacionada a artefato, cenário, runtime, revisão, plano, nó e componente;
- troca de runtime ou retry limpa evidência antiga;
- mudança de ambiente preserva a lista quando a árvore continua válida;
- foco e anúncios são coordenados para evitar saltos, repetições e conteúdo stale;
- estados bloqueados informam diagnósticos estáveis sem montar uma runtime parcial.

### Acessibilidade e qualidade

O Koba possui seis projetos Vitest. Há testes para navegação por teclado, foco, landmarks,
nomes acessíveis, axe, mobile, forced colors, reduced motion, parent e iframe. A suíte Playwright
cobre Chromium, Firefox e WebKit onde os presets exigem validação entre navegadores.

Na validação associada ao commit `8bf4a36`, foram aprovados 880 testes Vitest em 94
arquivos, além da cobertura Playwright/axe. Validação manual com VoiceOver em hardware real
continua recomendada antes de uma certificação completa.

## Mapa de navegação

| Rota | Finalidade |
| --- | --- |
| `/` | Entrada e orientação para os fluxos principais. |
| `/inventory` | Cobertura do Sample Web e disponibilidade do artefato ativo. |
| `/wc/:componentKey` | Validação do Web Component puro. |
| `/react/:componentKey` | Validação do wrapper React. |
| `/angular/:componentKey` | Validação do wrapper Angular. |
| `/compare/:componentKey` | Baseline WC e comparação simultânea com React e Angular. |
| `/scenarios` | Catálogo de composições executáveis. |
| `/scenarios/:key?runtime=wc` | Validação detalhada de um cenário em uma runtime por vez. |

## Arquitetura atual

| Processo ou pacote | Porta | Responsabilidade |
| --- | ---: | --- |
| Controller da origem | 8999 | Resolve, troca e identifica a geração do Design System. |
| `@koba/root-config` | 9000 | Shell Single-SPA, navegação, contexto, manifesto, comparação e cenários. |
| `@koba/mfe-react` | 9101 | Consumidor React 18 do wrapper Tangerina. |
| `@koba/mfe-angular` | 9102 | Consumidor Angular 20 do wrapper Tangerina. |
| `@koba/mfe-wc` | 9103 | Consumidor TypeScript/DOM do Custom Element direto. |
| Anemoi | 9200 | Serviço auxiliar usado pela stack completa de validação. |

O monorepo também possui `@koba/contract`, responsável por estado compartilhado,
manifesto, eventos e protocolo de cenários. Os módulos são ESM e o shell usa import maps
nativos, sem SystemJS.

```mermaid
flowchart LR
  DS["Tangerina DS<br/>checkout ou profile"] --> SRC["Controller da origem<br/>manifesto + fingerprint"]
  SRC --> SHELL["Koba root-config<br/>Single-SPA"]
  SHELL --> WC["Web Component puro"]
  SHELL --> REACT["Wrapper React"]
  SHELL --> ANGULAR["Wrapper Angular"]
  WC --> EVIDENCE["Paridade, eventos e evidência"]
  REACT --> EVIDENCE
  ANGULAR --> EVIDENCE
  EVIDENCE --> QA["Validação Dev e QA"]
```

## Operação essencial

Ambiente completo para desenvolvimento:

```bash
pnpm stack
```

Quando o DS já estiver compilado:

```bash
SKIP_DS_BUILD=1 pnpm stack
```

Validação antes da entrega:

```bash
pnpm test
pnpm test:a11y
pnpm build --profile <id-do-profile>
pnpm serve:prod
```

O runner da stack administra as portas 8999, 9000, 9101, 9102, 9103 e 9200, encerra
processos pertencentes ao Koba/Anemoi e preserva aplicações estrangeiras.

## Koba, Sample Web e Storybook

| Necessidade | Koba | Sample Web | Storybook |
| --- | --- | --- | --- |
| Integração WC/React/Angular real | Responsabilidade principal | Parcial | Não é o foco |
| Paridade entre wrappers | Lado a lado e correlacionada | Limitada | Instâncias separadas |
| Jornadas e composições | Cenários declarativos | Exemplos manuais | Stories isoladas |
| Origem e fingerprint do artefato | Explícitos | Limitados | Dependem da publicação |
| Estado reproduzível por URL | Ambiente e execução | Limitado | Por story/controls |
| API, variantes e documentação | Apenas referência externa | Não canônico | Responsabilidade principal |

O critério para aposentar o Sample Web não é copiar suas telas, mas cobrir suas composições
relevantes com validações reproduzíveis e diagnósticos melhores.

## Limites e próximos passos

### Próximos passos aprovados

- adicionar interações nomeadas e estado próprio de cenário;
- migrar as nove composições restantes do Sample Web, começando por empty state, loading e
  formulários conforme a cobertura do artefato;
- implementar comparação de cenários com namespaces acessíveis;
- ampliar certificação e matriz de evidência;
- migrar composições restantes com overlays quando os contratos necessários existirem;
- ampliar a matriz WC/React/Angular × locales × viewport fluido/fixo;
- executar zoom de texto e spot-check manual com VoiceOver em hardware real.

### Ideias exploratórias ainda não priorizadas

- revisar a taxonomia global de navegação entre destinos e tarefas de QA;
- evoluir o Diagnostic Lab com drift de contrato, inspeção de slots, lifecycle/leaks,
  console e rede, replay, Bug Capsule, profiler, fuzzing, flakiness e CLI headless;
- definir uma estratégia de publicação quando houver autorização para ambiente produtivo.

Exemplos de código por linguagem foram deliberadamente removidos do escopo atual. O Koba
também não deve recriar stories, Controls ou um catálogo editorial concorrente ao Storybook.

## Fontes de verdade

- [README](../README.md): posicionamento e arquitetura resumida;
- [Como usar o Koba](how-to-use.md): operação completa para Dev e QA;
- [`koba-manifest` JSON Schema](../config/schemas/koba-manifest.schema.json): contrato do artefato;
- [Definitions de cenários](../packages/root-config/src/scenarios/definitions): conteúdo executável mantido pelo Koba;
- [Testes de contrato](../tests/contracts): invariantes entre pacotes e runtimes;
- [Testes de acessibilidade](../tests/accessibility): Playwright, axe e fluxos assistivos.
