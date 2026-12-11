import { test } from "node:test";
import assert from "node:assert/strict";
import { abrir } from "./helpers.mjs";

/* escreve no localStorage de outra aba do mesmo contexto (dispara `storage` na primeira) */
async function outraAba(t, fn) {
  const b = await t.page.context().newPage();
  await b.goto(t.page.url()); await b.waitForLoadState("load");
  const r = await b.evaluate(fn);
  await b.close();
  return r;
}

test("1a. storage: objetos de deals, clients, locais e projetos mantêm a identidade", async () => {
  const t = await abrir("orcamento.html?id=ORC-221");
  try {
    await t.page.evaluate(() => { window.__d = V.deal("ORC-221"); window.__c = V.client(window.__d.cliente || window.__d.clientId || V.db.clients[0].id); window.__o = V.db.locais[0]; window.__p = window.__o.projetos[0] || null; });
    await outraAba(t, () => { const d = V.deal("ORC-221"); d.obsTeste = "x"; V.db.locais[0].zz = 1; V.save(); });
    await t.page.waitForFunction(() => V.deal("ORC-221").obsTeste === "x");
    const r = await t.page.evaluate(() => ({ d: window.__d === V.deal("ORC-221"), c: window.__c === V.db.clients.find(c => c === window.__c) , o: window.__o === V.db.locais[0], p: !window.__p || window.__p === V.db.locais[0].projetos[0], z: window.__o.zz }));
    assert.deepEqual(r, { d: true, c: true, o: true, p: true, z: 1 });
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("1b. duas abas: pagamento em A depois de B salvar outro orçamento não perde nada", async () => {
  const t = await abrir("orcamento.html?id=ORC-221&tab=pag", { usuario: "jessica" });
  try {
    await t.page.locator("#o-pag table").waitFor();
    await outraAba(t, () => { V.deal("ORC-201").titulo = "Mudado em B"; V.save(); });
    await t.page.waitForFunction(() => V.deal("ORC-201").titulo === "Mudado em B");
    await t.page.locator("[data-baixa]").first().click();
    await t.page.locator(".modal input[name=valor]").fill("4000");
    await t.page.locator(".modal button:has-text('Registrar')").last().click();
    await t.page.waitForFunction(() => document.querySelector("#o-pag .tag").textContent === "Pago parcialmente");
    await t.ir("orcamento.html?id=ORC-221&tab=pag");
    await t.page.locator("#o-pag table").waitFor();
    assert.equal(await t.page.evaluate(() => V.pgto(V.deal("ORC-221")).pago), 4000);
    assert.equal(await t.page.evaluate(() => V.deal("ORC-201").titulo), "Mudado em B");
  } finally { await t.fechar(); }
});

test("1c. duas abas: observação de projeto em A depois de B salvar", async () => {
  const t = await abrir("projeto.html?id=OBR-103-PRO-03&tab=obs");
  try {
    await t.page.locator("#p-obs textarea").waitFor();
    await outraAba(t, () => { V.deal("ORC-201").titulo = "Mudado em B"; V.save(); });
    await t.page.waitForFunction(() => V.deal("ORC-201").titulo === "Mudado em B");
    await t.page.locator("#p-obs textarea").fill("Nota de A");
    await t.page.locator("#p-obs button", { hasText: "Adicionar observação" }).click();
    await t.page.locator("#p-obs .notes").filter({ hasText: "Nota de A" }).waitFor();
    await t.ir("projeto.html?id=OBR-103-PRO-03&tab=obs");
    await t.page.locator("#p-obs .notes").filter({ hasText: "Nota de A" }).waitFor();
    assert.equal(await t.page.evaluate(() => V.deal("ORC-201").titulo), "Mudado em B");
  } finally { await t.fechar(); }
});

test("1d. detalhe: redesenha quando outra aba salva, mas não com texto digitado e não salvo", async () => {
  const t = await abrir("projeto.html?id=OBR-103-PRO-03&tab=obs");
  try {
    await t.page.locator("#p-obs textarea").waitFor();
    await t.page.locator("#p-obs textarea").fill("rascunho");
    await t.page.locator("h1").click();
    await outraAba(t, () => { V.projeto("OBR-103-PRO-03").p.obs = [{ id: "o1", em: V.now(), por: "Ana", texto: "Veio de B", arq: null }]; V.save(); });
    await t.page.waitForTimeout(2600);
    assert.equal(await t.page.locator("#p-obs textarea").inputValue(), "rascunho");
    await t.page.locator("#p-obs textarea").fill("");
    await t.page.locator("h1").click(); await t.page.evaluate(() => document.activeElement.blur());
    await t.page.locator("#p-obs .notes").filter({ hasText: "Veio de B" }).waitFor({ timeout: 5000 });
  } finally { await t.fechar(); }
});

test("1e. orçamento: abrir não grava só por criar checklist vazia; só leitura não sincroniza", async () => {
  const t = await abrir("orcamento.html?id=ORC-221&tab=check");
  try {
    await t.page.evaluate(() => { const d = V.deal("ORC-221"); delete d.checklist; V.save(); });
    const antes = await t.page.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => !/sessao|area|tutorial/.test(k))));
    await t.ir("orcamento.html?id=ORC-221&tab=check");
    await t.page.locator(".tabs").waitFor();
    const depois = await t.page.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => !/sessao|area|tutorial/.test(k))));
    assert.equal(depois, antes);
    await t.page.evaluate(() => { const d = V.deal("ORC-221"); d.status = "perdida"; d.checklist = [{ nome: "Item modelo", ok: false, em: null, por: null, modelo: true }]; V.save(); });
    await t.ir("orcamento.html?id=ORC-221&tab=check");
    await t.page.locator(".tabs").waitFor();
    assert.equal(await t.page.evaluate(() => V.deal("ORC-221").checklist.length), 1);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("2. projetos.html: arquivados só aparecem no filtro, com etiqueta, e abrem a página", async () => {
  const t = await abrir("projetos.html");
  try {
    await t.page.locator("table").waitFor();
    const ativos = await t.page.locator("tr[data-href]").count();
    const ja = await t.page.evaluate(() => V.db.locais.flatMap(o => o.projetos.map(p => p.arq || o.arq)).filter(Boolean).length);
    await t.page.evaluate(() => { const p = V.projeto("OBR-103-PRO-03").p; p.arq = { em: V.now(), por: "Ana", motivo: "teste" }; V.save(); });
    await t.ir("projetos.html");
    await t.page.locator("table").waitFor();
    assert.equal(await t.page.locator("tr[data-href]").count(), ativos - 1);
    await t.page.locator("#f-arq").selectOption("sim");
    assert.equal(await t.page.locator("tr[data-href]").count(), ja + 1);
    assert.match(await t.page.locator("tr[data-href]", { hasText: "OBR-103-PRO-03" }).textContent(), /arquivado/);
    await t.page.locator("tr[data-href]", { hasText: "OBR-103-PRO-03" }).click();
    await t.page.waitForURL(/projeto\.html/);
    assert.equal(await t.page.locator("#arq").textContent().then(s => s.trim()), "Desarquivar");
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("3. contrato: desmarcar só em Aguardando agendamento; voltar a situação limpa a data", async () => {
  const t = await abrir("projeto.html?id=OBR-103-PRO-03");
  try {
    await t.page.locator("#sit").waitFor();
    const r = await t.page.evaluate(() => {
      const p = V.projeto("OBR-103-PRO-03").p, i = p.etapas.findIndex(e => e.nome === V.CONTRATO), out = {};
      out.sem = V.marcarEtapa(p, i === 0 ? 1 : 0, true); out.semSit = p.sit; /* outra etapa sem contrato: não muda a situação */
      p.etapas[i === 0 ? 1 : 0].ok = false;
      out.marca = V.marcarEtapa(p, i, true);
      V.setSituacao(p, "Agendada", { agendado: V.off(5) });
      out.nega = V.marcarEtapa(p, i, false); out.contratoDepois = !!p.contrato; out.etapaOk = p.etapas[i].ok;
      V.setSituacao(p, "Aguardando agendamento"); out.agendado = p.agendado;
      out.hist = V.db.hist.filter(h => h.ref === p.code && h.label === "Agendado para").length;
      out.ok = V.marcarEtapa(p, i, false); out.contrato = p.contrato;
      return out;
    });
    assert.deepEqual(r, { sem: true, semSit: "Aguardando agendamento", marca: true, nega: false, contratoDepois: true, etapaOk: true, agendado: null, hist: 2, ok: true, contrato: null });
  } finally { await t.fechar(); }
});

test("3b. contrato: checkbox volta ao estado certo e mostra o aviso", async () => {
  const t = await abrir("projeto.html?id=OBR-103-PRO-03");
  try {
    await t.page.locator("#contrato").click();
    await t.page.locator("[data-et]").first().waitFor();
    await t.page.evaluate(() => V.setSituacao(V.projeto("OBR-103-PRO-03").p, "Agendada", { agendado: V.off(5) }));
    await t.ir("projeto.html?id=OBR-103-PRO-03");
    await t.page.locator("[data-et]").first().click();
    await t.page.locator(".toast, #toast").filter({ hasText: "Volte a situação para “Aguardando agendamento” antes de desmarcar o contrato." }).first().waitFor({ timeout: 3000 });
    assert.equal(await t.page.locator("[data-et]").first().isChecked(), true);
  } finally { await t.fechar(); }
});

test("4/12. Gerar Orçamento: responsável fora da equipe usa o usuário atual; voltar ao padrão ao desfazer a escolha", async () => {
  const t = await abrir("orcamentos.html");
  try {
    const dest = await t.page.evaluate(() => { const c = V.db.clients.find(x => !x.arq && x.cli); c.resp = "Fulano de Fora"; c.cidade = "Cidade Exemplo"; V.save(); return String(c.id); });
    await t.ir("orcamentos.html");
    await t.page.locator("#gerar").click();
    const padrao = await t.page.evaluate(() => { const f = document.querySelector(".modal form"); return [f.resp.value, f.l_cidade.value, f.l_tipo.value]; });
    await t.page.locator("select[name=cli]").selectOption(dest);
    const escolhido = await t.page.evaluate(() => { const f = document.querySelector(".modal form"); return [f.resp.value, f.l_cidade.value]; });
    assert.equal(escolhido[0], "João"); assert.equal(escolhido[1], "Cidade Exemplo");
    await t.page.locator("input[name=titulo]").fill("Texto mantido");
    for (const v of ["__novo", ""]) {
      await t.page.locator("select[name=cli]").selectOption(dest);
      await t.page.locator("select[name=cli]").selectOption(v);
      assert.deepEqual(await t.page.evaluate(() => { const f = document.querySelector(".modal form"); return [f.resp.value, f.l_cidade.value, f.l_tipo.value]; }), padrao, "volta ao padrão " + v);
    }
    assert.equal(await t.page.locator("input[name=titulo]").inputValue(), "Texto mantido");
  } finally { await t.fechar(); }
});

test("4b. orçamento novo pela página do cliente: responsável fora da equipe vira o usuário atual", async () => {
  const t = await abrir("cliente.html?id=4");
  try {
    await t.page.evaluate(() => { V.client(4).resp = "Fulano de Fora"; V.save(); });
    await t.ir("cliente.html?id=4");
    await t.page.locator("#nd").click();
    assert.equal(await t.page.locator(".modal select[name=resp]").inputValue(), "João");
  } finally { await t.fechar(); }
});

test("5. orçamento criado já em Orçamento enviado ou Negociação grava a data de envio", async () => {
  const t = await abrir("orcamentos.html");
  try {
    for (const [i, st] of ["Orçamento enviado", "Negociação", "Novo"].entries()) {
      await t.ir("orcamentos.html");
      await t.page.locator("#gerar").click();
      await t.page.locator("select[name=cli]").selectOption("4");
      await t.page.locator("input[name=titulo]").fill("Solar Exemplo " + i);
      await t.page.locator("select[name=stage]").selectOption(st);
      await t.page.locator("select[name=temp]").selectOption("Morno"); await t.page.locator("input[name=acao]").fill("Ligar para o cliente");
      await t.page.locator(".modal .foot .btn:not(.ghost)").click();
      await t.page.waitForURL(/orcamento\.html\?id=ORC-/);
      const r = await t.page.evaluate(() => { const d = V.deal(new URLSearchParams(location.search).get("id")); return [d.stage, d.orcEnviado]; });
      assert.equal(r[0], st);
      if (st === "Novo") assert.ok(!r[1]); else assert.equal(r[1], await t.page.evaluate(() => V.iso(V.today())));
    }
  } finally { await t.fechar(); }
});

test("6. baixa recusada quando as parcelas não batem com o valor; botão some, Estornar fica", async () => {
  const t = await abrir("orcamento.html?id=ORC-221&tab=pag", { usuario: "jessica" });
  try {
    await t.page.locator("#o-pag table").waitFor();
    const r = await t.page.evaluate(() => {
      const d = V.deal("ORC-221"); d.valor = d.valor + 1000; V.save();
      return V.registrarBaixa(d, 1, { valor: 100 });
    });
    assert.deepEqual(r, { ok: false, erro: "As parcelas não batem com o valor do orçamento. Ajuste a forma de pagamento antes de registrar." });
    await t.ir("orcamento.html?id=ORC-221&tab=pag");
    await t.page.locator("#o-pag table").waitFor();
    assert.equal(await t.page.locator("[data-baixa]").count(), 0);
    /* orçamento ganho com baixa: Estornar continua */
    await t.page.evaluate(() => { const d = V.deal("ORC-214"); d.valor += 1000; V.save(); });
    await t.ir("orcamento.html?id=ORC-214&tab=pag");
    await t.page.locator("#o-pag table").waitFor();
    assert.equal(await t.page.locator("[data-baixa]").count(), 0);
    assert.ok(await t.page.locator("[data-estorno]").count() > 0);
  } finally { await t.fechar(); }
});

test("7. projeto: mostra o valor do orçamento quando diverge", async () => {
  const t = await abrir("projeto.html?id=OBR-103-PRO-03");
  try {
    await t.page.locator("#p-resumo").waitFor();
    const dealId = await t.page.evaluate(() => { const p = V.projeto("OBR-103-PRO-03").p; return p.orc; });
    if (!dealId) return;
    assert.equal(await t.page.locator("#p-valor-dif").count(), 0);
    await t.page.evaluate(() => { const p = V.projeto("OBR-103-PRO-03").p; V.deal(p.orc).valor = p.valor + 1500; V.save(); });
    await t.ir("projeto.html?id=OBR-103-PRO-03");
    const txt = await t.page.locator("#p-valor-dif").textContent();
    assert.match(txt, new RegExp(`^o orçamento ${dealId} está em R\\$\\s`));
  } finally { await t.fechar(); }
});

test("8. sem valor no orçamento: sem o aviso de ajuste", async () => {
  const t = await abrir("orcamento.html?id=ORC-221&tab=pag", { usuario: "jessica" });
  try {
    await t.page.evaluate(() => { const d = V.deal("ORC-221"); d.valor = 0; V.save(); });
    await t.ir("orcamento.html?id=ORC-221&tab=pag");
    await t.page.locator("#o-pag").waitFor();
    const txt = await t.page.locator("#o-pag").textContent();
    assert.match(txt, /Informe o valor do orçamento antes de combinar o pagamento\./);
    assert.doesNotMatch(txt, /Ajuste a forma de pagamento/);
  } finally { await t.fechar(); }
});

test("9. parcelas: lista vazia sem baixas; remover parcela só com estorno é recusado; formulário diz tem estorno", async () => {
  const t = await abrir("orcamento.html?id=ORC-221&tab=pag", { usuario: "jessica" });
  try {
    await t.page.locator("#o-pag table").waitFor();
    const r = await t.page.evaluate(() => {
      const d = V.deal("ORC-221"), o = {};
      const orig = JSON.parse(JSON.stringify(d.parcelas));
      o.vazia = V.salvarParcelas(d, []); o.n = d.parcelas.length;
      const h = V.db.hist[V.db.hist.length - 1]; o.hist = [h.ref, h.label, h.to];
      V.salvarParcelas(d, orig.map(p => ({ forma: p.forma, valor: p.valor, venc: p.venc })));
      o.refeita = d.parcelas.length;
      V.registrarBaixa(d, 1, { valor: 100 }); V.estornarBaixa(d, 1, d.parcelas[0].baixas[0].id);
      o.vazia2 = V.salvarParcelas(d, []);
      o.n2 = d.parcelas.length;
      return o;
    });
    assert.deepEqual(r.vazia, { ok: true }); assert.equal(r.n, 0); assert.deepEqual(r.hist, ["ORC-221", "Forma de pagamento", "—"]);
    assert.equal(r.refeita, 1);
    assert.deepEqual(r.vazia2, { ok: false, erro: "A parcela 1 tem um pagamento estornado no histórico e não pode ser removida." }); assert.equal(r.n2, 1);
    await t.ir("orcamento.html?id=ORC-221&tab=pag");
    await t.page.locator("#ed-pag").click();
    assert.match(await t.page.locator(".modal .prow").first().textContent(), /tem estorno/);
  } finally { await t.fechar(); }
});

test("10. projeto arquivado: controles desativados e funções não mudam nada", async () => {
  const t = await abrir("projeto.html?id=OBR-103-PRO-03");
  try {
    await t.page.evaluate(() => { const p = V.projeto("OBR-103-PRO-03").p; p.arq = { em: V.now(), por: "Ana", motivo: "teste" }; V.save(); });
    await t.ir("projeto.html?id=OBR-103-PRO-03");
    await t.page.locator("#sit").waitFor();
    assert.equal(await t.page.locator("#sit").isDisabled(), true);
    assert.equal(await t.page.locator("#contrato, #agendar, #concluir, #add-et, #nova-et").count(), 0);
    await t.page.locator('[data-tab="info"]').click();
    assert.equal(await t.page.locator("#fi input, #fi select, #fi textarea").evaluateAll(els => els.every(e => e.disabled || e.closest("fieldset[disabled]"))), true);
    assert.equal(await t.page.locator("#fi button").count(), 0);
    const r = await t.page.evaluate(() => {
      const p = V.projeto("OBR-103-PRO-03").p, antes = JSON.stringify(p), h = V.db.hist.length;
      const a = V.marcarEtapa(p, 0, true); V.setSituacao(p, "Concluída");
      return [a, JSON.stringify(p) === antes, V.db.hist.length === h];
    });
    assert.deepEqual(r, [false, true, true]);
  } finally { await t.fechar(); }
});

test("11. pv-painel: sem contrato conta só dentro de Aguardando agendamento", async () => {
  const t = await abrir("pv-painel.html");
  try {
    const sub = async () => { const s = await t.page.locator('a.kpi[href*="Aguardando"] .sub').textContent(); return +s.match(/(\d+) sem contrato/)[1]; };
    await t.page.locator('a.kpi[href*="Aguardando"]').waitFor();
    const antes = await sub();
    await t.page.evaluate(() => { V.projeto("OBR-103-PRO-03").p.sit = "Em andamento"; V.save(); });
    await t.ir("pv-painel.html");
    await t.page.locator('a.kpi[href*="Aguardando"]').waitFor();
    assert.equal(await sub(), antes - 1);
  } finally { await t.fechar(); }
});

test("13. centavos: V.money só mostra quando existem; formulários aceitam step 0.01", async () => {
  const t = await abrir("orcamento.html?id=ORC-221");
  try {
    assert.deepEqual(await t.page.evaluate(() => [V.money(28500), V.money(28500.5), V.money(0), V.money(1234.56)].map(s => s.replace(/\s/g, " "))), ["R$ 28.500", "R$ 28.500,50", "R$ 0", "R$ 1.234,56"]);
    await t.page.locator("details.more summary").click(); await t.page.locator("#ed").click();
    assert.equal(await t.page.locator('.modal input[name=valor]').getAttribute("step"), "0.01");
    await t.page.locator(".modal input[name=valor]").fill("1234.56");
    await t.page.locator(".modal .foot .btn:not(.ghost)").click();
    await t.page.waitForFunction(() => V.deal("ORC-221").valor === 1234.56);
  } finally { await t.fechar(); }
});

test("13b. formulários de projeto, drive e ganho têm step 0.01", async () => {
  const t = await abrir("projeto.html?id=OBR-103-PRO-03");
  try {
    await t.page.locator("#ed").click();
    assert.equal(await t.page.locator('.modal input[name=valor]').getAttribute("step"), "0.01");
    const n = await t.page.evaluate(async () => { const src = await (await fetch("assets/app.js")).text(); return (src.match(/name="valor" type="number"[^>]*>/g) || []).filter(x => !x.includes('step="0.01"')).length; });
    assert.equal(n, 0);
  } finally { await t.fechar(); }
});

test("14. tutorial do painel comercial cita a parcela vencida só para quem cobra (chave v13)", async () => {
  const t = await abrir("index.html", { usuario: "jessica" });
  try {
    const src = await t.page.evaluate(async () => (await fetch("index.html")).text());
    assert.match(src, /V\.tutorial\("painel-comercial-v13"/);
    assert.match(src, /title: "Atenção máxima", text: "[^"]*" \+ \(V\.podeCobrar\(\) \? "[^"]*parcela[^"]*vencida/);
  } finally { await t.fechar(); }
});
