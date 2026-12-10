import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { abrir } from "./helpers.mjs";

const MOCK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "mockup");
const linhasFunil = page => page.$$eval("#w-funil .bar", els => els.map(e => e.textContent.replace(/\s+/g, " ").trim()));

test("metas é o primeiro cartão", async () => {
  const t = await abrir("index.html");
  try {
    const primeiro = await t.page.evaluate(() => document.querySelector("#page").firstElementChild.id);
    assert.equal(primeiro, "w-metas");
  } finally { await t.fechar(); }
});

test("funil igual nas duas telas", async () => {
  const t = await abrir("index.html");
  try {
    await t.page.locator("#w-funil .bar").first().waitFor();
    const do_painel = await linhasFunil(t.page);
    await t.ir("orcamentos.html");
    await t.page.locator("#w-funil .bar").first().waitFor();
    const da_tela = await linhasFunil(t.page);
    assert.equal(do_painel.length, 5);
    assert.deepEqual(da_tela, do_painel);
  } finally { await t.fechar(); }
});

test("funil segue os filtros", async () => {
  const t = await abrir("orcamentos.html");
  try {
    await t.page.locator("#f-resp").selectOption("João");
    await t.page.locator("#w-funil .bar").first().waitFor();
    const soma = await t.page.$$eval("#w-funil .bar .v", els => els.reduce((s, e) => s + parseInt(e.textContent, 10), 0));
    const cartoes = await t.page.locator(".dcard").count();
    assert.ok(cartoes > 0);
    assert.equal(soma, cartoes);
  } finally { await t.fechar(); }
});

test("sem funil em Ganhos", async () => {
  const t = await abrir("orcamentos.html?ver=ganha");
  try {
    await t.page.locator("table").first().waitFor();
    assert.equal(await t.page.locator("#w-funil").count(), 0);
  } finally { await t.fechar(); }
});

test("bars aceita a classe de cor e as duas telas não têm cópia local", async () => {
  const t = await abrir("index.html");
  try {
    const html = await t.page.evaluate(() => V.bars([["A", 2, "2", null]], 2, "or"));
    assert.match(html, /<i class="or"/);
  } finally { await t.fechar(); }
  assert.ok(fs.existsSync(path.join(MOCK, "assets", "graficos.js")));
  for (const f of ["index.html", "pv-painel.html"]) assert.doesNotMatch(fs.readFileSync(path.join(MOCK, f), "utf8"), /function bars\(/, f);
});
