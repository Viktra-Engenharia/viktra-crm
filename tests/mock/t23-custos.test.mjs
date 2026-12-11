import { test } from "node:test";
import assert from "node:assert/strict";
import { abrir } from "./helpers.mjs";

const lim = s => String(s).replace(/\s+/g, " ").trim();
const texto = async (t, sel) => lim(await t.page.locator(sel).first().textContent());
const toastTxt = t => t.page.locator(".toast").last().textContent().then(lim);
/* troca a pessoa da sessão sem recarregar (as regras leem a sessão a cada chamada) */
const como = (t, usuario) => t.page.evaluate(u => { const k = Object.keys(sessionStorage).find(x => x.endsWith("-sessao")); sessionStorage.setItem(k, JSON.stringify({ usuario: u, em: Date.now(), ate: null })); }, usuario);
const irComo = async (t, usuario, url) => { await como(t, usuario); await t.ir(url); };
const foto = t => t.page.evaluate(() => JSON.stringify(V.db));
const SO_DIRETORIA = "Só a Diretoria vê e registra custos.";
const salvar = t => t.page.locator(".modal button:not([data-x])").click();

/* uma vez só: tenta a regra, confere que foi recusada com a mensagem e que o banco não mudou */
async function recusa(t, fn, arg, esperado) {
  const antes = await foto(t);
  const r = await t.page.evaluate(fn, arg);
  assert.equal(r.ok, false, `deveria recusar: ${fn}`);
  if (esperado instanceof RegExp) assert.match(r.erro, esperado); else assert.equal(r.erro, esperado);
  assert.equal(await foto(t), antes, `o banco não mudou: ${r.erro}`);
}
const aceita = async (t, fn, arg) => { const r = await t.page.evaluate(fn, arg); assert.deepEqual(r, { ok: true }); };

test("02.02.1 02.02.2 02.02.3 02.02.4 pela tela: estimado 12.000, compras 5.000 e 6.500, concluir e reabrir", async () => {
  const t = await abrir("orcamento.html?id=ORC-222&tab=custos", { usuario: "andrey" });
  try {
    await t.page.locator("#o-custos").waitFor();
    assert.ok((await texto(t, "#o-custos")).includes("Só a Diretoria vê esta aba."));
    assert.equal(await texto(t, "#c-sit"), "Custo estimado não informado");
    assert.equal(await texto(t, "#c-v-est"), "não informado");
    assert.equal(await texto(t, "#c-est"), "Informar estimado");
    /* estimado */
    await t.page.locator("#c-est").click();
    await t.page.locator(".modal input[name=est]").fill("12000");
    await salvar(t);
    assert.equal(await toastTxt(t), "Custo estimado salvo.");
    assert.equal(await texto(t, "#c-est"), "Editar estimado");
    assert.equal(await texto(t, "#c-sit"), "Comprado R$ 0,00 de R$ 12.000,00");
    /* duas compras previstas */
    const prev = await t.page.evaluate(() => V.off(5));
    for (const [desc, valor] of [["Exemplo: módulos", "5000"], ["Exemplo: inversor", "6500"]]) {
      await t.page.locator("#c-add").click();
      await t.page.locator(".modal input[name=desc]").fill(desc);
      await t.page.locator(".modal input[name=valor]").fill(valor);
      await t.page.locator(".modal input[name=prev]").fill(prev);
      await salvar(t);
    }
    assert.equal(await t.page.locator("#o-custos tr[data-compra]").count(), 2);
    assert.equal(await texto(t, "#c-v-prev"), "R$ 11.500,00");
    /* primeira compra: o modal já traz o valor previsto e a data de hoje */
    await t.page.locator("[data-c-reg]").first().click();
    assert.equal(await t.page.locator(".modal input[name=valor]").inputValue(), "5000");
    assert.equal(await t.page.locator(".modal input[name=em]").inputValue(), await t.page.evaluate(() => V.off(0)));
    await salvar(t);
    assert.equal(await texto(t, "#c-sit"), "Comprado R$ 5.000,00 de R$ 12.000,00");
    assert.doesNotMatch(await texto(t, "#o-custos"), /Diferença|favorável|economia/i, "compra incompleta nunca mostra economia");
    assert.equal(await texto(t, "#c-v-real"), "R$ 5.000,00"); assert.equal(await texto(t, "#c-v-prev"), "R$ 6.500,00");
    /* concluir com compra prevista em aberto é recusado */
    await t.page.locator("#c-fim").click();
    assert.equal(await toastTxt(t), "Ainda há 1 compra(s) prevista(s): registre ou arquive antes.");
    await t.page.locator("[data-c-reg]").first().click();
    await salvar(t);
    assert.equal(await texto(t, "#c-sit"), "Comprado R$ 11.500,00 de R$ 12.000,00");
    assert.doesNotMatch(await texto(t, "#o-custos"), /Diferença|favorável/);
    /* concluir: agora sim a diferença */
    assert.equal(await texto(t, "#c-fim"), "Marcar compras concluídas");
    await t.page.locator("#c-fim").click();
    assert.equal(await texto(t, "#c-sit"), "Diferença favorável de R$ 500,00");
    assert.equal(await texto(t, "#c-fim"), "Reabrir compras");
    assert.equal(await t.page.locator("#c-add").count(), 0, "concluídas: sem nova compra prevista");
    assert.equal(await t.page.locator("[data-c-des]").count(), 0, "concluídas: sem desfazer");
    await t.page.locator("#c-fim").click();
    assert.equal(await texto(t, "#c-sit"), "Comprado R$ 11.500,00 de R$ 12.000,00");
    assert.equal(await t.page.locator("[data-c-des]").count(), 2);
    /* desfazer pela tela: pede motivo */
    await t.page.locator("[data-c-des]").first().click();
    await t.page.locator(".modal input[name=mot]").fill("valor digitado errado");
    await salvar(t);
    assert.equal(await texto(t, "#c-sit"), "Comprado R$ 6.500,00 de R$ 12.000,00");
    assert.equal(await texto(t, "#c-v-prev"), "R$ 5.000,00");
    /* arquivar a prevista: some das contas, continua na lista */
    await t.page.locator("[data-c-arq]").first().click();
    await t.page.locator(".modal input[name=mot]").fill("cliente comprou por conta");
    await salvar(t);
    assert.equal(await texto(t, "#c-v-prev"), "R$ 0,00");
    assert.ok((await texto(t, "tr.arquivada")).includes("Arquivada"));
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.02.3 02.02.4 02.02.6 o que está no exemplo: comprando, favorável, estouro sem concluir; o resto sem custo; só Diretoria vê o histórico", async () => {
  const t = await abrir("orcamento.html?id=ORC-215&tab=custos", { usuario: "ricardo" });
  try {
    await t.page.locator("#o-custos").waitFor();
    assert.equal(await texto(t, "#c-sit"), "Comprado R$ 49.800,00 de R$ 62.000,00");
    assert.equal(await texto(t, "#c-v-prev"), "R$ 6.000,00");
    assert.equal(await t.page.locator("[data-c-reg]").count(), 1, "a prevista futura pode ser registrada");
    await t.ir("orcamento.html?id=ORC-217&tab=custos");
    assert.equal(await texto(t, "#c-sit"), "Diferença favorável de R$ 500,00");
    await t.ir("orcamento.html?id=ORC-214&tab=custos");
    assert.equal(await texto(t, "#c-sit"), "Acima do estimado em R$ 700,00");
    assert.equal(await texto(t, "#c-fim"), "Marcar compras concluídas", "estouro aparece sem concluir");
    await t.ir("orcamento.html?id=ORC-201&tab=custos");
    assert.equal(await texto(t, "#c-sit"), "Comprado R$ 0,00 de R$ 16.000,00");
    assert.equal(await t.page.locator("[data-c-reg]").count(), 0);
    assert.ok((await texto(t, "#o-custos")).includes("A compra só pode ser registrada depois que o orçamento for ganho."));
    const dados = await t.page.evaluate(() => ({
      chaves: Object.keys(V.db.custos).sort(),
      exemplo: Object.values(V.db.custos).every(c => c.compras.every(k => k.desc.includes("Exemplo"))),
      formato: Object.values(V.db.custos).every(c => Object.keys(c).sort().join() === "compras,concluidas,decisoes,est" && Array.isArray(c.decisoes) && c.decisoes.length === 0 && c.compras.every(k => Object.keys(k).sort().join() === "arq,desc,id,prev,real,valor")),
      dentroDoOrc: V.db.deals.some(d => /custo|compras|est\b/i.test(Object.keys(d).join())),
    }));
    assert.deepEqual(dados.chaves, ["ORC-201", "ORC-214", "ORC-215", "ORC-217"]);
    assert.ok(dados.exemplo && dados.formato); assert.equal(dados.dentroDoOrc, false);
    /* orçamento sem custo nenhum */
    await t.ir("orcamento.html?id=ORC-222&tab=custos");
    assert.equal(await texto(t, "#c-sit"), "Custo estimado não informado");
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.02.5 não informado nunca vira R$ 0,00; zero digitado é zero", async () => {
  const t = await abrir("orcamento.html?id=ORC-201&tab=custos", { usuario: "andrey" });
  try {
    await t.page.locator("#o-custos").waitFor();
    assert.equal(await texto(t, "#c-v-est"), "R$ 16.000,00");
    /* esvaziar o campo = não informado */
    await t.page.locator("#c-est").click();
    await t.page.locator(".modal input[name=est]").fill("");
    await salvar(t);
    assert.equal(await texto(t, "#c-v-est"), "não informado");
    assert.equal(await texto(t, "#c-sit"), "Custo estimado não informado");
    assert.doesNotMatch(await texto(t, "#o-custos"), /R\$ 0,00 de|Estimado R\$ 0,00/);
    let r = await t.page.evaluate(() => ({ c: V.custosDe(V.deal("ORC-201")).est, r: V.resumoCustos(V.deal("ORC-201")) }));
    assert.equal(r.c, null); assert.deepEqual(r.r, { est: null, realizado: 0, aComprar: 0, situacao: "nao_informado", dif: null });
    /* zero digitado */
    await t.page.locator("#c-est").click();
    await t.page.locator(".modal input[name=est]").fill("0");
    await salvar(t);
    assert.equal(await texto(t, "#c-v-est"), "R$ 0,00");
    r = await t.page.evaluate(() => ({ c: V.custosDe(V.deal("ORC-201")).est, r: V.resumoCustos(V.deal("ORC-201")) }));
    assert.strictEqual(r.c, 0); assert.equal(r.r.situacao, "comprando");
    /* pelas regras: vazio, espaços e null são "não informado"; 0, "0" e "0,00" são zero */
    const q = await t.page.evaluate(() => {
      const d = V.deal("ORC-201"), s = [];
      for (const v of ["", "   ", null, undefined, 0, "0", "0,00", " 0 "]) { const x = V.salvarEstimado(d, v); s.push([x.ok, V.custosDe(d).est]); }
      return s;
    });
    assert.deepEqual(q, [[true, null], [true, null], [true, null], [true, null], [true, 0], [true, 0], [true, 0], [true, 0]]);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.02.2 centavos exatos: 0,10 + 0,20 = 0,30 e igual ao estimado", async () => {
  const t = await abrir("orcamento.html?id=ORC-222", { usuario: "andrey" });
  try {
    const r = await t.page.evaluate(() => {
      const d = V.deal("ORC-222"), hoje = V.off(0), out = {};
      out.est = V.salvarEstimado(d, "0.30");
      out.c1 = V.salvarCompra(d, { desc: "Exemplo: a", valor: "0.10", prev: hoje });
      out.c2 = V.salvarCompra(d, { desc: "Exemplo: b", valor: 0.2, prev: hoje });
      out.prev = V.resumoCustos(d);
      out.r1 = V.realizarCompra(d, 1, { valor: "0.10", em: hoje });
      out.r2 = V.realizarCompra(d, 2, { valor: "0,20", em: hoje });
      out.real = V.resumoCustos(d);
      out.fim = V.concluirCompras(d, true);
      out.igual = V.resumoCustos(d); out.txt = V.custosTexto(d);
      return out;
    });
    for (const k of ["est", "c1", "c2", "r1", "r2", "fim"]) assert.deepEqual(r[k], { ok: true }, k);
    assert.strictEqual(r.prev.aComprar, 0.3); assert.strictEqual(r.prev.realizado, 0);
    assert.strictEqual(r.real.realizado, 0.3); assert.equal(r.real.situacao, "comprando"); assert.equal(r.real.dif, null);
    assert.deepEqual(r.igual, { est: 0.3, realizado: 0.3, aComprar: 0, situacao: "igual", dif: 0 });
    assert.equal(r.txt, "Dentro do estimado, sem diferença");
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.02.3 02.02.4 situação nesta ordem: não informado, estouro, comprando, favorável, igual", async () => {
  const t = await abrir("orcamento.html?id=ORC-222", { usuario: "ricardo" });
  try {
    const r = await t.page.evaluate(() => {
      const d = V.deal("ORC-222"), hoje = V.off(0), s = x => { const y = V.resumoCustos(d); return [y.situacao, y.dif, V.custosTexto(d)]; }, out = [];
      V.salvarCompra(d, { desc: "Exemplo: x", valor: 700, prev: hoje }); V.realizarCompra(d, 1, { valor: 700, em: hoje });
      out.push(s()); /* sem estimado, mesmo com compra */
      V.salvarEstimado(d, 1000); out.push(s()); /* comprando */
      V.salvarCompra(d, { desc: "Exemplo: y", valor: 400, prev: hoje }); V.realizarCompra(d, 2, { valor: 400, em: hoje });
      out.push(s()); /* 1.100 > 1.000: estouro sem concluir */
      V.concluirCompras(d, true); out.push(s()); /* estouro também concluído */
      V.concluirCompras(d, false); V.desfazerCompra(d, 2, "valor errado"); V.realizarCompra(d, 2, { valor: 300, em: hoje }); /* 1.000 */
      out.push(s()); V.concluirCompras(d, true); out.push(s()); /* igual */
      V.concluirCompras(d, false); V.salvarEstimado(d, 1000.5); V.concluirCompras(d, true); out.push(s()); /* favorável de 0,50 */
      return out;
    });
    assert.deepEqual(r.map(x => [x[0], x[1], lim(x[2])]), [
      ["nao_informado", null, "Custo estimado não informado"],
      ["comprando", null, "Comprado R$ 700,00 de R$ 1.000,00"],
      ["estouro", 100, "Acima do estimado em R$ 100,00"],
      ["estouro", 100, "Acima do estimado em R$ 100,00"],
      ["comprando", null, "Comprado R$ 1.000,00 de R$ 1.000,00"],
      ["igual", 0, "Dentro do estimado, sem diferença"],
      ["favoravel", 0.5, "Diferença favorável de R$ 0,50"],
    ]);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.02.1 02.02.2 as regras recusam o que não vale e não mudam nada", async () => {
  const t = await abrir("orcamento.html?id=ORC-222", { usuario: "andrey" });
  try {
    const hoje = await t.page.evaluate(() => V.off(0));
    /* estimado */
    for (const v of ["abc", "-5", -1, "12 mil", NaN]) await recusa(t, v => V.salvarEstimado(V.deal("ORC-222"), v), v, /só com números|negativo/);
    await recusa(t, () => V.salvarEstimado(V.deal("ORC-222"), -1), null, "O custo estimado não pode ser negativo.");
    /* compra prevista */
    const base = { desc: "Exemplo: módulos", valor: 100, prev: hoje };
    for (const [campo, v, msg] of [["desc", "   ", "Descreva a compra."], ["desc", undefined, "Descreva a compra."], ["valor", 0, /maior que zero/], ["valor", "-3", /maior que zero/], ["valor", "x", /maior que zero/], ["valor", "", /maior que zero/], ["prev", "", /data prevista/], ["prev", "2026-02-30", /data prevista/], ["prev", "10/12/2026", /data prevista/], ["id", 99, "Compra não encontrada."]])
      await recusa(t, ([b, campo, v]) => V.salvarCompra(V.deal("ORC-222"), Object.assign({}, b, { [campo]: v })), [base, campo, v], msg);
    /* data passada vale */
    await aceita(t, ([b]) => V.salvarCompra(V.deal("ORC-222"), Object.assign({}, b, { prev: V.off(-9) })), [base]);
    await aceita(t, ([b]) => V.salvarCompra(V.deal("ORC-222"), Object.assign({}, b, { desc: "Exemplo: cabos" })), [base]);
    await aceita(t, () => V.salvarCompra(V.deal("ORC-222"), { desc: "Exemplo: quadro", valor: 50, prev: V.off(0) }), null);
    /* editar a prevista */
    await aceita(t, () => V.salvarCompra(V.deal("ORC-222"), { id: 1, desc: "Exemplo: módulos 550 W", valor: "150,5", prev: V.off(2) }), null);
    assert.deepEqual(await t.page.evaluate(() => { const k = V.custosDe(V.deal("ORC-222")).compras[0]; return [k.desc, k.valor, k.prev === V.off(2)]; }), ["Exemplo: módulos 550 W", 150.5, true]);
    /* realizar */
    await recusa(t, () => V.realizarCompra(V.deal("ORC-222"), 1, { valor: 0, em: V.off(0) }), null, "Informe o valor comprado (maior que zero).");
    await recusa(t, () => V.realizarCompra(V.deal("ORC-222"), 1, { valor: "abc", em: V.off(0) }), null, "Informe o valor comprado (maior que zero).");
    await recusa(t, () => V.realizarCompra(V.deal("ORC-222"), 1, { valor: 10, em: V.off(1) }), null, "A data da compra não pode ser futura.");
    await recusa(t, () => V.realizarCompra(V.deal("ORC-222"), 1, { valor: 10, em: "2026-13-01" }), null, "Informe a data da compra.");
    await recusa(t, () => V.realizarCompra(V.deal("ORC-222"), 77, { valor: 10, em: V.off(0) }), null, "Compra não encontrada.");
    await aceita(t, () => V.realizarCompra(V.deal("ORC-222"), 1, { valor: 160, em: V.off(-1) }), null);
    await recusa(t, () => V.realizarCompra(V.deal("ORC-222"), 1, { valor: 10, em: V.off(0) }), null, "Essa compra já está registrada como realizada.");
    await recusa(t, () => V.salvarCompra(V.deal("ORC-222"), { id: 1, desc: "x", valor: 1, prev: V.off(0) }), null, "Compra já realizada não se edita: desfaça o registro antes.");
    await recusa(t, () => V.arquivarCompra(V.deal("ORC-222"), 1, "x"), null, "Compra realizada não se arquiva: desfaça o registro antes.");
    /* arquivar */
    await aceita(t, () => V.arquivarCompra(V.deal("ORC-222"), 3, ""), null);
    await recusa(t, () => V.arquivarCompra(V.deal("ORC-222"), 3, "x"), null, "Essa compra já está arquivada.");
    await recusa(t, () => V.realizarCompra(V.deal("ORC-222"), 3, { valor: 10, em: V.off(0) }), null, "Essa compra está arquivada.");
    await recusa(t, () => V.salvarCompra(V.deal("ORC-222"), { id: 3, desc: "x", valor: 1, prev: V.off(0) }), null, "Essa compra está arquivada e não se edita.");
    assert.equal(await t.page.evaluate(() => V.resumoCustos(V.deal("ORC-222")).aComprar), 100, "a arquivada sai das contas (só a prevista 2 de 100 fica)");
    /* desfazer */
    await recusa(t, () => V.desfazerCompra(V.deal("ORC-222"), 1, "  "), null, "Diga o motivo de desfazer o registro da compra.");
    await recusa(t, () => V.desfazerCompra(V.deal("ORC-222"), 2, "motivo"), null, "Essa compra não está registrada como realizada.");
    /* concluir */
    await recusa(t, () => V.concluirCompras(V.deal("ORC-222"), true), null, "Ainda há 1 compra(s) prevista(s): registre ou arquive antes.");
    await recusa(t, () => V.concluirCompras(V.deal("ORC-222"), "sim"), null, /concluídas ou não/);
    await aceita(t, () => V.arquivarCompra(V.deal("ORC-222"), 2, "desistiu"), null);
    await aceita(t, () => V.concluirCompras(V.deal("ORC-222"), true), null);
    /* concluídas: nada de mexer nas compras */
    await recusa(t, () => V.salvarCompra(V.deal("ORC-222"), { desc: "x", valor: 1, prev: V.off(0) }), null, "Reabra as compras antes.");
    await recusa(t, () => V.desfazerCompra(V.deal("ORC-222"), 1, "motivo"), null, "Reabra as compras antes.");
    await recusa(t, () => V.realizarCompra(V.deal("ORC-222"), 2, { valor: 1, em: V.off(0) }), null, "Reabra as compras antes.");
    await aceita(t, () => V.concluirCompras(V.deal("ORC-222"), false), null);
    /* concluir sem nenhuma compra realizada */
    await aceita(t, () => V.desfazerCompra(V.deal("ORC-222"), 1, "lançada por engano"), null);
    await aceita(t, () => V.arquivarCompra(V.deal("ORC-222"), 1, "refeita depois"), null);
    await recusa(t, () => V.concluirCompras(V.deal("ORC-222"), true), null, "Registre ao menos uma compra realizada antes de concluir.");
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.02.1 02.02.2 compra realizada e conclusão só em orçamento ganho; perdido, congelado e arquivado só para consulta", async () => {
  const t = await abrir("orcamento.html?id=ORC-201", { usuario: "andrey" });
  try {
    const st = await t.page.evaluate(() => ["ORC-201", "ORC-216", "ORC-212", "ORC-222"].map(id => V.deal(id).status));
    assert.deepEqual(st, ["aberta", "perdida", "congelada", "ganha"]);
    /* em andamento: estimado e prevista valem; realizar e concluir não */
    await aceita(t, () => V.salvarCompra(V.deal("ORC-201"), { desc: "Exemplo: quadro", valor: 800, prev: V.off(3) }), null);
    await recusa(t, () => V.realizarCompra(V.deal("ORC-201"), 1, { valor: 800, em: V.off(0) }), null, "Só orçamento ganho registra compra realizada.");
    await recusa(t, () => V.concluirCompras(V.deal("ORC-201"), true), null, "Só orçamento ganho tem compras concluídas.");
    await recusa(t, () => V.concluirCompras(V.deal("ORC-201"), false), null, "Só orçamento ganho tem compras concluídas.");
    /* perdido, congelado e arquivado: tudo recusado */
    await t.page.evaluate(() => { const d = V.deal("ORC-222"); V.salvarEstimado(d, 100); V.salvarCompra(d, { desc: "Exemplo: a", valor: 10, prev: V.off(0) }); d.arq = { em: V.off(0), por: "Andrey", mot: "" }; V.save(); });
    for (const [id, qual] of [["ORC-216", /perdido/], ["ORC-212", /congelado/], ["ORC-222", /arquivado/]]) {
      const msg = /só para consulta/;
      await recusa(t, id => V.salvarEstimado(V.deal(id), 5), id, msg);
      await recusa(t, id => V.salvarCompra(V.deal(id), { desc: "x", valor: 1, prev: V.off(0) }), id, qual);
      await recusa(t, id => V.salvarCompra(V.deal(id), { id: 1, desc: "x", valor: 1, prev: V.off(0) }), id, msg);
      await recusa(t, id => V.realizarCompra(V.deal(id), 1, { valor: 1, em: V.off(0) }), id, msg);
      await recusa(t, id => V.desfazerCompra(V.deal(id), 1, "x"), id, msg);
      await recusa(t, id => V.arquivarCompra(V.deal(id), 1, "x"), id, msg);
      await recusa(t, id => V.concluirCompras(V.deal(id), true), id, msg);
    }
    /* na tela: sem botões, com o aviso */
    for (const id of ["ORC-216", "ORC-222"]) {
      await t.ir(`orcamento.html?id=${id}&tab=custos`);
      await t.page.locator("#o-custos").waitFor();
      assert.equal(await t.page.locator("#o-custos button").count(), 0, id);
      assert.match(await texto(t, "#o-custos"), /só para consulta/);
    }
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

for (const usuario of ["joao", "jessica", "vitor"]) {
  test(`02.02.1 02.02.6 ${usuario}: toda regra de custos é recusada, o banco não muda e as consultas voltam vazias`, async () => {
    const t = await abrir("orcamento.html?id=ORC-222", { usuario: "andrey" });
    try {
      await t.page.evaluate(() => { const d = V.deal("ORC-222"); V.salvarEstimado(d, 5000); V.salvarCompra(d, { desc: "Exemplo: a", valor: 100, prev: V.off(0) }); V.salvarCompra(d, { desc: "Exemplo: b", valor: 200, prev: V.off(0) }); V.realizarCompra(d, 1, { valor: 100, em: V.off(0) }); });
      await como(t, usuario);
      const antes = await foto(t);
      const r = await t.page.evaluate(() => {
        const d = V.deal("ORC-222"), hoje = V.off(0);
        return {
          est: V.salvarEstimado(d, 100), compra: V.salvarCompra(d, { desc: "x", valor: 1, prev: hoje }), edita: V.salvarCompra(d, { id: 2, desc: "x", valor: 1, prev: hoje }),
          realiza: V.realizarCompra(d, 2, { valor: 200, em: hoje }), desfaz: V.desfazerCompra(d, 1, "motivo"), arq: V.arquivarCompra(d, 2, "motivo"),
          conclui: V.concluirCompras(d, true), reabre: V.concluirCompras(d, false),
          de: V.custosDe(d), resumo: V.resumoCustos(d), html: V.custosHtml(d), texto: V.custosTexto(d), tag: V.custosTag(d), proj: V.custosProjetoHtml(d),
        };
      });
      for (const k of ["est", "compra", "edita", "realiza", "desfaz", "arq", "conclui", "reabre"]) assert.deepEqual(r[k], { ok: false, erro: SO_DIRETORIA }, k);
      assert.deepEqual([r.de, r.resumo, r.html, r.texto, r.tag, r.proj], [null, null, "", "", "", ""]);
      assert.equal(await foto(t), antes, "o banco não mudou");
      assert.deepEqual(t.erros, []);
    } finally { await t.fechar(); }
  });

  test(`02.02.1 02.02.6 ${usuario} não vê aba, bloco do projeto nem histórico de custos`, async () => {
    const t = await abrir("orcamento.html?id=ORC-222", { usuario: "andrey" });
    try {
      await t.page.evaluate(() => { const d = V.deal("ORC-222"); V.salvarEstimado(d, 5000); V.salvarCompra(d, { desc: "Exemplo: sinal secreto", valor: 100, prev: V.off(0) }); V.realizarCompra(d, 1, { valor: 100, em: V.off(0) }); V.concluirCompras(d, true); });
      assert.ok(await t.page.evaluate(() => V.db.hist.filter(h => h.ref === "ORC-222" && h.restrito === true).length) >= 4);
      await irComo(t, usuario, "orcamento.html?id=ORC-222&tab=custos");
      await t.page.locator("#o-info").waitFor();
      assert.equal(await t.page.locator("[data-tab=custos]").count(), 0);
      assert.equal(await t.page.locator("#o-custos").count(), 0);
      assert.ok((await texto(t, ".tabs .on")).startsWith("Contatos"), "?tab=custos abre Contatos");
      assert.doesNotMatch(await texto(t, "body"), /Custos|Custo estimado|Comprado|Compra prevista|Materiais|sinal secreto/);
      await t.page.locator("[data-tab=hist]").click();
      const hist = await texto(t, ".tabs + .card");
      assert.doesNotMatch(hist, /Custo estimado|Compra de materiais|Compras de materiais|sinal secreto/);
      /* orçamento do exemplo com custo */
      await t.ir("orcamento.html?id=ORC-215&tab=custos");
      await t.page.locator("#o-info").waitFor();
      assert.doesNotMatch(await texto(t, "body"), /Custos|Exemplo: módulos|Comprado/);
      /* projeto, com e sem o bloco */
      for (const id of ["OBR-098-PRO-03", "OBR-098-PRO-02"]) {
        await t.ir(`projeto.html?id=${id}`);
        await t.page.locator("#p-resumo").waitFor();
        assert.equal(await t.page.locator("#p-mat").count(), 0, id);
        assert.doesNotMatch(await texto(t, "#p-resumo"), /Materiais|Custos|Sem orçamento: sem dados financeiros/);
      }
      assert.deepEqual(t.erros, []);
    } finally { await t.fechar(); }
  });
}

test("02.02.1 02.02.6 a Diretoria vê a aba depois de Pagamento, o bloco no projeto e o histórico restrito", async () => {
  const t = await abrir("orcamento.html?id=ORC-222", { usuario: "andrey" });
  try {
    await t.page.evaluate(() => { const d = V.deal("ORC-222"); V.salvarEstimado(d, 5000); V.salvarCompra(d, { desc: "Exemplo: cabos", valor: 100, prev: V.off(0) }); V.realizarCompra(d, 1, { valor: 100, em: V.off(0) }); V.concluirCompras(d, true); });
    await irComo(t, "ricardo", "orcamento.html?id=ORC-222&tab=custos");
    await t.page.locator("#o-custos").waitFor();
    assert.deepEqual(await t.page.locator(".tabs [data-tab]").evaluateAll(a => a.map(b => b.dataset.tab)), ["contatos", "check", "pag", "custos", "hist"]);
    assert.ok((await texto(t, ".tabs .on")).startsWith("Custos"));
    assert.equal(await texto(t, "#c-sit"), "Diferença favorável de R$ 4.900,00");
    /* histórico: textos claros, só para a Diretoria */
    await t.page.locator("[data-tab=hist]").click();
    const h = await texto(t, ".tabs + .card");
    assert.ok(h.includes("Custo estimado de materiais") && h.includes("Compra de materiais") && h.includes("Compras de materiais"), h);
    const lin = await t.page.evaluate(() => V.db.hist.filter(x => x.ref === "ORC-222").map(x => [x.label, x.restrito]));
    assert.deepEqual(lin, [["Custo estimado de materiais", true], ["Compra de materiais", true], ["Compra de materiais", true], ["Compras de materiais", true]]);
    /* projeto do orçamento */
    await t.ir("projeto.html?id=OBR-098-PRO-03");
    await t.page.locator("#p-mat").waitFor();
    const bloco = await texto(t, "#p-mat");
    assert.ok(bloco.includes("Materiais") && bloco.includes("Diferença favorável de R$ 4.900,00"), bloco);
    assert.equal(await t.page.locator("#p-mat a").getAttribute("href"), "orcamento.html?id=ORC-222&tab=custos");
    assert.equal(await t.page.locator("#p-pag").count(), 1, "ao lado do Pagamento");
    /* projeto criado direto na obra, sem orçamento */
    const sem = await t.page.evaluate(() => V.allProjects().find(x => !x.orc && !V.db.deals.some(d => d.projeto === x.code)).code);
    await t.ir(`projeto.html?id=${sem}`);
    await t.page.locator("#p-mat").waitFor();
    assert.ok((await texto(t, "#p-mat")).includes("Sem orçamento: sem dados financeiros"));
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.02.1 02.02.2 perdido: a Diretoria só consulta, sem botão de custo", async () => {
  const t = await abrir("orcamento.html?id=ORC-216&tab=custos", { usuario: "ricardo" });
  try {
    await t.page.locator("#o-custos").waitFor();
    assert.equal(await t.page.locator("#o-custos button").count(), 0);
    assert.ok((await texto(t, "#o-custos")).includes("Este orçamento está perdido: os custos são só para consulta."));
    assert.equal(await texto(t, "#c-sit"), "Custo estimado não informado");
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.02.7 descrição com HTML aparece como texto, na lista e no histórico; não há mão de obra nem itens", async () => {
  const t = await abrir("orcamento.html?id=ORC-222&tab=custos", { usuario: "andrey" });
  try {
    await t.page.locator("#o-custos").waitFor();
    await t.page.locator("#c-add").click();
    await t.page.locator(".modal input[name=desc]").fill("Exemplo: <b>negrito</b> & <img src=x onerror=alert(1)>");
    await t.page.locator(".modal input[name=valor]").fill("10");
    await t.page.locator(".modal input[name=prev]").fill(await t.page.evaluate(() => V.off(1)));
    await salvar(t);
    assert.ok((await texto(t, "#o-custos tbody")).includes("<b>negrito</b> & <img src=x onerror=alert(1)>"));
    assert.equal(await t.page.locator("#o-custos tbody b, #o-custos tbody img").count(), 0);
    await t.page.locator("[data-tab=hist]").click();
    assert.ok((await texto(t, ".tabs + .card")).includes("<b>negrito</b>"));
    assert.equal(await t.page.locator(".tabs + .card b, .tabs + .card img").count(), 0);
    const c = await texto(t, "#page");
    assert.doesNotMatch(c, /mão de obra|Quantidade|Item /i);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.02.1 banco gravado antes dos custos abre sem quebrar e começa sem nenhum custo", async () => {
  const t = await abrir("orcamento.html?id=ORC-215&tab=custos", { usuario: "andrey" });
  try {
    await t.page.locator("#o-custos").waitFor();
    await t.page.evaluate(() => { delete V.db.custos; V.save(); });
    await t.ir("orcamento.html?id=ORC-215&tab=custos");
    await t.page.locator("#o-custos").waitFor();
    assert.equal(await texto(t, "#c-sit"), "Custo estimado não informado");
    await t.ir("projeto.html?id=OBR-098-PRO-02");
    await t.page.locator("#p-mat").waitFor();
    await t.ir("orcamento.html?id=ORC-215&tab=custos");
    await t.page.locator("#c-est").click();
    await t.page.locator(".modal input[name=est]").fill("100");
    await salvar(t);
    assert.equal(await texto(t, "#c-v-est"), "R$ 100,00");
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.02.1 em 375 px a página não rola para o lado (aba Custos e bloco do projeto)", async () => {
  const t = await abrir("orcamento.html?id=ORC-215&tab=custos", { usuario: "andrey", largura: 375 });
  try {
    await t.page.locator("#o-custos").waitFor();
    await t.page.evaluate(() => V.salvarCompra(V.deal("ORC-215"), { desc: "Exemplo: " + "descrição muito longa de material ".repeat(6) + "x".repeat(60), valor: 1234567.89, prev: V.off(2) }));
    for (const url of ["orcamento.html?id=ORC-215&tab=custos", "orcamento.html?id=ORC-214&tab=custos", "projeto.html?id=OBR-098-PRO-02"]) {
      await t.ir(url);
      await t.page.locator("#o-custos, #p-mat").first().waitFor();
      assert.deepEqual(await t.page.evaluate(() => [document.documentElement.scrollWidth <= 375, document.body.scrollWidth <= 375]), [true, true], url);
    }
    await t.ir("orcamento.html?id=ORC-215&tab=custos");
    await t.page.locator("#c-est").click();
    assert.equal(await t.page.evaluate(() => document.documentElement.scrollWidth <= 375), true, "modal aberto");
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});
