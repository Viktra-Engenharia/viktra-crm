import { test } from "node:test";
import assert from "node:assert/strict";
import { abrir, prontoParaGanhar } from "./helpers.mjs";

/* Correções da revisão da V0.1: texto sem escape, duas abas, pessoa desativada, desarquivar, histórico dos campos limpos,
   lead com histórico, "sem prazo", Pedir a alguém nas negociações quentes, conclusão por outra pessoa e texto do login. */
const confirmar = p => p.locator(".modal .foot .btn:not(.ghost)").click();
const toast = (p, txt) => p.locator(".toast").filter({ hasText: txt }).first().waitFor({ timeout: 4000 });
const como = (p, u) => p.evaluate(u => { V.login(u); }, u);
const guardado = p => p.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => /^viktra-crm-prototipo-v\d+$/.test(k)))));
const fechaModais = p => p.evaluate(() => document.querySelectorAll(".modal-bg").forEach(m => m.remove()));
const histDe = (p, ref) => p.evaluate(ref => V.db.hist.filter(h => h.ref === ref).map(h => `${h.label}: ${h.from} -> ${h.to}`), ref);
const PAYLOAD = `<img src=x onerror="window.__pwn=1">`;
const MSG_OUTRA_ABA = "Este registro foi alterado em outra aba. Abra de novo.";

async function segundaAba(A, url) {
  const B = await A.context().newPage();
  await B.goto(new URL(url, A.url()).href); await B.waitForLoadState("load");
  return B;
}
/* a aba B converte o lead pela tela e vai para a página do prospect */
async function convertePelaB(B, id) {
  await B.locator(`[data-cv="${id}"]`).click(); await confirmar(B); await B.waitForURL(/cliente\.html/);
}

test("21.01 texto digitado não vira HTML na reunião, nos selects, nos gráficos e em todas as telas", async () => {
  const t = await abrir("index.html", { usuario: "andrey" });
  try {
    const p = t.page;
    // os gráficos e o V.opts escrevem o rótulo, o texto e o link sem deixar passar HTML
    const h = await p.evaluate(P => V.bars([[P, 1, P, P + '"><b>']], 1) + V.opts([[P, P]], P, P), PAYLOAD);
    assert.ok(!h.includes("<img") && !h.includes("<b>"), h);
    // uma pessoa de nome estranho (dado antigo, de antes da regra) aparece como texto na reunião
    await p.evaluate(P => { V.db.team.push({ usuario: "pwn.x", nome: P, admin: false, diretoria: false, cobranca: false, ativo: true, trocar: false }); V.save(); }, PAYLOAD);
    await t.ir("cliente.html?id=4");
    await p.locator("#nm").click(); await p.waitForSelector(".modal");
    assert.equal(await p.evaluate(() => window.__pwn), undefined);
    assert.equal(await p.locator(".modal img").count(), 0);
    assert.ok((await p.$$eval("[name=team]", els => els.map(e => e.value))).includes(PAYLOAD), "o valor guarda o nome inteiro");
    assert.equal((await p.locator(".modal label.inline").last().innerText()).trim(), PAYLOAD);
    await fechaModais(p);
    // texto do usuário em todos os campos: nada vira elemento nem executa
    await p.evaluate(P => {
      const D = V.db, pre = (o, ks) => ks.forEach(k => { if (typeof o[k] === "string") o[k] = P + o[k]; });
      D.clients.forEach(c => pre(c, ["nome", "tel", "email", "cidade", "end", "nota", "doc", "origem"]));
      D.clients.forEach(c => { c.pessoa = P; });
      D.leads.forEach(l => { pre(l, ["nome", "tel", "cidade", "nota", "origem", "interesse"]); (l.contatos || []).forEach(x => pre(x, ["text", "kind"])); });
      D.deals.forEach(d => { pre(d, ["titulo", "acao", "estrategia", "motivoTxt", "motivo", "tipo"]); });
      D.deals.filter(d => d.status === "aberta").slice(0, 3).forEach((d, i) => { if (i === 1) d.temp = P; if (i === 2) d.prio = P; });
      D.deals.filter(d => d.link).forEach(d => { d.link = 'https://exemplo.com/"onmouseover="window.__pwn=1'; });
      D.deals.forEach(d => (d.checklist || []).forEach(i => pre(i, ["nome", "por"])));
      D.tasks.forEach(k => pre(k, ["t"]));
      D.meetings.forEach(m => pre(m, ["cliPart", "notes"]));
      D.interactions.forEach(i => pre(i, ["text", "kind"]));
      D.locais.forEach(o => { pre(o, ["end", "cidade", "tipo"]); o.projetos.forEach(pr => { pre(pr, ["tipo"]); Object.keys(pr.info).forEach(k => pre(pr.info, [k])); pr.etapas.slice(1).forEach(e => pre(e, ["nome"])); pr.obs = [{ id: "obs-x", em: V.now(), por: P, texto: P, arq: null }]; }); });
      D.hist.forEach(x => pre(x, ["who", "label", "from", "to"]));
      D.metas.slice(0, 2).forEach(m => { m.quem = P; });
      D.deals.slice(0, 4).forEach(d => { d.resp = P; });
      V.save();
    }, PAYLOAD);
    const ids = await p.evaluate(() => ({ ganha: V.db.deals.find(d => d.status === "ganha").id, proj: V.db.locais.find(o => o.obr).projetos[0].code, emp: V.db.locais.find(o => o.obr).id }));
    const paginas = ["index.html", "hoje.html", "pv-hoje.html", "pv-painel.html", "orcamentos.html", "orcamentos.html?ver=ganha", "leads.html", "leads.html?aba=congelados", "leads.html?aba=perdidos", "prospects.html", "clientes.html",
      "empreendimentos.html", "obras.html", "projetos.html", "metas.html", "equipe.html",
      ...["orc", "reunioes", "locais", "hist", "linha"].flatMap(a => ["cliente.html?id=4&tab=" + a, "cliente.html?id=1&tab=" + a]),
      ...["ORC-201", "ORC-202", "ORC-203", ids.ganha].flatMap(o => ["contatos", "check", "pag", "hist"].map(a => `orcamento.html?id=${o}&tab=${a}`)),
      ...["etapas", "info", "obs", "hist"].map(a => `projeto.html?id=${ids.proj}&tab=${a}`),
      ...["orc", "projetos", "hist", "linha"].map(a => `local.html?id=${ids.emp}&tab=${a}`)];
    for (const pg of paginas) {
      await t.ir(pg);
      assert.equal(await p.evaluate(() => window.__pwn), undefined, pg);
      assert.equal(await p.locator("img[src=x]").count(), 0, pg);
    }
    // formulários com os dados estranhos nos campos
    await t.ir("index.html");
    for (const abre of ["V.clientForm(V.client(4))", "V.dealForm(4, V.deal('ORC-201'))", "V.leadForm(V.db.leads[0])", "V.meetingForm(1, V.db.meetings[0])", "V.tarefaForm({})", "V.winDeal(V.deal('ORC-201'))", "V.metaForm(V.db.metas[0])", "V.leadContact(V.db.leads[0])", "V.logContact(V.deal('ORC-201'))"]) {
      await p.evaluate(abre); await p.waitForSelector(".modal");
      assert.equal(await p.locator("img[src=x]").count(), 0, abre);
      assert.equal(await p.evaluate(() => window.__pwn), undefined, abre);
      await fechaModais(p);
    }
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("21.01 salvarConta recusa nome com < > \" & ou com mais de 60 caracteres, e diz o que corrigir", async () => {
  const t = await abrir("equipe.html", { usuario: "andrey" });
  try {
    const p = t.page;
    const r = await p.evaluate(() => ["Ana <b>", 'Ana "x"', "Ana & Cia", "Ana>", "A".repeat(61)].map(nome => { const x = V.salvarConta(null, { nome, usuario: "ana.teste" }); return [x.ok, x.erro]; }));
    for (const [ok, erro] of r) { assert.equal(ok, false); assert.ok(erro); }
    for (const i of [0, 1, 2, 3]) assert.match(r[i][1], /não pode ter os sinais < > " ou &/);
    assert.match(r[4][1], /no máximo 60 caracteres \(agora tem 61\)/);
    const re = await p.evaluate(() => { const x = V.salvarConta("joao", { nome: "João <i>" }); return [x.ok, x.erro, V.db.team.find(u => u.usuario === "joao").nome]; });
    assert.equal(re[0], false); assert.equal(re[2], "João");
    const n = await p.evaluate(() => [V.db.team.length, V.db.hist.filter(h => h.ref === "ana.teste").length]);
    assert.deepEqual(n, [5, 0], "nada foi criado nem registrado");
    const ok = await p.evaluate(() => { const x = V.salvarConta(null, { nome: "B".repeat(60), usuario: "bia.teste" }); return x.ok; });
    assert.equal(ok, true, "60 caracteres ainda pode");
    // pela tela: o aviso aparece
    await p.reload(); await p.waitForSelector("#nova");
    await p.locator("#nova").click(); await p.fill(".modal [name=nome]", "Caio <x>"); await p.fill(".modal [name=usuario]", "caio.teste"); await confirmar(p);
    await toast(p, "não pode ter os sinais");
    assert.equal(await p.evaluate(() => V.db.team.some(u => u.usuario === "caio.teste")), false);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("21.02 duas abas: a aba velha continua usando os mesmos objetos de leads, tarefas, reuniões, metas e equipe", async () => {
  const t = await abrir("index.html");
  try {
    const A = t.page;
    await A.evaluate(() => { const D = V.db; window.__r = { leads: D.leads[0], tasks: D.tasks[0], meetings: D.meetings[0], metas: D.metas[0], team: D.team[0] }; });
    const B = await segundaAba(A, "metas.html");
    await B.evaluate(() => { V.track("X", "teste21", "a", "b"); V.save(); });
    await A.waitForFunction(() => V.db.hist.some(h => h.label === "teste21"));
    const iguais = await A.evaluate(() => Object.fromEntries(Object.entries(window.__r).map(([k, o]) => [k, V.db[k][0] === o])));
    assert.deepEqual(iguais, { leads: true, tasks: true, meetings: true, metas: true, team: true });
    // e a alteração feita por essa referência chega ao que está gravado
    await A.evaluate(() => { window.__r.tasks.t = "Editada na aba A"; window.__r.leads.nota = "Nota da aba A"; window.__r.metas.alvo = 123456; V.save(); });
    const g = await guardado(A);
    assert.equal(g.tasks[0].t, "Editada na aba A"); assert.equal(g.leads[0].nota, "Nota da aba A"); assert.equal(g.metas[0].alvo, 123456);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("21.02 duas abas: B salva outra coisa e A converte o lead certo (não apaga o último da lista)", async () => {
  const t = await abrir("leads.html");
  try {
    const A = t.page;
    const antes = await guardado(A), alvo = antes.leads[0].id, ultimo = antes.leads[antes.leads.length - 1].id;
    assert.notEqual(alvo, ultimo);
    await A.locator(`[data-cv="${alvo}"]`).click(); await A.waitForSelector(".modal");
    const B = await segundaAba(A, "index.html");
    await B.evaluate(() => { V.track("X", "teste21", "a", "b"); V.save(); });
    await A.waitForFunction(() => V.db.hist.some(h => h.label === "teste21"));
    await confirmar(A); await A.waitForURL(/cliente\.html/);
    const g = await guardado(A);
    assert.deepEqual(g.leads.map(l => l.id), antes.leads.map(l => l.id).filter(id => id !== alvo), "só o lead escolhido saiu");
    assert.ok(g.leads.some(l => l.id === ultimo));
    assert.equal(g.clients.length, antes.clients.length + 1);
    assert.equal(g.clients.filter(c => c.lead === alvo).length, 1);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("21.02 duas abas: B já converteu o lead que A está convertendo; A recusa, sem prospect novo e sem apagar nada", async () => {
  const t = await abrir("leads.html");
  try {
    const A = t.page;
    const ini = await guardado(A), alvo = ini.leads[0].id;
    await A.locator(`[data-cv="${alvo}"]`).click(); await A.waitForSelector(".modal");
    const B = await segundaAba(A, "leads.html");
    await convertePelaB(B, alvo);
    await A.waitForFunction(id => !V.db.leads.some(l => l.id === id), alvo);
    const antes = await guardado(A);
    assert.equal(antes.clients.filter(c => c.lead === alvo).length, 1);
    await confirmar(A);
    await toast(A, MSG_OUTRA_ABA);
    const depois = await guardado(A);
    assert.equal(depois.clients.length, antes.clients.length, "nenhum prospect novo");
    assert.equal(depois.clients.filter(c => c.lead === alvo).length, 1);
    assert.deepEqual(depois.leads.map(l => l.id), antes.leads.map(l => l.id), "nenhum outro lead saiu");
    assert.equal(depois.seq.psp, antes.seq.psp, "o contador de PSP não andou");
    assert.equal(depois.hist.length, antes.hist.length, "nada foi registrado");
    assert.equal(await A.locator(".modal").count(), 0);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("21.02 duas abas: registrar contato ou editar um lead que a outra aba converteu é recusado", async () => {
  const t = await abrir("leads.html");
  try {
    const A = t.page;
    const ini = await guardado(A), [x, y] = [ini.leads[0].id, ini.leads[1].id];
    await A.locator(`[data-ct="${x}"]`).click(); await A.fill(".modal textarea[name=text]", "contato que não deve ser gravado");
    const B = await segundaAba(A, "leads.html");
    await convertePelaB(B, x);
    await A.waitForFunction(id => !V.db.leads.some(l => l.id === id), x);
    const antes = await guardado(A);
    await confirmar(A); await toast(A, MSG_OUTRA_ABA);
    const depois = await guardado(A);
    assert.equal(JSON.stringify(depois.interactions), JSON.stringify(antes.interactions));
    assert.equal(depois.hist.length, antes.hist.length);
    assert.deepEqual(depois.leads.map(l => l.id), antes.leads.map(l => l.id));
    assert.ok(y);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

/* Jessica sai da equipe; cada registro abaixo fica no nome dela, como acontece com dado antigo ou arquivado */
const PREP = `(() => {
  V.mudarAcesso("jessica", false, "ricardo");
  const D = V.db, J = "Jessica", arq = { em: V.off(0), por: "Andrey", mot: "" };
  const projs = D.locais.flatMap(o => o.projetos.map(p => ({ p, o })));
  const aberto = D.deals.find(d => d.id === "ORC-201"), ganho = D.deals.find(d => d.status === "ganha" && ["Quente", "Morno", "Frio"].includes(d.temp));
  const pAb = projs.find(x => x.p.sit !== "Concluída" && !x.p.arq), pOk = projs.find(x => x.p.sit === "Concluída" && !x.p.arq);
  const cli = D.clients.find(c => c.id === 4), cliArq = D.clients.find(c => c.id === 5), lead = D.leads[0], leadArq = D.leads[1];
  [aberto, ganho, pAb.p, pOk.p, cli, cliArq, lead, leadArq].forEach(x => { x.resp = J; });
  cliArq.arq = arq; leadArq.arq = arq;
  D.metas[0].quem = J; V.save();
  return { aberto: aberto.id, ganho: ganho.id, ganhoCli: ganho.clientId, pAb: pAb.p.code, pAbObra: pAb.o.id, pOk: pOk.p.code, pOkObra: pOk.o.id, cli: cli.id, cliArq: cliArq.id, lead: lead.id, leadArq: leadArq.id };
})()`;
const selecionada = p => p.evaluate(() => { const s = document.querySelector(".modal form").resp || document.querySelector(".modal form").quem; return [s.value, s.selectedOptions[0].textContent]; });

test("21.03 o select de responsável mostra \"Nome (desativada)\" selecionada em orçamento, cliente, lead, projeto, ganhar e meta", async () => {
  const t = await abrir("index.html", { usuario: "andrey" });
  try {
    const p = t.page, r = await p.evaluate(PREP);
    for (const [abre, nome] of [[`V.dealForm(V.deal('${r.aberto}').clientId, V.deal('${r.aberto}'))`, "orçamento"], [`V.clientForm(V.client(${r.cli}))`, "cliente"], [`V.leadForm(V.lead('${r.lead}'))`, "lead"],
      [`V.projetoForm(V.projeto('${r.pAb}').p, V.projeto('${r.pAb}').o)`, "projeto"], [`V.winDeal(V.deal('${r.aberto}'))`, "ganhar"], [`V.metaForm(V.db.metas[0])`, "meta"]]) {
      await p.evaluate(abre); await p.waitForSelector(".modal");
      assert.deepEqual(await selecionada(p), [nome === "meta" ? "Jessica" : "Jessica", "Jessica (desativada)"], nome);
      const opcoes = await p.$$eval(".modal select[name=resp] option, .modal select[name=quem] option", os => os.map(o => o.textContent));
      assert.equal(opcoes.filter(o => o.includes("Jessica")).length, 1, nome + ": a pessoa desativada aparece uma vez");
      assert.ok(opcoes.includes("Ricardo"), nome);
      await fechaModais(p);
    }
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("21.03 registro fechado ou arquivado mantém a pessoa desativada ao salvar, sem registrar mudança de responsável", async () => {
  const t = await abrir("index.html", { usuario: "andrey" });
  try {
    const p = t.page, r = await p.evaluate(PREP);
    // orçamento ganho
    await p.evaluate(`V.dealForm(V.deal('${r.ganho}').clientId, V.deal('${r.ganho}'))`); await p.waitForSelector(".modal");
    await p.fill(".modal [name=titulo]", "Titulo ganho 21"); await confirmar(p); await toast(p, "campo(s) alterado(s)");
    assert.deepEqual(await p.evaluate(id => [V.deal(id).titulo, V.deal(id).resp], r.ganho), ["Titulo ganho 21", "Jessica"]);
    assert.ok(!(await histDe(p, r.ganho)).some(h => h.startsWith("Responsável")));
    // prospect arquivado
    await p.evaluate(`V.clientForm(V.client(${r.cliArq}))`); await p.waitForSelector(".modal");
    await p.fill(".modal [name=cidade]", "Cidade 21"); await confirmar(p); await toast(p, "campo(s) alterado(s)");
    assert.deepEqual(await p.evaluate(id => [V.client(id).cidade, V.client(id).resp], r.cliArq), ["Cidade 21", "Jessica"]);
    // lead arquivado
    await p.evaluate(`V.leadForm(V.lead('${r.leadArq}'))`); await p.waitForSelector(".modal");
    await p.fill(".modal [name=nota]", "Nota 21"); await confirmar(p); await toast(p, "campo(s) alterado(s)");
    assert.deepEqual(await p.evaluate(id => [V.lead(id).nota, V.lead(id).resp], r.leadArq), ["Nota 21", "Jessica"]);
    // projeto concluído
    await p.evaluate(`V.projetoForm(V.projeto('${r.pOk}').p, V.projeto('${r.pOk}').o)`); await p.waitForSelector(".modal");
    await p.fill(".modal [name=valor]", "12345"); await confirmar(p); await toast(p, "campo(s) alterado(s)");
    assert.deepEqual(await p.evaluate(c => [V.projeto(c).p.valor, V.projeto(c).p.resp], r.pOk), [12345, "Jessica"]);
    for (const ref of [r.ganho, r.leadArq, r.pOk]) assert.ok(!(await histDe(p, ref)).some(h => h.startsWith("Responsável")), ref);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("21.03 em aberto exige pessoa ativa ao salvar (orçamento, prospect, lead, projeto e ganhar), com a mensagem; escolhida outra, salva", async () => {
  const t = await abrir("index.html", { usuario: "andrey" });
  try {
    const p = t.page, r = await p.evaluate(PREP), MSG = "pessoa ativa da equipe";
    const tenta = async (abre, campo, texto) => {
      await p.evaluate(abre); await p.waitForSelector(".modal");
      if (campo) await p.fill(`.modal [name=${campo}]`, texto);
      await confirmar(p); await toast(p, MSG);
      assert.equal(await p.locator(".modal").count(), 1, "o formulário continua aberto");
    };
    const escolhe = async () => { await p.selectOption(".modal [name=resp]", "Ricardo"); await confirmar(p); await p.waitForSelector(".modal", { state: "detached" }); await p.evaluate(() => document.querySelectorAll(".toast").forEach(x => x.remove())); };
    // orçamento em andamento
    await tenta(`V.dealForm(V.deal('${r.aberto}').clientId, V.deal('${r.aberto}'))`, "titulo", "Titulo aberto 21");
    assert.notEqual(await p.evaluate(id => V.deal(id).titulo, r.aberto), "Titulo aberto 21");
    await escolhe();
    assert.deepEqual(await p.evaluate(id => [V.deal(id).titulo, V.deal(id).resp], r.aberto), ["Titulo aberto 21", "Ricardo"]);
    assert.ok((await histDe(p, r.aberto)).includes("Responsável: Jessica -> Ricardo"));
    // prospect
    await tenta(`V.clientForm(V.client(${r.cli}))`, "cidade", "Cidade aberta 21");
    assert.notEqual(await p.evaluate(id => V.client(id).cidade, r.cli), "Cidade aberta 21");
    await escolhe(); assert.deepEqual(await p.evaluate(id => [V.client(id).cidade, V.client(id).resp], r.cli), ["Cidade aberta 21", "Ricardo"]);
    // lead
    await tenta(`V.leadForm(V.lead('${r.lead}'))`, "nota", "Nota aberta 21");
    assert.notEqual(await p.evaluate(id => V.lead(id).nota, r.lead), "Nota aberta 21");
    await escolhe(); assert.deepEqual(await p.evaluate(id => [V.lead(id).nota, V.lead(id).resp], r.lead), ["Nota aberta 21", "Ricardo"]);
    // projeto não concluído
    await tenta(`V.projetoForm(V.projeto('${r.pAb}').p, V.projeto('${r.pAb}').o)`, "valor", "7777");
    assert.notEqual(await p.evaluate(c => V.projeto(c).p.valor, r.pAb), 7777);
    await escolhe(); assert.deepEqual(await p.evaluate(c => [V.projeto(c).p.valor, V.projeto(c).p.resp], r.pAb), [7777, "Ricardo"]);
    // ganhar: o responsável técnico do projeto novo precisa estar ativo
    await p.evaluate(id => { V.deal(id).resp = "Jessica"; V.save(); }, r.aberto);
    const proj0 = await p.evaluate(() => V.db.locais.reduce((n, o) => n + o.projetos.length, 0));
    await prontoParaGanhar(p, r.aberto);
    await tenta(`V.winDeal(V.deal('${r.aberto}'))`, null);
    assert.equal(await p.evaluate(() => V.db.locais.reduce((n, o) => n + o.projetos.length, 0)), proj0, "nenhum projeto criado");
    assert.equal(await p.evaluate(id => V.deal(id).status, r.aberto), "aberta");
    await escolhe();
    assert.equal(await p.evaluate(() => V.db.locais.reduce((n, o) => n + o.projetos.length, 0)), proj0 + 1);
    assert.equal(await p.evaluate(id => V.deal(id).status, r.aberto), "ganha");
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("21.04 desarquivar registro em aberto de pessoa desativada pergunta \"Quem assume?\" e grava Responsável; fechado volta direto", async () => {
  const t = await abrir("index.html", { usuario: "andrey" });
  try {
    const p = t.page;
    const r = await p.evaluate(`(() => {
      V.mudarAcesso("jessica", false, "ricardo");
      const D = V.db, J = "Jessica", arq = () => ({ em: V.off(0), por: "Andrey", mot: "" });
      const projs = D.locais.flatMap(o => o.projetos), pAb = projs.find(x => x.sit !== "Concluída" && !x.arq), pOk = projs.find(x => x.sit === "Concluída" && !x.arq);
      const tk = D.tasks.find(x => x.status !== "concluida" && !x.arq), tkOk = D.tasks.find(x => x.status === "concluida" && !x.arq);
      const itens = { orcamento: D.deals.find(d => d.id === "ORC-202"), lead: D.leads[0], cliente: D.clients.find(c => c.id === 4), projeto: pAb, tarefa: tk };
      const fechados = { ganho: D.deals.find(d => d.status === "ganha" && !d.arq), perdido: D.deals.find(d => d.status === "perdida" && !d.arq), projetoOk: pOk, tarefaOk: tkOk };
      [...Object.values(itens), ...Object.values(fechados)].forEach(x => { x.resp = J; x.arq = arq(); });
      V.save();
      const ref = (k, x) => k === "orcamento" ? x.id : k === "lead" ? x.id : k === "cliente" ? V.code(x) : k === "projeto" ? x.code : k === "projetoOk" ? x.code : k === "ganho" || k === "perdido" ? x.id : V.histRefTarefa(x);
      const refs = {}; Object.entries({ ...itens, ...fechados }).forEach(([k, x]) => { refs[k] = ref(k, x); });
      return { refs, ids: { tarefa: tk.id, tarefaOk: tkOk.id }, ativo: D.deals.find(d => d.id === "ORC-203").id };
    })()`);
    const obj = k => `({ orcamento: V.deal('${r.refs.orcamento}'), lead: V.lead('${r.refs.lead}'), cliente: V.db.clients.find(c => V.code(c) === '${r.refs.cliente}'), projeto: V.projeto('${r.refs.projeto}').p, tarefa: V.db.tasks.find(x => x.id === ${r.ids.tarefa}), ganho: V.deal('${r.refs.ganho}'), perdido: V.deal('${r.refs.perdido}'), projetoOk: V.projeto('${r.refs.projetoOk}').p, tarefaOk: V.db.tasks.find(x => x.id === ${r.ids.tarefaOk}) }).${k}`;
    const estado = k => p.evaluate(`(() => { const o = ${obj(k)}; return [!!o.arq, o.resp]; })()`);
    for (const k of ["orcamento", "lead", "cliente", "projeto", "tarefa"]) {
      await p.evaluate(`V.desarquivar(${obj(k)}, '${r.refs[k]}', null)`); await p.waitForSelector(".modal");
      assert.equal((await p.locator(".modal h2").textContent()).trim(), "Quem assume?", k);
      await confirmar(p); await toast(p, "Escolha uma pessoa ativa");
      assert.deepEqual(await estado(k), [true, "Jessica"], k + ": sem pessoa, não desarquiva");
      assert.equal(await p.locator(".modal").count(), 1);
      await p.selectOption(".modal [name=resp]", "Ricardo"); await confirmar(p); await p.waitForSelector(".modal", { state: "detached" });
      assert.deepEqual(await estado(k), [false, "Ricardo"], k);
      const h = await histDe(p, r.refs[k]);
      assert.ok(h.includes("Responsável: Jessica -> Ricardo"), k + " " + h.join("|"));
      assert.ok(h.some(x => x.endsWith("sim -> não") || x.startsWith("Arquivado")), k);
    }
    assert.equal(await p.evaluate(`${obj("tarefa")}.vistaResp`), false, "a pessoa que assumiu a tarefa ainda não viu");
    for (const k of ["ganho", "perdido", "projetoOk", "tarefaOk"]) {
      await p.evaluate(`V.desarquivar(${obj(k)}, '${r.refs[k] || "x"}', null)`);
      assert.equal(await p.locator(".modal").count(), 0, k + ": fechado volta direto");
      assert.deepEqual(await estado(k), [false, "Jessica"], k);
    }
    // com a pessoa ativa, também volta direto
    await p.evaluate(id => { const d = V.deal(id); d.arq = { em: V.off(0), por: "Andrey", mot: "" }; V.desarquivar(d, id, null); }, r.ativo);
    assert.equal(await p.locator(".modal").count(), 0);
    assert.equal(await p.evaluate(id => !!V.deal(id).arq, r.ativo), false);
    // pela tela: o botão Desarquivar do lead abre a pergunta
    await p.evaluate(id => { const l = V.lead(id); l.resp = "Jessica"; l.arq = { em: V.off(0), por: "Andrey", mot: "" }; V.save(); }, r.refs.lead);
    await t.ir("leads.html"); await p.selectOption("#f-arq", "sim");
    await p.locator(`[data-desarq="${r.refs.lead}"]`).click(); await p.waitForSelector(".modal");
    assert.equal((await p.locator(".modal h2").textContent()).trim(), "Quem assume?");
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("21.05 ganhar, perder e congelar registram no histórico a próxima ação e o prazo que havia, indo para —", async () => {
  const t = await abrir("orcamento.html?id=ORC-203", { usuario: "andrey" });
  try {
    const p = t.page;
    const casos = [["ORC-203", async () => { await p.locator("#lose").click(); await p.selectOption("select[name=mot]", { index: 1 }); await confirmar(p); }],
      ["ORC-202", async () => { await p.locator("summary:has-text('Mais')").click(); await p.locator("#frz").click(); await confirmar(p); }],
      ["ORC-201", async () => { await p.locator("#win").click(); await confirmar(p); }]];
    for (const [id, age] of casos) {
      if (id !== "ORC-203") await t.ir("orcamento.html?id=" + id);
      const antes = await p.evaluate(id => { const d = V.deal(id); return { acao: d.acao, prox: V.fmtDate(d.prox) }; }, id);
      assert.ok(antes.acao && antes.prox !== "—", id);
      await age(); await p.waitForSelector(".modal", { state: "detached" });
      const d = await p.evaluate(id => ({ acao: V.deal(id).acao, prox: V.deal(id).prox, status: V.deal(id).status }), id);
      assert.notEqual(d.status, "aberta", id); assert.ok(!d.acao && !d.prox, id);
      const h = await histDe(p, id);
      assert.ok(h.includes(`Próxima ação: ${antes.acao} -> —`), id + " " + h.join("|"));
      assert.ok(h.includes(`Prazo da próxima ação: ${antes.prox} -> —`), id + " " + h.join("|"));
    }
    // sem ação nem prazo, nada é registrado
    const n = await p.evaluate(() => { const d = V.db.deals.find(x => x.status === "aberta" && x.id !== "ORC-201"); d.acao = ""; d.prox = null; V.save(); return d.id; });
    await t.ir("orcamento.html?id=" + n);
    await p.locator("#lose").click(); await p.selectOption("select[name=mot]", { index: 1 }); await confirmar(p); await p.waitForSelector(".modal", { state: "detached" });
    assert.ok(!(await histDe(p, n)).some(x => x.startsWith("Próxima ação") || x.startsWith("Prazo")));
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("21.06 lead: botão Mais ▾ junto das ações, com Histórico (modal) e Arquivar; funciona em 375 px", async () => {
  const t = await abrir("leads.html", { largura: 375 });
  try {
    const p = t.page, id = await p.evaluate(() => document.querySelector("[data-cv]").dataset.cv);
    await p.evaluate(id => { V.track(id, "Observações", "antes", "depois da conversa"); V.save(); render(); }, id);
    const linha = p.locator("tr", { has: p.locator(`[data-cv="${id}"]`) });
    assert.equal((await linha.locator("details.more > summary").textContent()).trim(), "Mais ▾");
    assert.equal(await linha.locator(".menu > button").evaluateAll(bs => bs.map(b => b.textContent)).then(x => x.join("|")), "Histórico|Arquivar");
    assert.equal(await linha.locator(`:scope > td button[data-arq]:visible`).count(), 0, "Arquivar só dentro do menu");
    await linha.locator("summary").click(); await linha.locator(`[data-hist="${id}"]`).click();
    await p.waitForSelector(".modal");
    const modal = await p.locator(".modal").textContent();
    assert.match(modal, /Histórico/); assert.match(modal, /Observações/); assert.match(modal, /depois da conversa/); assert.match(modal, new RegExp(id));
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "sem rolagem lateral");
    await p.locator(".modal [data-x]").click();
    await linha.locator("summary").click(); await linha.locator(`[data-arq="${id}"]`).click();
    assert.match(await p.locator(".modal h2").textContent(), /Arquivar/);
    await p.locator(".modal [data-x]").click();
    // sem histórico ainda: o modal diz isso
    const outro = await p.evaluate(a => V.db.leads.find(l => l.id !== a && !V.db.hist.some(h => h.ref === l.id)).id, id);
    await p.locator(`tr:has([data-cv="${outro}"]) summary`).click(); await p.locator(`[data-hist="${outro}"]`).click();
    assert.match(await p.locator(".modal").textContent(), /Nenhuma alteração registrada ainda/);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("21.07 orçamento com ação e sem prazo mostra \"sem prazo\" na Hoje, na lista e na página, e não \"sem próxima ação\"", async () => {
  const t = await abrir("hoje.html");
  try {
    const p = t.page;
    await p.evaluate(() => { const a = V.deal("ORC-202"), b = V.deal("ORC-201"); a.prox = null; b.acao = "   "; b.prox = V.off(1); V.save(); });
    await t.ir("hoje.html");
    const linhaH = id => p.locator("#h-contatos .row", { hasText: id });
    const a = await linhaH("ORC-202").innerText(), b = await linhaH("ORC-201").innerText();
    assert.match(a, /sem prazo/i); assert.doesNotMatch(a, /sem próxima ação/i); assert.match(a, /Pedir fotos do local do boiler/);
    assert.match(b, /sem próxima ação/i); assert.doesNotMatch(b, /sem prazo/i);
    await t.ir("orcamentos.html");
    const ca = await p.locator(".dcard", { hasText: "ORC-202" }).innerText(), cb = await p.locator(".dcard", { hasText: "ORC-201" }).innerText();
    assert.match(ca, /sem prazo/i); assert.doesNotMatch(ca, /sem próxima ação/i);
    assert.match(cb, /sem próxima ação/i);
    await t.ir("orcamento.html?id=ORC-202");
    const q = await p.locator("#o-acao").innerText();
    assert.match(q, /sem prazo/i); assert.match(q, /complete ao editar o orçamento/i); assert.doesNotMatch(q, /sem próxima ação/i); assert.match(q, /Pedir fotos do local do boiler/);
    await t.ir("orcamento.html?id=ORC-201");
    assert.match(await p.locator("#o-acao").innerText(), /sem próxima ação/i);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("21.08 Painel: cada negociação quente e pronta tem \"Pedir a alguém\" discreto, ligado ao orçamento, sem abrir a página", async () => {
  const t = await abrir("index.html", { usuario: "andrey" });
  try {
    const p = t.page;
    const linhas = await p.locator("#w-prontos .pr").count();
    assert.ok(linhas >= 3);
    assert.equal(await p.locator("#w-prontos .pr [data-pedir]").count(), linhas, "um botão por linha");
    const b = p.locator("#w-prontos .pr").first().locator("[data-pedir]");
    const cls = await b.getAttribute("class"); assert.match(cls, /ghost/); assert.match(cls, /\bsm\b/);
    const id = await p.locator("#w-prontos .pr").first().getAttribute("data-orc");
    await b.click(); await p.waitForSelector(".modal");
    assert.match(p.url(), /index\.html/, "o clique no botão não navega");
    assert.match(await p.locator(".modal").innerText(), new RegExp(id));
    await p.fill(".modal [name=t]", "Revisar a proposta 21"); await p.selectOption(".modal [name=resp]", "Ricardo"); await confirmar(p);
    await p.waitForSelector(".modal", { state: "detached" });
    const k = await p.evaluate(() => V.db.tasks.find(x => x.t === "Revisar a proposta 21"));
    assert.deepEqual([k.ref, k.resp, k.pediu], [{ tipo: "orcamento", id }, "Ricardo", "Andrey"]);
    // clicar no resto da linha continua abrindo o orçamento
    await p.locator("#w-prontos .pr").first().locator(".pr-h").click({ position: { x: 5, y: 5 } });
    await p.waitForURL(new RegExp(`orcamento\\.html\\?id=${id}`));
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("21.09 tarefa concluída por outra pessoa avisa o responsável: número no menu, concluída em Para mim na visita, e sai depois", async () => {
  const t = await abrir("hoje.html", { usuario: "joao" });
  try {
    const p = t.page, TXT = "Conferir o laudo 21";
    const nBadge = async () => { const b = p.locator('.side nav a[href$="hoje.html"] .badge'); return (await b.count()) ? Number((await b.innerText()).trim()) : 0; };
    const id = await p.evaluate(TXT => V.criarTarefa({ t: TXT, resp: "Ricardo", due: V.off(3), ref: { tipo: "orcamento", id: "ORC-201" } }).tarefa.id, TXT);
    await como(p, "ricardo"); await t.ir("hoje.html");
    assert.equal(await p.locator("#h-para-mim .tk", { hasText: TXT }).count(), 1);
    const n0 = await nBadge();
    // Andrey (nem quem pediu, nem quem faz) conclui
    await como(p, "andrey");
    assert.equal(await p.evaluate(id => V.concluirTarefa(id).ok, id), true);
    const x = await p.evaluate(id => V.db.tasks.find(k => k.id === id), id);
    assert.deepEqual([x.status, x.feita.por, x.vistaResp, x.vistaPediu], ["concluida", "Andrey", false, false]);
    // Ricardo: o número sobe, a tarefa aparece concluída por Andrey, e o número volta ao abrir a Hoje
    await como(p, "ricardo"); await t.ir("orcamentos.html");
    assert.equal(await nBadge(), n0 + 1, "conta no número de quem era o responsável");
    await t.ir("hoje.html");
    const l = p.locator("#h-para-mim .tk", { hasText: TXT });
    assert.equal(await l.count(), 1, "aparece em Para mim");
    const txt = await l.innerText();
    assert.match(txt, /Concluída por Andrey/i); assert.doesNotMatch(txt, /\bnova\b/i);
    assert.equal(await l.locator('[data-ta="concluir"]').count(), 0);
    assert.equal(await nBadge(), n0, "abrir a Hoje marca como vista");
    assert.equal(await p.evaluate(id => V.db.tasks.find(k => k.id === id).vistaResp, id), true);
    // na visita seguinte, ela sai
    await t.ir("hoje.html");
    assert.equal(await p.locator("#h-para-mim .tk", { hasText: TXT }).count(), 0, "sai depois");
    // quem pediu continua vendo a conclusão em "Pedi para outros"
    await como(p, "joao"); await t.ir("hoje.html");
    assert.equal(await p.locator("#h-pedi .tk-ver", { hasText: TXT }).count(), 1);
    // concluir a própria tarefa não avisa o responsável
    const id2 = await p.evaluate(TXT => V.criarTarefa({ t: TXT + " b", resp: "João", due: V.off(3), ref: { tipo: "orcamento", id: "ORC-201" } }).tarefa.id, TXT);
    assert.equal(await p.evaluate(id => V.concluirTarefa(id).ok && V.db.tasks.find(k => k.id === id).vistaResp, id2), true);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("21.10 entrar.html diz \"com perfis diferentes\" (dois usuários têm o mesmo perfil)", async () => {
  const t = await abrir("entrar.html", { usuario: null });
  try {
    await t.page.waitForSelector(".hint");
    const hint = await t.page.locator(".hint").innerText();
    assert.match(hint, /com perfis diferentes/); assert.doesNotMatch(hint, /cada um com um perfil/);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});
