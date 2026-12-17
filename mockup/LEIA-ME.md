# Viktra CRM: protótipo de telas

Este é um **protótipo** para mostrar à equipe como o CRM vai funcionar e colher opiniões antes de construir o sistema de verdade.

## Como abrir

1. Abra a pasta `mockup`.
2. Dê dois cliques em `index.html`. Ele abre no Chrome ou no Edge.
3. **Entre** com um usuário: `joao` (Equipe), `jessica` (Cobrança), `andrey` e `ricardo` (Diretoria) ou `vitor` (Admin). No protótipo, qualquer senha serve. **Não digite uma senha real.** Contatos e alterações saem com o nome de quem entrou; para trocar de pessoa, clique em **Sair**.

Na primeira vez que você abre cada tela, um **tutorial** mostra passo a passo como usá-la. Para ver de novo, clique em **"? Como usar esta tela"**. O botão **Modo escuro / Modo claro** troca o tema.

Também abre pelo link do GitHub Pages: https://viktra-engenharia.github.io/viktra-crm/. Não precisa instalar nada.

O significado de cada palavra (lead, prospect, cliente, empreendimento, obra, orçamento, projeto…) está em [GLOSSARIO.md](GLOSSARIO.md).

## Importante

- **Esta é a versão 0.4 do protótipo. Ela usa um armazenamento novo no navegador:** as alterações feitas nas versões anteriores deixam de aparecer. Ao abrir, você vê os dados de exemplo desta versão.
- **Todos os dados são fictícios.** Nomes como "Maria Exemplo da Silva" são inventados. Não digite dados reais de clientes aqui.
- **O que você altera fica só no seu navegador, neste computador.** Outra pessoa, em outro computador, vê os dados de exemplo originais.
- Para voltar ao início, clique em **"Restaurar dados de exemplo"** (faixa laranja no topo).
- **Perfis e permissões** no protótipo só mostram como as telas vão se comportar. A proteção de verdade existe só no sistema real.
- **No protótipo, os dados ficam no navegador de cada pessoa.** Por isso, esconder uma informação na tela só demonstra a regra. A proteção real será do servidor, e não da tela.

## As duas áreas

No topo do menu há dois botões: **Comercial** e **Pós-venda**. Todo mundo usa as duas. Os dados são os mesmos; muda o que cada área mostra. Ao entrar, abre a última área que você usou.

| Comercial | Pós-venda |
|---|---|
| **Painel**: as suas metas, tarefas de hoje, temperatura das negociações, orçamentos por etapa e o Kanban de orçamentos | **Painel**: clientes, serviços concluídos (semana / mês / ano), agenda, projetos parados |
| **Hoje**: só as suas tarefas, em Atividades de cliente e Atividades pessoais (cada uma com Para mim e Pedi para outros) | **Hoje**: contratos para assinar, cobranças a fazer (só Cobrança e Diretoria), projetos para agendar, etapas atrasadas, avisar o cliente, instalações da semana, tarefas (Para mim, Pedi para outros) |
| **Orçamentos**: lista dos em andamento (a etapa muda na linha) e dos ganhos, com **Gerar Orçamento**, valor, link do Drive, checklist e **pagamento** | **Clientes**: quem já fechou (CLI) |
| **Leads**: contatos novos (LEAD) e, em abas, prospects congelados e perdidos | **Projetos**: cada serviço vendido, do contrato à conclusão (etapas, reunião de entrega) |
| **Prospects**: pessoas qualificadas (quem já fechou aparece como **JÁ É CLIENTE**) | **Obras**: locais com serviço fechado (OBR) |
| **Empreendimentos**: todos os locais (quem já fechou aparece como **JÁ É OBRA**) | |
| **Metas**: da empresa e de cada pessoa | |

## O que dá para experimentar

- **Lead → Prospect**: em **Leads**, clique em **Virar prospect** (ou **+ Orçamento**) num lead. Ele some da lista e nasce um prospect (PSP) com os mesmos dados e contatos, marcado "veio do LEAD-…".
- **Ganhar um orçamento** (por exemplo, o `ORC-201` do Carlos). O sistema pede o valor fechado e o local, e então:
  - gera o projeto;
  - transforma o empreendimento em obra e o prospect em cliente.

  Depois, veja que o Carlos continua em Prospects com a marca **JÁ É CLIENTE**, e que o outro orçamento dele (boiler) mostra o aviso "não é o primeiro contato".
- **Gerar Orçamento**: em **Orçamentos**, clique em **Gerar Orçamento**. Escolha um prospect e um empreendimento que já existem ou cadastre os dois novos ali mesmo. Tudo é criado de uma vez; se algo estiver errado, nada é salvo.
- **Pix + boleto**: entre como `jessica`, `andrey` ou `ricardo`. Na página de um orçamento, aba **Pagamento**, use **Editar forma de pagamento**. Combine, por exemplo, um Pix de entrada e boletos "em x vezes". As parcelas têm de somar o valor do orçamento.
- **Pagar em parte**: entre como `jessica`, `andrey` ou `ricardo`, abra o `ORC-221` (ganho), aba **Pagamento**, clique em **Registrar pagamento** numa parcela e informe um valor menor que o saldo. A parcela passa a "Paga em parte". Um pagamento errado não se apaga: use **Estornar**. (O `ORC-215` já tem uma parcela paga em parte.)
- **Valor recebido**: entre como `jessica`, `andrey` ou `ricardo` e, em **Metas**, veja a meta "Valor recebido" subir a cada pagamento registrado e descer no estorno. A barra clara depois do realizado é o **previsto** até o fim do período.
- **Contrato e agendamento**: no **Hoje** do pós-venda, em **Dados do contrato** informe modelo, link e datas; depois clique em **Contrato assinado** e em **Agendar**. Contrato só enviado ainda não libera o agendamento.
- **Etapas do projeto**: abra um projeto em **Projetos**. Cada projeto tem o contrato e as seis etapas, em qualquer ordem. Marque uma etapa como feita, edite o responsável e o prazo, acrescente atividades ou use **Não se aplica** (com motivo). Na etapa **Materiais** registre só as datas. Marcar **Execução de infraestrutura** ou **Instalação e acabamento** leva um projeto agendado a **Em andamento**.
- **Etapas atrasadas**: no **Hoje** do pós-venda, etapas com prazo vencido. Em **Meus**, só as suas.
- **Modelos de conferência**: em **Projetos**, edite a lista de itens de conferência de um tipo de serviço. Vale para projetos novos. O tipo **Armazenamento de energia** (Energia Solar) é novo.
- **Avisar o cliente**: venda fechada, contrato, cobrança, compra, previsão, agendamento, mudança de prazo, instalação concluída e reunião de entrega geram um aviso por projeto, no **Hoje** do pós-venda. O sistema não envia nada: depois de falar com o cliente, clique em **Registrar contato**. O contato vai para o histórico do cliente. Entre como `jessica` ou `andrey` para ver o aviso de cobrança; o de compra só a Diretoria vê.
- **Reunião de entrega**: na etapa **Entrega ao cliente** do projeto, agende a reunião. Depois de realizada, registre as anotações e a satisfação (Satisfeito, Satisfeito com ressalvas ou Insatisfeito); a etapa é marcada como feita.
- **Concluir o projeto**: só com todas as etapas feitas ou "Não se aplica". Tarefa aberta ou saldo a receber pedem confirmação.
- **Orçamento no Drive**: na página do orçamento, use **+ Link do Drive** para colar o link do arquivo, informar o valor e marcar que foi enviado ao cliente. Marcar como enviado leva o orçamento a **Em negociação** e pede a temperatura. Na lista e no Kanban ele ganha um 📎, e **Abrir no Drive** abre o arquivo. (Os links do protótipo são de exemplo e não abrem nada.)
- **Perder ou congelar**: perder pede a **classificação da perda**. Um prospect com orçamento congelado aparece em **Leads → Congelados**; um prospect com todos os orçamentos perdidos, em **Leads → Perdidos**.
- **Metas** (menu do Comercial): metas da empresa e de cada pessoa, por mês, trimestre ou ano, com o ritmo de hoje, **O que contou** (cada lead, orçamento ou contato que entrou na conta), histórico dos últimos 6 meses e o catálogo de indicadores. Só a Diretoria cria, edita, arquiva e **copia as metas do mês anterior**. O painel comercial mostra só as suas metas do mês (as da empresa ficam em **Metas**); o painel do pós-venda, as de pós-venda.
- **Arquivar**: qualquer cadastro pode ser arquivado e desarquivado. Nada é apagado de verdade.
- **Listas ao vivo**: abra o CRM em **duas abas**, entre como pessoas diferentes (por exemplo `joao` e `andrey`) e mude algo numa delas, como arrastar um orçamento no Kanban do Painel. A lista da outra aba se atualiza sozinha em poucos segundos. No sistema real, cada computador ou celular vê as mudanças dos colegas assim, a cada 20 segundos.
- **Equipe e acessos** (entrando como `vitor`, que é Admin): crie uma conta e veja a **senha provisória**, que aparece uma vez só. Depois saia, entre com a conta nova e crie a senha. Teste também **Redefinir senha** e **Desativar**.
- **Editar qualquer cadastro**: cada página tem a aba **Evolução**, que mostra quem mudou o quê e quando.
- **Duplicados**: em "+ Novo prospect" ou "+ Novo lead", digite o telefone `(16) 99100-0001` para ver o aviso. O aviso também acha leads.
- **Pedir uma tarefa**: entre como `joao`, abra o `ORC-201` e clique em **+ Tarefa**, pedindo algo a `ricardo`. Saia, entre como `ricardo` e conclua a tarefa em **Hoje**. Volte como `joao`: a tarefa está em **Pedi para outros**, com **Ok, vi**. Clique nele.
- **Contato com vários orçamentos**: na página do Carlos (**Prospects**), clique em **+ Contato**, escreva o que foi conversado, marque os dois orçamentos e acrescente um item de ação. O contato aparece nas duas páginas e conta uma vez nas metas.
- **Temperatura e etapas**: no **Kanban** do Painel (ou na coluna Etapa da lista), leve um orçamento a **Em negociação**: o sistema pede a temperatura. Ao sair da etapa, ela é apagada.
- **Tarefa sem vínculo**: em **Hoje**, clique em **+ Tarefa** e não escolha prospect nem orçamento. Ela aparece em **Atividades pessoais**.
- **Desativar e escolher quem assume**: entre como `andrey` (Diretoria), abra **Equipe e acessos**, desative uma conta que tenha itens em aberto e escolha quem assume.
- **Registrar cobrança**: entre como `jessica`, abra o `ORC-221`, aba **Pagamento**, e clique em **Registrar cobrança** numa parcela com saldo. Informe a data e um link. Nada é enviado ao cliente; o registro fica com o nome de quem cobrou.
- **Custos no ORC-215**: entre como `andrey` (ou `ricardo`), abra o `ORC-215` e a aba **Custos**. Use **Editar estimado** para o custo de materiais, **+ Compra prevista** para uma compra e **Registrar compra** quando ela for paga.
- **Fluxo dos projetos**: entre como `andrey` e abra **Fluxo dos projetos** no menu do pós-venda. Mostra, projeto por projeto, a falta de caixa e a data em que ela acontece.
- **Autorizar avanço**: em **Fluxo dos projetos**, clique no código de um orçamento com falta de caixa; na aba **Custos** dele, clique em **Autorizar avanço** e escreva o motivo. Nada é bloqueado; a decisão só fica registrada, e o aviso volta se a falta crescer.
- **Comparar com `joao`**: entre como `joao` (Equipe) e abra o mesmo `ORC-215`. Não aparecem a aba Custos, a aba Pagamento, a falta de caixa nem o Fluxo dos projetos.

## Ainda em aberto

- A lista definitiva de **atividades** e de **itens de conferência** de cada tipo de serviço. As seis etapas são as mesmas em todos os serviços; as listas de exemplo são provisórias.
- As **checklists** de cada tipo de orçamento (o que reunir antes de orçar). Por enquanto as listas estão vazias; dá para adicionar itens à mão em cada orçamento.
- Um **gerador de orçamentos** próprio (com equipamentos e versões). Por enquanto, o arquivo é feito fora e fica no Drive.

## O que este protótipo não é

Ele não é o sistema. Não tem banco de dados compartilhado, login de verdade nem backup. O sistema real será feito em Django e ficará na internet (Render + Supabase), com login, backup diário próprio e listas que se atualizam sozinhas, como está em `docs/system-design.md`. Deste protótipo serão reaproveitados o visual, a organização das telas e a linguagem do glossário.
