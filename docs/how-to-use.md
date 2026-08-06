# Como usar o Koba

O Koba é a bancada de integração e validação do Tangerina Design System para
desenvolvimento e QA. Ele exercita o mesmo componente como Web Component puro e pelos
wrappers React e Angular, com estado, eventos e propriedades comparáveis.

O Koba não substitui nem concorre com o Storybook:

- **Storybook:** documentação canônica do componente, API, variantes e exemplos isolados.
- **Koba:** validação integrada entre runtimes, navegação, eventos, acessibilidade e
  comportamento próximo do consumo real.

## Papéis no fluxo

| Papel | Responsabilidade |
| --- | --- |
| Dev | Prepara o checkout ou profile, inicia o Koba, confere a origem ativa e produz o build. |
| QA | Recebe o Koba já iniciado ou publicado, confere a origem exibida e executa a homologação. |

QA não precisa escolher, instalar ou trocar a origem. Em um build, a seção de origem da
tela **Ambiente e origem** é somente leitura e funciona como evidência do conjunto de
pacotes que está em teste.

## Pré-requisitos

- Node.js 24 ou superior;
- pnpm 9 ou superior;
- dependências do Koba instaladas com `pnpm install`;
- para a origem local, um checkout válido do Tangerina já buildado;
- para uma origem publicada, acesso ao registry configurado ou aos tarballs definidos
  localmente.

Por padrão, o checkout local é procurado em `../tangerina-web-core`. Em outra estrutura,
informe o caminho absoluto:

```bash
DS_ROOT=/caminho/para/tangerina-web-core pnpm dev
```

O checkout precisa conter os cinco pacotes esperados e os artefatos de build, incluindo
o manifesto `docs.json`, os Custom Elements, CSS, fontes, tokens e wrappers compatíveis
com React 18 e Angular 20.

## Desenvolvimento com o checkout local

A forma recomendada de iniciar o ambiente completo é:

```bash
pnpm stack
```

O comando libera listeners residuais pertencentes ao Koba ou ao Anemoi nas portas 8999,
9000, 9101, 9102, 9103 e 9200, compila o Tangerina DS, inicia o serviço Anemoi e sobe as
quatro superfícies do Koba. Ele pode ser executado novamente mesmo quando uma inicialização
anterior foi interrompida. Use `Ctrl+C` para encerrar; o runner também libera os processos
filhos e as seis portas. Se outra aplicação ocupar uma dessas portas, o Koba não a encerra:
a inicialização falha com o PID e o diretório que precisam ser verificados pelo Dev. No
encerramento, mensagens genéricas de interrupção dos runners filhos só são ocultadas depois
que a limpeza termina sem falhas; se houver erro real, os diagnósticos retidos são exibidos.

Quando o DS já estiver compilado e somente o Koba precisar ser reiniciado:

```bash
SKIP_DS_BUILD=1 pnpm stack
```

O fluxo manual equivalente, sem iniciar o serviço Anemoi, é:

```bash
pnpm ds:build
pnpm dev
```

O supervisor prepara e valida a origem antes de iniciar as quatro superfícies:

| Superfície | Endereço |
| --- | --- |
| Controller da origem | `http://127.0.0.1:8999` |
| Shell | `http://localhost:9000` |
| React | `http://localhost:9101` |
| Angular | `http://localhost:9102` |
| Web Component | `http://localhost:9103` |
| Anemoi | `http://127.0.0.1:9200` |

Logo abaixo do cabeçalho, o Koba mostra somente um resumo curto da origem ativa:

- badge `Local` ou `Publicado`;
- nome da origem;
- estado excepcional, como **alterações locais**, **build defasado** ou uma falha;
- acesso explícito **Ambiente e origem**, acompanhado por um ícone de ajustes.

Branch, commit, fingerprint, pacotes e controles não ocupam mais a tela de validação.
Esses dados ficam na tela dedicada descrita a seguir. **Alterações locais** significa que
o checkout contém mudanças não commitadas; é uma informação de procedência, não um erro.

## Configurar o contexto de validação

O resumo de origem é o mesmo em catálogo, playgrounds, comparação e cenários. Acione
**Ambiente e origem** para abrir `/context`, a tela organizada em três seções:

1. **Origem do Design System** — tipo, origem ativa, branch, commit, fingerprint, estado,
   troca de origem no modo Dev e lista de pacotes com integridade;
2. **Ambiente do componente** — marca, idioma, viewport, tema e grid;
3. **Runtimes da comparação** — Web Component, React e Angular nas telas globais.

Em um cenário, a terceira seção apenas informa que a runtime continua sendo escolhida na
própria tela do cenário. Isso evita dois controles concorrentes para a mesma execução.

`/context` é uma rota retida: o Koba oculta e torna inerte a validação anterior, mas não a
desmonta. O mesmo nó de cenário, micro-frontend ou iframe permanece conectado. A ação
**Voltar para a validação** restaura a rota, o foco no acesso **Ambiente e origem** e a
posição de rolagem. Se `/context` for aberto diretamente, o retorno seguro é a página
inicial.

Enquanto `/context` está visível, a URL permanece limpa. Mudanças de ambiente são gravadas
na URL de retorno mantida em `history.state`; ao voltar, a rota reaparece com o novo `env`.
Voltar/avançar do navegador usa o mesmo mecanismo. Não edite manualmente o estado do
histórico.

A tela é um instrumento do Koba e usa controles HTML nativos; por isso continua
operacional mesmo quando a origem Tangerina está parcial ou quebrada. Ela não substitui
Storybook, Controls, stories nem a documentação canônica do componente.

O Dev prepara esse ambiente antes de entregar a URL. QA pode conferir ou ajustar os
campos durante a investigação:

| Campo | Valores | Default | Efeito |
| --- | --- | --- | --- |
| Marca | GOL, Smiles, Clube Smiles | GOL | Aplica os tokens oficiais da marca. |
| Tema | Claro ou escuro | Claro | Alterna os tokens de tema do componente. |
| Idioma do componente | pt-BR, en-US ou es | pt-BR | Aplica `lang` ao host e, quando declarada no metadata, a prop `locale`. |
| Viewport | Janela atual, Mobile, Tablet ou Desktop | Janela atual | Executa o detalhe em um browsing context com dimensões CSS exatas. |
| Grid | Ligado ou desligado | Desligado | Sobrepõe o grid diagnóstico somente nos stages. |
| Runtimes | WC, React e Angular | As três | Define quais panes participam da comparação. |

As mudanças de ambiente são gravadas imediatamente no estado global e na URL de retorno.
Não existe botão **Aplicar** para ambiente e a tela não recarrega. Em uma validação na
janela atual, a região de status confirma o estado ativo no mesmo instante. Quando um
detalhe usa viewport fixo, a tela informa que a alteração foi preparada e sincroniza o
mesmo iframe ao acionar **Voltar para a validação**; a confirmação final só ocorre depois
que o próprio frame responde com o novo ambiente e as dimensões esperadas.

No modo Dev, **Origem do Design System** permite escolher uma candidata e habilita
**Aplicar origem e recarregar Koba** somente quando existe uma alteração pendente válida.
No build entregue para QA, esses controles não são renderizados. QA confere label,
fingerprint e **Proveniência e pacotes**; cada pacote mostra nome, versão, procedência e hash
integral ou informa **Integridade indisponível**.

Falha ou build local defasado ganha um aviso curto junto ao resumo da origem; diagnóstico,
recuperação e **Tentar novamente** ficam na tela dedicada. Confirmações usam anúncio
educado, falhas usam anúncio assertivo e a troca de superfície não repete nem perde o
resultado.

### Estado compartilhável por URL

O Koba grava o ambiente no parâmetro `env` como JSON versionado:

```text
/compare/button?state={...}&env={"version":3,"brand":"smiles","theme":"dark","locale":"es","viewport":"mobile","grid":true,"runtimes":["wc","react"]}
```

Copiar a URL da validação preserva marca, tema, locale, viewport, grid, runtimes, props,
slots, parâmetros externos e fragmento. Se estiver em `/context`, use **Voltar para a
validação** antes de copiar a URL reproduzível. Reload e navegação de voltar/avançar
restauram o contexto. Ao abrir outra rota do Koba, `env` e parâmetros externos permanecem,
mas o `state` de um componente incompatível é descartado para não contaminar outra tela.

URLs com `env.version: 1` ou `env.version: 2` continuam aceitas e migram para
`version: 3` com `locale: "pt-BR"`. A versão 1 também migra para
`viewport: "fluid"` (**Janela atual**); a versão 2 preserva o viewport que já existia.
Toda nova escrita usa a versão 3 e serializa apenas o código do locale, nunca o objeto
`date-fns`.

> [!tip] Evidência reproduzível
> Ao reportar uma divergência, envie a URL completa da validação e o fingerprint exibido em
> **Ambiente e origem**. A dupla identifica tanto o artefato quanto o ambiente de reprodução.

### Como o locale global funciona

O seletor de locale representa o idioma/região do **componente em validação**. Ele não
traduz o shell do Koba e não substitui a solução de internacionalização do produto. O
documento do Koba continua com `html[lang="pt-BR"]`; WC, React e Angular recebem o locale
no host real do componente por `lang` e `data-koba-locale`.

Os nomes autônimos das opções mantêm seu idioma de pronúncia (`Português`, `English` e
`Español`) por meio de `lang`, sem mudar o idioma do restante da interface.

O badge ao lado do campo informa o contrato encontrado no metadata da origem:

| Badge | Aplicação feita pelo Koba |
| --- | --- |
| `objeto` | O tipo resolvido identifica explicitamente `date-fns` `Locale`; o boundary recebe o objeto oficial correspondente ao código. |
| `código` | A prop aceita somente `string`; o boundary recebe `pt-BR`, `en-US` ou `es`. |
| `lang apenas` | O metadata não declara prop compatível; somente o host recebe `lang`. |
| `sem componente` | Nenhuma rota de detalhe está aberta, portanto ainda não existe host em que aplicar locale. |
| `misto` | O cenário combina bindings diferentes; cada node recebe a projeção compatível com seu próprio contrato. |
| `bloqueado` | O cenário ou runtime não compilou; consulte os diagnósticos do canvas antes de validar locale. |

Essa indicação descreve a tentativa baseada no contrato publicado. O objetivo do Koba é
expor divergências: se um wrapper não aceitar a entrada declarada ou se o conteúdo não
reagir como o WC baseline, registre a diferença em vez de interpretar o badge como prova
de tradução. Um tipo homônimo sem origem `date-fns` comprovada permanece como
`lang apenas`, evitando injetar um objeto incompatível.

A prop `locale` compatível deixa de aparecer nos controles locais e no `CompareState`,
pois o ambiente global é sua única fonte de verdade. URLs antigas que ainda tragam essa
prop são sanitizadas no carregamento. Os boundaries convertem o código para objeto somente
em memória; props, slots e URL permanecem JSON reproduzível.

A troca não remonta o host nem recria conteúdo slotted, preservando identidade e foco.
Nos viewports fixos, WC, React e Angular confirmam a aplicação antes de o frame anunciar o
snapshot como aplicado. O locale também bloqueia **Verificar** quando for diferente de
`pt-BR`, porque o contrato atual do Anemoi não recebe esse contexto.

### Como a seleção de runtimes funciona

Na rota `/compare/:componentKey`, somente runtimes selecionadas e disponíveis ficam
visíveis e acessíveis:

- três participantes ocupam três panes;
- dois participantes ocupam metade da área cada;
- um participante ocupa toda a largura;
- ao remover uma pane que contém o foco, o foco retorna ao grupo **Runtimes na
  comparação**;
- nunca é permitido desmarcar a última runtime escolhida.

A seleção define participação visual e semântica. Nesta versão, ela não descarrega o
bundle Single-SPA. Nas rotas individuais `/wc`, `/react` e `/angular`, a própria rota
continua definindo a runtime executada.

Quando o manifesto marca uma runtime como ausente, o controle fica desabilitado e mostra
o motivo textual. Se a preferência da URL não tiver nenhuma runtime possível para o
componente atual, o Koba escolhe a primeira disponível na ordem WC, React e Angular,
atualiza a URL e anuncia o ajuste.

### Grid diagnóstico

O grid usa doze colunas a partir do breakpoint `md` do Tangerina e guias de margem nas
larguras menores. Ele aparece apenas dentro das superfícies que renderizam o componente:
não cobre cabeçalho, resumo global, painel de props, Event Inspector ou rodapé. A camada
é decorativa, fica fora da árvore acessível e não intercepta clique, hover ou foco.

O grid ajuda a inspecionar alinhamento; ele não altera o viewport do componente.

### Validar breakpoints com viewports reais

O campo **Viewport** oferece quatro opções:

| Preset | Browsing context | Uso recomendado |
| --- | ---: | --- |
| Janela atual | largura e altura da janela | Exploração livre e execução do Anemoi. |
| Mobile | 390 × 844 px CSS | Breakpoint mobile e reflow estreito. |
| Tablet | 768 × 1024 px CSS | Transição entre mobile e desktop. |
| Desktop | 1440 × 900 px CSS | Layout largo no limite `lg` do grid Tangerina. |

Os presets fixos aparecem nas rotas de detalhe `/wc/:componente`,
`/react/:componente`, `/angular/:componente`, `/compare/:componente` e
`/scenarios/:cenario`. Catálogos, inventário e boas-vindas continuam diretamente na
janela; o preset permanece na URL e volta a ser aplicado quando um detalhe é aberto.

O Koba usa um `iframe` same-origin para criar outro browsing context. Portanto
`window.innerWidth`, `window.innerHeight`, media queries, `matchMedia` e unidades de
viewport leem as dimensões do preset. O canvas nunca usa `transform`, `zoom` ou escala
para caber. Quando 1440 px exceder a janela externa, percorra o canvas rolável; a página
do Koba não deve ganhar overflow horizontal.

> [!important] Viewport não é emulação completa de dispositivo
> Os nomes Mobile, Tablet e Desktop representam somente dimensões CSS reproduzíveis.
> O Koba não altera user agent, DPR, touch, teclado virtual, performance ou recursos do
> hardware. Para investigar esses aspectos, use dispositivos reais ou as ferramentas do
> navegador.

Ao trocar Mobile, Tablet e Desktop, o mesmo frame é redimensionado sem reload, preservando
props, slots, eventos e foco interno. A região **Viewport de validação** exibe a dimensão
confirmada pelo próprio frame. Use **Focar conteúdo do viewport** para mover o foco ao
heading interno. O canvas é navegável por teclado e contém a rolagem localmente:
`←`/`→` percorrem em passos, `Home` volta ao início e `End` vai ao fim.

Se a troca for feita em **Ambiente e origem**, o frame continua conectado, porém oculto e
inerte. O Koba adia o snapshot até o retorno porque um `iframe` sem caixa de layout não pode
confirmar novas dimensões com segurança. Isso evita falso sucesso, preserva o
`contentWindow` e mantém a evidência já produzida.

O shell pai é a única fonte de verdade da URL e do histórico. Links internos acionados no
frame são promovidos ao pai; reload, voltar e avançar restauram rota, ambiente e estado
sem passos intermediários pertencentes ao frame. Os parâmetros técnicos `kobaFrame` e
`kobaSession` nunca devem aparecer na URL externa copiada por Dev ou QA. Se forem abertos
diretamente no topo, o Koba os remove e mantém o shell normal.

Existe somente uma montagem ativa dos MFEs: nos presets fixos ela fica dentro do frame;
em **Janela atual**, fica diretamente no shell. O frame é isolamento de viewport, não uma
barreira de segurança — por ser same-origin, código interno pode acessar o pai.

Em detalhes de componente, se o frame não iniciar ou não confirmar a dimensão, o Koba
retorna com segurança para **Janela atual** e anuncia o problema. Em cenários, o parent
aguarda por 2 segundos o settlement correlacionado; no timeout ele mantém o preset, foca o
iframe titulado e anuncia a falha uma única vez, sem antecipar foco no `h1` interno. Corrija
a origem/servidores e altere o preset para iniciar uma nova tentativa.

### Escopo da verificação Anemoi

O contrato atual do Anemoi recebe props e slots da comparação React × Angular, mas não
recebe o ambiente global. Para impedir evidência com contexto divergente, **Verificar**
só fica habilitado com:

- marca GOL;
- tema claro;
- locale pt-BR;
- viewport **Janela atual**;
- grid desligado;
- React e Angular participantes.

O painel informa esse recorte. WC continua sendo a baseline visual no Koba, mas ainda não
participa do run do Anemoi. Presets fixos também bloqueiam e invalidam a evidência, pois o
serviço mantém sua própria matriz de viewport e ainda não recebe a dimensão escolhida no
Koba. Suporte a marca, tema, locale, viewport, grid e WC no serviço exige uma evolução contratual
coordenada; o Koba não envia campos desconhecidos nem presume suporte.

## Como ler o manifesto normalizado

O Koba gera um manifesto próprio para a origem ativa:

```text
http://localhost:9000/koba-manifest.json
```

No build entregue a QA, o mesmo arquivo fica congelado junto dos bundles. Seu contrato
está em `config/schemas/koba-manifest.schema.json` e possui:

- identidade sanitizada da origem e versões dos cinco pacotes;
- contagem total de componentes;
- disponibilidade comprovada em WC, React e Angular;
- tag, nome, categoria e rotas de validação;
- tipos, enums, defaults e atributos das propriedades;
- detail e características dos eventos;
- slots e conteúdo inicial;
- presets de teste derivados das stories quando disponíveis;
- link de referência para o Storybook;
- diagnósticos de wrapper ou metadata ausente.

Os estados de componente são:

| Estado | Significado |
| --- | --- |
| `ready` | WC, React e Angular estão disponíveis. |
| `partial` | O componente existe, mas ao menos um runtime está ausente. |
| `unavailable` | Nenhum dos três runtimes possui binding executável. |

O Koba usa essa informação para montar o catálogo e explicar indisponibilidades. A
existência de props, presets e links no JSON não transforma o manifesto em documentação:
o Storybook continua sendo a referência canônica de API, variantes e uso.

Nos cards, a cobertura aparece como `3/3 runtimes · WC, React e Angular`. Quando ela é
parcial, o texto nomeia explicitamente o runtime ausente. Na página do componente, uma
runtime indisponível recebe uma mensagem própria e não monta um Event Inspector vazio:
sem binding executável, não há evento real para inspecionar.

Para WC, uma declaração `.d.ts` sozinha não comprova execução. O manifesto exige um
entrypoint JavaScript em `dist/components` (`.js`, `.mjs` ou `.cjs`). Nos wrappers, a
disponibilidade é comprovada pelos exports React e pelas declarações de selector Angular.

Para profiles publicados que não distribuem os arquivos `.stories.ts`, o manifesto usa
`Sem categoria`, cria somente o preset inicial e não inventa link específico. Essa
limitação aparece em `diagnostics` sem impedir a validação dos runtimes disponíveis.

Quando há metadata de story, o Koba oferece um link externo de 48 px com indicação visual
e acessível de nova aba. O destino serve apenas como ponte para a documentação canônica;
o conteúdo do Storybook não é copiado para o Koba.

## Cenários declarativos: contrato de autoria

> [!important] Rotas públicas ativas
> O contrato, os três adapters e as rotas `/scenarios` e `/scenarios/:key` estão integrados.
> O Dev prepara definitions, profiles e manifesto antes de iniciar o Koba; QA recebe a
> instância já iniciada, escolhe ambiente/runtime e coleta evidências sem editar arquivos.
> Este checkpoint não inicia, publica ou altera ambiente de produção.

Um cenário é conteúdo de validação mantido pelo Koba, separado do manifesto do Design
System. Ele descreve uma composição reproduzível para WC, React e Angular; não é uma story,
não oferece Controls e não documenta variantes ou API do componente.

### Uso público: Dev prepara, QA valida

O link **Cenários**, depois de **Comparar** no header, abre o catálogo em `/scenarios`.
Cada card abre o detalhe canônico em `/scenarios/:key?runtime=wc`. No detalhe, o select
**Runtime em execução** alterna entre `wc`, `react` e `angular`; o Koba desmonta a runtime
anterior antes de montar exatamente uma nova aplicação Single-SPA. Reload, voltar e avançar
preservam a seleção da URL.

`runtime=wc` é o default determinístico. A ausência da query é canonicalizada sem anúncio;
valor vazio, desconhecido ou repetido é substituído por `wc` e anunciado uma única vez.
Ao sair de `/scenarios`, o parâmetro `runtime` é removido, enquanto brand, locale, theme,
viewport e grid globais continuam preservados.

Durante um cenário, o seletor global de runtimes fica oculto e inerte; a runtime do detalhe
é a única fonte de verdade. O campo **Viewport** continua editável e mostra o preset global
real. Em **Janela atual**, a runtime monta diretamente no shell. Em Mobile, Tablet ou
Desktop, o parent monta zero runtimes de cenário e, quando o resultado é executável, o
iframe monta exatamente a selecionada. Resultados bloqueados ou desconhecidos montam zero
runtimes. Alterar brand, locale, theme ou grid — e trocar entre presets fixos — atualiza a
mesma árvore e só confirma o status global depois do settlement exato, sem remontar o host
nem mover o foco. A transição entre Janela atual e um preset fixo troca deliberadamente o
contexto de navegação.

No child embutido, o layout é deliberadamente compacto para deixar o componente na
primeira dobra. Back-link e descrição ficam ocultos dentro do iframe porque cenário,
runtime e preset já estão identificados no parent. O `h1` focável, o seletor de runtime,
sua ajuda acessível, o canvas e o disclosure **Detalhes técnicos** permanecem disponíveis.
O disclosure vem depois do alvo e continua recolhido por padrão, sem deslocar o componente
da primeira dobra.
O gate geométrico valida Mobile, Tablet e Desktop com o parent em 320 px, sem transferir o
overflow horizontal do preset para a página externa.

Dentro do iframe, mudar **Runtime em execução** não altera a URL local imediatamente. O
child envia um request fechado ao parent; o parent valida sessão, revisão, chave e runtime,
atualiza primeiro sua URL e responde com um snapshot `focusContent: false`. Somente esse
snapshot troca a runtime do child. Assim, URL parent/child, reload, voltar e avançar não
divergem, e mensagens antigas não reativam uma execução anterior.

Estados terminais são deliberadamente diferentes:

- runtime válida mas indisponível permanece selecionada, mostra os diagnostics e monta zero
  adapters;
- chave inexistente produz `UNKNOWN_SCENARIO`, foco no título e `settled:blocked`;
- falha ao carregar o manifesto produz `MANIFEST_UNAVAILABLE`, nunca reutiliza JSON local
  antigo e também monta zero adapters;
- request ausente, stale ou incompatível em uma activity ativa preserva o boundary de
  cenário e falha fechado; não pode cair no playground comum do MFE.

Após `ready`, o Event Inspector registra apenas eventos reais, correlacionados ao cenário,
runtime, revisão, ambiente, plano, nó e componente atuais. Troca de runtime e retry limpam
a lista; atualização de ambiente a preserva. O Koba continua sendo uma bancada de validação
integrada para Dev e QA. Storybook permanece a fonte de API, variantes, Controls e exemplos
isolados, portanto as duas ferramentas não competem.

O Dev começa por um `ScenarioDefinition` com:

- `schemaVersion: 1`, chave canônica em kebab-case, nome, descrição e categoria;
- tags não vazias e sem duplicação por diferença de maiúsculas/minúsculas;
- uma `root` obrigatoriamente do tipo `section`;
- todo texto autorado nos três idiomas exatos: `pt-BR`, `en-US` e `es`;
- IDs únicos em lowercase kebab-case para todos os nós, inclusive slots.

O vocabulário fechado permite `section`, `heading`, `text`, `stack`, `row`, `grid` e
`component`. `slot` só pode existir dentro de `component.slots` e projeta filhos reais. O
grid aceita `span.md` e `span.lg` de 1 a 12 apenas nos filhos diretos. O limite é de 12
níveis e 200 nós; slots participam das duas contagens.

O conteúdo JSON de cenário também usa um orçamento defensivo comum ao parser, compilador e
protocolo: profundidade máxima 64, até 20.000 valores e até 1.000.000 de caracteres somando
chaves e strings. O envelope de execução reserva apenas a margem adicional necessária para
ledger e fingerprints duplicados. Esses limites incluem props JSON aninhadas e impedem que
um payload excessivo seja copiado antes da validação. Reduza o fixture em vez de usar o Koba
como transporte de massa de dados.

O parser rejeita campos extras, árvore vazia, locales ausentes/extras, IDs duplicados,
funções, ciclos, `undefined`, `NaN`, infinitos, objetos não JSON e props de autoria como
`on*`, `role`, `tabIndex`, `className`, `style` ou `innerHTML`. Ele nunca corrige um cenário
inválido parcialmente: o resultado é `blocked` com diagnostics estáveis por path/código.

Use somente a interface pública:

```ts
import { parseScenario } from '@koba/contract';

const result = parseScenario(definition);
if (result.status === 'blocked') {
  console.table(result.diagnostics);
  throw new Error('Corrija a definition antes de entregar o Koba.');
}

const parsedDefinition = result.definition;
```

Em sucesso, `parsedDefinition` é uma cópia plain JSON normalizada e recursivamente
congelada. Alterar o objeto autor depois do parse não muda a definition validada. Não tente
montar componentes a partir do input original.

### Profiles de autoria e compilação

Cada componente usado em um cenário precisa de um `ScenarioComponentProfile` mantido pelo
Koba. O profile registra somente regras necessárias à validação integrada que o manifesto
do Design System não expressa: quando o componente é interativo, como recebe nome
acessível, quais relações de texto são aceitas, quais props são localizadas ou URLs e quando
descendentes interativos são proibidos.

O catálogo v1 começa fechado com `button`, `button-icon`, `card` e `loading`. Não crie um
profile por semelhança de nome. A chave do registro, `profile.componentKey` e a chave do
componente no manifesto precisam ser idênticas, e toda prop referenciada pelo profile deve
continuar existindo como `ControlSpec` compatível. Profile ausente ou stale bloqueia a
compilação para impedir evidência baseada em suposições antigas do artefato.

Depois de carregar e normalizar o manifesto, o Dev compila a mesma definition uma vez para
cada runtime:

```ts
import { compileScenario, parseScenario } from '@koba/contract';

const parsed = parseScenario(definition);
if (parsed.status === 'blocked') {
  throw new Error('A autoria do cenário está inválida.');
}

const results = (['wc', 'react', 'angular'] as const).map((runtime) => ({
  runtime,
  result: compileScenario(parsed.definition, manifest.components, runtime, {
    artifact: manifest.artifact
  })
}));
```

`ready` contém um plano nativo, renderer-neutral, recursivamente congelado e com fingerprint
canônico. `blocked` nunca contém plano parcial: seus diagnostics indicam componente, prop,
slot, binding, URL, IDREF, heading ou regra de acessibilidade que precisa ser corrigida. Um
runtime indisponível bloqueia somente a compilação daquele runtime.

A identidade completa de `manifest.artifact` habilita o cache pela tupla normativa. Sem
essa identidade, a compilação continua válida e determinística, mas o resultado não é
reutilizado entre chamadas para evitar misturar evidências de builds diferentes.

A precedência efetiva é `ControlSpec.default` → `component.initialArgs` → override do
cenário. Props localizadas ficam em `localizedProps` e não entram em `props`; locale
gerenciado também não entra no plano porque é aplicado em execução pelo ambiente global.
Autores não podem passar ID/IDREF bruto, event handlers ou atributos ARIA de referência
para contornar o namespace e as relações declarativas.

O Dev é responsável por preparar definitions, revisar profiles quando o Design System
muda, compilar os três runtimes e corrigir todos os bloqueios antes de iniciar o Koba para
QA. QA recebe a aplicação pronta, alterna runtime/ambiente e coleta evidências; não edita
definition, profile ou manifesto.

### Catálogo Koba-owned atual

As definitions ficam em `packages/root-config/src/scenarios/definitions`, fora de
`koba-manifest.json`. O manifesto descreve o artefato do Design System; o catálogo de
cenários descreve conteúdo de validação do Koba. Não mova uma definition para o manifesto e
não apresente seus cenários como variantes do componente.

O primeiro cenário é `card-action-smoke`. Ele valida um card não interativo com conteúdo
real no slot padrão, stack, heading, texto, duas instâncias de button com identidades
distintas e um loading com nome acessível. Todos os textos existem em `pt-BR`, `en-US` e
`es`. O fixture prova composição, slots, eventos, locale e nomes acessíveis; não representa
uma das nove composições do sample ainda pendentes de migração.

`loadKobaScenarioCatalog()` só compila depois que `fetchKobaManifest()` retorna um envelope
normalizado. O resultado informa:

- definitions totais e quantas estão integralmente ready/blocked;
- cobertura ready/blocked de WC, React e Angular;
- componentes únicos e número de instâncias por cenário;
- o `ScenarioCompileResult` imutável de cada runtime;
- `manifest-unavailable` quando o artefato não pode ser carregado, sem fabricar cenário.

O catálogo vazio é um resultado imutável válido, com todas as contagens em zero. Uma
definition com componente ou binding ausente permanece blocked no runtime correspondente e
nunca recebe um plano parcial. As rotas públicas transformam esses resultados em estados
ready ou terminais sem fabricar um plano executável.

### Protocolo de execução e integridade

Uma execução usa um ledger completo e imutável: `sessionId`, `revision`, `scenarioKey`,
`runtime`, fingerprint do ambiente e fingerprint do plano. O mount recebe esse conjunto em
`ScenarioRuntimeCustomProps`; atualizações de ambiente e retries usam o mesmo
`ScenarioExecutionRequestDetail` no evento `koba:scenario-execution-request`.

Antes de um adapter poder tocar o DOM, `verifyScenarioExecutionRequest()`:

- exige o formato fechado do request, ambiente e plano, sem getters, funções, ciclos,
  campos extras ou objetos com protótipo arbitrário;
- cria uma cópia plain própria e nunca retém arrays ou objetos enviados pelo shell,
  inclusive `environment.runtimes`;
- confere versões de schema/compiler/profile, runtime, scenario, bindings, IDs/IDREFs,
  contagens, eventos e props seguras;
- recalcula os fingerprints canônicos do ambiente e de todo o plano sem confiar no valor
  declarado;
- congela recursivamente somente a cópia integralmente verificada.

Falha de validação não autoriza commit parcial. Quando existe um ledger seguro para
correlação, o protocolo produz `settled:error` com `INVALID_EXECUTION_REQUEST` e mensagem
fixa para o usuário; não inclui stack, valor lançado ou conteúdo bruto do DOM.

O state machine puro diferencia valor solicitado e valor já comprometido. O primeiro
commit bem-sucedido gera `koba:scenario-ready` e `koba:scenario-settled`; uma atualização
in-place gera somente `settled`, evitando refoco e anúncio de prontidão duplicado. Revisões
precisam avançar monotonicamente. Retry usa uma revisão nova, atualização com falha mantém
a última árvore comprometida, uma revisão mais nova invalida trabalho pendente anterior e
`dispose` impede sinais ou eventos tardios.

Cada adapter também fornece ao protocolo uma restrição explícita de runtime. Um request
íntegro de WC não pode iniciar o adapter React, por exemplo: ele produz erro correlacionado
`INVALID_EXECUTION_REQUEST` sem tocar no DOM ou cancelar outra execução válida.

Eventos de componente usam `ScenarioEventDetail`, que acrescenta ao ledger o `nodeId`,
`componentKey`, nome do evento e `detail` original. O contrato DOM exige
`data-koba-scenario-node` no host físico para que um evento bubbling/composed seja atribuído
uma vez ao primeiro componente de origem. O harness compartilhado em
`tests/helpers/scenarioAdapterConformance.ts` fixa as mesmas expectativas de plano, locale,
slots, IDs, foco, eventos e cleanup para WC, React e Angular. Os adapters WC e React já
passam por esse contrato, assim como o adapter Angular. As registrations públicas
`@koba/scenario-wc`, `@koba/scenario-react` e `@koba/scenario-angular` reutilizam esses MFEs
e são mutuamente exclusivas. Todos os nós físicos recebem a classe normativa
`koba-scenario-node--<kind>`; somente hosts de componentes recebem
`data-koba-scenario-node`.

### Adapter Web Component

O adapter em `packages/mfe-wc/src/scenarios` já transforma um plano `wc` verificado em
Custom Elements reais do Tangerina. Ele não interpreta HTML livre e não escolhe componentes
por convenção: usa exclusivamente o binding `custom-element` compilado e exige que o tag
esteja registrado em `customElements`.

Na montagem, o adapter:

- constrói toda a árvore fora do DOM e só faz o commit depois de aplicar props, locale,
  atributos, IDs e slots com sucesso;
- projeta cada filho de slot como nó real, sem wrapper artificial;
- materializa sections, headings e textos nativos, com `aria-labelledby` e hierarquia
  calculada pelo compilador;
- aplica `lang` ao root de conteúdo e a cada host de componente, além do locale efetivo;
- marca somente hosts físicos com `data-koba-scenario-node`;
- aguarda `componentOnReady()` de todos os hosts Tangerina e um frame de render antes de
  emitir `koba:scenario-ready` e `koba:scenario-settled` correlacionados pelo ledger; em
  documento oculto, uma barreira temporizada evita depender de `requestAnimationFrame`
  suspenso e o timeout de falha permanece pausado até a aba voltar a ficar visível; em
  documento visível, um fallback curto também evita travar em WebViews com frame throttled.

Uma atualização válida de ambiente usa o evento
`koba:scenario-execution-request`, atualiza locale, texto e props na árvore existente e
preserva identidade de nó e foco. Brand, theme e locale ficam registrados no mesmo root
estável. Requisições disparadas de forma reentrante por um setter são verificadas e copiadas
antes de entrar na fila; o adapter nunca aguarda um microtask mantendo uma referência do
emissor. A maior revisão válida para a mesma execução invalida o settlement pendente: a
revisão substituída não emite `ready`, `settled` ou eventos de componente. Se a transação
atual falhar, a requisição mais nova é tratada como retry. A árvore tocada por uma revisão
substituída é considerada contaminada e descartada por inteiro; a revisão vencedora é
reconstruída do plano verificado, sem herdar atributos, Shadow DOM ou efeitos laterais de
setters anteriores.

Os métodos públicos mantêm semântica explícita e independente de timing: `mount`, `update`
e `retry` nunca são convertidos silenciosamente enquanto aguardam na fila. É o boundary do
evento de execução que escolhe a operação compatível com o estado observado. No wrapper
Single-SPA, `application.ready` só resolve quando toda a cadeia iniciada pelo mount estiver
quiescente; se a revisão inicial for substituída durante hidratação ou por uma chamada
reentrante, a promise aguarda a revisão válida mais nova, não apenas a primeira tentativa.
Uma transição pública incompatível com o estado pendente é rejeitada sem cancelar a operação
válida que já está em andamento.

Falha de validação não toca no DOM. Antes de escrever qualquer prop, o adapter captura todas
as propriedades gerenciadas. Se um setter ou a espera de render falhar, a árvore inteira é
descartada e o último request comprometido é reconstruído, hidratado e verificado antes do
erro tipado; assim efeitos laterais em atributos ou Shadow DOM não permanecem sob o ledger
anterior. No instante da falha, se o foco ainda estiver em um controle dentro do Shadow DOM,
o adapter captura sua posição lógica por `nodeId` e restaura o controle equivalente com
`preventScroll` depois da hidratação. Se o usuário já moveu o foco para o shell ou para fora
do canvas, nada é restaurado. O próximo evento com revisão maior tenta a execução novamente.
`dispose` cancela a espera de render, remove listeners, árvore e fila pendente e impede
sinais ou eventos tardios.

Eventos declarados pelos componentes são publicados como `koba:scenario-event`. O adapter
usa `composedPath()` para atribuir o evento uma única vez ao primeiro host de cenário que o
originou, mesmo quando ele atravessa Shadow DOM ou outro componente do cenário. O `detail`
original é preservado e acompanhado do ledger, `nodeId`, `componentKey` e nome do evento.
O envelope desses metadados é congelado antes do dispatch para que um consumidor não altere
a evidência observada pelos demais. Durante mount, update, retry ou estado failed, eventos
de componente são ignorados; somente uma árvore `active` cujo ledger coincide exatamente
com o request comprometido pode produzir evidência.

O lifecycle Single-SPA do MFE WC recebe `scenarioExecution` somente pela registration
Koba-owned ativa. Sem essa propriedade, o fluxo anterior de catálogo/playground permanece
inalterado. Com a propriedade presente, inclusive no fail-closed, o MFE nunca desvia para o
playground comum. Dev e QA devem usar a rota pública em vez de ligar o adapter manualmente.

### Adapter React

O adapter em `packages/mfe-react/src/scenarios` consome exclusivamente bindings
`named-export` do pacote `@gol-smiles/tangerina-react`. Ele resolve `binding.name`, cria o
export React verdadeiro com `key={node.id}` e nunca usa o `GenericStage`, `innerHTML`,
`buildSlotMarkup` ou fallback por custom element cru.

O renderer cria sections, headings, textos e layouts como elementos React nativos. Props
gerenciadas, atributos, IDs/IDREFs, locale, `lang`, brand e theme são aplicados ao host
físico; filhos de slots são elementos React reais na ordem do plano, e cada raiz de slot
nomeado recebe `slot` sem wrapper intermediário. Depois de cada commit síncrono, o adapter
confere que todo nó do plano existe exatamente uma vez, que há um único root e que cada
wrapper materializou o tag Tangerina e o `data-koba-scenario-node` esperados. Um wrapper que
retorne `null`, `div` ou omita identidade falha antes de qualquer sinal de prontidão.

O settlement aguarda o commit/layout effects do React, `componentOnReady()` de todos os
hosts e a mesma barreira de frame resiliente a aba oculta ou frame throttled usada pelo WC.
O handler React recebe o `CustomEvent` original, consulta `composedPath()` e encaminha uma
única evidência com o `detail` original e o ledger confirmado.

Updates sequenciais reutilizam o mesmo React root, keys, hosts, filhos slotted e foco. Se o
commit/layout effect ou a hidratação falhar, ou se a revisão for superseded, o root é
desmontado como contaminado e a revisão vencedora ou o último request comprometido é
reconstruído. O foco lógico é capturado antes do render e só é restaurado após hidratação se
o usuário ainda não tiver assumido um controle do shell. Requisições reentrantes durante
commit ou recovery são copiadas, correlacionadas e submetidas às mesmas guardas de epoch,
fila e quiescência do WC.
`dispose` durante commit apenas marca cancelamento e posterga `root.unmount()` até o React
sair da fase de render.

O lifecycle `reactScenarioLifecycle` é mutuamente exclusivo com o `RootComponent`: quando
`scenarioExecution` estiver presente, somente o cenário é montado e o Single-SPA aguarda
`application.ready`; sem essa prop, catálogo, playground e compare continuam no fluxo
anterior. A registration `@koba/scenario-react` envia essa prop somente no detalhe ready e
falha fechado se o request exato deixar de estar disponível.

### Adapter Angular

O adapter em `packages/mfe-angular/src/scenarios` consome exclusivamente bindings
`directive` do pacote `@gol-smiles/tangerina-angular` e da coleção `DIRECTIVES`. A resolução
usa o selector estável publicado nos metadados do Angular por `reflectComponentType()`; ela
não usa `Function.name`, porque nomes de classe são alterados no bundle minificado de
produção. O nome declarativo é conferido pela convenção estável do wrapper gerado
(`tgr-button` → `TgrButton`) e o selector identifica a classe física dentro de `DIRECTIVES`.

Cada componente é criado com `createComponent()` sobre o host Tangerina explícito e o
`EnvironmentInjector` de uma aplicação Angular isolada. O adapter anexa cada `hostView` ao
`ApplicationRef`, aplica entradas somente por `ComponentRef.setInput()` e executa a detecção
de mudanças. Sections, headings, textos e layouts continuam como DOM semântico nativo; os
filhos de default e named slots são passados por `projectableNodes`, em ordem, sem
`innerHTML` ou wrapper criado pelo Koba.

Antes de anunciar prontidão, o renderer compara a árvore física com o plano inteiro. Ele
exige root único, IDs únicos, pai e ordem diretos, atributo `slot` exato, host/tag/ref
correspondentes e preservação dos atributos e IDREFs compilados. Um wrapper Angular que
omita ou envolva a projeção, troque o host ou sobrescreva `aria-labelledby` e
`aria-describedby` falha como `RENDERER_FAILURE`, sem publicar `ready`.

Outputs declarados são assinados na instância real do wrapper. O adapter encaminha o
`CustomEvent` original uma única vez, preservando `detail`, origem por `composedPath()` e o
ledger comprometido. O settlement aguarda todos os `componentOnReady()` físicos e a
barreira de frame; updates, supersession, recovery, fila reentrante e quiescência seguem o
mesmo protocolo dos adapters WC e React.

O foco profundo é recuperado por posição lógica somente quando o canvas ainda é dono do
foco. Se o usuário focou um controle do shell, ele é preservado. Em viewport fixo, quando o
documento do MFE está em iframe e `document.hasFocus()` é falso, o adapter não tenta retomar
foco que pertence ao documento pai. Essa regra é comum aos três adapters.

O lifecycle usa `createApplication()` sem montar `AppComponent`, cria um host dedicado ao
cenário e aguarda `application.ready`. No unmount ou em falha de prontidão, cancela o
adapter, desanexa e destrói todos os `ComponentRef`s, destrói o `ApplicationRef` e remove o
host. O caminho anterior do MFE Angular permanece inalterado quando a custom prop
`scenarioExecution` não existe.

O root-config envia `scenarioExecution` pela registration `@koba/scenario-angular` somente
no detalhe ready. A activity comum do Angular continua isolada e não pode ser usada como
fallback de um cenário. Nenhum ambiente de produção é iniciado por este processo.

### Shell visual de cenários

O root-config conecta as views parametrizadas ao header, às rotas e às activities
Single-SPA. O controlador prepara a execução no início do reroute e só cria o host depois da
barreira de unmount anterior; assim, uma runtime não ocupa o canvas da outra.

O catálogo é uma bancada operacional, não uma galeria de variantes. Cada cenário usa um
único link nativo para a URL canônica em Web Component e mostra nome, descrição,
categoria, componentes, instâncias e cobertura das três runtimes. A cobertura integral usa
estado visual de pronto; cobertura parcial ou bloqueada usa estado de atenção. O Koba não
repete API, Controls, exemplos isolados ou documentação que pertence ao Storybook.

O detalhe fornece:

- um único `h1`, seguido pelo select nativo **Runtime em execução** e pelo estado da
  execução;
- um canvas nomeado e estável, chamado **Área de validação**, com `aria-busy` somente
  durante trabalho pendente;
- um único status `polite`, estável, externo ao canvas e aos disclosures;
- painéis persistentes não-live para avisos, bloqueio, erro e uma tentativa de retry; o
  loading inicial usa apenas o status estável;
- retry conectado e desabilitado semanticamente durante uma nova tentativa;
- Event Inspector não-sticky, limitado aos 50 eventos mais recentes, sem live region e
  com payload formatado como texto inerte;
- **Detalhes técnicos** recolhidos por padrão, com schema, componentes, instâncias,
  artefato e a orientação completa sobre runtimes;
- estados diretos para catálogo vazio, runtime indisponível, chave desconhecida, erro e
  descarte.

A ordem visual é intencional: retorno e título, runtime e status, alvo real no canvas e,
por último, evidências. Ela permite que Dev e QA encontrem em poucos segundos o que está
sendo validado, em qual runtime e se a execução está tecnicamente pronta. **Pronto para
validar** confirma apenas que o cenário terminou de montar e pode receber a rodada de QA;
não representa aprovação funcional do componente.

O Event Inspector permanece disponível logo após o canvas. Informações de diagnóstico que
exigem ação, incluindo bloqueio, erro e retry, nunca são escondidas em disclosure.
Metadados de apoio ficam em **Detalhes técnicos** para não competir com o alvo, mas podem
ser abertos e consultados sem desmontar o cenário.

A API `setRuntime()` troca runtime, resultado de compilação, select e status no mesmo DOM.
Select, canvas, `h2`, mount point, status e disclosure técnico não são
recriados; uma runtime indisponível solicitada por URL permanece selecionada e apresenta os
diagnósticos bloqueantes. O controlador público segue esta ordem no switch: descartar o
adapter anterior, limpar os eventos observados, chamar `setRuntime()` e montar somente o
novo adapter. Controles sem handler ficam desabilitados ou ocultos para não simular uma
operação inexistente.

O CSS do checkpoint fica isolado em `scenario-layout.css`. A página usa limites de
1440/1360 px, padding horizontal de 16 px em telas estreitas e 40 px em telas amplas,
cards 12/6/4 colunas e gutters de 16/24 px. A textura pontilhada decorativa pertence apenas
ao canvas; o restante do shell usa uma superfície neutra. O controle **Grid** do ambiente
continua sendo uma ferramenta de QA independente e não é removido por essa simplificação.
Os layouts declarativos mantêm spans e gap vertical, fazem
reflow das rows abaixo de 480 px, usam `min-width: 0`, targets mínimos de 48 px, foco
programático visível, forced colors e reduced motion. O stylesheet não alcança os
internals ou Shadow DOM do Tangerina e não seleciona tags Tangerina genericamente; apenas
os hosts e layouts normativos declarados pelo plano recebem classes do Koba.

No mobile, a navegação principal continua como trilho horizontal nativo. Quando a rota
muda, o item ativo é centralizado apenas se estiver fora da área visível; o usuário ainda
pode percorrer todos os destinos por toque, teclado ou rolagem horizontal.

O retorno de foco do clear do Inspector vai ao seu heading persistente; o scroll usa
`nearest` somente quando o alvo está fora da área visível.
Os headings que podem receber foco programático respeitam a altura do header sticky por
meio de `scroll-margin`, sem produzir salto quando já estão visíveis.

### Foco, eventos e settlements do shell

O shell possui um coordenador único para iniciar uma revisão, observar o protocolo do
adapter e transformar apenas evidência correlacionada em interface na rota pública.

Cada início recebe o ledger completo da execução. Para resultados executáveis, um
`settled:ready` ou `settled:error` só é aceito quando `sessionId`, `revision`,
`scenarioKey`, `runtime`, `environmentFingerprint` e `planFingerprint` coincidem
exatamente. Terminais próprios do shell são correlacionados pelo mesmo contexto, sem
fingerprint de plano porque nenhum plano foi criado. Revisões iguais ou anteriores da
mesma sessão são ignoradas. O primeiro resultado terminal vence, inclusive quando o
adapter emite um resultado de forma síncrona, reentra com uma revisão mais nova ou lança
uma exceção depois do settlement.

O Event Inspector só registra `koba:scenario-event` depois de `ready`. Além do ledger
exato, `nodeId`, `componentKey` e nome do evento precisam existir no plano verificado. Isso
impede que eventos tardios, fabricados ou pertencentes a outro componente contaminem a
evidência. O envelope é validado como shape fechado e sem getters; o `detail` permanece
opaco e é convertido imediatamente em texto inerte pelo Inspector. Mount, retry e troca de
runtime limpam a lista. Uma atualização de ambiente preserva a evidência anterior, mas
aceita novos eventos somente após o `ready` da nova revisão. `dispose()` remove os
listeners.

Falha de ambiente não altera o status nem a árvore já confirmada do cenário. O chamador é
obrigado a fornecer o announcer global, que anuncia a mensagem segura uma única vez. Falha
de renderização pertence ao detalhe local e expõe somente código conhecido e mensagem
controlada; stack, valor lançado e conteúdo HTML nunca entram na interface.

As regras de foco são:

- entrada por rota foca o `h1` após o settlement exato; um watchdog de 2 segundos é o
  fallback, e o primeiro entre settlement e watchdog encerra a tentativa;
- qualquer interação posterior por ponteiro ou teclado cancela a movimentação pendente;
- retry bem-sucedido move o foco do botão para o `h2` do canvas; retry com erro mantém o
  botão conectado e focado;
- troca de runtime preserva o mesmo select; `popstate` preserva um foco ainda conectado ou,
  quando o controle montado desapareceu, tenta select, `h1` e `h2` nessa ordem;
- execução embutida em viewport fixo não registra timer/listener nem move foco no documento
  filho, porque o documento pai é o dono do ACK e do foco.

No viewport fixed, o parent só publica `snapshot-applied` depois de observar o
`koba:scenario-settled` correlacionado. Execuções ready/error precisam coincidir em sessão,
revisão de execução, cenário, runtime e fingerprints de ambiente e plano; terminais do
shell coincidem no contexto, sem fingerprint de plano. O status visual do viewport
permanece não-live em ready/blocked/error; o status do cenário dentro do frame é o único
announcer dessas transições. O parent transfere foco ao `h1` interno apenas após o ACK e
somente se nenhuma interação posterior ocorreu. Um ACK tardio após timeout não anuncia nem
refoca.

Runtime bloqueada é um terminal do próprio shell: não monta adapter, mostra os diagnósticos
validados e emite exatamente um `settled:blocked` sem `planFingerprint`. Chave desconhecida
produz exatamente um diagnóstico `UNKNOWN_SCENARIO` em `route.scenarioKey`, renderiza um
`h1` programaticamente focável e emite o mesmo terminal correlacionado. A preparação da
tela desconhecida devolve o alvo já conectado; como aposenta o handle anterior, aquele
coordenador rejeita novos inícios e deve ser descartado antes de criar o coordenador da
próxima tela. Manifesto indisponível é outro terminal próprio, com
`MANIFEST_UNAVAILABLE` em `catalog.manifest`; ele não é confundido com chave desconhecida e
não usa um catálogo local stale.

Valide este checkpoint com comandos que já fazem parte do repositório:

```bash
pnpm exec vitest run --project contract packages/contract/src/scenarios/__tests__/scenarioProtocol.test.ts
pnpm exec vitest run --project mfe-wc packages/mfe-wc/src/__tests__/wcScenarioAdapter.test.ts
pnpm exec vitest run --project mfe-react packages/mfe-react/src/__tests__/reactScenarioAdapter.test.tsx packages/mfe-react/src/__tests__/spaScenarioBoundary.test.tsx
pnpm exec vitest run --project mfe-angular packages/mfe-angular/src/app/__tests__/angularScenarioAdapter.test.ts packages/mfe-angular/src/app/__tests__/angularScenarioLifecycle.test.ts packages/mfe-angular/src/app/__tests__/spaScenarioBoundary.test.ts
pnpm exec vitest run --project root-config packages/root-config/src/scenarios/__tests__/scenarioShellState.test.ts packages/root-config/src/scenarios/__tests__/scenarioEventInspector.test.ts packages/root-config/src/scenarios/__tests__/scenarioScreen.test.ts packages/root-config/src/scenarios/__tests__/scenarioLayout.test.ts
pnpm exec vitest run --project root-config packages/root-config/src/scenarios/__tests__/scenarioFocusCoordinator.test.ts packages/root-config/src/scenarios/__tests__/scenarioExecutionCoordinator.test.ts
pnpm exec vitest run --project root-config packages/root-config/src/scenarios/__tests__/scenarioRoute.test.ts packages/root-config/src/scenarios/__tests__/scenarioRouteController.test.ts packages/root-config/src/scenarios/__tests__/scenarioRuntimeApplications.test.ts packages/root-config/src/environment/__tests__/scenarioEnvironmentContext.test.ts
pnpm exec vitest run packages/root-config/src/viewport/__tests__/frameProtocol.test.ts packages/root-config/src/viewport/__tests__/scenarioFrameSettlementTracker.test.ts packages/root-config/src/viewport/__tests__/viewportController.test.ts
pnpm exec vitest run --project mfe-wc packages/mfe-wc/src/__tests__/spaScenarioBoundary.test.ts --project mfe-react packages/mfe-react/src/__tests__/spaScenarioBoundary.test.tsx --project mfe-angular packages/mfe-angular/src/app/__tests__/spaScenarioBoundary.test.ts
pnpm exec playwright test tests/accessibility/scenarios.a11y.spec.ts --project=chromium --workers=1
pnpm exec vitest run --project mfe-wc
pnpm exec vitest run --project mfe-react
pnpm exec vitest run --project mfe-angular
pnpm exec vitest run --project root-config
pnpm exec vitest run --project contract
pnpm test
pnpm test:a11y
pnpm build
```

Os comandos focados isolam contrato, adapters, shell visual, foco, evidência, route
lifecycle, fail-closed e o fluxo real no Chromium. Os demais protegem os pacotes, o
monorepo e os quatro builds. `pnpm build` gera os artefatos sem iniciar ou publicar um
ambiente de produção.

O helper `tests/helpers/scenarioAdapterConformance.ts` é executado pelas suítes WC, React e
Angular sobre montagens diretas. Ele compara ordem física, headings, IDs e IDREFs, props de
nome localizado, identidade de foco, eventos e cleanup com o mesmo plano. Os testes
semânticos de cada adapter complementam default/named slots e relacionamentos
`aria-labelledby`/`aria-describedby`. A rota pública já possui gate Playwright/axe para
catálogo, detalhe, runtime switch, ambiente, URL inválida, chave desconhecida, manifesto
indisponível e larguras de 320 a 1440 px. O gate fixed cobre WC/pt-BR, React/en-US e
Angular/es, runtime request, ambiente in-place, grid, parent/child URL, reload,
back/forward, foco pós-ACK, timeout, unknown e axe separado no parent e no iframe. A matriz
de reflow fixed também mantém canvas e mount na primeira dobra em Mobile, Tablet e Desktop
com parent de 320 px. A matriz exaustiva 3 × 3 × fluid/fixed, zoom de texto e a validação
manual com VoiceOver permanecem no próximo checkpoint.

> [!note] Dois significados de profile
> `ScenarioComponentProfile` descreve regras de integração/acessibilidade de um componente
> dentro de cenários. Ele não é o profile JSON de origem dos cinco pacotes descrito na
> próxima seção.

## O que é um profile

Um **profile** não é uma conta de usuário. É um arquivo JSON versionado que fixa, como uma
única unidade, a origem exata dos cinco pacotes do Tangerina:

1. `@gol-smiles/tangerina-web-core`
2. `@gol-smiles/tangerina-react`
3. `@gol-smiles/tangerina-angular`
4. `@gol-smiles/tangerina-fonts`
5. `@gol-smiles/tangerina-token`

Os profiles ficam em `config/ds-profiles/`. Todos os cinco pacotes são obrigatórios, não
podem existir pacotes extras e versões de registry precisam ser SemVer exatas. Tags e
ranges como `latest`, `next`, `^1.2.3` ou `~1.2.3` são rejeitados.

Exemplo com registry:

```json
{
  "$schema": "../schemas/ds-profile.schema.json",
  "schemaVersion": 1,
  "id": "release-2026-07-30",
  "label": "Release 2026-07-30",
  "description": "Conjunto homologável do Tangerina.",
  "packages": {
    "@gol-smiles/tangerina-web-core": {
      "kind": "registry",
      "version": "1.2.3"
    },
    "@gol-smiles/tangerina-react": {
      "kind": "registry",
      "version": "1.2.3"
    },
    "@gol-smiles/tangerina-angular": {
      "kind": "registry",
      "version": "1.2.3"
    },
    "@gol-smiles/tangerina-fonts": {
      "kind": "registry",
      "version": "1.2.3"
    },
    "@gol-smiles/tangerina-token": {
      "kind": "registry",
      "version": "1.2.3"
    }
  }
}
```

`config/ds-profiles/example-alpha-registry.json` é apenas um exemplo de estrutura. As
versões nele não são garantia de publicação no registry público; substitua-as por versões
reais e configure o registry da organização antes de ativá-lo.

## Profiles com tarballs

Um artefato `tarball` usa uma referência lógica no profile. O caminho da máquina fica fora
do Git, em `.koba/ds-source.overrides.json`.

Trecho do profile:

```json
{
  "kind": "tarball",
  "ref": "web-core-release-candidate",
  "version": "1.2.3-rc.1",
  "integrity": "sha512-BASE64_DO_SHA512_COMPLETO=="
}
```

Crie o arquivo local a partir do modelo:

```bash
cp config/ds-source.overrides.example.json .koba/ds-source.overrides.json
```

Depois, associe cada `ref` a um caminho absoluto. O arquivo `.koba/` é ignorado pelo Git,
portanto caminhos da máquina e caches não são versionados.

Para calcular a integridade SRI de um `.tgz` no macOS:

```bash
openssl dgst -sha512 -binary /caminho/pacote.tgz | openssl base64 -A
```

Prefixe o resultado com `sha512-` e use o valor completo no profile. O Koba recusa o
tarball se o conteúdo não corresponder à integridade declarada.

## Trocar a origem durante o desenvolvimento

1. Abra `http://localhost:9000`.
2. Acione **Ambiente e origem**.
3. Escolha uma candidata no campo **Usar origem**.
4. Confira a mensagem de seleção pendente.
5. Acione **Aplicar origem e recarregar Koba**.
6. Aguarde preparação, validação, reinício e health check.

Escolher um item não reinicia o Koba. A troca só começa após a ação explícita. Quando
concluída, a página é recarregada preservando rota, query string e fragmento, e o foco
retorna à mensagem de status.

A operação é transacional:

1. resolve os cinco artefatos;
2. verifica integridade e versões;
3. valida manifesto, entrypoints, assets e peers;
4. materializa uma geração imutável em cache;
5. reinicia as quatro superfícies;
6. promove a origem somente após todos os health checks.

Se a candidata falhar, o supervisor tenta restaurar a origem anterior e informa se ela
foi preservada. Use **Tentar novamente** apenas depois de corrigir a causa exibida.

### Como interpretar e operar a origem

O resumo e a tela **Ambiente e origem** usam uma única leitura compartilhada durante toda a
navegação. Assim, catálogo, comparação e cenários mostram a mesma identidade ativa, o
mesmo estado da troca e a mesma orientação de recuperação. Ao iniciar, o resumo mantém seu
espaço reservado e indica que a origem está sendo identificada; aguarde o estado estável
antes de começar uma validação.

Os estados visuais têm uma ordem intencional:

- **falha**: mensagem persistente em vermelho, diagnóstico e recuperação disponível;
- **aplicando**: controles nativamente desabilitados até existir um resultado estável;
- **build local defasado**: aviso amarelo com `⚠`; recompile antes de gerar evidência;
- **alterações locais**: informação de procedência, não uma falha;
- **pronta para validação**: a origem pode ser usada na rodada atual.

Avisos que já existiam quando a página foi aberta continuam visíveis, mas não são
reanunciados como se tivessem acabado de acontecer. Durante uma ação, o Koba anuncia o
progresso e apenas um resultado terminal. Se uma confirmação também revelar um build
defasado, confirmação e orientação são apresentadas juntas. Em falhas recuperáveis,
**Tentar novamente** fica descrito pela causa e pelo próximo passo recomendado.

Se outra aba ou processo já estiver trocando a origem, o Koba acompanha essa operação. Ao
terminar, ele confirma a origem estável; se não conseguir comprovar o término, sai do estado
ocupado, mantém uma falha persistente e oferece **Tentar novamente**, em vez de deixar os
controles bloqueados indefinidamente.

No modo Dev, selecionar uma candidata apenas cria uma alteração pendente; a troca começa
somente em **Aplicar origem e recarregar Koba**. No build entregue para QA, a origem é
somente leitura. QA deve conferir identidade, fingerprint, versões e integridade, mas não
prepara nem troca a origem.

## Build para QA

Build usando o checkout local:

```bash
pnpm build
```

Build usando um profile publicado:

```bash
pnpm build --profile release-2026-07-30
```

O build valida e fixa a origem antes de compilar. Ele inclui no shell um snapshot público,
sem caminhos locais, com o fingerprint, as versões exatas e a cobertura do manifesto. O
arquivo `koba-manifest.json` é gerado antes dos bundles e consumido em modo somente
leitura. Ao servir o resultado, a seção de origem fica em modo somente leitura:

```bash
pnpm serve:prod
```

Antes de iniciar uma rodada, QA deve abrir **Ambiente e origem** e conferir:

- label e tipo da origem;
- fingerprint esperado;
- os cinco nomes, versões e integridades em **Proveniência e pacotes**.

Este fluxo prepara o artefato para QA, mas não cria nem publica um ambiente de produção.

## Arquivos locais e cache

O supervisor mantém estado operacional em `.koba/ds-source/`:

- `active.json`: última origem promovida;
- `journal.json`: transição em andamento, quando existir;
- `local/`: descritor validado do checkout;
- `generations/`: gerações publicadas imutáveis por fingerprint.

Não edite esses arquivos enquanto o Koba estiver iniciado. Para descartar uma geração
corrompida, encerre o Koba e mova somente o diretório exato do fingerprint para uma pasta
de backup; na próxima tentativa ele será reconstruído. Não apague toda a pasta `.koba`
como procedimento de rotina.

## Solução de problemas

| Sintoma ou código | O que conferir |
| --- | --- |
| `PROFILE_NOT_FOUND` | O arquivo existe em `config/ds-profiles/` e o `id` está correto. |
| `PROFILE_INVALID` | Schema, cinco pacotes, versões exatas e integridade dos tarballs. |
| `TARBALL_OVERRIDE_MISSING` | A `ref` possui caminho absoluto no arquivo local de overrides. |
| `INTEGRITY_MISMATCH` | O `.tgz` é o mesmo usado para calcular o SHA-512. |
| `RESOLUTION_FAILED` | Registry, autenticação, rede e existência das versões declaradas. |
| `VALIDATION_FAILED` | Build do DS, `docs.json`, entrypoints, CSS, fontes, tokens e peers. |
| Componente `partial` | Abra os detalhes do manifesto e confira o export ausente em WC, React ou Angular. |
| Categoria `Sem categoria` | O pacote não distribuiu metadata de story; a validação técnica continua disponível. |
| `HEALTH_CHECK_FAILED` | As portas 9000, 9101, 9102 e 9103 estão livres e respondendo. |
| `STALE_REVISION` | A origem mudou em outra aba; atualize a página e tente novamente. |
| `BUSY` | Aguarde a troca atual terminar. |
| `ROLLBACK_FAILED` | Interrompa a validação e peça ao Dev para reiniciar o supervisor. |
| `EADDRINUSE` ou `STACK_PORT_FOREIGN` ao iniciar `pnpm stack` | Confirme que está executando a versão atual do branch. O runner libera processos do Koba/Anemoi em 8999, 9000, 9101, 9102, 9103 e 9200, mas preserva qualquer aplicação estrangeira e informa seu PID/diretório. |
| Ambiente não restaura pela URL | Confirme que `env` contém JSON válido e `version: 3`; URLs v1/v2 migram para locale pt-BR, v1 também migra para **Janela atual**, e campos inválidos voltam individualmente ao default. |
| Locale muda, mas o texto não traduz | Confira o texto de apoio do campo **Idioma do componente**: `apenas lang` significa que a origem não declarou prop compatível. Mesmo com `objeto` ou `código`, tradução depende do contrato real do componente; compare WC, React e Angular e registre divergências. |
| Locale diverge dentro de viewport fixo | Aguarde o status **aplicado** e confira `data-koba-locale` nos hosts. Em componentes, falha de confirmação restaura **Janela atual**; em cenários, o preset permanece e o parent mostra o timeout sem aceitar evidência parcial. |
| Cenário fixed não confirma | Confira o status dentro do iframe, a runtime na URL do parent e os quatro servidores. O parent só confirma depois do settlement exato; após timeout, altere o preset para tentar novamente. |
| Runtime desabilitada | Abra o manifesto e confira o motivo do binding ausente para o componente atual. |
| `Verificar` desabilitado | Retorne para GOL, claro, locale pt-BR, **Janela atual**, grid desligado e mantenha React + Angular selecionados. |
| Grid não aparece | Confirme que o componente já montou dentro de um stage e que **Grid** está ligado. |
| Preset voltou para Janela atual | O frame não confirmou o handshake ou a dimensão; confira os quatro servidores e selecione o preset novamente. |
| Canvas Desktop excede a tela | Isso preserva os 1440 px CSS reais. Foque o canvas e use `←`/`→`, `Home`/`End` ou a rolagem da região **Viewport de validação**; não aplique zoom. |
| URL contém `kobaFrame` no topo | Recarregue a URL; o shell remove o parâmetro técnico automaticamente. Se persistir, registre a URL completa para o Dev. |

Se o profile de exemplo retornar `404` no registry público, isso é esperado: ele é
ilustrativo. Use um profile real e a configuração de registry da organização.

## Verificações antes de entregar para QA

```bash
pnpm test
pnpm test:a11y
pnpm build --profile <id-do-profile>
pnpm serve:prod
```

O Dev deve registrar o `id` do profile, fingerprint exibido e URL do Koba entregue. O QA
usa esses três dados para confirmar que está validando a geração correta.
