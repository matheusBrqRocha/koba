# Manifesto normalizado do Koba — Design

- **Data:** 2026-07-30
- **Status:** aprovado pelo pedido “Faça isso” após apresentação do recorte
- **Base de código:** `feat/compare-event-inspector`, preservando as entregas locais anteriores

## Objetivo

Substituir o catálogo interno sem versão por um manifesto normalizado e validado
que descreva o artefato Tangerina ativo e a capacidade real de execução de cada
componente em Web Component, React e Angular.

O manifesto é infraestrutura de validação do Koba. Ele não documenta a API para
consumo humano nem reproduz stories, exemplos ou recomendações do Storybook.

## Alternativas consideradas

### A. Envelopar e evoluir o extrator atual — escolhida

Manter `docs.json` como fonte primária, enriquecer o resultado com inspeção dos
entrypoints publicados e com metadata editorial opcional das stories. O
resultado passa a ser um documento versionado, validado e consumido por todas
as telas.

Vantagens:

- preserva os playgrounds genéricos existentes;
- funciona tanto com checkout local quanto com profile publicado;
- detecta wrappers ausentes em vez de presumir paridade;
- permite migração incremental sem catálogo manual.

### B. Catálogo editorial versionado à mão

Um JSON no Koba declararia toda a metadata. Seria simples de ler, mas duplicaria
o Design System, sofreria drift e aproximaria o Koba indevidamente do
Storybook.

### C. Descoberta somente em runtime no navegador

Cada MFE inspecionaria seus próprios exports depois do carregamento. Isso
detectaria falhas tardias, mas produziria resultados diferentes por tela,
impediria validação no build e não geraria uma evidência estática confiável.

## Contrato

O endpoint canônico será `/koba-manifest.json`:

```ts
interface KobaManifest {
  schemaVersion: 1;
  artifact: ArtifactIdentity;
  summary: ManifestSummary;
  components: readonly CatalogComponent[];
  diagnostics: readonly ManifestDiagnostic[];
}
```

### Identidade do artefato

`artifact` registra:

- tipo, id, label e fingerprint da origem;
- branch, commit, dirty state e frescor do build quando disponíveis;
- timestamp do build do `docs.json`, quando fornecido pelo Stencil;
- os cinco pacotes do profile com nome, versão, origem e integridade pública.

Nenhum caminho absoluto pode sair no JSON servido ou no build estático.

### Resumo

`summary` registra:

- quantidade total de componentes;
- cobertura WC, React e Angular, cada uma com total disponível e ausente;
- quantidade de componentes completos, parciais e indisponíveis.

### Componente

Cada componente mantém os campos consumidos hoje (`key`, `tag`, `name`,
`description`, `props`, `events`, `slots` e `initialArgs`) e adiciona:

- `status`: `ready`, `partial` ou `unavailable`;
- `category`, derivada do título da story ou `Sem categoria`;
- `routes` para WC, React, Angular e comparação;
- `runtimes`, com pacote, tipo de binding, símbolo/selector e disponibilidade;
- props com tipo original/resolvido, atributo, enum, default, obrigatoriedade,
  mutabilidade e reflexão;
- eventos com detail, bubbling, cancelable e composed;
- presets de teste extraídos das stories de forma best-effort;
- referência ao Storybook, quando a story existe.

Os presets são configurações de teste, não uma cópia da documentação. O Koba
não renderiza uma galeria de variantes nesta entrega.

## Detecção por runtime

| Runtime | Evidência |
| --- | --- |
| WC | componente no `docs.json` e entrypoint em `dist/components` |
| React | named export correspondente no `dist/index.d.ts` do wrapper |
| Angular | selector correspondente nas declarações reunidas por `DIRECTIVES` |

Uma ausência vira dado normalizado e diagnóstico; não derruba o manifesto
inteiro. Já ausência/invalidade do documento, duplicidade de chave/tag ou
estrutura incompatível impedem a publicação do manifesto.

## Fontes e fallbacks

1. `docs.json` do Web Core é a fonte estrutural.
2. `.stories.ts`, quando distribuído, fornece categoria, presets, args e link.
3. `.d.ts` dos wrappers comprova disponibilidade.
4. Sem story, o componente recebe `Sem categoria`, um preset inicial e nenhum
   link inventado.
5. Sem wrapper, o componente permanece executável nos runtimes existentes e
   recebe status `partial`.

O primeiro schema não tenta inferir renomes, substituições ou equivalência
semântica.

## Fluxo

1. A geração de origem resolve os cinco pacotes.
2. O normalizador lê o `docs.json`, stories e entrypoints da geração.
3. O documento é validado.
4. Em Dev, o plugin serve `/koba-manifest.json`.
5. No build QA, o mesmo documento é gravado antes dos bundles.
6. O shell valida o documento recebido e distribui `components` aos MFEs.
7. A barra de origem usa `summary` para exibir contagem e cobertura.

## Compatibilidade e migração

- `buildCatalog` continua exportado temporariamente e deriva apenas
  `manifest.components`, preservando testes e integrações internas.
- O shell deixa de buscar um array em `/catalog.json`.
- Não haverá duas fontes de verdade: qualquer compatibilidade é uma projeção do
  documento normalizado.

## Interface

O impacto visual é deliberadamente pequeno:

- detalhes da origem ganham quantidade de componentes e cobertura por runtime;
- cards de catálogo mostram uma linha textual curta de cobertura;
- estados ausentes já existentes passam a usar o diagnóstico normalizado;
- o link do Storybook aparece como referência externa, sem copiar conteúdo.

Os cards permanecem com uma única ação. Não serão adicionados botões dentro de
cards clicáveis, seguindo a documentação oficial do Tangerina para Card
Container.

## Acessibilidade

- cobertura nunca depende somente de cor;
- texto usa `WC`, `React` e `Angular` de modo explícito;
- links externos têm nome acessível descritivo;
- mudanças na barra não criam novos anúncios durante operação;
- nenhum status usa `aria-live` sem necessidade;
- foco, forced colors, reduced motion e responsividade existentes devem ser
  preservados.

## Erros

| Situação | Resultado |
| --- | --- |
| `docs.json` ausente ou inválido | endpoint 503 e build falha |
| manifesto normalizado inválido | endpoint 500 e build falha |
| tag ou chave duplicada | manifesto rejeitado |
| wrapper ausente | componente `partial`, runtime `available: false` |
| story ausente/incompatível | fallback editorial, sem falha estrutural |
| resposta inválida no browser | catálogo vazio e mensagem já prevista |

## Testes

- derivação determinística de tipos, enums, defaults, eventos e slots;
- categorias, presets e URL de Storybook;
- detecção positiva e negativa em WC/React/Angular;
- resumo e status;
- validação do schema, incluindo duplicidades e paths absolutos;
- endpoint Dev;
- snapshot estático de QA;
- consumo do envelope pelo shell;
- estados de wrapper ausente;
- cobertura de layout e acessibilidade afetada;
- suíte completa, build e Playwright/axe.

## Fora de escopo

- importar conteúdo editorial do Storybook;
- renderizar todas as stories no Koba;
- permitir edição manual do manifesto na UI;
- cenários compostos;
- diff de API entre duas origens;
- evidência Anemoi;
- heurística de renome/substituição;
- publicação em produção.
