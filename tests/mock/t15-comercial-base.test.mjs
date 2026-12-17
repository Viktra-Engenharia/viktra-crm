import { test } from "node:test";
import assert from "node:assert/strict";
import { abrir, prontoParaGanhar } from "./helpers.mjs";

const confirmar = p => p.locator(".modal .foot .btn:not(.ghost)").click();
const toast = (p, txt) => p.locator(".toast").filter({ hasText: txt }).first().waitFor({ timeout: 3000 });
const ganhar = async (t, id) => {
  await t.ir("orcamento.html?id=" + id);
  await prontoParaGanhar(t.page, id);
  await t.page.click("#win");
  await confirmar(t.page);
  await toast(t.page, "Ganho!");
};

test("01.01.1 lead LEAD-026 vira prospect: sai de V.db.leads, guarda o código do lead, a origem e copia os contatos", async () => {
  const t = await abrir("leads.html");
  const p = t.page;
  try {
    const lead = await p.evaluate(() => { const l = V.db.leads.find(x => x.id === "LEAD-026"); return { contatos: l.contatos.map(c => ({ at: c.at, kind: c.kind, text: c.text })) }; });
    assert.equal(lead.contatos.length, 1);

    await p.click('[data-cv="LEAD-026"]');
    await confirmar(p);
    await p.waitForURL(/cliente\.html\?id=\d+/);

    const r = await p.evaluate(() => {
      const c = V.db.clients.find(x => x.lead === "LEAD-026");
      return {
        aindaNaLista: V.db.leads.some(l => l.id === "LEAD-026"),
        cliente: c && { id: c.id, nome: c.nome, lead: c.lead, origem: c.origem, psp: c.psp, cli: c.cli },
        contatos: c ? V.db.interactions.filter(i => i.clientId === c.id).map(i => ({ at: i.at, kind: i.kind, text: i.text })) : null,
      };
    });
    assert.equal(r.aindaNaLista, false);
    assert.equal(r.cliente.nome, "Fernanda Exemplo Costa");
    assert.equal(r.cliente.lead, "LEAD-026");
    assert.equal(r.cliente.origem, "Instagram");
    assert.equal(r.cliente.psp, "PSP-160");
    assert.equal(r.cliente.cli, null);
    assert.deepEqual(r.contatos, lead.contatos);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("01.01.2 telefone (16) 99100-0001 mostra aviso de possível duplicado e ainda salva (prospect e lead)", async () => {
  const t = await abrir("prospects.html");
  const p = t.page;
  try {
    const antes = await p.evaluate(() => V.db.clients.length);
    await p.click("#novo");
    await p.fill(".modal input[name=nome]", "Teste Duplicado");
    await p.fill(".modal input[name=tel]", "(16) 99100-0001");
    const aviso = p.locator(".modal #dup .warn");
    await aviso.waitFor();
    assert.match(await aviso.textContent(), /Possível duplicado/);
    assert.match(await aviso.textContent(), /Maria Exemplo da Silva/);
    await confirmar(p);
    await p.waitForURL(/cliente\.html\?id=\d+/);
    assert.equal(await p.evaluate(() => V.db.clients.length), antes + 1);
    assert.equal(await p.evaluate(() => V.db.clients.find(c => c.psp === "PSP-160").tel), "(16) 99100-0001");

    await t.ir("leads.html");
    const antesL = await p.evaluate(() => V.db.leads.length);
    await p.click("#novo");
    await p.fill(".modal input[name=nome]", "Outra Teste");
    await p.fill(".modal input[name=tel]", "(16) 99100-0001");
    await p.locator(".modal #dup .warn").waitFor();
    assert.match(await p.locator(".modal #dup .warn").textContent(), /Possível duplicado/);
    await confirmar(p);
    await toast(p, "Outra Teste cadastrado como LEAD-032.");
    assert.equal(await p.evaluate(() => V.db.leads.length), antesL + 1);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("01.01.6 perder orçamento sem classificação não salva: ORC-201 continua aberta", async () => {
  const t = await abrir("orcamento.html?id=ORC-201");
  const p = t.page;
  try {
    const hist = await p.evaluate(() => V.db.hist.length);
    await p.click("#lose");
    await p.locator(".modal select[name=mot]").waitFor();
    await confirmar(p);
    assert.equal(await p.locator(".modal").count(), 1);
    assert.equal(await p.evaluate(() => V.deal("ORC-201").status), "aberta");
    assert.equal(await p.evaluate(() => V.db.hist.length), hist);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("01.01.6 congelar ORC-202 põe o prospect em Leads > Congelados; reabrir tira", async () => {
  const t = await abrir("orcamento.html?id=ORC-202");
  const p = t.page;
  try {
    assert.equal(await p.evaluate(() => V.deal("ORC-202").clientId), 4);
    await p.click(".more summary");
    await p.click("#frz");
    await confirmar(p);
    assert.equal(await p.evaluate(() => V.deal("ORC-202").status), "congelada");
    assert.equal(await p.evaluate(() => V.pausa(V.client(4)).kind), "congelado");

    await t.ir("leads.html?aba=congelados");
    assert.equal(await p.locator('tr[data-href="cliente.html?id=4"]').count(), 1);

    await p.click('[data-reo="ORC-202"]');
    await p.fill(".modal input[name=acao]", "Retomar a conversa");
    await p.fill(".modal input[name=prox]", await p.evaluate(() => V.off(1)));
    await confirmar(p);
    await toast(p, "ORC-202 reaberto.");
    assert.equal(await p.evaluate(() => V.deal("ORC-202").status), "aberta");
    assert.equal(await p.evaluate(() => V.pausa(V.client(4))), null);
    assert.equal(await p.locator('tr[data-href="cliente.html?id=4"]').count(), 0);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("01.01.6 perder todos os orçamentos do cliente 11 põe o prospect em Leads > Perdidos", async () => {
  const t = await abrir("leads.html");
  const p = t.page;
  try {
    const abertos = await p.evaluate(() => V.db.deals.filter(d => d.clientId === 11 && V.ativo(d)).map(d => d.id));
    assert.deepEqual(abertos, ["ORC-207"]);
    for (const id of abertos) {
      await t.ir("orcamento.html?id=" + id);
      await p.click("#lose");
      await p.selectOption(".modal select[name=mot]", "Preço");
      await confirmar(p);
      await toast(p, "perdido.");
    }
    assert.equal(await p.evaluate(() => V.deal("ORC-207").status), "perdida");
    assert.equal(await p.evaluate(() => V.pausa(V.client(11)).kind), "perdido");

    await t.ir("leads.html?aba=perdidos");
    assert.equal(await p.locator('tr[data-href="cliente.html?id=11"]').count(), 1);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("01.01.4 ganhar ORC-201 cria exatamente um projeto; EMP-038 ganha OBR e o cliente 4 ganha CLI", async () => {
  const t = await abrir("orcamento.html?id=ORC-201");
  const p = t.page;
  try {
    const antes = await p.evaluate(() => ({ proj: V.db.locais.reduce((n, o) => n + o.projetos.length, 0), obr: V.local("EMP-038").obr, cli: V.client(4).cli }));
    assert.deepEqual(antes, { proj: antes.proj, obr: null, cli: null });

    await ganhar(t, "ORC-201");

    const depois = await p.evaluate(() => {
      const o = V.local("EMP-038");
      return { proj: V.db.locais.reduce((n, x) => n + x.projetos.length, 0), obr: o.obr, cli: V.client(4).cli, codigos: o.projetos.map(x => x.code), orc: o.projetos.map(x => x.orc), deal: V.deal("ORC-201").status, existe: !!V.deal("ORC-201") };
    });
    assert.equal(depois.proj, antes.proj + 1);
    assert.equal(depois.obr, "OBR-113");
    assert.equal(depois.cli, "CLI-071");
    assert.deepEqual(depois.codigos, ["OBR-113-PRO-01"]);
    assert.deepEqual(depois.orc, ["ORC-201"]);
    assert.equal(depois.deal, "ganha");
    assert.equal(depois.existe, true);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("01.01.5 ganhar ORC-202 do mesmo cliente e local reaproveita CLI e OBR", async () => {
  const t = await abrir("orcamento.html?id=ORC-201");
  const p = t.page;
  try {
    await ganhar(t, "ORC-201");
    const primeiro = await p.evaluate(() => ({ obr: V.local("EMP-038").obr, cli: V.client(4).cli, seq: { obr: V.db.seq.obr, cli: V.db.seq.cli } }));
    assert.equal(primeiro.obr, "OBR-113");
    assert.equal(primeiro.cli, "CLI-071");

    await ganhar(t, "ORC-202");

    const depois = await p.evaluate(() => {
      const o = V.local("EMP-038");
      return { obr: o.obr, cli: V.client(4).cli, codigos: o.projetos.map(x => x.code), seq: { obr: V.db.seq.obr, cli: V.db.seq.cli }, deal202: V.deal("ORC-202").status };
    });
    assert.equal(depois.obr, "OBR-113");
    assert.equal(depois.cli, "CLI-071");
    assert.deepEqual(depois.codigos, ["OBR-113-PRO-01", "OBR-113-PRO-02"]);
    assert.deepEqual(depois.seq, primeiro.seq);
    assert.equal(depois.deal202, "ganha");
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});
