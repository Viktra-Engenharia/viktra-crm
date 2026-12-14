import { test } from "node:test";
import assert from "node:assert/strict";
import { abrir } from "./helpers.mjs";

const lim = s => String(s).replace(/\s+/g, " ").trim();
const P = "OBR-098-PRO-02"; /* solar do Condomínio Exemplo: contrato assinado */
const toastTxt = t => t.page.locator(".toast").last().textContent().then(lim);
const arquivaObra = (t, sim) => t.page.evaluate(([c, s]) => { V.projeto(c).o.arq = s ? { em: V.off(0), por: "Andrey" } : null; V.save(); }, [P, sim]);
const retrato = t => t.page.evaluate(c => { const p = V.projeto(c).p; return JSON.stringify([p, V.db.meetings.filter(m => m.projeto === c), V.db.hist.length]); }, P);

test("34.01 obra arquivada com projeto ativo: nenhuma regra de etapa, contrato, agendamento, reunião ou conclusão grava", async () => {
  const t = await abrir(`projeto.html?id=${P}`, { usuario: "andrey" });
  try {
    await t.page.evaluate(c => { const p = V.projeto(c).p; V.addAtividade(p, 1, "Medir o telhado (exemplo)"); V.naoSeAplica(p, 3, "Sem obra civil (exemplo)");
      V.agendarEntrega(p, { at: V.off(0) + "T08:00", team: ["Andrey"], cliPart: "" }); }, P);
    await arquivaObra(t, true);
    const antes = await retrato(t);
    const r = await t.page.evaluate(c => {
      const p = V.projeto(c).p, m = V.db.meetings.find(x => x.projeto === c), j = p.etapas[1].ativ.findIndex(a => a.nome === "Medir o telhado (exemplo)");
      return {
        editar: V.editarEtapa(p, 1, { resp: p.resp, prazo: V.off(5) }),
        materiais: V.salvarMateriais(p, { previsao: V.off(5) }),
        adicionar: V.addAtividade(p, 1, "Outra"),
        marcarAtividade: V.marcarAtividade(p, 1, j, true),
        retirar: V.retirarAtividade(p, 1, j),
        naoSeAplica: V.naoSeAplica(p, 2, "motivo"),
        desfazer: V.desfazerNaoSeAplica(p, 3),
        contrato: V.salvarContrato(p, { modelo: "novo" }),
        agendarEntrega: V.agendarEntrega(p, { at: V.off(2) + "T09:00", team: ["Andrey"] }),
        reagendar: V.reagendarEntrega(p, m.id, { at: V.off(2) + "T09:00", team: ["Andrey"] }),
        realizar: V.realizarEntrega(p, m.id, { notes: "ok", satisfacao: V.SATISFACAO[0] }),
        concluir: V.concluirProjeto(p, { confirmar: true }),
        etapa: V.marcarEtapa(p, 1, true),
        situacao: V.setSituacao(p, "Em andamento"),
      };
    }, P);
    for (const [nome, v] of Object.entries(r)) {
      if (nome === "etapa") assert.equal(v, false, nome);
      else if (nome !== "situacao") { assert.equal(v.ok, false, nome); assert.match(v.erro, /A obra deste projeto está arquivada/, nome); }
    }
    assert.equal(await retrato(t), antes, "nada foi gravado");

    await t.ir(`projeto.html?id=${P}`);
    assert.match(await t.page.locator("#p-obra-arq").innerText(), /obra deste projeto está arquivada/i);
    assert.equal(await t.page.locator("#sit").isDisabled(), true);
    assert.equal(await t.page.locator("#p-etapas input[type=checkbox]:not([disabled])").count(), 0);
    assert.equal(await t.page.locator("#p-etapas button, #p-etapas form, #agendar, #contrato, #concluir, #ct-dados").count(), 0);
    await t.page.evaluate(c => V.agendarForm(V.projeto(c).p), P);
    assert.equal(await t.page.locator(".modal").count(), 0);
    assert.match(await toastTxt(t), /A obra deste projeto está arquivada/);

    /* desarquivada a obra, tudo volta */
    await arquivaObra(t, false); await t.ir(`projeto.html?id=${P}`);
    assert.equal(await t.page.locator("#p-obra-arq").count(), 0);
    assert.equal(await t.page.locator("#sit").isDisabled(), false);
    assert.equal(await t.page.evaluate(c => V.editarEtapa(V.projeto(c).p, 1, { resp: V.projeto(c).p.resp, prazo: V.off(5) }).ok, P), true);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("34.02 obra arquivada: Editar projeto não grava data de instalação", async () => {
  const t = await abrir(`projeto.html?id=${P}`, { usuario: "andrey" });
  try {
    await arquivaObra(t, true); await t.ir(`projeto.html?id=${P}`);
    const antes = await retrato(t);
    await t.page.locator("#ed").click();
    await t.page.locator(".modal [name=agendado]").fill(await t.page.evaluate(() => V.off(9)));
    await t.page.locator(".modal .foot .btn:not(.ghost)").click();
    assert.match(await toastTxt(t), /A obra deste projeto está arquivada/);
    assert.equal(await retrato(t), antes);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("34.03 o aviso do primeiro prazo de uma etapa diz “definido”; só a troca diz “mudou”", async () => {
  const t = await abrir(`projeto.html?id=${P}`, { usuario: "andrey" });
  try {
    const r = await t.page.evaluate(c => {
      const p = V.projeto(c).p, nome = p.etapas[2].nome, textos = [], d = n => V.fmtDate(V.off(n));
      p.etapas[2].prazo = null; /* o exemplo já vem com prazo */
      for (const prazo of [V.off(5), V.off(8), ""]) {
        p.avisar = null;
        V.editarEtapa(p, 2, { resp: p.resp, prazo });
        textos.push(p.avisar.eventos[0].texto);
      }
      return { textos, esperado: [`Prazo da etapa ${nome} definido: ${d(5)}`, `Prazo da etapa ${nome} mudou: novo prazo ${d(8)}`, `Prazo da etapa ${nome} mudou: sem prazo`] };
    }, P);
    assert.deepEqual(r.textos, r.esperado);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});
