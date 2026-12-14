import { test } from "node:test";
import assert from "node:assert/strict";
import { abrir } from "./helpers.mjs";

const lim = s => String(s).replace(/\s+/g, " ").trim();
const P = "OBR-103-PRO-03"; /* carregador da Maria Exemplo: sem contrato; cliente 1 */
const P1 = "OBR-098-PRO-02"; /* solar do Condomínio Exemplo (cliente 2): contrato assinado, tem saldo */
const KIND = "Reunião de entrega";
const toastTxt = t => t.page.locator(".toast").last().textContent().then(lim);
const como = (page, usuario) => page.evaluate(u => { const k = Object.keys(sessionStorage).find(x => x.endsWith("-sessao")); sessionStorage.setItem(k, JSON.stringify({ usuario: u, em: Date.now(), ate: null })); }, usuario);
const off = (t, n) => t.page.evaluate(n => V.off(n), n);
const estado = (t, code) => t.page.evaluate(c => { const p = V.projeto(c).p; return JSON.parse(JSON.stringify({ sit: p.sit, contrato: p.contrato, agendado: p.agendado || null, concluido: p.concluido, etapas: p.etapas, hist: V.db.hist.length })); }, code);
const eventos = (t, code) => t.page.evaluate(c => JSON.parse(JSON.stringify((V.projeto(c).p.avisar || { eventos: [] }).eventos)), code);
const resumo = async (t, code) => (await eventos(t, code)).map(e => [e.tipo, e.texto]);
const histAviso = (t, code) => t.page.evaluate(c => V.db.hist.filter(h => h.ref === c && h.label === "Avisar o cliente").map(h => h.to), code);
const limpar = (t, code) => t.page.evaluate(c => { V.projeto(c).p.avisar = null; V.save(); }, code);
const assinar = (t, code) => t.page.evaluate(c => V.marcarEtapa(V.projeto(c).p, 0, true), code);
const data = (t, iso) => t.page.evaluate(d => V.fmtDate(d), iso);
const larg = t => t.page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
const confirmaModal = t => t.page.locator(".modal .foot .btn:not(.ghost)").click();
/* segunda aba do mesmo contexto (mesmos dados), como a pessoa indicada */
async function outraAba(t, url, usuario) {
  const o = await t.page.context().newPage();
  await o.goto(new URL(url, t.page.url()).href); await o.waitForLoadState("load");
  if (usuario) { await como(o, usuario); await o.reload(); }
  return o;
}
/* a janela "Agendar" aberta pela tela */
async function abreAgendar(t) { await t.page.locator("#agendar").click(); await t.page.locator(".modal [name=d]").waitFor(); }

test("33.01 item 1: a janela Agendar recusa se o projeto mudou e nunca grava sem contrato, concluído ou arquivado", async () => {
  const t = await abrir(`projeto.html?id=${P}`, { usuario: "andrey" });
  try {
    await assinar(t, P); await limpar(t, P);
    await t.ir(`projeto.html?id=${P}`);
    /* cada mudança acontece com a janela aberta ("outra aba") */
    const casos = [
      ["situação", c => V.setSituacao(V.projeto(c).p, "Em andamento")],
      ["data agendada", c => { const p = V.projeto(c).p; p.sit = "Aguardando agendamento"; p.agendado = V.off(3); }],
      ["contrato retirado", c => { const p = V.projeto(c).p; p.contrato = null; p.etapas[0].ok = false; }],
      ["concluído", c => { V.projeto(c).p.sit = "Concluída"; }],
      ["arquivado", c => { V.projeto(c).p.arq = { em: V.off(0), por: "Andrey" }; }],
    ];
    for (const [nome, muda] of casos) {
      await t.page.evaluate(c => { const p = V.projeto(c).p; p.sit = "Aguardando agendamento"; p.agendado = null; p.arq = null; p.contrato = V.off(0); p.etapas[0].ok = true; p.avisar = null; V.save(); }, P);
      await t.ir(`projeto.html?id=${P}`);
      await abreAgendar(t);
      await t.page.locator(".modal [name=d]").fill(await off(t, 9));
      await t.page.evaluate(muda, P);
      const antes = await estado(t, P), ev = await eventos(t, P);
      await confirmaModal(t);
      assert.deepEqual(await estado(t, P), antes, nome);
      assert.deepEqual(await eventos(t, P), ev, nome);
      assert.match(await toastTxt(t), /outra janela|arquivado|concluído|contrato/i, nome);
      await t.page.locator(".modal [data-x]").click();
    }
    /* projeto que já está concluído ou arquivado: nem abre a janela */
    for (const [nome, muda] of [["concluído", c => { const p = V.projeto(c).p; p.arq = null; p.sit = "Concluída"; p.contrato = V.off(0); }], ["arquivado", c => { const p = V.projeto(c).p; p.sit = "Aguardando agendamento"; p.arq = { em: V.off(0), por: "Andrey" }; }]]) {
      await t.page.evaluate(muda, P);
      const antes = await estado(t, P);
      await t.page.evaluate(c => V.agendarForm(V.projeto(c).p), P);
      assert.equal(await t.page.locator(".modal").count(), 0, nome);
      assert.deepEqual(await estado(t, P), antes, nome);
    }
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("33.02 item 2: aviso do mesmo assunto substitui o texto antigo (materiais, instalação, reunião de entrega, prazo de cada etapa)", async () => {
  const t = await abrir(`projeto.html?id=${P}`, { usuario: "andrey" });
  try {
    await assinar(t, P); await limpar(t, P);
    const [d5, d6, d7] = [await off(t, 5), await off(t, 6), await off(t, 7)];
    const mat = d => t.page.evaluate(([c, d]) => V.salvarMateriais(V.projeto(c).p, { previsao: d }), [P, d]);
    /* materiais: informada, mudada e mudada de novo no mesmo dia = um aviso, com a data atual */
    await mat(d5);
    assert.equal((await eventos(t, P)).length, 1);
    await mat(d6); await mat(d7);
    assert.deepEqual(await resumo(t, P), [["prazo", `Previsão de entrega dos materiais mudou para ${await data(t, d7)}`]]);
    assert.equal((await histAviso(t, P)).length, 4, "contrato + três textos da previsão no histórico");
    /* instalação: agendar e reagendar duas vezes = um aviso */
    await t.ir(`projeto.html?id=${P}`);
    for (const d of [d5, d6, d7]) {
      await abreAgendar(t); await t.page.locator(".modal [name=d]").fill(d); await confirmaModal(t);
      await t.page.waitForFunction(([c, d]) => V.projeto(c).p.agendado === d, [P, d]);
    }
    assert.deepEqual((await resumo(t, P)).slice(1), [["prazo", `Instalação reagendada para ${await data(t, d7)}`]]);
    /* reunião de entrega: marcada e reagendada = um aviso */
    const ag = await t.page.evaluate(c => V.agendarEntrega(V.projeto(c).p, { at: V.off(2) + "T10:00", team: ["Andrey"], cliPart: "" }), P);
    assert.deepEqual(ag, { ok: true });
    for (const n of [3, 4]) assert.deepEqual(await t.page.evaluate(([c, n, k]) => { const p = V.projeto(c).p, m = V.db.meetings.find(x => x.projeto === c && x.kind === k); return V.reagendarEntrega(p, m.id, { at: V.off(n) + "T10:00" }); }, [P, n, KIND]), { ok: true });
    let ev = await eventos(t, P);
    assert.equal(ev.length, 3);
    assert.match(ev[2].texto, /^Reunião de entrega reagendada para /);
    assert.ok(ev[2].texto.includes((await off(t, 4)).slice(8, 10) + "/"), ev[2].texto);
    /* prazo de etapa: um por etapa */
    const et = (i, n) => t.page.evaluate(([c, i, n]) => { const p = V.projeto(c).p, e = p.etapas[i]; return V.editarEtapa(p, i, { resp: e.resp || p.resp, prazo: V.off(n) }); }, [P, i, n]);
    await et(3, 10); await et(4, 11); await et(3, 12); await et(3, 13);
    ev = await eventos(t, P);
    assert.equal(ev.length, 5);
    const nomes = await t.page.evaluate(c => V.projeto(c).p.etapas.map(e => e.nome), P);
    assert.deepEqual(ev.slice(3).map(e => e.texto), [
      `Prazo da etapa ${nomes[4]} mudou: novo prazo ${await data(t, await off(t, 11))}`,
      `Prazo da etapa ${nomes[3]} mudou: novo prazo ${await data(t, await off(t, 13))}`,
    ]);
    /* texto igual não duplica nem vai ao histórico */
    const h = (await histAviso(t, P)).length, antes = await eventos(t, P);
    assert.deepEqual(await t.page.evaluate(([c, tx]) => V.sinalizarContato(V.projeto(c).p, "prazo", tx, "materiais"), [P, antes[0].texto]), { ok: true });
    assert.deepEqual(await eventos(t, P), antes);
    assert.equal((await histAviso(t, P)).length, h);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("33.03 item 2: a janela do contato percebe a troca do texto de um aviso e recusa", async () => {
  const t = await abrir(`projeto.html?id=${P}`, { usuario: "andrey" });
  try {
    const mat = n => t.page.evaluate(([c, n]) => V.salvarMateriais(V.projeto(c).p, { previsao: V.off(n) }), [P, n]);
    await mat(5); await mat(6);
    await t.ir(`projeto.html?id=${P}`);
    await t.page.locator("#p-avisar button:has-text('Registrar contato')").click();
    await t.page.locator(".modal textarea[name=text]").fill("Conversei com o cliente (exemplo).");
    await mat(8); /* "outra aba", no mesmo minuto */
    const n0 = await t.page.evaluate(() => V.db.interactions.length);
    await t.page.locator(".modal button:has-text('Registrar')").click();
    assert.match(await toastTxt(t), /Feche e abra de novo/);
    assert.equal(await t.page.evaluate(() => V.db.interactions.length), n0);
    assert.equal((await eventos(t, P)).length, 1);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("33.04 item 3: tela parada não regrava o contrato nem a etapa que a outra aba marcou, e a situação mudada recusa", async () => {
  const t = await abrir(`projeto.html?id=${P}`, { usuario: "joao" });
  try {
    await t.page.locator("#nova-at-1").fill("texto digitado e não salvo");
    const o = await outraAba(t, `projeto.html?id=${P}`, "andrey");
    await o.evaluate(c => { const p = V.projeto(c).p; V.marcarEtapa(p, 0, true); V.marcarEtapa(p, 3, true); }, P);
    await t.page.waitForFunction(c => V.projeto(c).p.etapas[3].ok, P);
    let antes = await estado(t, P);
    assert.equal(await t.page.locator("#contrato").count(), 1, "a tela continua parada");
    await t.page.locator("#contrato").click();
    assert.match(await toastTxt(t), /outra janela/);
    assert.deepEqual(await estado(t, P), antes);
    assert.equal(antes.etapas[0].por, "Andrey");
    /* caixa de etapa (a tela redesenhou depois da recusa: deixa parada de novo) */
    await t.page.locator("#nova-at-1").fill("outro texto não salvo");
    await o.evaluate(c => V.marcarEtapa(V.projeto(c).p, 4, true), P);
    await t.page.waitForFunction(c => V.projeto(c).p.etapas[4].ok, P);
    antes = await estado(t, P);
    await t.page.locator(`#p-etapas [data-et="4"]`).click();
    assert.match(await toastTxt(t), /outra janela/);
    assert.deepEqual(await estado(t, P), antes);
    assert.equal(antes.etapas[4].por, "Andrey");
    /* select de situação */
    await t.page.locator("#nova-at-1").fill("mais um texto");
    await o.evaluate(c => V.setSituacao(V.projeto(c).p, "Em andamento"), P);
    await t.page.waitForFunction(c => V.projeto(c).p.sit === "Em andamento", P);
    antes = await estado(t, P);
    await t.page.selectOption("#sit", "Aguardando agendamento");
    assert.match(await toastTxt(t), /outra janela/);
    assert.deepEqual(await estado(t, P), antes);
    assert.equal(await t.page.locator("#sit").inputValue(), "Em andamento");
    /* marcar o que já está marcado não regrava nada */
    const h = (await estado(t, P));
    await t.page.evaluate(c => V.marcarEtapa(V.projeto(c).p, 0, true), P);
    assert.deepEqual(await estado(t, P), h);
    await o.close();
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("33.05 item 3: caixas de atividade e de conferência numa tela parada não regravam data nem autor", async () => {
  const t = await abrir(`projeto.html?id=${P}`, { usuario: "joao" });
  try {
    await t.page.evaluate(c => { const p = V.projeto(c).p; V.addAtividade(p, 1, "Atividade Exemplo"); V.addAtividade(p, 5, "Conferência Exemplo"); }, P);
    await t.ir(`projeto.html?id=${P}`);
    const o = await outraAba(t, `projeto.html?id=${P}`, "andrey");
    const idx = await t.page.evaluate(c => [1, 5].map(i => [i, V.projeto(c).p.etapas[i].ativ.length - 1]), P);
    for (const [i, j] of idx) {
      await t.page.locator("#nova-at-1").fill("texto não salvo"); /* tela parada antes de cada clique */
      await o.evaluate(([c, i, j]) => V.marcarAtividade(V.projeto(c).p, i, j, true), [P, i, j]);
      await t.page.waitForFunction(([c, i, j]) => V.projeto(c).p.etapas[i].ativ[j].ok, [P, i, j]);
      const antes = await estado(t, P), caixa = t.page.locator(`[data-ativ="${i}:${j}"]`);
      assert.equal(await caixa.isChecked(), false, "a tela continua parada");
      await caixa.click();
      assert.deepEqual(await estado(t, P), antes);
      assert.equal(antes.etapas[i].ativ[j].por, "Andrey");
    }
    await o.close();
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

/* grava na outra aba enquanto o confirm() desta está aberto, depois dá OK */
function okDepois(t, gravar) {
  return new Promise((ok, falha) => t.page.once("dialog", async d => {
    try { await gravar(); await d.accept(); ok(d.message()); } catch (e) { await d.dismiss(); falha(e); }
  }));
}
/* o que ficou gravado, lido do armazenamento pela outra aba */
const gravado = (o, code) => o.evaluate(([c]) => { const k = Object.keys(localStorage).find(k => { try { return !!JSON.parse(localStorage.getItem(k)).locais; } catch (e) { return false; } }); const db = JSON.parse(localStorage.getItem(k)); const p = db.locais.flatMap(o => o.projetos).find(p => p.code === c); return { sit: p.sit, obs: (p.obs || []).map(x => x.texto), tarefas: db.tasks.filter(x => x.ref && x.ref.id === c).map(x => x.t), etapas: p.etapas.map(e => !!e.ok) }; }, [code]);
const observar = (o, code, texto) => o.evaluate(([c, x]) => { const p = V.projeto(c).p; p.obs = (p.obs || []).concat({ id: "obs-" + x, em: V.now(), por: "Jessica", texto: x, arq: null }); V.save(); }, [code, texto]);

test("33.06 item 4: confirm de concluir: o que a outra aba gravou durante o aviso sobrevive", async () => {
  const t = await abrir(`projeto.html?id=${P1}`, { usuario: "andrey" });
  try {
    await t.page.evaluate(c => {
      const p = V.projeto(c).p; p.etapas.forEach((e, i) => { if (!V.etapaFechada(e)) V.marcarEtapa(p, i, true); });
      V.criarTarefa({ t: "Mandar o certificado (Exemplo)", resp: "Jessica", due: V.off(3), ref: { tipo: "projeto", id: c } });
    }, P1);
    await t.ir(`projeto.html?id=${P1}`);
    const o = await outraAba(t, `projeto.html?id=${P1}`, "jessica");
    /* 1) pendências mudam durante o aviso: recusa e a tarefa nova fica */
    let dlg = okDepois(t, () => o.evaluate(c => V.criarTarefa({ t: "Tarefa da outra aba (Exemplo)", resp: "Jessica", due: V.off(3), ref: { tipo: "projeto", id: c } }), P1));
    await t.page.locator("#concluir").click(); await dlg;
    await t.page.locator(".toast").first().waitFor();
    assert.match(await toastTxt(t), /outra janela/);
    let g = await gravado(o, P1);
    assert.ok(g.tarefas.includes("Tarefa da outra aba (Exemplo)"));
    assert.notEqual(g.sit, "Concluída");
    /* 2) gravação que não mexe nas pendências: conclui e não apaga */
    dlg = okDepois(t, () => observar(o, P1, "Observação da outra aba (Exemplo)"));
    await t.page.locator("#concluir").click(); await dlg;
    await t.page.waitForFunction(c => V.projeto(c).p.sit === "Concluída", P1);
    g = await gravado(o, P1);
    assert.equal(g.sit, "Concluída");
    assert.deepEqual(g.obs, ["Observação da outra aba (Exemplo)"]);
    assert.ok(g.tarefas.includes("Tarefa da outra aba (Exemplo)"));
    await o.close();
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("33.07 item 4: confirm de atividades abertas: o que a outra aba gravou sobrevive", async () => {
  const t = await abrir(`projeto.html?id=${P}`, { usuario: "andrey" });
  try {
    await t.page.evaluate(c => V.addAtividade(V.projeto(c).p, 1, "Atividade aberta (Exemplo)"), P);
    await t.ir(`projeto.html?id=${P}`);
    const o = await outraAba(t, `projeto.html?id=${P}`, "jessica");
    const dlg = okDepois(t, () => observar(o, P, "Observação da outra aba (Exemplo)"));
    await t.page.locator(`#p-etapas [data-et="1"]`).click(); await dlg;
    await t.page.waitForFunction(c => V.projeto(c).p.etapas[1].ok, P);
    const g = await gravado(o, P);
    assert.equal(g.etapas[1], true);
    assert.deepEqual(g.obs, ["Observação da outra aba (Exemplo)"]);
    await o.close();
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("33.08 item 5: mudar 'Agendado para' em Editar projeto avisa; sem contrato é recusado; concluído não avisa", async () => {
  const t = await abrir(`projeto.html?id=${P}`, { usuario: "andrey" });
  try {
    const editar = async d => { await t.page.locator("#ed").click(); await t.page.locator(".modal [name=agendado]").fill(d); await t.page.locator(".modal button:has-text('Salvar')").click(); };
    const d5 = await off(t, 5), d6 = await off(t, 6);
    let antes = await estado(t, P);
    await editar(d5);
    assert.match(await toastTxt(t), /contrato/i);
    assert.deepEqual(await estado(t, P), antes);
    await t.page.locator(".modal [data-x]").click();
    await assinar(t, P); await limpar(t, P);
    await t.ir(`projeto.html?id=${P}`);
    await editar(d5);
    assert.deepEqual(await resumo(t, P), [["agendamento", `Instalação agendada para ${await data(t, d5)}`]]);
    await editar(d6);
    assert.deepEqual(await resumo(t, P), [["prazo", `Instalação reagendada para ${await data(t, d6)}`]]);
    await limpar(t, P);
    await editar(d6);
    assert.deepEqual(await resumo(t, P), [], "mesma data: nada avisa");
    await t.page.evaluate(c => V.setSituacao(V.projeto(c).p, "Concluída"), P);
    await t.ir(`projeto.html?id=${P}`);
    await editar(d5);
    assert.equal((await estado(t, P)).agendado, d5);
    assert.deepEqual(await resumo(t, P), []);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("33.09 item 6: quem só tem uma etapa aberta não é desativado sem escolher quem assume", async () => {
  const t = await abrir("equipe.html", { usuario: "andrey" });
  try {
    const r = await t.page.evaluate(c => {
      const n = V.salvarConta(null, { nome: "Fulano Exemplo", usuario: "fulano" }); if (!n.ok) return n;
      const p = V.projeto(c).p; p.etapas[3].resp = "Fulano Exemplo";
      V.save();
      return { sem: V.mudarAcesso("fulano", false), resumo: V.resumoAberto(V.emAberto("Fulano Exemplo")), resp: p.etapas[3].resp };
    }, P);
    assert.equal(r.resp, "Fulano Exemplo");
    assert.equal(r.sem.ok, false);
    assert.equal(r.resumo, "1 etapa");
    const c = await t.page.evaluate(c => { const x = V.mudarAcesso("fulano", false, "joao"); return { x, resp: V.projeto(c).p.etapas[3].resp, h: V.db.hist.filter(h => h.ref === c && /\(responsável\)/.test(h.label) && h.from === "Fulano Exemplo").length }; }, P);
    assert.deepEqual(c, { x: { ok: true, n: 1, assumiu: "João" }, resp: "João", h: 1 });
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("33.10 item 7: reunião de entrega marcada para depois de hoje não pode ser registrada como realizada", async () => {
  const t = await abrir(`projeto.html?id=${P}`, { usuario: "andrey" });
  try {
    const r = await t.page.evaluate(([c, k]) => {
      const p = V.projeto(c).p; V.agendarEntrega(p, { at: V.off(1) + "T00:00", team: ["Andrey"], cliPart: "" });
      const m = V.db.meetings.find(x => x.projeto === c && x.kind === k), d = { notes: "Conferido (exemplo)", satisfacao: "Satisfeito" };
      const h = V.db.hist.length, futuro = V.realizarEntrega(p, m.id, d), gravou = [V.db.hist.length - h, m.satisfacao, p.etapas[6].ok];
      V.reagendarEntrega(p, m.id, { at: V.off(0) + "T23:59" });
      return { futuro, gravou, hoje: V.realizarEntrega(p, m.id, d) };
    }, [P, KIND]);
    assert.equal(r.futuro.ok, false);
    assert.match(r.futuro.erro, /reagende/i);
    assert.deepEqual(r.gravou, [0, null, false]);
    assert.deepEqual(r.hoje, { ok: true });
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("33.11 item 8: a meta de reuniões de pós-venda só conta a reunião de entrega registrada", async () => {
  const t = await abrir(`projeto.html?id=${P}`, { usuario: "andrey" });
  try {
    await t.ir("metas.html");
    const r = await t.page.evaluate(([c, k]) => {
      const n = () => V.metaProgresso({ ind: "pvReunioes", quem: "empresa", per: V.perOf("mes"), alvo: 1, setor: "", origem: "" }).feito;
      const a = n();
      V.db.meetings.push({ id: 9901, area: "posvenda", clientId: 1, code: "T33/1", at: V.off(0) + "T00:00", kind: k, team: ["Andrey"], cliPart: "", notes: "", by: "Andrey", arq: null, projeto: c, satisfacao: null });
      const marcada = n() - a, m = V.db.meetings.find(x => x.id === 9901);
      m.notes = "Conferido (exemplo)"; m.satisfacao = "Satisfeito";
      const feita = n() - a;
      V.db.meetings.push({ id: 9902, area: "posvenda", clientId: 1, code: "T33/2", at: V.off(0) + "T00:00", kind: "Pós-venda", team: ["Andrey"], cliPart: "", notes: "", by: "Andrey", arq: null });
      return [marcada, feita, n() - a];
    }, [P, KIND]);
    assert.deepEqual(r, [0, 1, 2]);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("33.12 item 9: projeto concluído não deixa desmarcar etapa nem desfazer 'Não se aplica'", async () => {
  const t = await abrir(`projeto.html?id=${P1}`, { usuario: "andrey" });
  try {
    await t.page.evaluate(c => {
      const p = V.projeto(c).p; p.etapas.forEach((e, i) => { if (!V.etapaFechada(e) && i !== 2) V.marcarEtapa(p, i, true); });
      if (p.etapas[2].ok) { p.etapas[2].ok = false; p.etapas[2].em = null; }
      V.naoSeAplica(p, 2, "Não vale para este projeto (exemplo)"); V.setSituacao(p, "Concluída");
    }, P1);
    await t.ir(`projeto.html?id=${P1}`);
    const antes = await estado(t, P1);
    await t.page.locator(`#p-etapas [data-et="4"]`).click();
    assert.match(await toastTxt(t), /mude a Situação antes de reabrir uma etapa/i);
    assert.deepEqual(await estado(t, P1), antes);
    assert.equal(await t.page.locator(`#p-etapas [data-et="4"]`).isChecked(), true);
    await t.page.locator(`#p-etapas [data-nadesf="2"]`).click();
    assert.match(await toastTxt(t), /mude a Situação antes de reabrir uma etapa/i);
    assert.deepEqual(await estado(t, P1), antes);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("33.13 item 10: dado desfeito troca o texto do aviso pendente ou remove o aviso; sem pendência nada é criado", async () => {
  const t = await abrir(`projeto.html?id=${P}`, { usuario: "andrey" });
  try {
    await assinar(t, P); await limpar(t, P);
    const mat = d => t.page.evaluate(([c, d]) => V.salvarMateriais(V.projeto(c).p, { previsao: d }), [P, d]);
    const sit = s => t.page.evaluate(([c, s]) => V.setSituacao(V.projeto(c).p, s, s === "Agendada" ? { agendado: V.off(4) } : undefined), [P, s]);
    /* sem pendência: nada é criado */
    await mat(await off(t, 5)); await sit("Agendada"); await limpar(t, P);
    await mat(""); await sit("Aguardando agendamento");
    assert.deepEqual(await resumo(t, P), []);
    /* previsão apagada com aviso pendente */
    await mat(await off(t, 5)); await mat("");
    let r = await resumo(t, P);
    assert.equal(r.length, 1);
    assert.match(r[0][1], /previsão retirada, sem data por enquanto/i);
    /* volta para Aguardando agendamento com aviso de instalação pendente */
    await limpar(t, P);
    await t.ir(`projeto.html?id=${P}`);
    await abreAgendar(t); await confirmaModal(t);
    await t.page.selectOption("#sit", "Aguardando agendamento");
    r = await resumo(t, P);
    assert.equal(r.length, 1);
    assert.match(r[0][1], /instalação desmarcada, sem data por enquanto/i);
    assert.ok((await histAviso(t, P)).some(h => /instalação desmarcada/i.test(h)));
    /* desmarcar a instalação e o contrato remove o aviso; o histórico fica */
    await limpar(t, P);
    await t.page.evaluate(c => { const p = V.projeto(c).p; V.marcarEtapa(p, 0, false); V.marcarEtapa(p, 0, true); V.marcarEtapa(p, 4, true); }, P);
    assert.deepEqual((await resumo(t, P)).map(x => x[0]), ["contrato", "instalacao"]);
    const h = (await histAviso(t, P)).length;
    await t.page.evaluate(c => V.marcarEtapa(V.projeto(c).p, 4, false), P);
    assert.deepEqual((await resumo(t, P)).map(x => x[0]), ["contrato"]);
    await t.page.evaluate(c => V.marcarEtapa(V.projeto(c).p, 0, false), P);
    assert.equal(await t.page.evaluate(c => V.projeto(c).p.avisar, P), null);
    assert.ok((await histAviso(t, P)).length >= h);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("33.14 item 11: link longo do contrato não faz a aba Evolução rolar de lado a 1280 px", async () => {
  const t = await abrir(`projeto.html?id=${P}`, { usuario: "joao" });
  try {
    const local = await t.page.evaluate(c => { const x = V.projeto(c); V.salvarContrato(x.p, { link: "https://drive.example.com/" + "a".repeat(400) }); return x.o.id; }, P);
    for (const u of [`projeto.html?id=${P}&tab=hist`, "cliente.html?id=1&tab=hist", `local.html?id=${local}`]) {
      await t.ir(u);
      const aba = t.page.locator("[data-tab=hist]");
      if (await aba.count()) await aba.click();
      assert.ok(await t.page.locator("td", { hasText: "aaaaaaaaaa" }).count() > 0, `${u}: o link está no histórico`);
      const l = await larg(t);
      assert.ok(l[0] <= l[1], `${u} rola de lado: ${l}`);
    }
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("33.15 item 12: aviso do cliente separado do cartão de cima e nome longo sem espaço não rola Reuniões a 375 px", async () => {
  const t = await abrir("cliente.html?id=1", { usuario: "joao", largura: 375 });
  try {
    await t.page.evaluate(c => {
      V.sinalizarContato(V.projeto(c).p, "venda", "Venda fechada: teste");
      V.db.meetings.push({ id: 9903, area: "posvenda", clientId: 1, code: "CLI-058/M9", at: V.off(0) + "T08:00", kind: "Pós-venda", team: ["João"], cliPart: "Exemplo" + "a".repeat(110), notes: "", by: "João", arq: null }); V.save();
    }, P);
    await t.ir("cliente.html?id=1");
    const a = await t.page.locator("#c-resumo").boundingBox(), b = await t.page.locator("#c-avisar").boundingBox();
    assert.ok(b.y - (a.y + a.height) >= 8, `espaço entre os cartões: ${b.y - (a.y + a.height)}`);
    await t.ir("cliente.html?id=1&tab=reunioes");
    assert.ok(await t.page.locator(".mtg", { hasText: "Exemploaaaa" }).isVisible());
    const l = await larg(t);
    assert.ok(l[0] <= l[1], `Reuniões rola de lado: ${l}`);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("33.16 a etiqueta de Materiais não passa da borda do cartão do projeto a 1280 px", async () => {
  const t = await abrir("projeto.html?id=OBR-098-PRO-02", { usuario: "andrey", largura: 1280 });
  try {
    const cartao = await t.page.locator("#p-resumo").boundingBox(), tag = await t.page.locator("#p-mat-sit .tag").first().boundingBox();
    assert.ok(tag.x + tag.width <= cartao.x + cartao.width, `a etiqueta vai até ${tag.x + tag.width}; o cartão acaba em ${cartao.x + cartao.width}`);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});
