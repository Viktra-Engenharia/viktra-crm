import { test } from "node:test";
import assert from "node:assert/strict";
import { abrir } from "./helpers.mjs";

const contagens = page => page.evaluate(() => ({ c: V.db.clients.length, l: V.db.locais.length, d: V.db.deals.length, seq: JSON.stringify(V.db.seq) }));
const toast = (page, txt) => page.locator(".toast").filter({ hasText: txt }).first().waitFor({ timeout: 3000 });

test("botão Gerar Orçamento no cabeçalho", async () => {
  const t = await abrir("orcamentos.html");
  try {
    assert.equal((await t.page.locator("#gerar").textContent()).trim(), "Gerar Orçamento");
    await t.page.locator("#gerar").click();
    assert.match(await t.page.locator(".modal h2").textContent(), /Gerar orçamento/);
    assert.equal((await t.page.locator(".modal .foot .btn:not(.ghost)").textContent()).trim(), "Gerar orçamento");
    const primeira = await t.page.locator('select[name=cli] option').first().getAttribute("value");
    assert.equal(primeira, "__novo");
    assert.equal(await t.page.locator('select[name=cli]').inputValue(), "");
  } finally { await t.fechar(); }
});

test("tudo existente: Carlos + EMP-038", async () => {
  const t = await abrir("orcamentos.html");
  try {
    const antes = await contagens(t.page);
    await t.page.locator("#gerar").click();
    await t.page.locator("select[name=cli]").selectOption("4");
    await t.page.locator("select[name=local]").selectOption("EMP-038");
    await t.page.locator("input[name=titulo]").fill("Solar Exemplo");
    await t.page.locator("select[name=temp]").selectOption("Morno"); await t.page.locator("input[name=acao]").fill("Ligar para o cliente");
    await t.page.locator(".modal .foot .btn:not(.ghost)").click();
    await t.page.waitForURL(/orcamento\.html\?id=ORC-225/);
    const depois = await contagens(t.page);
    assert.equal(depois.c, antes.c); assert.equal(depois.l, antes.l); assert.equal(depois.d, antes.d + 1);
  } finally { await t.fechar(); }
});

test("tudo novo: prospect, local e orçamento ligados", async () => {
  const t = await abrir("orcamentos.html");
  try {
    await t.page.locator("#gerar").click();
    await t.page.locator("select[name=cli]").selectOption("__novo");
    await t.page.locator("input[name=p_nome]").fill("José <b>Exemplo</b>");
    await t.page.locator("select[name=local]").selectOption("__novo");
    await t.page.locator("input[name=l_end]").fill("Rua Exemplo, 1");
    await t.page.locator("input[name=titulo]").fill("Solar novo");
    await t.page.locator("select[name=resp]").selectOption("Andrey");
    await t.page.locator("select[name=temp]").selectOption("Morno"); await t.page.locator("input[name=acao]").fill("Ligar para o cliente");
    await t.page.locator(".modal .foot .btn:not(.ghost)").click();
    await t.page.waitForURL(/orcamento\.html\?id=ORC-225/);
    const r = await t.page.evaluate(() => { const d = V.deal("ORC-225"), c = V.client(d.clientId); return { psp: c.psp, nome: c.nome, resp: c.resp, dresp: d.resp, local: d.local, locCli: V.local(d.local).clientId, cid: c.id }; });
    assert.equal(r.psp, "PSP-160"); assert.equal(r.local, "EMP-046"); assert.equal(r.locCli, r.cid);
    assert.equal(r.nome, "José <b>Exemplo</b>"); assert.equal(r.resp, r.dresp);
    assert.equal(await t.page.locator("h1 b, .content b:text('Exemplo')").count(), 0);
  } finally { await t.fechar(); }
});

for (const [nome, preenche, msg] of [
  ["link inválido", async p => { await p.locator("input[name=l_end]").fill("Rua Exemplo, 1"); await p.locator("input[name=link]").fill("http://x"); }, "O link precisa começar com https://"],
  ["endereço em branco", async p => { await p.locator("input[name=link]").fill("https://x.com/a"); }, "Informe o endereço do novo local."],
]) test("nada pela metade: " + nome, async () => {
  const t = await abrir("orcamentos.html");
  try {
    const antes = await contagens(t.page);
    await t.page.locator("#gerar").click();
    await t.page.locator("select[name=cli]").selectOption("__novo");
    await t.page.locator("input[name=p_nome]").fill("Maria Exemplo");
    await t.page.locator("select[name=local]").selectOption("__novo");
    await t.page.locator("input[name=titulo]").fill("Solar");
    await preenche(t.page);
    await t.page.locator(".modal .foot .btn:not(.ghost)").click();
    await toast(t.page, msg);
    assert.deepEqual(await contagens(t.page), antes);
    assert.equal(await t.page.locator(".modal").count(), 1);
    assert.equal(await t.page.locator("input[name=p_nome]").inputValue(), "Maria Exemplo");
    assert.equal(await t.page.locator("input[name=titulo]").inputValue(), "Solar");
  } finally { await t.fechar(); }
});

test("trocar de prospect refaz os locais", async () => {
  const t = await abrir("orcamentos.html");
  try {
    await t.page.locator("#gerar").click();
    await t.page.locator("select[name=cli]").selectOption("4");
    assert.equal(await t.page.locator("select[name=local] option[value=EMP-038]").count(), 1);
    await t.page.locator("select[name=cli]").selectOption("5");
    assert.equal(await t.page.locator("select[name=local] option[value=EMP-039]").count(), 1);
    assert.equal(await t.page.locator("select[name=local] option[value=EMP-038]").count(), 0);
  } finally { await t.fechar(); }
});

test("sem prospect escolhido", async () => {
  const t = await abrir("orcamentos.html");
  try {
    const antes = await contagens(t.page);
    await t.page.locator("#gerar").click();
    await t.page.locator("input[name=titulo]").fill("Solar");
    await t.page.locator(".modal .foot .btn:not(.ghost)").click();
    await toast(t.page, "Escolha o prospect ou cadastre um novo.");
    assert.deepEqual(await contagens(t.page), antes);
  } finally { await t.fechar(); }
});

test("prospect arquivado não aparece na escolha", async () => {
  const t = await abrir("orcamentos.html");
  try {
    await t.page.evaluate(() => { V.client(4).arq = { em: "2026-01-01", por: "x", motivo: "x" }; });
    await t.page.locator("#gerar").click();
    assert.equal(await t.page.locator("select[name=cli] option[value='4']").count(), 0);
  } finally { await t.fechar(); }
});

test("+ Orçamento no cliente não mostra o campo Prospect", async () => {
  const t = await abrir("cliente.html?id=1");
  try {
    await t.page.locator("#nd").click();
    await t.page.locator(".modal").waitFor();
    assert.equal(await t.page.locator("select[name=cli]").count(), 0);
  } finally { await t.fechar(); }
});

test("ordem do formulário: prospect, local e depois o orçamento", async () => {
  const t = await abrir("orcamentos.html");
  try {
    await t.page.locator("#gerar").click();
    const nomes = await t.page.locator(".modal form [name]").evaluateAll(els => els.map(e => e.name));
    assert.ok(nomes.indexOf("cli") < nomes.indexOf("local") && nomes.indexOf("local") < nomes.indexOf("titulo"), nomes.join());
  } finally { await t.fechar(); }
});
