import { test } from "node:test";
import assert from "node:assert/strict";
import { abrir } from "./helpers.mjs";

const confirmar = p => p.locator(".modal .foot .btn:not(.ghost)").click();
const como = (p, u) => p.evaluate(u => { V.login(u); }, u);
/* orçamento em andamento sem nenhum motivo de intervenção; use dentro de page.evaluate */
const MKD = `window.__n = window.__n || 0; const MKD = o => { const d = Object.assign({ id: "ORC-T" + (++window.__n), clientId: 4, local: null, titulo: "Teste Exemplo", setor: "Elétrica", tipo: "Adequação", stage: "Contato feito", status: "aberta", temp: "Morno", prio: "Média", valor: 1000, link: "", prox: V.off(3), acao: "Ligar", estrategia: "", criado: V.off(-20), resp: "João", origem: "Site", arq: null }, o); V.db.deals.push(d); return d; };
  const MKT = o => { const t = Object.assign({ id: ++V.db.seq.tk, t: "Tarefa de teste", pediu: "João", resp: "Ricardo", due: V.off(-2), status: "a_fazer", ref: { tipo: "orcamento", id: "ORC-T1" }, reuniao: null, criada: V.now(), feita: null, vistaResp: true, vistaPediu: true, arq: null }, o); V.db.tasks.push(t); return t; };`;
const roda = (p, corpo) => p.evaluate(`(() => { ${MKD} ${corpo} })()`);
/* deixa o Painel só com os orçamentos do teste: os de exemplo saem de "em andamento" */
const isolar = p => p.evaluate(() => { V.db.deals.forEach(d => { if (d.status === "aberta") d.status = "perdida"; else if (d.status === "ganha") d.fechado = "2000-01-01"; }); });
const redesenha = async p => { await p.evaluate(() => { V.save(); render(); }); };
const num = (p, id) => p.locator(`#${id} .num`).innerText().then(s => Number(s.trim()));
const motivos = p => p.$$eval("#w-intervencao .iv", els => els.map(e => ({ id: e.dataset.orc, motivos: [...e.querySelectorAll(".iv-m li")].map(li => li.textContent.trim()) })));

test("01.06.2 motivo Quente e atrasado: só quente, só com prazo vencido, com os dias escritos", async () => {
  const t = await abrir("index.html");
  try {
    const r = await roda(t.page, `
      const base = MKD({}), m = d => V.intervencao([d]).map(x => x.motivos);
      const sem = m(base);
      const q3 = m(MKD({ temp: "Quente", prox: V.off(-3) })), q1 = m(MKD({ temp: "Quente", prox: V.off(-1) }));
      const morno = m(MKD({ temp: "Morno", prox: V.off(-9) })), hoje = m(MKD({ temp: "Quente", prox: V.off(0) })), futuro = m(MKD({ temp: "Quente", prox: V.off(2) }));
      return { sem, q3, q1, morno, hoje, futuro };`);
    assert.deepEqual(r.sem, []);
    assert.deepEqual(r.q3, [["Quente e atrasado há 3 dias"]]);
    assert.deepEqual(r.q1, [["Quente e atrasado há 1 dia"]]);
    assert.deepEqual(r.morno, []); assert.deepEqual(r.hoje, []); assert.deepEqual(r.futuro, []);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.06.2 motivo Enviado há N dias, sem retorno: vale da etapa Orçamento enviado em diante e some com um contato depois do envio", async () => {
  const t = await abrir("index.html");
  try {
    const r = await roda(t.page, `
      const lim = V.db.alertas.orcSemRetorno, m = d => V.intervencao([d]).map(x => x.motivos);
      const env = o => MKD(Object.assign({ stage: "Orçamento enviado", estrategia: "Fechar com o sócio" }, o));
      const velho = m(env({ orcEnviado: V.off(-(lim + 2)) })), neg = m(env({ stage: "Negociação", orcEnviado: V.off(-(lim + 4)) }));
      const noLimite = m(env({ orcEnviado: V.off(-lim) })), antes = m(MKD({ stage: "Visita técnica", orcEnviado: V.off(-(lim + 5)) }));
      const d2 = env({ orcEnviado: V.off(-(lim + 3)) });
      V.db.interactions.push({ id: ++V.db.seq.it, clientId: 4, dealId: d2.id, at: V.off(-1), kind: "WhatsApp", text: "Cliente respondeu.", by: "João" });
      const comRetorno = m(d2);
      const d3 = env({ orcEnviado: V.off(-(lim + 3)) });
      V.db.interactions.push({ id: ++V.db.seq.it, clientId: 4, dealId: d3.id, at: V.off(-(lim + 6)), kind: "E-mail", text: "Antes do envio.", by: "João" });
      const retornoAntigo = m(d3);
      return { lim, velho, neg, noLimite, antes, comRetorno, retornoAntigo };`);
    assert.deepEqual(r.velho, [[`Enviado há ${r.lim + 2} dias, sem retorno`]]);
    assert.deepEqual(r.neg, [[`Enviado há ${r.lim + 4} dias, sem retorno`]]);
    assert.deepEqual(r.noLimite, []); assert.deepEqual(r.antes, []); assert.deepEqual(r.comRetorno, []);
    assert.deepEqual(r.retornoAntigo, [[`Enviado há ${r.lim + 3} dias, sem retorno`]]);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.06.2 motivo Sem estratégia de fechamento: só de Orçamento enviado em diante; só espaços é vazio", async () => {
  const t = await abrir("index.html");
  try {
    const r = await roda(t.page, `
      const m = d => V.intervencao([d]).map(x => x.motivos);
      return { env: m(MKD({ stage: "Orçamento enviado" })), neg: m(MKD({ stage: "Negociação" })), espacos: m(MKD({ stage: "Negociação", estrategia: "   " })),
        com: m(MKD({ stage: "Negociação", estrategia: "Oferecer 60x" })), novo: m(MKD({ stage: "Novo" })), contato: m(MKD({ stage: "Contato feito" })), visita: m(MKD({ stage: "Visita técnica" })) };`);
    const so = ["Sem estratégia de fechamento"];
    assert.deepEqual(r.env, [so]); assert.deepEqual(r.neg, [so]); assert.deepEqual(r.espacos, [so]);
    assert.deepEqual(r.com, []); assert.deepEqual(r.novo, []); assert.deepEqual(r.contato, []); assert.deepEqual(r.visita, []);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.06.2 motivo Tarefa atrasada: uma por tarefa aberta e vencida ligada ao orçamento, com a pessoa", async () => {
  const t = await abrir("index.html");
  try {
    const r = await roda(t.page, `
      const d = MKD({}), outro = MKD({}), m = x => V.intervencao([x]).map(y => y.motivos);
      const sem = m(d);
      MKT({ t: "Enviar a planta", resp: "Ricardo", due: V.off(-2), ref: { tipo: "orcamento", id: d.id } });
      const uma = m(d);
      MKT({ t: "Medir o telhado", resp: "Andrey", due: V.off(-5), status: "andamento", ref: { tipo: "orcamento", id: d.id } });
      const duas = m(d);
      MKT({ t: "Já feita", due: V.off(-4), status: "concluida", feita: { em: V.now(), por: "Ricardo" }, ref: { tipo: "orcamento", id: d.id } });
      MKT({ t: "Ainda no prazo", due: V.off(0), ref: { tipo: "orcamento", id: d.id } });
      MKT({ t: "Arquivada", due: V.off(-3), arq: V.off(0), ref: { tipo: "orcamento", id: d.id } });
      MKT({ t: "De outro orçamento", due: V.off(-3), ref: { tipo: "orcamento", id: outro.id } });
      MKT({ t: "Do cliente", due: V.off(-3), ref: { tipo: "cliente", id: 4 } });
      return { sem, uma, duas, depois: m(d), outro: m(outro).length };`);
    assert.deepEqual(r.sem, []);
    assert.deepEqual(r.uma, [["Tarefa atrasada: Enviar a planta (com Ricardo)"]]);
    assert.equal(r.duas[0].length, 2);
    assert.deepEqual([...r.duas[0]].sort(), ["Tarefa atrasada: Enviar a planta (com Ricardo)", "Tarefa atrasada: Medir o telhado (com Andrey)"]);
    assert.deepEqual([...r.depois[0]].sort(), [...r.duas[0]].sort());
    assert.equal(r.outro, 1, "o outro orçamento só tem a sua tarefa atrasada");
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.06.2 motivos na ordem pedida e lista por quantidade de motivos, depois valor", async () => {
  const t = await abrir("index.html");
  try {
    const r = await roda(t.page, `
      const lim = V.db.alertas.orcSemRetorno;
      const tudo = MKD({ stage: "Orçamento enviado", temp: "Quente", prox: V.off(-2), orcEnviado: V.off(-(lim + 1)), valor: 100 });
      MKT({ t: "Ligar", resp: "João", due: V.off(-1), ref: { tipo: "orcamento", id: tudo.id } });
      const um1 = MKD({ temp: "Quente", prox: V.off(-1), valor: 500 }), um2 = MKD({ temp: "Quente", prox: V.off(-1), valor: 9000 });
      const dois = MKD({ stage: "Negociação", temp: "Quente", prox: V.off(-1), valor: 50 });
      const lista = V.intervencao([um1, tudo, dois, um2]);
      return { ids: lista.map(x => x.d.id), idsEsperados: [tudo.id, dois.id, um2.id, um1.id], motivos: lista[0].motivos, formato: Object.keys(lista[0]) };`);
    assert.deepEqual(r.ids, r.idsEsperados);
    assert.deepEqual(r.formato, ["d", "motivos"]);
    assert.deepEqual(r.motivos, ["Quente e atrasado há 2 dias", "Enviado há 8 dias, sem retorno", "Sem estratégia de fechamento", "Tarefa atrasada: Ligar (com João)"]);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.06.2 orçamento ganho, perdido, congelado e arquivado não entram", async () => {
  const t = await abrir("index.html");
  try {
    await isolar(t.page);
    const r = await roda(t.page, `
      const ruim = { stage: "Negociação", temp: "Quente", prox: V.off(-3), orcEnviado: V.off(-30) };
      const dd = ["ganha", "perdida", "congelada"].map(s => MKD(Object.assign({ status: s }, ruim)));
      const arq = MKD(Object.assign({ arq: V.off(-1) }, ruim));
      const bom = MKD(ruim);
      [...dd, arq].forEach(d => MKT({ due: V.off(-3), ref: { tipo: "orcamento", id: d.id } }));
      return { ids: V.intervencao([...dd, arq, bom]).map(x => x.d.id), bom: bom.id, ruins: [...dd, arq].map(d => d.id) };`);
    assert.deepEqual(r.ids, [r.bom]);
    await redesenha(t.page);
    assert.deepEqual((await motivos(t.page)).map(x => x.id), [r.bom]);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.06.2 cartão Precisa de intervenção: cliente, código com link, responsável, valor, motivos; fica logo abaixo de Metas e da barra HOJE", async () => {
  const t = await abrir("index.html");
  try {
    const p = t.page;
    await isolar(p);
    const id = await roda(p, `const d = MKD({ titulo: "Solar Exemplo 8 kWp", stage: "Negociação", temp: "Quente", prox: V.off(-4), valor: 28500, resp: "Andrey", orcEnviado: V.off(0) }); return d.id;`);
    await redesenha(p);
    const ordem = await p.evaluate(() => [...document.querySelector("#page").children].slice(0, 3).map(e => e.id || e.className));
    assert.deepEqual(ordem, ["w-metas", "hojebar", "w-intervencao"]);
    const card = p.locator("#w-intervencao");
    const txt = (await card.textContent()).replace(/\s+/g, " ");
    assert.match(txt, /Precisa de intervenção/);
    for (const s of ["Quente e atrasado há 4 dias", "Sem estratégia de fechamento", "Andrey", "R$ 28.500", "Pedir a alguém"]) assert.ok(txt.includes(s), s);
    assert.equal(await card.locator(`a[href="orcamento.html?id=${id}"]`).first().innerText(), id);
    assert.match(await card.locator(".iv").first().innerText(), /Teste Exemplo|Solar Exemplo|Exemplo/);
    // sem motivo: cartão vazio com a frase certa
    await p.evaluate(id => { V.deal(id).temp = "Morno"; V.deal(id).estrategia = "Fechar com o sócio"; }, id);
    await redesenha(p);
    assert.match(await card.innerText(), /Nenhuma negociação precisa de intervenção agora\./);
    assert.equal(await card.locator(".iv").count(), 0);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.06.2 mostra os 6 primeiros e Ver todos (N) expande; o botão recolhe de novo", async () => {
  const t = await abrir("index.html");
  try {
    const p = t.page;
    await isolar(p);
    await roda(p, `for (let i = 1; i <= 9; i++) MKD({ temp: "Quente", prox: V.off(-1), valor: 1000 * i });`);
    await redesenha(p);
    assert.equal(await p.locator("#w-intervencao .iv").count(), 6);
    const ver = p.locator("#iv-todos");
    assert.match(await ver.textContent(), /Ver todos \(9\)/);
    await ver.click();
    assert.equal(await p.locator("#w-intervencao .iv").count(), 9);
    // o redesenho do ao vivo não fecha a lista
    await redesenha(p);
    assert.equal(await p.locator("#w-intervencao .iv").count(), 9);
    await p.locator("#iv-todos").click();
    assert.equal(await p.locator("#w-intervencao .iv").count(), 6);
    // com 6 ou menos, não há botão
    await roda(p, `V.db.deals.filter(d => d.status === "aberta").slice(0, 3).forEach(d => d.status = "perdida");`);
    await redesenha(p);
    assert.equal(await p.locator("#iv-todos").count(), 0);
    assert.equal(await p.locator("#w-intervencao .iv").count(), 6);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.06.3 filtros Responsável e Temperatura somam-se entre si e a Todos/Meus; Limpar desfaz", async () => {
  const t = await abrir("index.html");
  try {
    const p = t.page;
    await isolar(p);
    const ids = await roda(p, `
      const a = MKD({ resp: "João", temp: "Quente", stage: "Orçamento enviado", valor: 1000, orcEnviado: V.off(0) }), b = MKD({ resp: "Andrey", temp: "Quente", stage: "Orçamento enviado", valor: 2000, orcEnviado: V.off(0) });
      const c = MKD({ resp: "Andrey", temp: "Morno", stage: "Negociação", valor: 4000, orcEnviado: V.off(0) }), d = MKD({ resp: "João", temp: "Frio", stage: "Novo", valor: 8000 });
      MKD({ resp: "Andrey", temp: "Frio", status: "ganha", fechado: V.off(0), valor: 16000 }); MKD({ resp: "João", temp: "Quente", status: "ganha", fechado: V.off(0), valor: 32000 });
      return [a.id, b.id, c.id, d.id];`);
    await redesenha(p);
    const abertos = () => num(p, "k-orc"), ganhos = () => num(p, "k-ganhos");
    assert.equal(await abertos(), 4); assert.equal(await ganhos(), 2);
    assert.equal(await p.locator("#f-info").count(), 0, "sem filtro, sem aviso");
    assert.deepEqual(await p.$$eval("#f-resp option", o => o.map(x => x.textContent)), ["Todos", "João", "Andrey", "Ricardo", "Jessica", "Vitor"]);
    assert.deepEqual(await p.$$eval("#f-temp option", o => o.map(x => x.textContent)), ["Todas", "Quente", "Morno", "Frio"]);
    // só responsável
    await p.selectOption("#f-resp", "Andrey");
    assert.equal(await abertos(), 2); assert.equal(await ganhos(), 1);
    assert.deepEqual(await p.$$eval("#w-prontos .pr", e => e.map(x => x.dataset.orc)), [ids[1], ids[2]]);
    // soma a temperatura: ganhos não mudam
    await p.selectOption("#f-temp", "Quente");
    assert.equal(await abertos(), 1); assert.equal(await ganhos(), 1);
    assert.deepEqual(await p.$$eval("#w-prontos .pr", e => e.map(x => x.dataset.orc)), [ids[1]]);
    assert.equal(await num(p, "k-prontos"), 1);
    assert.equal(await p.$$eval("#w-funil .bar .v", e => e.reduce((s, x) => s + parseInt(x.textContent, 10), 0)), 1);
    assert.match((await p.locator("#f-info").innerText()).replace(/\s+/g, " "), /Filtrado: Responsável Andrey · Temperatura Quente/);
    // só temperatura (ganhos voltam ao total)
    await p.selectOption("#f-resp", "");
    assert.equal(await abertos(), 2); assert.equal(await ganhos(), 2);
    assert.match(await p.locator("#f-info").innerText(), /Filtrado: Temperatura Quente/);
    // soma ao Meus (João): quente de João = 1
    await p.locator('[data-s="meus"]').click();
    assert.equal(await abertos(), 1);
    await p.selectOption("#f-resp", "Andrey");
    assert.equal(await abertos(), 0);
    // o ao vivo redesenha e os filtros ficam
    await redesenha(p);
    assert.equal(await p.locator("#f-resp").inputValue(), "Andrey"); assert.equal(await p.locator("#f-temp").inputValue(), "Quente");
    assert.equal(await abertos(), 0);
    // Limpar
    await p.locator("#f-limpar").click();
    assert.equal(await p.locator("#f-resp").inputValue(), ""); assert.equal(await p.locator("#f-temp").inputValue(), "");
    assert.equal(await p.locator("#f-info").count(), 0); assert.equal(await p.locator("#f-limpar").count(), 0);
    assert.equal(await abertos(), 2, "continua em Meus (João)");
    await p.locator('[data-s="todos"]').click();
    assert.equal(await abertos(), 4); assert.equal(await ganhos(), 2);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.06.3 o filtro vale também para intervenção, Atenção máxima e metas não mudam", async () => {
  const t = await abrir("index.html");
  try {
    const p = t.page;
    await isolar(p);
    const ids = await roda(p, `const a = MKD({ resp: "João", temp: "Quente", prox: V.off(-1) }), b = MKD({ resp: "Andrey", temp: "Morno", stage: "Negociação" }), c = MKD({ resp: "Andrey", temp: "Quente", prox: V.off(-2) }); return [a.id, b.id, c.id];`);
    await redesenha(p);
    const metas = await p.locator("#w-metas").innerText();
    assert.deepEqual((await motivos(p)).map(x => x.id).sort(), [...ids].sort());
    await p.selectOption("#f-resp", "Andrey");
    assert.deepEqual((await motivos(p)).map(x => x.id).sort(), [ids[1], ids[2]]);
    await p.selectOption("#f-temp", "Quente");
    assert.deepEqual((await motivos(p)).map(x => x.id), [ids[2]]);
    assert.equal(await p.locator("#w-metas").innerText(), metas);
    // Atenção máxima: pelo responsável do cliente
    const dono = await p.evaluate(() => V.client(4).resp);
    const outro = dono === "Ricardo" ? "Vitor" : "Ricardo";
    await p.locator("#f-limpar").click();
    const quem = async () => (await p.$$eval("#w-atencao .row", r => r.map(x => x.textContent.replace(/\s+/g, " ").trim()))).map(x => x.split("· ").pop());
    assert.ok((await quem()).includes(dono), "o orçamento quente atrasado gera alerta");
    await p.selectOption("#f-resp", outro);
    assert.ok((await quem()).every(x => x === outro), "só do responsável escolhido");
    await p.selectOption("#f-resp", dono);
    const q = await quem(); assert.ok(q.length >= 1 && q.every(x => x === dono));
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.06.1 Negociações quentes e prontas: quentes em qualquer etapa e prontas, quentes primeiro, com próxima ação, prazo e estratégia", async () => {
  const t = await abrir("index.html");
  try {
    const p = t.page;
    await isolar(p);
    const ids = await roda(p, `
      const morno = MKD({ stage: "Negociação", temp: "Morno", acao: "Combinar o pagamento", prox: V.off(2), estrategia: "Mostrar a economia mensal", orcEnviado: V.off(-5) });
      const quenteNovo = MKD({ stage: "Novo", temp: "Quente", acao: "Marcar visita", prox: V.off(-3) });
      const quenteEnv = MKD({ stage: "Orçamento enviado", temp: "Quente", acao: "Ligar para o sócio", prox: V.off(0), estrategia: "Falar com o contador", orcEnviado: V.off(-2) });
      const frio = MKD({ stage: "Visita técnica", temp: "Frio" }), mornoNovo = MKD({ stage: "Contato feito", temp: "Morno" });
      const semAcao = MKD({ stage: "Orçamento enviado", temp: "Morno", acao: "", prox: null, orcEnviado: V.off(-1) });
      return { morno: morno.id, quenteNovo: quenteNovo.id, quenteEnv: quenteEnv.id, frio: frio.id, mornoNovo: mornoNovo.id, semAcao: semAcao.id };`);
    await redesenha(p);
    assert.match(await p.locator("#w-prontos h2").textContent(), /Negociações quentes e prontas/);
    const lista = await p.$$eval("#w-prontos .pr", e => e.map(x => x.dataset.orc));
    assert.equal(lista.length, 4);
    assert.deepEqual(lista.slice(0, 2).sort(), [ids.quenteEnv, ids.quenteNovo].sort());
    assert.ok(!lista.includes(ids.frio) && !lista.includes(ids.mornoNovo));
    assert.equal(await num(p, "k-prontos"), 3, "o número continua contando só Orçamento enviado e Negociação");
    assert.equal(await p.locator('a[href="orcamentos.html#prontos"]').count(), 1);
    const tx = id => p.locator(`#w-prontos .pr[data-orc="${id}"]`).innerText().then(s => s.replace(/\s+/g, " "));
    const env = await tx(ids.quenteEnv);
    assert.match(env, /Ligar para o sócio/); assert.match(env, /hoje/); assert.match(env, /Falar com o contador/);
    const nov = await tx(ids.quenteNovo);
    assert.match(nov, /Marcar visita/); assert.match(nov, /atrasada há 3 dias/); assert.match(nov, /Estratégia ainda não definida/);
    assert.match(await tx(ids.morno), /Combinar o pagamento[\s\S]*em 2 dias|em 2 dias[\s\S]*Combinar o pagamento/);
    assert.match(await tx(ids.semAcao), /Próxima ação ainda não definida/);
    // clicar na linha abre o orçamento
    await p.locator(`#w-prontos .pr[data-orc="${ids.quenteEnv}"]`).click({ position: { x: 5, y: 5 } });
    await p.waitForURL(new RegExp(`orcamento\\.html\\?id=${ids.quenteEnv}`));
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.02.6 e 01.06.1 estratégia e próxima ação dos orçamentos de exemplo aparecem no Painel", async () => {
  const t = await abrir("index.html");
  try {
    const p = t.page;
    const d = await p.evaluate(() => { const x = V.deal("ORC-201"); return { acao: x.acao, est: x.estrategia, stage: x.stage, temp: x.temp }; });
    assert.ok(d.acao && d.est);
    const linha = (await p.locator('#w-prontos .pr[data-orc="ORC-201"]').innerText()).replace(/\s+/g, " ");
    assert.ok(linha.includes(d.acao), "próxima ação"); assert.ok(linha.includes(d.est), "estratégia");
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.06.1 texto com <b> aparece literal no Painel (ação, estratégia, tarefa, título)", async () => {
  const t = await abrir("index.html");
  try {
    const p = t.page;
    await isolar(p);
    const id = await roda(p, `const d = MKD({ titulo: "<i>Solar</i> Exemplo", stage: "Negociação", temp: "Quente", acao: "<b>Ligar</b> hoje", estrategia: "<b>Sócio</b> decide", prox: V.off(-1), orcEnviado: V.off(0) }); MKT({ t: "<b>Mandar</b> planta", due: V.off(-2), ref: { tipo: "orcamento", id: d.id } }); return d.id;`);
    await redesenha(p);
    for (const raiz of ["#w-prontos", "#w-intervencao"]) assert.equal(await p.locator(`${raiz} b, ${raiz} i`).filter({ hasText: /Ligar|Sócio|Mandar|Solar/ }).count(), 0, raiz);
    const pr = await p.locator("#w-prontos").innerText(), iv = await p.locator("#w-intervencao").innerText();
    for (const s of ["<b>Ligar</b> hoje", "<b>Sócio</b> decide", "<i>Solar</i> Exemplo"]) assert.ok(pr.includes(s), s);
    assert.ok(iv.includes("Tarefa atrasada: <b>Mandar</b> planta (com Ricardo)"), iv);
    assert.ok(id);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.06.4 Andrey pede uma tarefa pelo cartão: nasce ligada ao orçamento, aparece na página dele e na Hoje do responsável", async () => {
  const t = await abrir("index.html", { usuario: "andrey" });
  try {
    const p = t.page;
    await isolar(p);
    const id = await roda(p, `return MKD({ resp: "Andrey", temp: "Quente", prox: V.off(-2), titulo: "Solar Exemplo 8 kWp" }).id;`);
    await redesenha(p);
    const n0 = await p.evaluate(() => V.db.tasks.length);
    await p.locator(`#w-intervencao .iv[data-orc="${id}"] [data-pedir]`).click();
    await p.waitForSelector(".modal");
    assert.match(await p.locator(".modal").innerText(), new RegExp(id), "o registro vem fixo");
    assert.equal(await p.locator(".modal select[name=tipo]").count(), 0);
    await p.fill(".modal [name=t]", "Revisar o dimensionamento");
    await p.selectOption(".modal [name=resp]", "Ricardo");
    await confirmar(p);
    await p.waitForSelector(".modal", { state: "detached" });
    const tk = await p.evaluate(() => V.db.tasks[V.db.tasks.length - 1]);
    assert.equal(await p.evaluate(() => V.db.tasks.length), n0 + 1);
    assert.equal(tk.t, "Revisar o dimensionamento"); assert.equal(tk.pediu, "Andrey"); assert.equal(tk.resp, "Ricardo"); assert.deepEqual(tk.ref, { tipo: "orcamento", id });
    assert.ok(await p.evaluate(id => V.db.hist.some(h => h.ref === id && h.label === "Tarefa" && h.to.includes("Revisar o dimensionamento")), id));
    // na página do orçamento
    await t.ir(`orcamento.html?id=${id}`);
    assert.ok((await p.locator("#tk-card").innerText()).includes("Revisar o dimensionamento"));
    // na Hoje do responsável
    await como(p, "ricardo"); await t.ir("hoje.html");
    const linha = p.locator("#h-para-mim .tk", { hasText: "Revisar o dimensionamento" });
    assert.equal(await linha.count(), 1);
    assert.equal(await linha.locator(`a[href="orcamento.html?id=${id}"]`).count(), 1);
    assert.match(await linha.innerText(), /pedida por Andrey para Ricardo/);
    // com a tarefa dentro do prazo, não vira motivo de intervenção
    await t.ir("index.html");
    assert.equal(await p.evaluate(id => V.intervencao([V.deal(id)])[0].motivos.some(m => m.startsWith("Tarefa atrasada")), id), false);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.06.4 Pedir a alguém recusa tarefa sem descrição e não cria nada", async () => {
  const t = await abrir("index.html");
  try {
    const p = t.page;
    await isolar(p);
    const id = await roda(p, `return MKD({ temp: "Quente", prox: V.off(-2) }).id;`);
    await redesenha(p);
    const n0 = await p.evaluate(() => V.db.tasks.length);
    await p.locator(`#w-intervencao .iv[data-orc="${id}"] [data-pedir]`).click();
    await p.waitForSelector(".modal");
    await confirmar(p);
    await p.locator(".toast", { hasText: "Escreva o que precisa ser feito." }).first().waitFor();
    assert.equal(await p.locator(".modal").count(), 1);
    assert.equal(await p.evaluate(() => V.db.tasks.length), n0);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.06.1 cartão de tarefas: Para mim, Pedi para outros e atrasadas em números, com link para a Hoje", async () => {
  const t = await abrir("index.html");
  try {
    const p = t.page;
    await isolar(p);
    await roda(p, `
      V.db.tasks.forEach(x => x.arq = V.off(0));
      MKT({ t: "A", pediu: "Ricardo", resp: "João", due: V.off(-1) }); MKT({ t: "B", pediu: "Ricardo", resp: "João", due: V.off(3) });
      MKT({ t: "C", pediu: "João", resp: "Andrey", due: V.off(-4) }); MKT({ t: "D", pediu: "João", resp: "Andrey", due: V.off(2) }); MKT({ t: "E", pediu: "João", resp: "Jessica", due: V.off(5) });
      MKT({ t: "F", pediu: "Ricardo", resp: "Jessica", due: V.off(-9) });`);
    await redesenha(p);
    const card = p.locator("#w-tarefas");
    const txt = (await card.textContent()).replace(/\s+/g, " ");
    assert.match(txt, /Para mim:? 2/); assert.match(txt, /Pedi para outros:? 3/); assert.match(txt, /Atrasadas:? 2/);
    assert.equal(await card.locator('a[href="hoje.html"]').count() >= 1, true);
    assert.equal(await card.locator(".tk").count(), 0, "não lista as tarefas de novo");
    assert.ok(!txt.includes("Tarefa de teste"));
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.06.1 Higiene de dados mede quem tem próxima ação com prazo de hoje em diante", async () => {
  const t = await abrir("index.html");
  try {
    const p = t.page;
    await isolar(p);
    await roda(p, `MKD({ prox: V.off(0) }); MKD({ prox: V.off(5) }); MKD({ prox: V.off(-1) }); MKD({ acao: "", prox: V.off(2) });`);
    await redesenha(p);
    const txt = (await p.locator("#w-carga").innerText()).replace(/\s+/g, " ");
    assert.match(txt, /Higiene de dados: 50% dos orçamentos abertos têm próxima ação com prazo/);
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.06.5 o Painel abre com os cartões novos e sem erro para quem não é Diretoria", async () => {
  for (const usuario of ["joao", "andrey", "ricardo"]) {
    const t = await abrir("index.html", { usuario });
    try {
      assert.equal(await t.page.locator("#w-intervencao").count(), 1, usuario);
      assert.equal(await t.page.locator("#w-tarefas").count(), 1, usuario);
    } finally { await t.fechar(); }
    assert.deepEqual(t.erros, [], usuario);
  }
});

test("01.06 em 375 px o Painel não rola para o lado, nem com tudo expandido e textos longos", async () => {
  const t = await abrir("index.html", { largura: 375 });
  try {
    const p = t.page;
    await isolar(p);
    const longo = "Combinar com o responsável financeiro da empresa a condição de pagamento em sessenta parcelas e a economia mensal esperada";
    await roda(p, `for (let i = 1; i <= 8; i++) { const d = MKD({ titulo: "Instalação solar do galpão Exemplo número " + i, stage: "Negociação", temp: "Quente", prox: V.off(-i), acao: ${JSON.stringify(longo)}, estrategia: ${JSON.stringify(longo)}, valor: 123456.78, orcEnviado: V.off(-20) }); MKT({ t: "Tarefa com um texto bem comprido para testar a quebra de linha " + i, ref: { tipo: "orcamento", id: d.id } }); }`);
    await redesenha(p);
    await p.locator("#iv-todos").click();
    await p.selectOption("#f-resp", "João"); await p.selectOption("#f-temp", "Quente");
    const larg = await p.evaluate(() => ({ doc: document.documentElement.scrollWidth, corpo: document.body.scrollWidth, janela: window.innerWidth }));
    assert.ok(larg.doc <= 375 && larg.corpo <= 375, JSON.stringify(larg));
    // nada dentro do Painel passa da borda direita
    const fora = await p.evaluate(() => [...document.querySelectorAll("#page *")].filter(e => !e.closest("details") && e.getBoundingClientRect().right > 376 && e.getBoundingClientRect().width > 0).map(e => e.tagName + "." + e.className).slice(0, 5));
    assert.deepEqual(fora, []);
    assert.ok(await p.locator("#w-prontos .pr").count() >= 8);
    assert.ok(await p.locator("#f-resp").isVisible()); assert.ok(await p.locator("#f-limpar").isVisible());
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});

test("01.06 em 1280 px o Painel com os dados de exemplo abre sem rolar para o lado", async () => {
  const t = await abrir("index.html");
  try {
    const w = await t.page.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(w <= 1280, String(w));
  } finally { await t.fechar(); }
  assert.deepEqual(t.erros, []);
});
