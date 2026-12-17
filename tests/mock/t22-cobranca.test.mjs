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

/* deixa na base uma baixa e uma cobrança (linhas restritas no histórico) feitas pela Jessica */
async function prepara(t) {
  await como(t, "jessica");
  const r = await t.page.evaluate(() => [
    V.registrarBaixa(V.deal("ORC-215"), 2, { valor: 1000, em: V.off(0) }),
    V.registrarCobranca(V.deal("ORC-221"), 1, { em: V.off(0), link: "https://exemplo.com/cobranca/221" }),
  ]);
  assert.deepEqual(r, [{ ok: true }, { ok: true }]);
}

for (const usuario of ["joao", "vitor"]) {
  test(`02.01.6 ${usuario} não vê cobrança, recebimento nem pagamento em nenhuma tela`, async () => {
    const t = await abrir("orcamentos.html", { usuario: "jessica" });
    try {
      await prepara(t);
      await como(t, usuario);

      /* orçamento: sem aba Pagamento, nem pelo endereço direto */
      await t.ir("orcamento.html?id=ORC-215&tab=pag");
      await t.page.locator("#o-info").waitFor();
      assert.equal(await t.page.locator("[data-tab=pag]").count(), 0);
      assert.equal(await t.page.locator("#o-pag").count(), 0);
      assert.ok((await texto(t, ".tabs .on")).startsWith("Contatos"), "?tab=pag abre Contatos");
      assert.ok((await texto(t, "#o-info")).includes("Forma de pagamento"), "a condição combinada continua à vista");
      assert.equal(await t.page.locator("#ed-forma").count(), 0, "ganho com parcelas: só Cobrança e Diretoria mudam");
      assert.doesNotMatch(await texto(t, "body"), /Registrar pagamento|Registrar cobrança|Cobrada em|Estornar|Nada pago|Pago parcialmente/);
      /* Evolução: nenhuma linha restrita, nem sinal de que existe */
      await t.page.locator("[data-tab=hist]").click();
      const hist = await texto(t, ".tabs + .card");
      assert.ok(hist.includes("Nenhuma alteração registrada ainda."), hist);
      assert.doesNotMatch(hist, /Pagamento da parcela|Cobrança da parcela/);
      await t.ir("orcamento.html?id=ORC-221");
      await t.page.locator("[data-tab=hist]").click();
      assert.doesNotMatch(await texto(t, ".tabs + .card"), /Pagamento da parcela|Cobrança da parcela/);

      /* lista de ganhos: sem Pago, Pagamento, filtro (nem por ?pag=) e sem Recebido, A receber, Vencido */
      await t.ir("orcamentos.html?ver=ganha&pag=atrasado");
      await t.page.locator("#g-resumo").waitFor();
      assert.equal(await t.page.locator("#f-pag").count(), 0);
      assert.deepEqual((await t.page.locator("#page table th").allTextContents()).map(lim), ["Orçamento", "Cliente", "Título", "Valor", "Ganho em", "Gerou o projeto"]);
      const resumo = await texto(t, "#g-resumo");
      assert.ok(resumo.includes("Fechado")); assert.doesNotMatch(resumo, /Recebido|A receber|Vencido/);
      const ganhos = await t.page.evaluate(() => V.db.deals.filter(d => d.status === "ganha" && V.ativo(d)).length);
      assert.equal(await t.page.locator("#page tr[data-href]").count(), ganhos, "?pag=atrasado não filtra");
      assert.doesNotMatch(await texto(t, "#page"), /Pago|Nada pago|vencida/);

      /* projeto */
      await t.ir("projeto.html?id=OBR-098-PRO-02");
      await t.page.locator("#p-resumo").waitFor();
      assert.equal(await t.page.locator("#p-pag").count(), 0);
      assert.doesNotMatch(await texto(t, "#p-resumo"), /Ver pagamento|Pagamento/);

      /* alertas e painel */
      const al = await t.page.evaluate(() => V.alerts("comercial").concat(V.alerts("posvenda")).map(a => a.reason).join("|"));
      assert.doesNotMatch(al, /Parcela|vencida/);
      await t.ir("index.html");
      await t.page.locator("#w-metas").waitFor();
      assert.doesNotMatch(await texto(t, "#page"), /Parcela \d|Valor recebido|já recebido/);

      /* metas: lista, últimos 6 meses e catálogo sem Valor recebido; "já recebido" some do Valor fechado */
      await t.ir("metas.html");
      await t.page.locator("#m-quadro").waitFor();
      const m = await texto(t, "#page");
      assert.ok(m.includes("Valor fechado"));
      assert.doesNotMatch(m, /Valor recebido|já recebido|previsto até o fim|Financeiro/);
      assert.equal(await t.page.locator("#m-quadro [data-meta]").count(), await t.page.evaluate(() => V.metasDoMes(V.perOf("mes")).length));
      assert.equal(await t.page.evaluate(() => V.metasDoMes(V.perOf("mes")).filter(x => x.ind === "valorRecebido").length), 0);

      assert.deepEqual(t.erros, []);
    } finally { await t.fechar(); }
  });

  test(`02.01.6 as regras recusam ${usuario} e não mudam nada (baixa, estorno, cobrança, forma de pagamento)`, async () => {
    const t = await abrir("orcamento.html?id=ORC-215", { usuario: "jessica" });
    try {
      await prepara(t);
      await como(t, usuario);
      const antes = await foto(t);
      const r = await t.page.evaluate(() => {
        const d = V.deal("ORC-215"), baixaId = d.parcelas[0].baixas[0].id;
        return {
          baixa: V.registrarBaixa(d, 2, { valor: 500, em: V.off(0) }),
          estorno: V.estornarBaixa(d, 1, baixaId),
          cobranca: V.registrarCobranca(d, 2, { em: V.off(0), link: "https://exemplo.com/x" }),
          forma: V.salvarParcelas(d, d.parcelas.map(p => ({ n: p.n, forma: p.forma, valor: p.valor, venc: p.venc }))),
          receb: V.recebimentos(), areceber: V.aReceber(), pend: V.cobrancasPendentes(),
          tag: V.pgtoTag(d), html: V.pgtoHtml(d), pgto: V.pgto(d),
        };
      });
      assert.deepEqual(r.baixa, { ok: false, erro: "Só Cobrança e Diretoria registram recebimentos." });
      assert.deepEqual(r.estorno, { ok: false, erro: "Só Cobrança e Diretoria registram recebimentos." });
      assert.equal(r.cobranca.ok, false); assert.match(r.cobranca.erro, /^Só Cobrança e Diretoria registram cobranças\.$/);
      assert.deepEqual(r.forma, { ok: false, erro: "Depois do orçamento ganho, só Cobrança e Diretoria mudam a forma de pagamento." });
      assert.deepEqual([r.receb, r.areceber, r.pend], [[], [], []]);
      assert.deepEqual([r.tag, r.html, r.pgto], ["", "", null]);
      assert.equal(await foto(t), antes, "o banco não mudou");
      assert.deepEqual(t.erros, []);
    } finally { await t.fechar(); }
  });
}

for (const usuario of ["jessica", "andrey"]) {
  test(`02.01.6 ${usuario} vê e registra cobrança e recebimento em cada tela`, async () => {
    const t = await abrir("orcamento.html?id=ORC-215&tab=pag", { usuario });
    try {
      await t.page.locator("#o-pag table").waitFor();
      const nome = usuario === "jessica" ? "Jessica" : "Andrey";
      assert.equal(await t.page.locator("[data-tab=pag]").count(), 1);
      assert.equal(await t.page.locator("[data-cobr]").count(), 6, "uma por parcela em aberto");
      assert.ok((await texto(t, "#o-pag")).includes("Registrar pagamento"));
      /* registrar a cobrança pela tela */
      await t.page.locator("[data-cobr='2']").click();
      await t.page.locator(".modal input[name=link]").fill("https://exemplo.com/cobranca/boleto-2");
      await t.page.locator(".modal button:has-text('Registrar')").click();
      assert.equal(await toastTxt(t), "Cobrança registrada.");
      const hoje = await t.page.evaluate(() => V.off(0));
      const dd = `${hoje.slice(8, 10)}/${hoje.slice(5, 7)}`;
      const linha = await texto(t, "tr[data-parc='2'] + tr.cobranca");
      assert.ok(linha.includes(`Cobrada em ${dd} por ${nome}`), linha);
      const a = t.page.locator("tr[data-parc='2'] + tr.cobranca a");
      assert.equal(await a.getAttribute("href"), "https://exemplo.com/cobranca/boleto-2");
      assert.equal(await a.getAttribute("target"), "_blank");
      assert.match(await a.getAttribute("rel"), /noopener/);
      await t.page.locator("[data-tab=hist]").click();
      assert.ok((await texto(t, ".tabs + .card")).includes("Cobrança da parcela 2"));

      /* lista de ganhos */
      await t.ir("orcamentos.html?ver=ganha&pag=atrasado");
      await t.page.locator("#g-resumo").waitFor();
      const resumo = await texto(t, "#g-resumo");
      assert.match(resumo, /Fechado.*Recebido.*A receber.*Vencido/);
      assert.equal(await t.page.locator("#f-pag").inputValue(), "atrasado");
      assert.equal(await t.page.locator("#page tr[data-href]").count(), 1, "só ORC-215 tem parcela vencida");
      assert.ok((await t.page.locator("#page table th").allTextContents()).map(lim).includes("Pagamento"));
      /* projeto, alertas, metas */
      await t.ir("projeto.html?id=OBR-098-PRO-02");
      assert.ok((await texto(t, "#p-pag")).includes("Ver pagamento no ORC-215"));
      const al = await t.page.evaluate(() => V.alerts("comercial").map(x => x.reason).join("|"));
      assert.match(al, /Parcela 2 do ORC-215 vencida há 8 dias/);
      await t.ir("metas.html");
      await t.page.locator("#m-quadro").waitFor();
      const m = await texto(t, "#page");
      assert.ok(m.includes("Valor recebido") && m.includes("já recebido") && m.includes("Financeiro"));
      assert.deepEqual(t.erros, []);
    } finally { await t.fechar(); }
  });
}

test("02.01.3 R$ 20.000 em 4 × 5.000, baixas de 5.000 e 2.000: 7.000 e 13.000; estorna 2.000: 5.000 e 15.000", async () => {
  const t = await abrir("orcamento.html?id=ORC-222&tab=pag", { usuario: "jessica" });
  try {
    await t.page.evaluate(() => { V.deal("ORC-222").valor = 20000; V.save(); });
    await t.ir("orcamento.html?id=ORC-222&tab=pag");
    await t.page.locator("#o-pag").waitFor();
    await t.page.locator("#ed-pag").click();
    await t.page.locator(".modal input[name=valor]").fill("20000");
    await t.page.locator(".modal input[name=vezes]").fill("4");
    await t.page.locator(".modal input[name=venc]").fill(await t.page.evaluate(() => V.off(10)));
    await t.page.locator("#pf-add").click();
    await t.page.locator(".modal button:has-text('Salvar')").click();
    await t.page.locator("#o-pag table").waitFor();
    assert.equal(await t.page.locator("#o-pag tbody tr[data-parc]").count(), 4);
    const valores = (await t.page.locator("#o-pag tbody tr[data-parc] td:nth-child(4)").allTextContents()).map(lim);
    assert.deepEqual(valores, ["R$ 5.000,00", "R$ 5.000,00", "R$ 5.000,00", "R$ 5.000,00"]);
    const paga = async (n, valor) => {
      await t.page.locator(`[data-baixa='${n}']`).click();
      await t.page.locator(".modal input[name=valor]").fill(String(valor));
      await t.page.locator(".modal button:has-text('Registrar')").click();
      assert.equal(await toastTxt(t), "Pagamento registrado.");
    };
    await paga(1, 5000); await paga(2, 2000);
    assert.ok((await texto(t, "#o-pag")).includes("R$ 7.000,00 de R$ 20.000,00"));
    assert.ok((await texto(t, "#o-pag")).includes("faltam R$ 13.000,00"));
    const soma = () => t.page.evaluate(() => ({
      pago: V.pgto(V.deal("ORC-222")).pago, saldo: V.pgto(V.deal("ORC-222")).saldo,
      rec: V.recebimentos().filter(x => x.d.id === "ORC-222").reduce((s, x) => s + x.b.valor, 0),
      aRec: V.aReceber().filter(x => x.d.id === "ORC-222").reduce((s, x) => s + x.saldo, 0),
    }));
    assert.deepEqual(await soma(), { pago: 7000, saldo: 13000, rec: 7000, aRec: 13000 });
    /* estorna a baixa de 2.000 (a da parcela 2) */
    await t.page.locator("tr.baixa:has-text('R$ 2.000,00') [data-estorno]").click();
    await t.page.locator(".modal button:has-text('Estornar')").click();
    assert.equal(await toastTxt(t), "Pagamento estornado.");
    assert.ok((await texto(t, "#o-pag")).includes("R$ 5.000,00 de R$ 20.000,00"));
    assert.ok((await texto(t, "#o-pag")).includes("faltam R$ 15.000,00"));
    assert.deepEqual(await soma(), { pago: 5000, saldo: 15000, rec: 5000, aRec: 15000 });
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.01.5 a cobrança sobrevive a mudar vencimentos, reordenar e renumerar (e a qualquer outro campo da parcela)", async () => {
  const t = await abrir("orcamento.html?id=ORC-215&tab=pag", { usuario: "jessica" });
  try {
    await t.page.locator("#o-pag table").waitFor();
    const r0 = await t.page.evaluate(() => {
      const d = V.deal("ORC-215"); d.parcelas[1].marca = "campo-extra"; V.save();
      return V.registrarCobranca(d, 2, { em: V.off(-2), link: "https://exemplo.com/cobranca/p2" });
    });
    assert.deepEqual(r0, { ok: true });
    await t.ir("orcamento.html?id=ORC-215&tab=pag");
    await t.page.locator("#o-pag table").waitFor();
    assert.ok((await texto(t, "tr[data-parc='2'] + tr.cobranca")).includes("por Jessica"));
    /* pela tela: a parcela 2 passa a vencer depois de todas as outras, então vira a parcela 7 */
    await t.page.locator("#ed-pag").click();
    await t.page.locator(".modal .prow[data-i='1'] input[data-k=venc]").fill(await t.page.evaluate(() => V.addMeses(V.off(-8), 9)));
    await t.page.locator(".modal button:has-text('Salvar')").click();
    await t.page.locator("#o-pag table").waitFor();
    const r = await t.page.evaluate(() => {
      const ps = V.deal("ORC-215").parcelas, p = ps.find(x => x.cobrada);
      return { n: p.n, valor: p.valor, venc: p.venc, cobrada: p.cobrada, marca: p.marca, baixas: p.baixas.length, nums: ps.map(x => x.n), cobradas: ps.filter(x => x.cobrada).length };
    });
    assert.equal(r.n, 7); assert.equal(r.valor, 10000); assert.equal(r.marca, "campo-extra");
    assert.deepEqual(r.cobrada, { em: r.cobrada.em, por: "Jessica", link: "https://exemplo.com/cobranca/p2" });
    assert.equal(r.baixas, 1, "a baixa da parcela também seguiu junto");
    assert.deepEqual(r.nums, [1, 2, 3, 4, 5, 6, 7]); assert.equal(r.cobradas, 1);
    assert.ok((await texto(t, "tr[data-parc='7'] + tr.cobranca")).includes("Cobrada em"));
    /* pela regra: reordenar de novo e só mudar a forma também preservam */
    const r2 = await t.page.evaluate(() => {
      const d = V.deal("ORC-215"), lista = d.parcelas.map(p => ({ n: p.n, forma: p.n === 7 ? "Pix" : p.forma, valor: p.valor, venc: p.n === 7 ? V.off(-20) : p.venc })).reverse();
      const s = V.salvarParcelas(d, lista); const p = d.parcelas.find(x => x.cobrada);
      return { s, n: p.n, forma: p.forma, link: p.cobrada.link, marca: p.marca, hist: d.hist, restrito: V.db.hist.filter(h => h.ref === "ORC-215" && h.label === "Forma de pagamento").map(h => h.restrito) };
    });
    assert.deepEqual(r2.s, { ok: true }); assert.equal(r2.n, 2, "venc -20 fica depois da parcela 1 (-38)"); assert.equal(r2.forma, "Pix"); assert.equal(r2.link, "https://exemplo.com/cobranca/p2"); assert.equal(r2.marca, "campo-extra");
    assert.deepEqual(r2.restrito, ["cobranca", "cobranca"], "mexer na forma de um ganho com parcelas fica só para quem cobra");
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.01.5 link http ou javascript, data futura, parcela paga e orçamento em andamento não geram cobrança; cobrar de novo substitui", async () => {
  const t = await abrir("orcamento.html?id=ORC-221&tab=pag", { usuario: "jessica" });
  try {
    await t.page.locator("#o-pag table").waitFor();
    const tenta = (id, n, x) => t.page.evaluate(([id, n, x]) => V.registrarCobranca(V.deal(id), n, x), [id, n, x]);
    const antes = await foto(t);
    for (const link of ["http://exemplo.com/a", "javascript:alert(1)", "https://", "ftp://exemplo.com/a", "https://exemplo.com/a b", "exemplo.com/a"]) {
      const r = await tenta("ORC-221", 1, { em: await t.page.evaluate(() => V.off(0)), link });
      assert.equal(r.ok, false, link); assert.match(r.erro, /https:\/\//, link);
    }
    const futura = await tenta("ORC-221", 1, { em: await t.page.evaluate(() => V.off(1)), link: "https://exemplo.com/a" });
    assert.deepEqual(futura, { ok: false, erro: "A data da cobrança não pode ser futura." });
    assert.equal((await tenta("ORC-221", 1, { em: "2026-02-31" })).ok, false);
    const paga = await tenta("ORC-217", 1, { em: await t.page.evaluate(() => V.off(0)) });
    assert.equal(paga.ok, false); assert.match(paga.erro, /já está paga/);
    assert.equal((await tenta("ORC-201", 1, {})).ok, false, "orçamento em andamento");
    assert.equal((await tenta("ORC-221", 9, {})).ok, false, "parcela que não existe");
    assert.equal(await foto(t), antes, "nada mudou nas recusas");
    /* pela tela: o link http:// é recusado e o formulário fica aberto */
    await t.page.locator("[data-cobr='1']").click();
    await t.page.locator(".modal input[name=link]").fill("http://exemplo.com/cobranca");
    await t.page.locator(".modal button:has-text('Registrar')").click();
    assert.match(await toastTxt(t), /começar com https:\/\//);
    assert.equal(await t.page.locator(".modal").count(), 1);
    await t.page.locator(".modal button:has-text('Cancelar')").click();
    /* sem link vale; cobrar de novo substitui e o histórico guarda as duas */
    assert.deepEqual(await tenta("ORC-221", 1, { em: await t.page.evaluate(() => V.off(-3)) }), { ok: true });
    assert.equal(await t.page.evaluate(() => V.deal("ORC-221").parcelas[0].cobrada.link), "");
    assert.deepEqual(await tenta("ORC-221", 1, { em: await t.page.evaluate(() => V.off(0)), link: "  https://exemplo.com/cobranca/nova  " }), { ok: true });
    const c = await t.page.evaluate(() => ({ cobrada: V.deal("ORC-221").parcelas[0].cobrada, hist: V.db.hist.filter(h => h.ref === "ORC-221" && h.label === "Cobrança da parcela 1").map(h => [h.restrito, h.from, h.to]) }));
    assert.equal(c.cobrada.link, "https://exemplo.com/cobranca/nova"); assert.equal(c.cobrada.por, "Jessica");
    assert.equal(c.hist.length, 2); assert.ok(c.hist.every(h => h[0] === "cobranca"));
    assert.equal(c.hist[0][1], "—"); assert.match(c.hist[1][1], /Jessica/); assert.match(c.hist[1][2], /cobranca\/nova/);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.01.5 cobrancasPendentes: seed, ordem, muda ao registrar, ao pagar e com o limite de dias; o exemplo já tem uma cobrada com link", async () => {
  const t = await abrir("orcamentos.html", { usuario: "jessica" });
  try {
    const lista = () => t.page.evaluate(() => V.cobrancasPendentes().map(x => [x.d.id, x.p.n, x.dias]));
    assert.deepEqual(await lista(), [["ORC-215", 2, -8], ["ORC-221", 1, 7]]);
    const seed = await t.page.evaluate(() => V.db.deals.flatMap(d => (d.parcelas || []).filter(p => p.cobrada).map(p => [d.id, p.n, p.cobrada.link])));
    assert.deepEqual(seed, [["ORC-214", 2, "https://exemplo.com/cobranca/orc-214-p2"]]);
    assert.equal(await t.page.evaluate(() => V.db.alertas.cobranca), 7);
    await t.page.evaluate(() => V.registrarCobranca(V.deal("ORC-215"), 2, { em: V.off(0) }));
    assert.deepEqual(await lista(), [["ORC-221", 1, 7]]);
    await t.page.evaluate(() => V.registrarBaixa(V.deal("ORC-221"), 1, { valor: 9500, em: V.off(0) }));
    assert.deepEqual(await lista(), []);
    await t.page.evaluate(() => { V.db.alertas.cobranca = 30; });
    const d3 = await t.page.evaluate(() => V.daysFromToday(V.addMeses(V.off(-8), 1)));
    assert.deepEqual(await lista(), [["ORC-215", 3, d3]], "cobrada (ORC-214 p2) e paga não entram; o limite é a configuração");
    await t.page.evaluate(() => V.estornarBaixa(V.deal("ORC-221"), 1, 1));
    assert.deepEqual(await lista(), [["ORC-221", 1, 7], ["ORC-215", 3, d3]]);
    await como(t, "andrey"); assert.equal((await lista()).length, 2);
    await como(t, "joao"); assert.deepEqual(await lista(), []);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.01.6 quem não cobra informa a condição antes de ganhar pela tela e depois não consegue mudar", async () => {
  const t = await abrir("orcamento.html?id=ORC-203", { usuario: "joao" });
  try {
    await t.page.evaluate(() => { V.deal("ORC-203").contrato = V.off(0); V.save(); });
    await t.page.locator("#win").click();
    await t.page.locator(".modal button:has-text('Confirmar ganho')").click();
    assert.equal(await t.page.evaluate(() => V.deal("ORC-203").status), "aberta", "sem forma de pagamento não ganha");
    assert.equal(await t.page.locator("[data-tab=pag]").count(), 0, "João não vai para a aba Pagamento");
    /* informa pela própria janela do ganho */
    await t.page.locator("#req-pag").click();
    await t.page.locator(".modal-bg").last().locator("select[name=forma]").selectOption("Pix");
    await t.page.locator(".modal-bg").last().locator("input[name=valor]").fill("61000");
    await t.page.locator(".modal-bg").last().locator("input[name=vezes]").fill("2");
    await t.page.locator(".modal-bg").last().locator("input[name=venc]").fill(await t.page.evaluate(() => V.off(10)));
    await t.page.locator("#pf-add").click();
    await t.page.locator(".modal-bg").last().locator("button:has-text('Salvar')").click();
    assert.equal(await toastTxt(t), "Forma de pagamento salva.");
    await t.page.locator(".modal button:has-text('Confirmar ganho')").click();
    await t.page.waitForFunction(() => V.deal("ORC-203").status === "ganha");
    assert.ok((await texto(t, "#o-info")).includes("Pix 2x R$ 61.000,00"));
    assert.equal(await t.page.locator("#ed-forma").count(), 0, "depois de ganho e com parcelas, sem o botão");
    /* a regra recusa com texto neutro e nada muda */
    const antes = await foto(t);
    const r = await t.page.evaluate(() => { const d = V.deal("ORC-203"); return V.salvarParcelas(d, [{ n: 1, forma: "Boleto", valor: 30500, venc: d.parcelas[0].venc }, { n: 2, forma: "Boleto", valor: 30500, venc: d.parcelas[1].venc }]); });
    assert.deepEqual(r, { ok: false, erro: "Depois do orçamento ganho, só Cobrança e Diretoria mudam a forma de pagamento." });
    assert.equal(await foto(t), antes);
    /* o histórico da primeira informação é normal (visível) */
    await t.page.locator("[data-tab=hist]").click();
    assert.ok((await texto(t, ".tabs + .card")).includes("Forma de pagamento"));
    assert.equal(await t.page.evaluate(() => V.db.hist.filter(h => h.ref === "ORC-203" && h.label === "Forma de pagamento").map(h => h.restrito)[0]), undefined);
    /* editar o valor do ganho não mostra nada de pagamento a quem não cobra */
    await t.page.locator("#acts summary").click();
    await t.page.locator("#ed").click();
    await t.page.locator(".modal input[name=valor]").fill("62000");
    await t.page.locator(".modal button:has-text('Salvar alterações')").click();
    const msg = await toastTxt(t);
    assert.equal(msg, "Valor alterado. Avise a Cobrança: a forma de pagamento precisa ser ajustada."); assert.doesNotMatch(msg, /receb|parcela|R\$/i); /* regra nova (27.04): quem não cobra é avisado, sem ver valores de pagamento */
    /* a Jessica pode mudar (e o histórico dessa mudança é só de quem cobra) */
    await como(t, "jessica");
    const j = await t.page.evaluate(() => { const d = V.deal("ORC-203"); return V.salvarParcelas(d, [{ n: 1, forma: "Pix", valor: 62000, venc: d.parcelas[0].venc }]); });
    assert.deepEqual(j, { ok: true });
    assert.equal(await t.page.evaluate(() => V.db.hist.filter(h => h.ref === "ORC-203" && h.label === "Forma de pagamento").pop().restrito), "cobranca");
    await como(t, "joao");
    await t.ir("orcamento.html?id=ORC-203");
    await t.page.locator("[data-tab=hist]").click();
    assert.doesNotMatch(await texto(t, ".tabs + .card"), /Pix 1x R\$ 62\.000,00/);
    /* ganho que ainda não tem parcelas: quem não cobra informa depois */
    await t.ir("orcamento.html?id=ORC-222");
    assert.equal(await texto(t, "#ed-forma"), "Informar");
    assert.deepEqual(await t.page.evaluate(() => V.salvarParcelas(V.deal("ORC-222"), [{ forma: "Pix", valor: 18000, venc: V.off(5) }])), { ok: true });
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.05.3 só a Diretoria redefine a senha de quem tem Cobrança; o Admin não chega lá por outro caminho", async () => {
  const t = await abrir("equipe.html", { usuario: "vitor" });
  try {
    await t.page.locator("#page table").waitFor();
    const linha = u => t.page.locator(`#page tr:has(td.code:text-is("${u}"))`);
    const acoes = async u => (await linha(u).locator(".menu button").allTextContents()).map(lim);
    assert.deepEqual(await acoes("jessica"), ["Editar", "Desativar"]);
    assert.deepEqual(await acoes("joao"), ["Editar", "Redefinir senha", "Desativar"]);
    assert.match(await texto(t, "#page"), /não redefine a senha de quem tem Cobrança/);
    const jes = () => t.page.evaluate(() => { const j = V.db.team.find(x => x.usuario === "jessica"); return { temp: j.temp || null, trocar: j.trocar, ativo: j.ativo, cobranca: j.cobranca, diretoria: j.diretoria }; });
    const base = await jes();
    const r = await t.page.evaluate(() => ({
      senha: V.redefinirSenha("jessica", "SenhaProv12345"),
      concede: V.salvarConta("jessica", { cobranca: false }),
      cria: V.salvarConta(null, { nome: "Nova Pessoa Exemplo", usuario: "nova.pessoa", cobranca: true }),
      igual: V.salvarConta(null, { nome: "Outra Jessica", usuario: "jessica" }),
      edita: V.salvarConta("jessica", { nome: "Jessica", admin: false }),
      desativa: V.mudarAcesso("jessica", false, "joao"),
      reativa: V.mudarAcesso("jessica", true),
    }));
    assert.deepEqual(r.senha, { ok: false, erro: "Só a Diretoria redefine a senha de quem tem o perfil Cobrança." });
    assert.equal(r.concede.ok, false); assert.equal(r.cria.ok, false); assert.equal(r.igual.ok, false);
    assert.equal(r.edita.ok, true); assert.equal(r.desativa.ok, true); assert.equal(r.reativa.ok, true);
    assert.deepEqual(await jes(), base, "nenhuma senha provisória, Cobrança intacta");
    assert.equal(await t.page.evaluate(() => V.db.team.some(x => x.usuario === "nova.pessoa")), false);
    /* um Admin que também é Cobrança de outra pessoa? a regra segue o perfil do alvo, não o de quem pede */
    await como(t, "andrey");
    assert.deepEqual(await t.page.evaluate(() => V.redefinirSenha("jessica", "SenhaProv12345")), { ok: true });
    const dep = await jes(); assert.equal(dep.temp, "SenhaProv12345"); assert.equal(dep.trocar, true);
    await t.ir("equipe.html");
    await t.page.locator("#page table").waitFor();
    assert.deepEqual(await acoes("jessica"), ["Editar", "Redefinir senha", "Desativar"]);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.01.6 histórico: restrito 'cobranca' só para quem cobra, restrito true só para a Diretoria, e metas de valor recebido", async () => {
  const t = await abrir("metas.html", { usuario: "andrey" });
  try {
    await t.page.locator("#m-quadro").waitFor();
    const quem = async u => { await como(t, u); return t.page.evaluate(() => {
      const h = V.histHtml(["XPTO"]); return { cob: h.includes("so-cobranca"), dir: h.includes("so-diretoria"), norm: h.includes("normal") };
    }); };
    await t.page.evaluate(() => { V.track("XPTO", "a", "x", "so-cobranca", { restrito: "cobranca" }); V.track("XPTO", "b", "x", "so-diretoria", { restrito: true }); V.track("XPTO", "c", "x", "normal"); V.save(); });
    assert.deepEqual(await quem("andrey"), { cob: true, dir: true, norm: true });
    assert.deepEqual(await quem("ricardo"), { cob: true, dir: true, norm: true });
    assert.deepEqual(await quem("jessica"), { cob: true, dir: false, norm: true });
    assert.deepEqual(await quem("joao"), { cob: false, dir: false, norm: true });
    assert.deepEqual(await quem("vitor"), { cob: false, dir: false, norm: true });
    assert.deepEqual(await t.page.evaluate(() => V.db.hist.filter(h => h.ref === "XPTO").map(h => h.restrito)), ["cobranca", true, undefined]);
    /* meta de Valor recebido criada pela tela da Diretoria: histórico restrito "cobranca"; outra meta, normal */
    await como(t, "andrey"); await t.ir("metas.html");
    const nova = async (ind, quem, alvo) => {
      await t.page.locator("#nova").click();
      await t.page.locator(".modal select[name=ind]").selectOption(ind);
      await t.page.locator(".modal select[name=quem]").selectOption(quem);
      await t.page.locator(".modal input[name=alvo]").fill(String(alvo));
      await t.page.locator(".modal button:has-text('Criar meta')").click();
      assert.equal(await toastTxt(t), "Meta criada.");
    };
    await nova("valorRecebido", "João", 9000);
    await nova("contatos", "João", 12);
    const h = await t.page.evaluate(() => V.db.hist.filter(x => x.ref === "Metas" && x.label === "Meta criada").slice(-2).map(x => [x.to.includes("Valor recebido"), x.restrito]));
    assert.deepEqual(h, [[true, "cobranca"], [false, undefined]]);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.01.5 a aba Pagamento e o formulário de cobrança cabem em 375 px sem rolar a página para o lado", async () => {
  const t = await abrir("orcamento.html?id=ORC-215&tab=pag", { usuario: "jessica", largura: 375 });
  try {
    await t.page.locator("#o-pag table").waitFor();
    const larg = () => t.page.evaluate(() => ({ doc: document.documentElement.scrollWidth, janela: window.innerWidth }));
    let w = await larg(); assert.ok(w.doc <= w.janela, `pagamento: ${JSON.stringify(w)}`);
    await t.page.evaluate(() => V.registrarCobranca(V.deal("ORC-215"), 2, { em: V.off(0), link: "https://exemplo.com/cobranca/um-endereco-bem-comprido-para-testar-a-largura-da-tela/parcela-2" }));
    await t.ir("orcamento.html?id=ORC-215&tab=pag");
    await t.page.locator("#o-pag table").waitFor();
    w = await larg(); assert.ok(w.doc <= w.janela, `cobrada: ${JSON.stringify(w)}`);
    await t.page.locator("[data-cobr='3']").scrollIntoViewIfNeeded();
    await t.page.locator("[data-cobr='3']").click();
    await t.page.locator(".modal").waitFor();
    w = await larg(); assert.ok(w.doc <= w.janela, `modal: ${JSON.stringify(w)}`);
    const caixa = await t.page.locator(".modal").boundingBox(); assert.ok(caixa.x >= 0 && caixa.x + caixa.width <= 376, JSON.stringify(caixa));
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});
