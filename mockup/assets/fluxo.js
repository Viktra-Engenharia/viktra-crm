/* Fluxo financeiro dos projetos e decisão de avançar: só a Diretoria vê e registra.
   Tudo em centavos inteiros. O fluxo é calculado na hora (nada é guardado); só a decisão fica em DB.custos[código].decisoes.
   Nada é bloqueado por falta de caixa: a decisão só registra quem avançou, quando e com quanta falta. Histórico sempre restrito. */
(function () {
  const { esc, off, money2, cents } = V;
  const AVISO = "Saldo dos projetos. Não é o saldo bancário e não inclui mão de obra.";
  const MSG_DIR = "Só a Diretoria autoriza o avanço.";
  const erro = e => ({ ok: false, erro: e });
  const R = c => money2(c / 100);
  const dmy = s => s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "—";
  const dmyh = s => dmy(s) + (s && s.length > 10 ? " " + s.slice(11, 16) : "");
  const reg = d => (V.db.custos || {})[d.id];
  const ro = d => !!d.arq || d.status === "perdida" || d.status === "congelada" || d.status === "cancelada";
  const decisoesDe = d => { const c = reg(d); return c && Array.isArray(c.decisoes) ? c.decisoes : []; };

  /* linhas, vencido e pendências de um orçamento */
  function porOrc(d, hoje) {
    const linhas = [], inc = [], ps = Array.isArray(d.parcelas) ? d.parcelas : [];
    let vencido = 0, plano = 0;
    const L = (data, texto, entrada, saida, previsto) => linhas.push({ data, orc: d.id, texto, entrada, saida, saldo: 0, previsto });
    for (const p of ps) {
      let pago = 0;
      plano += cents(p.valor);
      for (const b of (p.baixas || [])) if (!b.estorno) { const v = cents(b.valor); pago += v; L(b.em, `Recebido: parcela ${p.n} (${p.forma})`, v, 0, false); }
      const saldo = cents(p.valor) - pago;
      if (saldo > 0) { if (p.venc < hoje) vencido += saldo; else L(p.venc, `A receber: parcela ${p.n} (${p.forma})`, saldo, 0, true); }
    }
    const c = reg(d), compras = c && Array.isArray(c.compras) ? c.compras : [];
    let real = 0, prev = 0;
    for (const k of compras) {
      if (k.arq) continue;
      if (k.real) { const v = cents(k.real.valor); real += v; L(k.real.em, `Compra: ${k.desc}`, 0, v, false); }
      else { const v = cents(k.valor); prev += v; L(k.prev < hoje ? hoje : k.prev, `Compra prevista: ${k.desc}`, 0, v, true); }
    }
    if (!(c && c.concluidas)) {
      const est = c && c.est != null ? cents(c.est) : null;
      if (est == null) inc.push("custo estimado não informado");
      else if (est > real + prev) inc.push(`faltam ${R(est - real - prev)} de compras sem data`);
    }
    if (!ps.length) inc.push("sem forma de pagamento");
    else if (plano !== cents(d.valor || 0)) inc.push("as parcelas não batem com o valor do orçamento");
    return { linhas, vencido, inc };
  }

  function juntar(orcs, geral) {
    const hoje = off(0), vistos = new Set(), ds = [];
    (Array.isArray(orcs) ? orcs : []).forEach(d => { if (d && d.id && !vistos.has(d.id)) { vistos.add(d.id); ds.push(d); } });
    const pre = geral || ds.length > 1;
    let linhas = [], vencido = 0;
    const incompleto = [];
    ds.forEach(d => { const x = porOrc(d, hoje); linhas = linhas.concat(x.linhas); vencido += x.vencido; x.inc.forEach(t => incompleto.push(pre ? `${d.id}: ${t}` : t)); });
    /* mesmo dia: realizado antes do previsto; entrada antes de saída */
    linhas.sort((a, b) => a.data.localeCompare(b.data) || (a.previsto ? 1 : 0) - (b.previsto ? 1 : 0) || (a.saida > 0 ? 1 : 0) - (b.saida > 0 ? 1 : 0) || a.orc.localeCompare(b.orc));
    let acc = 0, saldoHoje = 0;
    linhas.forEach(l => { acc += l.entrada - l.saida; l.saldo = acc; if (!l.previsto) saldoHoje += l.entrada - l.saida; });
    let min = saldoHoje, faltaEm = hoje;
    linhas.forEach(l => { if (l.previsto && l.saldo < min) { min = l.saldo; faltaEm = l.data; } });
    const falta = min < 0 ? -min : 0;
    return { linhas, saldoHoje, falta, faltaEm: falta ? faltaEm : null, vencido, incompleto };
  }

  /* orçamentos do consolidado: ganhos, não arquivados, com projeto existente e não arquivado, enquanto houver o que acontecer */
  function lista() {
    if (!V.ehDiretoria()) return [];
    const projs = new Map(V.allProjects().map(p => [p.code, p]));
    return V.db.deals.filter(d => {
      if (d.status !== "ganha" || d.arq) return false;
      const p = d.projeto && projs.get(d.projeto); if (!p) return false;
      const c = reg(d);
      return p.sit !== "Concluída" || (d.parcelas || []).some(q => cents(q.valor) - (q.baixas || []).filter(b => !b.estorno).reduce((t, b) => t + cents(b.valor), 0) > 0)
        || !!(c && Array.isArray(c.compras) && c.compras.some(k => !k.arq && !k.real));
    });
  }

  V.fluxo = orcs => V.ehDiretoria() ? juntar(orcs, false) : null;
  V.fluxoProjeto = d => V.fluxo([d]);
  V.fluxoGeral = () => V.ehDiretoria() ? juntar(lista(), true) : null;
  V.fluxoLista = lista;

  /* "ok" | "incompleto" | "falta" | "autorizada"; null para quem não é Diretoria e para orçamento sem fluxo (perdido, congelado, arquivado) */
  V.situacaoCaixa = d => {
    if (!V.ehDiretoria() || !d || !d.id || ro(d)) return null;
    const f = V.fluxoProjeto(d), ds = decisoesDe(d), ult = ds[ds.length - 1];
    if (f.falta > 0) return ult && f.falta <= ult.falta ? "autorizada" : "falta";
    return f.incompleto.length ? "incompleto" : "ok";
  };

  /* decisão de avançar: não bloqueia nada, só deixa registrado */
  /* visto = { falta, faltaEm } que a janela mostrou: se o cálculo de hoje é outro, recusa */
  V.autorizarAvanco = (d, motivo, visto) => {
    if (!V.needActor()) return erro("");
    if (!V.ehDiretoria()) return erro(MSG_DIR);
    if (!d || !d.id) return erro("Orçamento não encontrado.");
    if (d.status !== "ganha" || d.arq) return erro("Só orçamento ganho e não arquivado tem avanço autorizado.");
    const f = V.fluxoProjeto(d);
    if (!(f.falta > 0)) return erro("Não há falta de caixa prevista: não é preciso autorizar.");
    if (visto && (visto.falta !== f.falta || visto.faltaEm !== f.faltaEm)) return erro(`A falta mudou para ${R(f.falta)} em ${dmy(f.faltaEm)} enquanto esta janela estava aberta. Confira e autorize de novo.`);
    const mot = String(motivo == null ? "" : motivo).trim();
    if (!mot) return erro("Escreva a justificativa para avançar mesmo com a falta de caixa.");
    if (mot.length > 500) return erro("A justificativa pode ter até 500 caracteres.");
    const db = V.db; if (!db.custos) db.custos = {};
    const c = db.custos[d.id] || (db.custos[d.id] = { est: null, compras: [], concluidas: false, decisoes: [] });
    if (!Array.isArray(c.compras)) c.compras = [];
    if (!Array.isArray(c.decisoes)) c.decisoes = [];
    c.decisoes.push({ em: V.now(), por: V.actor(), motivo: mot, falta: f.falta });
    V.track(d.id, "Decisão de caixa", "—", `Avanço autorizado com falta de ${R(f.falta)} em ${dmy(f.faltaEm)} · motivo: ${mot}`, { restrito: true });
    V.save();
    return { ok: true };
  };

  /* ---------- textos e telas ---------- */
  const ROT = { falta: ["alta", "Falta de caixa"], autorizada: ["navy", "Avanço autorizado"], incompleto: ["media", "Previsão incompleta"], ok: ["ok", "Sem falta de caixa prevista"] };
  /* situação escrita de um orçamento: { s, f, texto, cls, rotulo } */
  V.caixaSit = d => {
    const s = V.situacaoCaixa(d); if (!s) return null;
    const f = V.fluxoProjeto(d), ds = decisoesDe(d), ult = ds[ds.length - 1];
    const texto = s === "falta" ? `Falta de ${R(f.falta)} em ${dmy(f.faltaEm)}`
      : s === "autorizada" ? `Avanço autorizado por ${ult.por} em ${dmyh(ult.em)}. Falta atual de ${R(f.falta)} em ${dmy(f.faltaEm)}, até ${R(ult.falta)} autorizados`
      : s === "incompleto" ? `Previsão incompleta: ${f.incompleto.join("; ")}` : "Sem falta de caixa prevista";
    return { s, f, texto, cls: ROT[s][0], rotulo: ROT[s][1] };
  };
  /* uma linha para o bloco Materiais do projeto */
  V.caixaHtml = d => {
    const x = d && V.caixaSit(d); if (!x) return "";
    return `<div class="small" id="p-caixa" style="overflow-wrap:anywhere"><b>Caixa:</b> ${esc(x.texto)}</div>`;
  };
  V.fluxoFmt = { R, dmy, dmyh, AVISO };

  const tabela = (linhas, comOrc) => linhas.length
    ? `<div style="overflow-x:auto"><table><thead><tr><th>Data</th>${comOrc ? "<th>Orçamento</th>" : ""}<th>Descrição</th><th>Entrada</th><th>Saída</th><th>Saldo</th><th>Situação</th></tr></thead><tbody>${linhas.map(l =>
      `<tr data-f-lin><td>${dmy(l.data)}</td>${comOrc ? `<td><a href="orcamento.html?id=${esc(l.orc)}&tab=custos">${esc(l.orc)}</a></td>` : ""}<td style="overflow-wrap:anywhere">${esc(l.texto)}</td><td class="nw">${l.entrada ? R(l.entrada) : "—"}</td><td class="nw">${l.saida ? R(l.saida) : "—"}</td><td class="nw">${R(l.saldo)}</td><td>${l.previsto ? "previsto" : "realizado"}</td></tr>`).join("")}</tbody></table></div>`
    : `<p class="empty">Nenhum lançamento no fluxo.</p>`;
  V.fluxoTabela = tabela;

  /* cartão da aba Custos do orçamento (nunca para perdido, congelado ou arquivado) */
  V.fluxoCardHtml = d => {
    if (!V.ehDiretoria() || !d || ro(d)) return "";
    const x = V.caixaSit(d), f = x.f, ds = decisoesDe(d), ganha = d.status === "ganha";
    return `<div class="card" id="o-fluxo" style="margin-top:16px">
      <h3 style="margin:0 0 6px">Fluxo do projeto</h3>
      ${ganha ? "" : `<p class="note" id="f-simul"><b>Simulação: orçamento ainda não ganho</b></p>`}
      <p class="note" id="f-aviso">${esc(AVISO)}</p>
      <p id="f-sit" style="margin:10px 0;overflow-wrap:anywhere"><b>${esc(x.texto)}</b></p>
      ${x.s !== "incompleto" && f.incompleto.length ? `<p class="small" id="f-inc" style="overflow-wrap:anywhere">Previsão incompleta: ${esc(f.incompleto.join("; "))}</p>` : ""}
      <p class="small" id="f-hoje">Saldo hoje: <b>${R(f.saldoHoje)}</b> (só o que já foi recebido e comprado)</p>
      ${f.vencido > 0 ? `<p class="small" id="f-venc">Vencido sem data, fora do saldo: <b>${R(f.vencido)}</b></p>` : ""}
      ${tabela(f.linhas, false)}
      ${ganha && x.s === "falta" ? `<div style="margin-top:12px"><button class="btn" id="f-aut">Autorizar avanço</button></div>` : ""}
      ${ds.length ? `<h4 style="margin:16px 0 6px">Decisões anteriores</h4><div id="f-decisoes">${ds.slice().reverse().map(k => `<div class="pr" data-f-dec><b>${esc(k.por)}</b> em ${dmyh(k.em)} · falta de ${R(k.falta)}<div style="overflow-wrap:anywhere">${esc(k.motivo)}</div></div>`).join("")}</div>` : ""}
    </div>`;
  };
  V.bindFluxo = (root, d, after) => {
    const b = root.querySelector("#f-aut"); if (!b) return;
    b.onclick = () => {
      const f = V.fluxoProjeto(d), visto = { falta: f.falta, faltaEm: f.faltaEm };
      const bg = V.modal("Autorizar avanço", `<p class="small muted">${esc(d.id)} · nada é bloqueado: a decisão só fica registrada, com seu nome, a data e o valor da falta.</p>
        <p>Falta de <b id="am-falta">${R(f.falta)}</b> em <b id="am-em">${dmy(f.faltaEm)}</b>.</p>
        <label>Justificativa (obrigatória)</label><textarea name="mot" required maxlength="500" rows="4" placeholder="Por que avançar mesmo assim?"></textarea>`, fm => {
        const r = V.autorizarAvanco(d, fm.mot.value, visto);
        if (!r.ok) {
          if (r.erro) V.toast(r.erro);
          const g = V.fluxoProjeto(d); /* mostra o valor de agora e confere de novo no próximo clique */
          if (g.falta > 0 && (g.falta !== visto.falta || g.faltaEm !== visto.faltaEm)) { visto.falta = g.falta; visto.faltaEm = g.faltaEm; bg.querySelector("#am-falta").textContent = R(g.falta); bg.querySelector("#am-em").textContent = dmy(g.faltaEm); }
          return false;
        }
        V.toast("Avanço autorizado."); after && after();
      }, "Autorizar avanço");
    };
  };

  /* cartão do painel do pós-venda */
  V.caixaPainelHtml = () => {
    if (!V.ehDiretoria()) return "";
    const itens = V.fluxoLista().map(d => ({ d, x: V.caixaSit(d) })).filter(i => i.x);
    const cli = d => { const c = V.client(d.clientId); return c ? c.nome : ""; };
    const linha = i => `<div class="row"><div class="t"><a href="orcamento.html?id=${esc(i.d.id)}&tab=custos">${esc(i.d.id)}</a> · ${esc(cli(i.d))}<div class="small muted" style="overflow-wrap:anywhere">${esc(i.x.texto)}</div></div></div>`;
    const bloco = (s, tit) => { const l = itens.filter(i => i.x.s === s); return `<h3 style="margin:10px 0 4px">${tit} (${l.length})</h3>${l.map(linha).join("") || `<p class="empty">Nenhum.</p>`}`; };
    const inc = itens.filter(i => i.x.s === "incompleto").length;
    return `<div class="card" id="w-caixa" style="margin-top:16px"><h2>Caixa dos projetos <a class="btn ghost sm" href="fluxo.html">Abrir o fluxo →</a></h2>
      ${itens.length ? `${bloco("falta", "Com falta de caixa")}${bloco("autorizada", "Com avanço autorizado")}${inc ? `<p class="small muted">${inc} projeto(s) com previsão incompleta.</p>` : ""}` : `<p class="empty">Nenhum projeto com fluxo.</p>`}
      <p class="small muted">${esc(AVISO)}</p></div>`;
  };
})();
