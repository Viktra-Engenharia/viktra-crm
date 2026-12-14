import { test } from "node:test";
import assert from "node:assert/strict";
import { abrir } from "./helpers.mjs";

const confirmar = p => p.locator(".modal .foot .btn:not(.ghost)").click();
const toast = (p, txt) => p.locator(".toast").filter({ hasText: txt }).first().waitFor({ timeout: 3000 });
const limpaToasts = p => p.evaluate(() => document.querySelectorAll(".toast").forEach(t => t.remove()));
const como = (p, u) => p.evaluate(u => { V.login(u); }, u);
const off = (p, n) => p.evaluate(n => V.off(n), n);
/* o número ao lado de "Hoje" (null = não aparece) */
const badge = async p => { const b = p.locator('.side nav a[href$="hoje.html"] .badge'); return (await b.count()) ? { n: Number((await b.innerText()).trim()), aria: await b.getAttribute("aria-label") } : null; };
const nBadge = async p => (await badge(p) || { n: 0 }).n;
const hist = (p, ref) => p.evaluate(ref => V.db.hist.filter(h => h.ref === ref && h.label.startsWith("Tarefa")).map(h => [h.label, h.to, h.who]), ref);
const tarefa = (p, texto) => p.evaluate(texto => V.db.tasks.find(t => t.t === texto) || null, texto);
const linha = (p, texto, raiz = "#page") => p.locator(`${raiz} .tk`, { hasText: texto });
const estado = p => p.evaluate(() => JSON.stringify([V.db.tasks, V.db.hist.length, V.db.seq]));
/* preenche o formulário "Nova tarefa" aberto e envia */
async function pedir(p, { t, resp, due }) {
  await p.waitForSelector(".modal");
  await p.fill(".modal [name=t]", t);
  if (resp) await p.selectOption(".modal [name=resp]", resp);
  if (due) await p.fill(".modal [name=due]", due);
  await confirmar(p);
  await p.waitForSelector(".modal", { state: "detached" });
}
const mais = async (row, acao) => { await row.locator("summary").click(); await row.locator(`[data-ta="${acao}"]`).click(); };
/* tarefa pronta para injetar no banco (aberta, vista pelos dois); use dentro de page.evaluate */
const MK = `const MK = o => Object.assign({ id: ++V.db.seq.tk, t: "Tarefa de teste", pediu: "João", resp: "Ricardo", due: V.off(2), status: "a_fazer", ref: { tipo: "orcamento", id: "ORC-201" }, reuniao: null, criada: V.now(), feita: null, vistaResp: true, vistaPediu: true, arq: null }, o);`;
const injeta = (p, corpo) => p.evaluate(`(() => { ${MK} ${corpo} V.save(); })()`);

test("01.04.1 criar guarda descrição, solicitante, responsável, prazo, status e registro relacionado", async () => {
  const t = await abrir("hoje.html");
  try {
    const p = t.page;
    const r = await p.evaluate(() => {
      const antes = V.db.tasks.length, seq = V.db.seq.tk;
      const res = V.criarTarefa({ t: "  Conferir o quadro de medição  ", resp: "Ricardo", due: V.off(3), ref: { tipo: "orcamento", id: "ORC-201" } });
      const x = V.db.tasks[V.db.tasks.length - 1], propria = V.criarTarefa({ t: "Lembrete meu", resp: "João", due: V.off(0), ref: { tipo: "cliente", id: "4" } });
      return { ok: res.ok, x, n: V.db.tasks.length - antes, seq: V.db.seq.tk - seq, propria: V.db.tasks[V.db.tasks.length - 1], okP: propria.ok, hoje: V.off(0), tres: V.off(3) };
    });
    assert.equal(r.ok, true); assert.equal(r.okP, true); assert.equal(r.n, 2); assert.equal(r.seq, 2);
    assert.deepEqual(Object.keys(r.x).sort(), ["arq", "criada", "due", "feita", "id", "pediu", "ref", "resp", "reuniao", "status", "t", "vistaPediu", "vistaResp"]);
    const { id, criada, ...resto } = r.x;
    assert.ok(Number.isInteger(id)); assert.match(criada, /^\d{4}-\d\d-\d\dT\d\d:\d\d$/);
    assert.deepEqual(resto, { t: "Conferir o quadro de medição", pediu: "João", resp: "Ricardo", due: r.tres, status: "a_fazer", ref: { tipo: "orcamento", id: "ORC-201" }, reuniao: null, feita: null, vistaResp: false, vistaPediu: true, arq: null });
    // pedir para si mesmo: nasce vista para os dois; o código do cliente vira número; hoje é prazo válido
    assert.equal(r.propria.vistaResp, true); assert.equal(r.propria.vistaPediu, true); assert.deepEqual(r.propria.ref, { tipo: "cliente", id: 4 }); assert.equal(r.propria.due, r.hoje);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.04.1 criar recusa sem descrição, sem responsável ativo, sem prazo, prazo passado e registro inexistente, sem mudar nada", async () => {
  const t = await abrir("hoje.html");
  try {
    const p = t.page, antes = await estado(p);
    const r = await p.evaluate(() => {
      const ok = { t: "Algo", resp: "Ricardo", due: V.off(1), ref: { tipo: "orcamento", id: "ORC-201" } }, c = d => { const x = V.criarTarefa(d); return [x.ok, x.erro, x.campo]; };
      return {
        vazio: c({ ...ok, t: "" }), espacos: c({ ...ok, t: "    " }),
        semResp: c({ ...ok, resp: "" }), inativo: c({ ...ok, resp: "Fulano de Fora" }),
        semPrazo: c({ ...ok, due: "" }), invalido: c({ ...ok, due: "2026-02-30" }), ontem: c({ ...ok, due: V.off(-1) }),
        semRef: c({ ...ok, ref: null }), tipoRuim: c({ ...ok, ref: { tipo: "reuniao", id: 1 } }), semId: c({ ...ok, ref: { tipo: "lead", id: "" } }),
        orc: c({ ...ok, ref: { tipo: "orcamento", id: "ORC-999" } }), lead: c({ ...ok, ref: { tipo: "lead", id: "LEAD-999" } }), cli: c({ ...ok, ref: { tipo: "cliente", id: 9999 } }), proj: c({ ...ok, ref: { tipo: "projeto", id: "OBR-0-PRO-01" } }),
      };
    });
    const nao = (k, msg, campo) => assert.deepEqual(r[k], [false, msg, campo], k);
    nao("vazio", "Escreva o que precisa ser feito.", "t"); nao("espacos", "Escreva o que precisa ser feito.", "t");
    nao("semResp", "Escolha quem vai fazer a tarefa.", "resp"); nao("inativo", "O responsável precisa ser uma pessoa ativa da equipe.", "resp");
    nao("semPrazo", "Informe o prazo da tarefa.", "due"); nao("invalido", "Informe um prazo válido.", "due"); nao("ontem", "O prazo não pode ser antes de hoje.", "due");
    const escolha = "Escolha o registro relacionado: lead, prospect ou cliente, orçamento ou projeto.";
    nao("semRef", escolha, "tipo"); nao("tipoRuim", escolha, "tipo"); nao("semId", "Escolha o registro relacionado.", "rid");
    for (const k of ["orc", "lead", "cli", "proj"]) nao(k, "O registro relacionado não foi encontrado. Escolha outro.", "rid");
    assert.equal(await estado(p), antes, "nenhuma recusa mexe nos dados nem gasta número");
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.04.1 cada função recusa tarefa inexistente e, sem usuário, não muda nada", async () => {
  const t = await abrir("hoje.html");
  try {
    const p = t.page;
    const inexistente = await p.evaluate(() => {
      const c = x => [x.ok, x.erro];
      return [c(V.iniciarTarefa(9999)), c(V.concluirTarefa(9999)), c(V.reabrirTarefa(9999, "motivo")), c(V.reatribuirTarefa(9999, "Ricardo", V.off(1))), c(V.verTarefa(9999))];
    });
    for (const x of inexistente) assert.deepEqual(x, [false, "Tarefa não encontrada."]);
    const sem = await p.evaluate(() => {
      const antes = JSON.stringify([V.db.tasks, V.db.hist.length, V.db.seq]);
      Object.keys(sessionStorage).filter(k => k.endsWith("-sessao")).forEach(k => sessionStorage.removeItem(k));
      Object.keys(localStorage).filter(k => k.endsWith("-sessao")).forEach(k => localStorage.removeItem(k));
      const id = V.db.tasks[0].id, c = x => [x.ok, x.erro];
      const out = [c(V.criarTarefa({ t: "Algo", resp: "Ricardo", due: V.off(1), ref: { tipo: "orcamento", id: "ORC-201" } })), c(V.iniciarTarefa(id)), c(V.concluirTarefa(id)), c(V.reabrirTarefa(id, "motivo")), c(V.reatribuirTarefa(id, "Ricardo", V.off(1))), c(V.verTarefa(id))];
      return { out, igual: JSON.stringify([V.db.tasks, V.db.hist.length, V.db.seq]) === antes };
    });
    for (const x of sem.out) assert.deepEqual(x, [false, "Entre de novo para continuar."]);
    assert.ok(sem.igual, "nada mudou");
  } finally { await t.fechar(); }
});

test("01.04.1 e 01.04.7 status e histórico: iniciar, concluir (quem e quando), reabrir com motivo e passar para outra pessoa", async () => {
  const t = await abrir("orcamento.html?id=ORC-201");
  try {
    const p = t.page, antes = (await hist(p, "ORC-201")).length;
    const id = await p.evaluate(() => V.criarTarefa({ t: "Validar o diagrama unifilar", resp: "Ricardo", due: V.off(2), ref: { tipo: "orcamento", id: "ORC-201" } }).tarefa.id);
    await como(p, "ricardo");
    const r = await p.evaluate(id => {
      const c = x => [x.ok, x.erro || "", x.campo || ""], x = () => V.db.tasks.find(q => q.id === id), snap = () => ({ status: x().status, feita: x().feita, vr: x().vistaResp, vp: x().vistaPediu, resp: x().resp, due: x().due });
      const out = {};
      out.iniciar = c(V.iniciarTarefa(id)); out.andamento = snap(); out.iniciar2 = c(V.iniciarTarefa(id));
      out.reabrirAberta = c(V.reabrirTarefa(id, "motivo")); out.concluir = c(V.concluirTarefa(id)); out.concluida = snap();
      out.concluir2 = c(V.concluirTarefa(id)); out.iniciarFeita = c(V.iniciarTarefa(id)); out.passarFeita = c(V.reatribuirTarefa(id, "Jessica", V.off(2)));
      out.semMotivo = c(V.reabrirTarefa(id, "   ")); out.reabrir = c(V.reabrirTarefa(id, " faltou o selo da ART ")); out.reaberta = snap();
      out.passarPassado = c(V.reatribuirTarefa(id, "Jessica", V.off(-1))); out.passarSemPrazo = c(V.reatribuirTarefa(id, "Jessica", "")); out.passarInativo = c(V.reatribuirTarefa(id, "Fulano", V.off(2)));
      out.passarSemMudar = c(V.reatribuirTarefa(id, "Ricardo", x().due)); out.passar = c(V.reatribuirTarefa(id, "Jessica", V.off(5))); out.passada = snap();
      out.hoje = V.off(0); out.fmt = [V.fmtDate(out.reaberta.due), V.fmtDate(V.off(5))];
      return out;
    }, id);
    assert.deepEqual(r.iniciar, [true, "", ""]); assert.equal(r.andamento.status, "andamento");
    assert.deepEqual(r.iniciar2.slice(0, 2), [false, "Essa tarefa já está em andamento."]);
    assert.deepEqual(r.reabrirAberta.slice(0, 2), [false, "Só dá para reabrir uma tarefa concluída."]);
    assert.equal(r.concluir[0], true); assert.equal(r.concluida.status, "concluida");
    assert.equal(r.concluida.feita.por, "Ricardo"); assert.match(r.concluida.feita.em, /^\d{4}-\d\d-\d\dT\d\d:\d\d$/); assert.equal(r.concluida.feita.em.slice(0, 10), r.hoje);
    assert.equal(r.concluida.vp, false, "quem pediu ainda não viu a conclusão");
    assert.deepEqual(r.concluir2.slice(0, 2), [false, "Essa tarefa já está concluída."]);
    assert.equal(r.iniciarFeita[0], false); assert.deepEqual(r.passarFeita.slice(0, 2), [false, "Reabra a tarefa antes de passar para outra pessoa."]);
    assert.deepEqual(r.semMotivo, [false, "Escreva o motivo para reabrir a tarefa.", "motivo"]);
    assert.equal(r.reabrir[0], true); assert.deepEqual(r.reaberta, { status: "a_fazer", feita: null, vr: true, vp: false, resp: "Ricardo", due: r.reaberta.due });
    assert.deepEqual(r.passarPassado, [false, "O prazo não pode ser antes de hoje.", "due"]); assert.deepEqual(r.passarSemPrazo, [false, "Informe o prazo da tarefa.", "due"]);
    assert.deepEqual(r.passarInativo, [false, "O responsável precisa ser uma pessoa ativa da equipe.", "resp"]);
    assert.deepEqual(r.passarSemMudar.slice(0, 2), [false, "Escolha outra pessoa ou outro prazo."]);
    assert.equal(r.passar[0], true); assert.deepEqual({ ...r.passada, due: "" }, { status: "a_fazer", feita: null, vr: false, vp: false, resp: "Jessica", due: "" }, "passar zera o visto de quem recebeu");
    assert.deepEqual((await hist(p, "ORC-201")).slice(antes), [
      ["Tarefa", "pedida a Ricardo: Validar o diagrama unifilar", "João"], ["Tarefa", "iniciada: Validar o diagrama unifilar", "Ricardo"], ["Tarefa", "concluída: Validar o diagrama unifilar", "Ricardo"],
      ["Tarefa", "reaberta: faltou o selo da ART", "Ricardo"], ["Tarefa", "passada de Ricardo para Jessica: Validar o diagrama unifilar", "Ricardo"], ["Tarefa", `prazo de ${r.fmt[0]} para ${r.fmt[1]}: Validar o diagrama unifilar`, "Ricardo"],
    ]);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.04.6 Ok, vi: só quem pediu, só depois de concluída; concluir por quem pediu ou pedir para si mesmo não pede confirmação", async () => {
  const t = await abrir("hoje.html");
  try {
    const p = t.page;
    const r = await p.evaluate(() => {
      const ref = { tipo: "cliente", id: 4 }, c = x => [x.ok, x.erro || ""], f = (resp, ex) => V.criarTarefa({ t: "T " + Math.random(), resp, due: V.off(2), ref, ...ex }).tarefa;
      const a = f("Ricardo"), propria = f("João"), semConcluir = f("Ricardo");
      V.concluirTarefa(propria.id);           // João pediu para si mesmo e concluiu
      const porMim = f("Ricardo"); V.concluirTarefa(porMim.id); // João pediu a Ricardo e ele mesmo concluiu
      V.login("ricardo"); V.concluirTarefa(a.id);
      const outroConcluiu = V.criarTarefa({ t: "Auto", resp: "Ricardo", due: V.off(2), ref }).tarefa; V.concluirTarefa(outroConcluiu.id); /* Ricardo pediu a si mesmo */
      V.login("jessica"); const ela = c(V.verTarefa(a.id)); V.login("ricardo"); const ele = c(V.verTarefa(a.id));
      V.login("joao"); const antes = V.db.tasks.find(x => x.id === a.id).vistaPediu, naoConcluida = c(V.verTarefa(semConcluir.id)), ok = c(V.verTarefa(a.id)), depois = V.db.tasks.find(x => x.id === a.id).vistaPediu, de = c(V.verTarefa(a.id));
      const g = id => V.db.tasks.find(x => x.id === id).vistaPediu;
      return { ela, ele, antes, naoConcluida, ok, depois, de, propria: g(propria.id), porMim: g(porMim.id), auto: g(outroConcluiu.id) };
    });
    assert.deepEqual(r.ela, [false, "Só quem pediu a tarefa confirma que viu a conclusão."]); assert.deepEqual(r.ele, r.ela);
    assert.equal(r.antes, false); assert.deepEqual(r.naoConcluida, [false, "A tarefa ainda não foi concluída."]); assert.deepEqual(r.ok, [true, ""]); assert.equal(r.depois, true); assert.deepEqual(r.de, [true, ""], "confirmar de novo não faz mal");
    assert.deepEqual([r.propria, r.porMim, r.auto], [true, true, true]);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.04.2 cada tipo de registro mostra a tarefa na sua página e guarda o histórico no registro", async () => {
  const t = await abrir("leads.html");
  try {
    const p = t.page, quando = await off(p, 2);
    // lead (na linha do lead, na tela de leads)
    await p.click('[data-tn="LEAD-026"]'); await pedir(p, { t: "Ligar de novo para a Fernanda", resp: "Ricardo", due: quando });
    assert.match(await p.locator('tr:has(td .code:text-is("LEAD-026"))').innerText(), /Ligar de novo para a Fernanda[\s\S]*Ricardo · prazo/);
    // prospect (cliente), orçamento e projeto
    for (const [url, texto, ref] of [["cliente.html?id=4", "Mandar a conta de luz do Carlos", "PSP-142"], ["orcamento.html?id=ORC-205", "Pedir as medidas da piscina ao cliente", "ORC-205"], ["projeto.html?id=OBR-110-PRO-02", "Marcar a vistoria da padaria", "OBR-110-PRO-02"]]) {
      await t.ir(url); await p.click("#tk-card #nt"); await pedir(p, { t: texto, resp: "Ricardo", due: quando });
      const l = linha(p, texto, "#tk-card");
      assert.equal(await l.count(), 1, url);
      assert.match(await l.innerText(), /Ricardo · prazo/); assert.match(await l.innerText(), new RegExp(`prazo ${(await p.evaluate(d => V.fmtDate(d), quando)).replace(/ /g, "\\s")}`));
      assert.equal(await l.locator("a").count(), 0, "sem link para a própria página");
      assert.deepEqual((await hist(p, ref)).slice(-1), [["Tarefa", `pedida a Ricardo: ${texto}`, "João"]]);
    }
    // a aba Evolução do orçamento mostra a linha
    await t.ir("orcamento.html?id=ORC-205"); await p.click('[data-tab="hist"]');
    assert.match(await p.locator("#page table").innerText(), /pedida a Ricardo: Pedir as medidas da piscina ao cliente/);
    assert.equal(await p.evaluate(() => V.db.hist.filter(h => h.ref === "LEAD-026" && h.label === "Tarefa").length), 1);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.04.2 a página do cliente mostra também as tarefas dos orçamentos e dos projetos dele, e só dele", async () => {
  const t = await abrir("cliente.html?id=3");
  try {
    const p = t.page;
    await p.evaluate(() => { const ref = (tipo, id) => ({ tipo, id }), q = V.off(3);
      V.criarTarefa({ t: "Tarefa do cliente Padaria", resp: "Ricardo", due: q, ref: ref("cliente", 3) });
      V.criarTarefa({ t: "Tarefa do orçamento da padaria", resp: "Ricardo", due: q, ref: ref("orcamento", "ORC-214") });
      V.criarTarefa({ t: "Tarefa do projeto da padaria", resp: "Ricardo", due: q, ref: ref("projeto", "OBR-110-PRO-02") });
      V.criarTarefa({ t: "Tarefa de outro cliente", resp: "Ricardo", due: q, ref: ref("cliente", 4) }); });
    await t.ir("cliente.html?id=3");
    const txt = await p.locator("#tk-card").innerText();
    for (const x of ["Tarefa do cliente Padaria", "Tarefa do orçamento da padaria", "Tarefa do projeto da padaria"]) assert.match(txt, new RegExp(x));
    assert.doesNotMatch(txt, /Tarefa de outro cliente/);
    await t.ir("orcamento.html?id=ORC-214"); assert.doesNotMatch(await p.locator("#tk-card").innerText(), /projeto da padaria|do cliente Padaria/);
    assert.match(await p.locator("#tk-card").innerText(), /Tarefa do orçamento da padaria/);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.04.2 a tarefa sem registro fixo escolhe tipo e registro; sem escolher, o formulário recusa e fica aberto", async () => {
  const t = await abrir("hoje.html");
  try {
    const p = t.page;
    await p.click("#nt");
    await p.fill(".modal [name=t]", "Revisar a proposta do hotel");
    await limpaToasts(p); await confirmar(p); await toast(p, "Escolha o registro relacionado");
    assert.equal(await p.locator(".modal").count(), 1); assert.equal(await p.evaluate(() => document.activeElement.name), "tipo");
    await p.selectOption(".modal [name=tipo]", "orcamento");
    assert.ok((await p.locator(".modal [name=rid] option").allInnerTexts()).some(x => /ORC-203/.test(x)));
    await limpaToasts(p); await confirmar(p); await toast(p, "Escolha o registro relacionado");
    assert.equal(await p.evaluate(() => document.activeElement.name), "rid");
    await p.selectOption(".modal [name=rid]", "ORC-203");
    await p.selectOption(".modal [name=resp]", "Andrey"); await p.fill(".modal [name=due]", await off(p, -1));
    await limpaToasts(p); await confirmar(p); await toast(p, "O prazo não pode ser antes de hoje");
    assert.equal(await p.evaluate(() => document.activeElement.name), "due");
    await p.fill(".modal [name=due]", await off(p, 4)); await confirmar(p); await p.waitForSelector(".modal", { state: "detached" });
    assert.deepEqual(await tarefa(p, "Revisar a proposta do hotel").then(x => [x.ref, x.resp, x.pediu]), [{ tipo: "orcamento", id: "ORC-203" }, "Andrey", "João"]);
    // projeto e lead aparecem nas listas do formulário
    await p.click("#nt"); await p.selectOption(".modal [name=tipo]", "projeto");
    assert.ok((await p.locator(".modal [name=rid] option").allInnerTexts()).some(x => /OBR-110-PRO-02/.test(x)));
    await p.selectOption(".modal [name=tipo]", "lead");
    assert.ok((await p.locator(".modal [name=rid] option").allInnerTexts()).some(x => /LEAD-026/.test(x)));
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.04.3 Para mim lista todas as tarefas abertas da pessoa, das duas áreas, sem corte de dias e com as atrasadas primeiro", async () => {
  const t = await abrir("hoje.html");
  try {
    const p = t.page;
    await p.evaluate(() => { const q = V.off(40);
      V.criarTarefa({ t: "Tarefa de projeto para o João", resp: "João", due: q, ref: { tipo: "projeto", id: "OBR-110-PRO-02" } });
      V.criarTarefa({ t: "Tarefa de lead para o João", resp: "João", due: V.off(0), ref: { tipo: "lead", id: "LEAD-026" } }); });
    const esperado = await p.evaluate(() => V.db.tasks.filter(x => x.resp === "João" && x.status !== "concluida" && !x.arq).sort((a, b) => a.due.localeCompare(b.due) || a.id - b.id).map(x => x.id));
    assert.ok(esperado.length >= 3);
    for (const url of ["hoje.html", "pv-hoje.html"]) {
      await t.ir(url);
      assert.deepEqual(await p.locator("#h-para-mim .tk").evaluateAll(l => l.map(x => Number(x.dataset.tk))), esperado, url);
      assert.match(await p.locator("#h-para-mim").innerText(), /Tarefa de projeto para o João/);
      // o escopo "Meus" não esconde as minhas
      await p.click('[data-s="meus"]'); assert.equal(await p.locator("#h-para-mim .tk").count(), esperado.length, url);
    }
    // outra pessoa não vê as do João em "Para mim"
    await como(p, "vitor"); await t.ir("hoje.html"); assert.equal(await p.locator("#h-para-mim .tk").count(), 0); assert.match(await p.locator("#h-para-mim").innerText(), /Nenhuma tarefa para você/);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.04.4 Pedi para outros mostra o que pedi com situação e atraso, e as concluídas que ainda não vi", async () => {
  const t = await abrir("hoje.html");
  try {
    const p = t.page;
    await injeta(p, `V.db.tasks.push(MK({ t: "Pedido atrasado do João", resp: "Jessica", due: V.off(-3), status: "andamento", ref: { tipo: "projeto", id: "OBR-110-PRO-02" } }));
      V.db.tasks.push(MK({ t: "Pedido arquivado do João", resp: "Jessica", due: V.off(-3), arq: { em: V.off(0), por: "João", mot: "teste" } }));
      V.db.tasks.push(MK({ t: "Pedido para mim mesmo", resp: "João" }));`);
    for (const url of ["hoje.html", "pv-hoje.html"]) {
      await t.ir(url);
      const bloco = p.locator("#h-pedi");
      const txt = await bloco.innerText();
      assert.match(txt, /Validar a solução técnica antes de fechar/); assert.match(txt, /Mandar o relatório da visita da fazenda/); assert.match(txt, /Pedido atrasado do João/);
      assert.doesNotMatch(txt, /Pedido arquivado/); assert.doesNotMatch(txt, /Pedido para mim mesmo/, "o que pedi para mim fica em Para mim");
      assert.match(await linha(p, "Validar a solução técnica", "#h-pedi").innerText(), /A fazer/i);
      const atras = await linha(p, "Pedido atrasado do João", "#h-pedi").innerText();
      assert.match(atras, /Em andamento/i); assert.match(atras, /Atrasada há 3 dias/i); assert.match(atras, /pedida por João para Jessica/);
      const feita = await linha(p, "Mandar o relatório da visita da fazenda", "#h-pedi").innerText();
      assert.match(feita, /Concluída/i); assert.match(feita, /por Jessica em/); assert.equal(await linha(p, "Mandar o relatório", "#h-pedi").locator('[data-ta="ver"]').count(), 1);
      assert.match(await p.locator("#h-para-mim").innerText(), /Pedido para mim mesmo/);
    }
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.04.3 Da equipe só aparece com Todos, não repete as minhas nem as que pedi e respeita a área de cada tipo de registro", async () => {
  const t = await abrir("hoje.html", { usuario: "vitor" });
  try {
    const p = t.page;
    await injeta(p, `const q = V.off(1);
      V.db.tasks.push(MK({ t: "Eq lead", pediu: "Jessica", resp: "Andrey", ref: { tipo: "lead", id: "LEAD-026" } }));
      V.db.tasks.push(MK({ t: "Eq orçamento", pediu: "Jessica", resp: "Andrey", ref: { tipo: "orcamento", id: "ORC-202" } }));
      V.db.tasks.push(MK({ t: "Eq projeto", pediu: "Jessica", resp: "Andrey", ref: { tipo: "projeto", id: "OBR-110-PRO-02" } }));
      V.db.tasks.push(MK({ t: "Eq cliente", pediu: "Jessica", resp: "Andrey", ref: { tipo: "cliente", id: 3 } }));
      V.db.tasks.push(MK({ t: "Eq pedida por mim", pediu: "Vitor", resp: "Andrey", ref: { tipo: "cliente", id: 3 } }));
      V.db.tasks.push(MK({ t: "Eq minha", pediu: "Andrey", resp: "Vitor", ref: { tipo: "cliente", id: 3 } }));
      V.db.tasks.push(MK({ t: "Eq concluída", pediu: "Jessica", resp: "Andrey", status: "concluida", feita: { em: V.now(), por: "Andrey" }, ref: { tipo: "cliente", id: 3 } }));
      V.db.tasks.push(MK({ t: "Eq registro arquivado", pediu: "Jessica", resp: "Andrey", ref: { tipo: "orcamento", id: "ORC-203" } })); V.deal("ORC-203").arq = { em: V.off(0), por: "Vitor", mot: "teste" };`);
    const dos = async url => { await t.ir(url); const l = await p.locator("#h-equipe .tk .tk-t").allInnerTexts(); return l.filter(x => x.startsWith("Eq ")).sort(); };
    assert.deepEqual(await dos("hoje.html"), ["Eq cliente", "Eq lead", "Eq orçamento"], "comercial: lead, orçamento e cliente");
    assert.deepEqual(await dos("pv-hoje.html"), ["Eq cliente", "Eq projeto"], "pós-venda: projeto e cliente");
    assert.match(await p.locator("#h-para-mim").innerText(), /Eq minha/); assert.match(await p.locator("#h-pedi").innerText(), /Eq pedida por mim/);
    assert.doesNotMatch(await p.locator("#h-equipe").innerText(), /Eq minha|Eq pedida por mim/);
    // Meus: o bloco some
    await p.click('[data-s="meus"]'); assert.equal(await p.locator("#h-equipe").count(), 0);
    await p.click('[data-s="todos"]'); assert.equal(await p.locator("#h-equipe").count(), 1);
    // quem é dono de uma das tarefas não a vê duas vezes
    await como(p, "andrey"); await t.ir("hoje.html");
    assert.equal(await p.locator("#page .tk", { hasText: "Eq lead" }).count(), 1);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.04.5 o número ao lado de Hoje conta tarefas novas, atrasadas e concluídas não vistas, cada uma uma vez só, e some quando zera", async () => {
  const t = await abrir("orcamentos.html", { usuario: "vitor" });
  try {
    const p = t.page;
    assert.equal(await badge(p), null, "sem tarefas, sem número");
    await injeta(p, `
      V.db.tasks.push(MK({ t: "n1 nova e atrasada", pediu: "João", resp: "Vitor", due: V.off(-2), vistaResp: false }));
      V.db.tasks.push(MK({ t: "n2 pedi e atrasou", pediu: "Vitor", resp: "Ricardo", due: V.off(-1) }));
      V.db.tasks.push(MK({ t: "n3 concluída que não vi", pediu: "Vitor", resp: "Ricardo", status: "concluida", feita: { em: V.now(), por: "Ricardo" }, vistaPediu: false }));
      V.db.tasks.push(MK({ t: "n4 minha, pedi para mim, atrasada", pediu: "Vitor", resp: "Vitor", due: V.off(-1) }));
      V.db.tasks.push(MK({ t: "n5 arquivada atrasada", pediu: "Vitor", resp: "Vitor", due: V.off(-5), arq: { em: V.off(0), por: "Vitor", mot: "x" } }));
      V.db.tasks.push(MK({ t: "n6 de outros", pediu: "Ricardo", resp: "João", due: V.off(-3), vistaResp: false }));
      V.db.tasks.push(MK({ t: "n7 concluída que outro pediu", pediu: "Ricardo", resp: "João", status: "concluida", feita: { em: V.now(), por: "João" }, vistaPediu: false }));
      V.db.tasks.push(MK({ t: "n8 em dia e vista", pediu: "João", resp: "Vitor", due: V.off(5) }));
      V.db.tasks.push(MK({ t: "n9 concluída e já vista", pediu: "Vitor", resp: "Ricardo", status: "concluida", feita: { em: V.now(), por: "Ricardo" }, vistaPediu: true }));`);
    await t.ir("orcamentos.html");
    const b = await badge(p);
    assert.deepEqual(b, { n: 4, aria: "4 tarefas pedem atenção" });
    assert.equal(await p.evaluate(() => V.avisosTarefas("Vitor")), 4);
    // o mesmo conjunto visto por Ricardo: n2 (atrasada), n6 e n7 (pediu) e a tarefa nova de exemplo
    assert.equal(await p.evaluate(() => V.avisosTarefas("Ricardo")), 4);
    // abrir a Hoje não muda o que ainda é atrasado: a tarefa n1 era nova e atrasada
    await t.ir("hoje.html"); assert.equal(await nBadge(p), 4);
    assert.equal(await p.evaluate(() => V.db.tasks.find(x => x.t === "n1 nova e atrasada").vistaResp), true);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.04.5 abrir a Hoje marca as novas como vistas: o número desce, mas nesta visita elas aparecem com a etiqueta nova", async () => {
  const t = await abrir("orcamentos.html", { usuario: "ricardo" });
  try {
    const p = t.page;
    assert.deepEqual(await badge(p), { n: 1, aria: "1 tarefa pede atenção" }, "a tarefa de exemplo que o João pediu");
    await t.ir("hoje.html");
    assert.equal(await badge(p), null, "visto, em dia: o número some");
    const l = linha(p, "Validar a solução técnica", "#h-para-mim");
    assert.equal(await l.locator(".tag", { hasText: /^nova$/i }).count(), 1);
    assert.equal(await p.evaluate(() => V.db.tasks.find(x => x.resp === "Ricardo").vistaResp), true);
    await p.click('[data-s="meus"]'); assert.equal(await linha(p, "Validar a solução técnica", "#h-para-mim").locator(".tag", { hasText: /^nova$/i }).count(), 1, "continua marcada enquanto a tela está aberta");
    await t.ir("hoje.html"); assert.equal(await linha(p, "Validar a solução técnica", "#h-para-mim").locator(".tag", { hasText: /^nova$/i }).count(), 0, "na visita seguinte já não é nova");
    await t.ir("pv-hoje.html"); assert.equal(await badge(p), null);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.04.5 o número aparece nas duas áreas e se atualiza sem recarregar: após cada ação e quando outra pessoa salva", async () => {
  const t = await abrir("hoje.html");
  try {
    const p = t.page;
    assert.deepEqual(await badge(p), { n: 2, aria: "2 tarefas pedem atenção" }, "João: uma nova e atrasada que o Andrey pediu + uma concluída por Jessica");
    await t.ir("pv-hoje.html"); assert.equal(await nBadge(p), 2);
    await t.ir("hoje.html");
    // Ok, vi desce um; concluir a atrasada (que era dele) desce outro e o número some
    await linha(p, "Mandar o relatório da visita da fazenda", "#h-pedi").locator('[data-ta="ver"]').click();
    await p.waitForFunction(() => document.querySelector(".side nav .badge").textContent.trim() === "1");
    await linha(p, "Conferir a economia", "#h-para-mim").locator('[data-ta="concluir"]').click();
    await p.waitForFunction(() => !document.querySelector(".side nav .badge"));
    // outra pessoa pede algo ao João, em outra aba: o número aparece sozinho numa tela que não é a Hoje
    await t.ir("orcamentos.html"); assert.equal(await badge(p), null);
    const b = await p.context().newPage();
    await b.goto(new URL("orcamento.html?id=ORC-201", p.url()).href);
    await b.evaluate(() => { V.login("ricardo"); V.criarTarefa({ t: "Pedido vindo de outra aba", resp: "João", due: V.off(2), ref: { tipo: "orcamento", id: "ORC-201" } }); });
    await p.waitForFunction(() => { const x = document.querySelector(".side nav .badge"); return x && x.textContent.trim() === "1"; }, null, { timeout: 5000 });
    // com a Hoje aberta, a tarefa nova aparece sozinha, marcada como nova, e já conta como vista
    await t.ir("hoje.html"); assert.equal(await badge(p), null);
    await b.evaluate(() => { V.criarTarefa({ t: "Segundo pedido de outra aba", resp: "João", due: V.off(2), ref: { tipo: "orcamento", id: "ORC-201" } }); });
    await p.waitForSelector('#h-para-mim .tk:has-text("Segundo pedido de outra aba")', { timeout: 6000 });
    assert.equal(await nBadge(p), 0, "a Hoje aberta já marcou a tarefa como vista");
    assert.equal(await linha(p, "Segundo pedido de outra aba", "#h-para-mim").locator(".tag", { hasText: /^nova$/i }).count(), 1);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.04.5 pedir para si mesmo ou concluir o que você mesmo pediu não avisa você; quando outra pessoa conclui, avisa", async () => {
  const t = await abrir("hoje.html");
  try {
    const p = t.page;
    const r = await p.evaluate(() => {
      const ref = { tipo: "orcamento", id: "ORC-201" }, n = () => V.avisosTarefas("João"), n0 = n(), out = { n0 };
      const a = V.criarTarefa({ t: "Para mim mesmo", resp: "João", due: V.off(0), ref }).tarefa; out.criou = n();
      V.concluirTarefa(a.id); out.concluiu = n();
      const b = V.criarTarefa({ t: "Pedi e concluí eu", resp: "Ricardo", due: V.off(2), ref }).tarefa; V.concluirTarefa(b.id); out.euConclui = n();
      const c = V.criarTarefa({ t: "Pedi e ele concluiu", resp: "Ricardo", due: V.off(2), ref }).tarefa; V.login("ricardo"); V.concluirTarefa(c.id); V.login("joao"); out.outroConclui = n();
      V.verTarefa(c.id); out.visto = n();
      return out;
    });
    assert.deepEqual(r, { n0: 2, criou: 2, concluiu: 2, euConclui: 2, outroConclui: 3, visto: 2 });
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.04.6 João pede a Ricardo no ORC-201, Ricardo conclui em outra sessão, João vê o número, o destaque e clica em Ok, vi", async () => {
  const t = await abrir("orcamento.html?id=ORC-201");
  try {
    const p = t.page, n0 = await nBadge(p);
    await p.click("#nt"); await pedir(p, { t: "Conferir a ART do galpão", resp: "Ricardo", due: await off(p, 3) });
    assert.equal(await nBadge(p), n0, "quem pede não é avisado do próprio pedido");
    assert.match(await linha(p, "Conferir a ART do galpão", "#tk-card").innerText(), /Ricardo · prazo/);
    // Ricardo, em outra sessão: vê o número, abre a Hoje, conclui
    await como(p, "ricardo"); await t.ir("orcamentos.html");
    assert.equal(await nBadge(p), 2, "a tarefa de exemplo e a nova");
    await t.ir("hoje.html"); assert.equal(await badge(p), null);
    const l = linha(p, "Conferir a ART do galpão", "#h-para-mim");
    assert.match(await l.innerText(), /pedida por João para Ricardo/); assert.match(await l.innerText(), /ORC-201/);
    await l.locator('[data-ta="concluir"]').click(); await toast(p, "Tarefa concluída");
    assert.equal(await linha(p, "Conferir a ART do galpão", "#h-para-mim").count(), 0, "sai de Para mim");
    const x = await tarefa(p, "Conferir a ART do galpão"), agora = await p.evaluate(() => V.now().slice(0, 10));
    assert.equal(x.status, "concluida"); assert.equal(x.feita.por, "Ricardo"); assert.match(x.feita.em, new RegExp(`^${agora}T\\d\\d:\\d\\d$`)); assert.equal(x.vistaPediu, false);
    // João volta: o número subiu, a tarefa está destacada com quem e quando, e Ok, vi a apaga
    await como(p, "joao"); await t.ir("orcamentos.html");
    assert.equal(await nBadge(p), n0 + 1);
    await t.ir("hoje.html");
    const d = linha(p, "Conferir a ART do galpão", "#h-pedi");
    assert.equal(await d.count(), 1); assert.ok((await d.getAttribute("class")).includes("tk-ver"), "destacada");
    assert.match(await d.innerText(), /Concluída por Ricardo em/i); assert.match(await d.innerText(), /Ok, vi/i);
    assert.equal(await nBadge(p), n0 + 1);
    await d.locator('[data-ta="ver"]').click();
    await p.waitForFunction(n => { const b = document.querySelector(".side nav .badge"); return b && Number(b.textContent) === n; }, n0);
    assert.equal(await linha(p, "Conferir a ART do galpão", "#h-pedi").count(), 0, "depois do Ok, vi a tarefa concluída sai da lista");
    assert.equal(await p.evaluate(() => V.db.tasks.find(q => q.t === "Conferir a ART do galpão").vistaPediu), true);
    // o histórico do orçamento guarda tudo
    await t.ir("orcamento.html?id=ORC-201&tab=hist");
    const tab = await p.locator("#page table").innerText();
    assert.match(tab, /pedida a Ricardo: Conferir a ART do galpão/); assert.match(tab, /concluída: Conferir a ART do galpão/);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.04.7 reabrir (motivo obrigatório) e passar para outra pessoa pela tela, com o histórico no registro", async () => {
  const t = await abrir("hoje.html");
  try {
    const p = t.page, texto = "Mandar o relatório da visita da fazenda";
    const l = () => linha(p, texto, "#h-pedi");
    await mais(l(), "reabrir");
    await limpaToasts(p); await confirmar(p); await toast(p, "Escreva o motivo para reabrir a tarefa");
    assert.equal(await p.locator(".modal").count(), 1); assert.equal(await p.evaluate(() => document.activeElement.name), "motivo");
    await p.fill(".modal [name=motivo]", "faltou o anexo com as fotos"); await confirmar(p); await p.waitForSelector(".modal", { state: "detached" });
    assert.match(await l().innerText(), /A fazer/i); assert.equal(await l().locator('[data-ta="ver"]').count(), 0);
    const x = await tarefa(p, texto); assert.deepEqual([x.status, x.feita, x.vistaResp, x.vistaPediu], ["a_fazer", null, false, false]);
    // passar: sem escolher, prazo vencido, depois certo
    await mais(l(), "passar");
    await limpaToasts(p); await confirmar(p); await toast(p, "Escolha quem vai fazer a tarefa");
    assert.equal(await p.evaluate(() => document.activeElement.name), "resp");
    await p.selectOption(".modal [name=resp]", "Andrey"); await p.fill(".modal [name=due]", await off(p, -1));
    await limpaToasts(p); await confirmar(p); await toast(p, "O prazo não pode ser antes de hoje");
    assert.equal(await p.evaluate(() => document.activeElement.name), "due");
    await p.fill(".modal [name=due]", await off(p, 6)); await confirmar(p); await p.waitForSelector(".modal", { state: "detached" });
    assert.match(await l().innerText(), /pedida por João para Andrey/);
    const y = await tarefa(p, texto); assert.deepEqual([y.resp, y.status, y.vistaResp, y.due], ["Andrey", "a_fazer", false, await off(p, 6)]);
    const fd = d => p.evaluate(d => V.fmtDate(d), d);
    assert.deepEqual((await hist(p, "ORC-204")).slice(-3), [["Tarefa", "reaberta: faltou o anexo com as fotos", "João"], ["Tarefa", `passada de Jessica para Andrey: ${texto}`, "João"], ["Tarefa", `prazo de ${await fd(x.due)} para ${await fd(await off(p, 6))}: ${texto}`, "João"]]);
    // quem recebeu vê o número
    await como(p, "andrey"); await t.ir("orcamentos.html"); assert.ok(await nBadge(p) >= 1);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.04.1 arquivar tira a tarefa das listas e da contagem; registro arquivado não esconde de quem faz nem de quem pediu; registro inexistente não quebra", async () => {
  const t = await abrir("hoje.html");
  try {
    const p = t.page, texto = "Conferir a economia da simulação em 60x com o sócio";
    assert.equal(await nBadge(p), 2);
    await mais(linha(p, texto, "#h-para-mim"), "arquivar");
    await p.fill(".modal [name=mot]", "pedido repetido"); await confirmar(p); await p.waitForSelector(".modal", { state: "detached" });
    assert.equal(await linha(p, texto).count(), 0);
    await p.waitForFunction(() => document.querySelector(".side nav .badge").textContent.trim() === "1");
    const r = await p.evaluate(texto => { const x = V.db.tasks.find(q => q.t === texto); return { arq: x.arq, em: V.tarefasDe("orcamento", "ORC-203").map(q => q.t), para: V.tarefasPara("João").map(q => q.t), h: V.db.hist.filter(h => h.ref === "ORC-203" && h.label === "Tarefa arquivada").map(h => [h.from, h.to, h.who]) }; }, texto);
    assert.equal(r.arq.por, "João"); assert.equal(r.arq.mot, "pedido repetido"); assert.ok(!r.em.includes(texto) && !r.para.includes(texto));
    assert.deepEqual(r.h, [["não", "sim · pedido repetido", "João"]]);
    // operar numa arquivada é recusado
    assert.deepEqual(await p.evaluate(texto => { const x = V.db.tasks.find(q => q.t === texto); const r = V.concluirTarefa(x.id); return [r.ok, r.erro]; }, texto), [false, "Essa tarefa está arquivada."]);

    // registro arquivado: a tarefa continua com quem faz e com quem pediu, e some de Da equipe
    await p.evaluate(() => { V.deal("ORC-201").arq = { em: V.off(0), por: "João", mot: "teste" }; V.save(); });
    await t.ir("hoje.html");
    const pedi = linha(p, "Validar a solução técnica", "#h-pedi"); assert.equal(await pedi.count(), 1); assert.match(await pedi.innerText(), /\(arquivado\)/);
    await como(p, "ricardo"); await t.ir("hoje.html"); assert.equal(await linha(p, "Validar a solução técnica", "#h-para-mim").count(), 1);
    await como(p, "vitor"); await t.ir("hoje.html"); assert.equal(await linha(p, "Validar a solução técnica", "#h-equipe").count(), 0);

    // registro que não existe mais (dado antigo): a lista avisa e a tela não quebra
    await injeta(p, `V.db.tasks.push(MK({ t: "Tarefa de registro sumido", resp: "Vitor", pediu: "Vitor", ref: { tipo: "orcamento", id: "ORC-999" } }));
      V.db.tasks.push(MK({ t: "Tarefa de lead sumido", resp: "Vitor", pediu: "Vitor", ref: { tipo: "lead", id: "LEAD-999" } }));`);
    for (const url of ["hoje.html", "pv-hoje.html", "cliente.html?id=4", "index.html"]) { await t.ir(url); await p.locator("#page").waitFor(); }
    await t.ir("hoje.html");
    assert.match(await linha(p, "Tarefa de registro sumido", "#h-para-mim").innerText(), /registro não encontrado/i);
    assert.match(await linha(p, "Tarefa de lead sumido", "#h-para-mim").innerText(), /registro não encontrado/i);
    await linha(p, "Tarefa de registro sumido", "#h-para-mim").locator('[data-ta="concluir"]').click(); await toast(p, "Tarefa concluída");
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.04.8 itens de ação da reunião são tarefas comuns: criar, listar na reunião, incluir ao editar e aparecer uma única vez na Hoje", async () => {
  const t = await abrir("cliente.html?id=4");
  try {
    const p = t.page, q = await off(p, 2);
    assert.ok(await p.evaluate(() => V.db.meetings.every(m => !("actions" in m))), "nenhuma reunião guarda controle próprio de itens");
    await p.click("#nm");
    await p.fill(".modal [name=notes]", "Cliente quer fechar até o fim do mês.");
    // item sem texto, com prazo vencido e com responsável certo
    await limpaToasts(p); await p.click("#at_add"); await toast(p, "Escreva o que precisa ser feito");
    await p.fill("#at_t", "Enviar a proposta revisada"); await p.selectOption("#at_r", "Ricardo"); await p.fill("#at_d", await off(p, -1));
    await limpaToasts(p); await p.click("#at_add"); await toast(p, "O prazo não pode ser antes de hoje"); assert.equal(await p.evaluate(() => document.activeElement.id), "at_d");
    await p.fill("#at_d", q); await p.click("#at_add");
    assert.match(await p.locator(".modal #acts").innerText(), /Enviar a proposta revisada[\s\S]*Ricardo/);
    await confirmar(p); await p.waitForSelector(".modal", { state: "detached" });
    const r = await p.evaluate(() => { const m = V.db.meetings.find(x => x.code === "PSP-142/M2"); return { m: !!m, tarefas: V.db.tasks.filter(x => x.reuniao === "PSP-142/M2"), h: V.db.hist.filter(h => h.ref === "PSP-142" && h.label === "Tarefa").map(h => h.to) }; });
    assert.equal(r.m, true); assert.equal(r.tarefas.length, 1);
    const x = r.tarefas[0]; assert.deepEqual([x.t, x.pediu, x.resp, x.due, x.status, x.ref], ["Enviar a proposta revisada", "João", "Ricardo", q, "a_fazer", { tipo: "cliente", id: 4 }]);
    assert.deepEqual(r.h, ["pedida a Ricardo: Enviar a proposta revisada"]);
    // a reunião mostra as tarefas pelo código
    await p.click('[data-tab="reunioes"]');
    assert.equal(await p.locator(".mtg", { hasText: "PSP-142/M2" }).locator(".tk", { hasText: "Enviar a proposta revisada" }).count(), 1);
    // editar: lista as existentes (só leitura, com situação) e deixa incluir novas
    await p.locator(".mtg", { hasText: "PSP-142/M2" }).locator("[data-e]").click();
    const jaTem = await p.locator(".modal #acts-ja").innerText(); assert.match(jaTem, /Enviar a proposta revisada/); assert.match(jaTem, /A fazer/i);
    assert.equal(await p.locator(".modal #acts-ja button, .modal #acts-ja input").count(), 0, "somente leitura");
    await p.fill("#at_t", "Marcar a visita no galpão"); await p.selectOption("#at_r", "Andrey"); await p.fill("#at_d", q); await p.click("#at_add");
    await confirmar(p); await p.waitForSelector(".modal", { state: "detached" });
    assert.deepEqual(await p.evaluate(() => V.db.tasks.filter(x => x.reuniao === "PSP-142/M2").map(x => [x.t, x.pediu, x.resp])), [["Enviar a proposta revisada", "João", "Ricardo"], ["Marcar a visita no galpão", "João", "Andrey"]]);
    assert.equal(await p.evaluate(() => V.db.meetings.filter(m => m.code === "PSP-142/M2").length), 1, "a reunião não foi duplicada");
    // aparece uma única vez na Hoje, qualquer que seja a pessoa
    for (const [u, url] of [["ricardo", "hoje.html"], ["ricardo", "pv-hoje.html"], ["vitor", "hoje.html"], ["vitor", "pv-hoje.html"], ["joao", "hoje.html"]]) {
      await como(p, u); await t.ir(url);
      const n = await p.locator("#page .tk", { hasText: "Enviar a proposta revisada" }).count();
      assert.equal(n, 1, `${u} em ${url}`);
    }
    // reuniões antigas: itens viraram tarefas, com a situação de antes
    await t.ir("cliente.html?id=1&tab=reunioes");
    const m2 = p.locator(".mtg", { hasText: "CLI-058/M2" });
    assert.equal(await m2.locator(".tk").count(), 2); assert.match(await m2.locator(".tk", { hasText: "Orçamento da ampliação" }).innerText(), /Concluída/i); assert.match(await m2.locator(".tk", { hasText: "Confirmar prazo do boiler" }).innerText(), /Atrasada há 2 dias/i);
    await p.fill("#busca", "com fornecedor"); await p.waitForFunction(() => document.querySelectorAll(".mtg").length === 1);
    assert.match(await p.locator(".mtg").innerText(), /CLI-058\/M2/);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.04.9 lead que vira prospect leva as tarefas junto, com histórico", async () => {
  const t = await abrir("leads.html");
  try {
    const p = t.page;
    await p.evaluate(() => { const ref = { tipo: "lead", id: "LEAD-026" };
      V.criarTarefa({ t: "Mandar a tabela de preços", resp: "Ricardo", due: V.off(2), ref }); const b = V.criarTarefa({ t: "Pedir a conta de luz", resp: "João", due: V.off(1), ref }).tarefa; V.concluirTarefa(b.id);
      V.criarTarefa({ t: "Tarefa de outro lead", resp: "Ricardo", due: V.off(2), ref: { tipo: "lead", id: "LEAD-027" } }); });
    await t.ir("leads.html");
    await p.click('[data-cv="LEAD-026"]'); await confirmar(p);
    await p.waitForURL(/cliente\.html\?id=\d+/);
    const r = await p.evaluate(() => { const c = V.db.clients.find(x => x.lead === "LEAD-026"); return { c: c.id, psp: c.psp, lead: V.lead("LEAD-026") || null, ts: V.db.tasks.filter(x => ["Mandar a tabela de preços", "Pedir a conta de luz"].includes(x.t)).map(x => [x.t, x.ref, x.status]), outro: V.db.tasks.find(x => x.t === "Tarefa de outro lead").ref, h: V.db.hist.filter(h => h.label === "Tarefa" && /veio do LEAD-026|levada para o prospect/.test(h.to)).map(h => [h.ref, h.to]) }; });
    assert.equal(r.lead, null);
    assert.deepEqual(r.ts, [["Mandar a tabela de preços", { tipo: "cliente", id: r.c }, "a_fazer"], ["Pedir a conta de luz", { tipo: "cliente", id: r.c }, "concluida"]]);
    assert.deepEqual(r.outro, { tipo: "lead", id: "LEAD-027" });
    assert.deepEqual(r.h.filter(x => x[0] === r.psp).map(x => x[1]).sort(), ["veio do LEAD-026: Mandar a tabela de preços", "veio do LEAD-026: Pedir a conta de luz"]);
    assert.equal(r.h.filter(x => x[0] === "LEAD-026").length, 2, "o histórico do lead também guarda");
    const txt = await p.locator("#tk-card").innerText(); assert.match(txt, /Mandar a tabela de preços/); assert.match(txt, /Pedir a conta de luz/);
    // a lista de leads continua mostrando a tarefa do outro lead
    await t.ir("leads.html"); assert.match(await p.locator('tr:has(td .code:text-is("LEAD-027"))').innerText(), /Tarefa de outro lead/);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.03.7 V.transferir leva as tarefas abertas, zera o visto de quem recebeu e deixa as concluídas", async () => {
  const t = await abrir("equipe.html", { usuario: "andrey" });
  try {
    const p = t.page;
    const r = await p.evaluate(() => {
      const abertas = V.db.tasks.filter(x => x.resp === "João" && x.status !== "concluida").map(x => x.t).sort(), concl = V.db.tasks.filter(x => x.resp === "João" && x.status === "concluida").map(x => x.id);
      const antes = V.emAberto("João").tarefas.map(x => x.t).sort();
      const res = V.transferir("João", "Jessica");
      return { abertas, antes, res, depois: V.emAberto("João").tarefas.length, jessica: V.db.tasks.filter(x => abertas.includes(x.t)).map(x => [x.resp, x.vistaResp]), concl: concl.every(id => V.db.tasks.find(x => x.id === id).resp === "João"), h: V.db.hist.filter(h => h.label === "Tarefa" && /^passada de João para Jessica: /.test(h.to) && h.who === "Andrey").length };
    });
    assert.ok(r.abertas.length >= 1); assert.deepEqual(r.antes, r.abertas); assert.equal(r.res.ok, true); assert.equal(r.depois, 0);
    assert.ok(r.jessica.every(x => x[0] === "Jessica" && x[1] === false)); assert.ok(r.concl); assert.equal(r.h, r.abertas.length);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.04.1 texto com <b>teste</b> aparece literal na tarefa, na Hoje, no histórico e no motivo de reabrir", async () => {
  const t = await abrir("orcamento.html?id=ORC-201");
  try {
    const p = t.page, bruto = "<b>teste</b> fazer", motivo = "<i>refazer</i>";
    await p.click("#nt"); await pedir(p, { t: bruto, resp: "Ricardo", due: await off(p, 2) });
    assert.equal(await p.locator("#tk-card .tk-t").filter({ hasText: bruto }).count(), 1);
    assert.equal(await p.locator("#tk-card .tk-t b, #tk-card .tk-t i").count(), 0, "nenhuma marcação foi interpretada");
    const id = await p.evaluate(b => V.db.tasks.find(x => x.t === b).id, bruto);
    await p.evaluate(({ id, motivo }) => { V.login("ricardo"); V.concluirTarefa(id); V.reabrirTarefa(id, motivo); }, { id, motivo });
    await t.ir("orcamento.html?id=ORC-201&tab=hist");
    assert.match(await p.locator("#page table").innerText(), /<b>teste<\/b> fazer/); assert.match(await p.locator("#page table").innerText(), /reaberta: <i>refazer<\/i>/);
    await t.ir("hoje.html"); assert.equal(await p.locator("#h-para-mim .tk-t", { hasText: bruto }).count(), 1); assert.equal(await p.locator("#h-para-mim b.tk-t b, #h-para-mim .tk-t i").count(), 0);
    await como(p, "joao"); await t.ir("hoje.html"); assert.equal(await p.locator("#h-pedi .tk-t", { hasText: bruto }).count(), 1);
    await t.ir("cliente.html?id=4"); await p.click("#nm"); await p.fill("#at_t", "<u>item</u>"); await p.click("#at_add");
    assert.equal(await p.locator(".modal #acts u").count(), 0); assert.match(await p.locator(".modal #acts").innerText(), /<u>item<\/u>/);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.04.2 em 375 px a Hoje das duas áreas e o orçamento com tarefas não rolam para o lado", async () => {
  const t = await abrir("hoje.html", { largura: 375 });
  try {
    const p = t.page;
    await injeta(p, `V.db.tasks.push(MK({ t: "Texto sem espaço " + "x".repeat(90), resp: "João", pediu: "Ricardo", due: V.off(-4), vistaResp: false }));
      V.db.tasks.push(MK({ t: "Pedido de João para quem tem nome comprido, com várias palavras para quebrar a linha na tela estreita", resp: "Jessica", status: "concluida", feita: { em: V.now(), por: "Jessica" }, vistaPediu: false }));`);
    for (const url of ["hoje.html", "pv-hoje.html", "orcamento.html?id=ORC-201"]) {
      await t.ir(url); await p.locator("#page").waitFor();
      assert.ok((await p.locator(".tk").count()) >= 1, url);
      assert.deepEqual(await p.evaluate(() => [document.documentElement.scrollWidth <= 375, document.body.scrollWidth <= 375]), [true, true], url);
      const mais = p.locator(".tk summary").first(); await mais.click();
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= 375), true, url + " com o menu aberto");
    }
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.04.8 dados no formato antigo (tarefa com área e cliente, itens dentro da reunião) são convertidos ao abrir, sem perder nada", async () => {
  const t = await abrir("hoje.html");
  try {
    const p = t.page;
    const prep = await p.evaluate(() => {
      const k = Object.keys(localStorage).find(x => /^viktra-crm-prototipo-v\d+$/.test(x)), db = JSON.parse(localStorage.getItem(k)), arq = { em: V.off(-1), por: "Jessica", mot: "teste" };
      db.tasks = [
        { id: 1, area: "comercial", clientId: 6, t: "Antiga atrasada", due: V.off(-1), resp: "Jessica", done: false, arq: null },
        { id: 2, area: "posvenda", clientId: 2, t: "Antiga feita", due: V.off(-6), resp: "Andrey", done: true, arq: null },
        { id: 7, area: "posvenda", clientId: 3, t: "Antiga arquivada", due: V.off(2), resp: "Jessica", done: false, arq },
      ];
      db.seq.tk = 7;
      db.meetings.forEach(m => { m.actions = []; });
      db.meetings[0].actions = [{ t: "Item feito", resp: "João", due: V.off(-5), done: true }, { t: "Item aberto", resp: "Andrey", due: V.off(3), done: false }];
      db.meetings[1].actions = [{ t: "Item sem prazo", resp: "Jessica", due: "", done: false }];
      localStorage.setItem(k, JSON.stringify(db));
      return { cod0: db.meetings[0].code, cod1: db.meetings[1].code, c0: db.meetings[0].clientId, by0: db.meetings[0].by };
    });
    await t.ir("hoje.html");
    const r = await p.evaluate(() => ({ ts: V.db.tasks.map(x => ({ ...x })), acoes: V.db.meetings.filter(m => "actions" in m).length, tk: V.db.seq.tk }));
    assert.equal(r.acoes, 0); assert.equal(r.ts.length, 6); assert.equal(r.tk, 10);
    const por = n => r.ts.find(x => x.t === n);
    for (const x of r.ts) assert.deepEqual(Object.keys(x).sort(), ["arq", "criada", "due", "feita", "id", "pediu", "ref", "resp", "reuniao", "status", "t", "vistaPediu", "vistaResp"]);
    assert.deepEqual([por("Antiga atrasada").id, por("Antiga atrasada").status, por("Antiga atrasada").ref, por("Antiga atrasada").pediu, por("Antiga atrasada").reuniao], [1, "a_fazer", { tipo: "cliente", id: 6 }, "Jessica", null]);
    assert.deepEqual([por("Antiga feita").status, por("Antiga feita").feita.por, por("Antiga feita").ref], ["concluida", "Andrey", { tipo: "cliente", id: 2 }]);
    assert.equal(por("Antiga arquivada").arq.mot, "teste"); assert.equal(por("Antiga arquivada").id, 7);
    assert.deepEqual([por("Item feito").status, por("Item feito").reuniao, por("Item feito").ref, por("Item feito").pediu, por("Item feito").resp], ["concluida", prep.cod0, { tipo: "cliente", id: prep.c0 }, prep.by0, "João"]);
    assert.deepEqual([por("Item aberto").status, por("Item aberto").reuniao], ["a_fazer", prep.cod0]); assert.equal(por("Item sem prazo").reuniao, prep.cod1); assert.match(por("Item sem prazo").due, /^\d{4}-\d\d-\d\d$/);
    assert.deepEqual(r.ts.map(x => x.id).sort((a, b) => a - b), [1, 2, 7, 8, 9, 10], "ids novos depois do maior que existia");
    // a tela abre, mostra as tarefas antigas e uma segunda abertura não converte de novo
    await como(p, "jessica"); await t.ir("hoje.html");
    const dela = await linha(p, "Antiga atrasada", "#h-para-mim").innerText(); assert.match(dela, /Atrasada há 1 dia/i); assert.match(dela, /Cliente|Prospect/);
    assert.equal(await linha(p, "Antiga arquivada").count(), 0, "arquivada continua fora das listas");
    await t.ir("hoje.html"); assert.equal(await p.evaluate(() => V.db.tasks.length), 6, "abrir de novo não converte outra vez");
    await como(p, "joao"); await t.ir("cliente.html?id=" + prep.c0 + "&tab=reunioes"); assert.match(await p.locator("#page").innerText(), /Item feito/);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.04.3 o painel de cada área continua mostrando quantas tarefas vencem hoje ou já venceram", async () => {
  const t = await abrir("index.html");
  try {
    const p = t.page;
    await injeta(p, `V.db.tasks.push(MK({ t: "Projeto vence hoje", pediu: "João", resp: "João", due: V.off(0), ref: { tipo: "projeto", id: "OBR-110-PRO-02" } }));
      V.db.tasks.push(MK({ t: "Lead vence hoje", pediu: "João", resp: "João", due: V.off(0), ref: { tipo: "lead", id: "LEAD-026" } }));`);
    const esperado = ar => p.evaluate(ar => V.db.tasks.filter(x => !x.arq && x.status !== "concluida" && x.due <= V.off(0) && (x.ref.tipo === "cliente" || (ar === "comercial" ? ["lead", "orcamento"] : ["projeto"]).includes(x.ref.tipo))).length, ar);
    for (const [url, ar] of [["index.html", "comercial"], ["pv-painel.html", "posvenda"]]) {
      await t.ir(url);
      const n = await esperado(ar);
      assert.ok(n >= 3, url);
      assert.match(await p.locator(".hojebar").innerText(), new RegExp(`\\b${n}\\s+tarefas`, "i"), url);
    }
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.04.2 na página do próprio registro a tarefa mostra só o que fazer, o responsável e o prazo", async () => {
  const t = await abrir("cliente.html?id=3");
  try {
    const p = t.page;
    await p.evaluate(() => { const ref = (tipo, id) => ({ tipo, id }), q = V.off(1);
      V.criarTarefa({ t: "Curta do cliente", resp: "Ricardo", due: q, ref: ref("cliente", 3) });
      V.criarTarefa({ t: "Curta do orçamento", resp: "Ricardo", due: q, ref: ref("orcamento", "ORC-214") });
      V.criarTarefa({ t: "Curta do projeto", resp: "Ricardo", due: q, ref: ref("projeto", "OBR-110-PRO-02") });
      V.db.tasks.push({ id: ++V.db.seq.tk, t: "Curta atrasada", pediu: "João", resp: "Andrey", due: V.off(-3), status: "andamento", ref: ref("projeto", "OBR-110-PRO-02"), reuniao: null, criada: V.now(), feita: null, vistaResp: true, vistaPediu: true, arq: null }); V.save(); });
    const prazo = (await p.evaluate(() => V.fmtDate(V.off(1))));
    const meta = async texto => (await linha(p, texto, "#tk-card").locator(".tk-txt .muted").innerText()).replace(/\s+/g, " ").trim();
    const links = texto => linha(p, texto, "#tk-card").locator("a").allInnerTexts();
    const esp = `Ricardo · prazo ${prazo} (amanhã)`.replace(/\s+/g, " ");

    await t.ir("cliente.html?id=3");
    assert.equal(await meta("Curta do cliente"), esp); assert.deepEqual(await links("Curta do cliente"), []);
    // tarefa de outro registro do mesmo cliente: só o código, para saber qual é
    assert.equal(await meta("Curta do orçamento"), `${esp} · ORC-214`); assert.deepEqual(await links("Curta do orçamento"), ["ORC-214"]);
    assert.equal(await meta("Curta do projeto"), `${esp} · OBR-110-PRO-02`);

    for (const [url, texto] of [["orcamento.html?id=ORC-214", "Curta do orçamento"], ["projeto.html?id=OBR-110-PRO-02", "Curta do projeto"]]) {
      await t.ir(url);
      assert.equal(await meta(texto), esp, url); assert.deepEqual(await links(texto), [], url);
      assert.doesNotMatch(await linha(p, texto, "#tk-card").innerText(), /A fazer|pedida por/i, url);
    }
    // o que foge do normal continua à vista, sem repetir o atraso
    const atras = await linha(p, "Curta atrasada", "#tk-card").innerText();
    assert.match(atras, /Em andamento/i); assert.match(atras, /Atrasada há 3 dias/i); assert.doesNotMatch(atras, /\(há 3 dias\)/);
    // na Hoje a linha continua completa: é por ela que se chega ao registro
    await t.ir("hoje.html");
    const h = linha(p, "Curta do projeto", "#h-pedi");
    assert.match(await h.innerText(), /pedida por João para Ricardo/); assert.equal(await h.locator('a[href="projeto.html?id=OBR-110-PRO-02"]').count(), 1);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});
