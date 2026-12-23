# Viktra CRM — Ajustes pedidos no teste do sistema (23/12/2026)

> **Para os agentes:** cada fatia é uma ordem de serviço fechada. Valem as "Regras de todo agente" de `2026-12-17-execucao-paralela.md` e "Como criar uma tela" no topo de `apps/core/screens.py`.

**Objetivo:** texto formatado, página do prospect, busca nas listas de seleção, vários valores estimados por orçamento e exclusão definitiva.

## Decisões

| Pedido | Como fica |
|---|---|
| Negrito, itálico etc. | Editor com botões (negrito, itálico, sublinhado, lista, lista numerada) em Observações, Estratégia de fechamento e O que foi conversado. Base pronta em `apps/core/richtext.py` (filtros `rich` e `plain`, campo `RichTextField`) |
| Tela do prospect | Página em `/prospects/<pk>`, como `mockup/cliente.html`: dados, tarefas e abas Orçamentos, Contatos, Empreendimentos, Evolução e Linha do tempo. Editar passa para `/prospects/<pk>/editar` |
| Busca por nome | Todo seletor de lead, prospect, empreendimento e de ligação de tarefa ganha busca (`select[data-search]`), sem acento e sem maiúsculas |
| Vários valores | `QuoteValue` (descrição opcional e valor). Um é o favorito; `Quote.value` é sempre o favorito enquanto o orçamento não é ganho. O resto do sistema continua lendo `Quote.value` |
| Exclusão definitiva | Leads, prospects, orçamentos e empreendimentos. Só Admin e Diretoria. O que está ligado é apagado junto, listado na confirmação. Com pagamento (ou compra realizada) registrado, a exclusão é recusada. Apaga também o histórico; fica só "código, quem e quando". Muda a regra "nada é apagado" do `system-design.md` |

## Fatias

| Fatia | Entrega | Modelo | Quando |
|---|---|---|---|
| Base | migração `sales 0003`, `richtext.py` e testes, arquivos compartilhados | orquestrador | feito |
| A1 | editor de texto formatado e telas que mostram esses textos | Sonnet, médio | em paralelo |
| A2 | busca nos seletores | Sonnet, médio | em paralelo |
| A3 | valores estimados: regras, tela, testes | Sonnet, alto | em paralelo |
| A4 | página do prospect | Sonnet, médio | em paralelo |
| A5 | exclusão definitiva: regras, confirmação e testes | Sonnet, alto | em paralelo |
| A6 | botões "Excluir" nas telas e jornada no navegador | Sonnet, médio | depois de integrar A1–A5 |
| Saída | integrar, rodar tudo, revisão (Sonnet, alto), publicar com o ok do dono | orquestrador | no fim |

Cada fatia trabalha em uma cópia própria (worktree), com banco próprio (`viktra_<fatia>`), e só edita o CSS e o JS que levam o seu nome.
