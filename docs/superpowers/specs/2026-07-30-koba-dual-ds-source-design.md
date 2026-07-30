# Koba — Origem dupla do Design System para Dev e QA

**Data:** 2026-07-30

**Status:** aprovado para especificação; implementação depende da revisão deste documento

**Escopo:** seleção transacional de origem do Tangerina DS no ambiente de desenvolvimento e geração de build imutável para validação por QA

## 1. Contexto e posicionamento do produto

O Koba é o ambiente de validação do Tangerina DS para desenvolvedores e QA. Ele deve permitir verificar o mesmo conjunto de componentes em Web Components, React e Angular, com identidade de origem explícita e evidências reproduzíveis.

O Koba não substitui nem compete com o Storybook:

- o Storybook continua sendo a referência canônica de documentação, API, propriedades, variantes e exemplos isolados;
- o Koba valida integração, paridade entre tecnologias, eventos, layout, acessibilidade, estados reais de execução e comportamento do pacote que será entregue;
- links para o Storybook podem complementar a validação, mas o Koba não deve duplicar sua função editorial.

O fluxo operacional possui dois públicos:

- **Dev:** prepara o Koba, escolhe a origem do DS, resolve dependências, corrige problemas e gera o build de validação;
- **QA:** recebe o Koba já iniciado em um ambiente preparado pelo Dev e valida a origem que foi incorporada ao build.

Esta task entrega a base técnica e a experiência local para esses fluxos, além do comando de build parametrizado. A criação ou publicação de um ambiente de produção não faz parte deste escopo.

## 2. Objetivos e critérios de sucesso

A solução deve:

1. permitir que o Dev execute o Koba usando o checkout local completo do Tangerina DS;
2. permitir que o Dev execute o Koba usando um profile publicado e versionado no Git;
3. resolver atomicamente os cinco pacotes que compõem uma origem publicada;
4. aceitar versões exatas de registry e arquivos `.tgz` com integridade SHA-512;
5. impedir que uma origem inválida substitua a origem ativa;
6. aplicar uma nova origem por meio de restart controlado do Koba;
7. preservar rota, query string e hash após um restart bem-sucedido;
8. gerar um build imutável com `pnpm build --profile <id>`;
9. exibir no build a identidade da origem somente para leitura;
10. fornecer fingerprint e comprovante dos pacotes incorporados ao build;
11. manter os controles operacionais utilizáveis mesmo se o DS selecionado estiver quebrado;
12. documentar de ponta a ponta os fluxos de Dev e QA;
13. validar que Web Components, React e Angular usam a mesma geração resolvida.

O sucesso não é apenas “o servidor iniciou”. Uma ativação publicada só é considerada válida quando a resolução, os contratos do catálogo, os entrypoints, os assets, os peers, os smoke builds e os health checks obrigatórios forem aprovados.

## 3. Fora do escopo

Não fazem parte desta task:

- criar, configurar ou publicar um ambiente de produção;
- criar pipeline de deploy;
- fazer hot swap do DS sem reload;
- permitir edição ad hoc de cada pacote pela interface;
- aceitar ranges, tags ou aliases não exatos de registry;
- reconstruir ou inferir um manifesto ausente;
- fazer fallback silencioso para outra origem;
- armazenar tokens ou credenciais de registry;
- transformar o Koba em documentação concorrente ao Storybook;
- normalizar artefatos antigos que não respeitem o contrato de publicação;
- permitir que QA instale ou altere pacotes no build entregue.

Uma origem publicada pode combinar pacotes de registry e `.tgz`, mas essa composição é declarada em arquivo de configuração versionado. A interface seleciona apenas o profile completo.

## 4. Decisões principais

| Tema | Decisão |
| --- | --- |
| Unidade de seleção | Uma origem completa, nunca um pacote isolado |
| Origem local | Um único checkout raiz para os cinco pacotes |
| Origem publicada | Profile versionado em `config/ds-profiles/*.json` |
| Registry | Apenas versão exata |
| Tarball | Referência lógica no profile, caminho local no override e SHA-512 obrigatória |
| Aplicação | Seleção pendente + ação explícita para aplicar e recarregar |
| Mutação do projeto | Não alterar permanentemente `package.json` nem o lockfile do Koba |
| Falha | Preservar origem anterior, exibir diagnóstico e permitir retry |
| Runtime Dev | Supervisor estável controla os processos Vite filhos |
| Build QA | Imutável, parametrizado por profile e somente leitura |
| Catálogo | Deve vir da mesma origem resolvida dos pacotes |
| Controles da barra | HTML nativo e CSS do Koba, independentes do DS em validação |
| Documentação | `docs/how-to-use.md`, README, schemas e exemplos |

## 5. Vocabulário de domínio

### Origem do DS

Conjunto coerente que fornece os cinco pacotes Tangerina usados por todas as superfícies do Koba.

### Origem local

Checkout local único que contém os projetos ou artefatos esperados dos cinco pacotes. A identidade local inclui, quando disponível:

- caminho resolvido;
- branch;
- commit;
- estado clean/dirty;
- horário ou identidade do build;
- resultado do guard de frescor.

O caminho local é resolvido na inicialização pela configuração do ambiente, mantendo compatibilidade com `DS_ROOT`, e depois pelo fallback de checkout irmão já existente.

### Profile publicado

Bill of materials versionado que fixa a composição completa da origem publicada. Não é conta de usuário, permissão, persona ou configuração de QA.

Um profile:

- possui identificador estável e legível;
- declara exatamente os cinco pacotes suportados;
- usa versões exatas para itens de registry;
- pode referenciar tarballs por um identificador lógico;
- exige SHA-512 para cada tarball;
- pode combinar registry e tarball;
- nunca contém credenciais nem caminhos privados da máquina;
- é selecionado atomicamente.

### Seleção pendente

Origem escolhida no controle, mas ainda não aplicada. Alterar o `<select>` não inicia resolução, restart ou reload.

### Origem ativa

Última origem confirmada pelo controlador. Ela permanece ativa até que outra candidata conclua todas as etapas obrigatórias.

### Geração

Descrição resolvida e coerente da origem que todos os processos do Koba devem consumir. Para origem publicada, a geração materializada é imutável e indexada por fingerprint.

### Comprovante de origem

Documento seguro e serializável incorporado ao build. Registra o profile, o fingerprint e a identidade resolvida dos cinco pacotes, sem caminhos locais, tokens ou dados secretos.

## 6. Configuração e schemas

### 6.1 Estrutura de arquivos

```text
config/
  ds-profiles/
    example-alpha.json
  schemas/
    ds-profile.schema.json
    ds-source-overrides.schema.json
.koba/
  ds-source.active.json
  ds-source.overrides.json
  ds-source/
    journal.json
    generations/
      <fingerprint>/
```

Política de versionamento:

- `config/ds-profiles/*.json`: commitado;
- `config/schemas/*.json`: commitado;
- profile de exemplo válido: commitado;
- `.koba/ds-source.active.json`: ignorado pelo Git;
- `.koba/ds-source.overrides.json`: ignorado pelo Git;
- `.koba/ds-source/journal.json`: ignorado pelo Git;
- `.koba/ds-source/generations/`: ignorado pelo Git.

### 6.2 Pacotes obrigatórios

O profile deve declarar exatamente:

1. `@gol-smiles/tangerina-web-core`;
2. `@gol-smiles/tangerina-react`;
3. `@gol-smiles/tangerina-angular`;
4. `@gol-smiles/tangerina-fonts`;
5. `@gol-smiles/tangerina-token`.

Um profile com pacote ausente, duplicado ou adicional é inválido.

### 6.3 Exemplo de profile

As versões abaixo são ilustrativas. O arquivo real de exemplo deve continuar válido pelo schema, sem ser tratado como recomendação de release.

```json
{
  "schemaVersion": 1,
  "id": "alpha-integrada-2026-07-30",
  "label": "Alpha integrada — 30/07/2026",
  "description": "Composição preparada pelo Dev para validação integrada.",
  "packages": {
    "@gol-smiles/tangerina-web-core": {
      "kind": "registry",
      "version": "0.1.0-alpha.4"
    },
    "@gol-smiles/tangerina-react": {
      "kind": "registry",
      "version": "0.0.2-alpha.4"
    },
    "@gol-smiles/tangerina-angular": {
      "kind": "registry",
      "version": "0.0.2-alpha.4"
    },
    "@gol-smiles/tangerina-fonts": {
      "kind": "tarball",
      "ref": "fonts-alpha-1",
      "version": "0.0.1-alpha.1",
      "integrity": "sha512-9KUSr5ID4xAYCCUhqIrNynghMYKEQV6xMbnqwZh8BlIjteFW6t7LH5IJbjkShyUX65Sc7fIa96wOBvXenaBw7w=="
    },
    "@gol-smiles/tangerina-token": {
      "kind": "registry",
      "version": "0.0.1-alpha.2"
    }
  }
}
```

Regras para itens de registry:

- `version` é obrigatória;
- `latest`, tags, `workspace:`, `link:`, `file:`, `^`, `~`, ranges e curingas são rejeitados;
- a integridade encontrada durante a resolução é registrada no comprovante;
- autenticação é herdada da configuração normal do pnpm/npm da máquina.

Regras para tarballs:

- `ref`, `version` e `integrity` são obrigatórios;
- `integrity` deve usar SHA-512;
- o profile não contém o caminho físico do arquivo;
- o nome e a versão declarados devem corresponder ao `package.json` do tarball;
- o hash do arquivo deve corresponder antes de qualquer materialização.

### 6.4 Exemplo de override local

```json
{
  "schemaVersion": 1,
  "tarballs": {
    "fonts-alpha-1": "/Users/dev/artefatos/tangerina-fonts-0.0.1-alpha.1.tgz"
  }
}
```

O override é local e ignorado pelo Git. A documentação deve recomendar caminhos absolutos e explicar que cada máquina resolve as mesmas referências lógicas para arquivos locais cuja integridade é verificada.

### 6.5 Estado ativo

O estado ativo é pequeno, local e gravado atomicamente:

```json
{
  "schemaVersion": 1,
  "revision": 7,
  "kind": "published",
  "id": "alpha-integrada-2026-07-30",
  "fingerprint": "sha256:...",
  "activatedAt": "2026-07-30T18:00:00.000Z"
}
```

Para origem local, `kind` é `local`, `id` é `local` e a identidade detalhada é calculada novamente pelo inspector. O estado não deve persistir credenciais.

## 7. Arquitetura

### 7.1 Limite principal

A complexidade operacional deve ficar concentrada em um módulo profundo chamado, conceitualmente, `DsSourceControl`. Sua interface externa deve permanecer pequena:

```ts
interface DsSourceControl {
  inspect(): Promise<DsSourceSnapshot>;
  activate(command: ActivateDsSourceCommand): Promise<ActivationResult>;
}

interface ActivateDsSourceCommand {
  selection: { kind: "local" } | { kind: "published"; profileId: string };
  expectedRevision: number;
}
```

`inspect()` fornece tudo o que a UI precisa para representar:

- origem ativa;
- seleção disponível;
- revision atual;
- identidade local ou publicada;
- estado da operação;
- diagnósticos seguros;
- capacidade de retry;
- modo `dev` ou `build-readonly`.

`activate()` executa uma única transação controlada. Falhas esperadas retornam valores tipados; não devem depender de exceções atravessando a camada de UI.

### 7.2 Módulos internos

O controlador encapsula:

- carregador e validador de profile;
- resolvedor de checkout local;
- resolvedor de versão exata de registry;
- resolvedor e verificador de `.tgz`;
- materializador pnpm;
- construtor de geração;
- validador de contratos e smoke builds;
- store atômico do estado ativo;
- journal de ativação;
- supervisor dos processos Vite;
- health checker;
- mecanismo de rollback;
- redator do comprovante;
- adaptadores de filesystem e processo;
- adaptadores em memória para testes.

A UI fica em um módulo separado, conceitualmente `DsSourceBar`. Ela consome o snapshot e envia comandos; não conhece pnpm, cache, aliases, paths de pacotes ou processos filhos.

### 7.3 Concorrência

- apenas uma ativação pode estar em andamento;
- `expectedRevision` impede que uma aba antiga sobrescreva uma decisão mais recente;
- uma segunda ativação simultânea retorna `BUSY`;
- revision divergente retorna `STALE_REVISION`;
- retry é uma nova chamada explícita a `activate()`;
- os botões permanecem coerentes com o snapshot retornado pelo servidor, não com estado otimista isolado do navegador.

## 8. Supervisor de desenvolvimento

O script `pnpm dev` deve iniciar um supervisor estável em vez de delegar diretamente todo o ciclo de vida para `pnpm -r --parallel dev`.

O supervisor:

1. carrega schemas, profiles, overrides e estado ativo;
2. recupera ou encerra com segurança um journal incompleto;
3. resolve a origem ativa;
4. prepara a geração compartilhada;
5. inicia os processos Vite filhos;
6. expõe o snapshot e a operação de ativação para a barra;
7. monitora saúde e término dos filhos;
8. mantém seu próprio processo ativo durante a troca de origem.

Todos os filhos recebem a mesma geração por configuração explícita. Nenhum filho resolve independentemente “o pacote mais próximo”.

O protocolo HTTP interno deve ser limitado ao ambiente Dev e protegido contra mutações acidentais:

- bind local por padrão;
- operações de leitura e ativação separadas;
- validação de payload e revision;
- sem exposição de caminhos ou credenciais nos erros enviados à UI;
- apenas uma transação mutável por vez.

O endpoint concreto e seu formato serão definidos no plano de implementação, preservando a interface de domínio acima.

## 9. Fluxo de ativação transacional

### 9.1 Máquina de estados

```text
idle
  -> preparing
  -> validating
  -> restarting
  -> ready

preparing | validating | restarting
  -> failed
  -> rollback
  -> ready(previous)

rollback
  -> fatal(ROLLBACK_FAILED)
```

### 9.2 Sequência

1. receber a seleção e conferir `expectedRevision`;
2. adquirir o lock de ativação;
3. registrar no journal a origem anterior e a candidata;
4. validar schema e disponibilidade da candidata;
5. resolver os cinco pacotes;
6. verificar identidades, versões e integridades;
7. construir uma geração candidata isolada;
8. validar catálogo, entrypoints, peers, assets e coerência;
9. executar smoke builds;
10. parar os filhos atuais de forma controlada;
11. iniciar todos os filhos com a geração candidata;
12. executar health checks;
13. gravar o estado ativo atomicamente;
14. incrementar revision;
15. concluir o journal;
16. sinalizar ao navegador que o reload pode ocorrer.

A origem anterior continua sendo a origem confirmada até a etapa 13.

### 9.3 Falha e rollback

Se a candidata falhar antes do restart, os filhos atuais não são interrompidos.

Se falhar depois que o restart começou:

1. encerrar os filhos candidatos;
2. reiniciar os filhos com a geração anterior;
3. executar health checks da origem anterior;
4. manter o estado ativo anterior;
5. retornar diagnóstico persistente e opção de retry.

Se o rollback também falhar, o sistema deve retornar `ROLLBACK_FAILED`, manter o journal para diagnóstico e nunca anunciar sucesso ou fallback normal.

Na próxima inicialização, um journal incompleto deve ser inspecionado antes de iniciar os filhos. O controlador tenta restaurar a última origem confirmada e informa a recuperação no snapshot.

## 10. Geração, cache e fingerprint

### 10.1 Origem publicada

Cada profile publicado resolvido produz uma geração imutável em:

```text
.koba/ds-source/generations/<fingerprint>/
```

A geração contém apenas o necessário para:

- apontar aliases e entrypoints;
- acessar os cinco pacotes;
- servir manifesto e assets;
- produzir o comprovante;
- reutilizar uma resolução já validada.

Não há alteração permanente dos manifests ou do lockfile principal do Koba. Qualquer workspace auxiliar criado para o pnpm pertence à geração ignorada pelo Git.

### 10.2 Origem local

A origem local produz um descritor de geração comum que aponta para o mesmo checkout raiz. O código continua podendo ser observado pelo Vite, mas todos os filhos recebem os mesmos paths resolvidos e o mesmo contrato de catálogo.

A identidade local pode mudar sem criar uma release. Branch, commit, dirty state e frescor aparecem na barra, mas não são apresentados como equivalentes a um comprovante imutável de build publicado.

### 10.3 Fingerprint

O fingerprint publicado é SHA-256 da representação canônica e ordenada de:

- versão do schema da geração;
- id do profile;
- nome de cada pacote;
- kind de cada pacote;
- versão resolvida;
- integridade resolvida;
- identidade do contrato de catálogo;
- versão dos validadores que afetam compatibilidade.

Paths locais, timestamps, nomes de usuário, tokens e ordem acidental das chaves não participam do fingerprint.

O cache só pode ser reutilizado se:

- o fingerprint completo coincidir;
- o marker de validação existir;
- os arquivos esperados existirem;
- a versão dos validadores for compatível.

## 11. Build parametrizado e experiência de QA

O Dev gera o artefato com:

```bash
pnpm build --profile <id>
```

O comando:

1. localiza o profile commitado;
2. carrega o override local quando necessário;
3. executa os mesmos resolvedores e validadores do supervisor;
4. prepara ou reutiliza a geração imutável;
5. executa os builds de root, Web Components, React e Angular;
6. incorpora o comprovante e o fingerprint;
7. falha por completo se alguma superfície não usar a mesma geração.

O artefato de build contém um JSON público de comprovante, por exemplo:

```json
{
  "schemaVersion": 1,
  "profileId": "alpha-integrada-2026-07-30",
  "fingerprint": "sha256:...",
  "builtAt": "2026-07-30T18:00:00.000Z",
  "packages": {
    "@gol-smiles/tangerina-web-core": {
      "version": "0.1.0-alpha.4",
      "source": "registry",
      "integrity": "sha512-..."
    }
  }
}
```

O comprovante real lista os cinco pacotes. `builtAt` informa quando o artefato foi gerado, mas não participa do fingerprint.

No build:

- a barra mostra profile, fingerprint abreviado, versões e detalhes;
- todos os controles de seleção e ativação são omitidos;
- não existe endpoint mutável;
- QA não instala, resolve ou troca pacotes;
- a identidade visível corresponde ao comprovante incorporado;
- um link ou ação de copiar pode fornecer a evidência completa sem expor dados locais.

Servir ou fazer deploy desse diretório é responsabilidade de uma etapa posterior.

## 12. Pipeline de validação

### 12.1 Configuração

- schema version suportada;
- id único;
- exatamente cinco pacotes;
- versões de registry exatas;
- tarballs com ref, version e SHA-512;
- override disponível para cada ref;
- nenhum campo desconhecido crítico.

### 12.2 Identidade e integridade

- nome real do pacote corresponde à chave;
- versão real corresponde ao profile;
- hash do tarball corresponde ao declarado;
- integridade de registry é capturada;
- arquivos resolvidos pertencem à geração candidata;
- nenhum path escapa da raiz materializada esperada.

### 12.3 Manifesto e catálogo

- o manifesto suportado existe na origem;
- o formato é compatível com o Koba;
- a coleção não é vazia;
- tags de componentes são únicas;
- histórias e metadados referenciados podem ser lidos;
- o catálogo servido vem da mesma geração dos pacotes.

Uma origem sem manifesto compatível é rejeitada. Recriar ou normalizar o manifesto é outra task.

### 12.4 Web Components

- loader e register esperados existem;
- custom elements e entrypoints utilizados pelo Koba são importáveis;
- CSS e assets referenciados existem;
- o runtime WC puro registra e renderiza um smoke component;
- o catálogo identifica tags compatíveis.

### 12.5 React

- exports consumidos pelo MFE React existem;
- peers suportam a versão de React adotada pelo Koba;
- wrappers correspondem aos componentes exigidos pelo catálogo;
- um smoke build e um smoke import são concluídos;
- contratos de propriedades e eventos usados na comparação permanecem disponíveis.

### 12.6 Angular

- exports e `DIRECTIVES` consumidos pelo MFE Angular existem;
- o pacote é compatível com o linker e a versão Angular adotada;
- peers são coerentes;
- um smoke build e um smoke import são concluídos;
- contratos de propriedades e eventos usados na comparação permanecem disponíveis.

### 12.7 Tokens, fontes e assets

- entrypoints de tokens e fontes existem;
- URLs e caminhos usados em CSS são resolvíveis;
- assets obrigatórios estão presentes;
- as três superfícies não apontam para origens diferentes de tokens ou fontes.

### 12.8 Coerência transversal

- root, WC, React e Angular recebem o mesmo fingerprint;
- os cinco pacotes pertencem ao mesmo profile;
- o catálogo é o da geração ativa;
- não há resolução residual pelos `link:` atuais;
- o build falha se detectar mistura de gerações.

### 12.9 Health checks

Após restart, o supervisor verifica as superfícies esperadas nos ports atuais:

- root: `9000`;
- WC: `9101`;
- React: `9102`;
- Angular: `9103`.

O plano de implementação deve validar os endpoints reais existentes em cada servidor e definir timeout e tentativas curtas, sem mascarar processos permanentemente quebrados.

## 13. Integração com Vite, catálogo e DS guard

O resolvedor atual baseado apenas em `DS_ROOT` ou checkout irmão deve passar a consumir o descritor da geração produzido por `DsSourceControl`.

Regras:

- cada Vite config recebe explicitamente os aliases da geração;
- o plugin de catálogo recebe explicitamente a origem do manifesto da geração;
- o guard local continua calculando branch, commit, dirty state e frescor para origem local;
- para origem publicada, o guard apresenta profile, versions, integrities e fingerprint;
- `fetchCatalog()` deve invalidar seu cache quando o fingerprint muda;
- a origem publicada nunca reutiliza silenciosamente o catálogo local;
- import maps de Dev e build devem apontar para artefatos construídos com a mesma geração;
- o endpoint de status deve evoluir sem quebrar consumidores durante a migração.

O contrato de status deixa de ser apenas branch/build freshness e passa a representar uma união discriminada:

```ts
type DsSourceIdentity =
  | {
      kind: "local";
      branch?: string;
      commit?: string;
      dirty: boolean;
      buildFresh: boolean;
    }
  | {
      kind: "published";
      profileId: string;
      fingerprint: string;
      packages: Record<string, { version: string; source: "registry" | "tarball" }>;
    };
```

Os tipos reais devem manter diagnósticos e metadata necessários sem enviar informações sensíveis ao browser.

## 14. Barra global de origem

### 14.1 Posição e hierarquia

A barra aparece imediatamente abaixo do header global e substitui a faixa de status do DS já existente. Não deve criar uma terceira camada redundante.

Ela comunica, nessa ordem:

1. origem ativa;
2. identidade resumida;
3. seleção pendente, somente em Dev;
4. ação explícita;
5. progresso ou falha;
6. detalhes expansíveis.

Os controles usam HTML nativo e CSS do Koba. Eles não podem depender de componentes do Tangerina que estão sendo validados, pois uma origem quebrada não pode tornar o próprio mecanismo de recuperação inutilizável.

### 14.2 Modo Dev

O modo Dev contém:

- rótulo permanente “Origem ativa”;
- badge textual `Local` ou `Publicado`;
- branch/commit/dirty/frescor para local;
- label do profile e fingerprint abreviado para publicado;
- `<select>` nativo com `Local` e profiles publicados disponíveis;
- indicação explícita quando a seleção é diferente da origem ativa;
- botão `Aplicar origem e recarregar Koba`;
- disclosure de detalhes;
- região persistente de progresso;
- alerta persistente em caso de falha;
- ação de tentar novamente quando aplicável.

O `<select>` foi escolhido porque a quantidade de profiles pode superar cinco e a barra deve permanecer compacta. Alterar sua opção apenas atualiza a seleção pendente.

O botão de aplicar:

- fica desabilitado quando não existe diferença;
- inicia uma operação por clique;
- não recebe duplo disparo enquanto busy;
- descreve claramente que haverá reload;
- não perde o contexto da origem que está ativa.

### 14.3 Modo build/QA

O modo somente leitura contém:

- label do profile;
- fingerprint abreviado;
- versões resumidas;
- disclosure ou ação de copiar o comprovante;
- nenhuma seleção;
- nenhum botão de aplicar;
- nenhuma chamada para endpoint mutável.

### 14.4 Responsividade

- desktop: uma linha principal, com detalhes secundários recolhidos;
- tablet: grupos podem quebrar em duas linhas;
- mobile: blocos empilhados na ordem de leitura;
- alvos interativos com pelo menos 48 × 48 px;
- `Local`, `Publicado`, status e ação nunca são truncados;
- branch, ids e versões podem usar truncamento visual, mantendo valor completo acessível nos detalhes;
- a barra não deve causar overflow horizontal a 390 px.

## 15. Acessibilidade e gerenciamento de foco

Requisitos obrigatórios:

- `<label>` programático para o `<select>`;
- nome acessível claro para botão, detalhes, copiar e retry;
- foco visível em todos os controles;
- ordem de foco correspondente à ordem visual;
- nenhum restart disparado apenas por navegação no `<select>`;
- estado busy comunicado por texto e `aria-busy`;
- região dedicada `role="status"` para progresso não crítico;
- região dedicada `role="alert"` para falhas;
- mensagens persistentes no DOM, sem substituir toda a barra com `innerHTML`;
- nenhuma região viva envolvendo metadados que mudam com frequência;
- contraste compatível com WCAG AA;
- suporte a `forced-colors`;
- suporte a `prefers-reduced-motion`;
- movimento não é a única indicação de progresso;
- alvos mínimos de 48 px;
- estado ativo e seleção pendente não dependem apenas de cor.

Antes do reload, o navegador salva em `sessionStorage`:

- pathname;
- query string;
- hash;
- id da operação;
- marcador de retorno da ativação;
- alvo lógico de foco.

Depois do reload:

1. a mesma URL é restaurada;
2. a barra lê o marcador;
3. anuncia o resultado em sua região de status ou alerta;
4. move o foco para uma confirmação apropriada ou devolve-o ao controle lógico equivalente;
5. remove o marcador consumido.

O comportamento atual de focar título apenas quando o pathname muda não cobre esse caso e deverá ser evoluído explicitamente.

## 16. Modelo de erros

Erros esperados são retornados com código estável, mensagem segura e detalhes sanitizados.

| Código | Situação | Efeito |
| --- | --- | --- |
| `BUSY` | Outra ativação está em andamento | Não altera estado |
| `STALE_REVISION` | A UI operava sobre snapshot antigo | Solicita atualização |
| `PROFILE_NOT_FOUND` | Profile selecionado não existe | Mantém origem anterior |
| `PROFILE_INVALID` | Schema ou composição inválida | Mantém origem anterior |
| `LOCAL_CHECKOUT_INVALID` | Checkout local incompleto ou incompatível | Mantém origem anterior |
| `TARBALL_OVERRIDE_MISSING` | Ref não possui caminho local | Mantém origem anterior |
| `INTEGRITY_MISMATCH` | Hash ou identidade não corresponde | Mantém origem anterior |
| `RESOLUTION_FAILED` | Registry ou materialização falhou | Mantém origem anterior |
| `VALIDATION_FAILED` | Contrato, manifesto, peer, asset ou smoke inválido | Mantém origem anterior |
| `RESTART_FAILED` | Filhos candidatos não iniciaram | Executa rollback |
| `HEALTH_CHECK_FAILED` | Superfície não ficou saudável | Executa rollback |
| `ROLLBACK_FAILED` | Origem anterior não foi restaurada | Estado fatal explícito |

As mensagens de UI devem dizer:

- o que não foi aplicado;
- em qual etapa ocorreu a falha;
- que a origem anterior continua ativa, quando isso for verdadeiro;
- qual ação segura o Dev pode tomar;
- onde encontrar detalhes técnicos.

Não deve existir mensagem enganosa de “usando local” se o rollback não foi comprovado.

## 17. Documentação de uso

### 17.1 Documento principal

Criar `docs/how-to-use.md` como guia oficial. O README deve destacar e apontar para ele.

O guia contém:

1. o que é o Koba;
2. limite entre Koba e Storybook;
3. responsabilidades de Dev e QA;
4. pré-requisitos;
5. como iniciar com checkout local;
6. como interpretar branch, commit, dirty e frescor;
7. o que é um profile;
8. schema e exemplo de profile;
9. como usar versões exatas de registry;
10. como gerar SHA-512 de um `.tgz`;
11. como criar o override local;
12. como trocar origem na interface Dev;
13. significado de seleção pendente e origem ativa;
14. o que acontece durante restart e rollback;
15. como executar `pnpm build --profile <id>`;
16. como Dev entrega o build para QA;
17. como QA confere profile, fingerprint e comprovante;
18. troubleshooting por código de erro;
19. como limpar somente gerações inválidas ou obsoletas com segurança;
20. limitações atuais, inclusive ausência de deploy nesta task.

### 17.2 Exemplos e validação documental

- profile de exemplo deve passar pelo schema;
- override de exemplo deve usar valor claramente fictício;
- comandos documentados devem existir e ser cobertos por smoke test;
- nomes de scripts e paths devem ser testados para evitar documentação obsoleta;
- o README não deve duplicar todo o guia.

## 18. Estratégia de testes

### 18.1 Unidade e contrato

Testar `DsSourceControl` com adaptadores em memória:

- `inspect()` nos modos local, publicado e build-readonly;
- ativação bem-sucedida;
- falha antes do restart;
- falha durante o restart;
- rollback bem-sucedido;
- rollback falho;
- retry;
- lock de concorrência;
- `expectedRevision`;
- journal incompleto;
- escrita atômica do estado;
- sanitização de erro.

Testar schemas e exemplos:

- profile válido;
- falta e excesso de pacote;
- ranges e tags proibidos;
- tarball sem ref, version ou integrity;
- override ausente;
- hash divergente;
- nome ou versão interna divergente;
- profile misto registry/tarball.

### 18.2 Integração

- geração publicada não altera `package.json` e lockfile principais;
- root, WC, React e Angular recebem o mesmo fingerprint;
- catálogo vem da geração ativa;
- invalidar cache ao trocar fingerprint;
- smoke import dos três runtimes;
- smoke build dos quatro aplicativos;
- health checks nos quatro ports;
- processo supervisor permanece vivo durante restart;
- restauração da origem anterior funciona após falha candidata.

### 18.3 E2E e acessibilidade

Com Playwright e axe:

- existe exatamente um controle de seleção em Dev;
- mudar `<select>` não ativa nem recarrega;
- aplicar inicia apenas uma operação;
- estágios preparing, validating e restarting são anunciados;
- pathname, query e hash sobrevivem ao reload;
- foco é restaurado de forma previsível;
- falha exibe `role="alert"`, mantém origem anterior e oferece retry;
- controles continuam disponíveis quando o DS candidato falha;
- UI de build não possui controles mutáveis;
- comprovante do build corresponde ao profile;
- navegação completa por teclado;
- alvos de 48 px;
- viewport mobile de 390 px sem overflow;
- contraste e axe nos estados idle, pending, busy, success e failure;
- comportamento com `forced-colors`;
- comportamento com `prefers-reduced-motion`;
- ausência de perda de foco causada por substituição de DOM.

## 19. Áreas previstas de implementação

A implementação deverá afetar, no mínimo:

- scripts de inicialização e build na raiz;
- novo módulo de controle de origem;
- schemas e profiles;
- armazenamento local ignorado;
- configuração compartilhada de Vite;
- plugin de catálogo;
- DS guard e contrato de status;
- shell e barra global;
- cache do catálogo;
- import maps ou geração equivalente;
- build de root, WC, React e Angular;
- testes unitários, de contrato, integração, E2E e acessibilidade;
- README e `docs/how-to-use.md`.

O plano deve decompor essas áreas em commits pequenos e verificáveis, sem misturar mudanças não relacionadas que já existem no worktree.

## 20. Critérios de aceite

A task estará concluída quando:

- [ ] `pnpm dev` inicia o Koba com supervisor e uma origem válida;
- [ ] origem local usa um único checkout para os cinco pacotes;
- [ ] profiles são validados por schema;
- [ ] os cinco pacotes são obrigatórios e atômicos;
- [ ] registry aceita somente versões exatas;
- [ ] `.tgz` exige override local e SHA-512;
- [ ] alterar a seleção não produz side effect;
- [ ] aplicar executa preparação, validação, restart e health checks;
- [ ] uma origem inválida não substitui a ativa;
- [ ] rollback restaura e comprova a origem anterior;
- [ ] rota, query, hash e foco são preservados;
- [ ] a barra é independente do DS validado;
- [ ] a barra atende aos requisitos de teclado, status, alert, contraste, movimento reduzido e 48 px;
- [ ] todos os runtimes consomem a mesma geração e catálogo;
- [ ] `pnpm build --profile <id>` gera artefato imutável;
- [ ] o build incorpora profile, fingerprint e comprovante dos cinco pacotes;
- [ ] o modo QA/build é somente leitura;
- [ ] não há deploy nem criação de produção;
- [ ] `docs/how-to-use.md`, README, schemas e exemplos estão atualizados;
- [ ] testes unitários, contratos, integração, E2E e axe estão verdes;
- [ ] o Obsidian registra a conclusão e as evidências após a implementação.

## 21. Evoluções posteriores

Possíveis tasks futuras, sem compromisso nesta entrega:

- pipeline de publicação e deploy do build validado;
- retenção e limpeza automatizada de gerações por política;
- assinatura do comprovante;
- comparação histórica entre fingerprints;
- importação assistida de profiles a partir de release;
- normalização de manifests antigos;
- integração do comprovante com evidências de Jira;
- políticas organizacionais de aprovação antes do deploy.

Essas evoluções devem preservar o princípio central: o Koba valida uma origem explícita e reproduzível, enquanto o Storybook continua sendo a documentação canônica dos componentes.
