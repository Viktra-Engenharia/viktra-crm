/* Metas: o catálogo de indicadores que o CRM conta sozinho, o cálculo do progresso e o formulário (só Diretoria).
   Uma meta = indicador + quem (empresa ou uma pessoa) + período (mês, trimestre ou ano) + alvo + filtro opcional (setor, origem).
   Cada período guarda as próprias metas: mudar dezembro não reescreve novembro. */
(function () {
  const { esc, money, inRange, today, daysFromToday, modal, toast, save, needActor, opts, track } = V;

  /* catálogo: só entra o que dá para contar a partir do que a equipe já registra */
  const IND = {
    leads: { nome: "Novos leads", grupo: "Prospecção", credito: "Responsável pelo lead", filtros: ["origem"], como: "Leads cadastrados no período, inclusive os que já viraram prospect." },
    conversoes: { nome: "Leads que viraram prospect", grupo: "Prospecção", credito: "Responsável pelo prospect", filtros: ["origem"], como: "Leads convertidos em prospect no período." },
    contatos: { nome: "Contatos registrados", grupo: "Prospecção", credito: "Quem registrou", filtros: [], como: "Ligações, mensagens, e-mails, reuniões e visitas registrados em leads, prospects e orçamentos, com data até hoje." },
    followups: { nome: "Follow-ups realizados (parte dos contatos)", grupo: "Prospecção", credito: "Quem registrou", filtros: [], como: "Contatos ligados a um orçamento que já tinha um contato anterior. Cada contato conta uma vez, mesmo ligado a vários orçamentos. O primeiro contato de cada orçamento e os contatos de leads ou sem orçamento não entram. Já estão contados em Contatos registrados." },
    visitas: { nome: "Visitas técnicas feitas", grupo: "Prospecção", credito: "Quem participou", filtros: [], como: "Contatos do tipo Visita técnica já realizados no período." },
    enviados: { nome: "Orçamentos enviados", grupo: "Funil", credito: "Responsável pelo orçamento", filtros: ["setor", "origem"], como: "Orçamentos com data de envio ao cliente dentro do período." },
    valorEnviado: { nome: "Valor orçado enviado", grupo: "Funil", rs: true, credito: "Responsável pelo orçamento", filtros: ["setor", "origem"], como: "Soma do valor dos orçamentos enviados ao cliente no período." },
    valorFechado: { nome: "Valor fechado", grupo: "Fechamento", rs: true, credito: "Responsável pelo orçamento", filtros: ["setor", "origem"], como: "Soma do valor fechado dos orçamentos ganhos no período, pela data em que foram ganhos." },
    ganhos: { nome: "Vendas fechadas", grupo: "Fechamento", credito: "Responsável pelo orçamento", filtros: ["setor", "origem"], como: "Número de orçamentos ganhos no período." },
    valorRecebido: { nome: "Valor recebido", grupo: "Financeiro", rs: true, credito: "Responsável pelo orçamento", filtros: ["setor", "origem"], como: "Soma dos pagamentos registrados no período, pela data em que o dinheiro entrou. Pagamento estornado não conta." },
    pvReunioes: { nome: "Reuniões de pós-venda", grupo: "Pós-venda", credito: "Quem participou", filtros: [], como: "Reuniões e visitas de pós-venda já realizadas no período. Ligação, WhatsApp e e-mail não contam." },
    concluidos: { nome: "Projetos concluídos", grupo: "Pós-venda", credito: "Responsável técnico do projeto", filtros: ["setor"], como: "Projetos com a situação Concluída no período." },
  };
  /* Valor recebido só existe para quem vê recebimentos (Cobrança e Diretoria) */
  const indVisivel = k => k !== "valorRecebido" || V.podeCobrar();
  const GRUPOS = ["Prospecção", "Funil", "Fechamento", "Financeiro", "Pós-venda"];

  /* ---------- períodos: "2026-12" (mês), "2026-T4" (trimestre), "2026" (ano) ---------- */
  const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const z = n => String(n).padStart(2, "0");
  function perKind(p) { return /-T\d$/.test(p) ? "tri" : /^\d{4}$/.test(p) ? "ano" : "mes"; }
  function perOf(kind, d) { d = d || today(); return kind === "ano" ? String(d.getFullYear()) : kind === "tri" ? `${d.getFullYear()}-T${Math.floor(d.getMonth() / 3) + 1}` : `${d.getFullYear()}-${z(d.getMonth() + 1)}`; }
  function perStart(p) { const y = +p.slice(0, 4), k = perKind(p); return new Date(y, k === "ano" ? 0 : k === "tri" ? 3 * (+p.slice(-1) - 1) : +p.slice(5, 7) - 1, 1); }
  function perRange(p) { const a = perStart(p), k = perKind(p); return [a, new Date(a.getFullYear(), a.getMonth() + (k === "ano" ? 12 : k === "tri" ? 3 : 1), 1)]; }
  function perShift(p, n) { const a = perStart(p), k = perKind(p); return perOf(k, new Date(a.getFullYear(), a.getMonth() + n * (k === "ano" ? 12 : k === "tri" ? 3 : 1), 1)); }
  function perLabel(p, curto) { const a = perStart(p), k = perKind(p); return k === "ano" ? `ano de ${p}` : k === "tri" ? `${p.slice(-1)}º trimestre de ${a.getFullYear()}` : curto ? `${MESES[a.getMonth()].slice(0, 3)}/${String(a.getFullYear()).slice(2)}` : `${MESES[a.getMonth()]} de ${a.getFullYear()}`; }
  /* metas que valem num mês: as do mês, as do trimestre e as do ano que o contêm */
  function doMes(mes) { const d = perStart(mes); return V.db.metas.filter(m => V.ativo(m) && indVisivel(m.ind) && [mes, perOf("tri", d), perOf("ano", d)].includes(m.per)); }
  function diasUteis(a, b) { let n = 0; for (const d = new Date(a); d < b; d.setDate(d.getDate() + 1)) if (d.getDay() % 6) n++; return n; }

  /* ---------- o que conta para a meta (com link para conferir) ---------- */
  function itens(m) {
    const db = V.db, r = perRange(m.per), quem = m.quem === "empresa" ? null : m.quem;
    const ok = (resp, setor, origem) => (!quem || resp === quem) && (!m.setor || setor === m.setor) && (!m.origem || origem === m.origem);
    const feita = s => daysFromToday(s) <= 0;
    const houve = x => feita(x.at) && (x.kind !== "Reunião de entrega" || !!x.satisfacao); /* entrega só agendada ainda não é um contato */
    const cli = id => V.client(id) || { nome: "—" };
    const itemContato = x => ({ at: x.at.slice(0, 10), txt: `${x.kind} · ${cli(x.clientId).nome}${x.dealIds.length ? ` (${x.dealIds.join(", ")})` : ""}`, href: x.dealIds.length ? `orcamento.html?id=${x.dealIds[0]}` : `cliente.html?id=${x.clientId}` });
    switch (m.ind) {
      case "leads": return db.leads.filter(l => V.ativo(l) && inRange(l.criado, r) && ok(l.resp, null, l.origem)).map(l => ({ at: l.criado, txt: `${l.id} · ${l.nome}`, href: "leads.html" }))
        .concat(db.clients.filter(c => c.lead && inRange(c.leadDesde, r) && ok(c.resp, null, c.origem)).map(c => ({ at: c.leadDesde, txt: `${c.lead} · ${c.nome} (hoje ${c.psp})`, href: `cliente.html?id=${c.id}` })));
      case "conversoes": return db.clients.filter(c => c.lead && inRange(c.desde, r) && ok(c.resp, null, c.origem)).map(c => ({ at: c.desde, txt: `${c.lead} → ${c.psp} · ${c.nome}`, href: `cliente.html?id=${c.id}` }));
      case "contatos": return db.contatos.filter(x => V.ativo(x) && houve(x) && inRange(x.at, r) && (!quem || x.by === quem)).map(itemContato)
        .concat(db.leads.filter(V.ativo).flatMap(l => (l.contatos || []).filter(x => inRange(x.at, r) && (!quem || x.by === quem)).map(x => ({ at: x.at, txt: `${x.kind} · ${l.nome} (${l.id})`, href: "leads.html" }))));
      case "followups": { /* contato com orçamento que tem outro anterior (dia menor, ou mesmo dia e id menor), mesmo fora do período */
        const antes = (x, y) => x.at.slice(0, 10) < y.at.slice(0, 10) || (x.at.slice(0, 10) === y.at.slice(0, 10) && x.id < y.id);
        const feitos = db.contatos.filter(x => V.ativo(x) && houve(x));
        return feitos.filter(x => inRange(x.at, r) && (!quem || x.by === quem) && x.dealIds.some(id => feitos.some(o => o !== x && o.dealIds.includes(id) && antes(o, x))))
          .map(itemContato); }
      case "visitas": case "pvReunioes": return db.contatos.filter(x => V.ativo(x) && (m.ind === "visitas" ? x.kind === "Visita técnica" : x.area === "posvenda" && V.ehReuniao(x) && (x.kind !== "Reunião de entrega" || (!!x.satisfacao && !!(x.text || "").trim()))) && inRange(x.at, r) && feita(x.at) && (!quem || x.team.includes(quem)))
        .map(x => ({ at: x.at.slice(0, 10), txt: `${x.kind} · ${cli(x.clientId).nome}`, href: `cliente.html?id=${x.clientId}&tab=contatos` }));
      case "enviados": case "valorEnviado": return db.deals.filter(d => V.ativo(d) && inRange(d.orcEnviado, r) && ok(d.resp, d.setor, d.origem)).map(d => ({ at: d.orcEnviado, v: d.valor, txt: `${d.id} · ${d.titulo}`, href: `orcamento.html?id=${d.id}` }));
      case "valorFechado": case "ganhos": return db.deals.filter(d => V.ativo(d) && d.status === "ganha" && inRange(d.fechado, r) && ok(d.resp, d.setor, d.origem)).map(d => ({ at: d.fechado, v: d.valor, d, txt: `${d.id} · ${d.titulo}`, href: `orcamento.html?id=${d.id}` }));
      case "valorRecebido": return V.recebimentos().filter(({ d, b }) => inRange(b.em, r) && ok(d.resp, d.setor, d.origem)).map(({ d, p, b }) => ({ at: b.em, v: b.valor, txt: `${d.id}/P${p.n} · ${b.forma} · ${d.titulo}`, href: `orcamento.html?id=${d.id}&tab=pag` }));
      case "concluidos": return V.allProjects().filter(p => inRange(p.concluido, r) && ok(p.resp, p.setor, null)).map(p => ({ at: p.concluido, txt: `${p.code} · ${p.tipo} · ${cli(p.obra.clientId).nome}`, href: `projeto.html?id=${p.code}` }));
    }
    return [];
  }
  function fmt(m, v) { return IND[m.ind].rs ? money(v) : String(v); }

  /* progresso e ritmo: quanto já foi feito e quanto deveria ter sido feito até hoje */
  function progresso(m) {
    const its = itens(m).sort((a, b) => b.at.localeCompare(a.at));
    const feito = IND[m.ind].rs ? its.reduce((t, x) => t + V.cents(x.v || 0), 0) / 100 : its.length;
    const [a, b] = perRange(m.per), t = today(), amanha = V.addDays(1, t);
    const fase = t < a ? "futuro" : t >= b ? "passado" : "atual";
    const frac = fase === "atual" ? diasUteis(a, amanha) / Math.max(1, diasUteis(a, b)) : fase === "passado" ? 1 : 0;
    const pct = m.alvo ? Math.round(100 * feito / m.alvo) : 0;
    const restam = fase === "atual" ? diasUteis(t, b) : 0;
    const st = feito >= m.alvo ? "batida" : fase === "passado" ? "nao" : fase === "futuro" ? "futuro" : feito >= m.alvo * frac ? "ritmo" : "abaixo";
    /* previsto: saldo das parcelas que vencem no período; no período atual, também o das já vencidas */
    let previsto = null, recebido = null;
    if (m.ind === "valorRecebido") {
      const quem = m.quem === "empresa" ? null : m.quem, r = [a, b];
      previsto = V.aReceber().filter(({ d, p }) => (!quem || d.resp === quem) && (!m.setor || d.setor === m.setor) && (!m.origem || d.origem === m.origem) && (inRange(p.venc, r) || (fase === "atual" && p.venc < V.iso(a)))).reduce((s, x) => s + V.cents(x.saldo), 0) / 100;
    }
    if (m.ind === "valorFechado" && V.podeCobrar()) recebido = its.reduce((s, x) => s + V.cents(V.pgto(x.d).pago), 0) / 100;
    return { its, feito, pct, frac, restam, st, falta: Math.max(0, m.alvo - feito), fase, previsto, recebido };
  }
  const ST = { batida: ["ok", "Meta batida"], nao: ["alta", "Não batida"], futuro: ["cold", "Ainda não começou"], ritmo: ["ok", "No ritmo"], abaixo: ["media", "Abaixo do ritmo"] };

  function titulo(m, comQuem) {
    const tags = [m.setor, m.origem && `origem: ${m.origem}`].filter(Boolean).map(t => `<span class="tag navy">${esc(t)}</span>`).join(" ");
    return `${comQuem ? `${esc(m.quem === "empresa" ? "Empresa" : m.quem)} · ` : ""}<b>${esc(IND[m.ind].nome)}</b> ${tags}${perKind(m.per) !== "mes" ? ` <span class="tag cold">${perKind(m.per) === "tri" ? "trimestre" : "ano"}</span>` : ""}`;
  }
  /* uma linha de meta: barra, marca do ritmo esperado e o que falta */
  function linha(m, o) {
    o = o || {}; const p = progresso(m), [cls, txt] = ST[p.st];
    const falta = p.st === "ritmo" || p.st === "abaixo" ? ` · faltam ${fmt(m, p.falta)} em ${p.restam} dia${p.restam === 1 ? "" : "s"} út${p.restam === 1 ? "il" : "eis"}` : "";
    const prev = p.previsto != null && p.fase !== "passado" ? p.previsto : null, prevPct = prev != null && m.alvo ? Math.min(100 - Math.min(100, p.pct), Math.round(100 * prev / m.alvo)) : 0;
    const rec = p.recebido != null ? ` · já recebido ${money(p.recebido)}` : "", pv = prev != null ? ` · previsto até o fim do período: ${money(prev)}` : "";
    return `<div class="meta" data-meta="${m.id}">
      <div class="meta-top"><span>${titulo(m, o.quem)}</span><span class="tag ${cls}">${txt}</span><span class="pct">${p.pct}%</span></div>
      <div class="mb" title="A marca mostra onde a barra deveria estar hoje para bater a meta no fim do período"><i class="${p.st === "batida" || p.st === "ritmo" ? "ok" : ""}" style="width:${Math.min(100, p.pct)}%"></i>${prevPct > 0 ? `<b style="left:${Math.min(100, p.pct)}%;width:${prevPct}%"></b>` : ""}${p.frac > 0 && p.frac < 1 ? `<s style="left:${100 * p.frac}%"></s>` : ""}</div>
      <div class="meta-foot small"><span class="muted">${fmt(m, p.feito)} de ${fmt(m, m.alvo)}${falta}${rec}${pv}</span>
        ${o.detalhe || o.edita ? `<span class="meta-acts">${o.detalhe ? `<button type="button" class="lnk" data-det="${m.id}">O que contou (${p.its.length})</button>` : ""}${o.edita ? ` · <button type="button" class="lnk" data-ed="${m.id}">Editar</button> · <button type="button" class="lnk" data-arq="${m.id}">Arquivar</button>` : ""}</span>` : ""}</div>
      ${o.detalhe ? `<div class="meta-det hidden" id="det-${m.id}">${p.its.map(x => `<div><span class="muted small">${V.fmtDate(x.at)}</span> <a href="${x.href}">${esc(x.txt)}</a>${x.v != null && IND[m.ind].rs ? ` <span class="small">${money(x.v)}</span>` : ""}</div>`).join("") || `<p class="empty small">Nada ainda.</p>`}</div>` : ""}
    </div>`;
  }
  function bindLinhas(root, after) {
    root.querySelectorAll("[data-det]").forEach(b => b.onclick = () => root.querySelector("#det-" + b.dataset.det).classList.toggle("hidden"));
    root.querySelectorAll("[data-ed]").forEach(b => b.onclick = () => metaForm(V.db.metas.find(m => m.id === +b.dataset.ed), null, after));
    root.querySelectorAll("[data-arq]").forEach(b => b.onclick = () => arquivarMeta(+b.dataset.arq, after));
  }
  function nomeMeta(m) { return `${m.quem === "empresa" ? "Empresa" : m.quem} · ${IND[m.ind].nome}${m.setor ? " · " + m.setor : ""}${m.origem ? " · origem " + m.origem : ""} · ${perLabel(m.per)}`; }
  const chave = m => [m.ind, m.quem, m.per, m.setor || "", m.origem || ""].join("|");

  /* só a Diretoria mexe nas metas: a regra vale nas funções, não só nos botões */
  /* histórico de meta de valor recebido: só quem vê recebimentos */
  const restr = ind => ind === "valorRecebido" ? { restrito: "cobranca" } : null;
  function soDiretoria(acao) { if (V.ehDiretoria()) return true; toast(`Só a Diretoria ${acao} metas.`); return false; }
  function arquivarMeta(id, after) {
    if (!soDiretoria("arquiva")) return;
    const m = V.db.metas.find(x => x.id === id && V.ativo(x)); if (!m) { toast("Essa meta não existe mais."); return; }
    V.arquivar(m, "Metas", `a meta “${nomeMeta(m)}”`, after, "Arquivado", restr(m.ind));
  }

  /* ---------- formulário (só Diretoria) ---------- */
  function metaForm(m, perPadrao, after) {
    if (!soDiretoria("cria e edita")) return;
    const isNew = !m; m = m || { ind: "valorFechado", quem: "empresa", per: perPadrao || perOf("mes"), alvo: "", setor: "", origem: "" };
    const t = today(), pers = new Set([m.per]);
    for (let i = -1; i <= 3; i++) pers.add(perOf("mes", new Date(t.getFullYear(), t.getMonth() + i, 1)));
    for (let i = 0; i <= 1; i++) { pers.add(perShift(perOf("tri"), i)); pers.add(perShift(perOf("ano"), i)); }
    const perOpts = [...pers].sort((a, b) => perKind(a).localeCompare(perKind(b)) || a.localeCompare(b)).map(p => [p, perLabel(p)[0].toUpperCase() + perLabel(p).slice(1)]);
    const bg = modal(isNew ? "Nova meta" : "Editar meta", `
      <label>Indicador</label><select name="ind">${GRUPOS.map(g => `<optgroup label="${g}">${opts(Object.entries(IND).filter(([, i]) => i.grupo === g).map(([k, i]) => [k, i.nome]), m.ind)}</optgroup>`).join("")}</select>
      <p class="note" id="como"></p>
      <div class="grid g2"><div><label>De quem</label><select name="quem">${V.optsPessoa(m.quem, null, [["empresa", "Empresa (todos juntos)"]])}</select></div>
      <div><label>Período</label><select name="per">${opts(perOpts, m.per)}</select></div></div>
      <div class="grid g3"><div><label id="alvo-l">Alvo</label><input name="alvo" type="number" min="1" step="1" required value="${esc(m.alvo)}"></div>
      <div id="f-setor"><label>Só do setor (opcional)</label><select name="setor">${opts(Object.keys(V.SETORES), m.setor, "Todos os setores")}</select></div>
      <div id="f-origem"><label>Só da origem (opcional)</label><select name="origem">${opts(V.ORIGENS, m.origem, "Todas as origens")}</select></div></div>
      <p class="note">Cada período guarda as próprias metas: mudar esta não altera os outros meses. Para tirar uma meta, use <b>Arquivar</b>; nada é apagado.</p>`, f => {
      const who = needActor(); if (!who) return false;
      const i = IND[f.ind.value];
      const d = { ind: f.ind.value, quem: f.quem.value, per: f.per.value, alvo: Math.round(+f.alvo.value), setor: i.filtros.includes("setor") ? f.setor.value : "", origem: i.filtros.includes("origem") ? f.origem.value : "" };
      if (!(d.alvo > 0)) { toast("Informe um alvo maior que zero."); return false; }
      if (V.db.metas.some(x => x !== m && V.ativo(x) && chave(x) === chave(d))) { toast("Essa meta já existe neste período. Edite a que já está lá."); return false; }
      if (isNew) {
        const n = Object.assign({ id: ++V.db.seq.meta, arq: null }, d); V.db.metas.push(n);
        track("Metas", "Meta criada", "—", `${nomeMeta(n)}: ${fmt(n, n.alvo)}`, restr(n.ind)); toast("Meta criada.");
      } else {
        const antes = nomeMeta(m) + ": " + fmt(m, m.alvo), eraRec = m.ind === "valorRecebido"; Object.assign(m, d); const depois = nomeMeta(m) + ": " + fmt(m, m.alvo);
        if (antes === depois) { toast("Nada foi alterado."); return; }
        track("Metas", "Meta alterada", antes, depois, restr(eraRec ? "valorRecebido" : m.ind)); toast("Meta atualizada.");
      }
      save(); after && after();
    }, isNew ? "Criar meta" : "Salvar");
    const f = bg.querySelector("form");
    const upd = () => { const i = IND[f.ind.value]; bg.querySelector("#como").innerHTML = `<b>Como conta:</b> ${esc(i.como)} <b>Crédito:</b> ${esc(i.credito)}.`;
      bg.querySelector("#alvo-l").textContent = i.rs ? "Alvo (R$)" : "Alvo (quantidade)";
      bg.querySelector("#f-setor").classList.toggle("hidden", !i.filtros.includes("setor")); bg.querySelector("#f-origem").classList.toggle("hidden", !i.filtros.includes("origem")); };
    f.ind.addEventListener("change", upd); upd();
  }

  /* copia as metas mensais de um mês para o seguinte (pula as que já existem) */
  function copiarMes(de, para, after) {
    if (!soDiretoria("copia")) return;
    const who = needActor(); if (!who) return;
    const ja = new Set(V.db.metas.filter(V.ativo).map(chave));
    const novas = V.db.metas.filter(m => V.ativo(m) && m.per === de).map(m => Object.assign({}, m, { id: 0, per: para, arq: null })).filter(m => !ja.has(chave(m)));
    if (!novas.length) { toast(`Nada a copiar: as metas de ${perLabel(de)} já estão em ${perLabel(para)}.`); return; }
    novas.forEach(m => { m.id = ++V.db.seq.meta; V.db.metas.push(m); });
    const rec = novas.filter(m => m.ind === "valorRecebido").length;
    if (novas.length > rec) track("Metas", "Metas copiadas", perLabel(de), `${perLabel(para)} (${novas.length - rec})`);
    if (rec) track("Metas", "Metas copiadas", perLabel(de), `${perLabel(para)} (${rec}, valor recebido)`, restr("valorRecebido")); save();
    toast(`${novas.length} meta(s) copiada(s) de ${perLabel(de)}. Ajuste os alvos se precisar.`); after && after();
  }

  Object.assign(V, { IND, indVisivel, GRUPOS, perOf, perKind, perRange, perShift, perLabel, perStart, metasDoMes: doMes, metaItens: itens, metaProgresso: progresso, metaLinha: linha, bindMetas: bindLinhas, metaForm, arquivarMeta, copiarMetas: copiarMes, metaTitulo: titulo, metaNome: nomeMeta });
})();
