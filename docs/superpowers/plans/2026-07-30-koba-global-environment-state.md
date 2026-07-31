# Plano de implementação — Estado global de ambiente do Koba

## 1. Contrato puro

- criar tipos e evento do ambiente no `@koba/contract`;
- implementar defaults, normalização, parser e serializer;
- testar campos inválidos, runtimes e roundtrip.

## 2. Coordenador de URL

- criar escritor único de parâmetros;
- migrar `CompareState` sem mudar seu formato;
- preservar query externa e hash;
- cobrir corrida, debounce e cancelamento por chave.

## 3. Adaptador de ambiente

- aplicar atributos atuais e legados;
- publicar evento global;
- aplicar grid e runtimes ao shell;
- restaurar estado em `popstate`.

## 3.1. Proteção da evidência Anemoi

- manter o payload atual do serviço sem inventar campos não suportados;
- desabilitar `Verificar` fora de GOL/claro/sem grid/React+Angular;
- explicar o limite no painel e no `how-to-use`;
- reagir a mudanças do ambiente sem remontar a comparação.

## 4. Estrutura estável do shell

- criar slots fixos para origem e ambiente;
- migrar a barra de origem para seu slot;
- garantir ordem header → origem → ambiente → main;
- manter skip link e foco por rota.

## 5. Barra responsiva

- criar módulo e estilos próprios;
- usar controles HTML nativos;
- mover o mesmo formulário entre desktop e diálogo;
- implementar resumo, status, foco e teardown;
- impedir zero runtimes.

## 6. Participação dos runtimes

- cruzar seleção com disponibilidade do manifesto;
- ocultar e recompor panes da comparação;
- explicar runtime indisponível;
- recuperar foco quando a pane ativa sair.

## 7. Grid de validação

- restringir overlay aos stages;
- seguir tokens/breakpoints do grid Tangerina;
- garantir camada decorativa e sem interceptação.

## 8. Documentação

- atualizar README;
- documentar defaults, URL, controles, teclado, QA e troubleshooting no
  `docs/how-to-use.md`;
- registrar conclusão e limites no Obsidian.

## 9. Verificação e revisão independente

- testes unitários e de contrato;
- Playwright/axe desktop, mobile, dark/Smiles e runtime parcial;
- build e smoke estático;
- `git diff --check`;
- revisão de layout;
- revisão de acessibilidade;
- revisão agnóstica final;
- corrigir achados P0/P1 antes do commit.

## Resultado

Implementação concluída em `codex/environment-state`.

- 368 testes Vitest aprovados;
- 33 testes Playwright/axe aprovados;
- build do shell, WC, React e Angular aprovado;
- `git diff --check` aprovado;
- revisão final agnóstica sem P0/P1;
- revisão final de layout sem P0/P1;
- revisão final de acessibilidade sem P0/P1;
- nenhum ambiente de produção criado ou publicado.
