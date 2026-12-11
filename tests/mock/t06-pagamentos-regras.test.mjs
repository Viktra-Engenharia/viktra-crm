import { test } from "node:test";
import assert from "node:assert/strict";
import { abrir } from "./helpers.mjs";

const lim = s => String(s).replace(/ /g, " ");

test("dividir, addMeses e cents", async () => {
  const t = await abrir("orcamentos.html", { usuario: "jessica" });
  try {
    const r = await t.page.evaluate(() => ({
      a: V.dividir(10000, 3), b: V.dividir(100, 1), c: V.dividir(0.05, 2),
      m1: V.addMeses("2027-01-31", 1), m2: V.addMeses("2027-01-31", 2), m3: V.addMeses("2027-11-15", 3), m4: V.addMeses("2028-01-31", 1),
      cents: [V.cents(33.33), V.cents(0.1 + 0.2), V.cents(17000)],
      formas: V.FORMAS, m2s: V.money2(17000),
    }));
    assert.deepEqual(r.a, [3333.34, 3333.33, 3333.33]);
    assert.deepEqual(r.b, [100]);
    assert.deepEqual(r.c, [0.03, 0.02]);
    assert.equal(r.m1, "2027-02-28"); assert.equal(r.m2, "2027-03-31"); assert.equal(r.m3, "2028-02-15"); assert.equal(r.m4, "2028-02-29");
    assert.deepEqual(r.cents, [3333, 30, 1700000]);
    assert.deepEqual(r.formas, ["Pix", "Boleto", "Cartão de crédito", "Cartão de débito", "Transferência", "Dinheiro", "Cheque", "Financiamento"]);
    assert.equal(lim(r.m2s), "R$ 17.000,00");
  } finally { await t.fechar(); }
});

test("status de pagamento dos cinco orçamentos de exemplo", async () => {
  const t = await abrir("orcamentos.html", { usuario: "jessica" });
  try {
    const r = await t.page.evaluate(() => Object.fromEntries(["ORC-214", "ORC-215", "ORC-217", "ORC-221", "ORC-222"].map(id => { const g = V.pgto(V.deal(id)); return [id, { status: g.status, atras: g.atrasadas.length, total: g.total, plano: g.plano, difere: g.difere }]; })));
    assert.equal(r["ORC-214"].status, "parcial");
    assert.equal(r["ORC-215"].status, "parcial"); assert.equal(r["ORC-215"].atras, 1);
    assert.equal(r["ORC-217"].status, "total");
    assert.equal(r["ORC-221"].status, "nada");
    assert.equal(r["ORC-222"].status, "sem");
    for (const id of ["ORC-214", "ORC-215", "ORC-217", "ORC-221"]) { assert.equal(r[id].plano, r[id].total); assert.equal(r[id].difere, false); }
    const g = await t.page.evaluate(() => V.pgto(V.deal("ORC-215")));
    assert.equal(g.pago, 32000); assert.equal(g.saldo, 56000); assert.equal(g.total, 88000);
    assert.deepEqual(g.atrasadas, [{ n: 2, saldo: 6000, dias: 8 }]);
    assert.equal(g.proxima.n, 3);
    const z = await t.page.evaluate(() => V.pgto(V.deal("ORC-222")));
    assert.equal(z.plano, 0); assert.equal(z.difere, false); assert.equal(z.proxima, null);
    const ck = await t.page.evaluate(() => V.deal("ORC-201").checklist);
    assert.equal(ck.length, 2); assert.equal(ck[0].ok, true); assert.equal(ck[1].ok, false);
  } finally { await t.fechar(); }
});

test("etiqueta e resumo da forma de pagamento", async () => {
  const t = await abrir("orcamentos.html", { usuario: "jessica" });
  try {
    const r = await t.page.evaluate(() => ({
      resumo: V.resumoForma(V.deal("ORC-214")), vazio: V.resumoForma(V.deal("ORC-222")),
      tag215: V.pgtoTag(V.deal("ORC-215")), tag217: V.pgtoTag(V.deal("ORC-217")), tag221: V.pgtoTag(V.deal("ORC-221")), tag222: V.pgtoTag(V.deal("ORC-222")), tag214: V.pgtoTag(V.deal("ORC-214")),
    }));
    assert.equal(lim(r.resumo), "Pix 1x R$ 17.000,00 + Boleto 3x R$ 30.000,00");
    assert.equal(r.vazio, "");
    assert.match(r.tag215, /Pago parcialmente/); assert.match(r.tag215, /1 vencida/); assert.doesNotMatch(r.tag215, /vencidas/);
    assert.match(r.tag217, />Pago</); assert.doesNotMatch(r.tag217, /vencida/);
    assert.match(r.tag221, /Nada pago/);
    assert.match(r.tag222, /Sem forma de pagamento/);
    assert.match(r.tag214, /Pago parcialmente/); assert.doesNotMatch(r.tag214, /vencida/);
  } finally { await t.fechar(); }
});

test("baixa e estorno mexem em pago, saldo e atraso", async () => {
  const t = await abrir("orcamentos.html", { usuario: "jessica" });
  try {
    const r = await t.page.evaluate(() => {
      const d = V.deal("ORC-215"), n0 = V.db.hist.length;
      const a = V.registrarBaixa(d, 2, { em: V.off(0), valor: 6000, forma: "Pix" });
      const g1 = V.pgto(d);
      const b = d.parcelas.find(p => p.n === 2).baixas.slice(-1)[0];
      const e = V.estornarBaixa(d, 2, b.id);
      const g2 = V.pgto(d);
      const guardada = d.parcelas.find(p => p.n === 2).baixas.find(x => x.id === b.id);
      const e2 = V.estornarBaixa(d, 2, b.id);
      const e3 = V.estornarBaixa(d, 2, 9999);
      const e4 = V.estornarBaixa(d, 9, 1);
      return { a, e, e2, e3, e4, g1: { pago: g1.pago, saldo: g1.saldo, atras: g1.atrasadas, status: g1.status }, g2: { pago: g2.pago, saldo: g2.saldo, atras: g2.atrasadas }, guardada, por: b.por, hist: V.db.hist.slice(n0), pp: V.pagoParcela(d.parcelas.find(p => p.n === 2)) };
    });
    assert.deepEqual(r.a, { ok: true }); assert.deepEqual(r.e, { ok: true });
    assert.deepEqual(r.g1.atras, []); assert.equal(r.g1.pago, 38000); assert.equal(r.g1.saldo, 50000);
    assert.equal(r.g2.pago, 32000); assert.equal(r.g2.saldo, 56000); assert.deepEqual(r.g2.atras, [{ n: 2, saldo: 6000, dias: 8 }]);
    assert.equal(r.pp, 4000);
    assert.equal(r.guardada.estorno.por, "Jessica"); assert.equal(r.por, "Jessica");
    for (const x of [r.e2, r.e3, r.e4]) assert.deepEqual(x, { ok: false, erro: "Pagamento não encontrado." });
    assert.equal(r.hist.length, 2);
    assert.ok(r.hist.every(h => h.ref === "ORC-215" && h.label === "Pagamento da parcela 2" && h.who === "Jessica"));
  } finally { await t.fechar(); }
});

test("baixa total quita o orçamento", async () => {
  const t = await abrir("orcamentos.html", { usuario: "jessica" });
  try {
    const r = await t.page.evaluate(() => {
      const d = V.deal("ORC-221");
      const a = V.registrarBaixa(d, 1, { em: V.off(0), valor: 9500, forma: "Pix" });
      return { a, st: V.pgto(d).status, tag: V.pgtoTag(d), rec: V.recebimentos().filter(x => x.d.id === "ORC-221").length, rc: V.aReceber().filter(x => x.d.id === "ORC-221").length };
    });
    assert.equal(r.a.ok, true); assert.equal(r.st, "total"); assert.match(r.tag, />Pago</); assert.equal(r.rec, 1); assert.equal(r.rc, 0);
  } finally { await t.fechar(); }
});

test("erros de registrarBaixa não alteram nada", async () => {
  const t = await abrir("orcamentos.html", { usuario: "jessica" });
  try {
    const r = await t.page.evaluate(() => {
      const ganho = V.deal("ORC-215"), aberto = V.deal("ORC-201");
      aberto.parcelas = [{ n: 1, forma: "Pix", valor: aberto.valor, venc: V.off(5), baixas: [] }];
      const antes = JSON.stringify(V.db), reg = [];
      const call = (d, n, x) => { reg.push(V.registrarBaixa(d, n, x)); };
      call(aberto, 1, { em: V.off(0), valor: 100, forma: "Pix" });
      call(ganho, 2, { em: V.off(0), valor: 0, forma: "Pix" });
      call(ganho, 2, { em: V.off(0), valor: -5, forma: "Pix" });
      call(ganho, 2, { em: V.off(0), valor: NaN, forma: "Pix" });
      call(ganho, 2, { em: V.off(0), valor: "abc", forma: "Pix" });
      call(ganho, 2, { em: V.off(0), valor: 6000.01, forma: "Pix" });
      call(ganho, 2, { em: V.off(1), valor: 100, forma: "Pix" });
      call(ganho, 2, { em: "ontem", valor: 100, forma: "Pix" });
      call(ganho, 2, { em: V.off(0), valor: 100, forma: "Ouro" });
      call(ganho, 99, { em: V.off(0), valor: 100, forma: "Pix" });
      return { reg, igual: JSON.stringify(V.db) === antes, saldo: V.money2(6000) };
    });
    assert.equal(r.reg[0].erro, "Só orçamento ganho recebe pagamento.");
    assert.equal(r.reg[1].erro, "Informe o valor recebido."); assert.equal(r.reg[2].erro, "Informe o valor recebido.");
    assert.equal(r.reg[3].erro, "Informe o valor recebido."); assert.equal(r.reg[4].erro, "Informe o valor recebido.");
    assert.equal(r.reg[5].erro, `O valor passa do saldo da parcela (${r.saldo}).`);
    assert.equal(r.reg[6].erro, "A data do recebimento não pode ser futura.");
    for (const x of r.reg) assert.equal(x.ok, false);
    for (const x of r.reg.slice(7)) assert.ok(x.erro.length > 0);
    assert.ok(r.igual);
  } finally { await t.fechar(); }
});

test("salvarParcelas: erros devolvem o texto exato e não alteram nada", async () => {
  const t = await abrir("orcamentos.html", { usuario: "jessica" });
  try {
    const r = await t.page.evaluate(() => {
      const d = V.deal("ORC-214"), perdido = V.db.deals.find(x => x.status === "perdida");
      const antes = JSON.stringify(V.db), out = [];
      const tenta = (dd, l) => { out.push(V.salvarParcelas(dd, l)); };
      const P = (forma, valor, venc, n) => Object.assign({ forma, valor, venc }, n ? { n } : {});
      tenta(perdido, [P("Pix", perdido.valor || 1, V.off(3))]);
      tenta(d, [P("Pix", 17000, V.off(-10), 1), P("Boleto", 20000, V.off(20))]);
      tenta(d, [P("Pix", 17000, V.off(-10), 1), P("Boleto", 0, V.off(20)), P("Boleto", 30000, V.off(40))]);
      tenta(d, [P("Pix", 17000, V.off(-10), 1), P("Boleto", 30000, "")]);
      tenta(d, [P("Pix", 17000, V.off(-10), 1), P("Boleto", NaN, V.off(20))]);
      tenta(d, [P("Pix", 17000, V.off(-10), 1), P("Boleto", 30000, "2027-02-31")]);
      tenta(d, [P("Boleto", 47000, V.off(20))]);
      tenta(d, [P("Pix", 10000, V.off(-10), 1), P("Boleto", 37000, V.off(20))]);
      tenta(d, [P("Pix", 17000, V.off(-10), 1), P("Boleto", 15000, V.off(20), 2), P("Boleto", 15000, V.off(50), 2)]);
      tenta(d, [P("Moeda", 17000, V.off(-10), 1), P("Boleto", 30000, V.off(20))]);
      tenta(d, "não é lista");
      const aviso = V.money2(20000 + 17000), orc = V.money2(47000);
      return { out, igual: JSON.stringify(V.db) === antes, aviso, orc, st: perdido && perdido.status };
    });
    assert.equal(r.st, "perdida");
    assert.equal(r.out[0].erro, "Só dá para combinar o pagamento de um orçamento em andamento ou ganho.");
    assert.equal(r.out[1].erro, `As parcelas somam ${r.aviso} e o orçamento é ${r.orc}.`);
    assert.equal(r.out[2].erro, "Confira o valor e o vencimento da parcela 2.");
    assert.equal(r.out[3].erro, "Confira o valor e o vencimento da parcela 2.");
    assert.equal(r.out[4].erro, "Confira o valor e o vencimento da parcela 2.");
    assert.equal(r.out[5].erro, "Confira o valor e o vencimento da parcela 2.");
    assert.equal(r.out[6].erro, "A parcela 1 já tem pagamento registrado.");
    assert.equal(r.out[7].erro, "A parcela 1 já tem pagamento registrado.");
    for (const x of r.out) assert.equal(x.ok, false);
    for (const x of r.out.slice(8)) assert.ok(x.erro.length > 0);
    assert.ok(r.igual);
  } finally { await t.fechar(); }
});

test("salvarParcelas: itens novos e existentes usam a posição certa na mensagem", async () => {
  const t = await abrir("orcamentos.html", { usuario: "jessica" });
  try {
    const r = await t.page.evaluate(() => {
      const d = V.deal("ORC-221");
      const P = (forma, valor, venc, n) => Object.assign({ forma, valor, venc }, n ? { n } : {});
      return [V.salvarParcelas(d, [P("Pix", 4750, V.off(7)), P("Boleto", 0, V.off(30)), P("Boleto", 4750, V.off(60))]).erro,
        V.salvarParcelas(d, [P("Pix", 4750, V.off(7), 1), P("Boleto", 4750, "x", 1)]).erro];
    });
    assert.equal(r[0], "Confira o valor e o vencimento da parcela 2.");
    assert.ok(r[1].length > 0);
  } finally { await t.fechar(); }
});

test("salvarParcelas renumera por vencimento, mantém as baixas e ignora baixas de fora", async () => {
  const t = await abrir("orcamentos.html", { usuario: "jessica" });
  try {
    const r = await t.page.evaluate(() => {
      const d = V.deal("ORC-214"), n0 = V.db.hist.length;
      const antes = V.resumoForma(d);
      const pix = d.parcelas.find(p => p.n === 1);
      const lista = [
        { forma: "Boleto", valor: 15000, venc: V.off(60) },
        { n: 1, forma: "Pix", valor: 17000, venc: V.off(-10), baixas: [{ id: 99, em: V.off(0), valor: 1e6, forma: "Pix", por: "X", estorno: null }] },
        { forma: "Transferência", valor: 15000, venc: V.off(20) },
      ];
      const res = V.salvarParcelas(d, lista);
      return { res, ns: d.parcelas.map(p => [p.n, p.forma, p.valor, p.baixas.length]), pago: V.pgto(d).pago, resumo: V.resumoForma(d), antes, hist: V.db.hist.slice(n0), mesmaBaixa: d.parcelas[0].baixas[0] === pix.baixas[0], salvo: JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => /prototipo/.test(k) && !/sessao|area/.test(k)))).deals.find(x => x.id === "ORC-214").parcelas.length };
    });
    assert.deepEqual(r.res, { ok: true });
    assert.deepEqual(r.ns, [[1, "Pix", 17000, 1], [2, "Transferência", 15000, 0], [3, "Boleto", 15000, 0]]);
    assert.equal(r.pago, 17000);
    assert.equal(r.salvo, 3);
    assert.equal(lim(r.antes), "Pix 1x R$ 17.000,00 + Boleto 3x R$ 30.000,00");
    assert.equal(lim(r.resumo), "Pix 1x R$ 17.000,00 + Transferência 1x R$ 15.000,00 + Boleto 1x R$ 15.000,00");
    assert.equal(r.hist.length, 1);
    assert.equal(r.hist[0].label, "Forma de pagamento"); assert.equal(r.hist[0].ref, "ORC-214");
    assert.equal(lim(r.hist[0].from), lim(r.antes)); assert.equal(lim(r.hist[0].to), lim(r.resumo));
  } finally { await t.fechar(); }
});

test("salvarParcelas cria plano em orçamento em andamento", async () => {
  const t = await abrir("orcamentos.html", { usuario: "jessica" });
  try {
    const r = await t.page.evaluate(() => {
      const d = V.db.deals.find(x => x.status === "aberta" && x.valor > 0 && !(x.parcelas || []).length);
      const [a, b] = V.dividir(d.valor, 2);
      const res = V.salvarParcelas(d, [{ forma: "Pix", valor: a, venc: V.off(5) }, { forma: "Boleto", valor: b, venc: V.off(35) }]);
      const baixa = V.registrarBaixa(d, 1, { em: V.off(0), valor: 1, forma: "Pix" });
      return { res, ns: d.parcelas.map(p => p.n), status: V.pgto(d).status, baixa };
    });
    assert.deepEqual(r.res, { ok: true }); assert.deepEqual(r.ns, [1, 2]); assert.equal(r.status, "nada");
    assert.deepEqual(r.baixa, { ok: false, erro: "Só orçamento ganho recebe pagamento." });
  } finally { await t.fechar(); }
});

test("sem usuário, as funções que alteram dados não fazem nada", async () => {
  const u = await abrir("entrar.html", { usuario: null });
  try {
    const r = await u.page.evaluate(() => {
      V.load();
      const d = V.deal("ORC-215"), antes = JSON.stringify(V.db);
      const out = [
        V.salvarParcelas(d, [{ forma: "Pix", valor: 88000, venc: V.off(5) }]),
        V.registrarBaixa(d, 2, { em: V.off(0), valor: 100, forma: "Pix" }),
        V.estornarBaixa(d, 1, 1),
      ];
      return { out, igual: JSON.stringify(V.db) === antes };
    });
    for (const x of r.out) assert.deepEqual(x, { ok: false, erro: "" });
    assert.ok(r.igual);
  } finally { await u.fechar(); }
});

test("parcela vencida vira alerta Alta no Comercial e some ao arquivar", async () => {
  const t = await abrir("orcamentos.html", { usuario: "jessica" });
  try {
    const r = await t.page.evaluate(() => {
      const ach = () => V.alerts("comercial").find(a => a.c.nome === "Condomínio Exemplo Jardim");
      const a = ach(); const pv = V.alerts("posvenda").some(x => /vencida/.test(x.reason));
      const d = V.deal("ORC-215"); d.arq = { em: V.off(0), por: "João", mot: "teste" };
      const depois = ach();
      return { a: a && { reason: a.reason, sev: a.sev, href: a.href }, pv, depois: depois && depois.reason };
    });
    assert.equal(r.a.reason, "Parcela 2 do ORC-215 vencida há 8 dias");
    assert.equal(r.a.sev, "Alta");
    assert.equal(r.a.href, "orcamento.html?id=ORC-215&tab=pag");
    assert.equal(r.pv, false);
    assert.ok(!r.depois || !/vencida/.test(r.depois));
  } finally { await t.fechar(); }
});

test("recebimentos e aReceber", async () => {
  const t = await abrir("orcamentos.html", { usuario: "jessica" });
  try {
    const r = await t.page.evaluate(() => {
      const rec = V.recebimentos(), ar = V.aReceber();
      const soma = rec.reduce((s, x) => s + V.cents(x.b.valor), 0) / 100;
      const falta = ar.reduce((s, x) => s + V.cents(x.saldo), 0) / 100;
      const ids = [...new Set(ar.map(x => x.d.id))].sort();
      return { n: rec.length, soma, falta, ids, estornadas: rec.filter(x => x.b.estorno).length };
    });
    assert.equal(r.n, 4);
    assert.equal(r.soma, 17000 + 28000 + 4000 + 24000);
    assert.equal(r.estornadas, 0);
    assert.deepEqual(r.ids, ["ORC-214", "ORC-215", "ORC-221"]);
    assert.equal(r.falta, 30000 + 56000 + 9500);
  } finally { await t.fechar(); }
});
