/* Custos de materiais do orçamento: só a Diretoria vê e registra. Regras (V.salvarEstimado, V.salvarCompra, ...) e a aba Custos ficam aqui.
   Os dados moram em DB.custos[código do orçamento] = { est, compras, concluidas, decisoes }, nunca dentro do orçamento.
   Todo histórico sai com { restrito: true }: só a Diretoria vê. Para quem não é Diretoria nada aparece, nem a aba. */
(function () {
  const { esc, fmtDate, off, money2, cents } = V;
  const MSG = "Só a Diretoria vê e registra custos.", MSG_REABRA = "Reabra as compras antes.", R = { restrito: true };
  const erro = e => ({ ok: false, erro: e });
  const dataOk = s => typeof s === "string" && /^\d{4}-\d\d-\d\d$/.test(s) && V.iso(V.parse(s)) === s;
  const blank = () => ({ est: null, compras: [], concluidas: false, decisoes: [] });
  const reg = d => (V.db.custos || {})[d.id];
  const lido = d => { const c = reg(d) || blank(); return { est: c.est == null ? null : c.est, compras: Array.isArray(c.compras) ? c.compras : [], concluidas: !!c.concluidas }; };
  const obter = d => { const db = V.db; if (!db.custos) db.custos = {}; const c = db.custos[d.id] || (db.custos[d.id] = blank()); if (!Array.isArray(c.compras)) c.compras = []; if (!Array.isArray(c.decisoes)) c.decisoes = []; return c; };
  const ro = d => !!d.arq || d.status === "perdida" || d.status === "congelada" || d.status === "cancelada";
  const lim = d => !ro(d) && (d.status === "aberta" || d.status === "ganha");
  const falha = r => { if (r.erro) V.toast(r.erro); return r; };
  /* texto do campo ou número -> centavos; NaN se não for número; null se vazio */
  const cts = v => {
    if (v == null || (typeof v === "string" && v.trim() === "")) return null;
    let c = NaN;
    if (typeof v === "number") c = cents(v);
    else if (typeof v === "string" && /^-?\d+([.,]\d+)?$/.test(v.trim())) c = cents(v.trim().replace(",", "."));
    return Number.isFinite(c) && Math.abs(c) < 1e13 ? (c === 0 ? 0 : c) : NaN;
  };
  /* quem pode mexer: Diretoria, em orçamento em andamento ou ganho, não arquivado */
  function guarda(d) {
    if (!V.needActor()) return erro("");
    if (!V.ehDiretoria()) return erro(MSG);
    if (!d || !d.id) return erro("Orçamento não encontrado.");
    if (ro(d)) return erro(`Este orçamento está ${d.arq ? "arquivado" : d.status === "perdida" ? "perdido" : d.status === "cancelada" ? "cancelado" : "congelado"}: os custos são só para consulta.`);
    if (d.status !== "aberta" && d.status !== "ganha") return erro("Só dá para registrar custos de um orçamento em andamento ou ganho.");
    return null;
  }
  const achar = (c, id) => id == null ? null : c.compras.find(k => String(k.id) === String(id)) || null;
  const prevTxt = k => `${k.desc} · ${money2(k.valor)} · prevista para ${fmtDate(k.prev)}`;
  const realTxt = k => `${k.desc} · ${money2(k.real.valor)} · comprada em ${fmtDate(k.real.em)}`;
  const H = (d, de, para) => V.track(d.id, "Compra de materiais", de, para, R);

  function salvarEstimado(d, valor) {
    const g = guarda(d); if (g) return g;
    if (lido(d).concluidas) return erro(MSG_REABRA);
    const c = cts(valor);
    if (Number.isNaN(c)) return erro("Informe o custo estimado só com números (ex.: 12000,50) ou deixe vazio para \"não informado\".");
    if (c != null && c < 0) return erro("O custo estimado não pode ser negativo.");
    const ant = lido(d).est, antC = ant == null ? null : cents(ant);
    if (antC === c) return { ok: true };
    obter(d).est = c == null ? null : c / 100;
    V.track(d.id, "Custo estimado de materiais", antC == null ? "não informado" : money2(antC / 100), c == null ? "não informado" : money2(c / 100), R);
    V.save();
    return { ok: true };
  }

  function salvarCompra(d, x) {
    const g = guarda(d); if (g) return g;
    const a = x || {}, c = lido(d);
    if (c.concluidas) return erro(MSG_REABRA);
    const desc = String(a.desc == null ? "" : a.desc).trim(), v = cts(a.valor);
    if (!desc) return erro("Descreva a compra.");
    if (!(v > 0)) return erro("Informe o valor previsto da compra (maior que zero).");
    if (!dataOk(a.prev)) return erro("Informe a data prevista da compra.");
    const ex = a.id == null ? null : achar(c, a.id);
    if (a.id != null) {
      if (!ex) return erro("Compra não encontrada.");
      if (ex.arq) return erro("Essa compra está arquivada e não se edita.");
      if (ex.real) return erro("Compra já realizada não se edita: desfaça o registro antes.");
    }
    const reg2 = obter(d);
    if (ex) { const de = prevTxt(ex); ex.desc = desc; ex.valor = v / 100; ex.prev = a.prev; H(d, de, prevTxt(ex)); }
    else { const k = { id: Math.max(0, ...reg2.compras.map(y => +y.id || 0)) + 1, desc, valor: v / 100, prev: a.prev, real: null, arq: null }; reg2.compras.push(k); H(d, "—", "Prevista: " + prevTxt(k)); }
    V.save();
    return { ok: true };
  }

  function realizarCompra(d, id, x) {
    const g = guarda(d); if (g) return g;
    if (d.status !== "ganha") return erro("Só orçamento ganho registra compra realizada.");
    const a = x || {}, c = lido(d);
    if (c.concluidas) return erro(MSG_REABRA);
    const k = achar(c, id);
    if (!k) return erro("Compra não encontrada.");
    if (k.arq) return erro("Essa compra está arquivada.");
    if (k.real) return erro("Essa compra já está registrada como realizada.");
    const v = cts(a.valor);
    if (!(v > 0)) return erro("Informe o valor comprado (maior que zero).");
    const em = a.em == null ? off(0) : a.em;
    if (!dataOk(em)) return erro("Informe a data da compra.");
    if (em > off(0)) return erro("A data da compra não pode ser futura.");
    const de = prevTxt(k);
    k.real = { valor: v / 100, em, por: V.actor() };
    H(d, "Prevista: " + de, "Realizada: " + realTxt(k));
    const pr = d.projeto && V.projeto(d.projeto); if (pr) V.sinalizarContato(pr.p, "compra", "Material do projeto comprado"); /* só a Diretoria vê; nunca traz valor nem fornecedor */
    V.save();
    return { ok: true };
  }

  function desfazerCompra(d, id, motivo) {
    const g = guarda(d); if (g) return g;
    const c = lido(d);
    if (c.concluidas) return erro(MSG_REABRA);
    const k = achar(c, id);
    if (!k) return erro("Compra não encontrada.");
    if (!k.real) return erro("Essa compra não está registrada como realizada.");
    const mot = String(motivo == null ? "" : motivo).trim();
    if (!mot) return erro("Diga o motivo de desfazer o registro da compra.");
    const de = realTxt(k);
    k.real = null;
    H(d, "Realizada: " + de, `Prevista de novo · motivo: ${mot}`);
    V.save();
    return { ok: true };
  }

  function arquivarCompra(d, id, motivo) {
    const g = guarda(d); if (g) return g;
    const k = achar(lido(d), id);
    if (!k) return erro("Compra não encontrada.");
    if (k.arq) return erro("Essa compra já está arquivada.");
    if (k.real) return erro("Compra realizada não se arquiva: desfaça o registro antes.");
    const mot = String(motivo == null ? "" : motivo).trim();
    k.arq = { em: off(0), por: V.actor(), mot };
    H(d, "Prevista: " + prevTxt(k), mot ? `arquivada · ${mot}` : "arquivada");
    V.save();
    return { ok: true };
  }

  function concluirCompras(d, concluir) {
    const g = guarda(d); if (g) return g;
    if (concluir !== true && concluir !== false) return erro("Diga se as compras estão concluídas ou não.");
    if (d.status !== "ganha") return erro("Só orçamento ganho tem compras concluídas.");
    const c = lido(d), ativas = c.compras.filter(k => !k.arq);
    if (concluir) {
      const n = ativas.filter(k => !k.real).length;
      if (n) return erro(`Ainda há ${n} compra(s) prevista(s): registre ou arquive antes.`);
      if (!ativas.length) return erro("Registre ao menos uma compra realizada antes de concluir.");
    }
    if (c.concluidas === concluir) return { ok: true };
    obter(d).concluidas = concluir;
    V.track(d.id, "Compras de materiais", concluir ? "em aberto" : "concluídas", concluir ? "concluídas" : "reabertas", R);
    V.save();
    return { ok: true };
  }

  V.custosDe = d => V.ehDiretoria() && d ? reg(d) || blank() : null;
  /* valores em reais, somados em centavos */
  V.resumoCustos = d => {
    if (!V.ehDiretoria() || !d) return null;
    const c = lido(d), ativas = c.compras.filter(k => !k.arq);
    const real = ativas.filter(k => k.real).reduce((t, k) => t + cents(k.real.valor), 0), prev = ativas.filter(k => !k.real).reduce((t, k) => t + cents(k.valor), 0);
    const est = c.est == null ? null : cents(c.est);
    let situacao, dif = null;
    if (est == null) situacao = "nao_informado";
    else if (real > est) { situacao = "estouro"; dif = real - est; }
    else if (!c.concluidas) situacao = "comprando";
    else if (real < est) { situacao = "favoravel"; dif = est - real; }
    else { situacao = "igual"; dif = 0; }
    return { est: est == null ? null : est / 100, realizado: real / 100, aComprar: prev / 100, situacao, dif: dif == null ? null : dif / 100 };
  };
  Object.assign(V, { salvarEstimado, salvarCompra, realizarCompra, desfazerCompra, arquivarCompra, concluirCompras });

  /* ---------- tela ---------- */
  const CLS = { nao_informado: "cold", comprando: "media", favoravel: "ok", igual: "ok", estouro: "alta" };
  const txt = r => r.situacao === "nao_informado" ? "Custo estimado não informado"
    : r.situacao === "comprando" ? `Comprado ${money2(r.realizado)} de ${money2(r.est)}`
    : r.situacao === "favoravel" ? `Diferença favorável de ${money2(r.dif)}`
    : r.situacao === "igual" ? "Dentro do estimado, sem diferença" : `Acima do estimado em ${money2(r.dif)}`;
  V.custosTexto = d => { const r = V.resumoCustos(d); return r ? txt(r) : ""; };
  V.custosTag = d => { const r = V.resumoCustos(d); return r ? `<span class="tag ${CLS[r.situacao]}">${esc(txt(r))}</span>` : ""; };
  /* bloco do projeto (ao lado do Pagamento) */
  V.custosProjetoHtml = d => {
    if (!V.ehDiretoria()) return "";
    if (!d) return `<span class="muted">Sem orçamento: sem dados financeiros</span>`;
    return `<div id="p-mat-sit">${V.custosTag(d)}</div><div class="small"><a href="orcamento.html?id=${d.id}&tab=custos">Ver custos no ${d.id}</a></div>`;
  };

  V.custosHtml = d => {
    if (!V.ehDiretoria()) return "";
    const c = lido(d), r = V.resumoCustos(d), pode = lim(d), ganha = pode && d.status === "ganha", aberto = pode && !c.concluidas;
    const nao = `<span class="muted">não informado</span>`;
    const linha = k => {
      const base = `data-compra="${esc(k.id)}"`;
      if (k.arq) return `<tr ${base} class="arquivada"><td><s>${esc(k.desc)}</s> <span class="tag cold">Arquivada</span>${k.arq.mot ? `<div class="small muted">${esc(k.arq.mot)}</div>` : ""}</td><td>${fmtDate(k.prev)}</td><td>${money2(k.valor)}</td><td>—</td><td>—</td><td>${esc(k.arq.por)}</td><td></td></tr>`;
      if (k.real) return `<tr ${base}><td>${esc(k.desc)} <span class="tag ok">Comprada</span></td><td>${fmtDate(k.prev)}</td><td>${money2(k.valor)}</td><td>${fmtDate(k.real.em)}</td><td>${money2(k.real.valor)}</td><td>${esc(k.real.por)}</td>
        <td>${aberto ? `<button class="btn ghost sm" data-c-des="${esc(k.id)}">Desfazer</button>` : ""}</td></tr>`;
      return `<tr ${base}><td>${esc(k.desc)} <span class="tag media">Prevista</span></td><td>${fmtDate(k.prev)}</td><td>${money2(k.valor)}</td><td>—</td><td>—</td><td>—</td>
        <td><div style="display:flex;gap:6px;flex-wrap:wrap">${ganha && aberto ? `<button class="btn sm" data-c-reg="${esc(k.id)}">Registrar compra</button>` : ""}${aberto ? `<button class="btn sec sm" data-c-ed="${esc(k.id)}">Editar</button><button class="btn ghost sm" data-c-arq="${esc(k.id)}">Arquivar</button>` : ""}</div></td></tr>`;
    };
    return `<div class="card" id="o-custos">
      <p class="small muted" style="margin:0 0 10px">Só a Diretoria vê esta aba.</p>
      <div style="display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap"><div><span class="tag ${CLS[r.situacao]}" id="c-sit">${esc(txt(r))}</span></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">${aberto ? `<button class="btn sec sm" id="c-est">${r.est == null ? "Informar estimado" : "Editar estimado"}</button>` : ""}${ganha && c.concluidas ? `<button class="btn sec sm" id="c-fim" data-reabrir="1">Reabrir compras</button>` : ganha ? `<button class="btn sec sm" id="c-fim">Marcar compras concluídas</button>` : ""}</div></div>
      <div class="kv" style="margin:14px 0"><div><div class="k">Estimado</div><div class="v" id="c-v-est">${r.est == null ? nao : money2(r.est)}</div></div>
        <div><div class="k">Comprado</div><div class="v" id="c-v-real">${money2(r.realizado)}</div></div>
        <div><div class="k">A comprar</div><div class="v" id="c-v-prev">${money2(r.aComprar)}</div></div></div>
      ${c.concluidas ? `<p class="note">Compras concluídas: para mudar as compras, reabra antes.</p>` : ""}
      <div style="display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin:6px 0"><h3 style="margin:0">Compras de materiais</h3>${aberto ? `<button class="btn sm" id="c-add">+ Compra prevista</button>` : ""}</div>
      ${c.compras.length ? `<div style="overflow-x:auto"><table><thead><tr><th>Descrição</th><th>Prevista para</th><th>Valor previsto</th><th>Comprado em</th><th>Valor real</th><th>Quem</th><th></th></tr></thead><tbody>${c.compras.map(linha).join("")}</tbody></table></div>`
        : `<p class="empty">Nenhuma compra registrada.${aberto ? " Use <b>+ Compra prevista</b>." : ""}</p>`}
      ${d.status === "aberta" && pode ? `<p class="note">A compra só pode ser registrada depois que o orçamento for ganho.</p>` : ""}
      ${ro(d) ? `<p class="note">Este orçamento está ${d.arq ? "arquivado" : d.status === "perdida" ? "perdido" : d.status === "cancelada" ? "cancelado" : "congelado"}: os custos são só para consulta.</p>` : ""}
    </div>${V.fluxoCardHtml ? V.fluxoCardHtml(d) : ""}`; /* fluxo do projeto (fluxo.js), abaixo das compras */
  };

  V.bindCustos = (root, d, after) => {
    const on = (sel, fn) => root.querySelectorAll(sel).forEach(b => b.onclick = () => fn(b));
    const ok = (r, msg) => { if (!falha(r).ok) return false; V.toast(msg); after && after(); };
    const compra = id => lido(d).compras.find(k => String(k.id) === String(id));
    on("#c-est", () => {
      const c = lido(d);
      V.modal("Custo estimado de materiais", `<p class="small muted">${esc(d.id)} · um valor para o orçamento todo. Sem mão de obra e sem lista de itens.</p>
        <label>Custo estimado (R$)</label><input name="est" type="number" step="0.01" min="0" value="${c.est == null ? "" : c.est}">
        <p class="small muted">Deixe vazio para "não informado". Zero digitado vale zero.</p>`, f => ok(V.salvarEstimado(d, f.est.value), "Custo estimado salvo."), "Salvar");
    });
    const formCompra = k => V.modal(k ? "Editar compra prevista" : "Compra prevista", `<label>Descrição</label><input name="desc" required maxlength="120" value="${esc(k ? k.desc : "")}" placeholder="Ex.: módulos e inversor">
      <div class="grid g2"><div><label>Valor previsto (R$)</label><input name="valor" type="number" step="0.01" min="0.01" required value="${k ? k.valor : ""}"></div>
      <div><label>Prevista para</label><input name="prev" type="date" required value="${k ? esc(k.prev) : ""}"></div></div>`,
      f => ok(V.salvarCompra(d, { id: k ? k.id : undefined, desc: f.desc.value, valor: f.valor.value, prev: f.prev.value }), "Compra prevista salva."), "Salvar");
    on("#c-add", () => formCompra(null));
    on("[data-c-ed]", b => { const k = compra(b.dataset.cEd); if (k) formCompra(k); });
    on("[data-c-reg]", b => {
      const k = compra(b.dataset.cReg); if (!k) return;
      V.modal("Registrar compra", `<p class="small muted">${esc(k.desc)} · previsto ${money2(k.valor)} para ${fmtDate(k.prev)}</p>
        <div class="grid g2"><div><label>Valor comprado (R$)</label><input name="valor" type="number" step="0.01" min="0.01" required value="${k.valor}"></div>
        <div><label>Data da compra</label><input name="em" type="date" required value="${off(0)}" max="${off(0)}"></div></div>`,
        f => ok(V.realizarCompra(d, k.id, { valor: f.valor.value, em: f.em.value }), "Compra registrada."), "Registrar");
    });
    on("[data-c-des]", b => {
      const k = compra(b.dataset.cDes); if (!k) return;
      V.modal("Desfazer compra", `<p>Desfazer o registro de <b>${esc(k.desc)}</b> (${money2(k.real.valor)})? Ela volta a ser prevista, e o que foi registrado fica no histórico.</p>
        <label>Motivo</label><input name="mot" required maxlength="200" placeholder="Ex.: valor digitado errado">`, f => ok(V.desfazerCompra(d, k.id, f.mot.value), "Registro da compra desfeito."), "Desfazer");
    });
    on("[data-c-arq]", b => {
      const k = compra(b.dataset.cArq); if (!k) return;
      V.modal("Arquivar compra prevista", `<p>Arquivar <b>${esc(k.desc)}</b>? Ela sai das contas, mas nada é apagado.</p>
        <label>Motivo (opcional)</label><input name="mot" maxlength="200">`, f => ok(V.arquivarCompra(d, k.id, f.mot.value), "Compra arquivada."), "Arquivar");
    });
    on("#c-fim", b => { const abrir = !!b.dataset.reabrir; ok(V.concluirCompras(d, !abrir), abrir ? "Compras reabertas." : "Compras concluídas."); });
    if (V.bindFluxo) V.bindFluxo(root, d, after);
  };
})();
