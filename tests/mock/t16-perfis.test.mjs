import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { abrir } from "./helpers.mjs";

const MOCK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "mockup");
const SENHA = "Provisoria2026x";

// Troca de usuário dentro da mesma página (a sessão fica no sessionStorage da aba).
const como = (page, u) => page.evaluate(u => { V.login(u); }, u);
const linha = (p, u) => p.locator(`tr:has(td.code:text-is("${u}"))`);

test("02.05.1 os cinco perfis: Equipe, Diretoria, Diretoria, Cobrança e Admin", async () => {
  const t = await abrir("index.html", { usuario: "vitor" });
  try {
    const r = await t.page.evaluate(() => ({
      perfis: V.db.team.map(m => [m.usuario, m.nome, V.perfil(m)]),
      flags: V.db.team.map(m => [m.usuario, typeof m.admin, typeof m.diretoria, typeof m.cobranca]),
      combos: [
        V.perfil({ admin: true, diretoria: true, cobranca: true }), V.perfil({ admin: true, cobranca: true }), V.perfil({ cobranca: true, diretoria: true }),
        V.perfil({ admin: true }), V.perfil({}),
      ],
      pode: ["joao", "andrey", "ricardo", "jessica", "vitor"].map(u => { V.login(u); return [u, V.ehDiretoria(), V.podeCobrar()]; }),
    }));
    assert.deepEqual(r.perfis, [["joao", "João", "Equipe"], ["andrey", "Andrey", "Diretoria"], ["ricardo", "Ricardo", "Diretoria"], ["jessica", "Jessica", "Cobrança"], ["vitor", "Vitor", "Admin"]]);
    assert.ok(r.flags.every(f => f.slice(1).every(x => x === "boolean")), "admin, diretoria e cobranca são booleanos em todos");
    assert.deepEqual(r.combos, ["Diretoria · Admin", "Cobrança · Admin", "Diretoria", "Admin", "Equipe"]);
    assert.deepEqual(r.pode, [["joao", false, false], ["andrey", true, true], ["ricardo", true, true], ["jessica", false, true], ["vitor", false, false]]);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("02.05.1 o menu mostra o perfil de cada pessoa e o link Equipe e acessos só para Admin e Diretoria", async () => {
  const esperado = { joao: ["Equipe", false], andrey: ["Diretoria", true], ricardo: ["Diretoria", true], jessica: ["Cobrança", false], vitor: ["Admin", true] };
  for (const [u, [papel, link]] of Object.entries(esperado)) {
    const t = await abrir("index.html", { usuario: u });
    try {
      await t.page.waitForSelector("#me .me-role");
      assert.equal((await t.page.locator("#me .me-role").innerText()).trim(), papel, u);
      assert.equal(await t.page.locator('#me a[href="equipe.html"]').count(), link ? 1 : 0, u);
      assert.deepEqual(t.erros, [], u);
    } finally { await t.fechar(); }
  }
});

test("02.05.1 João abre equipe.html e recebe recusa; Andrey e Vitor abrem", async () => {
  const t = await abrir("equipe.html", { usuario: "joao" });
  try {
    const p = t.page;
    await p.locator("h1").waitFor();
    const txt = await p.locator("#page").innerText();
    assert.match(txt, /Só Admin ou Diretoria/);
    assert.equal(await p.locator("table").count(), 0);
    assert.equal(await p.locator("#nova").count(), 0);
    for (const u of ["jessica", "andrey", "vitor"]) {
      await como(p, u); await p.reload(); await p.locator("h1").waitFor();
      const abre = await p.locator("table tr").count();
      if (u === "jessica") { assert.equal(abre, 0, u); assert.match(await p.locator("#page").innerText(), /Só Admin ou Diretoria/); }
      else { assert.equal(abre, 6, u + ": cabeçalho e cinco pessoas"); assert.equal(await p.locator("#nova").count(), 1, u); }
    }
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("02.05.1 Vitor não vê controles de Diretoria e Cobrança nem ações sobre diretores; Andrey vê tudo", async () => {
  const t = await abrir("equipe.html", { usuario: "vitor" });
  try {
    const p = t.page;
    await p.waitForSelector("table");
    for (const d of ["andrey", "ricardo"]) {
      assert.equal(await linha(p, d).locator("button").count(), 0, `${d}: nenhuma ação para Admin`);
      assert.match(await linha(p, d).innerText(), /Só a Diretoria/);
    }
    // João: Editar, Redefinir senha e Desativar
    assert.equal(await linha(p, "joao").locator("button").count(), 3);
    // a própria linha: Editar e Redefinir, sem Desativar
    assert.equal(await linha(p, "vitor").locator("button").count(), 2);
    // formulário de nova pessoa
    await p.click("#nova");
    assert.equal(await p.locator(".modal input[name=admin]").count(), 1);
    assert.equal(await p.locator(".modal input[name=diretoria]").count(), 0);
    assert.equal(await p.locator(".modal input[name=cobranca]").count(), 0);
    await p.keyboard.press("Escape");
    // formulário de edição de João
    await linha(p, "joao").locator("summary").click(); await p.click('[data-ed="joao"]');
    assert.equal(await p.locator(".modal input[name=admin]").count(), 1);
    assert.equal(await p.locator(".modal input[name=diretoria], .modal input[name=cobranca]").count(), 0);
    await p.keyboard.press("Escape");
    // a própria conta: o Admin fica travado
    await linha(p, "vitor").locator("summary").click(); await p.click('[data-ed="vitor"]');
    assert.equal(await p.locator(".modal input[name=admin]").isDisabled(), true);
    await p.keyboard.press("Escape");

    // As regras também valem nas funções, não só nos botões
    const antes = await p.evaluate(() => JSON.stringify([V.db.team, V.db.hist.length]));
    const r = await p.evaluate(s => ({
      senha: V.redefinirSenha("andrey", s),
      editar: V.salvarConta("andrey", { nome: "Andrey Novo", admin: false }),
      desativar: V.mudarAcesso("andrey", false, "joao"),
      concederJoao: V.salvarConta("joao", { nome: "João", admin: false, diretoria: true }),
      cobrancaJoao: V.salvarConta("joao", { nome: "João", admin: false, cobranca: true }),
      novaDiretoria: V.salvarConta(null, { nome: "Pessoa Exemplo", usuario: "pessoa.exemplo", diretoria: true }),
      novaCobranca: V.salvarConta(null, { nome: "Outra Exemplo", usuario: "outra.exemplo", cobranca: true }),
      proprioAdmin: V.salvarConta("vitor", { nome: "Vitor", admin: false }),
      transferir: V.transferir("Andrey", "Jessica"),
    }), SENHA);
    for (const [k, v] of Object.entries(r)) { assert.equal(v.ok, false, k); assert.ok(typeof v.erro === "string" && v.erro.length > 10, k); }
    assert.match(r.senha.erro, /Diretoria/); assert.match(r.editar.erro, /Diretoria/); assert.match(r.desativar.erro, /Diretoria/);
    assert.equal(new Set(Object.values(r).map(v => v.erro)).size >= 6, true, "cada recusa tem a sua mensagem");
    assert.equal(await p.evaluate(() => JSON.stringify([V.db.team, V.db.hist.length])), antes, "nada foi alterado");
    // o Admin consegue o que é dele: criar e editar quem não é diretor
    const ok = await p.evaluate(() => ({ nova: V.salvarConta(null, { nome: "Pessoa Exemplo", usuario: "pessoa.exemplo", admin: false }), ed: V.salvarConta("joao", { nome: "João", admin: true }) }));
    assert.equal(ok.nova.ok, true); assert.ok(ok.nova.conta.temp); assert.equal(ok.ed.ok, true);
    assert.equal(await p.evaluate(() => V.perfil(V.db.team.find(m => m.usuario === "joao"))), "Admin");

    // Andrey vê os controles e as ações sobre diretores
    await como(p, "andrey"); await p.reload(); await p.waitForSelector("table");
    assert.equal(await linha(p, "ricardo").locator("button").count(), 3);
    assert.equal(await linha(p, "andrey").locator("button").count(), 2);
    await p.click("#nova");
    assert.equal(await p.locator(".modal input[name=diretoria]").count(), 1);
    assert.equal(await p.locator(".modal input[name=cobranca]").count(), 1);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("02.05.1 Vitor redefine a senha de quem não é diretor nem Cobrança; Diretoria redefine a de um diretor e a de Cobrança", async () => {
  const t = await abrir("equipe.html", { usuario: "vitor" });
  try {
    const p = t.page;
    await p.waitForSelector("table");
    const r = await p.evaluate(s => {
      const a = V.redefinirSenha("joao", s), j = V.db.team.find(m => m.usuario === "joao");
      return { a, temp: j.temp, trocar: j.trocar, hist: V.db.hist.filter(h => h.ref === "joao" && h.label === "Senha").length, curta: V.redefinirSenha("joao", "abc"), inativa: (V.db.team.find(m => m.usuario === "joao").ativo = false, V.redefinirSenha("joao", s)) };
    }, SENHA);
    assert.equal(r.a.ok, true); assert.equal(r.temp, SENHA); assert.equal(r.trocar, true); assert.equal(r.hist, 1);
    assert.equal(r.curta.ok, false); assert.equal(r.inativa.ok, false);
    await como(p, "ricardo");
    const d = await p.evaluate(s => ({ r: V.redefinirSenha("andrey", s), t: V.db.team.find(m => m.usuario === "andrey").temp }), SENHA);
    assert.equal(d.r.ok, true); assert.equal(d.t, SENHA);
    const c = await p.evaluate(s => ({ r: V.redefinirSenha("jessica", s), t: V.db.team.find(m => m.usuario === "jessica").temp }), SENHA);
    assert.equal(c.r.ok, true); assert.equal(c.t, SENHA);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("02.05.3 só a Diretoria concede Diretoria e Cobrança", async () => {
  const t = await abrir("equipe.html", { usuario: "joao" });
  try {
    const p = t.page;
    // João (Equipe) não mexe em conta nenhuma
    const nega = await p.evaluate(() => [V.salvarConta("joao", { nome: "João", admin: true }), V.salvarConta(null, { nome: "Fulano Exemplo", usuario: "fulano", admin: false }), V.redefinirSenha("jessica", "Provisoria2026x"), V.mudarAcesso("jessica", false, "andrey")]);
    nega.forEach(r => { assert.equal(r.ok, false); assert.match(r.erro, /Só Admin ou Diretoria/); });
    // Andrey concede Cobrança pela tela
    await como(p, "andrey"); await p.reload(); await p.waitForSelector("table");
    await linha(p, "joao").locator("summary").click(); await p.click('[data-ed="joao"]');
    await p.locator(".modal input[name=cobranca]").check();
    await p.locator(".modal button.btn").last().click();
    await p.waitForSelector(".modal", { state: "detached" });
    assert.equal((await linha(p, "joao").locator("td").nth(2).innerText()).trim(), "Cobrança");
    let r = await p.evaluate(() => { const j = V.db.team.find(m => m.usuario === "joao"); V.login("joao"); return [V.podeCobrar(), V.ehDiretoria(), j.cobranca, j.diretoria]; });
    assert.deepEqual(r, [true, false, true, false]);
    // Andrey concede Diretoria
    await como(p, "andrey");
    r = await p.evaluate(() => { const x = V.salvarConta("joao", { nome: "João", diretoria: true, cobranca: true }); V.login("joao"); return [x.ok, V.perfil(V.db.team.find(m => m.usuario === "joao")), V.ehDiretoria()]; });
    assert.deepEqual(r, [true, "Diretoria", true]);
    // com Diretoria o João também concede
    const c = await p.evaluate(() => V.salvarConta("jessica", { nome: "Jessica", cobranca: false, diretoria: false }).ok);
    assert.equal(c, true);
    // João agora é diretor: não retira a própria Diretoria, mas retira a de outro diretor (há mais de um)
    const ret = await p.evaluate(() => V.salvarConta("joao", { nome: "João", diretoria: false }));
    assert.equal(ret.ok, false); assert.match(ret.erro, /próprio/);
    const ret2 = await p.evaluate(() => V.salvarConta("andrey", { nome: "Andrey", diretoria: false }));
    assert.equal(ret2.ok, true);
    assert.equal(await p.evaluate(() => V.perfil(V.db.team.find(m => m.usuario === "andrey"))), "Equipe");
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("02.05.3 o último diretor ativo não perde o perfil nem é desativado; ninguém mexe no próprio Admin, Diretoria ou acesso", async () => {
  const t = await abrir("equipe.html", { usuario: "andrey" });
  try {
    const p = t.page;
    await p.waitForSelector("table");
    // com dois diretores ativos, Andrey ainda não pode mexer na própria conta
    const a = await p.evaluate(() => ({
      semDiretoria: V.salvarConta("andrey", { nome: "Andrey", diretoria: false }),
      virarAdmin: V.salvarConta("andrey", { nome: "Andrey", admin: true }),
      desativar: V.mudarAcesso("andrey", false, "joao"),
    }));
    for (const [k, v] of Object.entries(a)) assert.equal(v.ok, false, k);
    assert.match(a.desativar.erro, /própria conta/);
    assert.equal(await linha(p, "andrey").locator("[data-at]").count(), 0, "a tela não oferece desativar a si mesmo");
    // desativa Ricardo (passando a tarefa dele para João): sobra um só
    const r = await p.evaluate(() => V.mudarAcesso("ricardo", false, "joao"));
    assert.equal(r.ok, true);
    const b = await p.evaluate(() => ({
      desativar: V.mudarAcesso("andrey", false, "joao"),
      perfil: V.salvarConta("andrey", { nome: "Andrey", diretoria: false }),
      ainda: V.db.team.find(m => m.usuario === "andrey"),
    }));
    assert.equal(b.desativar.ok, false); assert.match(b.desativar.erro, /último diretor|ao menos um diretor/);
    assert.equal(b.perfil.ok, false); assert.match(b.perfil.erro, /ao menos um diretor/);
    assert.equal(b.ainda.ativo, true); assert.equal(b.ainda.diretoria, true);
    // o outro lado: reativar Ricardo; agora Andrey pode tirar a Diretoria de Ricardo, mas Ricardo já não é o último
    assert.equal((await p.evaluate(() => V.mudarAcesso("ricardo", true))).ok, true);
    assert.equal((await p.evaluate(() => V.mudarAcesso("ricardo", true))).ok, false, "já está ativa");
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.05.2 metas: só a Diretoria cria, edita, copia e arquiva, na tela e nas funções", async () => {
  for (const u of ["joao", "vitor", "jessica"]) {
    const t = await abrir("metas.html", { usuario: u });
    try {
      const p = t.page;
      await p.waitForSelector(".meta");
      for (const s of ["#nova", "#copiar", "[data-ed]", "[data-arq]"]) assert.equal(await p.locator(s).count(), 0, `${u} ${s}`);
      const r = await p.evaluate(() => {
        const antes = V.db.metas.length, cur = V.perOf("mes");
        V.metaForm(null, cur);
        const modal = document.querySelectorAll(".modal-bg").length, aviso = [...document.querySelectorAll(".toast")].map(x => x.textContent).join("|");
        V.metaForm(V.db.metas[0]);
        V.copiarMetas(V.perShift(cur, -2), V.perShift(cur, 1));
        V.arquivarMeta(V.db.metas[0].id);
        return { antes, depois: V.db.metas.length, arq: V.db.metas.filter(m => m.arq).length, modal: document.querySelectorAll(".modal-bg").length, aviso, hist: V.db.hist.filter(h => h.ref === "Metas").length };
      });
      assert.equal(r.modal, 0, u); assert.equal(r.depois, r.antes, u); assert.equal(r.arq, 0, u); assert.equal(r.hist, 0, u);
      assert.match(r.aviso, /Diretoria/, u);
      // mês sem metas: a mensagem manda procurar a Diretoria
      await p.goto(new URL("metas.html?mes=2031-01", p.url()).href);
      assert.match(await p.locator("#page").innerText(), /A Diretoria define as metas/);
      assert.doesNotMatch(await p.locator("#page").innerText(), /Admin/);
      assert.deepEqual(t.erros, [], u);
    } finally { await t.fechar(); }
  }
  for (const u of ["andrey", "ricardo"]) {
    const t = await abrir("metas.html", { usuario: u });
    try {
      const p = t.page;
      await p.waitForSelector(".meta");
      assert.equal(await p.locator("#nova").count(), 1, u); assert.equal(await p.locator("#copiar").count(), 1, u);
      assert.ok(await p.locator("[data-ed]").count() > 0 && await p.locator("[data-arq]").count() > 0, u);
      const antes = await p.evaluate(() => V.db.metas.length);
      await p.click("#nova");
      assert.equal(await p.locator(".modal").count(), 1, u);
      await p.selectOption(".modal select[name=ind]", "ganhos");
      await p.fill(".modal input[name=alvo]", "77777");
      await p.locator(".modal button.btn").last().click();
      await p.waitForSelector(".modal", { state: "detached" });
      assert.equal(await p.evaluate(() => V.db.metas.length), antes + 1, u);
      await p.locator("[data-arq]").first().click();
      assert.equal(await p.locator(".modal").count(), 1, u + ": arquivar abre a confirmação");
      assert.deepEqual(t.erros, [], u);
    } finally { await t.fechar(); }
  }
  // texto do painel
  for (const [u, txt] of [["andrey", "Editar metas"], ["joao", "Ver todas"], ["vitor", "Ver todas"]]) {
    const t = await abrir("index.html", { usuario: u });
    try { await t.page.waitForSelector("#w-metas"); assert.match(await t.page.locator("#w-metas h2 a").innerText(), new RegExp(txt, "i"), u); assert.deepEqual(t.erros, [], u); } finally { await t.fechar(); }
  }
});

test("01.03.7 desativar com itens em aberto exige escolher quem assume, transfere tudo e fica no histórico", async () => {
  const t = await abrir("equipe.html", { usuario: "andrey" });
  try {
    const p = t.page;
    await p.waitForSelector("table");
    // prepara: uma tarefa e um item de reunião de João; um orçamento dele arquivado; um dele já ganho
    const prep = await p.evaluate(() => {
      const hoje = V.off(2), mk = t => ({ id: ++V.db.seq.tk, t, pediu: "Andrey", resp: "João", due: hoje, status: "a_fazer", ref: { tipo: "cliente", id: 1 }, reuniao: null, criada: V.now(), feita: null, vistaResp: true, vistaPediu: true, arq: null });
      const tk = mk("Tarefa de João (exemplo)"), reun = V.db.meetings.find(m => !m.arq), item = mk("Item de reunião de João (exemplo)");
      item.reuniao = reun.code; V.db.tasks.push(tk, item);
      const arqD = V.db.deals.find(d => d.resp === "João" && d.status === "aberta"); arqD.arq = { em: V.off(0), por: "Andrey", mot: "teste" };
      V.save();
      const fechados = V.db.deals.filter(d => d.resp === "João" && d.status !== "aberta").map(d => d.id);
      return { tk: tk.id, reun: reun.code, arqD: arqD.id, fechados };
    });
    const ab = await p.evaluate(() => { const a = V.emAberto("João"); return { orc: a.orcamentos.map(d => d.id), leads: a.leads.map(l => l.id), tar: a.tarefas.map(x => x.t), proj: a.projetos.map(x => x.code), cli: a.clientes.map(c => V.code(c)), et: a.etapas.map(e => e.nome) }; });
    assert.ok(ab.orc.length > 0 && ab.leads.length > 0 && ab.proj.length > 0 && ab.cli.length > 0);
    assert.deepEqual(ab.tar.sort(), ["Conferir a economia da simulação em 60x com o sócio", "Item de reunião de João (exemplo)", "Tarefa de João (exemplo)"]); /* as duas de agora e a de exemplo que o Andrey pediu */
    assert.ok(!ab.orc.includes(prep.arqD), "orçamento arquivado não conta");
    const resp = await p.evaluate(() => ({ jessica: Object.values(V.emAberto("Jessica")).map(l => l.length), tipos: Object.keys(V.emAberto("João")) }));
    assert.deepEqual(resp.tipos, ["orcamentos", "leads", "tarefas", "projetos", "clientes", "etapas"]);

    // sem escolher quem assume, nada acontece (função e tela)
    const s = await p.evaluate(() => [V.mudarAcesso("joao", false), V.mudarAcesso("joao", false, "joao"), V.mudarAcesso("joao", false, "ninguem"), V.transferir("João", "João"), V.transferir("João", "Fantasma")]);
    s.forEach(r => assert.equal(r.ok, false)); assert.match(s[0].erro, /quem assume/i);
    assert.equal(await p.evaluate(() => V.db.team.find(m => m.usuario === "joao").ativo), true);

    await linha(p, "joao").locator("summary").click(); await p.click('[data-at="joao"]');
    const modal = p.locator(".modal");
    assert.equal(await modal.count(), 1);
    const txt = await modal.innerText();
    assert.match(txt, new RegExp(`${ab.orc.length} orçamento`)); assert.match(txt, new RegExp(`${ab.leads.length} lead`)); assert.match(txt, /3 tarefas/); assert.match(txt, new RegExp(`${ab.proj.length} projeto`)); assert.match(txt, new RegExp(`${ab.cli.length} cliente`));
    await modal.locator("button.btn").last().click();      // sem escolher
    assert.equal(await p.locator(".modal").count(), 1, "o modal continua aberto");
    assert.equal(await p.evaluate(() => V.db.team.find(m => m.usuario === "joao").ativo), true, "não desativou");
    assert.equal(await p.evaluate(() => V.emAberto("João").orcamentos.length), ab.orc.length);
    await modal.locator("select[name=assume]").selectOption("jessica");
    await modal.locator("button.btn").last().click();
    await p.waitForSelector(".modal", { state: "detached" });

    const dep = await p.evaluate(({ ab, prep }) => {
      const j = V.emAberto("João"), e = V.emAberto("Jessica");
      const refs = V.db.hist.filter(h => h.label === "Responsável" && h.from === "João" && h.to === "Jessica").map(h => h.ref);
      return {
        joao: Object.values(j).map(l => l.length), ativo: V.db.team.find(m => m.usuario === "joao").ativo,
        orc: ab.orc.every(id => V.deal(id).resp === "Jessica"), leads: ab.leads.every(id => V.lead(id).resp === "Jessica"),
        proj: ab.proj.every(c => V.projeto(c).p.resp === "Jessica"), cli: V.db.clients.filter(c => ab.cli.includes(V.code(c))).every(c => c.resp === "Jessica"),
        tarefa: V.db.tasks.find(x => x.id === prep.tk).resp, reun: V.db.tasks.find(x => x.t === "Item de reunião de João (exemplo)").resp,
        vistas: V.db.tasks.filter(x => x.resp === "Jessica" && x.status !== "concluida" && ["Tarefa de João (exemplo)", "Item de reunião de João (exemplo)", "Conferir a economia da simulação em 60x com o sócio"].includes(x.t)).map(x => x.vistaResp),
        histTarefas: V.db.hist.filter(h => h.label === "Tarefa" && h.from === "—" && /^passada de João para Jessica: /.test(h.to)).map(h => h.to.replace(/^passada de João para Jessica: /, "")).sort(),
        refs: [...ab.orc, ...ab.leads, ...ab.proj, ...ab.cli].filter(r => !refs.includes(r)),
        arquivado: V.deal(prep.arqD).resp, fechados: prep.fechados.map(id => V.deal(id).resp),
        quem: V.db.hist.filter(h => h.label === "Responsável" && h.from === "João").every(h => h.who === "Andrey"),
        acesso: V.db.hist.filter(h => h.ref === "joao" && h.label === "Acesso").length,
        total: Object.values(e).map(l => l.length), toast: [...document.querySelectorAll(".toast")].map(x => x.textContent).join("|"),
      };
    }, { ab, prep });
    assert.deepEqual(dep.joao, [0, 0, 0, 0, 0, 0]); assert.equal(dep.ativo, false);
    assert.ok(dep.orc && dep.leads && dep.proj && dep.cli); assert.equal(dep.reun, "Jessica");
    assert.deepEqual(dep.vistas, [false, false, false], "quem recebeu ainda não viu as tarefas");
    assert.deepEqual(dep.histTarefas, ["Conferir a economia da simulação em 60x com o sócio", "Item de reunião de João (exemplo)", "Tarefa de João (exemplo)"], "cada tarefa ganhou uma linha no histórico do registro");
    assert.equal(dep.tarefa, "Jessica");
    assert.deepEqual(dep.refs, [], "cada orçamento, lead, projeto e cliente ganhou uma linha Responsável no histórico");
    assert.equal(dep.arquivado, "João", "arquivado não muda"); assert.ok(dep.fechados.every(r => r === "João"), "ganhos e perdidos não mudam");
    assert.ok(dep.quem); assert.equal(dep.acesso, 1);
    assert.ok(dep.total.every((n, i) => n >= [ab.orc, ab.leads, [1, 2], ab.proj, ab.cli, ab.et][i].length || i === 2));
    assert.match(dep.toast, /Jessica/);
    assert.match(await linha(p, "joao").innerText(), /Desativada/i);

    // sem itens em aberto (Vitor): só a confirmação de sempre
    p.once("dialog", d => d.accept());
    await linha(p, "vitor").locator("summary").click(); await p.click('[data-at="vitor"]');
    await p.waitForFunction(() => V.db.team.find(m => m.usuario === "vitor").ativo === false);
    assert.equal(await p.locator(".modal").count(), 0);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.03.7 trocar o nome de uma pessoa leva todos os registros e as metas junto", async () => {
  const t = await abrir("equipe.html", { usuario: "andrey" });
  try {
    const p = t.page;
    await p.waitForSelector("table");
    const r = await p.evaluate(() => {
      const antes = Object.values(V.emAberto("João")).map(l => l.length), metas = V.db.metas.filter(m => m.quem === "João").length, hist = V.db.hist.length;
      const ganho = V.db.deals.find(d => d.resp === "João" && d.status === "ganha");
      const x = V.salvarConta("joao", { nome: "João Pedro Exemplo", admin: false });
      return { x, antes, metas, depois: Object.values(V.emAberto("João Pedro Exemplo")).map(l => l.length), velho: Object.values(V.emAberto("João")).map(l => l.length),
        metasDepois: V.db.metas.filter(m => m.quem === "João Pedro Exemplo").length, metasVelhas: V.db.metas.filter(m => m.quem === "João").length,
        novos: V.db.hist.slice(hist).map(h => [h.ref, h.label]), team: V.TEAM.includes("João Pedro Exemplo") && !V.TEAM.includes("João"), ganho: ganho ? V.deal(ganho.id).resp : null, contatos: V.db.interactions.filter(i => i.by === "João").length, reunioes: V.db.meetings.filter(m => m.team.includes("João") || m.by === "João").length, histVelho: V.db.hist.some(h => h.who === "João") };
    });
    assert.equal(r.x.ok, true);
    assert.deepEqual(r.depois, r.antes); assert.deepEqual(r.velho, [0, 0, 0, 0, 0, 0]);
    assert.ok(r.metas > 0); assert.equal(r.metasDepois, r.metas); assert.equal(r.metasVelhas, 0);
    assert.deepEqual(r.novos, [["joao", "Nome"]], "uma linha só, sem histórico por registro");
    assert.equal(r.team, true);
    assert.equal(r.ganho, "João Pedro Exemplo", "venda fechada acompanha a pessoa"); assert.equal(r.contatos, 0); assert.equal(r.reunioes, 0); assert.equal(r.histVelho, true, "o histórico não é reescrito");
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("02.05.1 histórico restrito aparece para a Diretoria e não para Equipe nem Admin, sem sinal de que existe", async () => {
  const t = await abrir("orcamento.html?id=ORC-201", { usuario: "andrey" });
  try {
    const p = t.page;
    await p.locator("h1").waitFor();
    const r = await p.evaluate(() => {
      V.track("ORC-201", "Condição interna", "antes", "depois", { restrito: true });
      V.track("ORC-201", "Prioridade", "Baixa", "Alta");
      V.track("ORC-TESTE", "Só da Diretoria", "a", "b", { restrito: true });
      V.save();
      const ver = u => { V.login(u); return [V.histHtml(["ORC-201"]), V.histHtml(["ORC-TESTE"])]; };
      const ult = V.db.hist.filter(h => h.ref === "ORC-201").pop();
      return { andrey: ver("andrey"), ricardo: ver("ricardo"), joao: ver("joao"), vitor: ver("vitor"), jessica: ver("jessica"), restrito: V.db.hist.filter(h => h.restrito).length, comum: ult.restrito };
    });
    for (const u of ["andrey", "ricardo"]) {
      assert.match(r[u][0], /Condição interna/, u); assert.match(r[u][0], /Prioridade/, u); assert.match(r[u][1], /Só da Diretoria/, u);
    }
    for (const u of ["joao", "vitor", "jessica"]) {
      assert.doesNotMatch(r[u][0], /Condição interna/, u); assert.match(r[u][0], /Prioridade/, u);
      assert.doesNotMatch(r[u][1], /Só da Diretoria/, u); assert.match(r[u][1], /Nenhuma alteração registrada/, u);
      assert.doesNotMatch(r[u][0] + r[u][1], /restrit|oculto|ocult|sigilo/i, u);
    }
    assert.equal(r.restrito, 2); assert.equal(r.comum, undefined);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("02.05.1 entrar.html lista os cinco usuários sem revelar perfis; a tela Equipe usa o tutorial novo", async () => {
  const t = await abrir("entrar.html", { usuario: null });
  try {
    await t.page.waitForSelector(".hint");
    const hint = await t.page.locator(".hint").innerText();
    for (const u of ["joao", "jessica", "andrey", "ricardo", "vitor"]) assert.match(hint, new RegExp(`\\b${u}\\b`));
    assert.match(hint, /com perfis diferentes/); assert.doesNotMatch(hint, /cada um com um perfil/);
    assert.doesNotMatch(hint, /Admin|Diretoria|Cobrança|Equipe\)/);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
  const html = fs.readFileSync(path.join(MOCK, "equipe.html"), "utf8");
  assert.match(html, /V\.tutorial\("equipe-v4"/);
  assert.doesNotMatch(html, /equipe-v[23]/);
  assert.match(html, /Equipe[^.]*\./); assert.match(html, /Cobrança/); assert.match(html, /Diretoria/);
});
