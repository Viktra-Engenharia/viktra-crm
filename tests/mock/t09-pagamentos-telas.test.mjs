import { test } from "node:test";
import assert from "node:assert/strict";
import { abrir } from "./helpers.mjs";

const lim = s => s.replace(/\s+/g, " ").replace(/ /g, " ").trim();
const texto = async (t, sel) => lim(await t.page.locator(sel).first().textContent());
const toastTxt = t => t.page.locator(".toast").last().textContent().then(lim);

test("combinar a forma no ORC-222: Pix 1x + Boleto 5x = 6 parcelas, 'Nada pago' e resumo nos dados", async () => {
  const t = await abrir("orcamento.html?id=ORC-222&tab=pag", { usuario: "jessica" });
  try {
    await t.page.locator("#o-pag").waitFor();
    assert.ok((await texto(t, "#o-pag")).includes("Sem forma de pagamento"));
    await t.page.locator("#ed-pag").click();
    const add = async (forma, valor, vezes, venc) => {
      await t.page.locator(".modal select[name=forma]").selectOption(forma);
      await t.page.locator(".modal input[name=valor]").fill(String(valor));
      await t.page.locator(".modal input[name=vezes]").fill(String(vezes));
      await t.page.locator(".modal input[name=venc]").fill(venc);
      await t.page.locator("#pf-add").click();
    };
    const ano = await t.page.evaluate(() => new Date().getFullYear() + 1);
    await add("Pix", 3000, 1, `${ano}-01-10`);
    assert.equal(await t.page.locator(".modal .prow").count(), 1);
    assert.equal(await t.page.locator(".modal input[name=valor]").inputValue(), "15000");
    await add("Boleto", 15000, 5, `${ano}-02-10`);
    assert.equal(await t.page.locator(".modal .prow").count(), 6);
    assert.ok((await texto(t, ".modal #pf-soma")).includes("Soma R$ 18.000,00 de R$ 18.000,00"));
    await t.page.locator(".modal button:has-text('Salvar')").click();
    await t.page.locator("#o-pag table").waitFor();
    assert.equal(await t.page.locator("#o-pag tbody tr[data-parc]").count(), 6);
    assert.equal(await texto(t, "#o-pag .tag"), "Nada pago");
    assert.ok((await texto(t, "#o-info")).includes("Pix 1x R$ 3.000,00 + Boleto 5x R$ 15.000,00"));
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("soma errada mostra o erro e mantém o formulário aberto; Cancelar descarta", async () => {
  const t = await abrir("orcamento.html?id=ORC-222&tab=pag", { usuario: "jessica" });
  try {
    await t.page.locator("#ed-pag").click();
    await t.page.locator(".modal input[name=valor]").fill("1000");
    await t.page.locator("#pf-add").click();
    await t.page.locator(".modal button:has-text('Salvar')").click();
    assert.ok((await toastTxt(t)).includes("As parcelas somam R$ 1.000,00 e o orçamento é R$ 18.000,00."));
    assert.equal(await t.page.locator(".modal").count(), 1);
    await t.page.locator(".modal button:has-text('Cancelar')").click();
    assert.equal(await t.page.locator(".modal").count(), 0);
    assert.equal(await t.page.evaluate(() => (V.deal("ORC-222").parcelas || []).length), 0);
  } finally { await t.fechar(); }
});

test("ORC-221: nada, parcial, total e estorno", async () => {
  const t = await abrir("orcamento.html?id=ORC-221&tab=pag", { usuario: "jessica" });
  try {
    await t.page.locator("#o-pag table").waitFor();
    assert.equal(await texto(t, "#o-pag .tag"), "Nada pago");
    await t.page.locator("[data-baixa]").first().click();
    assert.equal(await t.page.locator(".modal input[name=valor]").inputValue(), "9500");
    await t.page.locator(".modal input[name=valor]").fill("4000");
    await t.page.locator(".modal button:has-text('Registrar')").last().click();
    await t.page.waitForFunction(() => document.querySelector("#o-pag .tag").textContent === "Pago parcialmente");
    assert.ok((await texto(t, "#o-pag")).includes("faltam R$ 5.500,00"));
    await t.page.locator("[data-baixa]").first().click();
    assert.equal(await t.page.locator(".modal input[name=valor]").inputValue(), "5500");
    await t.page.locator(".modal button:has-text('Registrar')").last().click();
    await t.page.waitForFunction(() => document.querySelector("#o-pag .tag").textContent === "Pago");
    assert.equal(await t.page.locator("[data-baixa]").count(), 0);
    await t.page.locator("[data-estorno]").last().click();
    await t.page.locator(".modal button:has-text('Estornar')").last().click();
    await t.page.waitForFunction(() => document.querySelector("#o-pag .tag").textContent === "Pago parcialmente");
    const est = await t.page.locator("#o-pag .baixa.estornada").textContent();
    assert.ok(lim(est).includes("estornado") && est.includes("Jessica"));
    assert.equal(await t.page.locator("#o-pag .baixa.estornada [data-estorno]").count(), 0);
    assert.equal(await t.page.locator("#o-pag .baixa.estornada s").count(), 1);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("plano que não bate com o valor: aviso e parcelas iguais", async () => {
  const t = await abrir("orcamento.html?id=ORC-214", { usuario: "jessica" });
  try {
    await t.page.evaluate(() => { V.deal("ORC-214").valor = 50000; V.save(); });
    await t.ir("orcamento.html?id=ORC-214&tab=pag");
    await t.page.locator("#o-pag").waitFor();
    assert.ok((await texto(t, "#o-pag")).includes("As parcelas somam R$ 47.000,00 e o orçamento é R$ 50.000,00. Ajuste a forma de pagamento."));
    assert.equal(await t.page.evaluate(() => V.pgto(V.deal("ORC-214")).plano), 47000);
  } finally { await t.fechar(); }
});

test("em andamento: combina a forma, sem registrar pagamento; valor 0 pede o valor", async () => {
  const t = await abrir("orcamento.html?id=ORC-201&tab=pag", { usuario: "jessica" });
  try {
    await t.page.locator("#o-pag").waitFor();
    assert.equal(await t.page.locator("#ed-pag").count(), 1);
    await t.page.evaluate(() => { const d = V.deal("ORC-201"); d.parcelas = [{ n: 1, forma: "Pix", valor: d.valor, venc: V.off(5), baixas: [] }]; V.save(); });
    await t.ir("orcamento.html?id=ORC-201&tab=pag");
    await t.page.locator("#o-pag table").waitFor();
    assert.equal(await t.page.locator("[data-baixa]").count(), 0);
    await t.page.evaluate(() => { const d = V.deal("ORC-201"); d.parcelas = []; d.valor = 0; V.save(); });
    await t.ir("orcamento.html?id=ORC-201&tab=pag");
    await t.page.locator("#o-pag").waitFor();
    assert.ok((await texto(t, "#o-pag")).includes("Informe o valor do orçamento antes de combinar o pagamento."));
    assert.equal(await t.page.locator("#ed-pag").count(), 0);
  } finally { await t.fechar(); }
});

test("perdido, congelado e arquivado: só leitura", async () => {
  const t = await abrir("orcamento.html?id=ORC-201", { usuario: "jessica" });
  try {
    const ids = await t.page.evaluate(() => {
      const plano = d => { d.parcelas = [{ n: 1, forma: "Pix", valor: d.valor || 1000, venc: V.off(5), baixas: [] }]; d.valor = d.valor || 1000; return d.id; };
      const r = { perdida: plano(V.db.deals.find(d => d.status === "perdida")), congelada: plano(V.db.deals.find(d => d.status === "congelada")) };
      const a = V.db.deals.find(d => d.status === "ganha" && !d.arq); a.arq = { em: V.iso(V.today()), por: "João", mot: "teste" }; r.arq = a.id;
      V.save(); return r;
    });
    for (const k of ["perdida", "congelada", "arq"]) {
      await t.ir(`orcamento.html?id=${ids[k]}&tab=pag`);
      await t.page.locator("#o-pag table").waitFor();
      assert.equal(await t.page.locator("#ed-pag, [data-baixa], [data-estorno]").count(), 0, k);
    }
  } finally { await t.fechar(); }
});

test("ganhar um orçamento abre a aba Pagamento", async () => {
  const t = await abrir("orcamento.html?id=ORC-201", { usuario: "jessica" });
  try {
    await t.page.evaluate(() => { const d = V.deal("ORC-201"); d.contrato = V.off(0); d.parcelas = [{ n: 1, forma: "Pix", valor: d.valor, venc: V.off(5), baixas: [] }]; V.save(); });
    await t.page.locator("#win").click();
    const sel = t.page.locator(".modal select[name=local]");
    if (!(await sel.inputValue())) await sel.selectOption({ index: 1 });
    await t.page.locator(".modal button:has-text('Confirmar ganho')").click();
    await t.page.locator("#o-pag").waitFor();
    assert.equal(await t.page.locator('[data-tab="pag"].on').count(), 1);
  } finally { await t.fechar(); }
});

test("ordem das abas e aba Pagamento", async () => {
  const t = await abrir("orcamento.html?id=ORC-201", { usuario: "jessica" });
  try {
    const abas = await t.page.locator("[data-tab]").allTextContents();
    assert.deepEqual(abas.map(s => s.replace(/\s*\(.*\)/, "").trim()), ["Contatos", "Checklist", "Pagamento", "Evolução"]);
  } finally { await t.fechar(); }
});

test("projeto: resumo do pagamento e link; sem orçamento mostra traço", async () => {
  const t = await abrir("projeto.html?id=OBR-098-PRO-02", { usuario: "jessica" });
  try {
    await t.page.locator("#p-pag").waitFor();
    const s = await texto(t, "#p-pag");
    assert.ok(s.includes("R$ 32.000,00 de R$ 88.000,00"), s);
    assert.ok(s.includes("Pago parcialmente") && s.includes("vencida"), s);
    assert.ok((await t.page.locator("#p-pag a").first().getAttribute("href")).includes("tab=pag"));
    await t.ir("projeto.html?id=OBR-098-PRO-01");
    await t.page.locator("#p-pag").waitFor();
    assert.equal(await texto(t, "#p-pag .v"), "—");
  } finally { await t.fechar(); }
});

test("375 px: a página não rola para o lado na aba Pagamento", async () => {
  const t = await abrir("orcamento.html?id=ORC-215&tab=pag", { usuario: "jessica", largura: 375 });
  try {
    await t.page.locator("#o-pag table").waitFor();
    const r = await t.page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
    assert.ok(r, "rolagem lateral da página");
  } finally { await t.fechar(); }
});
