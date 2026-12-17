import { test } from "node:test";
import assert from "node:assert/strict";
import { abrir } from "./helpers.mjs";

const aba = t => t.page.locator('[data-tab="check"]').textContent().then(s => s.replace(/\s+/g, " ").trim());

test("ORC-201: contagem na aba, marcar grava data e autor, persiste", async () => {
  const t = await abrir("orcamento.html?id=ORC-201");
  try {
    await t.page.locator('[data-tab="check"]').waitFor();
    assert.equal(await aba(t), "Checklist (1/7)");
    await t.page.locator('[data-tab="check"]').click();
    const itens = t.page.locator("#o-check .etapa");
    assert.equal(await itens.count(), 7);
    await itens.nth(1).locator("input[type=checkbox]").check();
    await t.page.waitForFunction(() => document.querySelector('[data-tab="check"]').textContent.includes("(2/7)"));
    const data = await t.page.evaluate(() => V.fmtDate(V.iso(V.today())));
    const txt = await t.page.locator("#o-check .etapa").nth(1).textContent();
    assert.ok(txt.includes("João"), "autor");
    assert.ok(txt.includes(data), "data");
    await t.ir("orcamento.html?id=ORC-201&tab=check");
    await t.page.locator("#o-check").waitFor();
    assert.equal(await aba(t), "Checklist (2/7)");
    assert.equal(await t.page.evaluate(() => V.db.hist.filter(h => h.ref === "ORC-201" && h.label.startsWith("Checklist: ")).length), 1);
  } finally { await t.fechar(); }
});

test("a contagem aparece mesmo com outra aba aberta", async () => {
  const t = await abrir("orcamento.html?id=ORC-201&tab=hist");
  try {
    await t.page.locator('[data-tab="check"]').waitFor();
    assert.equal(await aba(t), "Checklist (1/7)");
  } finally { await t.fechar(); }
});

test("modelo vazio e sem itens mostra o aviso; adicionar item funciona e vazio não adiciona", async () => {
  const t = await abrir("orcamento.html?id=ORC-204&tab=check");
  try {
    await t.page.evaluate(() => V.salvarModeloChecklist("Fotovoltaico rural", []));
    await t.ir("orcamento.html?id=ORC-204&tab=check");
    await t.page.locator("#o-check").waitFor();
    assert.equal(await aba(t), "Checklist");
    assert.ok((await t.page.locator("#o-check").textContent()).includes("A lista padrão de Energia Solar · Fotovoltaico rural está vazia. Você pode adicionar itens a este orçamento."));
    await t.page.locator("#novo-ck").fill("   ");
    await t.page.locator("#add-ck").click();
    assert.equal(await t.page.evaluate(() => V.deal("ORC-204").checklist.length), 0);
    await t.page.locator("#novo-ck").fill("Laudo <i>do</i> telhado");
    await t.page.locator("#add-ck").click();
    await t.page.locator("#o-check .etapa").waitFor();
    assert.equal(await t.page.locator("#o-check .etapa i").count(), 0);
    assert.equal(await aba(t), "Checklist (0/1)");
    await t.ir("orcamento.html?id=ORC-204&tab=check");
    assert.equal(await t.page.locator("#o-check .etapa").count(), 1);
  } finally { await t.fechar(); }
});

test("trocar o tipo respeita sincronizarChecklist", async () => {
  const t = await abrir("orcamento.html?id=ORC-204");
  try {
    const r = await t.page.evaluate(() => {
      V.CHECKLISTS["Energia Solar"].tipos["Fotovoltaico rural"] = ["A", "B"];
      V.CHECKLISTS["Energia Solar"].tipos["Fotovoltaico comercial"] = ["B", "C"];
      const d = V.deal("ORC-204"); d.checklist = [];
      const nomes = () => d.checklist.map(i => i.nome);
      const out = {};
      out.m1 = V.checklistModelo("Energia Solar", "Fotovoltaico rural");
      out.m2 = V.checklistModelo("Energia Solar", "Fotovoltaico residencial");
      out.s1 = V.sincronizarChecklist(d); out.l1 = nomes();
      out.s1b = V.sincronizarChecklist(d);
      d.checklist.find(i => i.nome === "A").ok = true;
      d.checklist.push({ nome: "Manual", ok: false, em: null, por: null, modelo: false });
      d.tipo = "Fotovoltaico comercial";
      out.s2 = V.sincronizarChecklist(d); out.l2 = nomes().sort();
      return out;
    });
    assert.deepEqual(r.m1, ["A", "B"]);
    assert.equal(r.m2.length, 5); /* sem lista própria: a genérica */
    assert.equal(r.s1, true); assert.deepEqual(r.l1, ["A", "B"]);
    assert.equal(r.s1b, false);
    assert.equal(r.s2, true);
    assert.deepEqual(r.l2, ["A", "B", "C", "Manual"]);
  } finally { await t.fechar(); }
});

test("orçamento perdido, congelado ou arquivado: só leitura; ganho: editável", async () => {
  const t = await abrir("orcamento.html?id=ORC-201");
  try {
    const ids = await t.page.evaluate(() => {
      const it = () => [{ nome: "Item (exemplo)", ok: false, em: null, por: null, modelo: false }];
      const pega = f => { const d = V.db.deals.find(f); d.checklist = it(); return d.id; };
      const r = { perdida: pega(d => d.status === "perdida"), congelada: pega(d => d.status === "congelada"), ganha: pega(d => d.status === "ganha" && !d.arq) };
      const a = V.db.deals.find(d => d.status === "aberta" && d.id !== "ORC-201"); a.checklist = it(); a.arq = { em: V.iso(V.today()), por: "João", mot: "teste" }; r.arq = a.id;
      V.save(); return r;
    });
    for (const k of ["perdida", "congelada", "arq"]) {
      await t.ir(`orcamento.html?id=${ids[k]}&tab=check`);
      await t.page.locator("#o-check .etapa").waitFor();
      assert.equal(await t.page.locator("#o-check input[type=checkbox]:not([disabled])").count(), 0, k);
      assert.equal(await t.page.locator("#add-ck").count(), 0, k);
    }
    await t.ir(`orcamento.html?id=${ids.ganha}&tab=check`);
    await t.page.locator("#o-check .etapa").first().waitFor();
    assert.equal(await t.page.locator("#o-check input[type=checkbox]:not([disabled])").count(), 6);
    assert.equal(await t.page.locator("#add-ck").count(), 1);
  } finally { await t.fechar(); }
});

test("ordem das abas: Contatos · Checklist · Pagamento · Evolução", async () => {
  const t = await abrir("orcamento.html?id=ORC-201", { usuario: "jessica" });
  try {
    const abas = await t.page.locator("[data-tab]").allTextContents();
    assert.deepEqual(abas.map(s => s.replace(/\s*\(.*\)/, "").trim()), ["Contatos", "Checklist", "Pagamento", "Evolução"]);
    assert.equal(await t.page.locator('[data-tab="contatos"].on').count(), 1);
  } finally { await t.fechar(); }
});
