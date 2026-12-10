import { test } from "node:test";
import assert from "node:assert/strict";
import { abrir } from "./helpers.mjs";

const PROJ = "projeto.html?id=OBR-103-PRO-03";
const sem = s => s.replace(/\s*\(\d+\)/, "").trim();

test("abas do projeto: Observações e Evolução", async () => {
  const t = await abrir(PROJ);
  try {
    const abas = await t.page.locator("[data-tab]").allTextContents();
    assert.deepEqual(abas.map(sem), ["Etapas", "Informações", "Observações", "Evolução"]);
  } finally { await t.fechar(); }
});

test("adicionar observação: texto literal, autor e data, persiste", async () => {
  const t = await abrir(PROJ + "&tab=obs");
  try {
    await t.page.locator("#p-obs textarea").fill("Portão azul <b>lateral</b>");
    await t.page.locator("#p-obs button", { hasText: "Adicionar observação" }).click();
    const nota = t.page.locator("#p-obs .notes").filter({ hasText: "Portão azul" });
    await nota.waitFor();
    assert.equal(await t.page.locator("#p-obs .notes b").count(), 0);
    assert.equal(await nota.textContent(), "Portão azul <b>lateral</b>");
    const data = await t.page.evaluate(() => V.fmtDate(V.projeto("OBR-103-PRO-03").p.obs.slice(-1)[0].em.slice(0, 10)));
    const cartao = await t.page.locator("#p-obs").textContent();
    assert.ok(cartao.includes("João"), "autor");
    assert.ok(cartao.includes(data), "data");
    assert.equal(await t.page.locator('[data-tab="obs"]').textContent().then(s => s.match(/\((\d+)\)/)[1]), "1");
    await t.ir(PROJ + "&tab=obs");
    await t.page.locator("#p-obs .notes").filter({ hasText: "Portão azul" }).waitFor();
    assert.equal(await t.page.locator("#p-obs .notes").count(), 1);
  } finally { await t.fechar(); }
});

test("texto só com espaços não é salvo", async () => {
  const t = await abrir(PROJ + "&tab=obs");
  try {
    const antes = await t.page.evaluate(() => (V.projeto("OBR-103-PRO-03").p.obs || []).length);
    await t.page.locator("#p-obs textarea").fill("   ");
    await t.page.locator("#p-obs button", { hasText: "Adicionar observação" }).click();
    const depois = await t.page.evaluate(() => (V.projeto("OBR-103-PRO-03").p.obs || []).length);
    assert.equal(depois, antes);
  } finally { await t.fechar(); }
});

test("arquivar tira da lista; mostrar arquivadas traz de volta com Desarquivar", async () => {
  const t = await abrir(PROJ + "&tab=obs");
  try {
    await t.page.locator("#p-obs textarea").fill("Portão azul lateral");
    await t.page.locator("#p-obs button", { hasText: "Adicionar observação" }).click();
    await t.page.locator("#p-obs .notes").filter({ hasText: "Portão azul" }).waitFor();
    await t.page.locator("#p-obs button", { hasText: "Arquivar" }).first().click();
    await t.page.locator(".modal .foot button:not([data-x])").click();
    await t.page.locator("#p-obs .notes").filter({ hasText: "Portão azul" }).waitFor({ state: "detached" });
    assert.equal(await t.page.locator('[data-tab="obs"]').textContent().then(s => s.match(/\((\d+)\)/)[1]), "0");
    assert.equal(await t.page.evaluate(() => V.db.hist.filter(h => h.ref === "OBR-103-PRO-03" && h.label === "Arquivado").length), 0, "não parece que o projeto foi arquivado");
    await t.page.locator("#verarq").check();
    const nota = t.page.locator("#p-obs .notes").filter({ hasText: "Portão azul" });
    await nota.waitFor();
    assert.equal(await t.page.locator("#p-obs button", { hasText: "Desarquivar" }).count(), 1);
  } finally { await t.fechar(); }
});

test("Informações não tem mais o campo de observações", async () => {
  const t = await abrir(PROJ + "&tab=info");
  try {
    await t.page.locator("#p-info").waitFor();
    assert.equal(await t.page.locator("textarea[name=obs]").count(), 0);
  } finally { await t.fechar(); }
});

test("projeto arquivado: só leitura na aba Observações", async () => {
  const t = await abrir("projeto.html?id=OBR-040-PRO-02&tab=obs");
  try {
    await t.page.locator("#p-obs").waitFor();
    assert.equal(await t.page.locator("#p-obs textarea").count(), 0);
    assert.equal(await t.page.locator("#p-obs button", { hasText: "Adicionar observação" }).count(), 0);
  } finally { await t.fechar(); }
});
