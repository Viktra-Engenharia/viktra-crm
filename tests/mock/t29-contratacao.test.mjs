import { test } from "node:test";
import assert from "node:assert/strict";
import { abrir } from "./helpers.mjs";

const lim = s => String(s).replace(/\s+/g, " ").trim();
const P = "OBR-103-PRO-03"; /* projeto do carregador, sem contrato assinado, responsável técnico João */
const off = (t, n) => t.page.evaluate(n => V.off(n), n);
const toastTxt = t => t.page.locator(".toast").last().textContent().then(lim);
const estado = (t, code = P) => t.page.evaluate(c => { const p = V.projeto(c).p; return JSON.parse(JSON.stringify({ ci: p.contratoInfo || null, contrato: p.contrato, e0: p.etapas[0], sit: p.sit, hist: V.db.hist.filter(h => h.ref === c).length })); }, code);
const salvar = (t, d, code = P) => t.page.evaluate(([c, d]) => V.salvarContrato(V.projeto(c).p, d), [code, d]);
/* abre o modal "Dados do contrato" da página do projeto e preenche */
async function preencher(t, d) {
  await t.page.locator("#ct-dados").click();
  const m = t.page.locator(".modal");
  for (const k of ["modelo", "link", "preparado", "enviado", "assinado"]) if (d[k] !== undefined) await m.locator(`[name=${k}]`).fill(d[k]);
}
const salvaModal = t => t.page.locator(".modal button:has-text('Salvar')").click();

test("29.01 03.01.1 03.01.2 o contrato passa de a preparar a preparado, enviado e assinado pela tela, com modelo, link e datas", async () => {
  const t = await abrir(`projeto.html?id=${P}`, { usuario: "joao" });
  try {
    const d3 = await off(t, -3), d2 = await off(t, -2), d1 = await off(t, -1);
    assert.equal(await t.page.evaluate(c => V.statusContrato(V.projeto(c).p), P), "a preparar");
    assert.match(lim(await t.page.locator("#p-contrato").textContent()), /Contrato:\s*a preparar/i);
    await preencher(t, { modelo: "Contrato padrão de instalação (Exemplo)", link: "https://drive.google.com/exemplo-contrato", preparado: d3 });
    await salvaModal(t);
    await t.page.waitForFunction(c => V.statusContrato(V.projeto(c).p) === "preparado", P);
    assert.match(lim(await t.page.locator("#p-contrato").textContent()), /Contrato:\s*preparado/i);
    await preencher(t, { enviado: d2 }); await salvaModal(t);
    await t.page.waitForFunction(c => V.statusContrato(V.projeto(c).p) === "enviado", P);
    const txt = lim(await t.page.locator("#p-contrato").textContent());
    assert.match(txt, /Contrato:\s*enviado/i);
    assert.match(txt, /Contrato padrão de instalação \(Exemplo\)/);
    assert.match(txt, /Preparado em/); assert.match(txt, /Enviado em/);
    const abrirLink = t.page.locator("#p-contrato a:has-text('Abrir')");
    assert.equal(await abrirLink.getAttribute("href"), "https://drive.google.com/exemplo-contrato");
    assert.match(await abrirLink.getAttribute("rel"), /noopener/);
    /* o botão antigo continua: assina hoje */
    await t.page.locator("#contrato").click();
    await t.page.waitForFunction(c => V.statusContrato(V.projeto(c).p) === "assinado", P);
    assert.match(lim(await t.page.locator("#p-contrato").textContent()), /Contrato:\s*assinado/i);
    const e = await estado(t);
    assert.deepEqual(e.ci, { modelo: "Contrato padrão de instalação (Exemplo)", link: "https://drive.google.com/exemplo-contrato", preparado: d3, enviado: d2 });
    assert.equal(e.contrato, await off(t, 0)); assert.equal(e.e0.ok, true);
    assert.ok(await t.page.evaluate(c => V.db.hist.some(h => h.ref === c && /Contrato: enviado/.test(h.label)), P));
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("29.02 03.01.3 contrato enviado sem assinatura não agenda: seletor de situação e botão Agendar; só a assinatura libera", async () => {
  const t = await abrir(`projeto.html?id=${P}`, { usuario: "joao" });
  try {
    const d2 = await off(t, -2), d1 = await off(t, -1);
    assert.deepEqual(await salvar(t, { modelo: "m", link: "", preparado: d2, enviado: d1 }), { ok: true });
    await t.ir(`projeto.html?id=${P}`);
    assert.equal(await t.page.locator("#agendar").count(), 0);
    await t.page.selectOption("#sit", "Agendada");
    assert.match(await toastTxt(t), /contrato assinado/i);
    assert.equal((await estado(t)).sit, "Aguardando agendamento");
    assert.equal(await t.page.locator(".modal").count(), 0);
    await t.page.evaluate(c => V.agendarForm(V.projeto(c).p), P);
    assert.equal(await t.page.locator(".modal").count(), 0);
    await t.ir("pv-hoje.html");
    const linha = t.page.locator("#h-contratos .row", { hasText: P });
    assert.match(lim(await linha.textContent()), /enviado/i);
    assert.equal(await t.page.locator("#h-agendar .row", { hasText: P }).count(), 0);
    await t.ir(`projeto.html?id=${P}`);
    await t.page.locator("#contrato").click();
    await t.page.locator("#agendar").waitFor();
    await t.page.selectOption("#sit", "Agendada");
    await t.page.locator(".modal").waitFor();
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("29.03 03.01.2 datas fora de ordem, futura, enviado sem preparado e link sem http são recusados sem gravar nada", async () => {
  const t = await abrir(`projeto.html?id=${P}`, { usuario: "joao" });
  try {
    const d5 = await off(t, -5), d3 = await off(t, -3), d1 = await off(t, -1), fut = await off(t, 2);
    const antes = await estado(t);
    const casos = [
      [{ modelo: "m", link: "", preparado: d1, enviado: d3 }, /envio/i],
      [{ modelo: "m", link: "", preparado: fut, enviado: "" }, /futur/i],
      [{ modelo: "m", link: "", preparado: "", enviado: d3 }, /preparo|preparad/i],
      [{ modelo: "m", link: "drive.google.com/x", preparado: d5, enviado: "" }, /http/i],
      [{ modelo: "m", link: "", preparado: "2026-02-31", enviado: "" }, /data v/i],
      [{ modelo: "x".repeat(121), link: "", preparado: "", enviado: "" }, /120/],
      [{ modelo: "m", link: "", preparado: d3, enviado: d1, assinado: d5 }, /assinatura/i],
    ];
    for (const [d, re] of casos) {
      const r = await salvar(t, d);
      assert.equal(r.ok, false, JSON.stringify(d)); assert.match(r.erro, re, JSON.stringify(d));
      assert.deepEqual(await estado(t), antes, "nada gravado: " + JSON.stringify(d));
    }
    /* assinatura já registrada: preparo depois dela é recusado e a mensagem diz qual data corrigir */
    const r2 = await t.page.evaluate(([c, d]) => { const p = V.projeto(c).p; p.contrato = V.off(-4); return V.salvarContrato(p, { modelo: "m", link: "", preparado: d, enviado: "" }); }, [P, d1]);
    assert.equal(r2.ok, false); assert.match(r2.erro, /preparo/i);
    assert.equal(await t.page.evaluate(c => (V.projeto(c).p.contratoInfo || {}).preparado || "", P), "");
    /* projeto arquivado */
    const r3 = await t.page.evaluate(c => { const p = V.projeto(c).p; p.arq = { em: V.off(0), por: "João" }; const r = V.salvarContrato(p, { modelo: "m", link: "", preparado: "", enviado: "" }); p.arq = null; return r; }, P);
    assert.equal(r3.ok, false); assert.match(r3.erro, /arquivado/i);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("29.04 03.01.1 03.01.3 assinatura informada no formulário registra etapa, contrato e histórico, e libera o Agendar", async () => {
  const t = await abrir(`projeto.html?id=${P}`, { usuario: "joao" });
  try {
    const d3 = await off(t, -3), d2 = await off(t, -2), d1 = await off(t, -1);
    await preencher(t, { modelo: "Modelo A (Exemplo)", preparado: d3, enviado: d2, assinado: d1 });
    await salvaModal(t);
    await t.page.locator("#agendar").waitFor();
    const e = await estado(t);
    assert.equal(e.contrato, d1); assert.equal(e.e0.ok, true); assert.equal(e.e0.em, d1); assert.equal(e.e0.por, "João");
    assert.equal(await t.page.evaluate(c => V.statusContrato(V.projeto(c).p), P), "assinado");
    assert.ok(await t.page.evaluate(c => V.db.hist.some(h => h.ref === c && h.label === "Etapa: Assinatura do contrato" && h.to === "feita"), P));
    assert.ok(await t.page.evaluate(c => V.db.hist.some(h => h.ref === c && /Contrato: modelo/i.test(h.label)), P));
    /* assinatura já registrada não muda por aqui */
    const r = await salvar(t, { modelo: "Modelo B (Exemplo)", link: "", preparado: d3, enviado: d2, assinado: d2 });
    assert.deepEqual(r, { ok: true });
    assert.equal((await estado(t)).contrato, d1);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("29.05 03.01.1 03.03.1 responsável pelo relacionamento (cliente) e responsável técnico (projeto) aparecem separados", async () => {
  const t = await abrir(`projeto.html?id=${P}`, { usuario: "joao" });
  try {
    const r = await t.page.evaluate(c => { const f = V.projeto(c); return { rel: V.client(f.o.clientId).resp, tec: f.p.resp }; }, P);
    await t.page.evaluate(c => { const f = V.projeto(c); V.client(f.o.clientId).resp = "Ricardo"; f.p.resp = "Andrey"; V.save(); }, P);
    await t.ir(`projeto.html?id=${P}`);
    const res = lim(await t.page.locator("#p-resumo").textContent());
    assert.match(res, /Responsável pelo relacionamento\s*Ricardo/);
    assert.match(res, /Responsável técnico\s*Andrey/);
    assert.ok(r.rel && r.tec);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("29.06 03.01.4 Jessica e Andrey veem Cobranças a fazer com as parcelas certas e registrar a cobrança tira a linha", async () => {
  for (const usuario of ["jessica", "andrey"]) {
    const t = await abrir("pv-hoje.html", { usuario });
    try {
      const card = t.page.locator("#h-cobrancas");
      const txt = lim(await card.textContent());
      assert.match(txt, /Cobranças a fazer/);
      const a = lim(await card.locator(".row", { hasText: "ORC-215" }).textContent());
      assert.match(a, /parcela 2/i); assert.match(a, /10\.000,00/); assert.match(a, /vencida há 8 dias/);
      const b = lim(await card.locator(".row", { hasText: "ORC-221" }).textContent());
      assert.match(b, /parcela 1/i); assert.match(b, /9\.500,00/); assert.match(b, /vence em 7 dias/);
      assert.equal(await card.locator("a[href*='orcamento.html?id=ORC-215']").count() > 0, true);
      const n0 = await t.page.evaluate(() => V.cobrancasPendentes().length);
      assert.equal(await card.locator(".row").count(), n0);
      await card.locator(".row", { hasText: "ORC-215" }).locator("button:has-text('Registrar cobrança')").click();
      await t.page.locator(".modal button:has-text('Registrar')").click();
      await t.page.waitForFunction(() => !!V.deal("ORC-215").parcelas.find(p => p.n === 2).cobrada);
      assert.equal(await card.locator(".row", { hasText: "ORC-215" }).count(), 0);
      assert.equal(await card.locator(".row").count(), n0 - 1);
      assert.deepEqual(t.erros, []);
    } finally { await t.fechar(); }
  }
});

test("29.07 03.01.4 João e Vitor: a Hoje do pós-venda não tem Cobranças a fazer, nem botão de cobrança, nem valor de parcela, nem passo do tutorial", async () => {
  for (const usuario of ["joao", "vitor"]) {
    const t = await abrir("pv-hoje.html", { usuario });
    try {
      const html = await t.page.evaluate(() => document.body.innerHTML.replace(/<script[\s\S]*?<\/script>/g, ""));
      for (const x of ["Cobranças", "h-cobrancas", "Registrar cobrança", "parcela", "9.500,00", "10.000,00"]) assert.ok(!html.includes(x), `${usuario}: aparece "${x}"`);
      assert.equal(await t.page.locator("#h-cobrancas").count(), 0);
      /* percorre o tutorial inteiro */
      await t.page.locator("#help").click();
      let passos = "";
      for (let i = 0; i < 20 && await t.page.locator(".tour-pop").count(); i++) { passos += " " + await t.page.locator(".tour-pop").textContent(); await t.page.locator(".tour-pop [data-k=next]").click(); }
      assert.ok(passos.length > 50);
      assert.doesNotMatch(passos, /obran|parcela/i);
      assert.deepEqual(t.erros, []);
    } finally { await t.fechar(); }
  }
  const t = await abrir("pv-hoje.html", { usuario: "jessica" });
  try {
    await t.page.locator("#help").click();
    let passos = "";
    for (let i = 0; i < 20 && await t.page.locator(".tour-pop").count(); i++) { passos += " " + await t.page.locator(".tour-pop").textContent(); await t.page.locator(".tour-pop [data-k=next]").click(); }
    assert.match(passos, /Cobranças a fazer/);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("29.08 03.01 janela aberta: outra aba altera o contrato e salvar é recusado sem gravar (tela e chamada direta)", async () => {
  const t = await abrir(`projeto.html?id=${P}`, { usuario: "joao" });
  try {
    const d3 = await off(t, -3);
    await t.page.locator("#ct-dados").click();
    await t.page.locator(".modal [name=modelo]").fill("Meu modelo");
    await t.page.evaluate(c => { const p = V.projeto(c).p; p.contratoInfo = { modelo: "Outra aba", link: "", preparado: "", enviado: "" }; V.save(); }, P);
    await t.page.locator(".modal [name=preparado]").fill(d3);
    await salvaModal(t);
    assert.match(await toastTxt(t), /alterado em outra janela/);
    assert.equal((await estado(t)).ci.modelo, "Outra aba");
    assert.equal((await estado(t)).ci.preparado, "");
    await t.page.locator(".modal [data-x]").click();
    /* chamada direta com visto antigo */
    const visto = { modelo: "", link: "", preparado: "", enviado: "", contrato: "" };
    const r = await salvar(t, { modelo: "Z", link: "", preparado: d3, enviado: "", visto });
    assert.equal(r.ok, false); assert.match(r.erro, /alterado em outra janela/);
    assert.equal((await estado(t)).ci.modelo, "Outra aba");
    const certo = { modelo: "Outra aba", link: "", preparado: "", enviado: "", contrato: "" };
    assert.deepEqual(await salvar(t, { modelo: "Z", link: "", preparado: d3, enviado: "", visto: certo }), { ok: true });
    assert.equal((await estado(t)).ci.modelo, "Z");
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("29.09 03.02 visto nas regras da M12: etapa, materiais, não se aplica e modelo de conferência recusam quando outra aba mudou o dado", async () => {
  const t = await abrir("projeto.html?id=OBR-103-PRO-02", { usuario: "andrey" });
  try {
    const R = await t.page.evaluate(() => {
      const p = V.projeto("OBR-103-PRO-02").p, out = {};
      const e = p.etapas[2], vistoE = { resp: e.resp || p.resp, prazo: e.prazo || "" };
      e.prazo = V.off(5); /* outra aba mudou o prazo */
      out.editar = V.editarEtapa(p, 2, { resp: "Jessica", prazo: "", visto: vistoE }); out.editarResp = e.resp;
      out.editarOk = V.editarEtapa(p, 2, { resp: e.resp || p.resp, prazo: V.off(6), visto: { resp: e.resp || p.resp, prazo: V.off(5) } });
      const m = p.etapas.find(x => x.nome === V.MACRO[1]), vm = { pedido: m.pedido || "", previsao: m.previsao || "", recebido: m.recebido || "" };
      m.pedido = V.off(-3);
      out.mat = V.salvarMateriais(p, { pedido: V.off(-1), previsao: "", recebido: "", visto: vm }); out.matPedido = m.pedido;
      const i = p.etapas.findIndex((x, k) => k > 0 && !x.ok && !x.na);
      const vn = { ok: false, na: false }; p.etapas[i].na = { motivo: "Outra aba", em: V.off(0), por: "Joao" };
      out.na = V.naoSeAplica(p, i, "Meu motivo", vn); out.naMotivo = p.etapas[i].na.motivo;
      const tipo = "Boiler", lista = (V.db.modelosConferencia[tipo] || []).slice(); V.db.modelosConferencia[tipo] = lista.concat(["Item de outra aba"]);
      out.modelo = V.salvarModeloConferencia(tipo, ["Só este"], lista); out.modeloDepois = V.db.modelosConferencia[tipo].length;
      out.modeloOk = V.salvarModeloConferencia(tipo, ["Só este"], lista.concat(["Item de outra aba"]));
      out.semVisto = V.editarEtapa(p, 2, { resp: e.resp || p.resp, prazo: "" });
      return out;
    });
    const msg = /alterad[ao]s? em outra janela/;
    for (const k of ["editar", "mat", "na", "modelo"]) { assert.equal(R[k].ok, false, k); assert.match(R[k].erro, msg, k); }
    assert.notEqual(R.editarResp, "Jessica");
    assert.equal(R.editarOk.ok, true); assert.equal(R.modeloOk.ok, true); assert.equal(R.semVisto.ok, true);
    assert.notEqual(R.matPedido, null); assert.equal(R.naMotivo, "Outra aba");
    assert.ok(R.modeloDepois > 1);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("29.10 03.01 Contratos para assinar mostra a situação do contrato, o responsável pelo relacionamento e abre Dados do contrato", async () => {
  const t = await abrir("pv-hoje.html", { usuario: "joao" });
  try {
    const d1 = await off(t, -1);
    const linha = t.page.locator("#h-contratos .row", { hasText: P });
    assert.match(lim(await linha.textContent()), /a preparar/i);
    const rel = await t.page.evaluate(c => V.client(V.projeto(c).o.clientId).resp, P);
    assert.match(lim(await linha.textContent()), new RegExp("Relacionamento: " + rel));
    await linha.locator("button:has-text('Dados do contrato')").click();
    await t.page.locator(".modal [name=modelo]").fill("Modelo pela Hoje (Exemplo)");
    await t.page.locator(".modal [name=preparado]").fill(d1);
    await salvaModal(t);
    await t.page.locator("#h-contratos .row", { hasText: /preparado/ }).first().waitFor();
    assert.match(lim(await t.page.locator("#h-contratos .row", { hasText: P }).textContent()), /preparado/i);
    assert.equal((await estado(t)).ci.modelo, "Modelo pela Hoje (Exemplo)");
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});
