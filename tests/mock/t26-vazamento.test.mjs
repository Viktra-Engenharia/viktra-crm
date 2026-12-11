import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { abrir } from "./helpers.mjs";

const MOCK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "mockup");
const telas = fs.readdirSync(MOCK).filter(f => f.endsWith(".html") && f !== "entrar.html").sort();

/* dado restrito: só a Diretoria vê (custos, fluxo, decisão de caixa) */
const RESTRITO = ["98765", "98.765", "54321", "54.321", "Sigiloso", "Falta de caixa", "Avanço autorizado", "Custo estimado"];
/* dado de cobrança: só Cobrança e Diretoria vêem (link, botões, a receber, vencido) */
const COBRANCA = ["boleto-reservado", "Registrar pagamento", "Registrar cobrança", "A receber", "Valor recebido", "Pago parcialmente", "Vencido", "Cobranças a fazer"];

/* eventos do "Avisar o cliente" do OBR-098-PRO-02 (ORC-215): a cobrança só para quem cobra, a compra só para a Diretoria */
const AVISO_COBRANCA = ["Cobrança da parcela 2 registrada"], AVISO_COMPRA = ["Material do projeto comprado"];

/* HTML da página sem os scripts */
const CORPO = () => { const c = document.body.cloneNode(true); c.querySelectorAll("script").forEach(s => s.remove()); return c.innerHTML; };

/* todas as telas, mais os endereços com id e aba */
const FIXOS = [
  ...telas,
  ...["contatos", "check", "pag", "custos", "hist"].map(k => `orcamento.html?id=ORC-215&tab=${k}`),
  "orcamentos.html?ver=ganha",
];
/* telas com abas: cada [data-tab] é clicado */
const COM_ABAS = ["projeto.html?id=OBR-098-PRO-02", "cliente.html?id=2", "local.html?id=EMP-028"];

/* prepara os dados uma vez (andrey, Diretoria) e guarda o localStorage inteiro */
let PREP = null;
function preparar() {
  return PREP ||= (async () => {
    const t = await abrir("fluxo.html", { usuario: "andrey" });
    try {
      const resultados = await t.page.evaluate(() => {
        const d = V.deal("ORC-215");
        return [
          V.salvarEstimado(d, 98765.43),
          V.salvarCompra(d, { desc: "Fornecedor Sigiloso Exemplo", valor: 54321.98, prev: V.off(3) }),
          V.autorizarAvanco(d, "Motivo Sigiloso Exemplo"),
          V.registrarCobranca(d, 2, { em: V.off(0), link: "https://exemplo.com/boleto-reservado" }),
          /* compra realizada e um aviso comum: os dois eventos restritos do projeto (cobrança e compra) entram no "Avisar o cliente" */
          V.realizarCompra(d, Math.max(...V.db.custos["ORC-215"].compras.map(k => +k.id)), { valor: 54321.98, em: V.off(0) }),
          V.sinalizarContato(V.projeto(d.projeto).p, "prazo", "Prazo da etapa mudou (aviso comum)"),
        ];
      });
      const dados = await t.page.evaluate(() => Object.entries(localStorage));
      assert.deepEqual(t.erros, []);
      return { resultados, dados };
    } finally { await t.fechar(); }
  })();
}

/* abre a página como a pessoa e grava nela o localStorage de andrey (sem as chaves de sessão) */
async function pessoa(usuario) {
  const { dados } = await preparar();
  const t = await abrir("index.html", { usuario });
  try {
    await t.page.evaluate(d => { for (const [k, v] of d) if (!k.endsWith("-sessao")) localStorage.setItem(k, v); }, dados);
    await t.ir("index.html");
    const guardado = await t.page.evaluate(() => JSON.stringify(V.db));
    assert.ok(guardado.includes("Sigiloso Exemplo") && guardado.includes("boleto-reservado"), `${usuario} em index.html: os dados de teste não chegaram ao navegador`);
    return t;
  } catch (e) { await t.fechar(); throw e; }
}

/* visita os endereços da pessoa e devolve [endereço, HTML] de cada um */
async function percorrer(t) {
  const visitas = [];
  const olhar = async endereco => {
    await t.ir(endereco);
    await t.page.locator("h1").first().waitFor({ state: "attached", timeout: 5000 });
    visitas.push([endereco, await t.page.evaluate(CORPO)]);
  };
  for (const e of FIXOS) await olhar(e);
  for (const base of COM_ABAS) {
    await olhar(base);
    const abas = await t.page.locator("[data-tab]").evaluateAll(bs => bs.map(b => b.dataset.tab));
    for (const k of abas) {
      await t.ir(base);
      await t.page.locator(`[data-tab="${k}"]`).first().click();
      visitas.push([`${base} aba ${k}`, await t.page.evaluate(CORPO)]);
    }
  }
  return visitas;
}

/* lista de "pessoa em endereço: aparece termo" para cada termo proibido achado */
const achados = (visitas, termos, usuario) => visitas.flatMap(([endereco, html]) => termos.filter(x => html.includes(x)).map(x => `${usuario} em ${endereco}: aparece "${x}"`));

test("02.05.2 preparo: estimado, compra, avanço autorizado, cobrança, compra realizada e aviso do ORC-215 devolvem ok", async () => {
  const { resultados } = await preparar();
  assert.deepEqual(resultados, [{ ok: true }, { ok: true }, { ok: true }, { ok: true }, { ok: true }, { ok: true }], "andrey em fluxo.html: estimado, compra, avanço, cobrança, compra realizada e aviso do ORC-215 devem dar ok");
  const t = await abrir("index.html", { usuario: "andrey" });
  try {
    const { dados } = await preparar();
    await t.page.evaluate(d => { for (const [k, v] of d) if (!k.endsWith("-sessao")) localStorage.setItem(k, v); }, dados);
    await t.ir("index.html");
    const tipos = await t.page.evaluate(() => V.projeto("OBR-098-PRO-02").p.avisar.eventos.map(e => e.tipo));
    assert.deepEqual(tipos, ["cobranca", "compra", "prazo"], "OBR-098-PRO-02 deve ter os eventos restritos de verdade");
  } finally { await t.fechar(); }
});

test("02.05.2 joao (equipe, sem perfil): nenhuma tela mostra custo, fluxo, decisão de caixa, cobrança nem recebimento", async () => {
  const t = await pessoa("joao");
  try {
    const v = await percorrer(t);
    assert.deepEqual(achados(v, [...RESTRITO, ...COBRANCA, ...AVISO_COBRANCA, ...AVISO_COMPRA], "joao"), []);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.05.2 vitor (Admin, sem Diretoria nem Cobrança): nenhuma tela mostra custo, fluxo, decisão de caixa, cobrança nem recebimento", async () => {
  const t = await pessoa("vitor");
  try {
    const v = await percorrer(t);
    assert.deepEqual(achados(v, [...RESTRITO, ...COBRANCA, ...AVISO_COBRANCA, ...AVISO_COMPRA], "vitor"), []);
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.05.2 jessica (Cobrança): nenhuma tela mostra dado da Diretoria; a cobrança aparece na aba Pagamento do ORC-215", async () => {
  const t = await pessoa("jessica");
  try {
    const v = await percorrer(t);
    assert.deepEqual(achados(v, [...RESTRITO, ...AVISO_COMPRA], "jessica"), []);
    const hoje = v.find(([e]) => e === "pv-hoje.html");
    assert.ok(hoje && hoje[1].includes(AVISO_COBRANCA[0]), "jessica em pv-hoje.html: não aparece \"Cobrança da parcela 2 registrada\"");
    const pag = v.find(([e]) => e === "orcamento.html?id=ORC-215&tab=pag");
    assert.ok(pag, "jessica: endereço orcamento.html?id=ORC-215&tab=pag não foi visitado");
    assert.ok(pag[1].includes("boleto-reservado"), "jessica em orcamento.html?id=ORC-215&tab=pag: não aparece \"boleto-reservado\"");
    assert.deepEqual(t.erros, []);
  } finally { await t.fechar(); }
});

test("02.05.2 andrey e ricardo (Diretoria): a aba Custos do ORC-215 mostra estimado, compra e motivo", async () => {
  for (const usuario of ["andrey", "ricardo"]) {
    const t = await pessoa(usuario);
    try {
      await t.ir("orcamento.html?id=ORC-215&tab=custos");
      const corpo = await t.page.evaluate(CORPO);
      for (const termo of ["98.765,43", "Fornecedor Sigiloso Exemplo", "Motivo Sigiloso Exemplo"])
        assert.ok(corpo.includes(termo), `${usuario} em orcamento.html?id=ORC-215&tab=custos: não aparece "${termo}"`);
      assert.deepEqual(t.erros, []);
    } finally { await t.fechar(); }
  }
});

test("02.05.2 03.01.4 Hoje do pós-venda: Jessica e Andrey veem Cobranças a fazer com parcela real; João e Vitor não veem cartão, botão nem valor de parcela", async () => {
  const visitar = async usuario => { const t = await pessoa(usuario); try { await t.ir("pv-hoje.html"); await t.page.locator("h1").first().waitFor({ state: "attached" }); return [await t.page.evaluate(CORPO), t.erros]; } finally { await t.fechar(); } };
  for (const usuario of ["jessica", "andrey"]) {
    const [html, erros] = await visitar(usuario);
    for (const x of ["Cobranças a fazer", "ORC-221", "9.500,00", "Registrar cobrança"]) assert.ok(html.includes(x), `${usuario} em pv-hoje.html: não aparece "${x}"`);
    assert.deepEqual(erros, []);
  }
  for (const usuario of ["joao", "vitor"]) {
    const [html, erros] = await visitar(usuario);
    assert.deepEqual(["Cobranças", "h-cobrancas", "Registrar cobrança", "parcela", "9.500,00", "10.000,00"].filter(x => html.includes(x)).map(x => `${usuario} em pv-hoje.html: aparece "${x}"`), []);
    assert.deepEqual(erros, []);
  }
});

test("02.05.2 03.03.3 Hoje do comercial e do pós-venda: Jessica e Andrey veem o aviso de cobrança, só Andrey vê o de compra; João e Vitor veem só o aviso comum, em nenhum lugar do HTML", async () => {
  const visitar = async usuario => {
    const t = await pessoa(usuario);
    try {
      const r = {};
      for (const tela of ["hoje.html", "pv-hoje.html"]) { await t.ir(tela); await t.page.locator("#h-avisar").waitFor({ state: "attached" }); r[tela] = [await t.page.evaluate(CORPO), await t.page.locator("#h-avisar").innerHTML()]; }
      return [r, t.erros];
    } finally { await t.fechar(); }
  };
  for (const [usuario, cobranca, compra] of [["andrey", true, true], ["jessica", true, false], ["joao", false, false], ["vitor", false, false]]) {
    const [r, erros] = await visitar(usuario);
    for (const tela of ["hoje.html", "pv-hoje.html"]) {
      const [html, cartao] = r[tela];
      assert.ok(cartao.includes("OBR-098-PRO-02") && cartao.includes("Prazo da etapa mudou (aviso comum)"), `${usuario} em ${tela}: o aviso comum do OBR-098-PRO-02 não aparece`);
      assert.equal(html.includes(AVISO_COBRANCA[0]), cobranca, `${usuario} em ${tela}: aviso de cobrança`);
      assert.equal(html.includes(AVISO_COMPRA[0]), compra, `${usuario} em ${tela}: aviso de compra`);
      if (!cobranca) assert.deepEqual(achados([[tela, html]], [...RESTRITO, ...COBRANCA], usuario), []);
    }
    assert.deepEqual(erros, []);
  }
});
