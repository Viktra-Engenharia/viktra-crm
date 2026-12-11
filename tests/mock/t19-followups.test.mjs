import { test } from "node:test";
import assert from "node:assert/strict";
import { abrir } from "./helpers.mjs";

/* prepara em metas.html: F(ind, quem) = feito de um indicador no mês atual; I(...) grava interação; D(...) grava orçamento */
function PREP() {
  window.F = (ind, quem) => V.metaProgresso({ ind, quem: quem || "empresa", per: V.perOf("mes"), alvo: 1, setor: "", origem: "" }).feito;
  window.N = (ind, quem) => V.metaItens({ ind, quem: quem || "empresa", per: V.perOf("mes"), alvo: 1, setor: "", origem: "" }).length;
  window.I = (dealId, by, at, id, clientId) => V.db.interactions.push({ id: id || ++V.db.seq.it, clientId: clientId || 1, dealId, at: at || V.off(0), kind: "Ligação", text: "Contato Exemplo", by });
  window.D = (id, ex) => V.db.deals.push(Object.assign({ id, clientId: 1, titulo: "Orçamento Exemplo " + id, status: "aberta", valor: 10000, resp: "João", setor: "Energia Solar", origem: "Indicação", parcelas: [], arq: null }, ex || {}));
  window.TUDO = () => Object.fromEntries(Object.keys(V.IND).map(k => [k, V.metaProgresso({ ind: k, quem: "empresa", per: V.perOf("mes"), alvo: 1, setor: "", origem: "" }).feito]));
}

test("01.05.3 catálogo: Follow-ups realizados no grupo Prospecção, logo depois de contatos", async () => {
  const t = await abrir("metas.html");
  try {
    const r = await t.page.evaluate(() => ({ ks: Object.entries(V.IND).filter(([, i]) => i.grupo === "Prospecção").map(([k]) => k), i: V.IND.followups, c: V.IND.contatos.filtros }));
    assert.deepEqual(r.ks, ["leads", "conversoes", "contatos", "followups", "visitas"]);
    assert.equal(r.i.nome, "Follow-ups realizados (parte dos contatos)");
    assert.equal(r.i.credito, "Quem registrou");
    assert.deepEqual(r.i.filtros, r.c);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("01.05.3 primeiro contato do orçamento não é follow-up; o segundo é; mesmo dia vale; crédito de quem registrou", async () => {
  const t = await abrir("metas.html");
  try {
    await t.page.evaluate(PREP);
    const r = await t.page.evaluate(() => {
      const c0 = F("contatos"), f0 = F("followups"), fj = F("followups", "João"), fa = F("followups", "Andrey"), ca = F("contatos", "Andrey");
      I("ORC-9901", "João");
      const a = [F("contatos") - c0, F("followups") - f0];
      I("ORC-9901", "Andrey");
      const b = [F("contatos") - c0, F("followups") - f0, F("followups", "João") - fj, F("followups", "Andrey") - fa, F("contatos", "Andrey") - ca];
      I("ORC-9901", "Andrey");
      const c = [F("contatos") - c0, F("followups") - f0, F("followups", "Andrey") - fa];
      return { a, b, c };
    });
    assert.deepEqual(r.a, [1, 0]);
    assert.deepEqual(r.b, [2, 1, 0, 1, 1]);
    assert.deepEqual(r.c, [3, 2, 2]);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("01.05.3 outro orçamento do mesmo cliente, contato sem orçamento e contato de lead não viram follow-up", async () => {
  const t = await abrir("metas.html");
  try {
    await t.page.evaluate(PREP);
    const r = await t.page.evaluate(() => {
      I("ORC-9911", "João"); const f0 = F("followups"), c0 = F("contatos");
      I("ORC-9912", "João");                    /* mesmo cliente, outro orçamento: primeiro dele */
      const a = [F("contatos") - c0, F("followups") - f0];
      I(null, "João"); I(null, "João");         /* sem orçamento, duas vezes */
      const b = [F("contatos") - c0, F("followups") - f0];
      V.db.leads.push({ id: "LEAD-9911", nome: "Lead Exemplo", criado: V.off(0), resp: "João", origem: "Instagram", contatos: [{ at: V.off(0), kind: "Ligação", text: "x", by: "João" }, { at: V.off(0), kind: "Ligação", text: "y", by: "João" }], arq: null });
      const c = [F("contatos") - c0, F("followups") - f0];
      return { a, b, c };
    });
    assert.deepEqual(r.a, [1, 0]);
    assert.deepEqual(r.b, [3, 0]);
    assert.deepEqual(r.c, [5, 0]);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("01.05.3 contato anterior fora do período ainda conta como anterior; mesmo dia desempata pelo id", async () => {
  const t = await abrir("metas.html");
  try {
    await t.page.evaluate(PREP);
    const r = await t.page.evaluate(() => {
      I("ORC-9921", "João", V.off(-40));        /* mês passado */
      const c0 = F("contatos"), f0 = F("followups");
      I("ORC-9921", "Andrey");
      const a = [F("contatos") - c0, F("followups") - f0];
      /* mesmo dia: o de id maior foi gravado primeiro na lista, mas o de id menor é o primeiro contato */
      const fr = F("followups", "Ricardo"), fs = F("followups", "Jessica");
      I("ORC-9922", "Ricardo", V.off(0), 70001); I("ORC-9922", "Jessica", V.off(0), 70000);
      const b = [F("followups", "Ricardo") - fr, F("followups", "Jessica") - fs];
      return { a, b };
    });
    assert.deepEqual(r.a, [1, 1]);
    assert.deepEqual(r.b, [1, 0]);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("01.05.5 O que contou lista os registros: quantidade igual ao número mostrado", async () => {
  const t = await abrir("metas.html");
  try {
    await t.page.evaluate(PREP);
    const r = await t.page.evaluate(() => {
      I("ORC-9931", "João"); I("ORC-9931", "João"); I("ORC-9931", "Andrey");
      const its = V.metaItens({ ind: "followups", quem: "empresa", per: V.perOf("mes"), alvo: 1, setor: "", origem: "" });
      const m = { id: 99, ind: "followups", quem: "empresa", per: V.perOf("mes"), alvo: 5, setor: "", origem: "", arq: null }; V.db.metas.push(m);
      const html = V.metaLinha(m, { detalhe: true }), box = document.createElement("div"); box.innerHTML = html;
      return { n: F("followups"), its: its.map(x => x.href), lista: box.querySelectorAll(".meta-det a").length, rotulo: box.querySelector(".meta-acts").textContent.trim(), tit: box.querySelector(".meta-top b").textContent,
        todos: Object.keys(V.IND).map(k => [k, F(k), N(k)]) };
    });
    assert.ok(r.n >= 2);
    assert.equal(r.lista, r.n);
    assert.match(r.rotulo, new RegExp(`O que contou \\(${r.n}\\)`));
    assert.equal(r.tit, "Follow-ups realizados (parte dos contatos)");
    assert.ok(r.its.includes("orcamento.html?id=ORC-9931"));
    for (const [k, f, n] of r.todos) if (!/^valor/.test(k)) assert.equal(n, f, k);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("01.05.4 cada registro novo sobe exatamente um indicador (ou o valor em R$)", async () => {
  const t = await abrir("metas.html", { usuario: "jessica" });
  try {
    await t.page.evaluate(PREP);
    const passos = await t.page.evaluate(() => {
      V.db.clients.push({ id: 9901, nome: "Cliente Exemplo T19", lead: "LEAD-9902", desde: V.off(0), resp: "João", origem: "Indicação", psp: "PSP-9901", arq: null });
      const reu = (id, area, kind) => V.db.meetings.push({ id, area, clientId: 9901, code: "T19/" + id, at: V.off(0) + "T08:00", kind, team: ["João"], cliPart: "x", notes: "", arq: null });
      const passos = [
        ["lead", () => V.db.leads.push({ id: "LEAD-9901", nome: "Lead Exemplo T19", criado: V.off(0), resp: "João", origem: "Instagram", contatos: [], arq: null })],
        ["contato de lead", () => V.db.leads.find(l => l.id === "LEAD-9901").contatos.push({ at: V.off(0), kind: "WhatsApp", text: "x", by: "João" })],
        ["contato sem orçamento", () => I(null, "João", V.off(0), null, 9901)],
        ["primeiro contato do orçamento", () => I("ORC-9941", "João", V.off(0), null, 9901)],
        ["visita técnica", () => reu(9901, "comercial", "Visita técnica")],
        ["reunião de pós-venda", () => reu(9902, "posvenda", "Reunião de alinhamento")],
        ["orçamento enviado", () => D("ORC-9942", { orcEnviado: V.off(0) })],
        ["orçamento ganho", () => D("ORC-9943", { status: "ganha", fechado: V.off(0), valor: 25000 })],
        ["projeto concluído", () => { V.db.locais.flatMap(o => o.projetos).find(p => !p.concluido && !p.arq).concluido = V.off(0); }],
        ["baixa de pagamento", () => V.registrarBaixa(V.deal("ORC-221"), 1, { em: V.off(0), valor: 4000, forma: "Pix" })],
      ];
      const out = [];
      for (const [nome, fn] of passos) { const a = TUDO(); fn(); const b = TUDO(); out.push([nome, Object.fromEntries(Object.keys(a).filter(k => b[k] !== a[k]).map(k => [k, b[k] - a[k]]))]); }
      return out;
    });
    const esperado = {
      "lead": { leads: 1 }, "contato de lead": { contatos: 1 }, "contato sem orçamento": { contatos: 1 }, "primeiro contato do orçamento": { contatos: 1 },
      "visita técnica": { visitas: 1 }, "reunião de pós-venda": { pvReunioes: 1 }, "orçamento enviado": { enviados: 1, valorEnviado: 10000 },
      "orçamento ganho": { ganhos: 1, valorFechado: 25000 }, "projeto concluído": { concluidos: 1 }, "baixa de pagamento": { valorRecebido: 4000 },
    };
    assert.deepEqual(Object.fromEntries(passos), esperado);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("01.05.4 um follow-up registrado soma um em contatos e um em follow-ups, e em nenhum outro", async () => {
  const t = await abrir("metas.html");
  try {
    await t.page.evaluate(PREP);
    const r = await t.page.evaluate(() => {
      I("ORC-9951", "João"); const a = TUDO(); I("ORC-9951", "João"); const b = TUDO();
      return Object.fromEntries(Object.keys(a).filter(k => a[k] !== b[k]).map(k => [k, b[k] - a[k]]));
    });
    assert.deepEqual(r, { contatos: 1, followups: 1 });
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("01.05.6 baixa sobe o recebido e o estorno desce", async () => {
  const t = await abrir("metas.html", { usuario: "jessica" });
  try {
    await t.page.evaluate(PREP);
    const r = await t.page.evaluate(() => {
      const d = V.deal("ORC-221"), a = F("valorRecebido"), f = F("followups");
      V.registrarBaixa(d, 1, { em: V.off(0), valor: 4000, forma: "Pix" });
      const b = F("valorRecebido"), bx = d.parcelas.find(p => p.n === 1).baixas.slice(-1)[0];
      V.estornarBaixa(d, 1, bx.id);
      return { sobe: b - a, volta: F("valorRecebido") - a, f: F("followups") - f };
    });
    assert.deepEqual(r, { sobe: 4000, volta: 0, f: 0 });
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});
