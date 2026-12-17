/* Pagamento do orçamento: aba, formulário da forma de pagamento (parcelas), baixas e cobranças.
   Nenhuma regra mora aqui: tudo vem de V.salvarParcelas, V.registrarBaixa, V.estornarBaixa e V.registrarCobranca (app.js).
   A aba só existe para quem pode cobrar (V.podeCobrar); o formulário da forma de pagamento também serve a quem só informa a condição. */
(function () {
  const { esc, fmtDate, off, money2, cents, daysFromToday } = V;
  const ro = d => !!d.arq || d.status === "perdida" || d.status === "congelada" || d.status === "cancelada";
  const lim = d => !ro(d) && (d.status === "aberta" || d.status === "ganha");
  const falha = r => { if (r.erro) V.toast(r.erro); return r; };

  function situacao(d, p) {
    const saldo = cents(p.valor) - cents(V.pagoParcela(p));
    if (saldo <= 0) return { t: "Paga", cls: "ok", saldo, dias: 0 };
    if (d.status === "ganha" && p.venc < off(0)) return { t: "Vencida", cls: "alta", saldo, dias: -daysFromToday(p.venc) };
    return V.pagoParcela(p) > 0 ? { t: "Paga em parte", cls: "media", saldo, dias: 0 } : { t: "A vencer", cls: "cold", saldo, dias: 0 };
  }

  const ddmm = s => `${s.slice(8, 10)}/${s.slice(5, 7)}`;
  V.pgtoHtml = d => {
    if (!V.podeCobrar()) return "";
    const g = V.pgto(d), ps = d.parcelas || [], pode = lim(d), paga = pode && d.status === "ganha";
    const pct = g.total ? Math.min(100, 100 * g.pago / g.total) : 0;
    const semValor = !(d.valor > 0);
    const botao = pode && !semValor ? `<button class="btn sec sm" id="ed-pag">Editar forma de pagamento</button>` : "";
    const baixasHtml = p => (p.baixas || []).map(b => b.estorno
      ? `<tr class="baixa estornada"><td></td><td colspan="6" class="small muted">└ <s>${fmtDate(b.em)} · ${money2(b.valor)} · ${esc(b.forma)} · ${esc(b.por)}</s> <b>estornado</b> por ${esc(b.estorno.por)} em ${fmtDate(b.estorno.em)}</td></tr>`
      : `<tr class="baixa"><td></td><td colspan="${paga ? 5 : 6}" class="small">└ ${fmtDate(b.em)} · ${money2(b.valor)} · ${esc(b.forma)} · ${esc(b.por)}</td>${paga ? `<td><button class="btn ghost sm" data-estorno="${p.n}:${b.id}">Estornar</button></td>` : ""}</tr>`).join("");
    const cobradaHtml = p => p.cobrada ? `<tr class="cobranca"><td></td><td colspan="6" class="small">└ Cobrada em ${ddmm(p.cobrada.em)} por ${esc(p.cobrada.por)}${p.cobrada.link ? ` · <a href="${esc(p.cobrada.link)}" target="_blank" rel="noopener">Abrir a cobrança</a>` : ""}</td></tr>` : "";
    const linhas = ps.map(p => {
      const s = situacao(d, p), pago = V.pagoParcela(p), abre = paga && s.saldo > 0;
      return `<tr data-parc="${p.n}"><td>${p.n}</td><td>${esc(p.forma)}</td><td>${fmtDate(p.venc)}${s.dias ? ` · há ${s.dias} ${s.dias > 1 ? "dias" : "dia"}` : ""}</td><td>${money2(p.valor)}</td><td>${pago ? money2(pago) : "—"}</td><td><span class="tag ${s.cls}">${s.t}</span></td>
        <td><div style="display:flex;gap:6px;flex-wrap:wrap">${abre && !g.difere ? `<button class="btn sm" data-baixa="${p.n}">Registrar pagamento</button>` : ""}${abre ? `<button class="btn sec sm" data-cobr="${p.n}">Registrar cobrança</button>` : ""}</div></td></tr>${cobradaHtml(p)}${baixasHtml(p)}`;
    }).join("");
    return `<div class="card" id="o-pag">
      <div style="display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap"><div>${V.pgtoTag(d)}</div>${botao}</div>
      ${semValor ? `<p class="empty">Informe o valor do orçamento antes de combinar o pagamento.</p>` : ""}
      ${g.difere && !semValor ? `<div class="warn">As parcelas somam ${money2(g.plano)} e o orçamento é ${money2(g.total)}. Ajuste a forma de pagamento.</div>` : ""}
      ${semValor ? "" : `<p style="margin:12px 0">${money2(g.pago)} de ${money2(g.total)} <span class="prog" title="${Math.round(pct)}% pago"><i style="width:${pct}%"></i></span> <span class="small">faltam ${money2(g.saldo)}</span></p>`}
      ${ps.length ? `<div style="overflow-x:auto"><table><thead><tr><th>Nº</th><th>Forma</th><th>Vencimento</th><th>Valor</th><th>Pago</th><th>Situação</th><th></th></tr></thead><tbody>${linhas}</tbody></table></div>`
        : semValor ? "" : `<p class="empty">Nenhuma forma de pagamento combinada.${pode ? " Use <b>Editar forma de pagamento</b>." : ""}</p>`}
      ${d.status === "aberta" && ps.length ? `<p class="note">O pagamento só pode ser registrado depois que o orçamento for ganho.</p>` : ""}
      ${ro(d) ? `<p class="note">Este orçamento está ${d.arq ? "arquivado" : d.status === "perdida" ? "perdido" : d.status === "cancelada" ? "cancelado" : "congelado"}: o pagamento é só para consulta.</p>` : ""}
    </div>`;
  };

  V.bindPgto = (root, d, after) => {
    const ed = root.querySelector("#ed-pag"); if (ed) ed.onclick = () => V.parcelasForm(d, after);
    root.querySelectorAll("[data-baixa]").forEach(b => b.onclick = () => V.baixaForm(d, +b.dataset.baixa, after));
    root.querySelectorAll("[data-cobr]").forEach(b => b.onclick = () => V.cobrancaForm(d, +b.dataset.cobr, after));
    root.querySelectorAll("[data-estorno]").forEach(b => b.onclick = () => {
      const [n, id] = b.dataset.estorno.split(":").map(Number);
      const x = (d.parcelas.find(p => p.n === n).baixas || []).find(y => y.id === id);
      V.modal(`Estornar pagamento · parcela ${n}`, `<p>Estornar o pagamento de <b>${money2(x.valor)}</b> (${esc(x.forma)}, ${fmtDate(x.em)})? Ele continua no histórico, riscado, e o valor volta a ficar em aberto.</p>`, () => {
        const r = falha(V.estornarBaixa(d, n, id)); if (!r.ok) return false;
        V.toast("Pagamento estornado."); after && after();
      }, "Estornar");
    });
  };

  V.baixaForm = (d, n, after) => {
    const p = (d.parcelas || []).find(q => q.n === n); if (!p) return;
    const saldo = (cents(p.valor) - cents(V.pagoParcela(p))) / 100, visto = { venc: p.venc, valor: p.valor }; /* a parcela como a janela a mostra */
    V.modal(`Registrar pagamento · parcela ${n}`, `<p class="small muted">${esc(p.forma)} · vence em ${fmtDate(p.venc)} · saldo ${money2(saldo)}</p>
      <div class="grid g3"><div><label>Valor recebido (R$)</label><input name="valor" type="number" step="0.01" min="0.01" required value="${saldo}"></div>
      <div><label>Data</label><input name="em" type="date" required value="${off(0)}" max="${off(0)}"></div>
      <div><label>Forma</label><select name="forma">${V.opts(V.FORMAS, p.forma)}</select></div></div>`, f => {
      const r = falha(V.registrarBaixa(d, n, { valor: f.valor.value, em: f.em.value, forma: f.forma.value, visto })); if (!r.ok) return false;
      V.toast("Pagamento registrado."); after && after();
    }, "Registrar");
  };

  V.cobrancaForm = (d, n, after) => {
    const p = (d.parcelas || []).find(q => q.n === n); if (!p) return;
    const c = p.cobrada, visto = { venc: p.venc, valor: p.valor };
    V.modal(`Registrar cobrança · parcela ${n}`, `<p class="small muted">${esc(p.forma)} · vence em ${fmtDate(p.venc)} · saldo ${money2((cents(p.valor) - cents(V.pagoParcela(p))) / 100)}${c ? ` · já cobrada em ${ddmm(c.em)} por ${esc(c.por)}; a nova cobrança substitui, e a anterior fica no histórico` : ""}</p>
      <div class="grid g2"><div><label>Data da cobrança</label><input name="em" type="date" required value="${off(0)}" max="${off(0)}"></div>
      <div><label>Link da cobrança (opcional)</label><input name="link" type="url" placeholder="https://…"></div></div>`, f => {
      const r = falha(V.registrarCobranca(d, n, { em: f.em.value, link: f.link.value, visto })); if (!r.ok) return false;
      V.toast("Cobrança registrada."); after && after();
    }, "Registrar");
  };

  V.parcelasForm = (d, after) => {
    const rows = (d.parcelas || []).map(p => ({ n: p.n, forma: p.forma, valor: String(p.valor), venc: p.venc, travada: (p.baixas || []).length > 0, estorno: (p.baixas || []).length > 0 && !(p.baixas || []).some(b => !b.estorno) }));
    const soma = () => rows.reduce((t, r) => t + (Number.isFinite(cents(r.valor)) ? cents(r.valor) : 0), 0);
    const bg = V.modal("Forma de pagamento", `
      <p class="small muted">${esc(d.id)} · valor do orçamento <b>${money2(d.valor)}</b>. As alterações só valem ao salvar.</p>
      <div class="grid g2" style="grid-template-columns:repeat(auto-fit,minmax(130px,1fr))">
        <div><label>Forma</label><select name="forma">${V.opts(V.FORMAS, "Pix")}</select></div>
        <div><label>Valor total (R$)</label><input name="valor" type="number" step="0.01" min="0.01"></div>
        <div><label>Em quantas vezes</label><input name="vezes" type="number" min="1" max="60" step="1" value="1"></div>
        <div><label>Primeiro vencimento</label><input name="venc" type="date" value="${off(30)}"></div>
      </div>
      <div style="margin:10px 0"><button type="button" class="btn sec sm" id="pf-add">Adicionar</button></div>
      <div id="pf-lista"></div><p class="small" id="pf-soma" style="margin-top:10px"></p><div class="warn" id="pf-erro" role="alert" hidden></div>`, f => {
      const r = V.salvarParcelas(d, rows.map(x => ({ n: x.n, forma: x.forma, valor: x.valor, venc: x.venc })));
      if (!r.ok) { if (r.erro) { V.toast(r.erro); const e = bg.querySelector("#pf-erro"); e.textContent = r.erro; e.hidden = false; } return false; }
      V.toast("Forma de pagamento salva."); after && after();
    }, "Salvar");
    const f = bg.querySelector("form"), lista = bg.querySelector("#pf-lista");
    const falta = () => (cents(d.valor) - soma()) / 100;
    const rodape = () => { bg.querySelector("#pf-soma").innerHTML = `Soma <b>${money2(soma() / 100)}</b> de ${money2(d.valor)} · ${falta() < 0 ? "passa" : "faltam"} <b>${money2(Math.abs(falta()))}</b>`; };
    const sugerir = () => { f.valor.value = falta() > 0 ? falta() : ""; };
    const desenha = () => {
      lista.innerHTML = rows.map((r, i) => `<div class="prow" data-i="${i}" style="display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end;margin-bottom:6px">
        <div style="flex:1 1 120px"><label>Forma</label><select data-k="forma">${V.opts(V.FORMAS, r.forma)}</select></div>
        <div style="flex:1 1 120px"><label>Valor (R$)</label><input data-k="valor" type="number" step="0.01" min="0.01" value="${esc(r.valor)}"></div>
        <div style="flex:1 1 120px"><label>Vencimento</label><input data-k="venc" type="date" value="${esc(r.venc)}"></div>
        ${r.travada ? `<span class="small muted" style="flex:0 0 96px;padding-bottom:10px">${r.estorno ? "tem estorno" : "tem pagamento"}</span>` : `<button type="button" class="btn ghost sm" style="flex:0 0 96px" data-rm="${i}">Remover</button>`}</div>`).join("") || `<p class="empty">Nenhuma parcela ainda. Preencha acima e use <b>Adicionar</b>.</p>`;
      lista.querySelectorAll(".prow").forEach(el => el.querySelectorAll("[data-k]").forEach(inp => inp.oninput = inp.onchange = () => { rows[+el.dataset.i][inp.dataset.k] = inp.value; rodape(); sugerir(); }));
      lista.querySelectorAll("[data-rm]").forEach(b => b.onclick = () => { rows.splice(+b.dataset.rm, 1); desenha(); });
      rodape(); sugerir();
    };
    const adicionar = () => {
      const total = cents(f.valor.value), n = Number(f.vezes.value);
      if (!f.valor.value || !(total > 0)) { V.toast("Informe o valor."); return f.valor.focus(); }
      if (!Number.isInteger(n) || n < 1 || n > 60) { V.toast("Informe em quantas vezes (de 1 a 60)."); return f.vezes.focus(); }
      if (!f.venc.value) { V.toast("Informe o primeiro vencimento."); return f.venc.focus(); }
      V.dividir(total / 100, n).forEach((v, i) => rows.push({ forma: f.forma.value, valor: String(v), venc: V.addMeses(f.venc.value, i), travada: false }));
      f.vezes.value = 1; desenha();
    };
    bg.querySelector("#pf-add").onclick = adicionar;
    ["valor", "vezes", "venc"].forEach(k => f[k].addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); adicionar(); } }));
    desenha();
  };
})();
