# Plano de implementação — Tela de ambiente e origem

## Fonte normativa

A especificação aprovada
[`docs/superpowers/specs/2026-08-05-koba-validation-context-screen-design.md`](../specs/2026-08-05-koba-validation-context-screen-design.md)
é a fonte de verdade desta entrega.

## Direção visual

O Koba é uma bancada de validação preparada pelo Dev e consumida por Dev e QA. A tela tem
um único trabalho: permitir identificar e configurar a amostra ativa sem competir com o
componente validado.

- **Paleta:** tinta `#18131f`, papel `#ffffff`, wash técnico `#f7f4fa`, roxo de ação
  `#460e78`, verde de pronto `#16663f` e âmbar de atenção `#8a5b00`.
- **Tipografia:** `GOL Sans Display` somente no título da central; `Nunito Sans` em conteúdo
  e controles; `ui-monospace` somente em branch, commit, fingerprint e pacotes.
- **Layout:** etiqueta horizontal de origem nas validações; página em duas colunas somente
  quando houver espaço real, empilhada abaixo de 1100 px.
- **Assinatura:** a etiqueta `LOCAL`/`PUBLICADO` funciona como a identificação física da
  amostra de laboratório. É o único elemento visual enfático; o restante usa superfícies
  claras, divisores e espaço, sem coleção de cards decorativos.
- **Movimento:** nenhum movimento ornamental. Mudanças de estado são comunicadas por texto,
  cor não exclusiva e live regions; `prefers-reduced-motion` permanece respeitado.

Revisão contra soluções genéricas: métricas, hero, gradientes decorativos, navegação lateral,
cards repetidos e ícones sem rótulo foram descartados porque fariam a tela parecer um
dashboard. O risco visual deliberado é usar a etiqueta da amostra como elemento de identidade
do Koba; ela é específica do fluxo de validação e não rouba hierarquia do alvo.

## Fatia 1 — Rota retida

### Red

- testar sanitização do retorno e fallback `/`;
- testar projeção de `Location` para a rota anterior em `/context`;
- testar decoração recursiva dos predicates do Single-SPA layout;
- testar enter/exit, `hidden` + `inert`, skip link, título e foco;
- testar deep link e history state versionado.

### Green

- criar `contextRouteController.ts`;
- adicionar o outlet irmão `#koba-context-slot`;
- projetar a localização efetiva nos routes, apps estáticos e apps de cenário;
- impedir que os controllers de tela mutem a validação retida ao entrar em `/context`.

### Gate

- testes focados de rota e contrato do shell;
- prova de identidade DOM e ausência de unmount em navegação real.

## Fatia 2 — Resumo e página

### Red

- testar resumo contendo somente origem ativa, estado breve e `Ambiente e origem`;
- testar link semântico com SVG decorativo;
- testar página com `h1`, retorno, Origem, Ambiente e Runtimes;
- testar Dev editável e QA sem controles de mutação;
- testar ambiente imediato, runtime válida e explicação em cenário;
- testar loading, dirty, stale, failure, retry e pacotes.

### Green

- substituir diálogo e presenters full/compact por um presenter persistente;
- conservar `DsSourceController`, `EnvironmentPresenterPort` e broker como owners únicos;
- montar a página no outlet dedicado e transferir anúncios entre resumo e página;
- remover fingerprint, ambiente e controles do resumo.

### Gate

- unitários de presenter/coordinator;
- revisão de layout e acessibilidade sem P0/P1/P2 pendente.

## Fatia 3 — Direção visual e responsividade

### Red

- testar alvo mínimo de 48 px, reflow e ausência de overflow;
- verificar 320, 390, 768, 1024, 1100 e 1440 px;
- verificar labels longos, fingerprints, forced colors e reduced motion.

### Green

- substituir o bloco CSS legado de contexto;
- aplicar tipografia, etiqueta, grids e estados definidos neste plano;
- manter somente uma superfície dominante e detalhes técnicos recolhidos.

### Gate

- screenshots desktop/mobile;
- revisão visual do agente de layout;
- revisão semântica do agente de acessibilidade.

## Fatia 4 — Regressão e documentação

- atualizar testes Playwright para navegação por `/context`;
- executar testes unitários, acessibilidade e build;
- atualizar `docs/how-to-use.md` com uso, Dev/QA, navegação, estados e troubleshooting;
- atualizar a nota do Koba no Obsidian com evidências, branch, commit e limitações;
- executar revisão final agnóstica;
- não iniciar nem publicar ambiente de produção;
- não enviar alterações diretamente para `main`.

## Resultado da implementação

- [x] rota retida `/context` com retorno, histórico, scroll e foco preservados;
- [x] resumo breve da origem e acesso explícito por ícone e texto;
- [x] tela responsiva com Origem, Ambiente e Runtimes;
- [x] modo Dev editável e build de QA somente leitura;
- [x] estado de ambiente compartilhável sem desmontar a validação;
- [x] testes unitários, contratos, acessibilidade, navegação e build;
- [x] revisão independente de layout, acessibilidade e integração;
- [x] documentação operacional em `docs/how-to-use.md`;
- [x] registro final no Obsidian incluído no encerramento, após o commit fornecer o hash.

Nenhum ambiente de produção foi iniciado ou publicado e nenhuma alteração foi enviada
diretamente para `main`.
