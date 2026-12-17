# Ajustes do Comercial no protótipo (v0.4)

> Plano para `mockup/`. Ramo local `v0.4-ajustes`. Nada é publicado sem pedido.

## Decisões confirmadas em 2026-12-16

| Tema | Decisão |
|---|---|
| Próxima ação | Saem o texto **e** o prazo do orçamento. O que fazer e até quando vira **Tarefa**. O "próximo contato" do **lead** continua. |
| Tarefas | Podem não ter vínculo. Vínculo opcional a prospect e/ou orçamento, que só traz o link para a página. Sem vínculo = **atividade pessoal**; com vínculo = **atividade de cliente**. |
| Hoje | **Só tarefas do perfil logado**, em Atividades de cliente e Atividades pessoais. Saem Leads para contatar, Avisar o cliente e Reuniões de hoje (correção do mesmo dia). |
| Painel | Metas pessoais, Tarefas de hoje, pilha de temperatura, pilha de orçamentos e **Kanban de orçamentos** (correção do mesmo dia). |
| Área | Hoje e Painel mudam só no **Comercial**. O Pós-venda só perde "Da equipe". |

## Escolhas deste plano (mudar se estiver errado)

- **"Pedi para outros"** continua na Hoje, abaixo das minhas: é o que o usuário logado pediu, e é ali que se dá o "Ok, vi".

- **Etapas:** Novo → Aguardando informações → Aguardando orçamento → Aguardando envio → Em negociação. Marcar "enviado ao cliente" leva a **Em negociação**.
- **Temperatura** (Quente, Morno, Frio) só existe em **Em negociação**: é pedida ao entrar na etapa e apagada ao sair.
- **Contato** vira um registro único (ligação, WhatsApp, e-mail, reunião, visita…), ligado a **zero ou mais orçamentos**. A reunião de entrega continua nascendo no projeto.
- **Kanban** sai da tela Orçamentos e passa a ser um cartão do Painel comercial.
- **Gráficos em pilha:** uma barra horizontal por gráfico, com legenda (quantidade e valor).
- O protótipo passa a usar um armazenamento novo (`viktra-crm-prototipo-v11`): dados digitados antes deixam de aparecer.

## Tarefas, ordem e agentes

| # | Tarefa | Depende de | Agente |
|---|---|---|---|
| T1 | Menu: Orçamentos acima de Leads | — | orquestrador |
| T2 | Etapas, temperatura e fim da próxima ação | — | Sonnet, esforço alto |
| T3 | Contato no lugar de reunião, com vários orçamentos | T2 | Sonnet, esforço alto |
| T4 | Tarefa com vínculo opcional; fim de "Da equipe" | T3 | Sonnet, médio |
| T5 | Orçamentos em lista, sem funil; Kanban em módulo próprio | T4 | Sonnet, médio |
| T6 | Tela Hoje só com tarefas | T4 | Sonnet, médio (em paralelo com T5) |
| T7 | Painel simplificado, com Kanban | T5, T6 | Sonnet, médio |
| T8 | Glossário, leia-me e testes essenciais | todas | Sonnet, médio |

Rodam juntas as tarefas que não compartilham arquivo (o limite é o arquivo, não a tela):

| Onda | Em paralelo |
|---|---|
| A | T3 · T5 |
| B | T4 + T6 (mesmo agente, mesmos arquivos) · T7 |
| C | T8 |

**Verificação de cada tarefa:** `node --check` nos JS alterados, `node --test tests/mock/t01-telas.test.mjs` (toda tela abre sem erro) e conferência do diff. Sem testes novos.

---

### T1. Menu
`assets/app.js`, `AREAS.comercial.nav`: Painel · Hoje · **Orçamentos** · Leads · Prospects · Empreendimentos · Metas.

### T2. Etapas, temperatura e próxima ação
**Objetivo:** o modelo do orçamento passa a ter as cinco etapas novas, temperatura só em Em negociação e nenhum campo de próxima ação.

- `STAGES` novo; subir `KEY` para `v11`; reescrever o exemplo (`Contato feito` → Aguardando informações, `Visita técnica` → Aguardando orçamento, `Orçamento enviado` e `Negociação` → Em negociação; ter ao menos um em cada etapa).
- Toda regra que usava "Orçamento enviado" passa a usar "Em negociação" (data de envio, formulário do Drive, alerta "enviado sem retorno", meta de enviados).
- `V.moverEtapa(d, etapa, depois)` único: pede temperatura ao entrar em Em negociação, apaga ao sair, grava histórico. Kanban, lista e formulário usam essa regra.
- Remover `acao` e `prox` do orçamento: formulários (criar, editar, reabrir, registrar contato), validação, `incompleto`, rótulos, exemplo, página do orçamento, cartões, Painel, Hoje, alertas de follow-up atrasado, "precisa de intervenção" e higiene de dados.
- **Não mexer** em `lead.prox`, nem em prazos de tarefas, etapas de projeto ou parcelas.

**Pronto quando:** nenhuma tela mostra "próxima ação"; orçamento novo não pede temperatura; mover para Em negociação pede.

### T3. Contato
**Objetivo:** "Reunião" vira "Contato" no Comercial e um contato pode citar vários orçamentos.

- Uma só coleção, `DB.contatos`, no lugar de `meetings` e `interactions`: `{ id, clientId, code, at, kind, text, by, area, team, cliPart, dealIds: [], projeto, satisfacao, arq }`.
- Tipos: Ligação, WhatsApp, E-mail, Reunião, Visita técnica, Apresentação de orçamento, Pós-venda, Outro (mais Reunião de entrega, só no projeto).
- Formulário único `V.contatoForm`, com marcação de vários orçamentos do prospect e itens de ação (tarefas). "Registrar contato" no orçamento abre o mesmo formulário com ele marcado.
- Ligação, WhatsApp e E-mail exigem o que foi conversado; reunião e visita podem ficar agendadas sem anotações (mantém o alerta "sem anotações").
- Aba do prospect: **Contatos (n)**; a linha do tempo não duplica.
- Metas: contatos = contatos com data até hoje; follow-up = contato em que algum orçamento ligado já tinha um anterior, contado uma vez, sempre dentro de contatos; visitas e reuniões de pós-venda seguem as mesmas regras.

**Pronto quando:** um contato ligado a dois orçamentos aparece nas duas páginas e conta uma vez nas metas.

### T4. Tarefas
- `ref` pode ser vazio. Formulário "+ Tarefa": **Prospect ou cliente** (opcional) e **Orçamento** (opcional, filtrado pelo prospect), mais Lead no Comercial e Projeto no Pós-venda, para não perder o que já existe.
- Tarefa de orçamento mostra os dois links (prospect e orçamento).
- Tarefa sem vínculo não grava histórico em registro nenhum, conta nas duas áreas e é transferida junto quando a conta é desativada.
- Remover o cartão "Da equipe" (`V.tarefasEquipe`) das duas telas Hoje.

**Pronto quando:** dá para criar, concluir e passar uma tarefa sem vínculo sem erro.

### T5. Tela Orçamentos
- "Em andamento" vira **lista**: Orçamento, Cliente, Título, Local, Valor, Etapa (seletor na linha), Temperatura, Prioridade, Responsável; ordenada por etapa e depois valor.
- Sai o cartão "Funil por etapa". "Ganhos" fica como está.
- Kanban vai para `assets/kanban.js` (`V.kanbanHtml`, `V.bindKanban`).

### T6. Tela Hoje (Comercial)
Só as tarefas do perfil logado, em dois cartões:
1. **Atividades de cliente:** tarefas com vínculo (para mim; abaixo, pedi para outros).
2. **Atividades pessoais:** tarefas sem vínculo (para mim; abaixo, pedi para outros).

Sai todo o resto: Todos/Meus, Leads para contatar, Avisar o cliente, Contatos de orçamentos e Reuniões. Ficam o botão "+ Tarefa" e o número no menu.

### T7. Painel comercial
Só cinco blocos:
1. **Minhas metas** do mês (financeiras e outras; as da empresa ficam em Metas).
2. **Tarefas de hoje:** minhas, vencendo hoje ou atrasadas.
3. **Temperatura das negociações:** barra em pilha Quente / Morno / Frio.
4. **Orçamentos por etapa:** barra em pilha das cinco etapas.
5. **Kanban de orçamentos:** em largura total, com arrastar entre etapas.

O botão Todos/Meus continua e vale para os gráficos e o Kanban.

Saem: intervenção, números do topo, faixa "HOJE", negociações quentes, atenção máxima, funil, origem, carga, retomar e reuniões.

### T8. Textos e testes
- `GLOSSARIO.md`, `LEIA-ME.md`: etapas, temperatura, contato, tarefa, Hoje, Painel; sai "Próxima ação".
- `docs/system-design.md`: nota curta no topo com o que mudou na v0.4.
- `npm run test:mock` verde (`t01`, `t13`, `t32`), ajustando só o que a mudança quebrou.

## Fora deste plano
- Página `telas-explicadas/` (fotos das telas antigas).
- Testes da bateria completa (`test:mock:tudo`).
- O sistema real em Django.
