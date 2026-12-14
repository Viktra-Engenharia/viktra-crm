import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { abrir } from "./helpers.mjs";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "mockup");
const fonte = a => fs.readFileSync(path.join(RAIZ, a), "utf8");
const lim = s => String(s).replace(/\s+/g, " ").trim();
const P1 = "OBR-098-PRO-02"; /* solar comercial do Condomínio Exemplo (cliente 2): ORC-215 com saldo e parcela 2 vencida; responsável Andrey */
const P2 = "OBR-103-PRO-02"; /* boiler da Maria Exemplo (cliente 1): em andamento, sem orçamento (sem saldo) */
const E_TESTE = 5, E_ENTREGA = 6;
const KIND = "Reunião de entrega";
const confirma = t => t.page.locator(".modal .foot .btn:not(.ghost)").click();
const toastTxt = t => t.page.locator(".toast").last().textContent().then(lim);
const off = (t, n) => t.page.evaluate(n => V.off(n), n);
const estado = (t, code = P1) => t.page.evaluate(c => { const p = V.projeto(c).p; return JSON.parse(JSON.stringify({ sit: p.sit, concluido: p.concluido, etapas: p.etapas, hist: V.db.hist.length, meetings: V.db.meetings.length })); }, code);
const entregas = (t, code = P1) => t.page.evaluate(([c, k]) => JSON.parse(JSON.stringify(V.db.meetings.filter(m => m.projeto === c && m.kind === k))), [code, KIND]);
/* marca as etapas como feitas (menos as de "exceto") */
const fechar = (t, code, exceto = []) => t.page.evaluate(([c, ex]) => { const p = V.projeto(c).p; p.etapas.forEach((e, i) => { if (!ex.includes(i) && !V.etapaFechada(e)) V.marcarEtapa(p, i, true); }); }, [code, exceto]);
const agendar = (t, code = P1, d = {}) => t.page.evaluate(([c, d]) => V.agendarEntrega(V.projeto(c).p, Object.assign({ at: V.off(0) + "T10:00", team: [V.actor()], cliPart: "Síndico Exemplo" }, d)), [code, d]);
const realizar = (t, id, d, code = P1) => t.page.evaluate(([c, id, d]) => V.realizarEntrega(V.projeto(c).p, id, d), [code, id, d]);
const tarefa = (t, texto, code = P1) => t.page.evaluate(([c, x]) => V.criarTarefa({ t: x, resp: "Jessica", due: V.off(3), ref: { tipo: "projeto", id: c } }), [code, texto]);
const larg = t => t.page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
const OK = { ok: true };
const SALDO = t => t.page.evaluate(() => V.money2(V.pgto(V.deal("ORC-215")).saldo));
/* projeto pronto para concluir: todas as etapas feitas, reunião de entrega realizada, uma tarefa aberta */
async function pronto(t, comTarefa = true) {
  await fechar(t, P1, [E_ENTREGA]);
  assert.deepEqual(await agendar(t), OK);
  const id = (await entregas(t))[0].id;
  assert.deepEqual(await realizar(t, id, { notes: "Tudo conferido com o síndico (exemplo)", satisfacao: "Satisfeito" }), OK);
  if (comTarefa) assert.equal((await tarefa(t, "Mandar o certificado (Exemplo)")).ok, true);
  return id;
}

test("31.01 03.04.1 itens de conferência: grupo próprio, marcar e desmarcar mostram quem e quando, incluir e retirar pela tela", async () => {
  const t = await abrir(`projeto.html?id=${P2}`, { usuario: "andrey" });
  try {
    const hoje = await t.page.evaluate(() => V.fmtDate(V.off(0)));
    const grupo = t.page.locator(`#p-etapas .et[data-i="${E_TESTE}"] #p-conf`);
    assert.equal(await t.page.locator("#p-conf").count(), 1, "só a etapa Testes e conferência tem o grupo");
    assert.match(lim(await grupo.locator("h3, b").first().textContent()), /Itens de conferência/);
    const nomes = await t.page.evaluate(() => V.projeto("OBR-103-PRO-02").p.etapas[5].ativ.filter(a => a.conf).map(a => a.nome));
    assert.ok(nomes.length >= 4);
    assert.equal(await grupo.locator(".atv").count(), nomes.length);
    for (const n of nomes) assert.match(lim(await grupo.locator(".atv", { hasText: n }).textContent()), /pendente/);
    /* marcar mostra quem e quando */
    const linha = n => grupo.locator(".atv", { hasText: n });
    await linha(nomes[0]).locator("input[type=checkbox]").check();
    await grupo.locator(".atv", { hasText: `feito por Andrey em ${hoje}` }).waitFor();
    assert.match(lim(await linha(nomes[0]).textContent()), new RegExp(`feito por Andrey em ${hoje}`));
    assert.match(lim(await linha(nomes[1]).textContent()), /pendente/);
    let a = await t.page.evaluate(() => V.projeto("OBR-103-PRO-02").p.etapas[5].ativ[0]);
    assert.deepEqual([a.ok, a.por, a.em, a.conf], [true, "Andrey", await off(t, 0), true]);
    /* desmarcar volta a pendente */
    await linha(nomes[0]).locator("input[type=checkbox]").uncheck();
    await grupo.locator(".atv", { hasText: /feito por/ }).waitFor({ state: "detached" });
    assert.match(lim(await linha(nomes[0]).textContent()), /pendente/);
    a = await t.page.evaluate(() => V.projeto("OBR-103-PRO-02").p.etapas[5].ativ[0]);
    assert.deepEqual([a.ok, a.por, a.em], [false, null, null]);
    /* incluir item novo: entra no grupo como conferência */
    await t.page.locator(`#nova-at-${E_TESTE}`).fill("Foto do boiler instalado (Exemplo)");
    await t.page.locator(`[data-addat="${E_TESTE}"]`).click();
    await linha("Foto do boiler instalado (Exemplo)").waitFor();
    assert.equal(await grupo.locator(".atv").count(), nomes.length + 1);
    const novo = await t.page.evaluate(() => V.projeto("OBR-103-PRO-02").p.etapas[5].ativ.at(-1));
    assert.deepEqual([novo.nome, novo.conf, novo.ok], ["Foto do boiler instalado (Exemplo)", true, false]);
    /* em outra etapa a atividade continua comum (sem conf) */
    const r = await t.page.evaluate(() => { const p = V.projeto("OBR-103-PRO-02").p; const x = V.addAtividade(p, 1, "Medir o telhado (Exemplo)"); return [x, p.etapas[1].ativ.at(-1).conf || false]; });
    assert.deepEqual(r, [OK, false]);
    /* retirar: some do grupo e fica no histórico */
    await linha("Foto do boiler instalado (Exemplo)").locator("[data-ret]").click();
    await linha("Foto do boiler instalado (Exemplo)").waitFor({ state: "detached" });
    assert.equal(await grupo.locator(".atv").count(), nomes.length);
    const ret = await t.page.evaluate(() => V.projeto("OBR-103-PRO-02").p.etapas[5].ativ.at(-1));
    assert.ok(ret.arq && ret.arq.por === "Andrey" && ret.conf === true);
    assert.ok(await t.page.evaluate(() => V.db.hist.some(h => h.ref === "OBR-103-PRO-02" && /Foto do boiler instalado/.test(h.to))));
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("31.02 03.04.2 agendar a reunião de entrega pelo projeto: campos, uma só ativa, reagendar, aviso e fora do formulário geral", async () => {
  const t = await abrir(`projeto.html?id=${P1}`, { usuario: "andrey" });
  try {
    assert.equal(await t.page.evaluate(() => V.MEETING_KINDS.at(-1)), KIND);
    assert.match(lim(await t.page.locator(`#p-etapas .et[data-i="${E_ENTREGA}"] #p-entrega`).textContent()), /ainda não marcada/i);
    const quando = (await off(t, 5)) + "T14:30";
    await t.page.locator("#ent-ag").click();
    await t.page.locator(".modal [name=at]").fill(quando);
    await t.page.locator(".modal [name=cliPart]").fill("Síndico Exemplo");
    assert.ok(await t.page.locator(".modal [name=team][value=Andrey]").isChecked(), "quem agenda já vem marcado");
    await t.page.locator(".modal [name=team][value=Jessica]").check();
    await confirma(t);
    await t.page.locator("#p-entrega .mtg-entrega").waitFor();
    const [m] = await entregas(t);
    const cod = await t.page.evaluate(() => V.code(V.client(2)));
    assert.deepEqual([m.kind, m.projeto, m.satisfacao, m.area, m.clientId, m.at, m.team, m.cliPart, m.notes, m.by, m.arq], [KIND, P1, null, "posvenda", 2, quando, ["Andrey", "Jessica"], "Síndico Exemplo", "", "Andrey", null]);
    assert.match(m.code, new RegExp("^" + cod + "/M\\d+$"));
    assert.ok(Number.isInteger(m.id));
    const dd = quando.slice(8, 10) + "/" + quando.slice(5, 7);
    const ev = await t.page.evaluate(c => V.projeto(c).p.avisar.eventos.filter(e => e.tipo === "reuniao").map(e => e.texto), P1);
    assert.deepEqual(ev, [`Reunião de entrega marcada para ${dd} às 14:30`]);
    assert.match(lim(await t.page.locator("#p-entrega").textContent()), /marcada para/i);
    assert.equal(await t.page.locator("#ent-ag").count(), 0, "com uma reunião ativa não há como agendar outra");
    /* só uma ativa: a regra recusa */
    const outra = await agendar(t);
    assert.equal(outra.ok, false); assert.match(outra.erro, /já tem uma reunião de entrega|reagende/i);
    assert.equal((await entregas(t)).length, 1);
    /* reagendar pela tela registra o histórico */
    const novo = (await off(t, 6)) + "T09:15";
    await t.page.locator("#ent-re").click();
    await t.page.locator(".modal [name=at]").fill(novo);
    await confirma(t);
    await t.page.waitForFunction(([c, n]) => V.db.meetings.some(m => m.projeto === c && m.at === n), [P1, novo]);
    assert.equal((await entregas(t)).length, 1);
    assert.ok(await t.page.evaluate(c => V.db.hist.some(h => h.ref === c && /Reunião de entrega/.test(h.label) && /reagendada/.test(h.to + h.label)), P1));
    /* o tipo não aparece no formulário geral do cliente, mas a reunião aparece na lista */
    await t.ir("cliente.html?id=2&tab=reunioes");
    assert.ok((await t.page.locator(".mtg", { hasText: m.code }).count()) === 1);
    assert.match(lim(await t.page.locator(".mtg", { hasText: m.code }).textContent()), /Reunião de entrega/);
    await t.page.locator("#nm").click();
    const kinds = await t.page.locator(".modal select[name=kind] option").allTextContents();
    assert.ok(kinds.includes("Visita técnica") && kinds.includes("Pós-venda"));
    assert.ok(!kinds.includes(KIND), "Reunião de entrega não pode ser escolhida no formulário geral");
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("31.03 03.04.2 agendar e reagendar: data, equipe, projeto arquivado e usuário sem login são recusados sem gravar", async () => {
  const t = await abrir(`projeto.html?id=${P1}`, { usuario: "andrey" });
  try {
    const antes = await estado(t);
    const casos = [
      [{ at: "" }, /data e a hora/i], [{ at: "2026-13-40T10:00" }, /data e a hora/i], [{ at: "2026-12-20" }, /data e a hora/i], [{ at: "2026-12-20T25:00" }, /data e a hora/i],
      [{ team: [] }, /pelo menos uma pessoa/i], [{ team: ["Fulano Inexistente"] }, /pessoa(s)? ativa/i], [{ team: "Andrey" }, /pelo menos uma pessoa/i],
    ];
    for (const [d, re] of casos) { const r = await agendar(t, P1, d); assert.equal(r.ok, false, JSON.stringify(d)); assert.match(r.erro, re, JSON.stringify(d)); }
    assert.deepEqual(await entregas(t), []);
    assert.deepEqual((await estado(t)).hist, antes.hist);
    /* reagendar sem reunião e com reunião inexistente */
    const re = await t.page.evaluate(c => V.reagendarEntrega(V.projeto(c).p, 999, { at: V.off(3) + "T10:00" }), P1);
    assert.equal(re.ok, false); assert.match(re.erro, /não encontrada/i);
    assert.deepEqual(await agendar(t), OK);
    const id = (await entregas(t))[0].id, h1 = (await estado(t)).hist;
    const r2 = await t.page.evaluate(([c, id]) => [V.reagendarEntrega(V.projeto(c).p, id, { at: "" }), V.reagendarEntrega(V.projeto(c).p, id, { at: "abc" }), V.reagendarEntrega(V.projeto(c).p, id, { at: V.projeto(c).p && V.db.meetings.find(m => m.id === id).at })], [P1, id]);
    for (const r of r2) { assert.equal(r.ok, false); assert.ok(r.erro); }
    assert.equal((await estado(t)).hist, h1);
    /* arquivado e sem login */
    const r3 = await t.page.evaluate(([c, id]) => {
      const p = V.projeto(c).p, out = {}; p.arq = { em: V.off(0), por: "Andrey", mot: "" };
      out.ag = V.agendarEntrega(p, { at: V.off(4) + "T10:00", team: ["Andrey"], cliPart: "" }); out.re = V.reagendarEntrega(p, id, { at: V.off(4) + "T10:00" }); out.real = V.realizarEntrega(p, id, { notes: "x", satisfacao: "Satisfeito" }); out.conc = V.concluirProjeto(p, { confirmar: true });
      p.arq = null;
      Object.keys(sessionStorage).filter(k => k.endsWith("-sessao")).forEach(k => sessionStorage.removeItem(k)); Object.keys(localStorage).filter(k => k.endsWith("-sessao")).forEach(k => localStorage.removeItem(k));
      out.semAg = V.agendarEntrega(p, { at: V.off(4) + "T10:00", team: ["Andrey"], cliPart: "" }); out.semRe = V.reagendarEntrega(p, id, { at: V.off(4) + "T10:00" }); out.semReal = V.realizarEntrega(p, id, { notes: "x", satisfacao: "Satisfeito" }); out.semConc = V.concluirProjeto(p, { confirmar: true });
      /* sem sessão a tela vai para o login: o que ficou gravado é lido aqui mesmo */
      const m = V.db.meetings.find(x => x.id === id);
      out.depois = [m.satisfacao, m.notes, m.at.slice(11), V.db.meetings.filter(x => x.projeto === c).length, p.sit];
      return out;
    }, [P1, id]);
    for (const k of ["ag", "re", "real", "conc"]) { assert.equal(r3[k].ok, false, k); assert.match(r3[k].erro, /arquivado/i, k); }
    for (const k of ["semAg", "semRe", "semReal", "semConc"]) assert.deepEqual([r3[k].ok, r3[k].erro], [false, "Entre de novo para continuar."], k);
    assert.deepEqual(r3.depois, [null, "", "10:00", 1, "Agendada"]);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("31.04 03.04.2 realizar a reunião pela tela: sem anotações ou sem satisfação recusa; com os dois grava, mostra a satisfação e fecha a etapa", async () => {
  const t = await abrir(`projeto.html?id=${P1}`, { usuario: "andrey" });
  try {
    assert.deepEqual(await agendar(t), OK);
    await t.ir(`projeto.html?id=${P1}`);
    const aviso0 = (await estado(t)).etapas[E_ENTREGA];
    assert.equal(aviso0.ok, false);
    await t.page.locator("#ent-real").click();
    assert.deepEqual(await t.page.locator(".modal select[name=satisfacao] option").allTextContents(), ["— escolha —", "Satisfeito", "Satisfeito com ressalvas", "Insatisfeito"]);
    await confirma(t);
    assert.match(await toastTxt(t), /anotações/i);
    await t.page.locator(".modal [name=notes]").fill("   ");
    await t.page.selectOption(".modal select[name=satisfacao]", "Satisfeito");
    await confirma(t);
    assert.match(await toastTxt(t), /anotações/i);
    await t.page.locator(".modal [name=notes]").fill("Cliente aprovou o funcionamento e recebeu o manual (exemplo).");
    await t.page.selectOption(".modal select[name=satisfacao]", "");
    await confirma(t);
    assert.match(await toastTxt(t), /satisfa|Satisfeito/i);
    let [m] = await entregas(t);
    assert.deepEqual([m.notes, m.satisfacao], ["", null]);
    assert.equal((await estado(t)).etapas[E_ENTREGA].ok, false);
    await t.page.selectOption(".modal select[name=satisfacao]", "Satisfeito com ressalvas");
    await confirma(t);
    await t.page.locator(".modal").waitFor({ state: "detached" });
    [m] = await entregas(t);
    assert.deepEqual([m.notes, m.satisfacao], ["Cliente aprovou o funcionamento e recebeu o manual (exemplo).", "Satisfeito com ressalvas"]);
    const e = (await estado(t)).etapas[E_ENTREGA];
    assert.deepEqual([e.ok, e.por, e.em], [true, "Andrey", await off(t, 0)]);
    /* na tela do projeto: satisfação em texto, etapa feita por quem e quando, sem os botões de agendar e registrar */
    const bloco = lim(await t.page.locator("#p-entrega").textContent());
    assert.match(bloco, /Satisfeito com ressalvas/); assert.match(bloco, /Cliente aprovou o funcionamento/);
    assert.equal(await t.page.locator("#ent-real, #ent-re").count(), 0);
    assert.match(lim(await t.page.locator(`#p-etapas .et[data-i="${E_ENTREGA}"]`).textContent()), /Feita em .* por Andrey/);
    /* no cliente */
    await t.ir("cliente.html?id=2&tab=reunioes");
    const cartao = lim(await t.page.locator(".mtg", { hasText: m.code }).textContent());
    assert.match(cartao, /Satisfação do cliente: Satisfeito com ressalvas/); assert.match(cartao, /Cliente aprovou o funcionamento/);
    assert.equal(await t.page.locator(`.mtg [data-e="${m.id}"]`).count(), 0, "a reunião de entrega não é editada pelo formulário geral");
    assert.equal(await t.page.locator(".mtg", { hasText: m.code }).locator(`a[href="projeto.html?id=${P1}"]`).count(), 1);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("31.05 03.04.2 realizarEntrega nas regras: satisfação inválida, etapa Não se aplica, reunião já realizada, outra reunião e visto", async () => {
  const t = await abrir(`projeto.html?id=${P1}`, { usuario: "andrey" });
  try {
    assert.deepEqual(await agendar(t), OK);
    const id = (await entregas(t))[0].id, antes = await estado(t);
    for (const d of [{ notes: "", satisfacao: "Satisfeito" }, { notes: "   \n ", satisfacao: "Satisfeito" }, { notes: "ok", satisfacao: null }, { notes: "ok", satisfacao: "Mais ou menos" }, { notes: "ok" }, {}]) {
      const r = await realizar(t, id, d); assert.equal(r.ok, false, JSON.stringify(d)); assert.ok(r.erro);
    }
    assert.equal((await realizar(t, 999, { notes: "ok", satisfacao: "Satisfeito" })).ok, false);
    assert.equal((await realizar(t, id, { notes: "ok", satisfacao: "Satisfeito" }, "OBR-103-PRO-01")).ok, false, "reunião de outro projeto");
    assert.deepEqual(await estado(t), antes);
    /* visto: outra aba mudou as anotações com a janela aberta */
    const r = await t.page.evaluate(([c, id]) => { const p = V.projeto(c).p, m = V.db.meetings.find(x => x.id === id); m.notes = "Anotação da outra aba"; return V.realizarEntrega(p, id, { notes: "Minha anotação", satisfacao: "Satisfeito", visto: { notes: "", satisfacao: "" } }); }, [P1, id]);
    assert.equal(r.ok, false); assert.match(r.erro, /Feche e abra de novo/);
    let [m] = await entregas(t);
    assert.deepEqual([m.notes, m.satisfacao], ["Anotação da outra aba", null]);
    assert.equal((await estado(t)).etapas[E_ENTREGA].ok, false);
    assert.deepEqual(await realizar(t, id, { notes: "Minha anotação", satisfacao: "Insatisfeito", visto: { notes: "Anotação da outra aba", satisfacao: "" } }), OK);
    [m] = await entregas(t);
    assert.deepEqual([m.notes, m.satisfacao], ["Minha anotação", "Insatisfeito"]);
    assert.equal((await estado(t)).etapas[E_ENTREGA].ok, true);
    /* já realizada: recusa e mostra o que foi registrado */
    const h = (await estado(t)).hist;
    const de = await realizar(t, id, { notes: "Outra", satisfacao: "Satisfeito" });
    assert.equal(de.ok, false); assert.match(de.erro, /já foi realizada/); assert.match(de.erro, /Insatisfeito/); assert.match(de.erro, /Minha anotação/);
    assert.equal((await estado(t)).hist, h);
    /* etapa Não se aplica: só grava a reunião */
    const P3 = "OBR-098-PRO-03";
    assert.deepEqual(await t.page.evaluate(c => V.naoSeAplica(V.projeto(c).p, 6, "O cliente retira o equipamento (exemplo)"), P3), OK);
    assert.deepEqual(await agendar(t, P3), OK);
    const id3 = (await entregas(t, P3))[0].id;
    assert.deepEqual(await realizar(t, id3, { notes: "Retirada combinada", satisfacao: "Satisfeito" }, P3), OK);
    const p3 = await estado(t, P3);
    assert.deepEqual([!!p3.etapas[6].ok, p3.etapas[6].na.motivo], [false, "O cliente retira o equipamento (exemplo)"]);
    assert.equal((await entregas(t, P3))[0].satisfacao, "Satisfeito");
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("31.06 03.04.3 concluir com etapa em aberto é recusado e lista a etapa; com Não se aplica e motivo passa", async () => {
  const t = await abrir(`projeto.html?id=${P2}`, { usuario: "andrey" });
  try {
    const dlg = []; t.page.on("dialog", d => { dlg.push(d.message()); d.accept(); });
    const antes = await estado(t, P2);
    const pend = await t.page.evaluate(c => V.pendenciasProjeto(V.projeto(c).p), P2);
    assert.deepEqual(pend.avisos, []);
    assert.deepEqual(pend.bloqueios.map(b => b.replace(/ \(.*$/, "")), ["Falta concluir a etapa «Instalação e acabamento»", "Falta concluir a etapa «Testes e conferência»", "Falta concluir a etapa «Entrega ao cliente»"]);
    assert.match(pend.bloqueios[2], /sem reunião de entrega/i);
    const r = await t.page.evaluate(c => V.concluirProjeto(V.projeto(c).p, { confirmar: true }), P2);
    assert.equal(r.ok, false); assert.match(r.erro, /Testes e conferência/); assert.match(r.erro, /Entrega ao cliente/); assert.ok(!r.precisaConfirmar);
    /* pela tela: o seletor de Situação mostra os bloqueios em texto e não conclui */
    await t.page.selectOption("#sit", "Concluída");
    await t.page.locator("#p-bloqueios").waitFor();
    const txt = lim(await t.page.locator("#p-bloqueios").textContent());
    assert.match(txt, /Falta concluir a etapa «Testes e conferência»/); assert.match(txt, /Falta concluir a etapa «Entrega ao cliente»/);
    assert.equal(await t.page.locator("#sit").inputValue(), "Em andamento");
    assert.deepEqual(await estado(t, P2), antes);
    /* reunião marcada e ainda não realizada aparece no bloqueio da entrega */
    await t.page.evaluate(c => V.agendarEntrega(V.projeto(c).p, { at: V.off(2) + "T10:00", team: ["Andrey"], cliPart: "" }), P2);
    assert.match((await t.page.evaluate(c => V.pendenciasProjeto(V.projeto(c).p).bloqueios.at(-1), P2)), /marcada para \d\d\/\d\d às 10:00, ainda não realizada/);
    /* fecha as etapas; a entrega vira "Não se aplica" com motivo, pela tela */
    await fechar(t, P2, [E_ENTREGA]);
    await t.ir(`projeto.html?id=${P2}`);
    await t.page.locator(`[data-na="${E_ENTREGA}"]`).click();
    await t.page.locator(".modal [name=motivo]").fill("O cliente dispensou a reunião (exemplo)");
    await confirma(t);
    await t.page.locator(`[data-nadesf="${E_ENTREGA}"]`).waitFor();
    assert.deepEqual(await t.page.evaluate(c => V.pendenciasProjeto(V.projeto(c).p), P2), { bloqueios: [], avisos: [] });
    await t.page.selectOption("#sit", "Concluída");
    await t.page.waitForFunction(c => V.projeto(c).p.sit === "Concluída", P2);
    const e = await estado(t, P2);
    assert.equal(e.concluido, await off(t, 0));
    assert.deepEqual(dlg, [], "sem pendência aberta não há pergunta");
    assert.ok(await t.page.evaluate(c => V.db.hist.some(h => h.ref === c && h.label === "Situação" && h.to === "Concluída"), P2));
    /* já concluído: a regra recusa */
    const de = await t.page.evaluate(c => V.concluirProjeto(V.projeto(c).p, { confirmar: true }), P2);
    assert.equal(de.ok, false); assert.match(de.erro, /já está concluído/i);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("31.07 03.04.3 tarefa aberta e saldo a receber (Andrey) viram aviso que pede confirmação: recusar não conclui, aceitar conclui", async () => {
  const t = await abrir(`projeto.html?id=${P1}`, { usuario: "andrey" });
  try {
    await pronto(t);
    const saldo = await SALDO(t);
    const pend = await t.page.evaluate(c => V.pendenciasProjeto(V.projeto(c).p), P1);
    assert.deepEqual(pend, { bloqueios: [], avisos: ["Tarefa aberta: Mandar o certificado (Exemplo) (com Jessica)", `Saldo a receber: ${saldo}`] });
    /* a regra: sem confirmar devolve precisaConfirmar e não grava */
    const h0 = (await estado(t)).hist;
    const sem = await t.page.evaluate(c => V.concluirProjeto(V.projeto(c).p, {}), P1);
    assert.deepEqual([sem.ok, sem.precisaConfirmar, sem.avisos], [false, true, pend.avisos]);
    assert.equal((await estado(t)).sit === "Concluída", false); assert.equal((await estado(t)).hist, h0);
    /* a tela: o confirm lista as pendências; recusar não conclui */
    await t.ir(`projeto.html?id=${P1}`);
    const msgs = []; let aceita = false;
    t.page.on("dialog", d => { msgs.push(d.message()); aceita ? d.accept() : d.dismiss(); });
    await t.page.selectOption("#sit", "Concluída");
    await t.page.waitForFunction(() => document.querySelector("#sit").value !== "Concluída");
    assert.equal(msgs.length, 1);
    assert.ok(msgs[0].includes("Mandar o certificado (Exemplo)") && msgs[0].includes(`Saldo a receber: ${saldo}`), msgs[0]);
    assert.notEqual((await estado(t)).sit, "Concluída"); assert.equal((await estado(t)).concluido, null);
    /* aceitar conclui, pelo botão "Marcar projeto como concluído" */
    aceita = true;
    await t.page.locator("#concluir").click();
    await t.page.waitForFunction(c => V.projeto(c).p.sit === "Concluída", P1);
    assert.equal(msgs.length, 2); assert.equal(msgs[1], msgs[0]);
    assert.equal((await estado(t)).concluido, await off(t, 0));
    assert.equal(await t.page.locator("#concluir").count(), 0);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("31.08 03.04.3 João e Vitor: o mesmo projeto com saldo não mostra saldo, valor nem a palavra na tela, no confirm, nas pendências nem no histórico; só a tarefa aparece", async () => {
  for (const usuario of ["joao", "vitor"]) {
    const t = await abrir(`projeto.html?id=${P1}`, { usuario });
    try {
      const nome = await t.page.evaluate(() => V.actor());
      const PROIBIDO = /saldo|R\$|\d\.\d{3},\d\d|receber/i;
      /* nada de saldo calculado para quem não cobra */
      const chamadas = await t.page.evaluate(c => { let n = 0; const a = V.pgto, b = V.aReceber; V.pgto = (...x) => { n++; return a(...x); }; V.aReceber = (...x) => { n++; return b(...x); }; const r = V.pendenciasProjeto(V.projeto(c).p); V.pgto = a; V.aReceber = b; return [n, r]; }, P1);
      assert.equal(chamadas[0], 0, usuario + ": pgto/aReceber não podem ser chamados");
      await tarefa(t, "Mandar o certificado (Exemplo)");
      /* bloqueios na tela, sem saldo */
      await t.page.selectOption("#sit", "Concluída");
      await t.page.locator("#p-bloqueios").waitFor();
      assert.doesNotMatch(lim(await t.page.locator("#p-bloqueios").textContent()), PROIBIDO, usuario);
      await fechar(t, P1, [E_ENTREGA]);
      assert.deepEqual(await agendar(t), OK);
      assert.deepEqual(await realizar(t, (await entregas(t))[0].id, { notes: "Entrega feita (exemplo)", satisfacao: "Satisfeito" }), OK);
      const pend = await t.page.evaluate(c => V.pendenciasProjeto(V.projeto(c).p), P1);
      assert.deepEqual(pend, { bloqueios: [], avisos: ["Tarefa aberta: Mandar o certificado (Exemplo) (com Jessica)"] }, usuario);
      const sem = await t.page.evaluate(c => V.concluirProjeto(V.projeto(c).p, {}), P1);
      assert.equal(sem.precisaConfirmar, true); assert.doesNotMatch(JSON.stringify(sem), PROIBIDO, usuario);
      await t.ir(`projeto.html?id=${P1}`);
      assert.doesNotMatch(await t.page.evaluate(() => { const c = document.body.cloneNode(true); c.querySelectorAll("script").forEach(s => s.remove()); return c.innerHTML; }), /saldo|Saldo a receber|56\.000,00/, usuario + ": tela");
      const msgs = [];
      t.page.on("dialog", d => { msgs.push(d.message()); d.accept(); });
      await t.page.locator("#concluir").click();
      await t.page.waitForFunction(c => V.projeto(c).p.sit === "Concluída", P1);
      assert.equal(msgs.length, 1);
      assert.ok(msgs[0].includes("Mandar o certificado (Exemplo)"), msgs[0]);
      assert.doesNotMatch(msgs[0], PROIBIDO, usuario + ": confirm");
      /* histórico: nada de cobrança, bruto ou na tela */
      const hist = await t.page.evaluate(c => JSON.stringify(V.db.hist.filter(h => h.ref === c && (h.at >= V.off(0)) && !h.restrito)), P1);
      assert.doesNotMatch(hist, /saldo|R\$|receber/i, usuario);
      await t.page.locator('[data-tab="hist"]').click();
      const tela = lim(await t.page.locator("#page").textContent());
      assert.match(tela, /Concluída/); assert.doesNotMatch(tela, /saldo|Saldo a receber/, usuario + ": histórico");
      assert.ok(nome);
      assert.deepEqual(t.erros, []);
    } finally { await t.fechar(); }
  }
});

test("31.09 03.04.4 concluído com parcela vencida: o alerta de parcela vencida segue no Comercial e a cobrança segue na Hoje do pós-venda (Andrey e Jessica)", async () => {
  for (const usuario of ["andrey", "jessica"]) {
    const t = await abrir(`projeto.html?id=${P1}`, { usuario });
    try {
      const reason = () => t.page.evaluate(() => V.alerts("comercial").filter(a => /Parcela \d+ do ORC-215 vencida/.test(a.reason)).map(a => a.reason));
      const antes = await reason();
      assert.equal(antes.length, 1, usuario + ": parcela vencida do ORC-215 antes de concluir");
      await pronto(t, false);
      assert.deepEqual(await t.page.evaluate(c => V.concluirProjeto(V.projeto(c).p, {}), P1).then(r => [r.ok, r.precisaConfirmar]), [false, true], "o saldo pede confirmação");
      assert.deepEqual(await t.page.evaluate(c => V.concluirProjeto(V.projeto(c).p, { confirmar: true }), P1), OK);
      assert.equal((await estado(t)).sit, "Concluída");
      assert.deepEqual(await reason(), antes, usuario + ": o alerta continua");
      assert.match(antes[0], /Parcela 2 do ORC-215 vencida há 8 dias/);
      await t.ir("pv-hoje.html");
      const cob = lim(await t.page.locator("#h-cobrancas").textContent());
      assert.match(cob, /ORC-215/); assert.match(cob, /vencida há 8 dias/); assert.match(cob, /parcela 2/);
      await t.ir("index.html");
      assert.match(lim(await t.page.locator("#w-atencao").textContent()), /Parcela 2 do ORC-215 vencida há 8 dias/);
      assert.deepEqual(t.erros, []);
    } finally { await t.fechar(); }
  }
});

test("31.10 03.04.5 histórico: reunião agendada, reagendada, realizada com satisfação e conclusão aparecem no cliente, na obra e no projeto", async () => {
  const t = await abrir(`projeto.html?id=${P1}`, { usuario: "andrey" });
  try {
    await fechar(t, P1, [E_ENTREGA]);
    assert.deepEqual(await agendar(t), OK);
    const id = (await entregas(t))[0].id;
    assert.deepEqual(await t.page.evaluate(([c, id]) => V.reagendarEntrega(V.projeto(c).p, id, { at: V.off(-1) + "T16:00" }), [P1, id]), OK);
    assert.deepEqual(await realizar(t, id, { notes: "Entrega conferida (exemplo)", satisfacao: "Satisfeito com ressalvas" }), OK);
    assert.deepEqual(await t.page.evaluate(c => V.concluirProjeto(V.projeto(c).p, { confirmar: true }), P1), OK);
    for (const [url, dono] of [[`projeto.html?id=${P1}&tab=hist`, "projeto"], ["local.html?id=EMP-028&tab=hist", "obra"], ["cliente.html?id=2&tab=hist", "cliente"]]) {
      await t.ir(url);
      await t.page.locator("table").first().waitFor();
      const linhas = (await t.page.locator("#page table tr").allTextContents()).map(lim);
      const tem = (...res) => linhas.some(l => res.every(r => r.test(l)));
      assert.ok(tem(new RegExp(P1), /Reunião de entrega/, /\bagendada para/), dono + ": agendada");
      assert.ok(tem(new RegExp(P1), /Reunião de entrega/, /reagendada/), dono + ": reagendada");
      assert.ok(tem(new RegExp(P1), /Reunião de entrega/, /realizada/, /Satisfeito com ressalvas/), dono + ": realizada com satisfação");
      assert.ok(tem(new RegExp(P1), /Situação/, /Concluída/), dono + ": conclusão");
    }
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("31.11 03.04.3 visto: com a janela de conclusão aberta, outra aba muda uma pendência e a regra recusa sem gravar", async () => {
  const t = await abrir(`projeto.html?id=${P1}`, { usuario: "andrey" });
  try {
    await pronto(t);
    const antes = await estado(t);
    const R = await t.page.evaluate(c => {
      const p = V.projeto(c).p, out = {}, pe = V.pendenciasProjeto(p), visto = pe.bloqueios.concat(pe.avisos);
      V.criarTarefa({ t: "Tarefa nova da outra aba", resp: "Jessica", due: V.off(2), ref: { tipo: "projeto", id: c } }); /* outra aba */
      out.recusa = V.concluirProjeto(p, { confirmar: true, visto }); out.sit = p.sit;
      const pe2 = V.pendenciasProjeto(p); out.certo = V.concluirProjeto(p, { confirmar: true, visto: pe2.bloqueios.concat(pe2.avisos) });
      return out;
    }, P1);
    assert.equal(R.recusa.ok, false); assert.match(R.recusa.erro, /Feche e abra de novo/); assert.notEqual(R.sit, "Concluída");
    assert.deepEqual(R.certo, OK);
    /* pela tela: o confirm abre e, enquanto isso, outra aba muda a pendência */
    await t.page.evaluate(c => { const p = V.projeto(c).p; V.setSituacao(p, "Em andamento"); V.db.tasks.forEach(x => { if (x.ref.id === c && x.status !== "concluida") x.status = "concluida"; }); V.criarTarefa({ t: "Pendência da janela", resp: "Jessica", due: V.off(2), ref: { tipo: "projeto", id: c } }); V.save(); }, P1);
    await t.ir(`projeto.html?id=${P1}`);
    await t.page.evaluate(c => { window.confirm = () => { V.criarTarefa({ t: "Mudou com a janela aberta", resp: "Jessica", due: V.off(2), ref: { tipo: "projeto", id: c } }); return true; }; }, P1);
    await t.page.selectOption("#sit", "Concluída");
    assert.match(await toastTxt(t), /Feche e abra de novo/);
    assert.notEqual((await estado(t)).sit, "Concluída");
    assert.equal((await estado(t)).concluido, null);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("31.12 03.04 em 375 px o projeto (reunião, pendências), o cliente e as janelas não rolam de lado", async () => {
  const t = await abrir(`projeto.html?id=${P1}`, { usuario: "andrey", largura: 375 });
  try {
    await fechar(t, P1, [E_ENTREGA]);
    assert.deepEqual(await agendar(t, P1, { cliPart: "Síndico com um nome bem comprido para testar a quebra de linha na tela pequena" }), OK);
    await t.ir(`projeto.html?id=${P1}`);
    await t.page.selectOption("#sit", "Concluída");
    await t.page.locator("#p-bloqueios").waitFor();
    for (const e of [`projeto.html?id=${P1}`, "cliente.html?id=2&tab=reunioes", "local.html?id=EMP-028&tab=hist", "cliente.html?id=2&tab=hist"]) {
      await t.ir(e);
      await t.page.locator("h1").first().waitFor({ state: "attached" });
      const l = await larg(t); assert.ok(l[0] <= l[1], `${e} rola de lado: ${l}`);
    }
    await t.ir(`projeto.html?id=${P1}`);
    await t.page.locator("#ent-real").click();
    let l = await larg(t); assert.ok(l[0] <= l[1], `janela de registrar rola de lado: ${l}`);
    await t.page.locator(".modal [data-x]").click();
    await t.page.locator("#ent-re").click();
    l = await larg(t); assert.ok(l[0] <= l[1], `janela de reagendar rola de lado: ${l}`);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("31.13 03.04 os tutoriais das telas alteradas têm chave nova e falam da entrega", () => {
  assert.match(fonte("projeto.html"), /V\.tutorial\("projeto-v9"/);
  assert.match(fonte("cliente.html"), /V\.tutorial\("cliente-v6"/);
  assert.match(fonte("local.html"), /V\.tutorial\("local-v5"/);
  assert.match(fonte("projeto.html"), /sel: "#p-entrega"/);
  assert.match(fonte("projeto.html"), /Itens de conferência/);
  assert.match(fonte("projeto.html"), /Reunião de entrega/);
  assert.match(fonte("cliente.html"), /Reunião de entrega/);
  assert.match(fonte("local.html"), /entrega/i);
});

test("31.14 03.04.1 em 375 px o nome do item de conferência não é espremido pelos botões ao lado", async () => {
  const t = await abrir("projeto.html?id=OBR-103-PRO-02", { usuario: "andrey", largura: 375 });
  try {
    await t.page.locator(".atv").first().waitFor();
    const larguras = await t.page.locator(".atv > span:first-of-type").evaluateAll(l => l.map(s => s.getBoundingClientRect().width));
    assert.ok(larguras.length >= 4 && Math.min(...larguras) >= 110, `larguras dos nomes: ${larguras.map(Math.round).join(", ")}`);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});
