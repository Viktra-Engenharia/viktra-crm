import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "mockup");
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".ico": "image/x-icon", ".md": "text/plain; charset=utf-8" };

// A chave do localStorage muda de versão em app.js: lê sempre do arquivo.
function chaveDoApp() {
  const src = fs.readFileSync(path.join(RAIZ, "assets", "app.js"), "utf8");
  const m = src.match(/const KEY = "([^"]+)"/);
  if (!m) throw new Error("const KEY não encontrada em assets/app.js");
  return m[1];
}

function subirServidor() {
  const srv = http.createServer((req, res) => {
    let rel = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (rel === "/favicon.ico") { res.writeHead(204); return res.end(); }
    if (rel.endsWith("/")) rel += "index.html";
    const arq = path.resolve(RAIZ, "." + rel);
    if (arq !== RAIZ && !arq.startsWith(RAIZ + path.sep)) { res.writeHead(403); return res.end(); }
    fs.readFile(arq, (err, buf) => {
      if (err) { res.writeHead(404); return res.end("não encontrado"); }
      res.writeHead(200, { "content-type": TIPOS[path.extname(arq)] || "application/octet-stream", "cache-control": "no-store" });
      res.end(buf);
    });
  });
  return new Promise((ok, falha) => {
    srv.once("error", falha);
    srv.listen(0, "127.0.0.1", () => ok(srv));
  });
}

// Um navegador por processo de teste (um arquivo = um processo), fechado sozinho quando ninguém o usa mais.
let navegador = null, abertos = 0, fim = null;
async function pegarNavegador() {
  clearTimeout(fim);
  abertos++;
  try {
    navegador ||= chromium.launch({ channel: "chrome" });
    return await navegador;
  } catch (e) { abertos--; navegador = null; throw e; }
}
function soltarNavegador() {
  abertos--;
  if (abertos > 0) return;
  fim = setTimeout(async () => {
    if (abertos > 0 || !navegador) return;
    const b = navegador; navegador = null;
    await b.then(x => x.close()).catch(() => {});
  }, 300);
}

export async function abrir(url, { usuario = "joao", largura = 1280 } = {}) {
  const srv = await subirServidor();
  const base = `http://127.0.0.1:${srv.address().port}/`;
  let browser;
  try { browser = await pegarNavegador(); } catch (e) { srv.close(); throw e; }
  const context = await browser.newContext({ viewport: { width: largura, height: 900 } });
  const sessKey = chaveDoApp() + "-sessao";
  await context.addInitScript(({ sessKey, usuario }) => {
    const gi = Storage.prototype.getItem;
    Storage.prototype.getItem = function (k) { return typeof k === "string" && k.startsWith("viktra-crm-tutorial") ? "1" : gi.call(this, k); };
    if (usuario && !sessionStorage.getItem("__teste_entrou")) {
      sessionStorage.setItem("__teste_entrou", "1");
      sessionStorage.setItem(sessKey, JSON.stringify({ usuario, em: Date.now(), ate: null }));
    }
  }, { sessKey, usuario });
  const page = await context.newPage();
  const erros = [];
  page.on("pageerror", e => erros.push(String(e.message || e)));
  page.on("console", m => { if (m.type() === "error") erros.push(m.text()); });
  const ir = async (alvo) => { await page.goto(new URL(alvo, base).href); await page.waitForLoadState("load"); };
  let fechado = false;
  const fechar = async () => {
    if (fechado) return; fechado = true;
    await context.close().catch(() => {});
    await new Promise(r => srv.close(r));
    soltarNavegador();
  };
  try { await ir(url); } catch (e) { await fechar(); throw e; }
  return { page, erros, ir, fechar };
}

/* requisitos do ganho (contrato assinado e forma de pagamento) já preenchidos, para os testes que tratam de outra coisa */
export const prontoParaGanhar = (page, orc) => page.evaluate(id => {
  const d = V.deal(id);
  d.contrato = V.off(0);
  if (!(d.parcelas || []).length) d.parcelas = [{ n: 1, forma: "Pix", valor: d.valor, venc: V.off(30), baixas: [] }];
  V.save();
}, orc);
