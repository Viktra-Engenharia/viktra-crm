import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { abrir, prontoParaGanhar } from "./helpers.mjs";

const MACRO = ["Levantamento técnico", "Compra e recebimento de materiais", "Execução de infraestrutura", "Instalação e acabamento", "Testes e conferência", "Entrega ao cliente"];
const NOMES = ["Assinatura do contrato", ...MACRO];
const lim = s => String(s).replace(/\s+/g, " ").trim();
const texto = async (t, sel) => lim(await t.page.locator(sel).first().textContent());
const toastTxt = t => t.page.locator(".toast").last().textContent().then(lim);
const como = (t, usuario) => t.page.evaluate(u => { const k = Object.keys(sessionStorage).find(x => x.endsWith("-sessao")); sessionStorage.setItem(k, JSON.stringify({ usuario: u, em: Date.now(), ate: null })); }, usuario);
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "mockup");
const fonte = a => fs.readFileSync(path.join(RAIZ, a), "utf8");
const etapaI = (t, i) => t.page.locator(`#p-etapas .et[data-i="${i}"]`);

/* monta um projeto como o que o ganho gera, sem passar pelo orçamento, abre a tela e devolve o código */
async function criarProjeto(t, setor, tipo, resp) {
  const code = await t.page.evaluate(([setor, tipo, resp]) => {
    const o = V.local("EMP-031"), code = `${o.obr}-PRO-${String(o.projetos.length + 1).padStart(2, "0")}`, quem = resp || V.actor();
    o.projetos.push({ code, setor, tipo, resp: quem, valor: 0, sit: "Aguardando agendamento", orc: null, criado: V.off(0), contrato: null, concluido: null, agendado: null, arq: null, avisar: null,
      etapas: V.novasEtapas(setor, tipo, null, quem), info: { uc: "", conc: "", padrao: "", telhado: "", contato: "", potencia: "", equipamentos: "", garantia: "", obs: "" } });
    V.save();
    return code;
  }, [setor, tipo, resp]);
  await t.ir(`projeto.html?id=${code}`);
  return code;
}
const etapasDe = (t, code) => t.page.evaluate(c => JSON.parse(JSON.stringify(V.projeto(c).p.etapas)), code);

test("28.01 03.02.1 03.02.5 Solar, Elétrica e Armazenamento de energia nascem com o contrato e as mesmas seis etapas (formulário e ganho de orçamento)", async () => {
  const t = await abrir("local.html?id=EMP-031", { usuario: "jessica" });
  try {
    assert.ok(await t.page.evaluate(() => V.SETORES["Energia Solar"].includes("Armazenamento de energia")));
    assert.deepEqual(await t.page.evaluate(() => V.MACRO), MACRO);
    assert.equal(await t.page.evaluate(() => V.CONTRATO), "Assinatura do contrato");
    for (const [setor, tipo] of [["Energia Solar", "Fotovoltaico residencial"], ["Elétrica", "Adequação"], ["Energia Solar", "Armazenamento de energia"]]) {
      const code = await criarProjeto(t, setor, tipo, "Jessica");
      const et = await etapasDe(t, code);
      assert.deepEqual(et.map(e => e.nome), NOMES, tipo);
      et.forEach(e => { assert.equal(e.ok, false); assert.equal(e.resp, "Jessica"); assert.equal(e.prazo, null); assert.ok(Array.isArray(e.ativ)); });
      assert.equal(await t.page.locator("#p-etapas .et").count(), 7, tipo);
    }
    /* ganhar um orçamento aberto gera o mesmo conjunto */
    await t.ir("orcamento.html?id=ORC-219");
    await prontoParaGanhar(t.page, "ORC-219");
    await t.page.locator("#win").click();
    const sel = t.page.locator(".modal select[name=local]");
    if (!(await sel.inputValue())) await sel.selectOption({ index: 1 });
    await t.page.locator(".modal button:has-text('Confirmar ganho')").click();
    await t.page.waitForFunction(() => V.deal("ORC-219").status === "ganha");
    const code = await t.page.evaluate(() => V.deal("ORC-219").projeto);
    assert.deepEqual((await etapasDe(t, code)).map(e => e.nome), NOMES);
    assert.equal((await etapasDe(t, code))[0].resp, await t.page.evaluate(c => V.projeto(c).p.resp, code));
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("28.02 03.02.2 atividades do setor ficam dentro da etapa certa e as de conferência vêm do modelo (conf: true)", async () => {
  const t = await abrir("projeto.html?id=OBR-103-PRO-02", { usuario: "andrey" });
  try {
    const r = await t.page.evaluate(() => {
      const nomes = e => e.ativ.map(a => a.nome), conf = e => e.ativ.filter(a => a.conf).map(a => a.nome), setor = e => e.ativ.filter(a => !a.conf).map(a => a.nome);
      const por = (s, tp) => Object.fromEntries(V.novasEtapas(s, tp).map(e => [e.nome, e]));
      const sol = por("Energia Solar", "Fotovoltaico residencial"), cl = por("Climatização", "Boiler"), pi = por("Piscina", "Aquecimento de piscina"), el = por("Elétrica", "Adequação"), ar = por("Energia Solar", "Armazenamento de energia");
      const modelos = V.db.modelosConferencia;
      return {
        solLev: nomes(sol["Levantamento técnico"]), solTeste: setor(sol["Testes e conferência"]), solConf: conf(sol["Testes e conferência"]), solModelo: modelos["Fotovoltaico residencial"],
        clInst: nomes(cl["Instalação e acabamento"]), clLev: nomes(cl["Levantamento técnico"]), clConf: conf(cl["Testes e conferência"]), clModelo: modelos["Boiler"],
        piLev: nomes(pi["Levantamento técnico"]), elLev: nomes(el["Levantamento técnico"]), arLev: nomes(ar["Levantamento técnico"]),
        confSoNoTeste: [sol, cl, pi, el].every(m => Object.values(m).filter(e => e.nome !== "Testes e conferência").every(e => e.ativ.every(a => !a.conf))),
        outros: Object.values(sol).filter(e => !["Levantamento técnico", "Testes e conferência"].includes(e.nome)).map(e => e.ativ.length),
        tipos: Object.values(V.SETORES).flat(), modelosTipos: Object.keys(modelos), tamanhos: Object.values(modelos).map(l => l.length),
        seedConf: V.projeto("OBR-103-PRO-02").p.etapas[5].ativ.filter(a => a.conf).map(a => a.nome),
      };
    });
    assert.deepEqual(r.solLev, ["Visita no local", "Projeto elétrico", "Homologação na concessionária"]);
    assert.deepEqual(r.solTeste, ["Vistoria da concessionária", "Ativação do sistema"]);
    assert.deepEqual(r.solConf, r.solModelo);
    assert.deepEqual(r.clInst, ["Instalação hidráulica", "Instalação elétrica"]);
    assert.deepEqual(r.clLev, []);
    assert.deepEqual(r.clConf, r.clModelo);
    assert.deepEqual(r.piLev, ["Dimensionamento"]);
    assert.deepEqual(r.elLev, ["Projeto / ART"]);
    assert.deepEqual(r.arLev, r.solLev, "Armazenamento é do setor Energia Solar");
    assert.ok(r.confSoNoTeste);
    assert.deepEqual(r.outros, [0, 0, 0, 0, 0]);
    assert.deepEqual([...r.modelosTipos].sort(), [...r.tipos].sort());
    assert.ok(r.tamanhos.every(n => n >= 4 && n <= 6), String(r.tamanhos));
    assert.deepEqual(r.seedConf, r.clModelo);
    /* na tela, a atividade aparece dentro da etapa Instalação e acabamento */
    const inst = etapaI(t, 4);
    assert.match(await texto(t, '#p-etapas .et[data-i="4"]'), /Instalação e acabamento/);
    assert.match(await inst.textContent(), /Instalação hidráulica/);
    assert.match(await inst.textContent(), /Instalação elétrica/);
    assert.doesNotMatch(await etapaI(t, 1).textContent(), /Instalação hidráulica/);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("28.03 03.02.2 adicionar uma atividade pela tela e retirá-la (nada é apagado)", async () => {
  const t = await abrir("projeto.html?id=OBR-103-PRO-02", { usuario: "andrey" });
  try {
    const antes = await t.page.evaluate(() => V.projeto("OBR-103-PRO-02").p.etapas[5].ativ.length);
    await t.page.locator("#nova-at-5").fill("Conferir o aterramento do boiler");
    await t.page.locator('[data-addat="5"]').click();
    await t.page.locator('#p-etapas .et[data-i="5"] .atv', { hasText: "Conferir o aterramento do boiler" }).waitFor();
    let at = await t.page.evaluate(() => V.projeto("OBR-103-PRO-02").p.etapas[5].ativ.at(-1));
    assert.equal(at.nome, "Conferir o aterramento do boiler"); assert.equal(at.ok, false); assert.equal(at.arq, undefined);
    assert.equal(await t.page.evaluate(() => V.atividadesAbertas(V.projeto("OBR-103-PRO-02").p, 5)), antes + 1);
    /* regras: vazio e repetida recusados */
    const rr = await t.page.evaluate(() => { const p = V.projeto("OBR-103-PRO-02").p; return [V.addAtividade(p, 5, "   "), V.addAtividade(p, 5, "conferir o aterramento do boiler"), V.addAtividade(p, 99, "x")]; });
    rr.forEach(x => assert.equal(x.ok, false)); assert.ok(rr.every(x => x.erro));
    /* marcar e retirar */
    await t.page.locator(`#p-etapas .et[data-i="5"] .atv:has-text("Conferir o aterramento") input[type=checkbox]`).click();
    assert.equal(await t.page.evaluate(() => V.projeto("OBR-103-PRO-02").p.etapas[5].ativ.at(-1).ok), true);
    await t.page.locator(`#p-etapas .et[data-i="5"] .atv:has-text("Conferir o aterramento") [data-ret]`).click();
    await t.page.waitForFunction(() => !document.querySelector("#p-etapas").textContent.includes("Conferir o aterramento do boiler"));
    at = await t.page.evaluate(() => V.projeto("OBR-103-PRO-02").p.etapas[5].ativ.at(-1));
    assert.equal(at.nome, "Conferir o aterramento do boiler"); assert.ok(at.arq && at.arq.em && at.arq.por === "Andrey");
    assert.equal(await t.page.evaluate(() => V.atividadesAbertas(V.projeto("OBR-103-PRO-02").p, 5)), antes);
    assert.ok(await t.page.evaluate(() => V.db.hist.some(h => h.ref === "OBR-103-PRO-02" && /Conferir o aterramento/.test(h.to))));
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("28.04 03.02.3 editar responsável e prazo da etapa pela tela; responsável e data inválidos são recusados", async () => {
  const t = await abrir("projeto.html?id=OBR-098-PRO-02", { usuario: "andrey" });
  try {
    await t.page.locator('[data-ed="3"]').click();
    await t.page.selectOption(".modal select[name=resp]", "Jessica");
    await t.page.fill(".modal input[name=prazo]", await t.page.evaluate(() => V.off(9)));
    await t.page.locator(".modal button:has-text('Salvar')").click();
    const e = await t.page.evaluate(() => V.projeto("OBR-098-PRO-02").p.etapas[3]);
    assert.equal(e.resp, "Jessica"); assert.match(e.prazo, /^\d{4}-\d\d-\d\d$/);
    assert.match(await etapaI(t, 3).textContent(), /Jessica/);
    assert.match(await etapaI(t, 3).textContent(), new RegExp(await t.page.evaluate(() => V.fmtDate(V.off(9)))));
    assert.ok(await t.page.evaluate(() => V.db.hist.some(h => h.ref === "OBR-098-PRO-02" && /responsável/i.test(h.label) && h.to === "Jessica")));
    const r = await t.page.evaluate(() => {
      const p = V.projeto("OBR-098-PRO-02").p, antes = JSON.stringify(p.etapas[3]);
      const x = [V.editarEtapa(p, 3, { resp: "Fantasma", prazo: "" }), V.editarEtapa(p, 3, { resp: "João", prazo: "31/02/2026" }), V.editarEtapa(p, 3, { resp: "João", prazo: "2026-02-31" }), V.editarEtapa(p, 3, { resp: "João", prazo: "amanhã" }), V.editarEtapa(p, 42, { resp: "João", prazo: "" })];
      return { x, igual: antes === JSON.stringify(p.etapas[3]) };
    });
    r.x.forEach(x => { assert.equal(x.ok, false); assert.ok(x.erro); });
    assert.ok(r.igual, "recusar não altera nada");
    /* prazo vazio = sem prazo */
    assert.deepEqual(await t.page.evaluate(() => { const p = V.projeto("OBR-098-PRO-02").p; const x = V.editarEtapa(p, 3, { resp: "João", prazo: "" }); return [x.ok, p.etapas[3].prazo, p.etapas[3].resp]; }), [true, null, "João"]);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("28.05 03.02.3 etapa com prazo vencido aparece em Etapas atrasadas na Hoje do pós-venda; Meus tira as de outro responsável", async () => {
  const t = await abrir("projetos.html", { usuario: "jessica" });
  try {
    await t.page.evaluate(() => {
      const a = V.projeto("OBR-110-PRO-02").p, b = V.projeto("OBR-098-PRO-02").p;
      const r = [V.editarEtapa(a, 1, { resp: "Jessica", prazo: V.off(-4) }), V.editarEtapa(b, 2, { resp: "João", prazo: V.off(-2) }), V.editarEtapa(b, 4, { resp: "Jessica", prazo: V.off(6) })];
      if (!r.every(x => x.ok)) throw new Error("preparo falhou");
    });
    const lista = await t.page.evaluate(() => V.etapasAtrasadas().map(x => [x.p.code, x.i, x.e.nome, x.dias]));
    assert.ok(lista.some(x => x[0] === "OBR-103-PRO-02" && x[2] === "Instalação e acabamento" && x[3] > 0), "a etapa vencida do exemplo");
    assert.deepEqual(lista.filter(x => x[0] !== "OBR-103-PRO-02").map(x => x.slice(0, 2).concat(x[3])), [["OBR-110-PRO-02", 1, 4], ["OBR-098-PRO-02", 2, 2]]);
    assert.deepEqual(lista.map(x => x[3]), [...lista.map(x => x[3])].sort((x, y) => y - x), "o maior atraso primeiro");
    await t.ir("pv-hoje.html");
    const card = t.page.locator("#h-atrasadas");
    await card.waitFor();
    const todos = lim(await card.textContent());
    assert.match(todos, /Etapas atrasadas/);
    assert.match(todos, /OBR-110-PRO-02/); assert.match(todos, /Levantamento técnico/); assert.match(todos, /atrasada há 4 dias/i); assert.match(todos, /Jessica/);
    assert.match(todos, /OBR-098-PRO-02/); assert.match(todos, /Compra e recebimento de materiais/); assert.match(todos, /atrasada há 2 dias/i); assert.match(todos, /João/);
    assert.match(todos, /OBR-103-PRO-02/);
    assert.ok(await card.locator("a:has-text('Abrir')").count() >= 3);
    assert.equal(await card.locator(".row").count(), 3, "a etapa com prazo futuro não entra");
    await t.page.click('[data-s="meus"]');
    const meus = lim(await card.textContent());
    assert.match(meus, /OBR-110-PRO-02/); assert.doesNotMatch(meus, /OBR-098-PRO-02/); assert.doesNotMatch(meus, /OBR-103-PRO-02/);
    /* alerta de pós-venda por etapa atrasada */
    const n = await t.page.evaluate(() => V.alerts("posvenda").find(a => a.c.id === V.projeto("OBR-110-PRO-02").o.clientId));
    assert.ok(n && n.count >= 1);
    const antes = await t.page.evaluate(() => V.alerts("posvenda").map(a => [a.c.id, a.count]));
    await t.page.evaluate(() => V.editarEtapa(V.projeto("OBR-110-PRO-02").p, 1, { resp: "Jessica", prazo: "" }));
    const depois = await t.page.evaluate(() => V.alerts("posvenda").map(a => [a.c.id, a.count]));
    const cid = await t.page.evaluate(() => V.projeto("OBR-110-PRO-02").o.clientId);
    assert.equal((antes.find(x => x[0] === cid) || [0, 0])[1] - (depois.find(x => x[0] === cid) || [0, 0])[1], 1, "tirar o prazo vencido tira um alerta do cliente");
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("28.06 03.02.3 marcar materiais não muda a situação de projeto Agendado; marcar Instalação e acabamento muda para Em andamento", async () => {
  const t = await abrir("projeto.html?id=OBR-098-PRO-02", { usuario: "andrey" });
  try {
    assert.equal(await t.page.locator("#sit").inputValue(), "Agendada");
    await t.page.locator('input[data-et="2"]').click();
    assert.equal(await t.page.evaluate(() => V.projeto("OBR-098-PRO-02").p.etapas[2].ok), true);
    assert.equal(await t.page.locator("#sit").inputValue(), "Agendada");
    assert.equal(await t.page.evaluate(() => V.projeto("OBR-098-PRO-02").p.sit), "Agendada");
    await t.page.locator('input[data-et="4"]').click();
    assert.equal(await t.page.locator("#sit").inputValue(), "Em andamento");
    /* Execução de infraestrutura também muda */
    const r = await t.page.evaluate(() => {
      const p = V.projeto("OBR-112-PRO-02").p; const antes = [p.sit, V.marcarEtapa(p, 1, true), p.sit]; /* já feita no exemplo: segue Agendada */
      p.etapas[3].ok = false; p.etapas[3].em = null;
      V.marcarEtapa(p, 3, true); return antes.concat(p.sit);
    });
    assert.deepEqual(r, ["Agendada", true, "Agendada", "Em andamento"]);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("28.07 03.02.4 materiais: pedido, previsão e recebimento sem valores; recebido antes do pedido é recusado", async () => {
  const t = await abrir("projeto.html?id=OBR-098-PRO-02", { usuario: "andrey" });
  try {
    const f = t.page.locator("#f-mat");
    await f.waitFor();
    assert.equal(await t.page.locator("#f-mat").count(), 1);
    assert.equal(await t.page.locator("#p-etapas #f-mat").count(), 1);
    assert.equal(await etapaI(t, 2).locator("#f-mat").count(), 1, "o bloco fica na etapa de materiais");
    const d = await t.page.evaluate(() => [V.off(-5), V.off(3), V.off(4)]);
    await f.locator("input[name=pedido]").fill(d[0]); await f.locator("input[name=previsao]").fill(d[1]); await f.locator("input[name=recebido]").fill(d[2]);
    await f.locator("button:has-text('Salvar materiais')").click();
    const e = await t.page.evaluate(() => JSON.parse(JSON.stringify(V.projeto("OBR-098-PRO-02").p.etapas[2])));
    assert.deepEqual([e.pedido, e.previsao, e.recebido], d);
    assert.ok(await t.page.evaluate(() => V.db.hist.some(h => h.ref === "OBR-098-PRO-02" && /materiais/i.test(h.label + h.to))));
    /* recebido antes do pedido: a tela mostra o erro e nada muda */
    await t.page.locator("#f-mat input[name=recebido]").fill(await t.page.evaluate(() => V.off(-9)));
    await t.page.locator("#f-mat button:has-text('Salvar materiais')").click();
    assert.match(await toastTxt(t), /recebi/i);
    assert.equal(await t.page.evaluate(() => V.projeto("OBR-098-PRO-02").p.etapas[2].recebido), d[2]);
    const r = await t.page.evaluate(() => {
      const p = V.projeto("OBR-098-PRO-02").p;
      return [V.salvarMateriais(p, { pedido: V.off(-1), previsao: "", recebido: V.off(-2) }), V.salvarMateriais(p, { pedido: "ontem", previsao: "", recebido: "" }), V.salvarMateriais(p, { pedido: "2026-02-31" }), V.salvarMateriais({ etapas: [] }, { pedido: V.off(0) })];
    });
    r.forEach(x => { assert.equal(x.ok, false); assert.ok(x.erro); });
    assert.deepEqual(await t.page.evaluate(() => { const e = V.projeto("OBR-098-PRO-02").p.etapas[2]; return [e.pedido, e.previsao, e.recebido]; }), d);
    /* campo de valor é ignorado: nada de valor no dado nem na tela */
    await t.page.evaluate(() => V.salvarMateriais(V.projeto("OBR-098-PRO-02").p, { pedido: V.off(-6), previsao: V.off(3), recebido: "", valor: 1234, custo: 99 }));
    const json = await t.page.evaluate(() => JSON.stringify(V.projeto("OBR-098-PRO-02").p.etapas[2]));
    assert.doesNotMatch(json, /valor|custo|R\$|preco|preço/i);
    assert.deepEqual(Object.keys(JSON.parse(json)).sort(), ["ativ", "em", "nome", "ok", "pedido", "por", "previsao", "prazo", "recebido", "resp"].sort());
    await t.page.evaluate(() => V.load()); await t.ir("projeto.html?id=OBR-098-PRO-02");
    const html = await t.page.locator("#p-etapas").innerHTML();
    assert.doesNotMatch(html, /R\$|valor|custo|preço/i);
    assert.equal(await t.page.locator("#nova-et").count(), 0, "o campo antigo de adicionar etapa saiu");
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("28.08 03.02.3 Não se aplica: precisa de motivo, não vale para o contrato, conta no progresso, aparece escrito e dá para desfazer", async () => {
  const t = await abrir("projeto.html?id=OBR-098-PRO-02", { usuario: "andrey" });
  try {
    assert.equal(await t.page.locator('[data-na="0"]').count(), 0, "o contrato não tem o botão");
    const h0 = await texto(t, "#p-etapas h2");
    assert.match(h0, /Etapas · 2 de 7/);
    await t.page.locator('[data-na="3"]').click();
    await t.page.fill(".modal [name=motivo]", "   ");
    await t.page.locator(".modal button:has-text('Confirmar')").click();
    assert.match(await toastTxt(t), /motivo/i);
    assert.equal(await t.page.locator(".modal").count(), 1, "o formulário continua aberto");
    assert.equal(await t.page.evaluate(() => V.projeto("OBR-098-PRO-02").p.etapas[3].na), undefined);
    await t.page.fill(".modal [name=motivo]", "Obra sem infraestrutura nova");
    await t.page.locator(".modal button:has-text('Confirmar')").click();
    await t.page.waitForFunction(() => /Etapas · 3 de 7/.test(document.querySelector("#p-etapas h2").textContent));
    const e = await t.page.evaluate(() => JSON.parse(JSON.stringify(V.projeto("OBR-098-PRO-02").p.etapas[3])));
    assert.equal(e.ok, false); assert.equal(e.na.motivo, "Obra sem infraestrutura nova"); assert.equal(e.na.por, "Andrey"); assert.match(e.na.em, /^\d{4}-\d\d-\d\d$/);
    assert.match(await etapaI(t, 3).textContent(), /Não se aplica: Obra sem infraestrutura nova/);
    assert.equal(await t.page.evaluate(() => V.etapaFechada(V.projeto("OBR-098-PRO-02").p.etapas[3])), true);
    assert.match(await t.page.evaluate(() => V.progress(V.projeto("OBR-098-PRO-02").p)), /3\/7/);
    /* regras */
    const r = await t.page.evaluate(() => {
      const p = V.projeto("OBR-098-PRO-02").p;
      const x = [V.naoSeAplica(p, 0, "motivo"), V.naoSeAplica(p, 5, "  "), V.naoSeAplica(p, 99, "motivo"), V.naoSeAplica(p, 3, "outra vez"), V.naoSeAplica(p, 1, "etapa já feita")];
      const arq = V.projeto("OBR-087-PRO-01").p, ja = V.naoSeAplica(arq, 1, "x"); /* etapa já feita */
      const aberto = V.projeto("OBR-112-PRO-02").p; aberto.arq = { em: V.off(0), por: "Andrey", mot: "t" }; const ar = V.naoSeAplica(aberto, 3, "x"); aberto.arq = null;
      return { x, ja, ar, na0: p.etapas[0].na, na1: p.etapas[1].na };
    });
    r.x.forEach(x => { assert.equal(x.ok, false); assert.ok(x.erro); });
    assert.equal(r.ja.ok, false); assert.equal(r.ar.ok, false);
    assert.equal(r.na0, undefined); assert.equal(r.na1, undefined);
    /* desfazer */
    assert.equal(await t.page.evaluate(() => V.desfazerNaoSeAplica(V.projeto("OBR-098-PRO-02").p, 6).ok), false, "nada a desfazer");
    await t.page.evaluate(() => V.naoSeAplica(V.projeto("OBR-098-PRO-02").p, 6, "Entrega feita pelo cliente"));
    assert.equal(await t.page.evaluate(() => V.desfazerNaoSeAplica(V.projeto("OBR-098-PRO-02").p, 6).ok), true);
    await t.ir("projeto.html?id=OBR-098-PRO-02");
    await t.page.locator('[data-nadesf="3"]').click();
    await t.page.waitForFunction(() => /Etapas · 2 de 7/.test(document.querySelector("#p-etapas h2").textContent));
    assert.equal(await t.page.evaluate(() => V.projeto("OBR-098-PRO-02").p.etapas[3].na), undefined);
    assert.doesNotMatch(await etapaI(t, 3).textContent(), /Não se aplica:/);
    /* marcar como feita uma etapa "Não se aplica" retira a marca e fica no histórico */
    await t.page.evaluate(() => V.naoSeAplica(V.projeto("OBR-098-PRO-02").p, 6, "Cliente não quer"));
    await t.ir("projeto.html?id=OBR-098-PRO-02");
    await t.page.locator('input[data-et="6"]').click();
    const f = await t.page.evaluate(() => { const e = V.projeto("OBR-098-PRO-02").p.etapas[6]; return [e.ok, e.na, V.db.hist.filter(h => h.ref === "OBR-098-PRO-02" && /Etapa/.test(h.label) && /Entrega/.test(h.label)).map(h => h.from + ">" + h.to)]; });
    assert.equal(f[0], true); assert.equal(f[1], undefined);
    assert.ok(f[2].some(x => /n[ãa]o se aplica/i.test(x) && /feita/.test(x)), JSON.stringify(f[2]));
    /* a linha do tempo do local mostra o "Não se aplica" */
    await t.page.evaluate(() => V.naoSeAplica(V.projeto("OBR-098-PRO-02").p, 4, "Cliente não quer esta parte"));
    await t.ir("local.html?id=EMP-028&tab=linha");
    assert.match(await texto(t, ".tl"), /Não se aplica[^]*Cliente não quer esta parte/);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("28.09 03.02.3 marcar etapa com atividade em aberto pede confirmação: recusar não marca, aceitar marca", async () => {
  const t = await abrir("projeto.html?id=OBR-103-PRO-02", { usuario: "andrey" });
  try {
    assert.equal(await t.page.evaluate(() => V.atividadesAbertas(V.projeto("OBR-103-PRO-02").p, 4)), 2);
    let msg = null;
    t.page.once("dialog", d => { msg = d.message(); d.dismiss(); });
    await t.page.locator('input[data-et="4"]').click();
    await t.page.waitForTimeout(150);
    assert.equal(msg, "Esta etapa tem 2 atividade(s) em aberto. Marcar como feita mesmo assim?");
    assert.equal(await t.page.evaluate(() => V.projeto("OBR-103-PRO-02").p.etapas[4].ok), false);
    assert.equal(await t.page.locator('input[data-et="4"]').isChecked(), false, "a caixa volta a ficar vazia");
    msg = null;
    t.page.once("dialog", d => { msg = d.message(); d.accept(); });
    await t.page.locator('input[data-et="4"]').click();
    assert.equal(msg, "Esta etapa tem 2 atividade(s) em aberto. Marcar como feita mesmo assim?");
    await t.page.waitForFunction(() => V.projeto("OBR-103-PRO-02").p.etapas[4].ok); /* depois do OK a tela relê os dados antes de gravar */
    assert.equal(await t.page.evaluate(() => V.projeto("OBR-103-PRO-02").p.etapas[4].ok), true);
    /* etapa sem atividade aberta: sem pergunta */
    let perguntou = false; t.page.on("dialog", d => { perguntou = true; d.dismiss(); });
    await t.page.locator('input[data-et="6"]').click();
    assert.equal(perguntou, false);
    assert.equal(await t.page.evaluate(() => V.projeto("OBR-103-PRO-02").p.etapas[6].ok), true);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("28.10 03.02.2 modelo de conferência: editar vale para projeto novo e não muda o existente; lista vazia, item vazio e repetido são recusados", async () => {
  const t = await abrir("projetos.html", { usuario: "joao" });
  try {
    const antesSeed = await t.page.evaluate(() => V.projeto("OBR-103-PRO-02").p.etapas[5].ativ.filter(a => a.conf).map(a => a.nome));
    await t.page.locator("#mc").click();
    await t.page.selectOption(".modal select[name=tipo]", "Boiler");
    assert.equal((await t.page.locator(".modal textarea[name=itens]").inputValue()).split("\n").length, antesSeed.length);
    /* vazio: recusado pela tela */
    await t.page.fill(".modal textarea[name=itens]", "  \n \n");
    await t.page.locator(".modal button:has-text('Salvar')").click();
    assert.match(await toastTxt(t), /ao menos|pelo menos|vazi/i);
    assert.equal(await t.page.locator(".modal").count(), 1);
    await t.page.fill(".modal textarea[name=itens]", "Pressão da água testada\nVálvula de segurança conferida\nSem vazamentos nas conexões\nCliente orientado sobre o uso");
    await t.page.locator(".modal button:has-text('Salvar')").click();
    await t.page.waitForFunction(() => !document.querySelector(".modal"));
    const novo = ["Pressão da água testada", "Válvula de segurança conferida", "Sem vazamentos nas conexões", "Cliente orientado sobre o uso"];
    assert.deepEqual(await t.page.evaluate(() => V.db.modelosConferencia["Boiler"]), novo);
    assert.ok(await t.page.evaluate(() => V.db.hist.some(h => /conferência/i.test(h.label))));
    /* projeto existente igual, projeto novo com o modelo novo */
    assert.deepEqual(await t.page.evaluate(() => V.projeto("OBR-103-PRO-02").p.etapas[5].ativ.filter(a => a.conf).map(a => a.nome)), antesSeed);
    const code = await criarProjeto(t, "Climatização", "Boiler", "João");
    const conf = await t.page.evaluate(c => V.projeto(c).p.etapas[5].ativ.filter(a => a.conf), code);
    assert.deepEqual(conf.map(a => a.nome), novo); conf.forEach(a => assert.equal(a.conf, true));
    assert.deepEqual(await t.page.evaluate(() => V.projeto("OBR-103-PRO-02").p.etapas[5].ativ.filter(a => a.conf).map(a => a.nome)), antesSeed);
    /* regras */
    const r = await t.page.evaluate(() => [V.salvarModeloConferencia("Boiler", []), V.salvarModeloConferencia("Boiler", ["A", ""]), V.salvarModeloConferencia("Boiler", ["A", "  "]), V.salvarModeloConferencia("Boiler", ["Item", "item"]), V.salvarModeloConferencia("Tipo que não existe", ["A"]), V.salvarModeloConferencia("Boiler", "texto")]);
    r.forEach(x => { assert.equal(x.ok, false); assert.ok(x.erro); });
    assert.deepEqual(await t.page.evaluate(() => V.db.modelosConferencia["Boiler"]), novo);
    assert.deepEqual(await t.page.evaluate(() => V.salvarModeloConferencia("Boiler", ["Só este"])), { ok: true });
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("28.11 03.02.3 desativar uma pessoa passa as etapas ainda abertas dela a quem assume; as feitas ficam como estavam", async () => {
  const t = await abrir("projetos.html", { usuario: "vitor" });
  try {
    const r0 = await t.page.evaluate(() => {
      const p = V.projeto("OBR-103-PRO-02").p; const x = V.editarEtapa(p, 4, { resp: "Jessica", prazo: "" });
      const abertas = () => V.db.locais.flatMap(o => o.projetos.filter(q => q.sit !== "Concluída" && !q.arq).flatMap(q => q.etapas.map((e, i) => ({ c: q.code, i, e })))).filter(z => !V.etapaFechada(z.e));
      const feitas = V.db.locais.flatMap(o => o.projetos.flatMap(q => q.etapas.map((e, i) => ({ c: q.code, i, e })))).filter(z => z.e.ok && z.e.resp === "Jessica").map(z => z.c + ":" + z.i);
      return { x, minhas: abertas().filter(z => (z.e.resp || V.projeto(z.c).p.resp) === "Jessica").map(z => z.c + ":" + z.i), feitas };
    });
    assert.equal(r0.x.ok, true);
    assert.ok(r0.minhas.length >= 7 && r0.minhas.includes("OBR-103-PRO-02:4") && r0.minhas.includes("OBR-110-PRO-02:1"), String(r0.minhas));
    assert.ok(r0.feitas.length > 0);
    const res = await t.page.evaluate(() => V.mudarAcesso("jessica", false, "joao"));
    assert.equal(res.ok, true, res.erro);
    const d = await t.page.evaluate(() => {
      const abertas = V.db.locais.flatMap(o => o.projetos.filter(q => q.sit !== "Concluída" && !q.arq).flatMap(q => q.etapas.map((e, i) => ({ c: q.code, i, e })))).filter(z => !V.etapaFechada(z.e));
      return {
        deJessica: abertas.filter(z => (z.e.resp || V.projeto(z.c).p.resp) === "Jessica").length,
        paraJoao: ["OBR-103-PRO-02:4", "OBR-110-PRO-02:1"].map(k => { const [c, i] = k.split(":"); return V.projeto(c).p.etapas[+i].resp; }),
        feitas: V.db.locais.flatMap(o => o.projetos.flatMap(q => q.etapas.map((e, i) => ({ c: q.code, i, e })))).filter(z => z.e.ok && z.e.resp === "Jessica").map(z => z.c + ":" + z.i),
        hist: V.db.hist.some(h => h.ref === "OBR-110-PRO-02" && /Etapa/.test(h.label) && h.from === "Jessica" && h.to === "João"),
      };
    });
    assert.equal(d.deJessica, 0);
    assert.deepEqual(d.paraJoao, ["João", "João"]);
    assert.deepEqual(d.feitas, r0.feitas, "etapas já feitas continuam no nome de quem fez");
    assert.ok(d.hist);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("28.12 03.02 KEY v10, tutoriais com chave nova e o seed com contrato + seis etapas, uma delas vencida", async () => {
  assert.match(fonte("assets/app.js"), /const KEY = "viktra-crm-prototipo-v10"/);
  assert.match(fonte("projeto.html"), /V\.tutorial\("projeto-v9"/);
  assert.match(fonte("projetos.html"), /V\.tutorial\("projetos-v2"/);
  assert.match(fonte("local.html"), /V\.tutorial\("local-v5"/);
  assert.match(fonte("pv-hoje.html"), /V\.tutorial\("hoje-posvenda-v5"/);
  const t = await abrir("projetos.html", { usuario: "jessica" });
  try {
    assert.ok((await t.page.evaluate(() => Object.keys(localStorage))).includes("viktra-crm-prototipo-v10"));
    const s = await t.page.evaluate(() => V.db.locais.flatMap(o => o.projetos.map(p => ({ c: p.code, sit: p.sit, n: p.etapas.length, nomes: p.etapas.map(e => e.nome), ok: p.etapas.filter(e => e.ok).length, sem: !p.contrato && p.sit !== "Concluída", resp: p.etapas.every(e => V.TEAM.includes(e.resp)),
      ativAbertaFeita: p.etapas.filter(e => e.ok).every(e => e.ativ.every(a => a.ok)) }))));
    s.forEach(p => { assert.equal(p.n, 7, p.c); assert.deepEqual(p.nomes, NOMES, p.c); assert.ok(p.resp, p.c); assert.ok(p.ativAbertaFeita, p.c); });
    const esperado = { "Concluída": 7, "Em andamento": 4, "Agendada": 2, "Aguardando agendamento": 1 };
    s.forEach(p => assert.equal(p.ok, p.sem ? 0 : esperado[p.sit], p.c + " " + p.sit));
    assert.equal(await t.page.evaluate(() => V.etapasAtrasadas().filter(x => x.p.sit === "Em andamento").length), 1, "uma etapa vencida em projeto em andamento");
    assert.equal(await t.page.evaluate(() => V.etapasAtrasadas().length), 1);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("28.13 03.02.3 Projetos parados mostra a primeira etapa ainda não fechada como próxima", async () => {
  const t = await abrir("pv-hoje.html", { usuario: "andrey" });
  try {
    await t.page.evaluate(() => { const p = V.projeto("OBR-103-PRO-02").p; p.etapas[4].na = { motivo: "Sem parte hidráulica", em: V.off(-20), por: "Andrey" }; V.save(); });
    await t.ir("pv-hoje.html");
    const parados = t.page.locator(".card:has(h2:has-text('Projetos parados'))");
    const txt = lim(await parados.textContent());
    assert.match(txt, /OBR-103-PRO-02/); assert.match(txt, /próxima: Testes e conferência/);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

for (const [url, usuario] of [["projeto.html?id=OBR-103-PRO-02", "andrey"], ["pv-hoje.html", "andrey"], ["projetos.html", "joao"]]) {
  test(`28.14 03.02 em 375 px ${url} não rola para o lado`, async () => {
    const t = await abrir(url, { usuario, largura: 375 });
    try {
      await t.page.waitForTimeout(150);
      const w = await t.page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
      assert.ok(w.sw <= w.iw, `${url}: ${w.sw} > ${w.iw}`);
      assert.deepEqual(t.erros, []);
    } finally { await t.fechar(); }
  });
}

test("28.15 03.02 janela aberta (Editar etapa, Não se aplica, Materiais): outra aba muda o dado e salvar é recusado sem gravar", async () => {
  const t = await abrir("projeto.html?id=OBR-103-PRO-02", { usuario: "andrey" });
  try {
    const dado = (c, f) => t.page.evaluate(([c, f]) => { const p = V.projeto(c).p; return f === "prazo" ? p.etapas[2].prazo : f === "na" ? !!p.etapas[5].na : p.etapas.find(e => e.nome === V.MACRO[1]).pedido; }, [c, f]);
    const mexe = fn => t.page.evaluate(fn);
    /* Editar etapa */
    await t.page.locator('[data-ed="2"]').click();
    await mexe(() => { const p = V.projeto("OBR-103-PRO-02").p; p.etapas[2].prazo = V.off(9); V.save(); });
    await t.page.locator(".modal input[name=prazo]").fill(await t.page.evaluate(() => V.off(3)));
    await t.page.locator(".modal button:has-text('Salvar')").click();
    assert.match(await toastTxt(t), /alterada em outra janela/);
    assert.equal(await dado("OBR-103-PRO-02", "prazo"), await t.page.evaluate(() => V.off(9)));
    await t.page.locator(".modal [data-x]").click();
    /* Não se aplica */
    await t.page.locator('[data-na="5"]').click();
    await mexe(() => { const p = V.projeto("OBR-103-PRO-02").p; p.etapas[5].na = { motivo: "Outra aba", em: V.off(0), por: "João" }; V.save(); });
    await t.page.locator(".modal textarea[name=motivo]").fill("Meu motivo");
    await t.page.locator(".modal button:has-text('Confirmar')").click();
    assert.match(await toastTxt(t), /alterada em outra janela/);
    assert.equal(await t.page.evaluate(() => V.projeto("OBR-103-PRO-02").p.etapas[5].na.motivo), "Outra aba");
    await t.page.locator(".modal [data-x]").click();
    /* Materiais: o formulário já está na tela e guarda o que mostrou */
    await mexe(() => { const p = V.projeto("OBR-103-PRO-02").p; p.etapas.find(e => e.nome === V.MACRO[1]).pedido = V.off(-6); V.save(); });
    await t.page.locator("#f-mat input[name=pedido]").fill(await t.page.evaluate(() => V.off(-2)));
    await t.page.locator("#f-mat button").click();
    assert.match(await toastTxt(t), /alteradas em outra janela/);
    assert.equal(await dado("OBR-103-PRO-02", "pedido"), await t.page.evaluate(() => V.off(-6)));
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("28.16 03.02.4 Modelos de conferência com a janela aberta: outra aba muda a lista e salvar é recusado sem gravar", async () => {
  const t = await abrir("projetos.html", { usuario: "andrey" });
  try {
    await t.page.locator("#mc").click();
    const tipo = await t.page.locator(".modal select[name=tipo]").inputValue();
    await t.page.evaluate(tp => { V.db.modelosConferencia[tp] = ["Item de outra aba"]; V.save(); }, tipo);
    await t.page.locator(".modal textarea[name=itens]").fill("Item novo da minha janela");
    await t.page.locator(".modal button:has-text('Salvar')").click();
    assert.match(await toastTxt(t), /alterado em outra janela/);
    assert.deepEqual(await t.page.evaluate(tp => V.db.modelosConferencia[tp], tipo), ["Item de outra aba"]);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});
