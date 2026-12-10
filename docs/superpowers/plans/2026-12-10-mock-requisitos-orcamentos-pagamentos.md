# Mock: Orçamentos, Pagamentos, Metas e ajustes de tela — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. O roteamento de modelos e as ondas seguem a skill `agent-orchestrator` (seção "Orquestração").

**Goal:** Levar ao protótipo (`mockup/`) os 12 requisitos coletados em dezembro de 2026: gerar orçamento a partir da tela de Orçamentos, controle de pagamentos ligado às metas, checklist por tipo de orçamento, observações no projeto e os ajustes de menu, abas e nomes.

**Architecture:** O mock é HTML + JavaScript puro, com os dados em `localStorage` e tudo exposto em `window.V`. Regras de dados e cálculo de pagamento ficam em `assets/app.js`, porque alertas e metas precisam delas em todas as telas. Telas e formulários novos vão para arquivos próprios (`graficos.js`, `checklist.js`, `pagamentos.js`), o que permite agentes em paralelo sem dois editarem o mesmo arquivo.

**Tech Stack:** HTML, CSS e JS sem build. Testes: `node --test` (Node 26) + `playwright-core` usando o Chrome já instalado.

**Spec:** a tabela "Requisitos" e a seção "Decisões" deste arquivo. Vocabulário: `mockup/GLOSSARIO.md`.

---

## Requisitos

| # | Pedido | Tarefa |
|---|---|---|
| R1 | Botão "Gerar Orçamento" na tela de Orçamentos: escolhe ou cria prospect e empreendimento, preenche o orçamento e gera | 8 |
| R2 | Gráfico "Funil por etapa" na tela de Orçamentos, igual ao do painel comercial | 4 |
| R3 | Menu: destacar Painel; ordem Leads, Orçamentos, Prospects, Empreendimentos | 3 |
| R4 | Metas no topo do painel, em evidência | 4 |
| R5 | Aba "Alterações" vira "Evolução" em Prospect, Orçamento, Empreendimento e, por decisão do dono, também no Projeto | 3, 5 |
| R6 | Página do cliente: "Empreendimentos e obras" vira "Empreendimentos" | 3 |
| R7 | Telas com linha do tempo: ela vai para o fim, Orçamentos vai para o começo, com destaque | 3 |
| R8 | Checklist na página do orçamento, com lista por tipo (só a estrutura) | 7 |
| R9 | Formas de pagamento do orçamento, variadas e combinadas | 6, 9 |
| R10 | Quanto foi pago: nada, parcial ou total | 6, 9, 11 |
| R11 | Metas financeiras dinâmicas, ligadas aos pagamentos | 10 |
| R12 | Projetos: "Situação" só com Aguardando agendamento, Agendada, Em andamento, Concluída | 2 |
| R13 | Aba Observações na página do projeto | 5 |

## Decisões

O que o pedido não dizia. Cada linha vale até o dono dizer o contrário.

| # | Decisão | Motivo |
|---|---|---|
| D1 | "Aguardando contrato" e "Cancelado" deixam de ser situações. **O contrato continua obrigatório** para agendar: é a etapa 1, e "Contratos para assinar" passa a ser "projetos sem contrato". | Cortar a situação não deve apagar a regra do contrato. |
| D2 | Projeto cancelado = projeto **arquivado** com o motivo. | Já existe e guarda quem e por quê. |
| D3 | O plano de pagamento é uma lista de **parcelas**, cada uma com forma, valor e vencimento. Cada parcela recebe uma ou mais **baixas** (valor, data, forma). | Cobre Pix num mês, boleto no outro, "em x vezes" e pagamento parcial. |
| D4 | A forma pode ser combinada com o orçamento **em andamento ou ganho**. Registrar pagamento, só no **ganho**. | Antes do ganho não há o que receber. |
| D5 | O alvo da meta continua fixo, definido pelo Admin. Dinâmico é o **realizado** (sobe a cada pagamento, desce no estorno) e o **previsto** (parcelas a vencer até o fim do período). | Alvo que muda sozinho deixa de ser meta. |
| D6 | "Valor fechado" continua existindo; entra o indicador novo **"Valor recebido"**. | Vender e receber são coisas diferentes. |
| D7 | Parcela vencida vira alerta de severidade **Alta** no **Comercial**. | O pagamento é do orçamento. O `system-design.md` previa Pós-venda; a Tarefa 12 atualiza. |
| D8 | "Tipo de orçamento" = setor + tipo, que já existem. As checklists-modelo ficam **vazias**; dá para adicionar itens à mão. | As listas reais ainda não foram definidas. |
| D9 | Menu final: Painel · Hoje · Leads · Orçamentos · Prospects · Empreendimentos · Metas. | O pedido não citou Hoje nem Metas; ficam onde estavam. |
| D10 | Metas no topo: só no painel **comercial**. | O do pós-venda já tem as suas em "Atenção máxima". |
| D11 | Na página do **projeto** a aba também vira "Evolução". | Decidido pelo dono em 2026-12-10. |
| D12 | O campo "Observações técnicas" sai de Informações; a aba Observações o substitui. | Evita dois lugares para a mesma coisa. |

**Fora do escopo:** nota fiscal, emissão de boleto ou Pix, juros e multa, conciliação bancária, gerador de PDF do orçamento, menu "Financeiro", código Django.

## Global Constraints

- Só `mockup/`, `tests/mock/`, `package.json`, `package-lock.json`, `.gitignore` e os documentos da Tarefa 12.
- Textos de tela em português do Brasil, com as palavras do `GLOSSARIO.md`. Nunca "Oportunidade", "Deal" ou "Proposta" na tela.
- **Dados fictícios** (nomes com "Exemplo"). O repositório é público.
- Visual: sem cantos arredondados, sombras ou gradientes; só cores em variáveis CSS existentes; funciona nos temas claro e escuro. Status sempre escrito em palavras, nunca só por cor.
- Todo texto digitado passa por `V.esc()` antes de virar HTML.
- Toda mudança passa por `V.needActor()`, chama `V.track(ref, campo, de, para)` e depois `V.save()`. Nada é apagado: arquiva ou estorna.
- Sem bibliotecas no mock. `playwright-core` é só de desenvolvimento.
- Somas de dinheiro em **centavos inteiros** (`V.cents`), nunca comparando decimais.
- Quando o texto de um tutorial muda, a chave sobe uma versão (ex.: `cliente-v2` → `cliente-v3`).
- Não dar `push`: `main` publica no GitHub Pages. Trabalhar no branch `mock/requisitos-2026-12`.

## Review Focus

1. **R$ 10.000 em 3 vezes:** a soma fecha no centavo (Tarefa 6).
2. **Parcela mensal a partir do dia 31:** vence no último dia do mês curto e volta ao 31 depois (Tarefa 6).
3. **Valor do orçamento mudou depois do plano:** a tela avisa que as parcelas não batem, sem alterar nada sozinha (Tarefa 9).
4. **Erro no meio do "Gerar Orçamento":** nenhum prospect ou empreendimento fica criado pela metade (Tarefa 8).
5. **Texto com `<b>` ou aspas** numa observação ou num nome aparece como texto (Tarefas 5 e 8).

---

## Orquestração

**Papel do orquestrador (Opus, sessão principal):** criar o branch, despachar as ondas, rodar os testes de cada onda, revisar o diff, dar os commits e fazer a Tarefa 13. Agentes **não** dão commit, porque dividem a mesma pasta.

| Onda | Tarefas (em paralelo) | Modelo · effort | Arquivos (donos exclusivos na onda) |
|---|---|---|---|
| 0 | 1 Testes | Sonnet · medium | `package.json`, `.gitignore`, `tests/mock/helpers.mjs` |
| 1 | 2 Situação | Sonnet · medium | `app.js`, `forms.js`, `pessoas.js`, `cliente.html`, `projeto.html`, `projetos.html`, `pv-*.html` |
| 2 | 3 Menu e abas | Haiku · medium | `app.js`, `style.css`, `cliente.html`, `local.html`, `orcamento.html` |
|   | 4 Metas no topo + Funil | Haiku · medium | `graficos.js`, `index.html`, `pv-painel.html`, `orcamentos.html` |
|   | 5 Observações | Haiku · medium | `projeto.html` |
| 3 | 6 Pagamentos: regras | Sonnet · high | `app.js` |
|   | 7 Checklist | Sonnet · medium | `checklist.js`, `orcamento.html` |
| 4 | 8 Gerar Orçamento | Sonnet · medium | `app.js`, `orcamentos.html` |
|   | 9 Pagamentos: telas | Sonnet · medium | `pagamentos.js`, `orcamento.html`, `projeto.html` |
| 5 | 10 Metas financeiras | Sonnet · medium | `app.js`, `metas.js`, `metas.html`, `index.html`, `style.css` |
|   | 11 Ganhos com pagamento | Haiku · medium | `orcamentos.html` |
| 6 | 12 Documentos | Sonnet · low | `LEIA-ME.md`, `GLOSSARIO.md`, `system-design.md` |
| 7 | 13 Verificação final | orquestrador | — |

**Como despachar:** `subagent_type: "general-purpose"`, com `model` e `effort` explícitos; tarefas da mesma onda numa única mensagem. Cada prompt leva, nesta ordem: Global Constraints, o texto completo da tarefa e, no fim, este rodapé:

> Edite somente os arquivos listados em Files. Outro agente pode estar editando outros arquivos da mesma pasta: não os toque, não troque de branch, não dê commit. Antes de terminar, rode o comando Check e cole o resultado. Relatório em até 12 linhas: arquivos alterados, resultado do Check, dúvidas.

**Portão de cada onda:** rodar `npm run test:mock` inteiro, ler o diff, e só então um commit por tarefa. **Falhou:** uma nova tentativa no mesmo modelo com o erro colado; falhou de novo, sobe um degrau (Haiku → Sonnet medium → Sonnet high → orquestrador).

---

### Task 1: Base de testes do mock

**Files:**
- Create: `package.json`, `tests/mock/helpers.mjs`, `tests/mock/t01-telas.test.mjs`
- Modify: `.gitignore` (adicionar `node_modules/`)

**Interfaces:**
- Produces: `abrir(url, { usuario = "joao", largura = 1280 } = {}) → Promise<{ page, erros: string[], ir(url), fechar() }>`
  - sobe um servidor estático de `mockup/` em porta livre de `127.0.0.1`;
  - abre o Chrome headless (`chromium.launch({ channel: "chrome" })`) num contexto novo, com dados zerados;
  - já entra como `usuario`, gravando `{ usuario, em, ate: null }` em `sessionStorage`. Ler a chave de `const KEY = "…"` em `assets/app.js` (a Tarefa 2 muda esse valor) e somar `-sessao`;
  - tutoriais não abrem: `localStorage.getItem` responde `"1"` para chaves que começam com `viktra-crm-tutorial`;
  - `erros` junta `pageerror` e `console.error`.
- Produces: `npm run test:mock` → `node --test "tests/mock/**/*.test.mjs"`

- [ ] **Step 1:** `package.json` privado (`"private": true`), script `test:mock`; rodar `npm install -D playwright-core` (não baixa navegador).
- [ ] **Step 2:** Escrever `helpers.mjs` com a interface acima.
- [ ] **Step 3:** Teste `toda tela abre sem erro`: para cada `.html` de `mockup/` menos `entrar.html`, `h1` visível e `assert.deepEqual(erros, [])`. Teste `sem login vai para entrar`: com `usuario: null`, `index.html` termina em `entrar.html`.
- [ ] **Step 4 — Check:** `npm run test:mock` → tudo passa, com o mock ainda sem mudanças.

---

### Task 2: Situação do projeto com quatro opções

**Files:**
- Modify: `mockup/assets/app.js`, `mockup/assets/forms.js`, `mockup/assets/pessoas.js`, `mockup/cliente.html`, `mockup/projeto.html`, `mockup/projetos.html`, `mockup/pv-painel.html`, `mockup/pv-hoje.html`
- Test: `tests/mock/t02-situacao.test.mjs`

**Interfaces:**
- Produces: `V.SITUACOES = ["Aguardando agendamento", "Agendada", "Em andamento", "Concluída"]`
- Produces: `V.semContrato(p) → boolean` = `!p.contrato && p.sit !== "Concluída"`
- Produces: `KEY = "viktra-crm-prototipo-v7"`. É a única troca de chave do plano; as tarefas seguintes mudam os dados de exemplo sem trocá-la.

- [ ] **Step 1: Testes que falham**
  - `SITUACOES tem as quatro opções`, na ordem acima; nenhum projeto de `V.db.locais` usa outra.
  - `projeto sem contrato não agenda`: em `projeto.html?id=OBR-103-PRO-03`, `#sit` tem 4 opções; escolher "Em andamento" mostra o toast "Primeiro registre o contrato assinado." e a situação continua "Aguardando agendamento".
  - `contrato assinado libera o agendamento`: em `pv-hoje.html`, `[data-ct="OBR-103-PRO-03"]` está em `#h-contratos` e o projeto **não** está em `#h-agendar`; depois do clique, troca de cartão, com a situação igual.
  - `número do painel bate com a lista`: em `pv-painel.html`, o número de "Aguardando agendamento" é igual ao de linhas de `projetos.html?sit=Aguardando%20agendamento`.
  - `cancelado virou arquivado`: `OBR-040-PRO-02` tem `arq.mot === "Cancelado pelo cliente"`.
- [ ] **Step 2:** Rodar `node --test tests/mock/t02-situacao.test.mjs` → falha.
- [ ] **Step 3: Dados (`app.js`).** "Concluído" → "Concluída" em `SITUACOES`, dados de exemplo, `mkEtapas` e `sitTag`. O projeto que estava "Aguardando contrato" vira "Aguardando agendamento" com `semContrato: true`, que faz `mkEtapas` marcar 0 etapas. O "Cancelado" vira "Aguardando agendamento" com `arq: { em: off(-150), por: "Andrey", mot: "Cancelado pelo cliente" }`. `winDeal` cria o projeto em "Aguardando agendamento".
- [ ] **Step 4: Regras.**
  - `marcarEtapa` não mexe mais na situação ao marcar ou desmarcar o contrato.
  - `projetoForm` cria em "Aguardando agendamento", e a nota do formulário diz isso.
  - O alerta de contrato pendente usa `V.semContrato(p)`; o texto não muda.
  - Em `projeto.html`: sem contrato, só "Aguardando agendamento" é aceita; `#contrato` aparece quando `V.semContrato(p)`; `#agendar` só aparece com contrato; as checkboxes ficam desativadas quando `p.arq`.
  - Em `pv-hoje.html` e `pv-painel.html`: "contratos para assinar" = `V.semContrato(p)`; "para agendar" = "Aguardando agendamento" **com** contrato. O número do KPI conta todos os "Aguardando agendamento", com subtítulo `N sem contrato assinado`.
  - Em `pessoas.js`, "em curso" = `p.sit !== "Concluída"`.
- [ ] **Step 5:** Links `?sit=Conclu%C3%ADdo` → `Conclu%C3%ADda`; textos e tutoriais que citam as situações antigas; chave `projeto-v2` → `projeto-v3`.
- [ ] **Step 6 — Check:** `node --test tests/mock/t02-situacao.test.mjs` passa **e** `grep -rnE "\"(Concluído|Cancelado|Aguardando contrato)\"|Conclu%C3%ADdo" mockup --include=*.html --include=*.js` não devolve nada.

---

### Task 3: Menu lateral, ordem das abas e nomes

**Files:**
- Modify: `mockup/assets/app.js` (só `AREAS`, o `<nav>` de `layout` e a nota de `driveForm`), `mockup/assets/style.css`, `mockup/cliente.html`, `mockup/local.html`, `mockup/orcamento.html`
- Test: `tests/mock/t03-menu-abas.test.mjs`

- [ ] **Step 1: Testes que falham**
  - `.side nav a` no comercial = `["Painel", "Hoje", "Leads", "Orçamentos", "Prospects", "Empreendimentos", "Metas"]`.
  - O link Painel tem a classe `home` nas duas áreas, também quando outra tela está aberta.
  - `cliente.html?id=1`: abas, ignorando os números entre parênteses = `["Orçamentos", "Reuniões", "Empreendimentos", "Evolução", "Linha do tempo"]`; a aba aberta é Orçamentos.
  - `local.html?id=EMP-031`: `["Orçamentos", "Projetos", "Evolução", "Linha do tempo"]`. `local.html?id=EMP-038`: o mesmo, sem Projetos.
  - Nessas duas telas, só a aba Orçamentos tem a classe `hot`.
  - `orcamento.html?id=ORC-201`: existe "Evolução" e não existe "Alterações".
  - `cliente.html?id=1&tab=reunioes` ainda abre em Reuniões.
- [ ] **Step 2: Menu.** Reordenar `AREAS.comercial.nav`. No `<nav>`, a classe `home` entra quando `h === AREAS[AREA].home`. CSS:

```css
.side nav a.home{margin:0 12px 10px;padding:12px 14px;border:1px solid var(--orange);color:#fff;font-weight:600}
.side nav a.home.on{background:var(--orange);color:#111}
.tabs button.hot{color:var(--tag-orange);font-weight:600;border:2px solid var(--tag-orange);border-bottom:0}
.tabs button.hot.on{background:var(--accent-bg);color:#fff;border-color:var(--orange)}
```

- [ ] **Step 3: Abas.** Ordem e nomes como nos testes. Aba inicial: em `cliente.html`, `orc`; em `local.html`, `projetos` quando `V.lastArea() === "posvenda" && o.obr`, senão `orc`.
- [ ] **Step 4: Textos.** Em `cliente.html`, o aviso "Veja a aba “Empreendimentos e obras”" e os tutoriais; na nota de `driveForm`, "aba Alterações" → "aba Evolução"; tutoriais de `local.html` e `orcamento.html`. Subir as chaves `cliente-v2`, `local-v2` e `orcamento-v3`. A aba de `projeto.html` é renomeada pela Tarefa 5 (D11).
- [ ] **Step 5 — Check:** `node --test tests/mock/t03-menu-abas.test.mjs` passa.

---

### Task 4: Metas no topo do painel e funil em Orçamentos

**Files:**
- Create: `mockup/assets/graficos.js`
- Modify: `mockup/index.html`, `mockup/pv-painel.html`, `mockup/orcamentos.html`
- Test: `tests/mock/t04-painel-funil.test.mjs`

**Interfaces:**
- Produces: `V.bars(rows, max, cls) → html`, mesmo corpo da função `bars` hoje repetida em `index.html` e `pv-painel.html`
- Produces: `V.funilHtml(deals, href) → html`: o cartão `<div class="card" id="w-funil"><h2>Funil por etapa</h2>…</div>`, uma linha por `V.STAGES` com `N · R$ total`. `href` opcional: sem ele, os nomes não são links.

- [ ] **Step 1: Testes que falham**
  - `metas é o primeiro cartão`: o primeiro filho de `#page` em `index.html` é `#w-metas`.
  - `funil igual nas duas telas`: o texto das linhas de `#w-funil` em `index.html` (escopo Todos) é igual ao de `orcamentos.html` sem filtro.
  - `funil segue os filtros`: com `#f-resp` = João, a soma das contagens do funil é igual ao número de `.dcard` na tela.
  - `sem funil em Ganhos`: com `?ver=ganha`, `#w-funil` não existe.
- [ ] **Step 2:** Criar `graficos.js` (mesmo formato de `metas.js`), incluí-lo nas três telas e apagar as duas cópias locais de `bars`.
- [ ] **Step 3:** Em `index.html`, mover `#w-metas` para antes de `.hojebar`, com largura total, `border-top:4px solid var(--orange)`, `margin-bottom:16px` e duas colunas (`grid g2`): "Suas metas" e "Empresa". Se só houver um grupo, ele ocupa a largura toda. A linha de onde ele saiu passa de `g3` para `g2`.
- [ ] **Step 4:** Em `orcamentos.html`, `V.funilHtml(list)` entre os filtros e o quadro, só em "Em andamento".
- [ ] **Step 5:** Tutoriais: no painel, Metas vira o primeiro passo depois do menu e o texto do menu segue a ordem nova (chave `painel-comercial-v9`); em Orçamentos, um passo para `#w-funil` (chave `orcamentos-v3`).
- [ ] **Step 6 — Check:** `node --test tests/mock/t04-painel-funil.test.mjs` passa.

---

### Task 5: Aba Observações no projeto

**Files:**
- Modify: `mockup/projeto.html`
- Test: `tests/mock/t05-observacoes.test.mjs`

**Interfaces:**
- Produces: `p.obs = [{ id, em, por, texto, arq }]`, lido como `p.obs || []`; `em` vem de `V.now()`

- [ ] **Step 1: Testes que falham**
  - Abas, ignorando números = `["Etapas", "Informações", "Observações", "Evolução"]`.
  - Adicionar "Portão azul <b>lateral</b>": aparece como texto literal (não existe `#p-obs b` dentro da nota), com "João" e a data, e continua depois de recarregar.
  - Texto só com espaços não é salvo.
  - Arquivar tira da lista; "mostrar 1 arquivada(s)" traz de volta com "Desarquivar".
  - A aba mostra `Observações (1)` contando só as não arquivadas.
  - Em Informações não existe mais `textarea[name=obs]`.
- [ ] **Step 2:** Aba `obs`, cartão `#p-obs`: `textarea` + botão "Adicionar observação", lista da mais nova para a mais antiga, texto num `.notes` (já preserva quebras de linha). Arquivar com `V.arquivar(obs, p.code, "a observação", render)`. Registrar `V.track(p.code, "Observação", "—", <primeiros 60 caracteres>)`.
- [ ] **Step 3:** Renomear a aba "Alterações" para "Evolução" (D11), também nos textos e tutoriais da página. Remover `obs` de `INFO_LABELS` e do formulário; atualizar o passo "Abas" do tutorial (chave sobe uma versão).
- [ ] **Step 4 — Check:** `node --test tests/mock/t05-observacoes.test.mjs` passa.

---

### Task 6: Pagamentos — dados, regras e alerta

**Files:**
- Modify: `mockup/assets/app.js` (seção nova "pagamentos", dados de exemplo, `alerts`, exports)
- Test: `tests/mock/t06-pagamentos-regras.test.mjs` (chama `V` com `page.evaluate`)

**Interfaces — Produces:**
- Dados: `d.parcelas = [{ n, forma, valor, venc, baixas: [{ id, em, valor, forma, por, estorno }] }]`; `estorno` é `null` ou `{ em, por }`. Sempre ler como `d.parcelas || []`.
- `V.FORMAS = ["Pix", "Boleto", "Cartão de crédito", "Cartão de débito", "Transferência", "Dinheiro", "Cheque", "Financiamento"]`
- `V.cents(v) → int` · `V.money2(v) → string` com duas casas
- `V.dividir(total, n) → number[]`: em centavos, com a sobra distribuída um centavo por parcela, a partir da primeira
- `V.addMeses(iso, k) → iso`: mesmo dia, limitado ao último dia do mês, sempre calculado a partir da data original
- `V.pagoParcela(p) → number`, sem as estornadas
- `V.pgto(d) → { status, total, pago, saldo, plano, difere, atrasadas: [{ n, saldo, dias }], proxima }`
  - `total` = `d.valor`; `plano` = soma das parcelas; `difere` = há parcelas e `plano ≠ total`;
  - `status`: `"total"` se `total > 0 && pago >= total`; `"parcial"` se `pago > 0`; `"nada"` se há parcelas; senão `"sem"`;
  - `atrasadas`: parcelas com saldo e `venc` antes de hoje, só em orçamento ganho.
- `V.pgtoTag(d) → html`: "Sem forma de pagamento", "Nada pago", "Pago parcialmente" ou "Pago"; com atraso, mais uma etiqueta "N vencida(s)"
- `V.resumoForma(d) → string`: ex. `Pix 1x R$ 17.000,00 + Boleto 3x R$ 30.000,00` (soma por forma, na ordem em que aparecem)
- `V.salvarParcelas(d, lista) → { ok, erro }`
- `V.registrarBaixa(d, n, { em, valor, forma }) → { ok, erro }`
- `V.estornarBaixa(d, n, baixaId) → { ok, erro }`
- `V.recebimentos() → [{ d, p, b }]`: baixas não estornadas de orçamentos ganhos e ativos
- `V.aReceber() → [{ d, p, saldo }]`: parcelas com saldo de orçamentos ganhos e ativos

**Erros (texto exato em `erro`, sem alterar nada):**

| Função | Condição | Texto |
|---|---|---|
| `salvarParcelas` | status diferente de aberta ou ganha | `Só dá para combinar o pagamento de um orçamento em andamento ou ganho.` |
| | soma ≠ `d.valor` | `As parcelas somam X e o orçamento é Y.` (com `money2`) |
| | valor ≤ 0 ou sem vencimento | `Confira o valor e o vencimento da parcela N.` |
| | removeu parcela com baixa, ou valor menor que o já pago | `A parcela N já tem pagamento registrado.` |
| `registrarBaixa` | orçamento não ganho | `Só orçamento ganho recebe pagamento.` |
| | valor ≤ 0 | `Informe o valor recebido.` |
| | valor > saldo da parcela | `O valor passa do saldo da parcela (X).` |
| | data futura | `A data do recebimento não pode ser futura.` |

**Dados de exemplo** (`parcelas` nos orçamentos ganhos):

| Orçamento | Valor | Plano | Baixas | Status |
|---|---|---|---|---|
| ORC-214 | 47.000 | Pix 17.000 em `off(-10)`; Boleto 3 × 10.000 a partir de `off(20)`, mensal | Pix pago | parcial |
| ORC-215 | 88.000 | Pix 28.000 em `off(-38)`; Boleto 6 × 10.000 a partir de `off(-8)`, mensal | Pix pago; 4.000 no 1º boleto em `off(-7)` | parcial, 1 vencida |
| ORC-217 | 24.000 | Cartão de crédito 24.000 em `off(-68)` | paga | total |
| ORC-221 | 9.500 | Pix 9.500 em `off(7)` | — | nada |
| ORC-222 | 18.000 | nenhum | — | sem |

Também em `ORC-201`, para a Tarefa 7 ter o que mostrar: `checklist: [{ nome: "Conta de luz recebida (exemplo)", ok: true, em: off(-12), por: "João", modelo: false }, { nome: "Fotos do telhado (exemplo)", ok: false, em: null, por: null, modelo: false }]`.

- [ ] **Step 1: Testes que falham**
  - `dividir(10000, 3)` = `[3333.34, 3333.33, 3333.33]`; `dividir(100, 1)` = `[100]`.
  - `addMeses("2027-01-31", 1)` = `"2027-02-28"` e `addMeses("2027-01-31", 2)` = `"2027-03-31"`.
  - Status dos cinco orçamentos como na tabela. `pgto(ORC-215)`: `pago` 32000, `saldo` 56000, `atrasadas` = `[{ n: 2, saldo: 6000, dias: 8 }]`.
  - Baixa de 6000 na parcela 2 do ORC-215 zera as atrasadas; estornar devolve o saldo, e a baixa continua guardada com `estorno.por === "João"`.
  - Cada linha da tabela de erros devolve o texto exato e deixa `JSON.stringify(d)` igual.
  - `alerts("comercial")` inclui o Condomínio Exemplo Jardim com `Parcela 2 do ORC-215 vencida há 8 dias`, severidade Alta, link `orcamento.html?id=ORC-215&tab=pag`. Arquivando o orçamento, o alerta some.
  - `resumoForma(ORC-214)` = `Pix 1x R$ 17.000,00 + Boleto 3x R$ 30.000,00` (normalizar o espaço que `toLocaleString` põe depois de `R$`).
- [ ] **Step 2:** Implementar. `salvarParcelas` renumera `n` por vencimento, mantém as baixas e registra "Forma de pagamento" (`resumoForma` antes → depois). Baixa e estorno registram "Pagamento da parcela N".
- [ ] **Step 3 — Check:** `node --test tests/mock/t06-pagamentos-regras.test.mjs` passa.

---

### Task 7: Checklist por tipo de orçamento

**Files:**
- Create: `mockup/assets/checklist.js`
- Modify: `mockup/orcamento.html`
- Test: `tests/mock/t07-checklist.test.mjs`

**Interfaces:**
- Produces: `V.CHECKLISTS = { "<setor>": { padrao: [], tipos: { "<tipo>": [] } } }`, com todos os setores e tipos de `V.SETORES`, listas **vazias** e um comentário explicando que basta preencher aqui
- Produces: `V.checklistModelo(setor, tipo) → string[]`: a lista do tipo, se não estiver vazia; senão a `padrao` do setor
- Produces: `V.sincronizarChecklist(d) → boolean` (mudou?). Garante `d.checklist`, com itens `{ nome, ok, em, por, modelo }`. Ao mudar setor ou tipo: entram os itens do modelo novo que faltam, saem os do modelo antigo **não marcados**; itens marcados e os adicionados à mão ficam.
- Produces em `orcamento.html`: `TABS_VALIDAS` com `"contatos"`, `"check"` e `"hist"`, usada na leitura de `?tab=` (a Tarefa 9 acrescenta `"pag"`)

- [ ] **Step 1: Testes que falham**
  - `ORC-201`: aba `Checklist (1/2)`; marcar o segundo item grava a data e "João" e muda para `(2/2)`; continua depois de recarregar.
  - Modelo vazio e sem itens (`ORC-204`): mostra "A checklist padrão para Energia Solar · Fotovoltaico rural ainda não foi definida. Você pode adicionar itens a este orçamento."
  - Adicionar item por texto funciona; vazio não adiciona.
  - Com `V.CHECKLISTS` preenchido pelo teste para dois tipos, trocar o tipo respeita as regras de `sincronizarChecklist`, inclusive manter um item marcado do tipo antigo.
  - Orçamento perdido: checkboxes desativadas.
- [ ] **Step 2:** Implementar com o visual de "Etapas" de `projeto.html` (classes `.etapa`, `.num`, `.n`, barra de progresso, campo "Adicionar item"). Aba `check` logo depois de Contatos; Contatos continua a aba inicial. `sincronizarChecklist` roda no `render` e só chama `V.save()` se mudou. Marcar registra `V.track(d.id, "Checklist: " + nome, …)`.
- [ ] **Step 3:** Passo do tutorial para a aba nova (chave sobe uma versão).
- [ ] **Step 4 — Check:** `node --test tests/mock/t07-checklist.test.mjs` passa.

---

### Task 8: Botão "Gerar Orçamento"

**Files:**
- Modify: `mockup/assets/app.js` (`dealForm`), `mockup/orcamentos.html`
- Test: `tests/mock/t08-gerar-orcamento.test.mjs`

**Interfaces:**
- Produces: `V.dealForm(null, null, after)`, o formulário com a escolha do prospect. Com `clientId` ou `d`, nada muda.

**O formulário, de cima para baixo:**
1. **Prospect:** `select[name=cli]`, prospects e clientes ativos em ordem alfabética, com o código; a primeira opção é `+ Novo prospect` (valor `__novo`). Abre em "— escolha —". Se a pessoa já é cliente, mostra o aviso "já é cliente" que existe hoje.
2. **Novo prospect** (só com `__novo`): `p_nome`, `p_pessoa`, `p_tel`, `p_cidade`, `p_origem` e o aviso de duplicado (`dupHtml`).
3. **Empreendimento:** o `select[name=local]` atual, refeito a cada troca de prospect, só com os locais dele, mais "+ Novo empreendimento" e "— a definir —". Para prospect novo, só as duas últimas.
4. **Orçamento:** os campos de hoje.

- [ ] **Step 1: Testes que falham**
  - O botão `#gerar`, "Gerar Orçamento", está no cabeçalho de `orcamentos.html`.
  - **Tudo existente:** Carlos (id 4) + `EMP-038` + título → abre `orcamento.html?id=ORC-225`; nenhum prospect ou local novo.
  - **Tudo novo:** "José <b>Exemplo</b>" + local novo → nascem `PSP-160`, `EMP-046` e `ORC-225`, ligados; o nome aparece como texto; o responsável do prospect é o do orçamento.
  - **Nada pela metade:** prospect novo + local novo + link `http://x` → toast "O link precisa começar com https://", e as quantidades de `clients`, `locais` e `deals` não mudam. O mesmo com o endereço do local novo em branco.
  - Trocar de Carlos para a Clínica (id 5) refaz os locais: aparece `EMP-039`, some `EMP-038`.
  - Salvar sem escolher prospect: toast "Escolha o prospect ou cadastre um novo."
  - "+ Orçamento" em `cliente.html?id=1` não mostra o campo Prospect.
- [ ] **Step 2:** Implementar. No envio: **validar tudo primeiro** (prospect, nome, endereço, link), depois criar prospect → local → orçamento, e um único `save()`. Extrair de `clientForm` uma função interna `criarProspect(data)` e usá-la nos dois lugares. Essa ordem também corrige o `dealForm` atual, que cria o local antes de conferir o link.
- [ ] **Step 3:** Passo do tutorial para `#gerar` em `orcamentos.html` (chave sobe uma versão).
- [ ] **Step 4 — Check:** `node --test tests/mock/t08-gerar-orcamento.test.mjs` passa.

---

### Task 9: Pagamentos — aba do orçamento e resumo no projeto

**Files:**
- Create: `mockup/assets/pagamentos.js`
- Modify: `mockup/orcamento.html`, `mockup/projeto.html`
- Test: `tests/mock/t09-pagamentos-telas.test.mjs`

**Interfaces:**
- Consumes: tudo o que a Tarefa 6 produz; `TABS_VALIDAS` da Tarefa 7
- Produces: `V.parcelasForm(d, after)`, `V.baixaForm(d, n, after)`, `V.pgtoHtml(d) → html`, `V.bindPgto(root, d, after)`

**Aba Pagamento** (`tab=pag`, depois de Checklist; ordem final: Contatos · Checklist · Pagamento · Evolução):

```
PAGO PARCIALMENTE  1 VENCIDA               [Editar forma de pagamento]
R$ 32.000,00 de R$ 88.000,00  ▓▓▓▓▓░░░░░░░  faltam R$ 56.000,00
Nº  Forma   Vencimento            Valor       Pago        Situação
1   Pix     02 nov                28.000,00   28.000,00   Paga
2   Boleto  02 dez · há 8 dias    10.000,00    4.000,00   Vencida       [Registrar pagamento]
        └ 03 dez · R$ 4.000,00 · Boleto · Andrey   [Estornar]
3   Boleto  02 jan                10.000,00    —          A vencer      [Registrar pagamento]
```

Situação da parcela: Paga, Paga em parte, Vencida ou A vencer (Vencida ganha de Paga em parte).

**Formulário "Forma de pagamento":** uma linha para adicionar (forma, valor total, "em quantas vezes", primeiro vencimento → **Adicionar**) gera N parcelas mensais com `V.dividir` e `V.addMeses`. O valor já vem com o que falta distribuir. Abaixo, a lista editável (forma, valor, vencimento, remover) e o rodapé vivo `Soma R$ X de R$ Y · faltam R$ Z`. Parcela com pagamento não mostra "remover".

- [ ] **Step 1: Testes que falham**
  - **Combinado:** no `ORC-222` (18.000), adicionar Pix 3.000 em 1x e Boleto 15.000 em 5x → 6 parcelas; a aba mostra "Nada pago"; os dados do orçamento mostram `Pix 1x R$ 3.000,00 + Boleto 5x R$ 15.000,00`.
  - Salvar com soma errada mostra o erro da Tarefa 6 e mantém o formulário aberto.
  - **Nada → parcial → total:** no `ORC-221`, pagar 4.000 → "Pago parcialmente", faltam 5.500; pagar 5.500 → "Pago", sem botão de registrar. Estornar a última → volta a "Pago parcialmente".
  - **Plano que não bate:** com `ORC-214` e `valor` mudado para 50.000, aparece "As parcelas somam R$ 47.000,00 e o orçamento é R$ 50.000,00. Ajuste a forma de pagamento.", e as parcelas continuam iguais.
  - Orçamento em andamento com valor (`ORC-201`): dá para combinar a forma, não aparece "Registrar pagamento". Com valor 0: "Informe o valor do orçamento antes de combinar o pagamento."
  - Perdido ou congelado: só leitura.
  - Ganhar um orçamento abre a aba Pagamento.
  - `projeto.html?id=OBR-098-PRO-02` mostra a etiqueta e `R$ 32.000,00 de R$ 88.000,00`, com link para a aba. Projeto sem orçamento mostra "—".
- [ ] **Step 2:** Implementar. Em `baixaForm`: valor já preenchido com o saldo da parcela, data de hoje, forma da parcela. O estorno pede confirmação num `V.modal`.
- [ ] **Step 3:** Em `orcamento.html`, incluir `pagamentos.js`, acrescentar `"pag"` a `TABS_VALIDAS`, a linha "Forma de pagamento" nos dados e um passo do tutorial (chave sobe uma versão).
- [ ] **Step 4 — Check:** `node --test tests/mock/t09-pagamentos-telas.test.mjs` passa.

---

### Task 10: Metas financeiras ligadas aos pagamentos

**Files:**
- Modify: `mockup/assets/metas.js`, `mockup/assets/app.js` (só `seedMetas`), `mockup/assets/style.css`, `mockup/metas.html`, `mockup/index.html` (só textos)
- Test: `tests/mock/t10-metas-financeiras.test.mjs`

**Interfaces:**
- Consumes: `V.recebimentos()`, `V.aReceber()`, `V.pgto(d)`
- Produces: `GRUPOS = ["Prospecção", "Funil", "Fechamento", "Financeiro", "Pós-venda"]`
- Produces: `IND.valorRecebido = { nome: "Valor recebido", grupo: "Financeiro", rs: true, credito: "Responsável pelo orçamento", filtros: ["setor", "origem"], como: "Soma dos pagamentos registrados no período, pela data em que o dinheiro entrou. Pagamento estornado não conta." }`
- Produces: `progresso(m)` devolve também `previsto` (número, ou `null` nos outros indicadores): saldo das parcelas com vencimento dentro do período e, no período atual, também o das já vencidas, com os mesmos filtros da meta

- [ ] **Step 1: Testes que falham**
  - Com uma meta de `valorRecebido` da empresa para o mês atual, registrar hoje 4.000 no `ORC-221` soma exatamente 4.000 ao realizado; estornar devolve o valor de antes.
  - Na meta do João a baixa do `ORC-221` conta; na do Andrey, não. Com o filtro Energia Solar, não conta (o orçamento é de Elétrica).
  - `previsto` do mês atual inclui os 6.000 vencidos do `ORC-215`; o de um mês futuro não inclui.
  - Registrar um pagamento de parcela vencida sobe `feito` e desce `previsto` no mesmo valor.
  - "O que contou" lista `ORC-221/P1 · Pix · …`, com link para `&tab=pag`.
  - A linha de "Valor fechado" mostra `já recebido R$ X`, igual à soma de `V.pgto(d).pago` dos orçamentos que contaram.
  - `metas.html` e `index.html` abrem sem erro e mostram a meta nova.
- [ ] **Step 2:** Implementar. Na linha da meta: texto `previsto até o fim do período: R$ X` e um trecho da barra em tom mais claro (`.meta .mb b`, `var(--barfill)` com opacidade .35), depois do realizado e limitado a 100%. O ritmo continua olhando só o realizado. Em período encerrado, sem previsto.
- [ ] **Step 3:** Em `seedMetas`, `M("valorRecebido", "empresa", p, 60000)` nos três meses. Tutoriais de `metas.html` e do painel explicam realizado × previsto (chaves sobem uma versão).
- [ ] **Step 4 — Check:** `node --test tests/mock/t10-metas-financeiras.test.mjs` passa.

---

### Task 11: Lista de Ganhos com o pagamento

**Files:**
- Modify: `mockup/orcamentos.html`
- Test: `tests/mock/t11-ganhos-pagamento.test.mjs`

**Interfaces:**
- Consumes: `V.pgto`, `V.pgtoTag`, `V.money2`

- [ ] **Step 1: Testes que falham** (com os dados de exemplo)
  - `?ver=ganha`: faixa `#g-resumo` com Fechado `R$ 186.500,00`, Recebido `R$ 73.000,00`, A receber `R$ 113.500,00`, Vencido `R$ 6.000,00`.
  - Filtro `#f-pag` = "Pago parcialmente" → `ORC-214` e `ORC-215`, e a faixa soma só os dois. "Com parcela vencida" → só `ORC-215`. "Sem forma de pagamento" → só `ORC-222`.
  - `?ver=ganha&pag=atrasado` abre já filtrado.
  - Em "Em andamento", `#f-pag` e `#g-resumo` não existem, e o filtro de pagamento não esconde cartões.
- [ ] **Step 2:** Colunas novas depois de Valor: **Pago** (`money2`) e **Pagamento** (`pgtoTag`). Opções de `#f-pag`: Todos, Sem forma de pagamento (`sem`), Nada pago (`nada`), Pago parcialmente (`parcial`), Pago (`total`), Com parcela vencida (`atrasado`). "limpar filtros" limpa este também.
- [ ] **Step 3:** Atualizar o passo "Em andamento e ganhos" do tutorial (chave sobe uma versão).
- [ ] **Step 4 — Check:** `node --test tests/mock/t11-ganhos-pagamento.test.mjs` passa.

---

### Task 12: Documentos

**Files:**
- Modify: `mockup/LEIA-ME.md`, `mockup/GLOSSARIO.md`, `docs/system-design.md`

- [ ] **Step 1: `GLOSSARIO.md`.** Menu do comercial (D9); Situação do projeto com as quatro opções, contrato como etapa 1 e cancelado = arquivado (D1, D2); "aba Alterações" → "aba Evolução" no verbete Orçamento; verbetes novos: **Forma de pagamento**, **Parcela**, **Baixa**, **Estorno**, **Checklist do orçamento**, **Observações do projeto**; em Indicadores de meta, o grupo Financeiro com Valor recebido e a diferença entre fechado, recebido e previsto.
- [ ] **Step 2: `LEIA-ME.md`.** Tabela das duas áreas; em "O que dá para experimentar": gerar orçamento com tudo novo, combinar Pix + boleto, pagar em parte (`ORC-221`), ver a meta "Valor recebido" subir; em "Ainda em aberto": as checklists de cada tipo.
- [ ] **Step 3: `system-design.md`.** Nota `v0.14 (2026-12-10)` no topo, em inglês como as demais; ajustar a linha de situação do projeto (§ das listas), F5, F6 (parcelas pertencem ao **orçamento**, código `ORC-203/P3`), a linha da parcela na tabela de códigos, o alerta "Parcela vencida" (Comercial) e o campo `situacao` do modelo.
- [ ] **Step 4 — Check:** `grep -nE "Aguardando contrato|aba \*?Alterações|OBR-113-PRO-01/P3" mockup/GLOSSARIO.md mockup/LEIA-ME.md docs/system-design.md` só devolve linhas do histórico de versões, e `npm run test:mock` passa.

---

### Task 13: Verificação final (orquestrador)

- [ ] **Step 1:** `npm run test:mock` completo → 0 falhas.
- [ ] **Step 2:** Percorrer no navegador, com dados zerados: Gerar Orçamento com tudo novo → combinar Pix + boleto em 3x → enviar → ganhar → registrar pagamento → ver a meta subir no painel → abrir o projeto, assinar o contrato, agendar e anotar uma observação.
- [ ] **Step 3:** Capturas de `index`, `orcamentos` (as duas visões), `orcamento` (aba Pagamento), `cliente` e `projeto` em 1280 px e 375 px, temas claro e escuro. Conferir destaque do Painel e da aba Orçamentos, contraste e ausência de rolagem lateral da página.
- [ ] **Step 4:** Marcar cada linha da tabela Requisitos como atendida ou pendente.
- [ ] **Step 5:** Mostrar ao dono e pedir autorização **antes** de juntar em `main` ou dar `push`: isso publica no GitHub Pages.
