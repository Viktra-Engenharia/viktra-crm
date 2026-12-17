# Glossário: linguagem do Viktra CRM

Este glossário fixa o que cada palavra significa **dentro do sistema**. A regra é simples: a equipe, as telas, a documentação e o código usam a mesma palavra para a mesma coisa. Quando alguém disser "obra" numa reunião, todos devem estar pensando no mesmo objeto.

Todos os exemplos são fictícios. As decisões abaixo foram confirmadas pela engenharia em dezembro de 2026; o que ainda está em aberto aparece marcado.

---

## A ideia central

**O caminho de uma pessoa é Lead → Prospect → Cliente.**
- **Lead → Prospect:** o lead **some**. Ele vira um prospect e deixa de existir como lead; fica só o prospect, que guarda de onde veio ("veio do LEAD-031").
- **Prospect → Cliente:** o prospect **não some** (veja abaixo).

**Dois cadastros mudam de nome quando a venda fecha, e nenhum deles some:**

| Antes do primeiro serviço fechado | | Depois |
|---|---|---|
| **Prospect** (`PSP`) | a pessoa ou empresa | **Cliente** (`PSP` + `CLI`) |
| **Empreendimento** (`EMP`) | o local (endereço) | **Obra** (`EMP` + `OBR`) |

É o mesmo cadastro, que ganha um segundo código. O prospect que virou cliente **continua na lista de Prospects**, e o empreendimento que virou obra **continua na lista de Empreendimentos**. Assim, novos orçamentos podem ser feitos para eles. A diferença é a marca na tela:
- **JÁ É CLIENTE:** avisa o vendedor de que **não é o primeiro contato** com essa pessoa;
- **JÁ É OBRA:** avisa que a Viktra já executou serviço nesse local.

**O orçamento não muda de nome: ele gera um projeto.** Quando um orçamento é ganho, ele fica guardado como "ganho" e **gera** um **Projeto** no pós-venda. O orçamento e o projeto são dois registros diferentes, ligados um ao outro.

**Um evento faz tudo: ganhar um orçamento.** Ao ganhar, o sistema:
1. gera o projeto;
2. transforma o empreendimento em obra, se for o primeiro serviço daquele local;
3. transforma o prospect em cliente, se for o primeiro serviço daquela pessoa.

| Área | Menu |
|---|---|
| **Comercial** | Painel · Hoje · Orçamentos · Leads · Prospects · Empreendimentos · Metas |
| **Pós-venda** | Painel · Hoje · Clientes · Projetos · Obras |

---

## Lead

**O que é:** um **contato que ainda não foi qualificado**: alguém que pediu preço no Instagram, deixou o telefone numa feira ou preencheu o formulário do site. Ainda não se sabe se há um serviço para orçar.

**Código:** `LEAD-###`, por exemplo `LEAD-031`.

**O que guarda:** nome, telefone, e-mail, cidade, origem, interesse (setor, se já se sabe), responsável, próximo contato, observações e os contatos feitos.

**Quando vira prospect:**
- quando o vendedor clica em **Virar prospect**, porque o contato mostrou que existe um serviço para orçar; ou
- quando se cria o **primeiro orçamento** para ele, porque orçamento só existe para prospect.

Ao virar prospect, o lead **sai da lista de Leads e deixa de existir**. Os dados e os contatos passam para o prospect, que mostra "veio do LEAD-031".

**Se não der em nada:** o lead é **arquivado** (nada é apagado).

**O que não é:**
- Não é um prospect: o lead ainda não foi qualificado.
- Não é um orçamento perdido ou congelado: esses são **prospects** e aparecem nas abas Congelados e Perdidos da tela Leads.

**Nome no código:** `Lead`.

## Prospect

**O que é:** uma pessoa ou empresa **qualificada** pelo comercial, com quem há (ou houve) um serviço para orçar, tenha fechado ou não.

**Código:** `PSP-###`, por exemplo `PSP-142`. Nasce quando o lead vira prospect (ou no cadastro direto) e nunca muda.

**Quando nasce:** normalmente, a partir de um **lead**. Também pode ser cadastrado direto, por exemplo uma indicação já qualificada. O sistema avisa se já existe alguém, lead ou prospect, com o mesmo telefone ou um nome parecido.

**Quando fecha o primeiro serviço:** ganha também o código **CLI**, mas continua sendo o mesmo cadastro e continua em Prospects, com a marca **JÁ É CLIENTE**. Um cliente que pede um novo orçamento (por exemplo, uma ampliação) **reaproveita esse mesmo cadastro**: não se cria outro.

**Congelado e perdido:** um prospect com algum orçamento **congelado** aparece em **Leads → Congelados**. Um prospect cujos orçamentos foram **todos perdidos** aparece em **Leads → Perdidos**. Ele continua sendo o mesmo prospect, também em Prospects.

**O que não é:**
- Não é um lead: o lead ainda não foi qualificado e some quando vira prospect.
- Não é a venda; a venda é o **Orçamento**.

**Nome no código:** `Client`.

## Cliente

**O que é:** um prospect que **já fechou pelo menos um serviço**.

**Código:** `CLI-###`, somado ao `PSP` de origem. Por exemplo, "PSP-142 → CLI-071".

**Quando nasce:** quando o primeiro orçamento dessa pessoa ou empresa é ganho. O sistema dá o código sozinho.

**Onde aparece:**
- no pós-venda, em **Clientes**;
- no comercial, em **Prospects**, com a marca **JÁ É CLIENTE**.

**O que não é:** não é o local do serviço. O local é o **Empreendimento / Obra**.

**Nome no código:** `Client` com `cli` preenchido.

## Empreendimento

**O que é:** um **local** (endereço) de um prospect ou cliente onde a Viktra pode fazer um serviço: uma casa, uma loja, um sítio, uma fábrica, a área comum de um condomínio. É para os locais o que o prospect é para as pessoas.

**Código:** `EMP-###`, por exemplo `EMP-038`. Nasce no cadastro e nunca muda.

**Quando nasce:** quando surge a negociação de um serviço num endereço novo. Pode ser cadastrado na tela de Empreendimentos ou direto no formulário do orçamento ("+ Novo empreendimento").

**Quando o primeiro orçamento dele é ganho:** ganha também o código **OBR** (vira **obra**). Continua em Empreendimentos, com a marca **JÁ É OBRA**, pronto para novos orçamentos.

**O que guarda:** só o **tipo** (Residencial, Comercial, Rural ou Industrial) e o **endereço**, com link para o mapa. Os dados técnicos ficam no **projeto**.

**O que não é:** não é mais um agrupamento de várias casas (condomínio ou loteamento com vários clientes). Esse significado antigo foi abandonado.

**Nome no código:** `Site` (local). O nome em inglês foi trocado porque `Development` sugeria o significado antigo.

## Obra

**O que é:** um **empreendimento que já teve pelo menos um orçamento ganho**. É o local onde a Viktra executa ou já executou serviços.

**Código:** `OBR-###`, somado ao `EMP` de origem. Por exemplo, "EMP-038 → OBR-113".

**Quando nasce:** quando o primeiro orçamento daquele local é ganho. **Não se cria obra à mão.**

**Vários projetos:** uma obra pode receber vários projetos, por exemplo solar agora e boiler daqui a um ano. Cada novo serviço começa com um novo orçamento ligado a essa obra.

**O que guarda:** o mesmo que o empreendimento: tipo e endereço com mapa. Também mostra os projetos e o histórico daquele endereço.

**O que não é:**
- Não é "obra" no sentido de construção: um telhado pronto há dez anos também é uma obra no sistema.
- Não é o serviço; o serviço é o **Projeto**.

**Nome no código:** `Site` com `obr` preenchido.

## Orçamento

**O que é:** a **venda de um serviço** a um prospect ou cliente, num local. É um registro só, do primeiro contato até o fechamento. A palavra "Oportunidade" **não é usada**.

**Código:** `ORC-###`, por exemplo `ORC-203`.

**Valor e arquivo:** o documento do orçamento (planilha, PDF) é feito **fora do CRM** e fica no **Drive da Viktra**. O orçamento no CRM guarda só o **valor** e o **link do arquivo no Drive**, e a data em que foi **enviado ao cliente**. Antes do envio, o valor é uma estimativa. Se a proposta mudar, atualiza-se o arquivo (ou o link) e o valor; a aba *Evolução* guarda os valores anteriores. **Não há versões (v1, v2…) dentro do CRM** enquanto não existir um gerador de orçamentos próprio.

**O que guarda:**
- serviço (setor e tipo);
- valor e link do arquivo no Drive;
- etapa da venda: Novo → Aguardando informações → Aguardando orçamento → Aguardando envio → Em negociação. Marcar o orçamento como enviado ao cliente leva a **Em negociação**;
- **forma de pagamento**: as parcelas combinadas, que podem ser definidas com o orçamento em andamento ou ganho;
- **checklist**: o que falta reunir para este tipo de orçamento;
- **prioridade**;
- **temperatura**, só na etapa **Em negociação**;
- responsável;
- estratégia de fechamento;
- **local**: um empreendimento ou uma obra. Pode ficar "a definir" no começo, mas é obrigatório para ganhar.

**Como termina:**
- **Ganho:** só com o **contrato assinado** e a **forma de pagamento** informada, com as parcelas somando o valor fechado. Confirma-se o **valor fechado** e o local. O orçamento fica guardado como ganho e **gera um projeto**.
- **Perdido:** exige uma **classificação da perda** (Preço, Escolheu concorrente, Desistiu do serviço, Sem retorno do cliente, Sem viabilidade técnica, Financiamento negado, Outro). A data para tentar de novo é opcional. Se **todos** os orçamentos do prospect forem perdidos, o **prospect** aparece em **Leads → Perdidos**.
- **Congelado:** exige uma data para retomar. O **prospect** aparece em **Leads → Congelados**.

**Onde aparece:**
- em Comercial → Orçamentos, na lista dos em andamento e na lista de ganhos;
- no Painel comercial, no Kanban por etapa (arrastar o cartão muda a etapa);
- na página do prospect, inclusive os perdidos e congelados (a tela Leads lista os **prospects**, não os orçamentos);
- na página do orçamento.

**Nome no código:** `Quote` (campos `value`, `drive_link`, `sent_on`).

## Estratégia de fechamento

**O que é:** um texto livre que diz o que falta para o cliente fechar. Por exemplo: "cliente aprovou a solução e espera a condição de pagamento". É opcional.

**Onde fica:** junto da temperatura. As mudanças ficam na aba **Evolução**.

**O que não é:** não é uma tarefa. O que fazer e até quando é pedido como **Tarefa**.

**Nome no código:** `estrategia`.

## Contato e follow-up

**Contato:** o registro de cada conversa com um lead, prospect ou cliente: Ligação, WhatsApp, E-mail, Reunião, Visita técnica, Apresentação de orçamento, Pós-venda ou Outro (e a Reunião de entrega, que nasce no projeto). Substitui o antigo cadastro separado de reuniões.

**Orçamentos ligados:** um contato pode citar **vários** orçamentos do mesmo prospect, ou nenhum. Aparece na página de cada um.

**Anotações:** ligação, WhatsApp, e-mail e "Outro" exigem o que foi conversado e não têm data no futuro. Reuniões e visitas (inclusive Apresentação de orçamento e Pós-venda) podem ficar agendadas, ainda sem anotações.

**Código:** o código do prospect ou cliente e o número do contato, por exemplo `PSP-150/C1`.

**Follow-up:** o contato ligado a um orçamento que já tinha um contato anterior. O primeiro contato de cada orçamento não é follow-up. Cada contato conta uma vez, mesmo ligado a vários orçamentos.

Follow-up faz parte dos contatos. Os dois números nunca são somados.

**Nome no código:** `Contact` (`DB.contatos`; campos `kind`, `at`, `text`, `dealIds`).

## Tarefa

**O que é:** um pedido de uma pessoa a outra (ou a si mesma), com prazo. **Pode não ter vínculo.** O vínculo é opcional (prospect ou cliente e/ou orçamento; também lead ou projeto) e só acrescenta os links na tarefa.

**Situação:** A fazer, Em andamento ou Concluída. Passou do prazo, aparece como **Atrasada**.

**Na Hoje do comercial:** só as tarefas de quem está logado, em **Atividades de cliente** (com vínculo) e **Atividades pessoais** (sem vínculo), cada uma com **Para mim** e **Pedi para outros**. Na Hoje do pós-venda: **Para mim** e **Pedi para outros**.

**O número ao lado de Hoje no menu** conta tarefas novas, atrasadas ou concluídas que a pessoa pediu e ainda não viu.

**Ok, vi:** quem pediu confirma que viu a conclusão. **Reabrir** pede um motivo.

**Contato:** os itens de ação de um contato são tarefas. Tudo fica no histórico do registro ligado; tarefa sem vínculo não grava histórico em registro nenhum.

**O que não é:** não é o próximo contato do **lead**, que é um campo do próprio lead.

## Projeto

**O que é:** **um serviço vendido**, feito numa obra: solar, boiler, piscina ou elétrica. É o que o pós-venda contrata, agenda, executa e conclui.

**Código:** `OBR-###-PRO-##`, por exemplo `OBR-113-PRO-01`, o primeiro serviço da obra 113.

**Quando nasce:**
- é **gerado** por um orçamento ganho;
- excepcionalmente, pode ser criado direto numa obra, para um serviço combinado sem orçamento (por exemplo, uma manutenção).

**Situação:** Aguardando agendamento → Agendada → Em andamento → Concluída. São só quatro. Passa de Agendada para Em andamento quando alguém marca a etapa **Execução de infraestrutura** ou **Instalação e acabamento**, com o contrato assinado.

**Contrato:** feito pelo **pós-venda** e assinado **antes do ganho**: é registrado no orçamento, e sem a assinatura ele não vira projeto. No projeto, é a **etapa 1**, que já nasce feita.

**Situações do contrato:** a preparar → preparado → enviado → assinado, com modelo, link e datas de preparo e envio. Só a **assinatura** permite ganhar o orçamento; o envio não basta. Em Hoje do pós-venda, **Contratos para assinar** mostra os orçamentos em andamento com contrato já começado, ou quentes em negociação sem assinatura (e projetos antigos sem contrato).

**Cancelado:** não é uma situação do projeto. Desfazer uma venda é **Cancelar venda**, no orçamento (só Admin e Diretoria, com motivo): o orçamento fica **cancelado**, o projeto é arquivado, as parcelas deixam de ser cobradas e o que já foi recebido continua registrado. Projeto novo só nasce de um orçamento ganho.

**O que guarda:**
- serviço, valor, responsável técnico e o orçamento que o gerou;
- **observações do projeto** (veja abaixo);
- datas: criação, contrato, agendamento e conclusão;
- **etapas** de execução (veja Etapa do projeto), cada uma com responsável, prazo, atividades e a data e o nome de quem marcou;
- **dados técnicos**: unidade consumidora, concessionária, padrão de entrada, telhado, contato no local, potência, equipamentos e garantias. No sistema real, também fotos e documentos (contrato, ART, homologação).

**O que não é:**
- Não é o orçamento: o orçamento é a venda; o projeto é a execução depois da venda.
- Não é a obra: a obra é o local; o projeto é o que se faz nele.
- Não é desenho técnico: o "projeto elétrico" é uma **etapa** de um projeto solar.

**Nome no código:** `Project`.

**Tipos novos:** *Armazenamento de energia*, dentro de Energia Solar.

**Em aberto:** as atividades e os itens de conferência de cada tipo de serviço. As listas do protótipo são provisórias: a engenharia confirma. As seis etapas são as mesmas em todos os serviços.

## Forma de pagamento

**O que é:** como o cliente vai pagar um orçamento: uma lista de **parcelas**. Cada parcela tem a sua forma (Pix, boleto, cartão…), o seu valor e o seu vencimento. Por exemplo: Pix de entrada e três boletos.

**Quando se combina:** com o orçamento **em andamento ou ganho**. As parcelas precisam somar o valor do orçamento. Dá para dividir "em x vezes" de uma vez só.

**Onde fica:** na aba **Pagamento** do orçamento, que só **Cobrança e Diretoria** veem. A página do projeto mostra só um resumo, e também só para elas. **Todos informam a forma de pagamento** até o orçamento ser ganho com parcelas; depois disso, só Cobrança e Diretoria a mudam.

**O que não é:** não é nota fiscal, nem emissão de boleto ou Pix, nem juros e multa.

## Parcela

**O que é:** uma parte da forma de pagamento. **Pertence ao orçamento**, não ao projeto.

**Código:** `ORC-203/P3` (a parcela 3 do orçamento 203). As parcelas são numeradas pela ordem de vencimento.

**Situação (escrita na tela):** A vencer, Paga em parte, Paga ou **Vencida** (passou do vencimento e ainda falta receber). Parcela vencida de orçamento ganho gera um alerta **Alto** na página do prospect ou cliente, só para **Cobrança e Diretoria**.

## Baixa

**O que é:** o registro de um pagamento recebido numa parcela: valor, data e forma. Uma parcela pode ter **várias baixas**, e a baixa pode ser menor que a parcela (pagamento parcial). Só orçamento **ganho** recebe baixa.

**Quem registra:** só **Cobrança e Diretoria**, e o nome dela fica guardado. Quem não cobra não vê recebimentos.

## Estorno

**O que é:** o jeito de corrigir uma baixa errada. **Baixa não se apaga:** ela é estornada. Continua no histórico, riscada, com quem estornou e quando, e o valor volta a ficar em aberto na parcela. Pagamento estornado não conta na meta.

## Cobrança

**O que é:** o registro de que a parcela foi **cobrada do cliente**: a data, quem cobrou e o link da cobrança. Cobrar de novo substitui o registro anterior, e o histórico guarda o anterior.

**Quando:** só em orçamento **ganho**, e só em parcela com saldo.

**Quem vê:** só **Cobrança e Diretoria**.

**Cobranças a fazer:** a lista da Hoje do pós-venda com as parcelas vencidas ou perto de vencer que ainda não foram cobradas. Registrar a cobrança tira a parcela da lista.

**O que não é:** o sistema **não envia nada** ao cliente. A cobrança é feita fora do CRM; aqui fica só o registro.

## Custo estimado e custo realizado

**O que é:** o custo de **materiais** de um orçamento, em dois números.

- **Estimado:** um valor único por orçamento, informado pela Diretoria.
- **Realizado:** a soma das compras registradas.

**O que não tem:** mão de obra e lista de itens. É um total de materiais.

**Vazio é "não informado", diferente de zero.** Zero digitado vale zero.

**Quem vê:** só a **Diretoria**.

## Compra prevista e compra realizada

**O que é:** cada compra de materiais do orçamento.

- **Prevista:** tem o valor e a data **esperados**.
- **Realizada:** ao registrar a compra, o valor e a data **reais**.

**Diferença:** a diferença favorável (total comprado abaixo do estimado) só aparece depois de marcar **compras concluídas**. Total acima do estimado aparece na hora.

**Quem vê:** só a **Diretoria**.

## Fluxo do projeto e falta de caixa

**O que é:** as entradas (parcelas recebidas e a receber) e as saídas (compras) de um orçamento ganho, por data, com o saldo de cada linha.

**Falta de caixa:** é o ponto **mais baixo do saldo de hoje em diante**. Se ele fica abaixo de zero, há falta, e a tela diz em que data. Parcela vencida fica à parte, fora do saldo.

**O que não é:** não é o saldo bancário, e não inclui mão de obra.

**Quem vê:** só a **Diretoria**.

## Avanço autorizado

**O que é:** a decisão de um diretor de **avançar mesmo com a falta de caixa**, com uma justificativa escrita. Fica registrada com o nome dele, a data e o valor da falta.

**Não bloqueia nada:** o projeto segue normalmente. Se a falta crescer além do valor autorizado, o aviso volta.

**Quem vê:** só a **Diretoria**.

## Checklist do orçamento

**O que é:** a lista do que falta reunir para fazer o orçamento, de acordo com o **tipo** dele (setor + tipo, por exemplo conta de luz e fotos do telhado). Cada item marcado guarda a data e quem marcou. Dá para adicionar itens a um orçamento.

**Em aberto:** as listas-modelo de cada tipo ainda não foram definidas. Por enquanto estão **vazias**.

## Observações do projeto

**O que é:** anotações livres sobre o projeto (por exemplo, "portão azul na lateral"), cada uma com o nome de quem escreveu e a data. Ficam na aba **Observações**. Não se apaga: arquiva-se. Ela substitui o antigo campo "Observações técnicas", que saiu de Informações.

## Etapa do projeto

**O que é:** um passo da execução de um projeto. Todo projeto tem o **contrato** (etapa 1, do pós-venda) e as **seis etapas**, iguais em todos os serviços, em ordem livre:
1. Levantamento técnico
2. Compra e recebimento de materiais
3. Execução de infraestrutura
4. Instalação e acabamento
5. Testes e conferência
6. Entrega ao cliente

**Cada etapa tem:** um **responsável** (por padrão, o do projeto), um **prazo** (opcional; sem prazo, a etapa não fica atrasada), as **atividades** dentro dela e a marca de feita, com a data e quem marcou.

**Não se aplica:** uma etapa que não vale para o projeto pode ser marcada assim, com **motivo escrito**. Conta como fechada e dá para desfazer. O contrato nunca recebe essa marca.

**Etapa atrasada:** etapa com prazo vencido e ainda não fechada. Aparece em **Etapas atrasadas**, na Hoje do pós-venda.

**Materiais:** a etapa 2 registra só **datas** (pedido, previsão de entrega e recebimento), nunca valores.

**O que não é:** não é a tarefa. A atividade é um item de trabalho dentro de uma etapa.

**Nome no código:** `etapas`.

## Atividade

**O que é:** um item de trabalho dentro de uma etapa, por exemplo "Visita no local" ou "Instalação elétrica". Pode ser marcada como feita, com quem e quando. **Retirar** tira a atividade da lista e guarda o histórico.

## Item de conferência

**O que é:** um item da etapa **Testes e conferência**, vindo de uma **lista-modelo por tipo de serviço** (por exemplo, "Aterramento medido" em Fotovoltaico residencial). Cada projeto recebe uma cópia da lista e pode incluir ou retirar itens.

**Modelos de conferência:** a equipe edita a lista-modelo de cada tipo, em Projetos. Ela vale só para projetos **novos**; os que já existem não mudam. As listas do protótipo são **provisórias**: a engenharia confirma.

## Avisar o cliente

**O que é:** a lista de pendências de contato com o cliente. **O sistema não envia nada**: ele só lembra a equipe de falar com o cliente.

**Quando surge:** venda fechada, contrato, cobrança, compra, previsão de entrega, agendamento, mudança de prazo, instalação concluída e reunião de entrega.

**Uma por projeto:** os avisos de um projeto formam **uma** pendência, para o **responsável pelo relacionamento** (o responsável do cliente).

**Quem vê:** o aviso de cobrança só aparece para **Cobrança** e **Diretoria**; o de compra, só para a **Diretoria**.

**Quando sai:** quando alguém **registra o contato** (ligação, WhatsApp, e-mail ou reunião, com o que foi conversado). Um contato resolve todos os avisos do projeto, e fica no histórico do cliente.

**O que não é:** não é uma tarefa.

## Reunião de entrega

**O que é:** a reunião com o cliente para entregar o projeto. Nasce **no projeto**, na etapa 6, com data, pelo menos uma pessoa da equipe e os participantes do cliente (texto livre). Só há uma aberta por projeto; para mudar a data, **reagende**.

**Realizada:** só conta com as **anotações** e a **satisfação do cliente**: **Satisfeito**, **Satisfeito com ressalvas** ou **Insatisfeito**. Ao registrar, a etapa **Entrega ao cliente** é marcada como feita.

## Concluir o projeto

**O que é:** a passagem do projeto para **Concluída**. Só conclui com **todas as etapas feitas ou marcadas como "Não se aplica"**. Com tarefa aberta ligada ao projeto, ou com saldo a receber (só para Cobrança e Diretoria), o sistema avisa e pede confirmação. As parcelas em aberto continuam alertadas depois.

---

## Outros termos

- **Leads (a tela):** tem três abas.
  - **Leads:** os leads (`LEAD-###`) ainda não qualificados.
  - **Congelados:** **prospects** com pelo menos um orçamento congelado.
  - **Perdidos:** **prospects** cujos orçamentos foram todos perdidos.

  As duas últimas guardam prospects, e não orçamentos. Reabrir um orçamento o devolve ao andamento, e o prospect sai da aba.
- **Prioridade:** Alta, Média ou Baixa. Diz o quanto o negócio importa **para a Viktra**: valor, cliente estratégico, prazo.
- **Temperatura:** Quente, Morno ou Frio. Diz o quanto **o cliente** está interessado. É diferente da prioridade. Só existe na etapa **Em negociação**: é pedida ao entrar nela e apagada ao sair.
- **Meta:** o que a empresa ou uma pessoa se propõe a fazer num **período** (mês, trimestre ou ano). Junta um **indicador**, **de quem** é (a empresa ou uma pessoa), o **alvo** e, se quiser, um **filtro** (setor ou origem). O CRM conta o realizado sozinho; ninguém digita. Código: `Goal` (`indicador`, `periodo`, `alvo`, `setor`, `origem`; pessoa vazia = empresa).
- **Indicadores de meta:** *Prospecção*: novos leads, leads que viraram prospect, contatos registrados, follow-ups realizados (parte dos contatos), visitas técnicas feitas. *Funil*: orçamentos enviados, valor orçado enviado. *Fechamento*: valor fechado (soma dos orçamentos **ganhos**, pelo **valor fechado**), vendas fechadas. *Financeiro*: **valor recebido** (soma das baixas do período, pela data em que o dinheiro entrou; estorno não conta). *Pós-venda*: reuniões de pós-venda, projetos concluídos. Não são metas: taxa de conversão e ticket médio.
  - **Fechado, recebido e previsto:** *fechado* é o que se vendeu. *Recebido* é o que já entrou. *Previsto* é o que ainda deve entrar até o fim do período (parcelas que vencem nele; no período atual, também as já vencidas). O alvo da meta é fixo e só a Diretoria muda; o realizado sobe a cada baixa e desce no estorno.
- **Crédito da meta:** quem leva o número. Venda e orçamento enviado: o responsável pelo orçamento. Lead: o responsável pelo lead. Contato: quem registrou (um contato conta uma vez, mesmo com vários orçamentos). Visita e reunião: quem participou. Projeto concluído: o responsável técnico.
- **Ritmo:** onde a barra da meta deveria estar hoje para bater no fim do período, contando dias úteis. *No ritmo*, *Abaixo do ritmo*, *Meta batida*, *Não batida* (período encerrado).
- **Etapa:** a palavra vale para duas coisas.
  - No **orçamento**, é a fase da venda (Novo … Em negociação).
  - No **projeto**, é um passo da execução (veja Etapa do projeto).
  - Quando houver risco de confusão, diga "etapa da venda" ou "etapa da obra".
- **Responsável:** a pessoa da Viktra que cuida daquele cadastro ou daquela venda. Não é o contato do cliente.
- **Arquivar:** nada é apagado de verdade. Arquivar tira o registro das listas e dos painéis, guarda quem arquivou e por quê, e pode ser desfeito. Vale para prospects/clientes, orçamentos, empreendimentos/obras, projetos, contatos e tarefas. Com a obra arquivada, os projetos dela ficam com etapas, contrato, agendamento e reunião de entrega parados até desarquivar.
- **Filtros:** os filtros das listas **se somam** (responsável **e** setor **e** prioridade…).
- **Usuário:** a conta com que cada pessoa da equipe **entra** no CRM. Tudo o que ela registra sai com o nome dela. Só **Admin** ou **Diretoria** cria contas; não existe cadastro aberto.
- **Área (Comercial / Pós-venda):** os dois lados do CRM, trocados pelos botões no topo do menu. **Todos usam as duas áreas** e veem e editam os mesmos cadastros; a conta não fica presa a uma área. Ao entrar, abre a última área que a pessoa usou.
- **Perfis:** o que a conta pode fazer além do trabalho normal. Todos usam as duas áreas.
  - **Equipe:** uso normal.
  - **Cobrança:** para quem vai cuidar de cobranças e recebimentos.
  - **Admin:** cuida das contas e senhas da equipe, menos as de diretores. Não mexe nas metas.
  - **Diretoria:** define as metas, cuida das contas de todos e é a única que concede os perfis Diretoria e Cobrança.

  Só a Diretoria redefine a senha de quem tem o perfil Cobrança ou Diretoria.

  Sempre há ao menos um diretor ativo. Uma pessoa pode ter Admin junto com outro perfil.
- **Desativar (uma conta):** a pessoa não entra mais, mas o histórico continua com o nome dela. Como em todo o CRM, nada é apagado. Se ela tem algo em aberto (orçamentos, leads, tarefas, projetos ou clientes), é preciso escolher quem assume tudo.

## A cadeia completa

```
COMERCIAL                                         PÓS-VENDA

Lead (LEAD) ── virar prospect / 1º orçamento ──▶ Prospect (PSP)          o lead SOME

Prospect (PSP) ───────── 1º orçamento ganho ────▶ também Cliente (CLI)   ┐ continuam no comercial,
Empreendimento (EMP) ─── 1º orçamento ganho ────▶ também Obra (OBR)      ┘ com a marca "já é…"

Orçamento (ORC) ────────── ganho ── gera ──────▶ Projeto (OBR-###-PRO-##)
        │                                            └ contrato → agendamento → etapas → concluído
        ├── congelado ──▶ o prospect aparece em Leads → Congelados
        └── perdido ────▶ se todos foram perdidos, o prospect aparece em Leads → Perdidos
                          (reabrir o orçamento devolve ao andamento)
```
