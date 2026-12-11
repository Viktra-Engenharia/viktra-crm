import { test } from "node:test";
import assert from "node:assert/strict";
import { abrir } from "./helpers.mjs";

const M = {
  resp: "Escolha o responsável.",
  temp: "Escolha a temperatura: Quente, Morno ou Frio.",
  acao: "Escreva a próxima ação.",
  prox: "Informe o prazo da próxima ação.",
  passado: "O prazo da próxima ação não pode ser antes de hoje.",
  inativo: "O responsável precisa ser uma pessoa ativa da equipe.",
  conversa: "Escreva o que foi conversado.",
};
const confirmar = p => p.locator(".modal .foot .btn:not(.ghost)").click();
const toast = (p, txt) => p.locator(".toast").filter({ hasText: txt }).first().waitFor({ timeout: 3000 });
const limpaToasts = p => p.evaluate(() => document.querySelectorAll(".toast").forEach(t => t.remove()));
/* envia o formulário esperando recusa: mensagem na tela, modal aberto e o campo certo com foco */
async function recusa(p, msg, campo) {
  await limpaToasts(p);
  await confirmar(p);
  await toast(p, msg);
  assert.equal(await p.locator(".modal").count(), 1, "modal continua aberto: " + msg);
  assert.equal(await p.evaluate(() => document.activeElement && document.activeElement.name), campo, "foco em " + campo);
}
const hist = (p, id) => p.evaluate(id => V.db.hist.filter(h => h.ref === id).map(h => ({ label: h.label, from: h.from, to: h.to, who: h.who, at: h.at })), id);
const conta = p => p.evaluate(() => ({ c: V.db.clients.length, l: V.db.locais.length, d: V.db.deals.length, i: V.db.interactions.length, seq: JSON.stringify(V.db.seq) }));
const menuEditar = async p => { await p.locator("#acts details.more summary").click(); await p.locator("#ed").click(); };

test("01.03.1 V.validarAtivo: ordem resp, temp, acao, prox; só espaços é vazio; pessoa ativa; futuro", async () => {
  const t = await abrir("hoje.html");
  try {
    const r = await t.page.evaluate(() => {
      const v = V.validarAtivo, hoje = V.off(0), ok = { resp: "João", temp: "Quente", acao: "Ligar", prox: hoje };
      return {
        tudo: v({ resp: "", temp: "", acao: "", prox: "" }),
        resp: v({ resp: "   ", temp: "Quente", acao: "Ligar", prox: hoje }),
        inativo: v({ ...ok, resp: "Fulano de Fora" }),
        temp: v({ ...ok, temp: "" }), tempRuim: v({ ...ok, temp: "Morninho" }),
        acao: v({ ...ok, acao: "   " }), prox: v({ ...ok, prox: " " }),
        bom: v(ok),
        ontemSemFuturo: v({ ...ok, prox: V.off(-1) }), ontemComFuturo: v({ ...ok, prox: V.off(-1) }, { futuro: true }),
        hojeComFuturo: v(ok, { futuro: true }), amanha: v({ ...ok, prox: V.off(1) }, { futuro: true }),
      };
    });
    assert.deepEqual(r.tudo, { ok: false, erro: M.resp, campo: "resp" });
    assert.deepEqual(r.resp, { ok: false, erro: M.resp, campo: "resp" });
    assert.deepEqual(r.inativo, { ok: false, erro: M.inativo, campo: "resp" });
    assert.deepEqual(r.temp, { ok: false, erro: M.temp, campo: "temp" });
    assert.deepEqual(r.tempRuim, { ok: false, erro: M.temp, campo: "temp" });
    assert.deepEqual(r.acao, { ok: false, erro: M.acao, campo: "acao" });
    assert.deepEqual(r.prox, { ok: false, erro: M.prox, campo: "prox" });
    assert.equal(r.bom.ok, true);
    assert.equal(r.ontemSemFuturo.ok, true);
    assert.deepEqual(r.ontemComFuturo, { ok: false, erro: M.passado, campo: "prox" });
    assert.equal(r.hojeComFuturo.ok, true); assert.equal(r.amanha.ok, true);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("01.02.1 novo orçamento começa sem temperatura e sem ação (Novo orçamento e Gerar orçamento)", async () => {
  const t = await abrir("cliente.html?id=4");
  const p = t.page;
  try {
    await p.locator("#nd").click();
    assert.equal(await p.locator(".modal select[name=temp]").inputValue(), "");
    assert.equal((await p.locator(".modal select[name=temp] option:checked").textContent()).trim(), "— escolha —");
    assert.deepEqual(await p.locator(".modal select[name=temp] option").allTextContents(), ["— escolha —", "Quente", "Morno", "Frio"]);
    assert.equal(await p.locator(".modal input[name=acao]").inputValue(), "");
    assert.match(await p.locator(".modal label", { hasText: "Prazo da próxima ação" }).first().textContent(), /Prazo da próxima ação/);
    assert.equal(await p.locator(".modal label", { hasText: "Próximo contato" }).count(), 0);
    assert.equal(await p.locator(".modal textarea[name=estrategia]").count(), 1);
    await t.ir("orcamentos.html");
    await p.locator("#gerar").click();
    assert.equal(await p.locator(".modal select[name=temp]").inputValue(), "");
    assert.equal(await p.locator(".modal input[name=acao]").inputValue(), "");
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("01.03.1 criar: cada campo faltando recusa com mensagem e foco; prazo vencido e estratégia são aceitos (01.03.3, 01.02.3)", async () => {
  const t = await abrir("cliente.html?id=4");
  const p = t.page;
  try {
    const antes = await conta(p);
    await p.locator("#nd").click();
    await p.fill(".modal input[name=titulo]", "Solar Exemplo A");
    await recusa(p, M.temp, "temp");
    await p.selectOption(".modal select[name=temp]", "Morno");
    await recusa(p, M.acao, "acao");
    await p.fill(".modal input[name=acao]", "   ");
    await recusa(p, M.acao, "acao");
    await p.fill(".modal input[name=acao]", "Ligar <b>hoje</b>");
    await p.fill(".modal input[name=prox]", "");
    await recusa(p, M.prox, "prox");
    assert.deepEqual(await conta(p), antes, "nenhum código gasto nas recusas");
    const ontem = await p.evaluate(() => V.off(-1));
    await p.fill(".modal input[name=prox]", ontem);
    await p.fill(".modal textarea[name=estrategia]", "  Mostrar a economia na conta  ");
    await confirmar(p);
    await p.waitForURL(/orcamento\.html\?id=ORC-225/);
    const d = await p.evaluate(() => { const d = V.deal("ORC-225"); return { temp: d.temp, acao: d.acao, prox: d.prox, estrategia: d.estrategia, status: d.status }; });
    assert.deepEqual(d, { temp: "Morno", acao: "Ligar <b>hoje</b>", prox: ontem, estrategia: "Mostrar a economia na conta", status: "aberta" });
    const q = p.locator("#o-acao");
    assert.match(await q.textContent(), /Ligar <b>hoje<\/b>/);
    assert.equal(await q.locator("b").count(), 0, "texto com <b> aparece literal");
    assert.match(await q.textContent(), /atrasado há 1 dia/i);
    assert.match(await q.textContent(), /Mostrar a economia na conta/);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("01.03.1 Gerar orçamento: prospect e local novos só nascem depois da validação", async () => {
  const t = await abrir("orcamentos.html");
  const p = t.page;
  try {
    const antes = await conta(p);
    await p.locator("#gerar").click();
    await p.selectOption(".modal select[name=cli]", "__novo");
    await p.fill(".modal input[name=p_nome]", "Prospect Exemplo Novo");
    await p.selectOption(".modal select[name=local]", "__novo");
    await p.fill(".modal input[name=l_end]", "Rua Exemplo, 9");
    await p.fill(".modal input[name=titulo]", "Solar Exemplo B");
    await recusa(p, M.temp, "temp");
    await p.selectOption(".modal select[name=temp]", "Quente");
    await recusa(p, M.acao, "acao");
    await p.fill(".modal input[name=acao]", "Enviar a proposta");
    await p.fill(".modal input[name=prox]", "");
    await recusa(p, M.prox, "prox");
    assert.deepEqual(await conta(p), antes);
    await p.fill(".modal input[name=prox]", await p.evaluate(() => V.off(3)));
    await confirmar(p);
    await p.waitForURL(/orcamento\.html\?id=ORC-225/);
    const depois = await conta(p);
    assert.equal(depois.c, antes.c + 1); assert.equal(depois.l, antes.l + 1); assert.equal(depois.d, antes.d + 1);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("01.03.1 editar orçamento em andamento exige ação e prazo; aceita prazo vencido (01.03.3); etapa e prioridade não mexem na temperatura (01.02.2)", async () => {
  const t = await abrir("orcamento.html?id=ORC-201");
  const p = t.page;
  try {
    await menuEditar(p);
    assert.equal(await p.locator(".modal input[name=acao]").inputValue(), "Ligar para combinar a condição de pagamento");
    await p.fill(".modal input[name=acao]", "  ");
    await recusa(p, M.acao, "acao");
    await p.fill(".modal input[name=acao]", "Revisar a proposta com o cliente");
    await p.fill(".modal input[name=prox]", "");
    await recusa(p, M.prox, "prox");
    const velho = await p.evaluate(() => V.off(-5));
    await p.fill(".modal input[name=prox]", velho);
    await p.selectOption(".modal select[name=stage]", "Negociação");
    await p.selectOption(".modal select[name=prio]", "Baixa");
    await confirmar(p);
    await p.locator(".modal").waitFor({ state: "detached" });
    const d = await p.evaluate(() => { const d = V.deal("ORC-201"); return { temp: d.temp, stage: d.stage, prio: d.prio, acao: d.acao, prox: d.prox }; });
    assert.deepEqual(d, { temp: "Quente", stage: "Negociação", prio: "Baixa", acao: "Revisar a proposta com o cliente", prox: velho });
    assert.match(await p.locator("#o-acao").textContent(), /atrasado há 5 dias/i);
    const h = await hist(p, "ORC-201");
    assert.ok(h.some(x => x.label === "Próxima ação" && x.from === "Ligar para combinar a condição de pagamento" && x.to === "Revisar a proposta com o cliente" && x.who === "João"));
    assert.ok(!h.some(x => x.label === "Temperatura"));
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("01.02.2 arrastar o cartão de etapa não muda a temperatura", async () => {
  const t = await abrir("orcamentos.html");
  const p = t.page;
  try {
    await p.setViewportSize({ width: 1280, height: 2000 });
    await p.dragAndDrop('.dcard[data-id="ORC-201"]', '.col[data-stage="Negociação"]');
    await toast(p, "ORC-201 movido");
    const d = await p.evaluate(() => { const d = V.deal("ORC-201"); return [d.stage, d.temp]; });
    assert.deepEqual(d, ["Negociação", "Quente"]);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("01.03.5 editar orçamento ganho, perdido ou congelado não exige ação nem prazo, mas salva a estratégia", async () => {
  const t = await abrir("orcamento.html?id=ORC-214");
  const p = t.page;
  try {
    for (const id of ["ORC-214", "ORC-216", "ORC-212"]) {
      await t.ir("orcamento.html?id=" + id);
      await menuEditar(p);
      assert.equal(await p.locator(".modal input[name=acao]").count(), 0, id + " sem campo de ação");
      assert.equal(await p.locator(".modal input[name=prox]").count(), 0, id + " sem campo de prazo");
      await p.fill(".modal textarea[name=estrategia]", "Lição aprendida " + id);
      await confirmar(p);
      await p.locator(".modal").waitFor({ state: "detached" });
      const d = await p.evaluate(id => { const d = V.deal(id); return [d.estrategia, d.acao || null, d.prox || null]; }, id);
      assert.deepEqual(d, ["Lição aprendida " + id, null, null]);
      assert.match(await p.locator("#o-acao").textContent(), new RegExp("Lição aprendida " + id));
    }
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("01.02.4 e 01.02.3 Editar estratégia: temperatura e estratégia mudam, ficam em Evolução com valor anterior, pessoa e data", async () => {
  const t = await abrir("orcamento.html?id=ORC-202");
  const p = t.page;
  try {
    assert.match(await p.locator("#o-acao").textContent(), /Ainda não definida/);
    await p.locator("#est").click();
    assert.equal(await p.locator(".modal select[name=temp]").inputValue(), "Morno");
    await p.selectOption(".modal select[name=temp]", "Quente");
    await p.fill(".modal textarea[name=estrategia]", "  Mostrar a <b>economia</b> mensal  ");
    await confirmar(p);
    await p.locator(".modal").waitFor({ state: "detached" });
    const d = await p.evaluate(() => { const d = V.deal("ORC-202"); return [d.temp, d.estrategia]; });
    assert.deepEqual(d, ["Quente", "Mostrar a <b>economia</b> mensal"]);
    const q = p.locator("#o-acao");
    assert.match(await q.textContent(), /Mostrar a <b>economia<\/b> mensal/);
    assert.equal(await q.locator("b").count(), 0);
    const h = await hist(p, "ORC-202"), hoje = await p.evaluate(() => V.off(0));
    const tp = h.find(x => x.label === "Temperatura"), es = h.find(x => x.label === "Estratégia de fechamento");
    assert.deepEqual([tp.from, tp.to, tp.who, tp.at.slice(0, 10)], ["Morno", "Quente", "João", hoje]);
    assert.deepEqual([es.from, es.to, es.who, es.at.slice(0, 10)], ["—", "Mostrar a <b>economia</b> mensal", "João", hoje]);
    await p.click('[data-tab="hist"]');
    const tab = await p.locator(".card table").last().textContent();
    assert.match(tab, /Temperatura/); assert.match(tab, /Morno/); assert.match(tab, /Estratégia de fechamento/);
    /* sem alteração: nada é registrado */
    const n = (await hist(p, "ORC-202")).length;
    await p.locator("#est").click(); await confirmar(p); await p.locator(".modal").waitFor({ state: "detached" });
    assert.equal((await hist(p, "ORC-202")).length, n);
    /* temperatura inválida (dado antigo): recusa e não grava */
    await p.evaluate(() => { V.deal("ORC-202").temp = ""; V.save(); });
    await p.locator("#est").click();
    assert.equal(await p.locator(".modal select[name=temp]").inputValue(), "");
    await recusa(p, M.temp, "temp");
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("01.02.6 a estratégia é lida na página do orçamento sem abrir formulário", async () => {
  const t = await abrir("orcamento.html?id=ORC-201");
  const p = t.page;
  try {
    assert.equal(await p.locator(".modal").count(), 0);
    const q = (await p.locator("#o-acao").textContent());
    assert.match(q, /Cliente aprovou a solução técnica e espera condição de pagamento/);
    assert.match(q, /Estratégia de fechamento/); assert.match(q, /Próxima ação/); assert.match(q, /Temperatura/); assert.match(q, /Quente/);
    assert.match(q, /atrasado há 2 dias/i);
    await t.ir("orcamento.html?id=ORC-205");
    assert.match(await p.locator("#o-acao").textContent(), /Ainda não definida/);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("01.03.2 registrar contato: ação e prazo obrigatórios, prazo de hoje em diante, texto sem só espaços; muda e fica no histórico", async () => {
  const t = await abrir("orcamento.html?id=ORC-201");
  const p = t.page;
  try {
    const antes = await conta(p);
    const velhoProx = await p.evaluate(() => V.deal("ORC-201").prox);
    await p.locator("#ct").click();
    assert.equal(await p.locator(".modal input[name=acao]").inputValue(), "");
    assert.equal(await p.locator(".modal input[name=prox]").inputValue(), await p.evaluate(() => V.off(7)));
    await p.fill(".modal textarea[name=text]", "   ");
    await recusa(p, M.conversa, "text");
    await p.fill(".modal textarea[name=text]", "Falei com o cliente <i>agora</i>");
    await recusa(p, M.acao, "acao");
    await p.fill(".modal input[name=acao]", "  ");
    await recusa(p, M.acao, "acao");
    await p.fill(".modal input[name=acao]", "Enviar o contrato");
    await p.fill(".modal input[name=prox]", "");
    await recusa(p, M.prox, "prox");
    await p.fill(".modal input[name=prox]", await p.evaluate(() => V.off(-1)));
    await recusa(p, M.passado, "prox");
    assert.deepEqual(await conta(p), antes, "nenhuma interação criada nas recusas");
    assert.equal(await p.evaluate(() => V.deal("ORC-201").prox), velhoProx);
    const hoje = await p.evaluate(() => V.off(0));
    await p.fill(".modal input[name=prox]", hoje);
    await confirmar(p);
    await p.locator(".modal").waitFor({ state: "detached" });
    const r = await p.evaluate(() => { const d = V.deal("ORC-201"); return { acao: d.acao, prox: d.prox, n: V.db.interactions.length, ult: V.db.interactions[V.db.interactions.length - 1].text }; });
    assert.deepEqual(r, { acao: "Enviar o contrato", prox: hoje, n: antes.i + 1, ult: "Falei com o cliente <i>agora</i>" });
    assert.equal(await p.locator(".tl i").count(), 0, "texto com <i> aparece literal");
    const h = await hist(p, "ORC-201");
    const fmt = s => p.evaluate(s => V.fmtDate(s), s);
    const a = h.find(x => x.label === "Próxima ação"), z = h.find(x => x.label === "Prazo da próxima ação");
    assert.deepEqual([a.from, a.to, a.who], ["Ligar para combinar a condição de pagamento", "Enviar o contrato", "João"]);
    assert.deepEqual([z.from, z.to, z.who], [await fmt(velhoProx), await fmt(hoje), "João"]);
    assert.match(await p.locator("#o-acao").textContent(), /Enviar o contrato/);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("01.03.1 reabrir: formulário com responsável, temperatura, ação e prazo; cada campo faltando recusa", async () => {
  const t = await abrir("orcamento.html?id=ORC-212");
  const p = t.page;
  try {
    const ant = await p.evaluate(() => { const d = V.deal("ORC-212"); d.resp = "Fulano de Fora"; d.temp = ""; V.save(); return { retomar: d.retomar, motivo: d.motivo }; });
    await t.ir("orcamento.html?id=ORC-212");
    await p.locator("#reo").click();
    assert.equal(await p.locator(".modal select[name=resp]").inputValue(), "");
    assert.equal(await p.locator(".modal select[name=temp]").inputValue(), "");
    assert.equal(await p.locator(".modal input[name=acao]").inputValue(), "");
    assert.equal(await p.locator(".modal input[name=prox]").inputValue(), "");
    await recusa(p, M.resp, "resp");
    await p.selectOption(".modal select[name=resp]", "Jessica");
    await recusa(p, M.temp, "temp");
    await p.selectOption(".modal select[name=temp]", "Frio");
    await recusa(p, M.acao, "acao");
    await p.fill(".modal input[name=acao]", "Retomar a conversa após a colheita");
    await recusa(p, M.prox, "prox");
    await p.fill(".modal input[name=prox]", await p.evaluate(() => V.off(-1)));
    await recusa(p, M.passado, "prox");
    assert.equal(await p.evaluate(() => V.deal("ORC-212").status), "congelada", "continua congelado nas recusas");
    const amanha = await p.evaluate(() => V.off(1));
    await p.fill(".modal input[name=prox]", amanha);
    await confirmar(p);
    await p.locator(".modal").waitFor({ state: "detached" });
    const d = await p.evaluate(() => { const d = V.deal("ORC-212"); return { status: d.status, resp: d.resp, temp: d.temp, acao: d.acao, prox: d.prox, fechado: d.fechado, retomar: d.retomar, motivo: d.motivo }; });
    assert.deepEqual(d, { status: "aberta", resp: "Jessica", temp: "Frio", acao: "Retomar a conversa após a colheita", prox: amanha, fechado: undefined, retomar: ant.retomar, motivo: ant.motivo });
    const h = await hist(p, "ORC-212");
    assert.ok(h.some(x => x.label === "Status" && x.to === "em andamento" && x.who === "João"));
    assert.ok(h.some(x => x.label === "Próxima ação" && x.from === "—" && x.to === "Retomar a conversa após a colheita"));
    assert.ok(h.some(x => x.label === "Temperatura" && x.from === "—" && x.to === "Frio"));
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("01.03.1 reabrir pela lista de Leads também abre o formulário, já preenchido quando há dados", async () => {
  const t = await abrir("leads.html?aba=perdidos");
  const p = t.page;
  try {
    const id = await p.evaluate(() => { const d = V.deal("ORC-224"); d.acao = "Tentar outra linha de crédito"; d.prox = V.off(5); V.save(); return d.id; });
    await t.ir("leads.html?aba=perdidos");
    await p.locator(`[data-reo="${id}"]`).click();
    assert.equal(await p.locator(".modal input[name=acao]").inputValue(), "Tentar outra linha de crédito");
    assert.equal(await p.locator(".modal input[name=prox]").inputValue(), await p.evaluate(() => V.off(5)));
    assert.equal(await p.locator(".modal select[name=temp]").inputValue(), "Frio");
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("01.03.5 congelar, perder e ganhar limpam ação e prazo; arquivado não gera aviso de retorno", async () => {
  const t = await abrir("orcamento.html?id=ORC-203");
  const p = t.page;
  try {
    /* congelar ORC-203 */
    await p.locator("#acts details.more summary").click(); await p.locator("#frz").click(); await confirmar(p);
    await p.locator(".modal").waitFor({ state: "detached" });
    /* perder ORC-202 */
    await t.ir("orcamento.html?id=ORC-202");
    await p.locator("#lose").click(); await p.selectOption(".modal select[name=mot]", "Preço"); await confirmar(p);
    await p.locator(".modal").waitFor({ state: "detached" });
    /* ganhar ORC-219 */
    await t.ir("orcamento.html?id=ORC-219");
    await p.locator("#win").click(); await confirmar(p);
    await toast(p, "Ganho!");
    const r = await p.evaluate(() => ["ORC-203", "ORC-202", "ORC-219"].map(id => { const d = V.deal(id); return [d.status, d.acao || null, d.prox || null, V.incompleto(d)]; }));
    assert.deepEqual(r, [["congelada", null, null, false], ["perdida", null, null, false], ["ganha", null, null, false]]);
    /* arquivar: ORC-207 (incompleto) e ORC-201 saem de Hoje e deixam de ser incompletos */
    await p.evaluate(() => { V.deal("ORC-207").arq = { em: V.off(0), por: "João", mot: "teste" }; V.deal("ORC-201").arq = { em: V.off(0), por: "João", mot: "teste" }; V.save(); });
    assert.equal(await p.evaluate(() => [V.incompleto(V.deal("ORC-207")), V.incompleto(V.deal("ORC-201"))].join()), "false,false");
    await t.ir("hoje.html");
    const txt = await p.locator("#h-contatos").textContent();
    assert.ok(!txt.includes("ORC-207") && !txt.includes("ORC-201"));
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("01.03.6 orçamento antigo incompleto (ORC-207) abre normalmente, mostra a etiqueta nas telas e é completado ao editar; arrastar não bloqueia", async () => {
  const t = await abrir("orcamento.html?id=ORC-207");
  const p = t.page;
  try {
    assert.equal(await p.evaluate(() => V.incompleto(V.deal("ORC-207"))), true);
    assert.match(await p.locator("#o-acao").textContent(), /sem próxima ação/i);
    assert.equal(await p.evaluate(() => V.incompleto(V.deal("ORC-201"))), false);
    /* quadro: etiqueta no cartão e arrastar sem bloqueio */
    await t.ir("orcamentos.html");
    await p.setViewportSize({ width: 1280, height: 2000 });
    assert.match(await p.locator('.dcard[data-id="ORC-207"]').textContent(), /sem próxima ação/i);
    assert.match(await p.locator('.dcard[data-id="ORC-201"]').textContent(), /Ligar para combinar a condição de pagamento/);
    await p.dragAndDrop('.dcard[data-id="ORC-207"]', '.col[data-stage="Contato feito"]');
    await toast(p, "ORC-207 movido");
    assert.equal(await p.evaluate(() => V.deal("ORC-207").stage), "Contato feito");
    /* editar exige completar */
    await t.ir("orcamento.html?id=ORC-207");
    await menuEditar(p);
    await recusa(p, M.acao, "acao");
    await p.fill(".modal input[name=acao]", "Pedir a conta de luz");
    await confirmar(p);
    await p.locator(".modal").waitFor({ state: "detached" });
    assert.equal(await p.evaluate(() => V.incompleto(V.deal("ORC-207"))), false);
    assert.doesNotMatch(await p.locator("#o-acao").textContent(), /sem próxima ação/i);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("01.03.6 Hoje mostra o orçamento incompleto com a etiqueta", async () => {
  const t = await abrir("hoje.html", { usuario: "jessica" });
  try {
    const row = t.page.locator("#h-contatos .row", { hasText: "ORC-207" });
    assert.match(await row.textContent(), /sem próxima ação/i);
    assert.match(await row.textContent(), /Jessica/);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("01.03.4 Hoje mostra a próxima ação escrita, os dias de atraso e o responsável", async () => {
  const t = await abrir("hoje.html");
  const p = t.page;
  try {
    const row = p.locator("#h-contatos .row", { hasText: "ORC-201" });
    const txt = await row.textContent();
    assert.match(txt, /Ligar para combinar a condição de pagamento/);
    assert.match(txt, /Atrasado há 2 dias/);
    assert.match(txt, /João/);
    /* texto com HTML aparece literal */
    await p.evaluate(() => { V.deal("ORC-201").acao = "Ligar <b>já</b>"; V.save(); });
    await t.ir("hoje.html");
    const r2 = p.locator("#h-contatos .row", { hasText: "ORC-201" });
    assert.match(await r2.textContent(), /Ligar <b>já<\/b>/);
    assert.equal(await r2.locator("b").count(), 0);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("01.03.5 dados de exemplo: ação em todo orçamento aberto menos ORC-207; estratégia em ORC-201 e ORC-203", async () => {
  const t = await abrir("hoje.html");
  try {
    const r = await t.page.evaluate(() => ({
      semAcao: V.db.deals.filter(d => d.status === "aberta" && !d.acao).map(d => d.id),
      estr: V.db.deals.filter(d => d.estrategia).map(d => d.id),
      fechados: V.db.deals.filter(d => d.status !== "aberta" && d.acao).map(d => d.id),
    }));
    assert.deepEqual(r, { semAcao: ["ORC-207"], estr: ["ORC-201", "ORC-203"], fechados: [] });
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

for (const url of ["hoje.html", "orcamento.html?id=ORC-201"]) test("01.03.4 em 375 px a página não rola para o lado: " + url, async () => {
  const t = await abrir(url, { largura: 375 });
  try {
    assert.ok(await t.page.evaluate(() => document.documentElement.scrollWidth <= 375), "scrollWidth > 375");
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});
