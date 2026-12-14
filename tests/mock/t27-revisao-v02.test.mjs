import { test } from "node:test";
import assert from "node:assert/strict";
import { abrir } from "./helpers.mjs";

const lim = s => String(s).replace(/\s+/g, " ").trim();
const texto = async (t, sel) => lim(await t.page.locator(sel).first().textContent());
const toastTxt = t => t.page.locator(".toast").last().textContent().then(lim);
const como = (page, usuario) => page.evaluate(u => { const k = Object.keys(sessionStorage).find(x => x.endsWith("-sessao")); sessionStorage.setItem(k, JSON.stringify({ usuario: u, em: Date.now(), ate: null })); }, usuario);
const abreMenu = t => t.page.locator("details.more summary").first().click();
const salvar = t => t.page.locator(".modal-bg .foot button:not([data-x])").click();
/* segunda aba do mesmo contexto (mesmos dados), como a pessoa indicada */
async function outraAba(t, url, usuario) {
  const o = await t.page.context().newPage();
  await o.goto(new URL(url, t.page.url()).href); await o.waitForLoadState("load");
  if (usuario) { await como(o, usuario); await o.reload(); }
  return o;
}

test("27.01 autorizar avanço: se a falta mudou com a janela aberta, recusa sem gravar, atualiza os valores e mantém a justificativa", async () => {
  const t = await abrir("orcamento.html?id=ORC-215&tab=custos", { usuario: "andrey" });
  try {
    await t.page.locator("#f-aut").click();
    await t.page.locator("textarea[name=mot]").fill("Cliente já assinou");
    const antes = await t.page.evaluate(() => V.fluxoProjeto(V.deal("ORC-215")));
    assert.ok(antes.falta > 0);
    const o = await outraAba(t, "orcamento.html?id=ORC-215&tab=custos");
    assert.deepEqual(await o.evaluate(() => V.salvarCompra(V.deal("ORC-215"), { desc: "Exemplo: extra", valor: 5000, prev: V.off(1) })), { ok: true });
    await t.page.waitForFunction(() => V.db.custos["ORC-215"].compras.some(k => k.desc === "Exemplo: extra"));
    const agora = await t.page.evaluate(() => V.fluxoProjeto(V.deal("ORC-215")));
    assert.notEqual(agora.falta, antes.falta);
    /* chamada direta com visto velho */
    const f = await t.page.evaluate(() => { const d = V.deal("ORC-215"), g = V.fluxoProjeto(d); return { r: V.autorizarAvanco(d, "x", { falta: g.falta + 1, faltaEm: g.faltaEm }), R: V.fluxoFmt.R(g.falta), dmy: V.fluxoFmt.dmy(g.faltaEm) }; });
    assert.deepEqual(f.r, { ok: false, erro: `A falta mudou para ${f.R} em ${f.dmy} enquanto esta janela estava aberta. Confira e autorize de novo.` });
    await salvar(t);
    assert.match(await toastTxt(t), /^A falta mudou para R\$.* em \d\d\/\d\d\/\d{4} enquanto esta janela estava aberta\. Confira e autorize de novo\.$/);
    assert.equal(await t.page.locator(".modal-bg").count(), 1);
    assert.equal(await t.page.locator("textarea[name=mot]").inputValue(), "Cliente já assinou");
    assert.equal(await texto(t, "#am-falta"), lim(f.R));
    assert.equal(await texto(t, "#am-em"), lim(f.dmy));
    assert.equal(await t.page.evaluate(() => (V.db.custos["ORC-215"].decisoes || []).length), 0);
    await salvar(t);
    assert.equal(await toastTxt(t), "Avanço autorizado.");
    assert.equal(await t.page.evaluate(() => V.db.custos["ORC-215"].decisoes.length), 1);
    /* sem visto: como antes */
    assert.deepEqual(await t.page.evaluate(() => V.autorizarAvanco(V.deal("ORC-215"), "de novo").ok), true);
    await o.close();
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

for (const [que, abre, botao, metodo] of [["cobrança", "cobrancaForm", "Registrar cobrança", "registrarCobranca"], ["baixa", "baixaForm", "Registrar pagamento", "registrarBaixa"]]) {
  test(`27.02 ${que}: se as parcelas foram renumeradas com a janela aberta, recusa sem gravar`, async () => {
    const t = await abrir("orcamento.html?id=ORC-214&tab=pag", { usuario: "jessica" });
    try {
      const n = 3;
      await t.page.locator(`[data-${que === "baixa" ? "baixa" : "cobr"}="${n}"]`).click();
      const antes = await t.page.evaluate(() => JSON.stringify([V.db.deals.find(d => d.id === "ORC-214").parcelas, V.db.hist.length]));
      const o = await outraAba(t, "orcamento.html?id=ORC-214&tab=pag");
      /* a parcela 2 passa a vencer depois da 4: a antiga 3 vira 2 */
      const r = await o.evaluate(() => { const d = V.deal("ORC-214"), l = d.parcelas.map(p => ({ n: p.n, forma: p.forma, valor: p.valor, venc: p.venc })); l[1].venc = V.addMeses(l[3].venc, 1); return V.salvarParcelas(d, l); });
      assert.deepEqual(r, { ok: true });
      await t.page.waitForFunction(() => V.deal("ORC-214").parcelas[1].venc !== V.deal("ORC-214").parcelas[2].venc && V.db.hist.length > 0 && V.deal("ORC-214").parcelas[2].n === 3 && V.deal("ORC-214").parcelas[1].cobrada === undefined);
      const mudou = await t.page.evaluate(() => JSON.stringify([V.db.deals.find(d => d.id === "ORC-214").parcelas, V.db.hist.length]));
      assert.notEqual(mudou, antes);
      await salvar(t);
      assert.equal(await toastTxt(t), "As parcelas mudaram enquanto esta janela estava aberta. Feche e abra de novo.");
      assert.equal(await t.page.locator(".modal-bg").count(), 1);
      const sem = await t.page.evaluate(() => JSON.stringify([V.db.deals.find(d => d.id === "ORC-214").parcelas, V.db.hist.length]));
      assert.equal(sem, mudou, "nada gravado");
      /* chamada direta com visto velho e com visto certo */
      const x = await t.page.evaluate(m => { const d = V.deal("ORC-214"), p = d.parcelas.find(q => q.n === 3); return [V[m](d, 3, { valor: 1, visto: { venc: "2000-01-01", valor: p.valor } }), V[m](d, 3, { valor: 1, visto: { venc: p.venc, valor: p.valor + 1 } })]; }, metodo);
      for (const r of x) assert.deepEqual(r, { ok: false, erro: "As parcelas mudaram enquanto esta janela estava aberta. Feche e abra de novo." });
      await o.close();
      assert.deepEqual(t.erros, []);
    } finally { await t.fechar(); }
  });
}

test("27.03 perfil mudado em outra aba: a tela recarrega sem dado de cobrança (Jessica) nem de custos (Ricardo, com janela aberta)", async () => {
  const t = await abrir("orcamentos.html?ver=ganha", { usuario: "jessica" });
  try {
    await t.page.locator("#g-resumo").waitFor();
    assert.match(await texto(t, "#g-resumo"), /Recebido.*A receber/);
    assert.equal(await t.page.locator("th", { hasText: "Pago" }).count(), 1);
    const o = await outraAba(t, "equipe.html", "andrey");
    assert.equal((await o.evaluate(() => V.salvarConta("jessica", { cobranca: false }))).ok, true);
    await t.page.waitForFunction(() => { const e = document.querySelector("#g-resumo"); return e && !/Recebido/.test(e.textContent); }, null, { timeout: 8000 }); /* durante o recarregamento o elemento pode não existir */
    const pg = await texto(t, "#page");
    assert.doesNotMatch(pg, /Recebido|A receber|Vencido/);
    assert.equal(await t.page.locator("th", { hasText: "Pago" }).count(), 0);
    assert.match(t.page.url(), /ver=ganha/);
    assert.deepEqual(t.erros, []);
    await o.close();
  } finally { await t.fechar(); }
  const r = await abrir("orcamento.html?id=ORC-215&tab=custos", { usuario: "ricardo" });
  try {
    await r.page.locator("#c-est").click();
    assert.equal(await r.page.locator(".modal-bg").count(), 1);
    const o = await outraAba(r, "equipe.html", "andrey");
    assert.deepEqual((await o.evaluate(() => V.salvarConta("ricardo", { diretoria: false }))).ok, true);
    await r.page.waitForFunction(() => document.querySelectorAll(".modal-bg").length === 0 && !document.querySelector("#o-custos"), null, { timeout: 8000 });
    assert.equal(await r.page.evaluate(() => V.ehDiretoria()), false);
    assert.doesNotMatch(await texto(r, "body"), /Custo estimado|Fluxo do projeto/);
    assert.deepEqual(r.erros, []);
    await o.close();
  } finally { await r.fechar(); }
});

test("27.04 valor alterado em ganho com parcelas: aviso a quem salva e alerta só para Cobrança e Diretoria", async () => {
  const t = await abrir("orcamento.html?id=ORC-214", { usuario: "joao" });
  try {
    await abreMenu(t); await t.page.locator("#ed").click();
    await t.page.locator("input[name=valor]").fill("50000");
    await salvar(t);
    assert.equal(await toastTxt(t), "Valor alterado. Avise a Cobrança: a forma de pagamento precisa ser ajustada.");
    const vis = u => t.page.evaluate(x => { const k = Object.keys(sessionStorage).find(y => y.endsWith("-sessao")); sessionStorage.setItem(k, JSON.stringify({ usuario: x, em: Date.now(), ate: null })); return V.alerts("comercial").filter(a => /não somam/.test(a.reason)).map(a => [a.sev, a.reason, a.href]); }, u);
    assert.deepEqual(await vis("joao"), []);
    assert.deepEqual(await vis("vitor"), []);
    for (const u of ["jessica", "andrey"]) assert.deepEqual(await vis(u), [["Alta", "As parcelas do ORC-214 não somam o valor do orçamento", "orcamento.html?id=ORC-214&tab=pag"]]);
    /* quem pode cobrar, em outro formulário */
    await t.page.evaluate(() => { const k = Object.keys(sessionStorage).find(y => y.endsWith("-sessao")); sessionStorage.setItem(k, JSON.stringify({ usuario: "jessica", em: Date.now(), ate: null })); });
    await t.ir("orcamento.html?id=ORC-214");
    await abreMenu(t); await t.page.locator("#ed").click();
    await t.page.locator("input[name=valor]").fill("47000");
    await salvar(t);
    assert.equal(await t.page.evaluate(() => V.pgto(V.deal("ORC-214")).difere), false);
    assert.notEqual(await toastTxt(t), "Valor alterado. Ajuste a forma de pagamento: as parcelas não somam o novo valor.");
    await abreMenu(t); await t.page.locator("#ed").click();
    await t.page.locator("input[name=valor]").fill("52000");
    await salvar(t);
    assert.equal(await toastTxt(t), "Valor alterado. Ajuste a forma de pagamento: as parcelas não somam o novo valor.");
    /* driveForm */
    await t.page.evaluate(() => V.driveForm(V.deal("ORC-214"), () => {}));
    await t.page.locator("input[name=valor]").fill("53000");
    await salvar(t);
    assert.equal(await toastTxt(t), "Valor alterado. Ajuste a forma de pagamento: as parcelas não somam o novo valor.");
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("27.05 com compras concluídas não dá para mudar o custo estimado, nem pela tela", async () => {
  const t = await abrir("orcamento.html?id=ORC-215&tab=custos", { usuario: "andrey" });
  try {
    const r = await t.page.evaluate(() => {
      const d = V.deal("ORC-215"), c = V.db.custos[d.id];
      c.compras.filter(k => !k.arq && !k.real).forEach(k => V.realizarCompra(d, k.id, { valor: k.valor, em: V.off(0) }));
      const fim = V.concluirCompras(d, true); const est = c.est;
      return { fim, est, r: V.salvarEstimado(d, 1234), depois: V.db.custos[d.id].est, tem: !!c.concluidas };
    });
    assert.equal(r.tem, true, JSON.stringify(r));
    assert.deepEqual(r.r, { ok: false, erro: "Reabra as compras antes." });
    assert.equal(r.depois, r.est);
    await t.ir("orcamento.html?id=ORC-215&tab=custos");
    await t.page.locator("#c-fim[data-reabrir]").waitFor();
    assert.equal(await t.page.locator("#c-est").count(), 0);
    await t.page.locator("#c-fim").click();
    if (await t.page.locator(".modal-bg").count()) await salvar(t);
    await t.page.locator("#c-est").waitFor();
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("27.06 quem não é Diretoria vê a tela do fluxo sem subtítulo e sem descrição no tutorial", async () => {
  const t = await abrir("fluxo.html", { usuario: "joao" });
  try {
    await t.page.locator("#f-recusa").waitFor();
    assert.equal(await t.page.locator(".pagehead p.muted").count(), 0);
    assert.doesNotMatch(await texto(t, "body"), /o que entra e o que sai/i);
    await t.page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith("viktra-crm-tutorial")).forEach(k => localStorage.removeItem(k)));
    await t.page.locator("#help").click();
    const pop = t.page.locator(".tour-pop"); await pop.waitFor();
    const x = lim(await pop.textContent());
    assert.match(x, /Esta tela é só da Diretoria\./);
    assert.doesNotMatch(x, /Fluxo dos projetos/);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("27.07 voltar do navegador (página guardada): recarrega como a pessoa atual", async () => {
  const t = await abrir("orcamentos.html?ver=ganha", { usuario: "jessica" });
  try {
    await t.page.locator("#g-resumo").waitFor();
    await t.page.evaluate(() => { window.__marca = 1; const k = Object.keys(sessionStorage).find(y => y.endsWith("-sessao")); sessionStorage.setItem(k, JSON.stringify({ usuario: "joao", em: Date.now(), ate: null })); });
    await t.page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: false })));
    await t.page.waitForTimeout(500);
    assert.equal(await t.page.evaluate(() => window.__marca), 1, "sem persisted não recarrega");
    const nav = t.page.waitForNavigation();
    await t.page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
    await nav; await t.page.waitForLoadState("load");
    assert.equal(await t.page.evaluate(() => window.__marca), undefined);
    assert.equal(await t.page.evaluate(() => V.actor()), "João");
    assert.doesNotMatch(await texto(t, "#g-resumo"), /Recebido/);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("27.08 valores negativos do fluxo não quebram entre o sinal e R$, e a página não rola para o lado em 375 px", async () => {
  const t = await abrir("fluxo.html", { usuario: "andrey", largura: 375 });
  try {
    for (const url of ["fluxo.html", "orcamento.html?id=ORC-215&tab=custos"]) {
      await t.ir(url);
      await t.page.locator("#f-projetos, #o-fluxo").first().waitFor();
      const r = await t.page.evaluate(() => {
        const out = [];
        document.querySelectorAll("td").forEach(td => { if (/-\s?R\$/.test(td.textContent)) { const rg = document.createRange(); rg.selectNodeContents(td); out.push({ ws: getComputedStyle(td).whiteSpace + "/" + [...td.querySelectorAll("*")].map(e => getComputedStyle(e).whiteSpace).join(","), linhas: new Set([...rg.getClientRects()].map(q => Math.round(q.top))).size }); } });
        return { out, cabe: document.documentElement.scrollWidth <= 375 && document.body.scrollWidth <= 375 };
      });
      assert.ok(r.out.length > 0, url + ": sem valor negativo para conferir");
      for (const c of r.out) { assert.match(c.ws, /^nowrap/, url + " " + c.ws); assert.equal(c.linhas, 1, url + ": quebrou"); }
      assert.equal(r.cabe, true, url);
    }
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});
