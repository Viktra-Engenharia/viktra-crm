import { test } from "node:test";
import assert from "node:assert/strict";
import { abrir } from "./helpers.mjs";

/* Jornada completa, do lead à reunião de entrega, num só navegador: as pessoas se revezam pelo botão Sair e pela tela de entrar.
   Tudo é feito por clique e formulário; V.* só é usado para LER datas, o ator e o que ficou gravado. */
const lim = s => String(s).replace(/\s+/g, " ").trim();
/* primeiro valor em reais de um texto, em centavos */
const reais = s => { const m = /R\$\s*(\d[\d.]*)(?:,(\d\d))?/.exec(lim(s)); assert.ok(m, "sem valor em reais: " + s); return Number(m[1].replace(/\./g, "")) * 100 + Number(m[2] || 0); };

const LEAD = "LEAD-032", CLIENTE = 16, EMP = "EMP-046", OBR = "OBR-113", PRO = "OBR-113-PRO-01";
const NOME = "Marcos Exemplo Teixeira";
/* valores que não se repetem em nenhum outro lugar: se aparecerem para quem não pode, é vazamento */
const EST = "22.345,67", PREVISTO = "20.456,78", REAL = "21.987,65", RECEBIDO = "4.321,09", SALDO = "31.678,91", DIF = "358,02";
const PROIBIDO = [EST, PREVISTO, REAL, RECEBIDO, SALDO, DIF, "Kit Sigiloso", "Motivo Sigiloso", "boleto-jornada",
  "Cobrança da parcela", "Material do projeto comprado", "Cobranças a fazer", "h-cobrancas", "Registrar cobrança", "Registrar pagamento", "Registrar compra",
  "Pago parcialmente", "Nada pago", "A receber", "Valor recebido", "vencida", "Saldo a receber", "saldo",
  "Custo estimado", "Falta de caixa", "Avanço autorizado", "Caixa dos projetos", "p-caixa"];

test("32 jornada V0 do lead à entrega, trocando de pessoa", { timeout: 300000 }, async tc => {
  const t = await abrir("entrar.html", { usuario: null });
  const { page } = t;
  try {
    /* toda requisição da jornada, a partir daqui (a tela de entrar é recarregada para contar também) */
    const base = new URL(page.url()).origin, pedidos = [];
    page.context().on("request", r => pedidos.push(r.url()));
    await t.ir("entrar.html");

    let aceitar = true;
    const dialogos = [];
    page.on("dialog", d => { dialogos.push(d.message()); aceitar ? d.accept() : d.dismiss(); });

    const txt = async sel => lim(await page.locator(sel).first().textContent());
    const toast = () => page.locator(".toast").last().textContent().then(lim);
    const corpo = () => page.evaluate(() => { const c = document.body.cloneNode(true); c.querySelectorAll("script, .toast").forEach(s => s.remove()); return c.innerHTML; });
    const off = n => page.evaluate(n => V.off(n), n);
    const projeto = () => page.evaluate(c => JSON.parse(JSON.stringify(V.projeto(c).p)), PRO);
    const campo = n => page.locator(`.modal [name=${n}]`);
    /* botão principal da janela; a janela tem de fechar (se a regra recusar, o erro mostra o aviso da tela) */
    const salvar = async () => {
      await page.locator(".modal .foot .btn:not(.ghost)").click();
      await page.locator(".modal").waitFor({ state: "detached", timeout: 3000 }).catch(async () => assert.fail("a janela não fechou: " + await toast()));
    };
    const entrar = async usuario => {
      if (!page.url().includes("entrar.html")) { await page.locator("#sair").click(); await page.waitForURL(/entrar\.html/); }
      await page.locator("#u").fill(usuario);
      await page.locator("#p").fill("exemplo-teste");
      await page.locator("#f button.btn").click();
      await page.waitForURL(u => !u.pathname.endsWith("entrar.html"));
      await page.waitForLoadState("load");
      assert.equal(await page.evaluate(() => V.member().usuario), usuario);
    };
    /* pelo menu: troca de área se precisar e clica no item */
    const menu = async (area, href) => {
      const aba = page.locator(".areas a", { hasText: area });
      if (!(await aba.getAttribute("class")).includes("on")) { await aba.click(); await page.waitForLoadState("load"); }
      await page.locator(`.side nav a[href="${href}"]`).click();
      await page.waitForURL(u => u.pathname.endsWith("/" + href));
      await page.locator("h1").first().waitFor();
    };
    const clicarLink = async (href, escopo = "#page") => {
      await page.locator(`${escopo} a[href="${href}"]`).first().click();
      await page.waitForURL(u => u.href.endsWith(href));
      await page.locator("h1").first().waitFor();
    };
    const abrirProjeto = async () => { await menu("Pós-venda", "projetos.html"); await clicarLink(`projeto.html?id=${PRO}`); };
    let orc = "";
    /* ainda em andamento: a linha da lista; ganho: a aba Ganhos */
    const abrirOrcamento = async ({ ganho = false } = {}) => { await menu("Comercial", "orcamentos.html"); if (ganho) await page.locator('[data-ver="ganha"]').click(); await page.locator(`#page td a[href="orcamento.html?id=${orc}"]`).click(); await page.waitForURL(new RegExp("orcamento\\.html\\?id=" + orc)); await page.locator("#o-info").waitFor(); };
    /* a tela de agora não pode ter nada de cobrança, recebimento, custo ou caixa */
    const semRestrito = async onde => { const html = await corpo(); assert.deepEqual(PROIBIDO.filter(x => html.includes(x)).map(x => `${onde}: aparece "${x}"`), []); };
    const contaSecao = () => page.locator("#p-etapas h2").textContent().then(lim);
    /* marca, uma a uma, as atividades abertas de uma etapa (a tela redesenha a cada clique) */
    const marcarAtividades = async i => {
      const abertas = page.locator(`[data-ativ^="${i}:"]:not(:checked)`);
      for (let n = await abertas.count(); n > 0; n--) await abertas.first().click();
      assert.equal(await abertas.count(), 0);
    };

    await tc.test("32.01 01.01.1 01.02 01.03.2 01.04.1 João: lead, prospect, orçamento de Energia Solar, etapas, contato e tarefa ao Andrey", async () => {
      await entrar("joao");
      await menu("Comercial", "leads.html");
      await page.locator("#novo").click();
      await campo("nome").fill(NOME);
      await campo("tel").fill("(16) 99100-0099");
      await campo("origem").selectOption("Instagram");
      await campo("interesse").selectOption("Energia Solar");
      await salvar();
      assert.match(await toast(), new RegExp(`${NOME} cadastrado como ${LEAD}`));
      await semRestrito("joao em leads.html");

      await page.locator(`[data-cv="${LEAD}"]`).click();
      await salvar();
      await page.waitForURL(new RegExp(`cliente\\.html\\?id=${CLIENTE}$`));
      assert.match(await txt("#c-resumo"), new RegExp(`${LEAD}.*PSP-160.*Prospect · nunca fechou`));
      assert.equal(await page.evaluate(id => !!V.lead(id), LEAD), false, "o lead sai da lista ao virar prospect");

      await page.locator("#nd").click();
      await campo("titulo").fill("Solar 8 kWp Exemplo");
      await campo("setor").selectOption("Energia Solar");
      await campo("tipo").selectOption("Fotovoltaico residencial");
      await campo("valor").fill("36000");
      await campo("local").selectOption("__novo");
      await campo("l_end").fill("Rua Exemplo das Acácias, 500");
      await page.locator(".modal .foot .btn:not(.ghost)").click();
      await page.waitForURL(/orcamento\.html\?id=ORC-\d+$/);
      orc = new URL(page.url()).searchParams.get("id");
      assert.match(await txt("#o-info"), new RegExp(`${NOME}.*R\\$ 36\\.000.*${EMP}`));
      assert.match(await txt("#o-etapas .st.cur"), /Novo/);

      await page.locator("#acts summary").click();
      await page.locator("#ed").click();
      await campo("stage").selectOption("Aguardando envio");
      await salvar();
      assert.match(await txt("#o-etapas .st.cur"), /Aguardando envio/);

      await page.locator("#nv").click();
      await campo("link").fill("https://drive.google.com/drive/folders/exemplo-jornada");
      assert.equal(await campo("foi").isChecked(), true);
      await campo("temp").selectOption("Quente");
      await salvar();
      assert.match(await txt("#o-etapas .st.cur"), /Em negociação/);

      await page.locator("#ct").click();
      await campo("kind").selectOption("Visita técnica");
      await campo("text").fill("Visita feita: o cliente pediu condição especial (Exemplo)");
      await salvar();
      assert.match(await txt("#o-contatos"), /Visita técnica .*João.*pediu condição especial/);

      await page.locator("#nt").click();
      await campo("t").fill("Aprovar a condição especial (Exemplo)");
      await campo("resp").selectOption("Andrey");
      await campo("due").fill(await off(1));
      await salvar();
      assert.match(await toast(), /Tarefa pedida a Andrey/);
      assert.match(await txt("#tk-card"), /Aprovar a condição especial \(Exemplo\).*Andrey · prazo/);
      await semRestrito("joao em orcamento.html");
    });

    await tc.test("32.02 01.04.3 02.02.1 02.02.2 Andrey: conclui a tarefa, informa o custo estimado e uma compra prevista", async () => {
      await entrar("andrey");
      await menu("Comercial", "hoje.html");
      const linha = page.locator("#h-cliente .tk", { hasText: "Aprovar a condição especial (Exemplo)" });
      assert.match(lim(await linha.textContent()), new RegExp(`Orçamento: ${orc} · Solar 8 kWp Exemplo`));
      await linha.locator('[data-ta="concluir"]').click();
      assert.match(await toast(), /Tarefa concluída/);
      assert.equal(await linha.count(), 0);
      await abrirOrcamento();
      await page.locator('[data-tab="custos"]').click();
      await page.locator("#c-est").click();
      await campo("est").fill("22345.67");
      await salvar();
      await page.locator("#c-add").click();
      await campo("desc").fill("Kit Sigiloso Exemplo");
      await campo("valor").fill("20456.78");
      await campo("prev").fill(await off(10));
      await salvar();
      assert.equal(await txt("#c-v-est"), "R$ " + EST);
      assert.equal(await txt("#c-v-prev"), "R$ " + PREVISTO);
    });

    await tc.test("32.03 01.01.4 01.05 02.01.6 03.03.2 João: combina as parcelas e ganha; meta, Ganhos e Painel acompanham, projeto com contrato + seis etapas e aviso", async () => {
      await entrar("joao");
      const numeros = async () => {
        await menu("Comercial", "orcamentos.html");
        await page.locator('[data-ver="ganha"]').click();
        const qtd = await page.locator('#page tr[data-href^="orcamento.html"]').count(), soma = reais(await txt("#g-resumo .num"));
        await menu("Comercial", "index.html");
        const noKanban = orc ? await page.locator(`#w-kanban .dcard[data-id="${orc}"]`).count() : 0;
        await menu("Comercial", "metas.html");
        const meta = page.locator("#m-quadro .card", { has: page.locator("h2", { hasText: /^João/ }) }).locator(".meta", { hasText: "Valor fechado" });
        const feito = reais(await meta.locator(".meta-foot .muted").textContent());
        await semRestrito("joao em metas.html");
        return { qtd, soma, feito, noKanban };
      };
      const antes = await numeros();

      await abrirOrcamento();
      await semRestrito("joao em orcamento.html antes de ganhar");
      await page.locator("#ed-forma").click();
      /* 1ª parcela já vencida (para ficar alertada depois da conclusão), 2ª na janela de cobrança, 3ª fora dela */
      for (const [forma, dias] of [["Pix", -2], ["Boleto", 5], ["Boleto", 35]]) {
        await campo("forma").selectOption(forma);
        await campo("valor").fill("12000");
        await campo("venc").fill(await off(dias));
        await page.locator("#pf-add").click();
      }
      assert.match(await txt("#pf-soma"), /Soma R\$ 36\.000,00 de R\$ 36\.000,00 · faltam R\$ 0,00/);
      await salvar();
      assert.match(await txt("#o-info"), /Pix 1x R\$ 12\.000,00 \+ Boleto 2x R\$ 24\.000,00/);

      /* 03.01: o contrato é preparado, enviado e assinado antes do ganho */
      const hoje = await off(0);
      const dadosContrato = async (campos) => {
        await page.locator("#ed-ct").click();
        for (const [n, v] of Object.entries(campos)) await campo(n).fill(v);
        await salvar();
      };
      await dadosContrato({ modelo: "Contrato padrão Exemplo", preparado: hoje, enviado: hoje });
      assert.match(await txt("#o-info"), /enviado/);
      await menu("Pós-venda", "pv-hoje.html");
      assert.match(await txt("#h-contratos"), new RegExp(`${orc}.*${NOME}.*Contrato: enviado`));
      await semRestrito("joao em pv-hoje.html");
      await abrirOrcamento();
      await page.locator("#win").click();
      await page.locator(".modal .foot .btn:not(.ghost)").click();
      assert.match(await toast(), /Para ganhar falta o contrato assinado/);
      await page.locator(".modal [data-x]").click();
      await dadosContrato({ assinado: hoje });
      assert.match(await txt("#o-info"), /assinado em/);

      await page.locator("#win").click();
      assert.equal(await campo("valor").inputValue(), "36000");
      assert.equal(await campo("local").inputValue(), EMP);
      assert.equal(await campo("resp").inputValue(), "João");
      await salvar();
      assert.match(await toast(), new RegExp(`Ganho! O ${orc} gerou o projeto ${PRO}.*${EMP} virou a obra ${OBR}.*CLI-071`));
      assert.match(await txt("#o-etapas"), new RegExp(`Gerou o projeto ${PRO}`));
      await semRestrito("joao em orcamento.html ganho");

      await clicarLink(`projeto.html?id=${PRO}`);
      assert.deepEqual((await page.locator("#p-etapas .et .n").allTextContents()).map(x => lim(x).replace(" (pós-venda)", "")),
        ["Assinatura do contrato", "Levantamento técnico", "Compra e recebimento de materiais", "Execução de infraestrutura", "Instalação e acabamento", "Testes e conferência", "Entrega ao cliente"]);
      assert.match(await contaSecao(), /Etapas · 1 de 7/);
      assert.match(await txt("#p-avisar"), new RegExp(`Avisar o cliente\\..*Venda fechada: ${orc} virou o projeto ${PRO}`));
      assert.match(await txt("#p-contrato"), /assinado.*Preparado em.*Enviado em.*Assinado em/);
      await semRestrito("joao em projeto.html novo");

      const depois = await numeros();
      assert.deepEqual([depois.qtd - antes.qtd, depois.soma - antes.soma, depois.feito - antes.feito], [1, 3600000, 3600000], "Ganhos e meta sobem 1 venda e R$ 36.000");
      assert.deepEqual([antes.noKanban, depois.noKanban], [1, 0], "o orçamento ganho sai do Kanban do Painel");
      await menu("Pós-venda", "pv-hoje.html");
      assert.ok(!(await txt("#h-contratos")).includes(PRO), "projeto novo não espera contrato");
      assert.match(await txt("#h-agendar"), new RegExp(`${PRO}.*${NOME}`));
      await semRestrito("joao em pv-hoje.html");
    });

    let recebidoAntes = 0;
    const metaRecebido = async () => {
      await menu("Comercial", "metas.html");
      const meta = page.locator("#m-quadro .card", { has: page.locator("h2", { hasText: /^Empresa/ }) }).locator(".meta", { hasText: "Valor recebido" });
      return reais(await meta.locator(".meta-foot .muted").textContent());
    };
    await tc.test("32.04 03.01.4 02.01 Jessica: Cobranças a fazer, cobra a 1ª parcela e dá a baixa parcial", async () => {
      await entrar("jessica");
      recebidoAntes = await metaRecebido();
      await menu("Pós-venda", "pv-hoje.html");
      const linhas = () => page.locator("#h-cobrancas .row", { hasText: orc }).allTextContents().then(l => l.map(lim));
      let l = await linhas();
      assert.equal(l.length, 2, "as parcelas 1 (vencida) e 2 (vence em 5 dias); a 3 está fora da janela");
      assert.match(l[0], /vencida há 2 dias.*parcela 1 · R\$ 12\.000,00/);
      assert.match(l[1], /vence em 5 dias.*parcela 2 · R\$ 12\.000,00/);
      assert.match(await txt("#h-avisar"), new RegExp(`${NOME}.*${PRO}`));
      await page.locator(`[data-cb="${orc}:1"]`).click();
      await campo("link").fill("https://exemplo.com/boleto-jornada");
      await salvar();
      l = await linhas();
      assert.equal(l.length, 1);
      assert.match(l[0], /parcela 2/);
      assert.match(await txt("#h-avisar"), /Cobrança da parcela 1 registrada/);

      await clicarLink(`orcamento.html?id=${orc}&tab=pag`, "#h-cobrancas");
      await page.locator('[data-baixa="1"]').click();
      await campo("valor").fill("4321.09");
      await salvar();
      assert.match(await toast(), /Pagamento registrado/);
      assert.match(await txt('#o-pag tr[data-parc="1"]'), new RegExp(`R\\$ 12\\.000,00.*R\\$ ${RECEBIDO}.*Vencida`));
      assert.match(await txt("#o-pag"), new RegExp(`Pago parcialmente.*R\\$ ${RECEBIDO} de R\\$ 36\\.000,00.*faltam R\\$ ${SALDO}`));
      assert.match(await txt("#o-pag tr.cobranca"), /Cobrada em \d\d\/\d\d por Jessica · Abrir a cobrança/);
    });

    await tc.test("32.05 03.01.1 03.01.2 03.01.3 03.03.4 João: o projeto já nasce com o contrato, agenda e registra o contato", async () => {
      await entrar("joao");
      const hoje = await off(0);
      await abrirProjeto();
      assert.equal(await page.locator("#contrato").count(), 0);
      let p = await projeto();
      assert.deepEqual([p.sit, p.agendado, p.contrato], ["Aguardando agendamento", null, hoje]);
      await page.locator("#agendar").click();
      const dia = await off(10);
      await campo("d").fill(dia);
      await salvar();
      p = await projeto();
      assert.deepEqual([p.sit, p.agendado, p.contrato], ["Agendada", dia, hoje]);

      const aviso = await txt("#p-avisar");
      assert.match(aviso, /Venda fechada.*Instalação agendada/);
      await semRestrito("joao em projeto.html com aviso");
      await page.locator("#p-avisar [data-av]").click();
      await campo("kind").selectOption("WhatsApp");
      await campo("text").fill("Avisei a data da instalação (Exemplo)");
      await semRestrito("joao na janela do contato");
      await salvar();
      assert.equal(await page.locator("#p-avisar").count(), 0);
      await page.locator('[data-tab="hist"]').click();
      assert.match(await txt("#p-contatos"), /João · .* · WhatsApp\s*Avisei a data da instalação/);
      await semRestrito("joao em projeto.html aba Evolução");
    });

    await tc.test("32.06 02.02 02.04.2 03.03.3 Ricardo: registra a compra realizada e autoriza o avanço; João e Jessica não veem o aviso de compra", async () => {
      await entrar("ricardo");
      await menu("Pós-venda", "pv-painel.html");
      await clicarLink(`orcamento.html?id=${orc}&tab=custos`, "#w-caixa");
      await page.locator('[data-c-reg="1"]').click();
      await campo("valor").fill("21987.65");
      await salvar();
      assert.equal(await txt("#c-sit"), `Comprado R$ ${REAL} de R$ ${EST}`);
      await page.locator("#f-aut").click();
      await campo("mot").fill("Motivo Sigiloso Exemplo");
      await salvar();
      assert.match(await txt("#f-sit"), /Avanço autorizado por Ricardo/);
      await abrirProjeto();
      assert.match(await txt("#p-avisar"), /Material do projeto comprado/);

      for (const usuario of ["jessica", "joao"]) {
        await entrar(usuario);
        for (const [area, tela] of [["Pós-venda", "pv-hoje.html"], ["Comercial", "hoje.html"]]) {
          await menu(area, tela);
          /* o contato do João não resolveu o aviso de cobrança, que ele não vê: segue pendente para quem cobra */
          if (tela === "pv-hoje.html") assert.equal((await txt("#h-avisar")).includes(PRO), usuario === "jessica", `${usuario} em ${tela}`);
          assert.ok(!(await corpo()).includes("Material do projeto comprado"), `${usuario} em ${tela}`);
          if (usuario === "joao") await semRestrito("joao em " + tela);
        }
      }
      await abrirProjeto();
      assert.equal(await page.locator("#p-avisar").count(), 0);
      await semRestrito("joao em projeto.html depois da compra");
    });

    await tc.test("32.07 03.02.3 03.02.4 03.04.1 03.04.2 03.04.3 João e Andrey: etapas, materiais, conferência, Não se aplica, entrega e conclusão", async () => {
      /* João (já no projeto): levantamento, materiais, "Não se aplica" e instalação */
      await marcarAtividades(1);
      await page.locator('[data-et="1"]').click();
      const hoje = await off(0), previsao = await off(3);
      await page.locator("#f-mat [name=pedido]").fill(hoje);
      await page.locator("#f-mat [name=previsao]").fill(previsao);
      await page.locator("#f-mat button").click();
      assert.match(await toast(), /Datas de materiais salvas/);
      await page.locator("#f-mat [name=recebido]").fill(hoje);
      await page.locator("#f-mat button").click();
      await page.locator('[data-et="2"]').click();
      await page.locator('[data-na="3"]').click();
      await campo("motivo").fill("A infraestrutura já existia no telhado (Exemplo)");
      await salvar();
      assert.equal((await projeto()).sit, "Agendada");
      await page.locator('[data-et="4"]').click();
      let p = await projeto();
      assert.deepEqual([p.sit, p.etapas[2].pedido, p.etapas[2].previsao, p.etapas[2].recebido], ["Em andamento", hoje, previsao, hoje]);
      assert.deepEqual(p.etapas.map(e => e.ok ? e.por : e.na ? "n/a" : "-"), ["João", "João", "João", "n/a", "João", "-", "-"]);
      assert.match(await txt('#p-etapas .et[data-i="3"]'), /Não se aplica: A infraestrutura já existia no telhado \(Exemplo\)/);
      assert.match(await contaSecao(), /Etapas · 5 de 7/);
      assert.equal(await page.locator("#concluir").count(), 0);
      await semRestrito("joao em projeto.html com etapas");

      /* Andrey: conferência, reunião de entrega e a tarefa que fica aberta */
      await entrar("andrey");
      await abrirProjeto();
      const itens = await page.locator("#p-conf .atv").count();
      assert.equal(itens, 5, "itens de conferência do modelo de Fotovoltaico residencial");
      await marcarAtividades(5);
      assert.match(await txt("#p-conf"), /5 de 5 feitos/);
      assert.equal((await page.locator("#p-conf .atv", { hasText: /feito por Andrey em/ }).count()), 5);
      await page.locator('[data-et="5"]').click();
      await page.locator("#ent-ag").click();
      await campo("at").fill(hoje + "T09:00");
      assert.equal(await page.locator(".modal [name=team][value=Andrey]").isChecked(), true);
      await page.locator(".modal [name=team][value=João]").check();
      await campo("cliPart").fill(NOME);
      await salvar();
      assert.match(await txt("#p-entrega"), /Reunião de entrega marcada para .*ainda não realizada.*Viktra: João, Andrey · Cliente: Marcos Exemplo Teixeira/);
      await page.locator("#ent-real").click();
      await campo("notes").fill("Sistema conferido e manual explicado ao cliente (Exemplo)");
      await campo("satisfacao").selectOption("Satisfeito");
      await salvar();
      assert.match(await txt("#p-entrega"), /realizada.*Satisfação do cliente: Satisfeito.*manual explicado/);
      assert.match(await contaSecao(), /Etapas · 7 de 7/);
      await page.locator("#nt").click();
      await campo("t").fill("Enviar o manual do inversor (Exemplo)");
      await campo("resp").selectOption("João");
      await salvar();

      /* João tenta concluir: a janela fala da tarefa, nunca do saldo; ele desiste */
      await entrar("joao");
      await abrirProjeto();
      await semRestrito("joao em projeto.html antes de concluir");
      aceitar = false; dialogos.length = 0;
      await page.locator("#concluir").click();
      assert.equal(dialogos.length, 1);
      assert.match(dialogos[0], /Tarefa aberta: Enviar o manual do inversor \(Exemplo\) \(com João\)/);
      assert.doesNotMatch(dialogos[0], /saldo|R\$|receber/i);
      assert.equal((await projeto()).sit, "Em andamento");

      /* Andrey vê o saldo na confirmação e conclui */
      await entrar("andrey");
      await abrirProjeto();
      aceitar = true; dialogos.length = 0;
      await page.locator("#concluir").click();
      assert.equal(dialogos.length, 1);
      assert.match(lim(dialogos[0]), new RegExp(`Tarefa aberta: Enviar o manual do inversor.*Saldo a receber: R\\$ ${SALDO}`));
      await page.waitForFunction(c => V.projeto(c).p.sit === "Concluída", PRO); /* depois do OK a tela relê os dados antes de gravar */
      p = await projeto();
      assert.deepEqual([p.sit, p.concluido], ["Concluída", hoje]);
      assert.equal(await page.locator("#sit").inputValue(), "Concluída");
      assert.equal(await page.locator("#concluir").count(), 0);
    });

    await tc.test("32.08 02.05.2 03.04.3 Vitor (Admin): vê cadastros e projeto, nada de cobrança, recebimento, custo, fluxo ou decisão de caixa", async () => {
      await entrar("vitor");
      const vistas = [];
      const olhar = async endereco => {
        await t.ir(endereco);
        await page.locator("h1").first().waitFor({ state: "attached" });
        await semRestrito("vitor em " + endereco);
        vistas.push(endereco);
        for (const aba of await page.locator("[data-tab]").evaluateAll(l => l.map(b => b.dataset.tab))) {
          await page.locator(`[data-tab="${aba}"]`).first().click();
          await semRestrito(`vitor em ${endereco} aba ${aba}`);
        }
      };
      for (const e of [`orcamento.html?id=${orc}`, `orcamento.html?id=${orc}&tab=pag`, `orcamento.html?id=${orc}&tab=custos`, `projeto.html?id=${PRO}`,
        `local.html?id=${EMP}`, `cliente.html?id=${CLIENTE}`, "orcamentos.html?ver=ganha", "hoje.html", "pv-hoje.html", "index.html", "pv-painel.html", "metas.html", "fluxo.html"]) await olhar(e);
      assert.equal(vistas.length, 13);
      /* o que ele vê: o cadastro e o projeto concluído */
      await t.ir(`cliente.html?id=${CLIENTE}`);
      assert.match(await txt("#c-resumo"), new RegExp(`PSP-160.*CLI-071.*Já é cliente.*${"\\(16\\) 99100-0099"}`));
      await t.ir(`projeto.html?id=${PRO}`);
      assert.match(await txt("#p-resumo"), new RegExp(`Concluída.*${NOME}.*${OBR}`));
      assert.match(await contaSecao(), /Etapas · 7 de 7/);
      await t.ir("fluxo.html");
      assert.equal(await txt("#f-recusa"), "Só a Diretoria vê esta tela.");
      assert.equal(await page.locator("#f-projetos, #f-consolidado, #k-saldo").count(), 0);
    });

    await tc.test("32.09 03.04.5 histórico no cliente, na obra e no projeto diz quem fez o quê", async () => {
      await entrar("andrey");
      const tabela = async url => {
        await t.ir(url);
        await page.locator("#page table").first().waitFor();
        return page.locator("#page table tr").evaluateAll(trs => trs.map(tr => [...tr.querySelectorAll("td")].map(td => td.textContent.replace(/\s+/g, " ").trim())).filter(c => c.length === 6));
      };
      /* [quem, registro, campo, para] */
      const DO_PROJETO = [
        ["João", PRO, /^Projeto$/, new RegExp("gerado pelo " + orc)],
                ["João", PRO, /^Etapa: Assinatura do contrato$/, /^feita$/],
        ["João", PRO, /^Situação$/, /^Agendada$/],
        ["João", PRO, /^Avisar o cliente$/, /contato registrado \(WhatsApp\)/],
        ["Jessica", PRO, /^Avisar o cliente$/, /Cobrança da parcela 1 registrada/],
        ["Ricardo", PRO, /^Avisar o cliente$/, /Material do projeto comprado/],
        ["João", PRO, /^Materiais: recebimento$/, /\d{4}/],
        ["João", PRO, /^Etapa: Execução de infraestrutura$/, /não se aplica: A infraestrutura já existia/],
        ["João", PRO, /^Etapa: Instalação e acabamento$/, /^feita$/],
        ["Andrey", PRO, /^Atividade$/, /^feita$/],
        ["Andrey", PRO, /^Reunião de entrega$/, /realizada · satisfação: Satisfeito/],
        ["Andrey", PRO, /^Etapa: Entrega ao cliente$/, /^feita$/],
        ["Andrey", PRO, /^Situação$/, /^Concluída$/],
      ];
      const paginas = [
        [`projeto.html?id=${PRO}&tab=hist`, DO_PROJETO],
        [`local.html?id=${EMP}&tab=hist`, [["João", EMP, /^Código de obra$/, new RegExp(OBR)], ...DO_PROJETO]],
        [`cliente.html?id=${CLIENTE}&tab=hist`, [["João", LEAD, /^Lead$/, /^criado$/], ["João", LEAD, /^Virou prospect$/, /PSP-160/], ["João", "PSP-160", /^Código de cliente$/, /CLI-071/], ...DO_PROJETO]],
      ];
      for (const [url, esperado] of paginas) {
        const l = await tabela(url);
        const falta = esperado.filter(([quem, ref, campo, para]) => !l.some(c => c[1] === quem && c[2] === ref && campo.test(c[3]) && para.test(c[5]))).map(e => e.join(" | "));
        assert.deepEqual(falta, [], url + ": linhas que faltam no histórico");
      }
    });

    await tc.test("32.10 02.01.3 02.02.3 03.04.4 recebido e a receber (Jessica), estimado x realizado (Andrey), parcela em aberto segue alertada", async () => {
      /* Andrey */
      await abrirOrcamento({ ganho: true });
      await page.locator('[data-tab="custos"]').click();
      assert.equal(await txt("#c-v-est"), "R$ " + EST);
      assert.equal(await txt("#c-v-real"), "R$ " + REAL);
      assert.equal(await txt("#c-v-prev"), "R$ 0,00");
      await page.locator("#c-fim").click();
      assert.equal(await txt("#c-sit"), `Diferença favorável de R$ ${DIF}`);

      /* Jessica */
      await entrar("jessica");
      assert.equal(await metaRecebido() - recebidoAntes, 432109, "a meta de Valor recebido da empresa sobe o que entrou");
      await abrirProjeto();
      assert.match(await txt("#p-pag"), new RegExp(`Pago parcialmente 1 vencida.*R\\$ ${RECEBIDO} de R\\$ 36\\.000,00`));
      await clicarLink(`orcamento.html?id=${orc}&tab=pag`, "#p-pag");
      assert.match(await txt("#o-pag"), new RegExp(`R\\$ ${RECEBIDO} de R\\$ 36\\.000,00.*faltam R\\$ ${SALDO}`));
      assert.match(await txt('#o-pag tr[data-parc="1"]'), /há 2 dias.*Vencida/);
      assert.match(await txt('#o-pag tr[data-parc="2"]'), /R\$ 12\.000,00.*A vencer/);
      assert.match(await txt('#o-pag tr[data-parc="3"]'), /R\$ 12\.000,00.*A vencer/);
      await clicarLink(`cliente.html?id=${CLIENTE}`, "#o-info");
      assert.match(await txt("#c-resumo"), new RegExp(`Alta Parcela 1 do ${orc} vencida há 2 dias`));
      await menu("Pós-venda", "pv-hoje.html");
      assert.match(await txt("#h-cobrancas"), new RegExp(`vence em 5 dias ${NOME} · ${orc} parcela 2`));
      await menu("Comercial", "orcamentos.html");
      await page.locator('[data-ver="ganha"]').click();
      assert.match(await txt(`#page tr[data-href="orcamento.html?id=${orc}"]`), new RegExp(`R\\$ ${RECEBIDO}\\s*Pago parcialmente 1 vencida`));
      assert.equal((await projeto()).sit, "Concluída");
    });

    await tc.test("32.11 03.03.2 nenhuma requisição externa e nenhum erro de página em toda a jornada", async () => {
      assert.ok(pedidos.length > 100, "as requisições foram contadas: " + pedidos.length);
      assert.deepEqual(pedidos.filter(u => !u.startsWith(base + "/")), []);
      assert.deepEqual(t.erros, []);
    });
  } finally { await t.fechar(); }
});
