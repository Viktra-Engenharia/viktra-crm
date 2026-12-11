import { test } from "node:test";
import assert from "node:assert/strict";
import { abrir } from "./helpers.mjs";

const lim = s => String(s).replace(/\s+/g, " ").trim();
const ids = t => t.page.$$eval("table tr[data-href]", els => els.map(e => e.dataset.href.split("id=")[1]).sort());
const kpis = async t => (await t.page.$$eval("#g-resumo .kpi", els => els.map(e => [e.querySelector(".lbl").textContent, e.querySelector(".num").textContent]))).map(([a, b]) => [lim(a), lim(b)]);
const cartoes = t => t.page.locator(".dcard").count();

test("?ver=ganha: faixa com Fechado, Recebido, A receber e Vencido", async () => {
  const t = await abrir("orcamentos.html?ver=ganha", { usuario: "jessica" });
  try {
    await t.page.locator("#g-resumo").waitFor();
    const k = await kpis(t);
    assert.equal(k[0][0], "Fechado"); assert.equal(k[0][1], "R$ 186.500,00");
    assert.equal(k[1][0], "Recebido"); assert.equal(k[1][1], "R$ 73.000,00");
    assert.equal(k[2][0], "A receber"); assert.equal(k[2][1], "R$ 113.500,00");
    assert.match(k[3][0], /^Vencido/); assert.match(k[3][0], /já incluído em A receber/);
    assert.equal(k[3][1], "R$ 6.000,00");
    assert.equal(await t.page.locator("#f-pag option").count(), 6);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("filtro Pago parcialmente: ORC-214 e ORC-215, faixa soma só os dois", async () => {
  const t = await abrir("orcamentos.html?ver=ganha", { usuario: "jessica" });
  try {
    await t.page.locator("#f-pag").selectOption("parcial");
    await t.page.locator("table tr[data-href]").first().waitFor();
    assert.deepEqual(await ids(t), ["ORC-214", "ORC-215"]);
    const k = await kpis(t);
    assert.equal(k[0][1], "R$ 135.000,00");
    assert.equal(k[1][1], "R$ 49.000,00");
    assert.equal(k[2][1], "R$ 86.000,00");
    assert.equal(k[3][1], "R$ 6.000,00");
  } finally { await t.fechar(); }
});

test("filtro Com parcela vencida: só ORC-215", async () => {
  const t = await abrir("orcamentos.html?ver=ganha", { usuario: "jessica" });
  try {
    await t.page.locator("#f-pag").selectOption("atrasado");
    await t.page.locator("table tr[data-href]").first().waitFor();
    assert.deepEqual(await ids(t), ["ORC-215"]);
    assert.equal((await kpis(t))[3][1], "R$ 6.000,00");
  } finally { await t.fechar(); }
});

test("filtro Sem forma de pagamento: só ORC-222", async () => {
  const t = await abrir("orcamentos.html?ver=ganha", { usuario: "jessica" });
  try {
    await t.page.locator("#f-pag").selectOption("sem");
    await t.page.locator("table tr[data-href]").first().waitFor();
    assert.deepEqual(await ids(t), ["ORC-222"]);
    assert.equal((await kpis(t))[0][1], "R$ 18.000,00");
  } finally { await t.fechar(); }
});

test("?ver=ganha&pag=atrasado abre já filtrado", async () => {
  const t = await abrir("orcamentos.html?ver=ganha&pag=atrasado", { usuario: "jessica" });
  try {
    await t.page.locator("table tr[data-href]").first().waitFor();
    assert.equal(await t.page.locator("#f-pag").inputValue(), "atrasado");
    assert.deepEqual(await ids(t), ["ORC-215"]);
  } finally { await t.fechar(); }
});

test("valor desconhecido em ?pag= é ignorado", async () => {
  const t = await abrir("orcamentos.html?ver=ganha&pag=xyz", { usuario: "jessica" });
  try {
    await t.page.locator("table tr[data-href]").first().waitFor();
    assert.equal(await t.page.locator("#f-pag").inputValue(), "");
    assert.equal((await ids(t)).length, 5);
  } finally { await t.fechar(); }
});

test("em Em andamento não há filtro de pagamento nem faixa, e ele não esconde cartões", async () => {
  const t = await abrir("orcamentos.html", { usuario: "jessica" });
  try {
    await t.page.locator(".dcard").first().waitFor();
    const sem = await cartoes(t);
    assert.equal(await t.page.locator("#f-pag").count(), 0);
    assert.equal(await t.page.locator("#g-resumo").count(), 0);
    await t.ir("orcamentos.html?pag=sem");
    await t.page.locator(".dcard").first().waitFor();
    assert.equal(await cartoes(t), sem);
    assert.equal(await t.page.locator("#f-pag").count(), 0);
  } finally { await t.fechar(); }
});

test("trocar Ganhos → Em andamento → Ganhos mantém a tela", async () => {
  const t = await abrir("orcamentos.html?ver=ganha&pag=parcial", { usuario: "jessica" });
  try {
    await t.page.locator("#g-resumo").waitFor();
    await t.page.locator('#ver button[data-ver="aberta"]').click();
    await t.page.locator(".kanban").waitFor();
    assert.equal(await t.page.locator("#f-pag").count(), 0);
    await t.page.locator('#ver button[data-ver="ganha"]').click();
    await t.page.locator("#g-resumo").waitFor();
    assert.equal(await t.page.locator("#f-pag").inputValue(), "parcial");
    assert.deepEqual(await ids(t), ["ORC-214", "ORC-215"]);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("limpar filtros também limpa o filtro de pagamento", async () => {
  const t = await abrir("orcamentos.html?ver=ganha&pag=sem", { usuario: "jessica" });
  try {
    await t.page.locator("table tr[data-href]").first().waitFor();
    assert.deepEqual(await ids(t), ["ORC-222"]);
    await t.page.locator("#limpar").click();
    assert.equal(await t.page.locator("#f-pag").inputValue(), "");
    assert.equal((await ids(t)).length, 5);
  } finally { await t.fechar(); }
});

test("colunas Pago e Pagamento na lista de ganhos", async () => {
  const t = await abrir("orcamentos.html?ver=ganha", { usuario: "jessica" });
  try {
    await t.page.locator("table tr[data-href]").first().waitFor();
    const cab = lim(await t.page.locator("table th").allTextContents().then(a => a.join("|")));
    assert.match(cab, /Valor\|Pago\|Pagamento/);
    const linha = lim(await t.page.locator('table tr[data-href="orcamento.html?id=ORC-215"]').textContent());
    assert.match(linha, /R\$ 32\.000,00/);
    assert.match(linha, /Pago parcialmente/);
    assert.match(linha, /1 vencida/);
  } finally { await t.fechar(); }
});
