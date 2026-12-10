import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { abrir } from "./helpers.mjs";

const MOCK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "mockup");
const telas = fs.readdirSync(MOCK).filter(f => f.endsWith(".html") && f !== "entrar.html").sort();

test("toda tela abre sem erro", async () => {
  assert.ok(telas.length > 0);
  const t = await abrir(telas[0]);
  try {
    for (const tela of telas) {
      t.erros.length = 0;
      await t.ir(tela);
      await t.page.locator("h1").first().waitFor({ state: "visible", timeout: 5000 });
      assert.deepEqual(t.erros, [], tela);
    }
  } finally { await t.fechar(); }
});

test("sem login vai para entrar", async () => {
  const t = await abrir("index.html", { usuario: null });
  try {
    await t.page.waitForURL(/entrar\.html/, { timeout: 5000 });
    assert.match(new URL(t.page.url()).pathname, /entrar\.html$/);
  } finally { await t.fechar(); }
});
