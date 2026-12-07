# Viktra CRM: protótipo de telas

Este é um **protótipo** para mostrar à equipe como o CRM vai funcionar e colher opiniões antes de construir o sistema de verdade.

## Como abrir

1. Abra a pasta `mockup`.
2. Dê dois cliques em `index.html`. Ele abre no Chrome ou no Edge.
3. **Entre** com um usuário: `joao` (Admin), `andrey` ou `jessica`. No protótipo, qualquer senha serve. **Não digite uma senha real.** Contatos, reuniões e alterações saem com o nome de quem entrou; para trocar de pessoa, clique em **Sair**.

Na primeira vez que você abre cada tela, um **tutorial** mostra passo a passo como usá-la. Para ver de novo, clique em **"? Como usar esta tela"**. O botão **Modo escuro / Modo claro** troca o tema.

Também abre pelo link do GitHub Pages: https://viktra-engenharia.github.io/viktra-crm/. Não precisa instalar nada.

O significado de cada palavra (lead, prospect, cliente, empreendimento, obra, orçamento, projeto…) está em [GLOSSARIO.md](GLOSSARIO.md).

## Importante

- **Todos os dados são fictícios.** Nomes como "Maria Exemplo da Silva" são inventados. Não digite dados reais de clientes aqui.
- **O que você altera fica só no seu navegador, neste computador.** Outra pessoa, em outro computador, vê os dados de exemplo originais.
- Para voltar ao início, clique em **"Restaurar dados de exemplo"** (faixa laranja no topo).

## As duas áreas

No topo do menu há dois botões: **Comercial** e **Pós-venda**. Todo mundo usa as duas. Os dados são os mesmos; muda o que cada área mostra. Ao entrar, abre a última área que você usou.

| Comercial | Pós-venda |
|---|---|
| **Painel**: orçamentos, prontos para fechar, **suas metas e as da empresa**, funil, leads para retomar | **Painel**: clientes, serviços concluídos (semana / mês / ano), agenda, projetos parados |
| **Hoje**: contatos de venda e tarefas | **Hoje**: contratos para assinar, projetos para agendar, instalações da semana, tarefas |
| **Prospects**: pessoas qualificadas (quem já fechou aparece como **JÁ É CLIENTE**) | **Clientes**: quem já fechou (CLI) |
| **Orçamentos**: quadro por etapa, com valor, link do arquivo no Drive, prioridade e filtros | **Projetos**: cada serviço vendido, do contrato à conclusão |
| **Leads**: contatos novos (LEAD) e, em abas, prospects congelados e perdidos | **Obras**: locais com serviço fechado (OBR) |
| **Empreendimentos**: todos os locais (quem já fechou aparece como **JÁ É OBRA**) | |

## O que dá para experimentar

- **Lead → Prospect**: em **Leads**, clique em **Virar prospect** (ou **+ Orçamento**) num lead. Ele some da lista e nasce um prospect (PSP) com os mesmos dados e contatos, marcado "veio do LEAD-…".
- **Ganhar um orçamento** (por exemplo, o `ORC-201` do Carlos). O sistema pede o valor fechado e o local, e então:
  - gera o projeto;
  - transforma o empreendimento em obra e o prospect em cliente.

  Depois, veja que o Carlos continua em Prospects com a marca **JÁ É CLIENTE**, e que o outro orçamento dele (boiler) mostra o aviso "não é o primeiro contato".
- **Contrato e agendamento**: no **Hoje** do pós-venda, clique em **Contrato assinado** e depois em **Agendar**.
- **Orçamento no Drive**: na página do orçamento, use **+ Link do Drive** para colar o link do arquivo, informar o valor e marcar que foi enviado ao cliente. O cartão do quadro ganha um 📎, e **Abrir no Drive** abre o arquivo. (Os links do protótipo são de exemplo e não abrem nada.)
- **Perder ou congelar**: perder pede a **classificação da perda**. Um prospect com orçamento congelado aparece em **Leads → Congelados**; um prospect com todos os orçamentos perdidos, em **Leads → Perdidos**.
- **Metas** (menu do Comercial): metas da empresa e de cada pessoa, por mês, trimestre ou ano, com o ritmo de hoje, **O que contou** (cada lead, orçamento ou reunião que entrou na conta), histórico dos últimos 6 meses e o catálogo de indicadores. Só Admin cria, edita, arquiva e **copia as metas do mês anterior**. O painel mostra as suas metas e as da empresa; o painel do pós-venda, as de pós-venda.
- **Arquivar**: qualquer cadastro pode ser arquivado e desarquivado. Nada é apagado de verdade.
- **Listas ao vivo**: abra o CRM em **duas abas**, entre como pessoas diferentes (por exemplo `joao` e `andrey`) e mude algo numa delas, como arrastar um orçamento. A lista da outra aba se atualiza sozinha em poucos segundos. No sistema real, cada computador ou celular vê as mudanças dos colegas assim, a cada 20 segundos.
- **Equipe e acessos** (entrando como `joao`, que é Admin): crie uma conta e veja a **senha provisória**, que aparece uma vez só. Depois saia, entre com a conta nova e crie a senha. Teste também **Redefinir senha** e **Desativar**.
- **Editar qualquer cadastro**: cada página tem a aba **Alterações**, que mostra quem mudou o quê e quando.
- **Duplicados**: em "+ Novo prospect" ou "+ Novo lead", digite o telefone `(16) 99100-0001` para ver o aviso. O aviso também acha leads.

## Ainda em aberto

- A lista definitiva de **etapas** de cada tipo de serviço. A que aparece hoje é provisória.
- Um **gerador de orçamentos** próprio (com equipamentos e versões). Por enquanto, o arquivo é feito fora e fica no Drive.

## O que este protótipo não é

Ele não é o sistema. Não tem banco de dados compartilhado, login de verdade nem backup. O sistema real será feito em Django e ficará na internet (Render + Supabase), com login, backup diário próprio e listas que se atualizam sozinhas, como está em `docs/system-design.md`. Deste protótipo serão reaproveitados o visual, a organização das telas e a linguagem do glossário.
