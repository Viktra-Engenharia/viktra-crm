# Viktra CRM — Plano de execução em ondas

> **Para os agentes:** cada fatia é uma ordem de serviço fechada. Leia este arquivo, a especificação citada e faça só a sua fatia.

**Objetivo:** entregar o CRM real (Fases 0 a 3 e o fechamento) em ondas paralelas, cada onda testada, revisada e publicada.

**Especificação:** `docs/system-design.md` (regras) · `mockup/` (telas) · `mockup/GLOSSARIO.md` (palavras) · `2026-12-17-desenvolvimento-e-deploy.md` (infraestrutura e testes da Fase 0). Onde protótipo e especificação divergirem, pare e reporte.

**Já no ar:** Django 6.1 em Python 3.14, Supabase (PostgreSQL 17), Render com deploy automático após o CI, visual e menu.

## Regras de todo agente

- Repositório público: nenhum segredo, endereço de banco de produção ou dado real. Testes e seeds com dados inventados.
- Só banco local (`127.0.0.1:5433`). Cada agente paralelo usa o seu nome de banco (`DATABASE_URL=postgres://postgres@127.0.0.1:5433/viktra_<fatia>`).
- Código e identificadores em inglês; todo texto visível em pt-BR, com as palavras do glossário.
- Regras de negócio em `apps/<app>/services.py`, verificadas no servidor; views finas; nada é apagado (arquivar e restaurar); pessoas são chaves estrangeiras; dinheiro em centavos inteiros.
- Teste primeiro (ver falhar, implementar, ver passar). Poucos testes, um por regra.
- Sem upload de arquivo; documentos são links `https`.
- Commits em português, **sem nenhuma atribuição a IA**. Ninguém faz push: só o orquestrador.
- Não editar arquivos fora da sua fatia. Se precisar (modelo novo, dependência, `settings.py`), reporte em vez de editar.

## Convenções que permitem trabalhar em paralelo

| Assunto | Regra |
|---|---|
| Apps | `core` (contas, códigos, auditoria, acesso, listas vivas, backup), `people` (Lead, Client), `sites`, `sales` (Quote, checklists), `projects` (Project, Etapa, avisos), `money`, `work` (Contact, Task), `goals` |
| Rotas | cada app tem `urls.py` já incluído; nome da rota = item do menu (`hoje`, `orcamentos`, `leads`, `prospects`, `empreendimentos`, `metas`, `pv_painel`, `pv_hoje`, `clientes`, `projetos`, `obras`, `fluxo`) |
| Acesso | cada app declara `ROUTES = {nome: nível}` em `access.py`; rota não declarada é negada |
| Telas | `apps/<app>/templates/<app>/`; CSS novo em `static/css/<app>.css` |
| Migrações | modelos de domínio criados uma única vez (onda 1); depois, só o orquestrador autoriza migração |
| Contratos | a onda 1 fixa as assinaturas dos serviços entre apps (com `NotImplementedError`), para as regras serem escritas em paralelo |

## Ondas

Agentes: **só Sonnet e Haiku**. Cada fatia é pequena e fechada; se o Sonnet não der conta, divide-se a fatia, sem subir de modelo. Haiku só onde um teste ou comando confere o resultado.

| Onda | Fatia | Entrega | Modelo |
|---|---|---|---|
| **0 Fundação** (em sequência) | F1a | ligar o que já existe: apps, códigos, auditoria, arquivo, migrações | Haiku, médio |
| | F1b | entrar, sair, troca de senha, bloqueio após 5 erros, duração da sessão | Sonnet, alto |
| | F1c | perfis e permissões, tabela de acesso (nega o que não foi declarado), menu | Sonnet, alto |
| | F1d | tela Equipe e `create_first_admin` | Sonnet, médio |
| **1 Base** | A1 | modelos, migrações e assinaturas: pessoas, empreendimentos, vendas | Sonnet, alto |
| | A2 | idem: projetos, dinheiro, trabalho, metas (depois de A1) | Sonnet, alto |
| | B | listas vivas (Tarefa 6) | Sonnet, alto |
| | C | jornadas no navegador (Tarefa 5) | Sonnet, médio |
| | D | backup, aviso de atraso e scripts de restauração (Tarefa 8, parte de código) | Sonnet, médio |
| **2 Regras** | R1 | leads, prospects, empreendimentos (§3.1, §4.1) | Sonnet, médio |
| | R2a | orçamentos, contrato, ganhar venda (§4.2, §4.3) | Sonnet, alto |
| | R2b | cancelar venda, projetos e etapas (§4.3, §4.5) | Sonnet, alto |
| | R3 | parcelas, baixas, estornos, cobranças, custos, fluxo de caixa (§4.7) | Sonnet, alto |
| | R4a | contatos, tarefas, Retomar contato (§4.4); ao desativar uma conta, escolher quem assume os itens em aberto (como no protótipo) | Sonnet, médio |
| | R4b | avisos, checklists, metas (§4.6, §4.9) | Sonnet, médio |
| **3 Comercial** | S1 | Leads, Prospects, Empreendimentos | Sonnet, médio |
| | S2 | Orçamentos: lista, Kanban, página do orçamento | Sonnet, alto |
| | S3 | Hoje e registro de contatos | Sonnet, médio |
| | S4 | Painel e Metas | Sonnet, médio |
| **4 Pós-venda** | P1 | Clientes e Obras | Sonnet, médio |
| | P2 | Projetos: lista, etapas, contrato, reunião de entrega, avisos | Sonnet, alto |
| | P3 | Hoje e Painel do pós-venda | Sonnet, médio |
| **5 Dinheiro** | M1 | telas de pagamentos e cobranças | Sonnet, alto |
| | M2 | custos, fluxo de caixa, avanço autorizado, alertas restritos | Sonnet, alto |
| **6 Fechamento** | X | exportar e anonimizar pessoa, aviso de privacidade, `RUNBOOK.md`, revisão geral de segurança | Sonnet; revisão Sonnet, alto |

Dependências: cada onda parte da anterior já integrada. Dentro da onda as fatias correm juntas, em cópias separadas do repositório (worktrees), salvo onde indicado.

**Onda 0 concluída** (17/12/2026): 109 testes, revisão feita e achados corrigidos.

**Onda 1 concluída** (17/12/2026): listas que se atualizam (já na tela da equipe), jornadas no navegador e scripts de backup, revisados (442 testes e 5 jornadas). O backup só passa a rodar quando o dono seguir `scripts/backup/LEIA-ME.md`.

**Onda 2 concluída** (17/12/2026): regras de negócio revisadas, 423 testes.

**Onda 3 em andamento:** publicadas em 21/12/2026 as telas de Leads, Empreendimentos, Prospects, Metas e Orçamentos (lista, Kanban e página do orçamento) e os diálogos de contato e tarefa. Faltam contrato, forma de pagamento, Ganhar e Cancelar venda na página do orçamento, e o Painel com o Hoje dentro.

Ficou de Orçamentos: "+ Novo prospect" e "+ Novo empreendimento" dentro da janela de novo orçamento; concluir e passar tarefa e editar contato (sem diálogo em `apps/work`).

**Pedidos do CEO (21/12/2026), valem nas duas áreas:** o Hoje passa para dentro do Painel e sai do menu (Metas em cima; Hoje e Gráficos lado a lado; Kanban de orçamentos embaixo; no Pós-venda, a agenda de instalações no lugar do Kanban). No menu, Prospects, Empreendimentos e Metas vão para um grupo recolhido "Cadastros", e o Painel ganha "+ Orçamento".

Ficou de Prospects e Metas: as abas Congelados e Perdidos não têm "Reabrir" (entra com Orçamentos); prospect não se arquiva (entra com a página do cliente, onda 4); Metas não mostra "previsto" nem "já recebido" (faltam as funções de leitura).

Ficou para as telas seguintes: no contato, hora, participantes, outros orçamentos, itens de ação, área (grava sempre "comercial") e baixa do "Avisar o cliente"; tarefa sem vínculo (Hoje); concluir e editar tarefa (Hoje). Falha conhecida e rara: reenviar o diálogo de contato após a resposta se perder grava o contato duas vezes.

### O que as telas (ondas 3 a 5) precisam saber

- Antes de criar uma tela, ler "Como criar uma tela" no topo de `apps/core/screens.py`; Leads é o exemplo.
- O histórico só formata dinheiro em campo cujo `verbose_name` termina em " (centavos)". O `alvo` das metas não termina: tratar na tela de Metas.
- Ganhar venda: o diálogo grava o valor fechado no orçamento antes de `save_payment_plan`; tratar `SalesError`, `MoneyError` e `StaleObject`.
- `plan_total` e `outstanding_balance` não recebem quem pergunta: só mostrar a Cobrança e Diretoria.
- Recarregar o projeto depois de `mark_stage` (status e versão mudam).
- Faltam funções de leitura: "O que contou", previsto e já recebido das metas; previsto ou realizado e "saldo hoje" no fluxo de caixa.
- Histórico de metas de valor recebido fica escondido de quem não cobra.
- Ao desativar uma conta, escolher quem assume tarefas, leads, prospects e orçamentos.
- `restore_task` não troca o responsável desativado; usar `reassign_task` em seguida.
- Listas vivas: seguir o texto no topo de `apps/core/live.py`; a tela da equipe é o exemplo. `update()` e `bulk_create()` não avisam as outras telas.
- htmx 4: atributo só vale para os filhos com `:inherited`, e respostas 4xx e 5xx entram na página como as outras.
- Toda tela nova ganha jornada em `tests/e2e`.

## Porta de saída de cada onda

1. Integrar as fatias na `main` local.
2. O orquestrador roda `python -m pytest` e as jornadas; não vale o relato do agente.
3. Um revisor (Sonnet, alto) lê o diff da onda contra a especificação: regras, permissões por perfil, telefone a 375 px.
4. Corrigir, fazer push, esperar o CI verde e conferir `/health` no Render.
5. Falhou: uma nova tentativa no mesmo modelo com o erro; falhou de novo, divide a fatia ou o orquestrador resolve.

## Depende do dono (não trava o código)

| Quando | O quê |
|---|---|
| após a onda 0 | criar o primeiro usuário Diretoria (um comando no computador, com a conexão do banco) |
| onda 1 (D) | repositório privado de backup, chave `age` guardada, autorização do `rclone` |
| antes de dado real | restauração testada e aviso de privacidade |
| após a onda 4 | migração manual dos registros abertos e duas semanas em paralelo |

## Fora deste plano

Geração de documentos, lembretes de manutenção, notificações no celular, upload de arquivos.
