import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { abrir, prontoParaGanhar } from "./helpers.mjs";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "mockup");
const fonte = a => fs.readFileSync(path.join(RAIZ, a), "utf8");
const lim = s => String(s).replace(/\s+/g, " ").trim();
const P = "OBR-103-PRO-03"; /* carregador da Maria Exemplo: sem contrato, ORC-221 com parcela 1; cliente 1, relacionamento João */
const P2 = "OBR-098-PRO-03"; /* Condomínio Exemplo Jardim (cliente 2, relacionamento Andrey) */
const TXT_COB = "Cobrança da parcela 1 registrada", TXT_COMPRA = "Material do projeto comprado";
const TIPOS = ["venda", "contrato", "cobranca", "compra", "previsao", "agendamento", "prazo", "instalacao", "reuniao"];
const como = (t, usuario) => t.page.evaluate(u => { const k = Object.keys(sessionStorage).find(x => x.endsWith("-sessao")); sessionStorage.setItem(k, JSON.stringify({ usuario: u, em: Date.now(), ate: null })); }, usuario);
const off = (t, n) => t.page.evaluate(n => V.off(n), n);
const toastTxt = t => t.page.locator(".toast").last().textContent().then(lim);
const aviso = (t, code = P) => t.page.evaluate(c => { const a = V.projeto(c).p.avisar; return a ? JSON.parse(JSON.stringify(a)) : null; }, code);
const tipos = async (t, code = P) => ((await aviso(t, code)) || { eventos: [] }).eventos.map(e => e.tipo);
const limpar = (t, code = P) => t.page.evaluate(c => { V.projeto(c).p.avisar = null; V.save(); }, code);
const sinalizar = (t, code, tipo, texto) => t.page.evaluate(([c, tp, tx]) => V.sinalizarContato(V.projeto(c).p, tp, tx), [code, tipo, texto]);
const nContatos = t => t.page.evaluate(() => V.db.interactions.length);
const nHist = (t, code = P) => t.page.evaluate(c => V.db.hist.filter(h => h.ref === c && h.label === "Avisar o cliente").length, code);
const corpo = t => t.page.evaluate(() => { const c = document.body.cloneNode(true); c.querySelectorAll("script").forEach(s => s.remove()); return c.innerHTML; });
async function ganhar(t, orc) {
  await t.ir(`orcamento.html?id=${orc}`);
  await prontoParaGanhar(t.page, orc);
  await t.page.locator("#win").click();
  const sel = t.page.locator(".modal select[name=local]"); if (!(await sel.inputValue())) await sel.selectOption({ index: 1 });
  await t.page.locator(".modal button:has-text('Confirmar ganho')").click();
  await t.page.waitForFunction(o => V.deal(o).status === "ganha", orc);
  return t.page.evaluate(o => V.deal(o).projeto, orc);
}
async function previsao(t, data, code = P) {
  await t.ir(`projeto.html?id=${code}`);
  await t.page.locator("#f-mat [name=previsao]").fill(data);
  await t.page.locator("#f-mat button:has-text('Salvar materiais')").click();
}
/* registra o contato pela janela do aviso (Hoje, projeto ou cliente) */
async function registrar(t, botao, kind, texto) {
  await botao.click();
  await t.page.locator(".modal select[name=kind]").selectOption(kind);
  await t.page.locator(".modal textarea[name=text]").fill(texto);
  await t.page.locator(".modal button:has-text('Registrar')").click();
}

test("30.01 03.03.2 os nove eventos geram a pendência certa: venda, contrato, cobrança, compra, previsão, agendamento, prazo, instalação e reunião", async () => {
  const t = await abrir("orcamento.html?id=ORC-208", { usuario: "joao" });
  try {
    t.page.on("dialog", d => d.accept());
    const nova = await ganhar(t, "ORC-208");
    assert.match(nova, /^OBR-103-PRO-04$/);
    const v = await aviso(t, nova);
    assert.deepEqual(v.eventos.map(e => e.tipo), ["venda"]);
    assert.equal(v.eventos[0].texto, `Venda fechada: ORC-208 virou o projeto ${nova}`);
    assert.match(v.eventos[0].em, /^\d{4}-\d\d-\d\d/);
    assert.deepEqual(await tipos(t), []);
    /* contrato assinado pelo botão do projeto */
    await t.ir(`projeto.html?id=${P}`);
    await t.page.locator("#contrato").click();
    await t.page.waitForFunction(c => !!V.projeto(c).p.contrato, P);
    assert.deepEqual(await tipos(t), ["contrato"]);
    assert.match((await aviso(t)).eventos[0].texto, /^Contrato assinado/);
    /* cobrança registrada por Jessica, na parcela do orçamento do projeto */
    await como(t, "jessica");
    assert.deepEqual(await t.page.evaluate(async () => V.registrarCobranca(V.deal("ORC-221"), 1, { em: V.off(0), link: "" })), { ok: true });
    assert.deepEqual(await tipos(t), ["contrato", "cobranca"]);
    const cob = (await aviso(t)).eventos[1];
    assert.equal(cob.texto, TXT_COB); assert.equal(cob.restrito, "cobranca");
    assert.doesNotMatch(cob.texto, /R\$|\d\.\d|,\d\d/);
    /* compra realizada por Andrey: o texto não traz valor, fornecedor nem descrição */
    await como(t, "andrey");
    const r = await t.page.evaluate(() => {
      const d = V.deal("ORC-221"), a = V.salvarCompra(d, { desc: "Inversor Sigiloso Exemplo", valor: 7777.55, prev: V.off(3) });
      const id = Math.max(...V.db.custos["ORC-221"].compras.map(k => +k.id));
      return [a, V.realizarCompra(d, id, { valor: 7777.55, em: V.off(0) })];
    });
    assert.deepEqual(r, [{ ok: true }, { ok: true }]);
    assert.deepEqual(await tipos(t), ["contrato", "cobranca", "compra"]);
    const cmp = (await aviso(t)).eventos[2];
    assert.equal(cmp.texto, TXT_COMPRA); assert.equal(cmp.restrito, true);
    assert.doesNotMatch(cmp.texto, /\d|Sigiloso|Inversor|R\$/);
    /* previsão de entrega informada pela primeira vez, pela tela */
    await como(t, "joao");
    await previsao(t, await off(t, 10));
    await t.page.waitForFunction(c => (V.projeto(c).p.avisar.eventos || []).some(e => e.tipo === "previsao"), P);
    assert.match((await aviso(t)).eventos[3].texto, /previsão de entrega dos materiais/i);
    /* primeira marcação da instalação: agendamento; marcar de novo com outra data: prazo */
    await t.ir(`projeto.html?id=${P}`);
    await t.page.locator("#agendar").click();
    await t.page.locator(".modal button:has-text('Agendar')").click();
    await t.page.waitForFunction(c => V.projeto(c).p.sit === "Agendada", P);
    assert.equal((await aviso(t)).eventos[4].tipo, "agendamento");
    assert.match((await aviso(t)).eventos[4].texto, /agendad/i);
    await t.page.locator("#agendar:has-text('Reagendar')").click();
    await t.page.locator(".modal [name=d]").fill(await off(t, 12));
    await t.page.locator(".modal button:has-text('Agendar')").click();
    await t.page.waitForFunction(([c, d]) => V.projeto(c).p.agendado === d, [P, await off(t, 12)]);
    assert.equal((await aviso(t)).eventos[4].tipo, "prazo"); /* mesmo assunto: o reagendamento substitui o aviso do agendamento */
    assert.match((await aviso(t)).eventos[4].texto, /reagendad/i);
    /* instalação concluída: marca a etapa "Instalação e acabamento" pela tela */
    await t.page.locator(`#p-etapas [data-et="4"]`).check();
    await t.page.waitForFunction(c => V.projeto(c).p.etapas[4].ok, P);
    assert.equal((await aviso(t)).eventos[5].tipo, "instalacao");
    assert.match((await aviso(t)).eventos[5].texto, /Instalação concluída/);
    /* reunião de entrega: só a função (a tela vem depois) */
    assert.deepEqual(await sinalizar(t, P, "reuniao", "Reunião de entrega combinada"), { ok: true });
    assert.deepEqual(await tipos(t), ["contrato", "cobranca", "compra", "previsao", "prazo", "instalacao", "reuniao"]);
    assert.equal(await nHist(t), 8);
    const hist = await t.page.evaluate(c => V.db.hist.filter(h => h.ref === c && h.label === "Avisar o cliente").map(h => [h.to, h.restrito || null]), P);
    assert.deepEqual(hist.filter(h => h[1]).map(h => h[1]), ["cobranca", true]);
    assert.ok(hist.some(h => h[0] === TXT_COB) && hist.some(h => h[0] === TXT_COMPRA));
    assert.ok(hist.some(h => /^Instalação agendada/.test(h[0])) && hist.some(h => /^Instalação reagendada/.test(h[0])), "o texto substituído continua no histórico");
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("30.02 03.03.2 prazo: previsão de materiais mudada depois de informada e prazo de etapa mudado; a mesma previsão não sinaliza", async () => {
  const code = "OBR-103-PRO-02";
  const t = await abrir(`projeto.html?id=${code}`, { usuario: "andrey" });
  try {
    await t.page.evaluate(c => { const p = V.projeto(c).p; p.etapas.find(e => e.nome === V.MACRO[1]).previsao = null; p.avisar = null; V.save(); }, code);
    const mat = d => t.page.evaluate(([c, d]) => V.salvarMateriais(V.projeto(c).p, { previsao: d }), [code, d]);
    assert.deepEqual(await mat(await off(t, 6)), { ok: true });
    assert.deepEqual(await tipos(t, code), ["previsao"]);
    await limpar(t, code);
    assert.deepEqual(await mat(await off(t, 6)), { ok: true });
    assert.deepEqual(await tipos(t, code), [], "mesma previsão: nada sinaliza");
    assert.deepEqual(await mat(await off(t, 9)), { ok: true });
    assert.deepEqual(await tipos(t, code), ["prazo"]);
    assert.match((await aviso(t, code)).eventos[0].texto, /previsão de entrega dos materiais/i);
    await limpar(t, code);
    const et = prazo => t.page.evaluate(([c, d]) => { const p = V.projeto(c).p, e = p.etapas[5]; return V.editarEtapa(p, 5, { resp: e.resp || p.resp, prazo: d }); }, [code, prazo]);
    assert.deepEqual(await et(await off(t, 15)), { ok: true });
    assert.deepEqual(await tipos(t, code), ["prazo"]);
    assert.match((await aviso(t, code)).eventos[0].texto, /prazo da etapa/i);
    await limpar(t, code);
    assert.deepEqual(await et(await off(t, 15)), { ok: true });
    assert.deepEqual(await tipos(t, code), [], "mesmo prazo: nada sinaliza");
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("30.03 03.03.2 03.03.3 cinco eventos no mesmo projeto são uma pendência; o mesmo tipo no mesmo dia entra uma vez; outro dia entra de novo", async () => {
  const t = await abrir(`projeto.html?id=${P2}`, { usuario: "andrey" });
  try {
    for (const [tp, tx] of [["venda", "Venda fechada: teste"], ["previsao", "Previsão informada"], ["agendamento", "Instalação agendada"], ["prazo", "Prazo mudou"], ["reuniao", "Reunião marcada"]]) assert.deepEqual(await sinalizar(t, P2, tp, tx), { ok: true });
    const pend = await t.page.evaluate(c => V.avisosPendentes().filter(x => x.p.code === c).map(x => [x.p.code, x.c.id, x.eventos.length]), P2);
    assert.deepEqual(pend, [[P2, 2, 5]]);
    const h0 = await nHist(t, P2);
    assert.deepEqual(await sinalizar(t, P2, "previsao", "Outro texto da previsão"), { ok: true });
    const a = await aviso(t, P2);
    assert.equal(a.eventos.length, 5);
    assert.equal(a.eventos.find(e => e.tipo === "previsao").texto, "Previsão informada");
    assert.equal(await nHist(t, P2), h0, "o evento repetido não vai ao histórico");
    /* o evento de ontem não impede o de hoje */
    await t.page.evaluate(c => { const p = V.projeto(c).p; p.avisar.eventos.forEach(e => { e.em = V.off(-1) + "T10:00"; }); V.save(); }, P2);
    assert.deepEqual(await sinalizar(t, P2, "previsao", "Previsão de hoje"), { ok: true });
    assert.equal((await aviso(t, P2)).eventos.length, 6);
    /* um contato resolve todos */
    const r = await t.page.evaluate(c => V.contatoProjeto(V.projeto(c).p, { kind: "Ligação", text: "Avisei o cliente de tudo." }), P2);
    assert.deepEqual(r, { ok: true });
    assert.equal(await aviso(t, P2), null);
    assert.equal(await t.page.evaluate(c => V.avisosPendentes().filter(x => x.p.code === c).length, P2), 0);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("30.04 03.03.2 03.03.4 Ricardo muda a previsão, João vê na Hoje, registra o contato pela tela e a pendência some das duas Hoje", async () => {
  const t = await abrir(`projeto.html?id=${P}`, { usuario: "ricardo" });
  try {
    await previsao(t, await off(t, 8));
    await t.page.waitForFunction(c => !!V.projeto(c).p.avisar, P);
    assert.deepEqual(await sinalizar(t, P, "prazo", "Prazo da etapa mudou"), { ok: true });
    /* Jessica não é responsável pelo cliente: vê em Todos e não vê em Meus */
    await como(t, "jessica"); await t.ir("hoje.html");
    assert.equal(await t.page.locator("#h-avisar .row", { hasText: P }).count(), 1);
    await t.page.locator("[data-s=meus]").click();
    assert.equal(await t.page.locator("#h-avisar .row", { hasText: P }).count(), 0);
    await como(t, "joao"); await t.ir("hoje.html");
    await t.page.locator("[data-s=meus]").click();
    const linha = t.page.locator("#h-avisar .row", { hasText: P });
    assert.equal(await linha.count(), 1);
    const txt = lim(await linha.textContent());
    assert.match(txt, /Maria Exemplo da Silva/); assert.match(txt, /previsão de entrega dos materiais/i); assert.match(txt, /Prazo da etapa mudou/);
    assert.match(txt, /\d{1,2} \p{L}{3} \d{4}: Previsão/u);
    assert.equal(await linha.locator(`a[href="projeto.html?id=${P}"]`).count(), 1);
    assert.equal(await linha.locator(`a[href="cliente.html?id=1"]`).count(), 1);
    await registrar(t, linha.locator("button:has-text('Registrar contato')"), "WhatsApp", "Combinei a nova data de entrega com a Maria.");
    await t.page.waitForFunction(c => !V.projeto(c).p.avisar, P);
    assert.equal(await t.page.locator("#h-avisar .row", { hasText: P }).count(), 0);
    const ult = await t.page.evaluate(() => V.db.interactions[V.db.interactions.length - 1]);
    assert.deepEqual([ult.clientId, ult.projeto, ult.dealId, ult.kind, ult.text, ult.by, ult.at], [1, P, null, "WhatsApp", "Combinei a nova data de entrega com a Maria.", "João", await off(t, 0)]);
    assert.ok(await t.page.evaluate(c => V.db.hist.some(h => h.ref === c && h.label === "Avisar o cliente" && /contato registrado/i.test(h.to)), P));
    await t.ir("pv-hoje.html");
    assert.equal(await t.page.locator("#h-avisar .row", { hasText: P }).count(), 0);
    assert.match(lim(await t.page.locator("#h-avisar").textContent()), /Avisar o cliente/);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("30.05 03.03.4 o contato registrado aparece na página do cliente e na do projeto, com quem, quando e o que foi conversado", async () => {
  const t = await abrir(`projeto.html?id=${P}`, { usuario: "joao" });
  try {
    await sinalizar(t, P, "venda", "Venda fechada: teste");
    await t.ir(`projeto.html?id=${P}`);
    await registrar(t, t.page.locator("#p-avisar button:has-text('Registrar contato')"), "E-mail", "Enviei o resumo da venda por e-mail.");
    await t.page.waitForFunction(c => !V.projeto(c).p.avisar, P);
    assert.equal(await t.page.locator("#p-avisar").count(), 0);
    await t.ir(`projeto.html?id=${P}&tab=hist`);
    const bloco = lim(await t.page.locator("#p-contatos").textContent());
    assert.match(bloco, /Contatos com o cliente/); assert.match(bloco, /E-mail/); assert.match(bloco, /João/); assert.match(bloco, /Enviei o resumo da venda por e-mail\./);
    assert.match(bloco, new RegExp(await t.page.evaluate(() => V.fmtDate(V.off(0))).then(s => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&"))));
    await t.ir("cliente.html?id=1&tab=linha");
    const linha = lim(await t.page.locator(".tl .it", { hasText: "Enviei o resumo da venda por e-mail." }).textContent());
    assert.match(linha, /E-mail/); assert.match(linha, /João/); assert.match(linha, new RegExp(P));
    assert.equal(await t.page.locator(".tl .it", { hasText: "Enviei o resumo da venda por e-mail." }).locator(`a[href="projeto.html?id=${P}"]`).count(), 1);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

/* nove eventos no projeto P (cobrança e compra de verdade) e um projeto P2 só com eventos restritos */
async function prepararRestrito() {
  const t = await abrir(`projeto.html?id=${P}`, { usuario: "jessica" });
  try {
    assert.deepEqual(await t.page.evaluate(() => V.registrarCobranca(V.deal("ORC-221"), 1, { em: V.off(0), link: "" })), { ok: true });
    await como(t, "andrey");
    assert.deepEqual(await t.page.evaluate(() => {
      const d = V.deal("ORC-221"); V.salvarCompra(d, { desc: "Cabo Sigiloso Exemplo", valor: 4321.09, prev: V.off(2) });
      return V.realizarCompra(d, Math.max(...V.db.custos["ORC-221"].compras.map(k => +k.id)), { valor: 4321.09, em: V.off(0) });
    }), { ok: true });
    for (const tp of TIPOS.filter(x => x !== "cobranca" && x !== "compra")) await sinalizar(t, P, tp, `Aviso de teste do tipo ${tp}`);
    assert.deepEqual(await tipos(t), ["cobranca", "compra", ...TIPOS.filter(x => x !== "cobranca" && x !== "compra")]);
    await sinalizar(t, P2, "cobranca", "Cobrança da parcela 2 registrada"); await sinalizar(t, P2, "compra", TXT_COMPRA);
    assert.deepEqual(await tipos(t, P2), ["cobranca", "compra"]);
    return { dados: await t.page.evaluate(() => Object.entries(localStorage)), t };
  } catch (e) { await t.fechar(); throw e; }
}
/* HTML de Hoje, projeto (todas as abas) e cliente (todas as abas) da pessoa, com o localStorage preparado; "cartao" é só o cartão Avisar o cliente de cada Hoje */
async function olhar(dados, usuario) {
  const t = await abrir("index.html", { usuario });
  try {
    await t.page.evaluate(d => { for (const [k, v] of d) if (!k.endsWith("-sessao")) localStorage.setItem(k, v); }, dados);
    const v = {}, cartao = {};
    for (const e of ["hoje.html", "pv-hoje.html"]) { await t.ir(e); await t.page.locator("h1").first().waitFor({ state: "attached" }); v[e] = await corpo(t); cartao[e] = await t.page.locator("#h-avisar").innerHTML(); }
    for (const [base, abas] of [[`projeto.html?id=${P}`, ["etapas", "info", "obs", "hist"]], ["cliente.html?id=1", ["orc", "reunioes", "locais", "hist", "linha"]]]) {
      for (const k of abas) { await t.ir(`${base}&tab=${k}`); await t.page.locator("h1").first().waitFor({ state: "attached" }); v[`${base} ${k}`] = await corpo(t); }
    }
    const pend = await t.page.evaluate(() => V.avisosPendentes().map(x => [x.p.code, x.eventos.map(e => e.tipo)]));
    const json = await t.page.evaluate(() => JSON.stringify(V.avisosPendentes().map(x => x.eventos)));
    assert.deepEqual(t.erros, []);
    return { v, cartao, pend, json };
  } finally { await t.fechar(); }
}

test("30.06 03.03.3 dado restrito: João e Vitor não veem os eventos de cobrança e compra; Jessica vê cobrança e não compra; Andrey e Ricardo veem tudo; o texto da compra não traz dinheiro", async () => {
  const { dados, t: t0 } = await prepararRestrito(); await t0.fechar();
  const resto = TIPOS.filter(x => x !== "cobranca" && x !== "compra");
  const tem = (r, s) => Object.entries(r.v).filter(([, h]) => h.includes(s)).map(([k]) => k);
  const COB = "Cobrança da parcela", COMPRA = "Material do projeto comprado";
  for (const u of ["joao", "vitor"]) {
    const r = await olhar(dados, u);
    assert.deepEqual([tem(r, COB), tem(r, COMPRA)], [[], []], u);
    assert.ok(!r.json.includes(COB) && !r.json.includes(COMPRA), u);
    assert.deepEqual(r.pend.map(x => x[0]), [P], `${u}: o projeto só com evento restrito não aparece`);
    assert.deepEqual(r.pend[0][1], resto, u);
    for (const e of ["hoje.html", "pv-hoje.html"]) {
      assert.ok(r.cartao[e].includes("Aviso de teste do tipo venda") && r.cartao[e].includes(P), `${u}: vê em ${e} os eventos permitidos`);
      assert.ok(!r.cartao[e].includes(P2), `${u}: cartão de ${e} sem ${P2}`);
    }
  }
  const j = await olhar(dados, "jessica");
  for (const k of ["hoje.html", "pv-hoje.html", `projeto.html?id=${P} etapas`, `projeto.html?id=${P} hist`]) assert.ok(j.v[k].includes(COB), `jessica vê a cobrança em ${k}`);
  assert.deepEqual(tem(j, COMPRA), [], "jessica não vê a compra");
  assert.ok(!j.json.includes(COMPRA) && j.json.includes(COB));
  assert.ok(j.cartao["hoje.html"].includes(P2) && j.cartao["hoje.html"].includes(COB), "jessica vê o projeto que só tem cobrança e compra, pela cobrança");
  assert.deepEqual(j.pend.map(x => x[0]).sort(), [P, P2].sort());
  for (const u of ["andrey", "ricardo"]) {
    const r = await olhar(dados, u);
    for (const k of ["hoje.html", "pv-hoje.html", `projeto.html?id=${P} etapas`, `projeto.html?id=${P} hist`]) assert.ok(r.v[k].includes(COB) && r.v[k].includes(COMPRA), `${u} vê cobrança e compra em ${k}`);
    assert.ok(tem(r, COMPRA).some(k => k.startsWith("cliente.html")), `${u} vê a compra na página do cliente`);
    assert.deepEqual(r.pend.map(x => x[0]).sort(), [P, P2].sort());
    assert.deepEqual(r.pend.find(x => x[0] === P)[1], ["cobranca", "compra", ...resto]);
  }
});

test("30.07 03.03.2 projeto arquivado não sinaliza, e tipo desconhecido ou texto vazio também não", async () => {
  const code = "OBR-040-PRO-02";
  const t = await abrir(`projeto.html?id=${code}`, { usuario: "andrey" });
  try {
    assert.ok(await t.page.evaluate(c => !!V.projeto(c).p.arq, code), "o projeto de teste está arquivado");
    const h0 = await t.page.evaluate(() => V.db.hist.length);
    const r = await sinalizar(t, code, "prazo", "Prazo mudou");
    assert.equal(r.ok, false);
    assert.equal(await aviso(t, code), null);
    assert.equal(await t.page.evaluate(() => V.db.hist.length), h0);
    for (const [tp, tx] of [["inventado", "Texto"], ["prazo", "   "]]) {
      const x = await sinalizar(t, P2, tp, tx);
      assert.equal(x.ok, false, tp);
    }
    assert.equal(await aviso(t, P2), null);
    /* arquivar o projeto depois do aviso tira da Hoje */
    assert.deepEqual(await sinalizar(t, P2, "prazo", "Prazo mudou"), { ok: true });
    assert.equal(await t.page.evaluate(c => V.avisosPendentes().filter(x => x.p.code === c).length, P2), 1);
    await t.page.evaluate(c => { V.projeto(c).p.arq = { em: V.off(0), por: "Andrey" }; V.save(); }, P2);
    assert.equal(await t.page.evaluate(c => V.avisosPendentes().filter(x => x.p.code === c).length, P2), 0);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("30.08 03.03.2 o número ao lado de Hoje no menu não muda com os avisos", async () => {
  const t = await abrir("hoje.html", { usuario: "joao" });
  try {
    const marca = () => t.page.evaluate(() => ({ badges: [...document.querySelectorAll(".side nav a .badge")].map(b => b.textContent.trim()), n: V.avisosTarefas("João") }));
    const antes = await marca();
    for (const tp of ["venda", "previsao", "prazo"]) await sinalizar(t, P, tp, `Aviso ${tp}`);
    await sinalizar(t, P2, "agendamento", "Instalação agendada");
    await t.ir("hoje.html");
    assert.ok(await t.page.locator("#h-avisar .row").count() >= 2, "os avisos aparecem na tela");
    assert.deepEqual(await marca(), antes);
    await t.ir("pv-hoje.html");
    const dep = await marca();
    assert.equal(dep.n, antes.n);
    assert.deepEqual(dep.badges, antes.badges);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("30.09 03.03.2 nada é enviado ao cliente: nenhuma requisição externa na jornada venda, contrato, previsão e contato, e nenhum link wa.me, mailto ou tel nos avisos", async () => {
  const t = await abrir("orcamento.html?id=ORC-208", { usuario: "joao" });
  try {
    const base = new URL(t.page.url()).origin, externas = [];
    t.page.on("request", r => { const u = r.url(); if (/^https?:/i.test(u) && !u.startsWith(base)) externas.push(u); });
    const nova = await ganhar(t, "ORC-208");
    await t.ir(`projeto.html?id=${P}`);
    await t.page.locator("#contrato").click();
    await t.page.waitForFunction(c => !!V.projeto(c).p.contrato, P);
    await previsao(t, await off(t, 7));
    await t.page.waitForFunction(c => (V.projeto(c).p.avisar.eventos || []).some(e => e.tipo === "previsao"), P);
    await t.ir("hoje.html");
    assert.equal(await t.page.locator("#h-avisar .row", { hasText: nova }).count(), 1, "a venda aparece na Hoje");
    const ext = sel => t.page.locator(`${sel} a[href^="mailto:"], ${sel} a[href^="tel:"], ${sel} a[href*="wa.me"], ${sel} a[href*="whatsapp"]`).count();
    assert.equal(await ext("#h-avisar"), 0);
    await t.ir(`projeto.html?id=${P}`);
    assert.equal(await ext("#p-avisar"), 0);
    await registrar(t, t.page.locator("#p-avisar button:has-text('Registrar contato')"), "Ligação", "Liguei para o cliente e expliquei os próximos passos.");
    await t.page.waitForFunction(c => !V.projeto(c).p.avisar, P);
    await t.ir("cliente.html?id=1");
    assert.equal(await ext("#c-avisar"), 0);
    assert.deepEqual(externas, []);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("30.10 03.03.4 janela do contato aberta e outra aba sinaliza um evento novo: salvar é recusado e nada é gravado (tela e chamada direta)", async () => {
  const t = await abrir(`projeto.html?id=${P}`, { usuario: "joao" });
  try {
    await sinalizar(t, P, "venda", "Venda fechada: teste");
    await t.ir(`projeto.html?id=${P}`);
    const visto = await t.page.evaluate(c => V.projeto(c).p.avisar.eventos.map(e => e.tipo + "|" + e.em), P);
    const n0 = await nContatos(t);
    await t.page.locator("#p-avisar button:has-text('Registrar contato')").click();
    await t.page.locator(".modal textarea[name=text]").fill("Conversei com o cliente.");
    await sinalizar(t, P, "prazo", "Prazo mudou em outra aba"); /* "outra aba" */
    await t.page.locator(".modal button:has-text('Registrar')").click();
    assert.match(await toastTxt(t), /Feche e abra de novo/);
    assert.equal(await nContatos(t), n0);
    assert.deepEqual(await tipos(t), ["venda", "prazo"]);
    assert.equal(await t.page.locator(".modal").count(), 1, "a janela continua aberta");
    await t.page.locator(".modal [data-x]").click();
    /* chamada direta com o que a janela antiga mostrou */
    const r = await t.page.evaluate(([c, v]) => V.contatoProjeto(V.projeto(c).p, { kind: "Ligação", text: "Oi", visto: v }), [P, visto]);
    assert.equal(r.ok, false); assert.match(r.erro, /Feche e abra de novo/);
    assert.equal(await nContatos(t), n0); assert.deepEqual(await tipos(t), ["venda", "prazo"]);
    /* com o que a janela nova mostra, grava e resolve os dois */
    const certo = await t.page.evaluate(c => V.projeto(c).p.avisar.eventos.map(e => e.tipo + "|" + e.em), P);
    assert.deepEqual(await t.page.evaluate(([c, v]) => V.contatoProjeto(V.projeto(c).p, { kind: "Ligação", text: "Oi", visto: v }), [P, certo]), { ok: true });
    assert.equal(await nContatos(t), n0 + 1); assert.equal(await aviso(t), null);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("30.11 03.03.2 contrato assinado pelo botão e pelo formulário Dados do contrato sinalizam uma vez só", async () => {
  const t = await abrir(`projeto.html?id=${P}`, { usuario: "joao" });
  try {
    await t.page.locator("#contrato").click();
    await t.page.waitForFunction(c => !!V.projeto(c).p.contrato, P);
    assert.deepEqual(await tipos(t), ["contrato"]);
    assert.equal(await nHist(t), 1);
    /* desmarcar e marcar de novo no mesmo dia não repete o evento */
    await t.page.evaluate(c => { V.marcarEtapa(V.projeto(c).p, 0, false); V.marcarEtapa(V.projeto(c).p, 0, true); }, P);
    assert.deepEqual(await tipos(t), ["contrato"]);
    /* outro projeto: assinatura informada em Dados do contrato */
    await t.page.evaluate(c => { const p = V.projeto(c).p; p.contrato = null; p.etapas[0].ok = false; p.etapas[0].em = null; p.avisar = null; V.save(); }, P2);
    await t.ir(`projeto.html?id=${P2}`);
    await t.page.locator("#ct-dados").click();
    await t.page.locator(".modal [name=modelo]").fill("Modelo (Exemplo)");
    await t.page.locator(".modal [name=assinado]").fill(await off(t, -1));
    await t.page.locator(".modal button:has-text('Salvar')").click();
    await t.page.waitForFunction(c => !!V.projeto(c).p.contrato, P2);
    assert.deepEqual(await tipos(t, P2), ["contrato"]);
    assert.equal(await nHist(t, P2), 1);
    /* salvar de novo (assinatura já registrada) não repete */
    assert.deepEqual(await t.page.evaluate(c => V.salvarContrato(V.projeto(c).p, { modelo: "Outro (Exemplo)" }), P2), { ok: true });
    assert.deepEqual(await tipos(t, P2), ["contrato"]);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("30.12 03.03.4 contato com o cliente: tipo, texto e pendência são conferidos antes de gravar", async () => {
  const t = await abrir(`projeto.html?id=${P2}`, { usuario: "andrey" });
  try {
    const n0 = await nContatos(t);
    const chama = d => t.page.evaluate(([c, d]) => V.contatoProjeto(V.projeto(c).p, d), [P2, d]);
    let r = await chama({ kind: "Ligação", text: "Oi" });
    assert.equal(r.ok, false); assert.match(r.erro, /aviso|pendente/i);
    await sinalizar(t, P2, "venda", "Venda fechada: teste");
    for (const [d, re] of [[{ kind: "Ligação", text: "   " }, /conversado/i], [{ kind: "Telegram", text: "Oi" }, /ligação|whatsapp|e-mail|visita/i], [{ text: "Oi" }, /ligação|whatsapp|e-mail|visita/i]]) {
      r = await chama(d); assert.equal(r.ok, false, JSON.stringify(d)); assert.match(r.erro, re, JSON.stringify(d));
    }
    assert.equal(await nContatos(t), n0); assert.deepEqual(await tipos(t, P2), ["venda"]);
    for (const kind of ["Ligação", "WhatsApp", "E-mail", "Visita"]) {
      await sinalizar(t, P2, "venda", "Venda fechada: teste");
      assert.deepEqual(await chama({ kind, text: `Contato por ${kind}` }), { ok: true }, kind);
    }
    assert.equal(await nContatos(t), n0 + 4);
    await sinalizar(t, P2, "prazo", "Prazo mudou");
    await t.page.evaluate(c => { V.projeto(c).p.arq = { em: V.off(0), por: "Andrey" }; }, P2);
    r = await chama({ kind: "Ligação", text: "Oi" });
    assert.equal(r.ok, false); assert.match(r.erro, /arquivado/i);
    assert.equal(await nContatos(t), n0 + 4);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("30.13 03.03.2 em 375 px as duas Hoje, o projeto e o cliente com aviso não rolam de lado", async () => {
  const t = await abrir(`projeto.html?id=${P}`, { usuario: "joao", largura: 375 });
  try {
    await sinalizar(t, P, "venda", "Venda fechada: ORC-221 virou o projeto OBR-103-PRO-03 e o cliente precisa ser avisado com calma sobre os próximos passos");
    await sinalizar(t, P, "previsao", "Previsão de entrega dos materiais informada para uma data bem distante do que o cliente esperava");
    for (const e of ["hoje.html", "pv-hoje.html", `projeto.html?id=${P}`, "cliente.html?id=1"]) {
      await t.ir(e);
      await t.page.locator("h1").first().waitFor({ state: "attached" });
      assert.ok(await t.page.locator("#h-avisar, #p-avisar, #c-avisar").first().isVisible(), `${e}: aviso visível`);
      const larg = await t.page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
      assert.ok(larg[0] <= larg[1], `${e} rola de lado: ${larg}`);
    }
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("30.14 03.03.2 os tutoriais das telas alteradas têm chave nova e falam do aviso", () => {
  assert.match(fonte("pv-hoje.html"), /V\.tutorial\("hoje-posvenda-v5"/);
  assert.match(fonte("hoje.html"), /V\.tutorial\("hoje-comercial-v8"/);
  assert.match(fonte("projeto.html"), /V\.tutorial\("projeto-v9"/);
  assert.match(fonte("cliente.html"), /V\.tutorial\("cliente-v6"/);
  for (const a of ["pv-hoje.html", "hoje.html", "projeto.html", "cliente.html"]) assert.match(fonte(a), /Avisar o cliente/, a);
  for (const a of ["pv-hoje.html", "hoje.html"]) assert.match(fonte(a), /sel: "#h-avisar"/, a);
});
