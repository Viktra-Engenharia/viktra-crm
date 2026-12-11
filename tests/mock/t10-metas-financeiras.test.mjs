import { test } from "node:test";
import assert from "node:assert/strict";
import { abrir } from "./helpers.mjs";

const lim = s => String(s).replace(/\u00a0/g, " ");

/* cria uma meta de Valor recebido e devolve o progresso */
function PREP() {
  window.__meta = (quem, per, ex) => { const m = Object.assign({ id: ++V.db.seq.meta, ind: "valorRecebido", quem, per: per || V.perOf("mes"), alvo: 50000, setor: "", origem: "", arq: null }, ex || {}); V.db.metas.push(m); return m; };
}

test("catálogo: grupo Financeiro e indicador Valor recebido", async () => {
  const t = await abrir("metas.html");
  try {
    const r = await t.page.evaluate(() => ({ g: V.GRUPOS, i: V.IND.valorRecebido, c: V.IND.concluidos.como, semeadas: V.db.metas.filter(m => m.ind === "valorRecebido").map(m => [m.quem, m.alvo]) }));
    assert.deepEqual(r.g, ["Prospecção", "Funil", "Fechamento", "Financeiro", "Pós-venda"]);
    assert.deepEqual(r.i, { nome: "Valor recebido", grupo: "Financeiro", rs: true, credito: "Responsável pelo orçamento", filtros: ["setor", "origem"], como: "Soma dos pagamentos registrados no período, pela data em que o dinheiro entrou. Pagamento estornado não conta." });
    assert.match(r.c, /Concluída/);
    assert.deepEqual(r.semeadas, [["empresa", 60000], ["empresa", 60000], ["empresa", 60000]]);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("baixa soma ao realizado, estorno devolve; filtros por pessoa e setor", async () => {
  const t = await abrir("metas.html", { usuario: "jessica" });
  try {
    await t.page.evaluate(PREP);
    const r = await t.page.evaluate(() => {
      const d = V.deal("ORC-221"), emp = __meta("empresa"), joao = __meta("João"), andrey = __meta("Andrey"), sol = __meta("empresa", null, { setor: "Energia Solar" });
      const ant = [emp, joao, andrey, sol].map(m => V.metaProgresso(m).feito);
      const a = V.registrarBaixa(d, 1, { em: V.off(0), valor: 4000, forma: "Pix" });
      const dep = [emp, joao, andrey, sol].map(m => V.metaProgresso(m).feito);
      const b = d.parcelas.find(p => p.n === 1).baixas.slice(-1)[0];
      const its = V.metaItens(emp).map(x => ({ txt: x.txt, href: x.href }));
      V.estornarBaixa(d, 1, b.id);
      const fim = [emp, joao, andrey, sol].map(m => V.metaProgresso(m).feito);
      return { a, ant, dep, fim, its, resp: d.resp, setor: d.setor };
    });
    assert.deepEqual(r.a, { ok: true });
    assert.deepEqual(r.dep.map((v, i) => v - r.ant[i]), [4000, 4000, 0, 0]);
    assert.deepEqual(r.fim, r.ant);
    const it = r.its.find(x => x.txt.startsWith("ORC-221/P1 · Pix · "));
    assert.ok(it, JSON.stringify(r.its));
    assert.match(it.href, /orcamento\.html\?id=ORC-221&tab=pag/);
  } finally { await t.fechar(); }
});

test("previsto: inclui vencidas no mês atual, não no futuro; pagar sobe feito e desce previsto", async () => {
  const t = await abrir("metas.html", { usuario: "jessica" });
  try {
    await t.page.evaluate(PREP);
    const r = await t.page.evaluate(() => {
      const emp = __meta("empresa"), fut = __meta("empresa", V.perShift(V.perOf("mes"), 1)), out = __meta("empresa", null, { ind: "valorFechado" });
      const d = V.deal("ORC-215"), p0 = V.metaProgresso(emp), f0 = V.metaProgresso(fut);
      const venc = V.aReceber().filter(x => x.d.id === "ORC-215" && x.p.venc < V.off(0)).reduce((t, x) => t + x.saldo, 0);
      V.registrarBaixa(d, 2, { em: V.off(0), valor: 2500, forma: "Pix" });
      const p1 = V.metaProgresso(emp);
      const [fa, fb] = V.perRange(V.perShift(V.perOf("mes"), 1)), esperado = V.aReceber().filter(x => x.p.venc >= V.iso(fa) && x.p.venc < V.iso(fb)).reduce((t, x) => t + V.cents(x.saldo), 0) / 100;
      return { venc, esperado, p0: [p0.feito, p0.previsto], p1: [p1.feito, p1.previsto], fut: f0.previsto, outro: V.metaProgresso(out).previsto };
    });
    assert.equal(r.venc, 6000);
    assert.ok(r.p0[1] >= 6000);
    assert.equal(r.p1[0] - r.p0[0], 2500); assert.equal(r.p0[1] - r.p1[1], 2500);
    assert.equal(r.outro, null);
    assert.equal(typeof r.fut, "number");
    assert.equal(r.fut, r.esperado);
  } finally { await t.fechar(); }
});

test("linha da meta mostra previsto e Valor fechado mostra já recebido", async () => {
  const t = await abrir("metas.html", { usuario: "jessica" });
  try {
    await t.page.evaluate(PREP);
    const r = await t.page.evaluate(() => {
      const emp = __meta("empresa"), vf = V.db.metas.find(m => m.ind === "valorFechado" && m.quem === "empresa" && m.per === V.perOf("mes") && !m.setor);
      const pr = V.metaProgresso(vf), soma = pr.its.reduce((t, x) => t + Math.round(V.pgto(x.d).pago * 100), 0) / 100;
      return { html: V.metaLinha(emp), htmlVf: V.metaLinha(vf), soma, pr: V.metaProgresso(emp).previsto, n: pr.its.length };
    });
    assert.match(lim(r.html), /previsto até o fim do período: R\$/);
    assert.match(r.html, /<b[ >]/);
    assert.match(lim(r.htmlVf), new RegExp(`já recebido ${lim(new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(r.soma)).replace(/[$.]/g, "\\$&")}`));
  } finally { await t.fechar(); }
});

test("metas.html e index.html abrem sem erro e mostram a meta nova", async () => {
  for (const url of ["metas.html", "index.html"]) {
    const t = await abrir(url, { usuario: "jessica" });
    try {
      await t.page.waitForSelector(".meta");
      const txt = await t.page.evaluate(() => document.body.innerText);
      assert.match(txt, /Valor recebido/, url);
      assert.deepEqual(t.erros, [], url);
    } finally { await t.fechar(); }
  }
});
