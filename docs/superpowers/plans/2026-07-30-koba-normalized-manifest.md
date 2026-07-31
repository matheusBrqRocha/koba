# Plano de implementação — Manifesto normalizado do Koba

## 1. Contrato e validação

- adicionar os tipos do manifesto ao `@koba/contract`;
- adicionar JSON Schema versionado;
- implementar validação estrutural e de invariantes;
- cobrir contrato com fixtures positivas e negativas.

## 2. Normalizador

- separar leitura de stories e inspeção de entrypoints;
- derivar metadata completa de props, eventos, slots e presets;
- detectar WC, React e Angular;
- calcular status, resumo, diagnóstico e identidade sanitizada;
- manter `buildCatalog` como projeção temporária.

## 3. Origem local e publicada

- expor a geração inteira ao plugin de manifesto;
- enriquecer o snapshot da origem com resumo;
- garantir que packages publicados sem `src/` usem fallback;
- impedir caminhos absolutos no documento público.

## 4. Dev e build QA

- servir `/koba-manifest.json` em todos os Vites;
- gravar o mesmo documento no build estático;
- remover a dependência do shell em `/catalog.json`;
- validar o documento no consumidor.

## 5. Consumo e interface

- distribuir `manifest.components` aos MFEs;
- usar disponibilidade normalizada nos estados de runtime;
- exibir contagem/cobertura nos detalhes da origem;
- adicionar cobertura textual compacta aos catálogos existentes;
- manter uma única ação por card.

## 6. Verificação

- testes unitários e de contrato;
- build local;
- smoke estático;
- Playwright/axe;
- revisão separada de layout;
- revisão separada de acessibilidade;
- correção dos achados P0/P1;
- documentação no `how-to-use`;
- registro da entrega no Obsidian.
