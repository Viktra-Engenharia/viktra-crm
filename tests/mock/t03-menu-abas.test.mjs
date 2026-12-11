import { test } from "node:test";
import assert from "node:assert/strict";
import { abrir } from "./helpers.mjs";

const semNumero = txt => txt.map(t => t.replace(/\s*\(\d+\)$/, ""));

test("menu do comercial na ordem nova e Painel com destaque", async () => {
  const t = await abrir("index.html");
  try {
    assert.deepEqual(await t.page.locator(".side nav a").evaluateAll(l => l.map(a => [...a.childNodes].filter(n => !(n.classList && n.classList.contains("badge"))).map(n => n.textContent).join(""))), ["Painel", "Hoje", "Leads", "Orçamentos", "Prospects", "Empreendimentos", "Metas"]);
    assert.equal(await t.page.locator(".side nav a.home").count(), 1);
    await t.ir("orcamentos.html");
    assert.equal(await t.page.locator(".side nav a.home").getAttribute("href"), "index.html");
  } finally { await t.fechar(); }
});

test("Painel com destaque também no pós-venda", async () => {
  const t = await abrir("pv-hoje.html");
  try {
    assert.equal(await t.page.locator(".side nav a.home").getAttribute("href"), "pv-painel.html");
  } finally { await t.fechar(); }
});

test("abas do cliente: ordem, nomes e aba inicial Orçamentos", async () => {
  const t = await abrir("cliente.html?id=1");
  try {
    assert.deepEqual(semNumero(await t.page.locator(".tabs button").allTextContents()), ["Orçamentos", "Reuniões", "Empreendimentos", "Evolução", "Linha do tempo"]);
    assert.equal(semNumero([await t.page.locator(".tabs button.on").textContent()])[0], "Orçamentos");
    assert.deepEqual(semNumero(await t.page.locator(".tabs button.hot").allTextContents()), ["Orçamentos"]);
    await t.ir("cliente.html?id=1&tab=reunioes");
    assert.equal(await t.page.locator(".tabs button.on").textContent().then(s => s.replace(/\s*\(\d+\)$/, "")), "Reuniões");
  } finally { await t.fechar(); }
});

test("abas do local sem projetos (EMP-038)", async () => {
  const t = await abrir("local.html?id=EMP-038");
  try {
    assert.deepEqual(semNumero(await t.page.locator(".tabs button").allTextContents()), ["Orçamentos", "Evolução", "Linha do tempo"]);
    assert.equal(semNumero([await t.page.locator(".tabs button.on").textContent()])[0], "Orçamentos");
    assert.deepEqual(semNumero(await t.page.locator(".tabs button.hot").allTextContents()), ["Orçamentos"]);
  } finally { await t.fechar(); }
});

test("abas do local com projetos (EMP-031)", async () => {
  const t = await abrir("local.html?id=EMP-031");
  try {
    assert.deepEqual(semNumero(await t.page.locator(".tabs button").allTextContents()), ["Orçamentos", "Projetos", "Evolução", "Linha do tempo"]);
    assert.deepEqual(semNumero(await t.page.locator(".tabs button.hot").allTextContents()), ["Orçamentos"]);
  } finally { await t.fechar(); }
});

test("local com obra abre em Projetos no pós-venda e em Orçamentos no comercial", async () => {
  const t = await abrir("pv-hoje.html");
  try {
    const id = await t.page.evaluate(() => V.db.locais.find(o => o.obr).id);
    await t.ir("local.html?id=" + id);
    assert.equal(await t.page.locator(".tabs button.on").textContent().then(s => s.replace(/\s*\(\d+\)$/, "")), "Projetos");
    await t.ir("orcamentos.html");
    await t.ir("local.html?id=" + id);
    assert.equal(await t.page.locator(".tabs button.on").textContent().then(s => s.replace(/\s*\(\d+\)$/, "")), "Orçamentos");
  } finally { await t.fechar(); }
});

test("orçamento tem Evolução e não tem Alterações", async () => {
  const t = await abrir("orcamento.html?id=ORC-201");
  try {
    const abas = await t.page.locator(".tabs button").allTextContents();
    assert.ok(abas.some(a => a.startsWith("Evolução")), JSON.stringify(abas));
    assert.ok(!abas.some(a => a.includes("Alterações")), JSON.stringify(abas));
  } finally { await t.fechar(); }
});
