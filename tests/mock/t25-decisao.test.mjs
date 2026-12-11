import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { abrir } from "./helpers.mjs";

const MOCK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "mockup");
const telas = fs.readdirSync(MOCK).filter(f => f.endsWith(".html") && f !== "entrar.html").sort();
const lim = s => String(s).replace(/\s+/g, " ").trim();
const texto = async (t, sel) => lim(await t.page.locator(sel).first().textContent());
const toastTxt = t => t.page.locator(".toast").last().textContent().then(lim);
const como = (t, usuario) => t.page.evaluate(u => { const k = Object.keys(sessionStorage).find(x => x.endsWith("-sessao")); sessionStorage.setItem(k, JSON.stringify({ usuario: u, em: Date.now(), ate: null })); }, usuario);
const irComo = async (t, usuario, url) => { await como(t, usuario); await t.ir(url); };
const foto = t => t.page.evaluate(() => JSON.stringify(V.db));
/* os dados do dinheiro: navegar por telas só marca tarefas como vistas e a última área, nada daqui */
const fotoDados = t => t.page.evaluate(() => JSON.stringify([V.db.custos, V.db.hist, V.db.deals, V.db.locais, V.db.clients]));
const off = (t, n) => t.page.evaluate(n => V.off(n), n);
const dmy = async (t, n) => { const s = await off(t, n); return `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`; };
const salvar = t => t.page.locator(".modal button:not([data-x])").click();
const AVISO = "Saldo dos projetos. Não é o saldo bancário e não inclui mão de obra.";
/* ORC-214 (projeto OBR-110-PRO-02, com contrato) já nasce com falta de 9.700 hoje */
const FALTA214 = 970000;
const F214 = () => { const f = V.fluxoProjeto(V.deal("ORC-214")); return [f.falta, f.faltaEm, V.situacaoCaixa(V.deal("ORC-214"))]; };

async function recusa(t, fn, arg, esperado) {
  const antes = await foto(t);
  const r = await t.page.evaluate(fn, arg);
  assert.equal(r.ok, false, "deveria recusar");
  if (esperado instanceof RegExp) assert.match(r.erro, esperado); else assert.equal(r.erro, esperado);
  assert.equal(await foto(t), antes, `o banco não mudou: ${r.erro}`);
}

test("02.04.1 a falta aparece em texto para a Diretoria: aba, projeto, painel e fluxo", async () => {
  const t = await abrir("orcamento.html?id=ORC-214&tab=custos", { usuario: "andrey" });
  try {
    await t.page.locator("#o-fluxo").waitFor();
    const hoje = await dmy(t, 0);
    assert.equal(await texto(t, "#f-sit"), `Falta de R$ 9.700,00 em ${hoje}`);
    assert.equal(await texto(t, "#f-aut"), "Autorizar avanço");
    await t.ir("projeto.html?id=OBR-110-PRO-02");
    await t.page.locator("#p-mat").waitFor();
    assert.equal(await texto(t, "#p-caixa"), `Caixa: Falta de R$ 9.700,00 em ${hoje}`);
    await t.ir("pv-painel.html");
    await t.page.locator("#w-caixa").waitFor();
    const c = await texto(t, "#w-caixa");
    assert.match(c, /Com falta de caixa \(2\)/); assert.match(c, /Com avanço autorizado \(0\)/);
    assert.ok(c.includes("ORC-214 · Padaria Exemplo Ltda") && c.includes(`Falta de R$ 9.700,00 em ${hoje}`), c);
    assert.ok(c.includes(AVISO));
    assert.equal(await t.page.locator("#w-caixa a[href='fluxo.html']").count(), 1);
    assert.equal(await t.page.locator("#w-caixa a[href='orcamento.html?id=ORC-214&tab=custos']").count(), 1);
    await t.page.locator("#w-caixa a[href='fluxo.html']").click();
    await t.page.locator("#f-projetos").waitFor();
    assert.equal(await t.page.locator(".side nav a.on").textContent(), "Fluxo dos projetos");
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.04.2 pela tela: justificativa obrigatória; ficam pessoa, data e valor da falta; o histórico é restrito", async () => {
  const t = await abrir("orcamento.html?id=ORC-214&tab=custos", { usuario: "andrey" });
  try {
    await t.page.locator("#f-aut").click();
    const modal = await texto(t, ".modal");
    assert.ok(modal.includes("Falta de R$ 9.700,00 em " + await dmy(t, 0)), modal);
    /* só espaços vale como vazio */
    await t.page.locator(".modal textarea[name=mot]").fill("    ");
    const antes = await foto(t);
    await salvar(t);
    assert.equal(await toastTxt(t), "Escreva a justificativa para avançar mesmo com a falta de caixa.");
    assert.equal(await t.page.locator(".modal").count(), 1, "o modal continua aberto");
    assert.equal(await foto(t), antes);
    await t.page.locator(".modal textarea[name=mot]").fill("  Cliente pagou o sinal; compra antecipada para garantir o preço.  ");
    await salvar(t);
    assert.equal(await toastTxt(t), "Avanço autorizado.");
    const dec = await t.page.evaluate(() => V.db.custos["ORC-214"].decisoes);
    assert.equal(dec.length, 1);
    assert.deepEqual(Object.keys(dec[0]).sort(), ["em", "falta", "motivo", "por"]);
    assert.match(dec[0].em, /^\d{4}-\d\d-\d\dT\d\d:\d\d$/);
    assert.equal(dec[0].em.slice(0, 10), await off(t, 0));
    assert.deepEqual([dec[0].por, dec[0].motivo, dec[0].falta], ["Andrey", "Cliente pagou o sinal; compra antecipada para garantir o preço.", FALTA214]);
    assert.deepEqual((await t.page.evaluate(() => V.db.hist.filter(h => h.ref === "ORC-214" && h.label === "Decisão de caixa").map(h => [h.who, h.restrito, h.to]))).map(([a, b, c]) => [a, b, lim(c)]),
      [["Andrey", true, `Avanço autorizado com falta de R$ 9.700,00 em ${await dmy(t, 0)} · motivo: Cliente pagou o sinal; compra antecipada para garantir o preço.`]]);
    /* a tela: situação, sem botão, decisão listada */
    assert.match(await texto(t, "#f-sit"), /^Avanço autorizado por Andrey em \d\d\/\d\d\/\d{4} \d\d:\d\d\./);
    assert.equal(await t.page.locator("#f-aut").count(), 0);
    const lista = await texto(t, "#f-decisoes");
    assert.ok(lista.includes("Andrey") && lista.includes("falta de R$ 9.700,00") && lista.includes("Cliente pagou o sinal"), lista);
    await t.page.locator("[data-tab=hist]").click();
    assert.ok((await texto(t, ".tabs + .card")).includes("Decisão de caixa"));
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.04.2 a regra recusa o que não vale e não muda nada", async () => {
  const t = await abrir("orcamento.html?id=ORC-214", { usuario: "ricardo" });
  try {
    for (const m of ["", "   ", "\n\t ", null, undefined]) await recusa(t, m => V.autorizarAvanco(V.deal("ORC-214"), m), m, "Escreva a justificativa para avançar mesmo com a falta de caixa.");
    await recusa(t, () => V.autorizarAvanco(V.deal("ORC-214"), "x".repeat(501)), null, "A justificativa pode ter até 500 caracteres.");
    await recusa(t, () => V.autorizarAvanco(V.deal("ORC-201"), "motivo"), null, "Só orçamento ganho e não arquivado tem avanço autorizado.");
    await recusa(t, () => V.autorizarAvanco(V.deal("ORC-216"), "motivo"), null, "Só orçamento ganho e não arquivado tem avanço autorizado.");
    await recusa(t, () => V.autorizarAvanco(V.deal("ORC-222"), "motivo"), null, "Não há falta de caixa prevista: não é preciso autorizar.");
    await recusa(t, () => V.autorizarAvanco(null, "motivo"), null, "Orçamento não encontrado.");
    await t.page.evaluate(() => { V.deal("ORC-215").arq = { em: V.off(0), por: "Ricardo", mot: "" }; V.save(); });
    await recusa(t, () => V.autorizarAvanco(V.deal("ORC-215"), "motivo"), null, "Só orçamento ganho e não arquivado tem avanço autorizado.");
    /* exatamente 500 vale */
    assert.deepEqual(await t.page.evaluate(() => V.autorizarAvanco(V.deal("ORC-214"), "y".repeat(500))), { ok: true });
    assert.equal(await t.page.evaluate(() => V.db.custos["ORC-214"].decisoes[0].motivo.length), 500);
    assert.equal(await t.page.evaluate(() => V.db.custos["ORC-214"].decisoes[0].por), "Ricardo");
    /* sem registro de custos: a decisão cria o registro completo */
    await t.page.evaluate(() => { V.salvarCompra(V.deal("ORC-222"), { desc: "Exemplo: a", valor: 100, prev: V.off(1) }); delete V.db.custos["ORC-222"]; V.save(); });
    assert.deepEqual(await t.page.evaluate(() => V.situacaoCaixa(V.deal("ORC-222"))), "incompleto");
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.04.3 a falta passa do autorizado por 1 centavo e o aviso volta; a decisão antiga fica no histórico", async () => {
  const t = await abrir("orcamento.html?id=ORC-214&tab=custos", { usuario: "andrey" });
  try {
    assert.deepEqual(await t.page.evaluate(F214), [FALTA214, await off(t, 0), "falta"]);
    assert.deepEqual(await t.page.evaluate(() => V.autorizarAvanco(V.deal("ORC-214"), "Primeira decisão")), { ok: true });
    assert.equal((await t.page.evaluate(F214))[2], "autorizada");
    /* +1 centavo de compra prevista */
    assert.deepEqual(await t.page.evaluate(() => V.salvarCompra(V.deal("ORC-214"), { desc: "Exemplo: parafusos", valor: "0.01", prev: V.off(1) })), { ok: true });
    assert.deepEqual(await t.page.evaluate(F214), [FALTA214 + 1, await off(t, 1), "falta"], "o ponto mais baixo passa para amanhã");
    await t.ir("orcamento.html?id=ORC-214&tab=custos");
    await t.page.locator("#f-sit").waitFor();
    assert.equal(await texto(t, "#f-sit"), `Falta de R$ 9.700,01 em ${await dmy(t, 1)}`);
    assert.equal(await t.page.locator("#f-aut").count(), 1, "o aviso e o botão voltam");
    assert.ok((await texto(t, "#f-decisoes")).includes("Primeira decisão"), "a decisão antiga continua visível");
    await t.page.locator("#f-aut").click();
    await t.page.locator(".modal textarea[name=mot]").fill("Segunda decisão, com o centavo a mais");
    await salvar(t);
    assert.equal((await t.page.evaluate(F214))[2], "autorizada");
    const dec = await t.page.evaluate(() => V.db.custos["ORC-214"].decisoes.map(d => [d.motivo, d.falta]));
    assert.deepEqual(dec, [["Primeira decisão", FALTA214], ["Segunda decisão, com o centavo a mais", FALTA214 + 1]]);
    const ls = await t.page.locator("#f-decisoes [data-f-dec]").allTextContents();
    assert.equal(ls.length, 2); assert.ok(lim(ls[0]).includes("Segunda decisão") && lim(ls[1]).includes("Primeira decisão"), "a mais nova primeiro");
    assert.equal(await t.page.evaluate(() => V.db.hist.filter(h => h.ref === "ORC-214" && h.label === "Decisão de caixa").length), 2);
    /* a falta diminui: continua autorizada, mesmo abaixo do valor das duas decisões */
    assert.deepEqual(await t.page.evaluate(() => V.registrarBaixa(V.deal("ORC-214"), 2, { valor: 5000, em: V.off(0), forma: "Pix" })), { ok: true });
    assert.deepEqual(await t.page.evaluate(F214), [470001, await off(t, 1), "autorizada"]);
    await t.ir("orcamento.html?id=ORC-214&tab=custos");
    assert.match(await texto(t, "#f-sit"), /^Avanço autorizado por Andrey em .*Falta atual de R\$ 4\.700,01/);
    assert.equal(await t.page.locator("#f-aut").count(), 0);
    /* a falta some: sem falta, a regra não precisa de decisão */
    assert.deepEqual(await t.page.evaluate(() => V.registrarBaixa(V.deal("ORC-214"), 2, { valor: 5000, em: V.off(0), forma: "Pix" })), { ok: true });
    assert.equal((await t.page.evaluate(F214))[2], "ok");
    await recusa(t, () => V.autorizarAvanco(V.deal("ORC-214"), "motivo"), null, "Não há falta de caixa prevista: não é preciso autorizar.");
    assert.equal(await t.page.evaluate(() => V.db.custos["ORC-214"].decisoes.length), 2, "o histórico das decisões é mantido");
    /* a falta volta maior que a última decisão (compra grande) */
    await t.page.evaluate(() => V.salvarCompra(V.deal("ORC-214"), { desc: "Exemplo: baterias", valor: 20000, prev: V.off(2) }));
    assert.equal((await t.page.evaluate(F214))[2], "falta");
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.04.4 com falta de caixa e contrato assinado, o projeto agenda normalmente (autorizado ou não)", async () => {
  const t = await abrir("projeto.html?id=OBR-110-PRO-02", { usuario: "andrey" });
  try {
    const p = await t.page.evaluate(() => { const x = V.projeto("OBR-110-PRO-02").p; return [x.sit, !!x.contrato, V.situacaoCaixa(V.deal("ORC-214"))]; });
    assert.deepEqual(p, ["Aguardando agendamento", true, "falta"]);
    await t.page.locator("#agendar").click();
    await t.page.locator(".modal input[name=d]").fill(await off(t, 9));
    await salvar(t);
    assert.deepEqual(await t.page.evaluate(() => { const x = V.projeto("OBR-110-PRO-02").p; return [x.sit, x.agendado]; }), ["Agendada", await off(t, 9)]);
    assert.equal(await t.page.evaluate(() => V.situacaoCaixa(V.deal("ORC-214"))), "falta", "agendar não mexe na decisão de caixa");
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.04.4 sem contrato assinado não agenda, mesmo com o avanço autorizado", async () => {
  const t = await abrir("projeto.html?id=OBR-103-PRO-03", { usuario: "andrey" });
  try {
    const r = await t.page.evaluate(() => { const d = V.deal("ORC-221"); return [V.salvarEstimado(d, 20000), V.salvarCompra(d, { desc: "Exemplo: kit", valor: 20000, prev: V.off(1) }), V.autorizarAvanco(d, "Compra antecipada para fechar o preço do lote")]; });
    assert.deepEqual(r, [{ ok: true }, { ok: true }, { ok: true }]);
    assert.equal(await t.page.evaluate(() => V.situacaoCaixa(V.deal("ORC-221"))), "autorizada");
    await t.ir("projeto.html?id=OBR-103-PRO-03");
    await t.page.locator("#p-resumo").waitFor();
    assert.equal(await t.page.locator("#agendar").count(), 0);
    assert.match(await texto(t, "#p-caixa"), /^Caixa: Avanço autorizado por Andrey/);
    await t.page.locator("#sit").selectOption("Agendada");
    assert.equal(await toastTxt(t), "Primeiro registre o contrato assinado (etapa 1 do projeto).");
    assert.deepEqual(await t.page.evaluate(() => { const x = V.projeto("OBR-103-PRO-03").p; return [x.sit, x.agendado, x.contrato]; }), ["Aguardando agendamento", null, null]);
    /* com o contrato assinado, agenda do mesmo jeito */
    await t.page.locator("#contrato").click();
    await t.page.locator("#agendar").click();
    await salvar(t);
    assert.equal(await t.page.evaluate(() => V.projeto("OBR-103-PRO-03").p.sit), "Agendada");
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.04.1 painel pós-venda: projetos em falta e autorizados escritos separadamente", async () => {
  const t = await abrir("pv-painel.html", { usuario: "ricardo" });
  try {
    await t.page.evaluate(() => V.autorizarAvanco(V.deal("ORC-215"), "Aguardando o recebimento do sinal"));
    await t.ir("pv-painel.html");
    await t.page.locator("#w-caixa").waitFor();
    const blocos = await t.page.locator("#w-caixa h3").allTextContents();
    assert.deepEqual(blocos.map(lim), ["Com falta de caixa (1)", "Com avanço autorizado (1)"]);
    const c = await texto(t, "#w-caixa");
    assert.ok(c.indexOf("ORC-214") < c.indexOf("Com avanço autorizado") && c.indexOf("ORC-215") > c.indexOf("Com avanço autorizado"), c);
    assert.match(c, /ORC-215 · Condomínio Exemplo JardimAvanço autorizado por Ricardo/);
    assert.match(c, /2 projeto\(s\) com previsão incompleta/);
    /* sem nenhum projeto no fluxo: texto curto */
    await t.page.evaluate(() => { V.db.deals.filter(d => d.status === "ganha").forEach(d => { d.arq = { em: V.off(0), por: "Ricardo", mot: "" }; }); V.save(); });
    await t.ir("pv-painel.html");
    await t.page.locator("#w-caixa").waitFor();
    assert.ok((await texto(t, "#w-caixa")).includes("Nenhum projeto com fluxo."));
    await t.ir("fluxo.html");
    await t.page.locator("#f-projetos").waitFor();
    assert.ok((await texto(t, "#f-projetos")).includes("Nenhum projeto com fluxo."));
    assert.match(await texto(t, "#k-falta"), /R\$ 0,00nenhuma falta prevista$/, "sem nada incompleto, pode dizer nenhuma falta");
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.04.2 justificativa com HTML aparece como texto na aba, no histórico, no painel e no fluxo", async () => {
  const t = await abrir("orcamento.html?id=ORC-214&tab=custos", { usuario: "andrey" });
  try {
    const mot = "Avançar <b>agora</b> & <img src=x onerror=alert(1)>";
    await t.page.locator("#f-aut").click();
    await t.page.locator(".modal textarea[name=mot]").fill(mot);
    await salvar(t);
    assert.ok((await texto(t, "#f-decisoes")).includes(mot));
    assert.equal(await t.page.locator("#o-fluxo b:text-is('agora'), #o-fluxo img").count(), 0);
    await t.page.locator("[data-tab=hist]").click();
    assert.ok((await texto(t, ".tabs + .card")).includes("<b>agora</b>"));
    assert.equal(await t.page.locator(".tabs + .card b:text-is('agora'), .tabs + .card img").count(), 0);
    /* o texto cru também fica nos dados */
    assert.equal(await t.page.evaluate(() => V.db.custos["ORC-214"].decisoes[0].motivo), mot);
    await t.ir("fluxo.html"); await t.page.locator("#f-projetos").waitFor();
    assert.equal(await t.page.locator("#page img").count(), 0);
    await t.ir("pv-painel.html"); await t.page.locator("#w-caixa").waitFor();
    assert.equal(await t.page.locator("#w-caixa img, #w-caixa b").count(), 0);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

for (const usuario of ["joao", "jessica", "vitor"]) {
  test(`02.04.1 02.03.6 ${usuario}: nenhum sinal de fluxo, falta ou decisão (menu, fluxo.html, painel, aba, projeto, Evolução, funções) e o banco não muda`, async () => {
    const t = await abrir("orcamento.html?id=ORC-214&tab=custos", { usuario: "andrey" });
    try {
      await t.page.evaluate(() => V.autorizarAvanco(V.deal("ORC-214"), "Decisão secreta da Diretoria"));
      await como(t, usuario);
      const antes = await foto(t), antesDados = await fotoDados(t);
      const r = await t.page.evaluate(() => { const d = V.deal("ORC-214");
        return { aut: V.autorizarAvanco(d, "motivo"), sit: V.situacaoCaixa(d), f: V.fluxo([d]), fp: V.fluxoProjeto(d), fg: V.fluxoGeral(), lista: V.fluxoLista(), cs: V.caixaSit(d), ch: V.caixaHtml(d), card: V.fluxoCardHtml(d), painel: V.caixaPainelHtml(), custos: V.custosHtml(d) }; });
      assert.deepEqual(r.aut, { ok: false, erro: "Só a Diretoria autoriza o avanço." });
      assert.deepEqual([r.sit, r.f, r.fp, r.fg, r.cs, r.ch, r.card, r.painel, r.custos], [null, null, null, null, null, "", "", "", ""]);
      assert.deepEqual(r.lista, []);
      assert.equal(await foto(t), antes, "o banco não mudou");
      const SINAL = /Fluxo dos projetos|Fluxo do projeto|Caixa dos projetos|falta de caixa|Falta de R\$|Autorizar avanço|Avanço autorizado|Decisão de caixa|Decisão secreta|Saldo dos projetos|Previsão incompleta|Simulação/i;
      /* barra de navegação de todas as telas */
      for (const tela of telas.filter(x => x !== "fluxo.html")) {
        await t.ir(tela);
        await t.page.locator("h1").first().waitFor();
        assert.equal(await t.page.locator(".side a[href='fluxo.html']").count(), 0, `${tela}: sem o item no menu`);
        assert.doesNotMatch(await texto(t, ".side"), /Fluxo/, tela);
      }
      for (const url of ["pv-painel.html", "projeto.html?id=OBR-110-PRO-02", "projetos.html", "obras.html", "orcamento.html?id=ORC-214&tab=custos", "orcamento.html?id=ORC-214&tab=hist"]) {
        await t.ir(url);
        await t.page.locator("h1").first().waitFor();
        assert.doesNotMatch(await texto(t, "#page"), SINAL, url);
      }
      assert.equal(await t.page.locator("#o-fluxo").count(), 0);
      /* endereço direto */
      await t.ir("fluxo.html");
      await t.page.locator("#f-recusa").waitFor();
      assert.equal(await texto(t, "#page"), "Só a Diretoria vê esta tela.");
      assert.equal(await t.page.locator("#page button, #page a, #page table, #page .kpi").count(), 0);
      assert.doesNotMatch(await texto(t, "body"), /R\$|Falta|Saldo/);
      assert.equal(await t.page.locator(".side a[href='fluxo.html']").count(), 0);
      assert.equal(await fotoDados(t), antesDados, "navegar não mudou nenhum dado");
      assert.deepEqual(t.erros, []);
    } finally { await t.fechar(); }
  });
}

test("02.04.1 a Diretoria vê o item no menu do Pós-venda (e só nele) em todas as telas", async () => {
  for (const usuario of ["andrey", "ricardo"]) {
    const t = await abrir("pv-painel.html", { usuario });
    try {
      for (const tela of telas) {
        await t.ir(tela);
        await t.page.locator("h1").first().waitFor();
        const pos = await t.page.evaluate(() => V.area() === "posvenda");
        assert.equal(await t.page.locator(".side nav a[href='fluxo.html']").count(), pos ? 1 : 0, `${usuario} ${tela}`);
      }
      await t.ir("pv-painel.html");
      assert.deepEqual((await t.page.locator(".side nav a").allTextContents()).map(x => x.replace(/\d+$/, "")), ["Painel", "Hoje", "Clientes", "Projetos", "Obras", "Fluxo dos projetos"]);
      await t.ir("fluxo.html");
      assert.equal(await texto(t, ".side nav a.on"), "Fluxo dos projetos");
      assert.equal(await texto(t, "h1"), "Fluxo dos projetos");
      assert.deepEqual(t.erros, []);
    } finally { await t.fechar(); }
  }
});

test("02.04.1 fluxo.html atualiza sozinho quando outra aba mexe nos dados", async () => {
  const t = await abrir("fluxo.html", { usuario: "andrey" });
  try {
    await t.page.locator("#k-proj").waitFor();
    assert.equal(await texto(t, "#k-proj .num"), "2 de 4");
    assert.equal(await t.page.locator("#live").isVisible(), true);
    const outra = await t.page.context().newPage();
    await outra.goto(t.page.url());
    await outra.evaluate(() => { V.salvarEstimado(V.deal("ORC-214"), 1); V.concluirCompras(V.deal("ORC-214"), false); const d = V.deal("ORC-214"); d.arq = { em: V.off(0), por: "Andrey", mot: "" }; V.save(); });
    await t.page.waitForFunction(() => document.querySelector("#k-proj .num").textContent.trim() === "1 de 3", null, { timeout: 8000 });
    await outra.close();
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.03.6 02.04.2 em 375 px a página não rola para o lado (fluxo.html, aba Custos e modal)", async () => {
  const t = await abrir("fluxo.html", { usuario: "andrey", largura: 375 });
  try {
    await t.page.evaluate(() => {
      const d = V.deal("ORC-214");
      V.salvarCompra(d, { desc: "Exemplo: " + "descrição muito longa de material ".repeat(6) + "x".repeat(60), valor: 1234567.89, prev: V.off(2) });
      V.autorizarAvanco(d, "Justificativa longa ".repeat(20) + "y".repeat(60));
      V.salvarCompra(V.deal("ORC-215"), { desc: "Exemplo: " + "z".repeat(80), valor: 99999999.99, prev: V.off(3) });
    });
    const cabe = () => t.page.evaluate(() => [document.documentElement.scrollWidth <= 375, document.body.scrollWidth <= 375]);
    for (const url of ["fluxo.html", "orcamento.html?id=ORC-214&tab=custos", "orcamento.html?id=ORC-215&tab=custos", "pv-painel.html", "projeto.html?id=OBR-110-PRO-02"]) {
      await t.ir(url);
      await t.page.locator("#f-projetos, #o-fluxo, #w-caixa, #p-mat").first().waitFor();
      assert.deepEqual(await cabe(), [true, true], url);
    }
    await t.ir("orcamento.html?id=ORC-215&tab=custos");
    await t.page.locator("#f-aut").click();
    assert.deepEqual(await cabe(), [true, true], "modal aberto");
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.04.1 a tela fluxo.html tem tutorial e o painel só fala do cartão de caixa para a Diretoria", async () => {
  const t = await abrir("fluxo.html", { usuario: "andrey" });
  try {
    await t.page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith("viktra-crm-tutorial")).forEach(k => localStorage.removeItem(k)));
    await t.page.locator("#help").click();
    const pop = t.page.locator(".tour-pop");
    await pop.waitFor();
    assert.match(lim(await pop.textContent()), /PASSO 1 DE 5.*Fluxo dos projetos.*Não é o saldo bancário e não inclui mão de obra/);
    await t.page.locator("[data-k=skip]").click();
    await t.ir("pv-painel.html");
    await t.page.locator("#help").click();
    await pop.waitFor();
    assert.match(lim(await pop.textContent()), /PASSO 1 DE 7/);
    await t.page.locator("[data-k=skip]").click();
    await como(t, "joao");
    await t.ir("pv-painel.html");
    await t.page.locator("#help").click();
    await pop.waitFor();
    assert.match(lim(await pop.textContent()), /PASSO 1 DE 6/);
    let vistos = "";
    for (let i = 0; i < 6; i++) { vistos += lim(await pop.textContent()); const n = t.page.locator("[data-k=next]"); if (i < 5) await n.click(); }
    assert.doesNotMatch(vistos, /Caixa dos projetos|falta de caixa/i);
    await t.page.locator("[data-k=skip]").click();
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});
