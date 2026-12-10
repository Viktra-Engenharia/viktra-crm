import { test } from "node:test";
import assert from "node:assert/strict";
import { abrir } from "./helpers.mjs";

const QUATRO = ["Aguardando agendamento", "Agendada", "Em andamento", "Concluída"];

test("SITUACOES tem as quatro opções", async () => {
  const t = await abrir("projetos.html");
  try {
    assert.deepEqual(await t.page.evaluate(() => V.SITUACOES), QUATRO);
    const fora = await t.page.evaluate(() => V.db.locais.flatMap(o => o.projetos).map(p => p.sit).filter(s => !V.SITUACOES.includes(s)));
    assert.deepEqual(fora, []);
  } finally { await t.fechar(); }
});

test("projeto sem contrato não agenda", async () => {
  const t = await abrir("projeto.html?id=OBR-103-PRO-03");
  try {
    const sit = t.page.locator("#sit");
    await sit.waitFor();
    assert.equal(await sit.locator("option").count(), 4);
    await sit.selectOption("Em andamento");
    await t.page.locator("#toast, .toast").filter({ hasText: "Primeiro registre o contrato assinado." }).first().waitFor({ timeout: 3000 });
    assert.equal(await t.page.locator("#sit").inputValue(), "Aguardando agendamento");
    assert.equal(await t.page.evaluate(() => V.projeto("OBR-103-PRO-03").p.sit), "Aguardando agendamento");
  } finally { await t.fechar(); }
});

test("contrato assinado libera o agendamento", async () => {
  const t = await abrir("pv-hoje.html");
  try {
    const ct = t.page.locator('#h-contratos [data-ct="OBR-103-PRO-03"]');
    await ct.waitFor();
    assert.equal(await t.page.locator('#h-agendar [data-ag="OBR-103-PRO-03"]').count(), 0);
    await ct.click();
    await t.page.locator('#h-agendar [data-ag="OBR-103-PRO-03"]').waitFor();
    assert.equal(await t.page.locator('#h-contratos [data-ct="OBR-103-PRO-03"]').count(), 0);
    assert.equal(await t.page.evaluate(() => V.projeto("OBR-103-PRO-03").p.sit), "Aguardando agendamento");
  } finally { await t.fechar(); }
});

test("número do painel bate com a lista", async () => {
  const t = await abrir("pv-painel.html");
  try {
    const kpi = t.page.locator('a.kpi[href="projetos.html?sit=Aguardando%20agendamento"] .num');
    await kpi.waitFor();
    const n = +(await kpi.textContent());
    await t.ir("projetos.html?sit=Aguardando%20agendamento");
    await t.page.locator("table").first().waitFor();
    const linhas = await t.page.locator("table tr.click").count();
    assert.ok(n > 0);
    assert.equal(linhas, n);
  } finally { await t.fechar(); }
});

test("cancelado virou arquivado", async () => {
  const t = await abrir("projetos.html");
  try {
    assert.equal(await t.page.evaluate(() => V.projeto("OBR-040-PRO-02").p.arq.mot), "Cancelado pelo cliente");
  } finally { await t.fechar(); }
});
