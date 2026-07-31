# Locale global do Koba — Design

- **Data:** 2026-07-31
- **Status:** aprovado pela autonomia explícita do usuário
- **Branch:** `codex/global-locale`
- **Base:** `de9f7b6`

## Objetivo

Adicionar `pt-BR`, `en-US` e `es` como eixo reproduzível do ambiente do Koba e provar
que componentes localizáveis recebem o mesmo locale efetivo como Web Component puro,
wrapper React e wrapper Angular.

O Koba não traduz conteúdo editorial, labels definidos pelo usuário ou o próprio shell.
Ele valida o contrato de localização distribuído pelo Design System; exemplos e
documentação de API permanecem no Storybook.

## Evidência encontrada

O sample instalado usa `@gol-smiles/tangerina-web-core@0.4.20`. Nessa geração:

- `tgr-input-date.locale` aceita `string | Locale`;
- `tgr-datepicker.locale` aceita um objeto `Locale` do `date-fns`;
- o sample não oferece um seletor global e seus datepickers estão comentados.

O checkout local atual do Tangerina distribui somente Button, Button Icon, Card e
Loading; nenhum deles declara `locale`. Portanto a entrega não pode alegar tradução
visual nessa origem. Ela precisa expor o contexto, provar os boundaries e informar
quando o componente atual não possui API localizável.

## Alternativas

### A. Mutar o Custom Element depois do wrapper

Aplicar `element.locale = objeto` no DOM seria simples, mas React e Angular poderiam
ignorar a prop e o Koba ainda parecer correto. Rejeitada por esconder justamente o bug
de integração que o Koba deve encontrar.

### B. Colocar o objeto `Locale` no `CompareState`

Misturaria ambiente e props do componente. Objetos `date-fns` contêm funções e não são
reproduzíveis por JSON, tornando URL, reload e diff de estado enganosos. Rejeitada.

### C. Código serializável + adaptação no boundary de cada runtime — escolhida

O ambiente armazena apenas um código canônico. Um adaptador compartilhado consulta o
metadata normalizado e converte o código imediatamente antes de entregar props à
runtime. Assim a URL permanece legível e os três consumidores precisam cumprir o mesmo
contrato real.

## Contrato v3 e migração

```ts
type KobaLocale = 'pt-BR' | 'en-US' | 'es';

interface EnvironmentState {
  readonly version: 3;
  readonly brand: KobaBrand;
  readonly theme: KobaTheme;
  readonly locale: KobaLocale;
  readonly viewport: KobaViewport;
  readonly grid: boolean;
  readonly runtimes: readonly KobaRuntime[];
}
```

O default é `pt-BR`.

- v1 migra para `viewport: 'fluid'` e `locale: 'pt-BR'`;
- v2 preserva viewport e recebe `locale: 'pt-BR'`;
- v3 inválido normaliza cada campo isoladamente pelo fallback;
- toda nova serialização escreve v3.

O snapshot de viewport já transporta `EnvironmentState`; portanto locale participa da
mesma sessão, revisão, fila latest-only e confirmação `SNAPSHOT_APPLIED`.

## Adaptação do locale

O `@koba/contract` expõe um adaptador puro com três responsabilidades:

1. detectar uma prop chamada `locale` no metadata;
2. classificar o binding como objeto somente quando o tipo resolvido comprovar a origem
   `date-fns`, código string ou ausente;
3. mesclar o valor efetivo nas props somente no boundary da runtime.

Se o tipo resolvido identificar `date-fns` `Locale`, o adaptador entrega `ptBR`, `enUS` ou
`es` de `date-fns@3.6.0`. Se o contrato declarar somente string, entrega o código
canônico. Tipos homônimos ou desconhecidos não recebem valor inventado.

A prop global `locale` deixa de aparecer nos controles locais para impedir duas fontes
de verdade. Ela continua no manifesto e no Storybook canônico.

## Boundaries WC, React e Angular

- WC mescla o locale antes de atribuir propriedades ao Custom Element;
- React mescla antes de criar o wrapper e atualiza em eventos de ambiente;
- Angular mescla antes de `setInput` e atualiza o component ref ativo;
- cada host real recebe `lang` com o código canônico;
- o shell, header, barra e diálogos continuam sob `html[lang="pt-BR"]`;
- troca de locale não remonta o componente, não limpa eventos e não perde props/slots.

Componentes sem locale continuam recebendo somente `lang` no host. Isso cria um boundary
semântico verificável, mas não traduz texto fornecido pelo usuário. A interface informa
explicitamente que não existe prop localizável nessa origem/componente.

## Instrumento visual

A barra **Ambiente de validação** recebe um select nativo **Locale do componente** após
Marca e antes de Viewport:

- `pt-BR · Português`;
- `en-US · English`;
- `es · Español`.

Não são usadas bandeiras nem o Language Selector do próprio DS: locale não é
nacionalidade e o instrumento deve continuar independente do artefato sob teste.

O resumo compacto usa somente o código. Para acomodar seis grupos sem truncar runtimes,
o formulário inline começa em 1440 px; abaixo disso a mesma instância do formulário fica
no diálogo. O status continua único, `polite` e atômico.

O select referencia uma descrição de suporte dinâmica:

- objeto `date-fns` aplicado;
- código string aplicado; ou
- componente sem API `locale`, apenas boundary `lang` aplicado;
- nenhuma rota de detalhe aberta, identificado como `sem componente`.

## URL, frame e histórico

- locale é parte do parâmetro `env` v3;
- `replaceState` preserva `state`, parâmetros externos e hash;
- reload e `popstate` restauram select, boundary e props efetivas;
- frame fixo recebe locale no snapshot sem ser recriado;
- o filho só confirma a revisão depois de WC, React e Angular emitirem o ACK de ambiente
  aplicado após seu próprio commit;
- revisões antigas não podem anunciar locale aplicado.

## Anemoi

O contrato atual do Anemoi não recebe locale. Enquanto isso, **Verificar** permanece
habilitado apenas em `pt-BR`, além dos recortes já existentes. Trocar para `en-US` ou
`es` aborta polling e invalida evidência anterior.

## Acessibilidade e prevenção de evidência falsa

- select nativo com label textual, opções por nome e alvo mínimo de 48 px;
- nenhuma `role=combobox` ou ARIA customizada;
- shell não recebe idioma estrangeiro sem tradução;
- host do componente recebe `lang` canônico;
- mudança preserva foco no select;
- diálogo mobile mantém scroll interno e retorno de foco;
- um único status anuncia o ambiente aplicado;
- ajuda de suporte não confunde boundary semântico com tradução;
- testes não aceitam somente URL, dataset ou texto do status como prova: inspecionam o
  valor entregue aos três boundaries e um componente sintético localizável.

## Critérios de aceite

- v1/v2 migram para v3 com `pt-BR`;
- locale inválido cai apenas para o fallback do campo;
- URL/reload/popstate preservam locale e demais estados;
- select mantém foco e o resumo compacto não excede duas linhas;
- sem overflow em 320, 390, 768, 1200, 1366, 1439, 1440 e 1600 px;
- WC, React e Angular recebem objetos com `code` correto quando o metadata resolve
  explicitamente `date-fns` `Locale`;
- binding string recebe o código, binding desconhecido não é sobrescrito;
- os controles locais não duplicam locale;
- host real recebe `lang`, enquanto `html.lang` permanece `pt-BR`;
- viewport fixo aplica a última revisão sem recriar frame;
- Anemoi bloqueia e invalida evidência fora de `pt-BR`;
- axe não encontra violações A/AA nos estados cobertos;
- testes, build e revisões agnóstica, layout e acessibilidade aprovados;
- `docs/how-to-use.md`, README e Obsidian atualizados;
- nenhum deploy de produção ou envio direto para `main`.

## Fora do escopo

- traduzir o Koba;
- traduzir labels/slots definidos pelo usuário;
- adicionar exemplos de código;
- manter catálogos editoriais de traduções;
- alterar o contrato do Anemoi;
- implementar locale que o metadata do componente não declara.
