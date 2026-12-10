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
| **Comercial** | Painel · Hoje · Leads · Orçamentos · Prospects · Empreendimentos · Metas |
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
- etapa da venda: Novo → Contato feito → Visita técnica → Orçamento enviado → Negociação;
- **forma de pagamento**: as parcelas combinadas, que podem ser definidas com o orçamento em andamento ou ganho;
- **checklist**: o que falta reunir para este tipo de orçamento;
- **prioridade**;
- **temperatura**;
- responsável e próximo contato;
- **local**: um empreendimento ou uma obra. Pode ficar "a definir" no começo, mas é obrigatório para ganhar.

**Como termina:**
- **Ganho:** confirma-se o **valor fechado** e o local. O orçamento fica guardado como ganho e **gera um projeto**.
- **Perdido:** exige uma **classificação da perda** (Preço, Escolheu concorrente, Desistiu do serviço, Sem retorno do cliente, Sem viabilidade técnica, Financiamento negado, Outro). A data para tentar de novo é opcional. Se **todos** os orçamentos do prospect forem perdidos, o **prospect** aparece em **Leads → Perdidos**.
- **Congelado:** exige uma data para retomar. O **prospect** aparece em **Leads → Congelados**.

**Onde aparece:**
- em Comercial → Orçamentos, no quadro (só os em andamento) e na lista de ganhos;
- na página do prospect, inclusive os perdidos e congelados (a tela Leads lista os **prospects**, não os orçamentos);
- na página do orçamento.

**Nome no código:** `Quote` (campos `value`, `drive_link`, `sent_on`).

## Projeto

**O que é:** **um serviço vendido**, feito numa obra: solar, boiler, piscina ou elétrica. É o que o pós-venda contrata, agenda, executa e conclui.

**Código:** `OBR-###-PRO-##`, por exemplo `OBR-113-PRO-01`, o primeiro serviço da obra 113.

**Quando nasce:**
- é **gerado** por um orçamento ganho;
- excepcionalmente, pode ser criado direto numa obra, para um serviço combinado sem orçamento (por exemplo, uma manutenção).

**Situação:** Aguardando agendamento → Agendada → Em andamento → Concluída. São só quatro.

**Contrato:** é a **etapa 1** de todo projeto, feita pelo **pós-venda**. Enquanto o contrato não é registrado, o projeto não pode ser agendado. Quem ainda não tem contrato aparece como "projeto sem contrato" (em Hoje do pós-venda, "Contratos para assinar").

**Cancelado:** não é uma situação. Cancelar um projeto é **arquivá-lo**, com o motivo (veja Arquivar).

**O que guarda:**
- serviço, valor, responsável técnico e o orçamento que o gerou;
- **observações do projeto** (veja abaixo);
- datas: criação, contrato, agendamento e conclusão;
- **etapas** de execução, cada uma com a data e o nome de quem marcou;
- **dados técnicos**: unidade consumidora, concessionária, padrão de entrada, telhado, contato no local, potência, equipamentos e garantias. No sistema real, também fotos e documentos (contrato, ART, homologação).

**O que não é:**
- Não é o orçamento: o orçamento é a venda; o projeto é a execução depois da venda.
- Não é a obra: a obra é o local; o projeto é o que se faz nele.
- Não é desenho técnico: o "projeto elétrico" é uma **etapa** de um projeto solar.

**Nome no código:** `Project`.

**Em aberto:** a lista de etapas de cada tipo de serviço. A lista que está no protótipo é provisória.

## Forma de pagamento

**O que é:** como o cliente vai pagar um orçamento: uma lista de **parcelas**. Cada parcela tem a sua forma (Pix, boleto, cartão…), o seu valor e o seu vencimento. Por exemplo: Pix de entrada e três boletos.

**Quando se combina:** com o orçamento **em andamento ou ganho**. As parcelas precisam somar o valor do orçamento. Dá para dividir "em x vezes" de uma vez só.

**Onde fica:** na aba **Pagamento** do orçamento. A página do projeto mostra só um resumo.

**O que não é:** não é nota fiscal, nem emissão de boleto ou Pix, nem juros e multa.

## Parcela

**O que é:** uma parte da forma de pagamento. **Pertence ao orçamento**, não ao projeto.

**Código:** `ORC-203/P3` (a parcela 3 do orçamento 203). As parcelas são numeradas pela ordem de vencimento.

**Situação (escrita na tela):** A vencer, Paga em parte, Paga ou **Vencida** (passou do vencimento e ainda falta receber). Parcela vencida de orçamento ganho gera um alerta **Alto** no **Comercial**.

## Baixa

**O que é:** o registro de um pagamento recebido numa parcela: valor, data e forma. Uma parcela pode ter **várias baixas**, e a baixa pode ser menor que a parcela (pagamento parcial). Só orçamento **ganho** recebe baixa.

**Quem registra:** qualquer pessoa da equipe, e o nome dela fica guardado.

## Estorno

**O que é:** o jeito de corrigir uma baixa errada. **Baixa não se apaga:** ela é estornada. Continua no histórico, riscada, com quem estornou e quando, e o valor volta a ficar em aberto na parcela. Pagamento estornado não conta na meta.

## Checklist do orçamento

**O que é:** a lista do que falta reunir para fazer o orçamento, de acordo com o **tipo** dele (setor + tipo, por exemplo conta de luz e fotos do telhado). Cada item marcado guarda a data e quem marcou. Dá para adicionar itens a um orçamento.

**Em aberto:** as listas-modelo de cada tipo ainda não foram definidas. Por enquanto estão **vazias**.

## Observações do projeto

**O que é:** anotações livres sobre o projeto (por exemplo, "portão azul na lateral"), cada uma com o nome de quem escreveu e a data. Ficam na aba **Observações**. Não se apaga: arquiva-se. Ela substitui o antigo campo "Observações técnicas", que saiu de Informações.

---

## Outros termos

- **Leads (a tela):** tem três abas.
  - **Leads:** os leads (`LEAD-###`) ainda não qualificados.
  - **Congelados:** **prospects** com pelo menos um orçamento congelado.
  - **Perdidos:** **prospects** cujos orçamentos foram todos perdidos.

  As duas últimas guardam prospects, e não orçamentos. Reabrir um orçamento o devolve ao quadro, e o prospect sai da aba.
- **Prioridade:** Alta, Média ou Baixa. Diz o quanto o negócio importa **para a Viktra**: valor, cliente estratégico, prazo.
- **Temperatura:** Quente, Morno ou Frio. Diz o quanto **o cliente** está interessado. É diferente da prioridade.
- **Meta:** o que a empresa ou uma pessoa se propõe a fazer num **período** (mês, trimestre ou ano). Junta um **indicador**, **de quem** é (a empresa ou uma pessoa), o **alvo** e, se quiser, um **filtro** (setor ou origem). O CRM conta o realizado sozinho; ninguém digita. Código: `Goal` (`indicador`, `periodo`, `alvo`, `setor`, `origem`; pessoa vazia = empresa).
- **Indicadores de meta:** *Prospecção*: novos leads, leads que viraram prospect, contatos registrados, visitas técnicas feitas. *Funil*: orçamentos enviados, valor orçado enviado. *Fechamento*: valor fechado (soma dos orçamentos **ganhos**, pelo **valor fechado**), vendas fechadas. *Financeiro*: **valor recebido** (soma das baixas do período, pela data em que o dinheiro entrou; estorno não conta). *Pós-venda*: reuniões de pós-venda, projetos concluídos. Não são metas: taxa de conversão e ticket médio.
  - **Fechado, recebido e previsto:** *fechado* é o que se vendeu. *Recebido* é o que já entrou. *Previsto* é o que ainda deve entrar até o fim do período (parcelas que vencem nele; no período atual, também as já vencidas). O alvo da meta é fixo e só o Admin muda; o realizado sobe a cada baixa e desce no estorno.
- **Crédito da meta:** quem leva o número. Venda e orçamento enviado: o responsável pelo orçamento. Lead: o responsável pelo lead. Contato: quem registrou. Visita e reunião: quem participou. Projeto concluído: o responsável técnico.
- **Ritmo:** onde a barra da meta deveria estar hoje para bater no fim do período, contando dias úteis. *No ritmo*, *Abaixo do ritmo*, *Meta batida*, *Não batida* (período encerrado).
- **Etapa:** a palavra vale para duas coisas.
  - No **orçamento**, é a fase da venda (Novo … Negociação).
  - No **projeto**, é um passo da execução (Assinatura do contrato … Ativação).
  - Quando houver risco de confusão, diga "etapa da venda" ou "etapa da obra".
- **Responsável:** a pessoa da Viktra que cuida daquele cadastro ou daquela venda. Não é o contato do cliente.
- **Arquivar:** nada é apagado de verdade. Arquivar tira o registro das listas e dos painéis, guarda quem arquivou e por quê, e pode ser desfeito. Vale para prospects/clientes, orçamentos, empreendimentos/obras, projetos, reuniões e tarefas.
- **Filtros:** os filtros das listas **se somam** (responsável **e** setor **e** prioridade…).
- **Usuário:** a conta com que cada pessoa da equipe **entra** no CRM. Tudo o que ela registra sai com o nome dela. Só um **Admin** cria contas; não existe cadastro aberto.
- **Área (Comercial / Pós-venda):** os dois lados do CRM, trocados pelos botões no topo do menu. **Todos usam as duas áreas** e veem e editam os mesmos cadastros; a conta não fica presa a uma área. Ao entrar, abre a última área que a pessoa usou.
- **Admin:** quem, além do trabalho normal, cuida da **equipe e acessos** (criar conta, redefinir senha, desativar quem saiu), das metas, das listas e dos avisos.
- **Desativar (uma conta):** a pessoa não entra mais, mas o histórico continua com o nome dela. Como em todo o CRM, nada é apagado.

## A cadeia completa

```
COMERCIAL                                         PÓS-VENDA

Lead (LEAD) ── virar prospect / 1º orçamento ──▶ Prospect (PSP)          o lead SOME

Prospect (PSP) ───────── 1º orçamento ganho ────▶ também Cliente (CLI)   ┐ continuam no comercial,
Empreendimento (EMP) ─── 1º orçamento ganho ────▶ também Obra (OBR)      ┘ com a marca "já é…"

Orçamento (ORC, v1, v2…) ── ganho ── gera ──────▶ Projeto (OBR-###-PRO-##)
        │                                            └ contrato → agendamento → etapas → concluído
        ├── congelado ──▶ o prospect aparece em Leads → Congelados
        └── perdido ────▶ se todos foram perdidos, o prospect aparece em Leads → Perdidos
                          (reabrir o orçamento devolve ao quadro)
```
