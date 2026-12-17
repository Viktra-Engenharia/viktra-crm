import { test } from "node:test";
import assert from "node:assert/strict";
import { abrir } from "./helpers.mjs";

const lim = s => s.replace(/\s+/g, " ").trim();

test("jornada: gerar orçamento, combinar, enviar, ganhar, receber, ver a meta subir e tocar o projeto", async () => {
  const t = await abrir("index.html", { usuario: "jessica" });
  const p = t.page, ok = () => p.locator(".modal .foot .btn:not(.ghost)").click();
  const txt = async sel => lim(await p.locator(sel).first().textContent());
  const recebido = () => p.evaluate(() => V.metaProgresso(V.db.metas.find(m => m.ind === "valorRecebido" && m.per === V.perOf("mes"))).feito);
  try {
    const antes = await recebido();

    await t.ir("orcamentos.html");
    await p.click("#gerar");
    await p.selectOption("select[name=cli]", "__novo");
    await p.fill("input[name=p_nome]", "Padaria Exemplo Nova");
    await p.selectOption("select[name=local]", "__novo");
    await p.fill("input[name=l_end]", "Rua Exemplo, 10");
    await p.fill("input[name=titulo]", "Solar padaria nova");
    await p.fill("input[name=valor]", "10000");
    await ok();
    await p.waitForURL(/orcamento\.html\?id=ORC-225/);

    await p.click("[data-tab=pag]");
    await p.click("#ed-pag");
    const hoje = await p.evaluate(() => V.off(0));
    await p.fill(".modal input[name=valor]", "1000");
    await p.fill(".modal input[name=venc]", hoje);
    await p.click("#pf-add");
    await p.selectOption(".modal select[name=forma]", "Boleto");
    await p.fill(".modal input[name=vezes]", "3");
    await p.click("#pf-add");
    await ok();
    assert.match(await txt("#o-info"), /Pix 1x R\$ 1\.000,00 \+ Boleto 3x R\$ 9\.000,00/);

    await p.click("#nv");
    await p.fill(".modal input[name=link]", "https://drive.google.com/exemplo");
    await p.selectOption(".modal select[name=temp]", "Quente");
    await ok();
    assert.equal(await p.evaluate(() => V.deal("ORC-225").stage), "Em negociação");

    await p.click("#win");
    await ok(); /* sem contrato assinado não vira projeto */
    assert.equal(await p.evaluate(() => V.deal("ORC-225").status), "aberta");
    await p.click("#req-ct");
    const cima = p.locator(".modal-bg").last();
    await cima.locator("input[name=assinado]").fill(hoje);
    await cima.locator(".foot .btn:not(.ghost)").click();
    await ok();
    await p.locator("#o-pag [data-baixa]").first().waitFor();
    await p.locator("#o-pag [data-baixa]").first().click();
    await p.fill(".modal input[name=valor]", "600.50");
    await ok();
    assert.match(await txt("#o-pag"), /Pago parcialmente/);
    assert.match(await txt("#o-pag"), /R\$ 600,50 de R\$ 10\.000,00/);

    await t.ir("index.html");
    assert.equal(await recebido(), antes + 600.5);
    assert.match(await txt("#w-metas"), /Valor fechado/);
    await t.ir("metas.html");
    assert.match(await txt("#m-quadro"), /Valor recebido/);

    const proj = await p.evaluate(() => V.deal("ORC-225").projeto);
    await t.ir("projeto.html?id=" + proj);
    assert.equal(await p.locator("#contrato").count(), 0); /* o projeto já nasce com o contrato */
    await p.click("#agendar");
    await ok();
    assert.equal(await p.evaluate(c => V.projeto(c).p.sit, proj), "Agendada");
    await p.click("[data-tab=obs]");
    await p.fill("#nova-obs", "Entrar pelo portão lateral");
    await p.click("#add-obs");
    assert.match(await txt("#p-obs .notes"), /Entrar pelo portão lateral/);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});
