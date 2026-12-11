import { test } from "node:test";
import assert from "node:assert/strict";
import { abrir } from "./helpers.mjs";

const lim = s => String(s).replace(/\s+/g, " ").trim();
const texto = async (t, sel) => lim(await t.page.locator(sel).first().textContent());
const lim2 = s => s.replace(/\u00a0/g, " ");
const salvar = t => t.page.locator(".modal button:not([data-x])").click();
const AVISO = "Saldo dos projetos. Não é o saldo bancário e não inclui mão de obra.";
const off = (t, n) => t.page.evaluate(n => V.off(n), n);
/* data como aparece na tela: DD/MM/AAAA */
const dmy = async (t, n) => { const s = await off(t, n); return `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`; };
const linhasDaTela = (t, sel) => t.page.locator(sel).evaluateAll(rs => rs.map(r => [...r.cells].map(c => c.textContent.replace(/\s+/g, " ").trim())));

/* caso do critério: orçamento ganho ORC-222 (18.000): entrada de 6.000 recebida há 3 dias, compra de 10.000 em 10 dias, 12.000 a receber em 20 dias */
const MONTAR = () => {
  const d = V.deal("ORC-222");
  return [
    V.salvarParcelas(d, [{ forma: "Pix", valor: 6000, venc: V.off(-3) }, { forma: "Boleto", valor: 12000, venc: V.off(20) }]),
    V.registrarBaixa(d, 1, { valor: 6000, em: V.off(-3), forma: "Pix" }),
    V.salvarEstimado(d, 10000),
    V.salvarCompra(d, { desc: "Exemplo: módulos e inversor", valor: 10000, prev: V.off(10) }),
  ];
};
const FLX = () => { const f = V.fluxoProjeto(V.deal("ORC-222")); return { saldoHoje: f.saldoHoje, falta: f.falta, faltaEm: f.faltaEm, vencido: f.vencido, incompleto: f.incompleto, linhas: f.linhas.map(l => [l.data, l.entrada, l.saida, l.saldo, l.previsto]) }; };
const montar = async t => { const r = await t.page.evaluate(MONTAR); r.forEach((x, i) => assert.deepEqual(x, { ok: true }, "passo " + i)); };

test("02.03.2 02.03.3 entrada de 6.000 e compra de 10.000 antes do próximo recebimento: falta de 4.000 na data da compra", async () => {
  const t = await abrir("orcamento.html?id=ORC-222&tab=custos", { usuario: "andrey" });
  try {
    await montar(t);
    const [h3, d10, d20] = [await off(t, -3), await off(t, 10), await off(t, 20)];
    assert.deepEqual(await t.page.evaluate(FLX), {
      saldoHoje: 600000, falta: 400000, faltaEm: d10, vencido: 0, incompleto: [],
      linhas: [[h3, 600000, 0, 600000, false], [d10, 0, 1000000, -400000, true], [d20, 1200000, 0, 800000, true]],
    });
    await t.ir("orcamento.html?id=ORC-222&tab=custos");
    await t.page.locator("#o-fluxo").waitFor();
    assert.equal(await texto(t, "#o-fluxo h3"), "Fluxo do projeto");
    assert.equal(await texto(t, "#f-aviso"), AVISO);
    assert.equal(await texto(t, "#f-sit"), `Falta de R$ 4.000,00 em ${await dmy(t, 10)}`);
    assert.equal(await t.page.evaluate(() => !!(document.querySelector("#o-custos").compareDocumentPosition(document.querySelector("#o-fluxo")) & Node.DOCUMENT_POSITION_FOLLOWING)), true, "abaixo das compras");
    assert.deepEqual(await linhasDaTela(t, "#o-fluxo tr[data-f-lin]"), [
      [await dmy(t, -3), "Recebido: parcela 1 (Pix)", "R$ 6.000,00", "—", "R$ 6.000,00", "realizado"],
      [await dmy(t, 10), "Compra prevista: Exemplo: módulos e inversor", "—", "R$ 10.000,00", "-R$ 4.000,00", "previsto"],
      [await dmy(t, 20), "A receber: parcela 2 (Boleto)", "R$ 12.000,00", "—", "R$ 8.000,00", "previsto"],
    ]);
    assert.deepEqual(await t.page.locator("#o-fluxo thead th").allTextContents(), ["Data", "Descrição", "Entrada", "Saída", "Saldo", "Situação"]);
    assert.equal(await t.page.locator("#f-venc").count(), 0);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.03.4 adiar a compra para depois do recebimento zera a falta (pela tela); adiar a parcela recria", async () => {
  const t = await abrir("orcamento.html?id=ORC-222&tab=custos", { usuario: "andrey" });
  try {
    await montar(t);
    await t.ir("orcamento.html?id=ORC-222&tab=custos");
    await t.page.locator("#f-sit").waitFor();
    assert.match(await texto(t, "#f-sit"), /^Falta de R\$ 4\.000,00/);
    await t.page.locator("[data-c-ed]").first().click();
    await t.page.locator(".modal input[name=prev]").fill(await off(t, 25));
    await salvar(t);
    assert.equal(await texto(t, "#f-sit"), "Sem falta de caixa prevista");
    assert.equal(await t.page.locator("#f-aut").count(), 0);
    const ok = await t.page.evaluate(() => V.fluxoProjeto(V.deal("ORC-222")));
    assert.equal(ok.falta, 0); assert.equal(ok.faltaEm, null);
    assert.deepEqual(ok.linhas.map(l => l.saldo), [600000, 1800000, 800000]);
    /* adiar a parcela de 12.000 para depois da compra */
    const r = await t.page.evaluate(() => V.salvarParcelas(V.deal("ORC-222"), [{ n: 1, forma: "Pix", valor: 6000, venc: V.off(-3) }, { n: 2, forma: "Boleto", valor: 12000, venc: V.off(30) }]));
    assert.deepEqual(r, { ok: true });
    const f = await t.page.evaluate(FLX);
    assert.equal(f.falta, 400000); assert.equal(f.faltaEm, await off(t, 25));
    await t.ir("orcamento.html?id=ORC-222&tab=custos");
    assert.equal(await texto(t, "#f-sit"), `Falta de R$ 4.000,00 em ${await dmy(t, 25)}`);
    assert.equal(await t.page.locator("#f-aut").count(), 1);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.03.4 compra prevista que já passou da data conta hoje", async () => {
  const t = await abrir("orcamento.html?id=ORC-222", { usuario: "andrey" });
  try {
    await montar(t);
    const r = await t.page.evaluate(() => { const x = V.salvarCompra(V.deal("ORC-222"), { id: 1, desc: "Exemplo: módulos e inversor", valor: 10000, prev: V.off(-5) }); return [x, V.fluxoProjeto(V.deal("ORC-222"))]; });
    assert.deepEqual(r[0], { ok: true });
    const hoje = await off(t, 0);
    assert.equal(r[1].falta, 400000); assert.equal(r[1].faltaEm, hoje);
    assert.equal(r[1].saldoHoje, 600000, "o previsto não entra no saldo de hoje");
    assert.deepEqual(r[1].linhas.map(l => [l.data, l.saida, l.previsto]), [[await off(t, -3), 0, false], [hoje, 1000000, true], [await off(t, 20), 0, true]]);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.03.4 02.03.5 estornar o recebimento aumenta a falta; a parcela volta como vencido, fora do saldo e das linhas", async () => {
  const t = await abrir("orcamento.html?id=ORC-222", { usuario: "andrey" });
  try {
    await montar(t);
    assert.equal((await t.page.evaluate(FLX)).falta, 400000);
    assert.deepEqual(await t.page.evaluate(() => V.estornarBaixa(V.deal("ORC-222"), 1, 1)), { ok: true });
    const f = await t.page.evaluate(FLX);
    assert.equal(f.falta, 1000000); assert.equal(f.faltaEm, await off(t, 10));
    assert.equal(f.saldoHoje, 0); assert.equal(f.vencido, 600000);
    assert.deepEqual(f.linhas.map(l => l[3]), [-1000000, 200000], "sem a entrada estornada e sem a parcela vencida");
    await t.ir("orcamento.html?id=ORC-222&tab=custos");
    assert.equal(await texto(t, "#f-sit"), `Falta de R$ 10.000,00 em ${await dmy(t, 10)}`);
    assert.equal(await texto(t, "#f-venc"), "Vencido sem data, fora do saldo: R$ 6.000,00");
    assert.equal(await t.page.locator("#o-fluxo tr[data-f-lin]").count(), 2);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.03.5 parcela vencida em parte: o pago entra no saldo, o resto fica à parte como vencido", async () => {
  const t = await abrir("orcamento.html?id=ORC-222", { usuario: "andrey" });
  try {
    const f = await t.page.evaluate(() => {
      const d = V.deal("ORC-222");
      V.salvarParcelas(d, [{ forma: "Pix", valor: 6000, venc: V.off(-3) }, { forma: "Boleto", valor: 12000, venc: V.off(20) }]);
      V.registrarBaixa(d, 1, { valor: 2000, em: V.off(-1), forma: "Pix" });
      const x = V.fluxoProjeto(d); return { saldoHoje: x.saldoHoje, vencido: x.vencido, linhas: x.linhas.map(l => [l.texto, l.entrada, l.saldo, l.previsto]) };
    });
    assert.equal(f.saldoHoje, 200000); assert.equal(f.vencido, 400000);
    assert.deepEqual(f.linhas, [["Recebido: parcela 1 (Pix)", 200000, 200000, false], ["A receber: parcela 2 (Boleto)", 1200000, 1400000, true]]);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.03.2 no mesmo dia: o realizado vem antes do previsto e a entrada antes da saída", async () => {
  const t = await abrir("orcamento.html?id=ORC-222", { usuario: "andrey" });
  try {
    const r = await t.page.evaluate(() => {
      const d = V.deal("ORC-222"), hoje = V.off(0), d20 = V.off(20);
      V.salvarParcelas(d, [{ forma: "Pix", valor: 6000, venc: hoje }, { forma: "Boleto", valor: 12000, venc: d20 }]);
      V.registrarBaixa(d, 1, { valor: 6000, em: hoje, forma: "Pix" });
      V.salvarEstimado(d, 9000);
      V.salvarCompra(d, { desc: "Exemplo: A", valor: 5000, prev: V.off(-1) }); V.realizarCompra(d, 1, { valor: 5000, em: hoje });
      V.salvarCompra(d, { desc: "Exemplo: B", valor: 3000, prev: d20 });
      V.salvarCompra(d, { desc: "Exemplo: C", valor: 1000, prev: V.off(-2) });
      return V.fluxoProjeto(d).linhas.map(l => [l.data === hoje ? "hoje" : "dia 20", l.texto, l.previsto]);
    });
    assert.deepEqual(r, [
      ["hoje", "Recebido: parcela 1 (Pix)", false], ["hoje", "Compra: Exemplo: A", false], ["hoje", "Compra prevista: Exemplo: C", true],
      ["dia 20", "A receber: parcela 2 (Boleto)", true], ["dia 20", "Compra prevista: Exemplo: B", true],
    ]);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.03.5 previsão incompleta nunca vira \"sem falta de caixa\" (custo não informado, compras sem data, pagamento, parcelas)", async () => {
  const t = await abrir("orcamento.html?id=ORC-222&tab=custos", { usuario: "andrey" });
  try {
    await t.page.locator("#f-sit").waitFor();
    /* sem custo estimado e sem forma de pagamento */
    assert.equal(await texto(t, "#f-sit"), "Previsão incompleta: custo estimado não informado; sem forma de pagamento");
    assert.doesNotMatch(await texto(t, "#o-fluxo"), /Sem falta de caixa prevista/);
    const r = await t.page.evaluate(() => {
      const d = V.deal("ORC-222"), s = () => [V.situacaoCaixa(d), V.fluxoProjeto(d).incompleto], out = [];
      out.push(s());
      V.salvarParcelas(d, [{ forma: "Pix", valor: 18000, venc: V.off(5) }]);
      out.push(s());
      V.salvarEstimado(d, 10000); V.salvarCompra(d, { desc: "Exemplo: a", valor: 4000, prev: V.off(6) });
      out.push(s()); /* 4.000 com data de 10.000 estimados */
      V.salvarCompra(d, { desc: "Exemplo: b", valor: 6000, prev: V.off(7) });
      out.push(s()); /* completo e sem falta */
      d.valor = 20000; out.push(s()); d.valor = 18000; /* parcelas que não batem */
      V.salvarCompra(d, { id: 2, desc: "Exemplo: b", valor: 6000, prev: V.off(2) });
      out.push(s()); /* compra antes do recebimento: falta */
      V.realizarCompra(d, 1, { valor: 4000, em: V.off(0) }); V.realizarCompra(d, 2, { valor: 6000, em: V.off(0) });
      V.salvarEstimado(d, 12000); out.push(s()); /* estimado maior que o comprado */
      V.concluirCompras(d, true); out.push(s()); /* concluídas: o estimado deixa de contar */
      return out;
    });
    assert.deepEqual(JSON.parse(lim2(JSON.stringify(r))), [
      ["incompleto", ["custo estimado não informado", "sem forma de pagamento"]],
      ["incompleto", ["custo estimado não informado"]],
      ["incompleto", ["faltam R$ 6.000,00 de compras sem data"]],
      ["ok", []],
      ["incompleto", ["as parcelas não batem com o valor do orçamento"]],
      ["falta", []],
      ["falta", ["faltam R$ 2.000,00 de compras sem data"]],
      ["falta", []],
    ]);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.03.6 consolidado: um projeto sobrando e outro faltando mostra 1 de 2, cada projeto uma vez, e nunca \"nenhuma falta\" sem a previsão incompleta", async () => {
  const t = await abrir("fluxo.html", { usuario: "ricardo" });
  try {
    await t.page.evaluate(() => { V.db.deals.filter(d => d.status === "ganha" && d.id !== "ORC-221" && d.id !== "ORC-222").forEach(d => { d.arq = { em: V.off(0), por: "Ricardo", mot: "" }; }); V.save(); });
    await montar(t); /* ORC-222 falta 4.000 em 10 dias; ORC-221 recebe 9.500 em 7 dias */
    const g = await t.page.evaluate(() => { const x = V.fluxoGeral(); return { ids: V.fluxoLista().map(d => d.id), falta: x.falta, faltaEm: x.faltaEm, saldoHoje: x.saldoHoje, inc: x.incompleto, n221: x.linhas.filter(l => l.orc === "ORC-221").length, n222: x.linhas.filter(l => l.orc === "ORC-222").length, total: x.linhas.length, soma: V.fluxoProjeto(V.deal("ORC-221")).linhas.length + V.fluxoProjeto(V.deal("ORC-222")).linhas.length, un: V.fluxo([V.deal("ORC-222"), V.deal("ORC-222")]).linhas.length }; });
    assert.deepEqual(g.ids, ["ORC-221", "ORC-222"]);
    assert.equal(g.falta, 0, "a sobra de um projeto esconde a falta do outro"); assert.equal(g.faltaEm, null);
    assert.equal(g.saldoHoje, 600000);
    assert.deepEqual([g.n221, g.n222, g.total, g.soma, g.un], [1, 3, 4, 4, 3]);
    assert.deepEqual(g.inc, ["ORC-221: custo estimado não informado"], "no consolidado cada texto começa pelo código");
    await t.ir("fluxo.html");
    await t.page.locator("#k-falta").waitFor();
    assert.equal(await texto(t, "#f-aviso"), AVISO);
    assert.equal(await texto(t, "#k-saldo .num"), "R$ 6.000,00");
    assert.match(await texto(t, "#k-falta"), /nenhuma falta prevista, mas com previsão incompleta \(1\)/);
    assert.equal(await texto(t, "#k-proj .num"), "1 de 2");
    assert.match(await texto(t, "#k-proj"), /a sobra de um projeto pode esconder a falta de outro/);
    assert.equal(await texto(t, "#k-venc .num"), "R$ 0,00");
    /* regra geral da tela: "nenhuma falta prevista" só aparece junto de "previsão incompleta" */
    const corpo = await texto(t, "#page");
    assert.ok(!/nenhuma falta prevista/i.test(corpo) || /previsão incompleta/i.test(corpo));
    assert.deepEqual(await t.page.locator("#f-projetos tr[data-f-proj]").evaluateAll(a => a.map(r => r.dataset.fProj)), ["ORC-222", "ORC-221"], "com falta primeiro");
    const linhas = await linhasDaTela(t, "#f-projetos tr[data-f-proj]");
    assert.deepEqual(linhas[0].slice(1), ["ORC-222", "OBR-098-PRO-03", "R$ 6.000,00", `R$ 4.000,00 em ${await dmy(t, 10)}`, "Falta de caixa", "—"]);
    assert.match(linhas[1][5], /^Previsão incompleta/);
    assert.equal(await t.page.locator("#f-projetos a[href='orcamento.html?id=ORC-222&tab=custos']").count(), 1);
    assert.equal(await t.page.locator("#f-consolidado tr[data-f-lin]").count(), 4);
    assert.deepEqual(await t.page.locator("#f-incompleto [data-f-inc]").allTextContents().then(a => a.map(lim)), ["ORC-221: custo estimado não informado"]);
    assert.equal(await t.page.locator("#f-incompleto a[href='orcamento.html?id=ORC-221&tab=custos']").count(), 1);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.03.6 o exemplo: a falta de cada projeto, o vencido à parte e o saldo consolidado", async () => {
  const t = await abrir("fluxo.html", { usuario: "andrey" });
  try {
    await t.page.locator("#k-falta").waitFor();
    assert.equal(await texto(t, "#k-proj .num"), "2 de 4");
    assert.equal(await texto(t, "#k-venc .num"), "R$ 6.000,00");
    assert.match(await texto(t, "#k-falta"), /R\$ 33\.500,00em /);
    assert.deepEqual(await t.page.locator("#f-projetos tr[data-f-proj]").evaluateAll(a => a.map(r => r.dataset.fProj)), ["ORC-214", "ORC-215", "ORC-221", "ORC-222"]);
    const l = await linhasDaTela(t, "#f-projetos tr[data-f-proj]");
    assert.deepEqual(l[0].slice(3, 5), ["-R$ 9.700,00", `R$ 9.700,00 em ${await dmy(t, 0)}`]);
    assert.deepEqual(l[1].slice(3, 5), ["-R$ 17.800,00", `R$ 23.800,00 em ${await dmy(t, 5)}`]);
    assert.equal(l[1][6], "R$ 6.000,00");
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.03.6 arquivado, concluído sem pendência, perdido e congelado saem do consolidado; compra prevista traz o projeto de volta", async () => {
  const t = await abrir("fluxo.html", { usuario: "andrey" });
  try {
    assert.deepEqual(await t.page.evaluate(() => V.fluxoLista().map(d => d.id)), ["ORC-214", "ORC-215", "ORC-221", "ORC-222"], "ORC-217 já concluído e pago não entra; perdidos e congelados também não");
    const r = await t.page.evaluate(() => {
      const ids = () => V.fluxoLista().map(d => d.id), out = [];
      V.deal("ORC-214").arq = { em: V.off(0), por: "Andrey", mot: "" }; out.push(ids());
      V.projeto(V.deal("ORC-215").projeto).p.arq = { em: V.off(0), por: "Andrey", mot: "" }; out.push(ids());
      V.projeto(V.deal("ORC-222").projeto).p.sit = "Concluída"; out.push(ids()); /* concluído, sem parcela e sem compra */
      V.salvarCompra(V.deal("ORC-222"), { desc: "Exemplo: sobra", valor: 100, prev: V.off(3) }); out.push(ids());
      V.arquivarCompra(V.deal("ORC-222"), 1, "não vai mais"); out.push(ids());
      return out;
    });
    assert.deepEqual(r, [["ORC-215", "ORC-221", "ORC-222"], ["ORC-221", "ORC-222"], ["ORC-221"], ["ORC-221", "ORC-222"], ["ORC-221"]]);
    /* as compras arquivadas não contam no fluxo */
    assert.equal((await t.page.evaluate(() => V.fluxoProjeto(V.deal("ORC-222")))).linhas.length, 0);
    /* aba Custos: perdido, congelado e arquivado só mostram os custos, sem fluxo */
    for (const [id, cod] of [["ORC-216", "perdido"], ["ORC-212", "congelado"], ["ORC-214", "arquivado"]]) {
      await t.ir(`orcamento.html?id=${id}&tab=custos`);
      await t.page.locator("#o-custos").waitFor();
      assert.equal(await t.page.locator("#o-fluxo").count(), 0, id);
      assert.match(await texto(t, "#o-custos"), new RegExp("só para consulta"));
      assert.equal(await t.page.evaluate(id => V.situacaoCaixa(V.deal(id)), id), null, cod);
    }
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.03.1 02.03.2 orçamento em andamento: simulação com o rótulo e sem botão de autorizar", async () => {
  const t = await abrir("orcamento.html?id=ORC-201&tab=custos", { usuario: "andrey" });
  try {
    const r = await t.page.evaluate(() => {
      const d = V.deal("ORC-201");
      return [V.salvarParcelas(d, [{ forma: "Pix", valor: 28500, venc: V.off(30) }]), V.salvarCompra(d, { desc: "Exemplo: kit", valor: 20000, prev: V.off(5) })];
    });
    assert.deepEqual(r, [{ ok: true }, { ok: true }]);
    await t.ir("orcamento.html?id=ORC-201&tab=custos");
    await t.page.locator("#o-fluxo").waitFor();
    assert.equal(await texto(t, "#f-simul"), "Simulação: orçamento ainda não ganho");
    assert.equal(await texto(t, "#f-sit"), `Falta de R$ 20.000,00 em ${await dmy(t, 5)}`);
    assert.equal(await t.page.locator("#f-aut").count(), 0, "simulação não tem botão");
    assert.equal(await t.page.locator("#o-fluxo tr[data-f-lin]").count(), 2);
    assert.deepEqual(await t.page.evaluate(() => V.fluxoLista().map(d => d.id).includes("ORC-201")), false, "não entra no consolidado");
    /* orçamento ganho não mostra o rótulo */
    await t.ir("orcamento.html?id=ORC-214&tab=custos");
    assert.equal(await t.page.locator("#f-simul").count(), 0);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.03.2 centavos exatos: 0,10 + 0,20 e a falta de 1 centavo", async () => {
  const t = await abrir("orcamento.html?id=ORC-222", { usuario: "andrey" });
  try {
    const r = await t.page.evaluate(() => {
      const d = V.deal("ORC-222"), hoje = V.off(0);
      V.salvarParcelas(d, [{ forma: "Pix", valor: 6000, venc: V.off(-3) }, { forma: "Boleto", valor: 12000, venc: V.off(20) }]);
      V.registrarBaixa(d, 1, { valor: 6000, em: V.off(-3), forma: "Pix" });
      V.salvarCompra(d, { desc: "Exemplo: a", valor: "0.10", prev: hoje }); V.salvarCompra(d, { desc: "Exemplo: b", valor: 0.2, prev: hoje });
      V.realizarCompra(d, 1, { valor: "0.10", em: hoje }); V.realizarCompra(d, 2, { valor: "0,20", em: hoje });
      const antes = V.fluxoProjeto(d);
      V.salvarCompra(d, { desc: "Exemplo: c", valor: "5999.71", prev: V.off(10) });
      const f = V.fluxoProjeto(d);
      return { antes: [antes.saldoHoje, antes.falta], f: [f.saldoHoje, f.falta], inteiros: f.linhas.every(l => [l.entrada, l.saida, l.saldo].every(Number.isInteger)), texto: V.caixaSit(d).texto };
    });
    assert.deepEqual(r.antes, [599970, 0]);
    assert.deepEqual(r.f, [599970, 1]);
    assert.equal(r.inteiros, true);
    assert.match(lim(r.texto), /^Falta de R\$ 0,01 em /);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});
