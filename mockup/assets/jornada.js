/* Etapas do projeto: responsável e prazo de cada etapa, atividades dentro da etapa, "Não se aplica" com motivo,
   datas de materiais (pedido, previsão, recebimento) e o modelo de conferência por tipo de serviço.
   As regras devolvem { ok, erro }, validam antes de mexer e registram no histórico. A tela só mostra.
   Marcar a etapa como feita continua em V.marcarEtapa (forms.js); etapaFechada, novasEtapas e etapasAtrasadas ficam em app.js. */
(function () {
  const { esc, off, fmtDate, daysFromToday, needActor, track, save, toast, modal, optsPessoa, etapaFechada } = V;
  const vazio = s => s == null || String(s).trim() === "";
  const dataValida = s => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s); if (!m) return false; const d = new Date(+m[1], +m[2] - 1, +m[3]); return d.getFullYear() === +m[1] && d.getMonth() === +m[2] - 1 && d.getDate() === +m[3]; };
  const falha = erro => ({ ok: false, erro });
  const SEM_LOGIN = "Entre de novo para continuar.";
  /* confere pessoa logada, projeto e etapa; devolve { who, e } ou { erro } */
  function alvo(p, i) {
    const who = needActor(); if (!who) return { erro: SEM_LOGIN };
    if (!p || !Array.isArray(p.etapas)) return { erro: "Projeto não encontrado." };
    if (p.arq) return { erro: "Este projeto está arquivado. Desarquive antes de mexer nas etapas." };
    const e = p.etapas[i]; if (!e) return { erro: "Etapa não encontrada neste projeto." };
    return { who, e };
  }
  const ativs = e => (Array.isArray(e.ativ) ? e.ativ : (e.ativ = []));
  const atividadesAbertas = (p, i) => { const e = p.etapas[i]; return e && Array.isArray(e.ativ) ? e.ativ.filter(a => !a.ok && !a.arq).length : 0; };

  /* responsável e prazo da etapa; prazo vazio = sem prazo */
  function editarEtapa(p, i, d) {
    const a = alvo(p, i); if (a.erro) return falha(a.erro);
    const e = a.e; d = d || {};
    const atual = e.resp || p.resp, resp = String(d.resp == null ? "" : d.resp);
    if (resp !== atual && !V.TEAM.includes(resp)) return falha("O responsável precisa ser uma pessoa ativa da equipe. Escolha outra pessoa em Responsável.");
    if (!resp) return falha("Escolha o responsável da etapa.");
    const prazo = vazio(d.prazo) ? null : String(d.prazo).trim();
    if (prazo && !dataValida(prazo)) return falha("O prazo precisa ser uma data válida (dia, mês e ano). Escolha no calendário ou deixe em branco.");
    if (resp !== atual) { track(p.code, `Etapa: ${e.nome} (responsável)`, atual, resp); e.resp = resp; }
    if ((e.prazo || null) !== prazo) { track(p.code, `Etapa: ${e.nome} (prazo)`, e.prazo ? fmtDate(e.prazo) : "sem prazo", prazo ? fmtDate(prazo) : "sem prazo"); e.prazo = prazo; }
    save();
    return { ok: true };
  }

  /* materiais: só datas (pedido, previsão de entrega e recebimento), na etapa de materiais */
  function salvarMateriais(p, d) {
    const a = needActor(); if (!a) return falha(SEM_LOGIN);
    if (!p || !Array.isArray(p.etapas)) return falha("Projeto não encontrado.");
    if (p.arq) return falha("Este projeto está arquivado. Desarquive antes de mexer nas etapas.");
    const e = p.etapas.find(x => x.nome === V.MACRO[1]); if (!e) return falha("Este projeto não tem a etapa de materiais.");
    d = d || {}; const novo = {}, nomes = { pedido: "pedido", previsao: "previsão de entrega", recebido: "recebimento" };
    for (const k of Object.keys(nomes)) {
      const v = d[k] === undefined ? (e[k] || null) : vazio(d[k]) ? null : String(d[k]).trim();
      if (v && !dataValida(v)) return falha(`A data de ${nomes[k]} precisa ser uma data válida (dia, mês e ano). Escolha no calendário ou deixe em branco.`);
      novo[k] = v;
    }
    if (novo.pedido && novo.recebido && novo.recebido < novo.pedido) return falha("O recebimento não pode ser antes do pedido. Corrija uma das duas datas.");
    for (const k of Object.keys(nomes)) {
      if ((e[k] || null) !== novo[k]) { track(p.code, "Materiais: " + nomes[k], e[k] ? fmtDate(e[k]) : "—", novo[k] ? fmtDate(novo[k]) : "—"); e[k] = novo[k]; }
      else if (e[k] === undefined) e[k] = null;
    }
    save();
    return { ok: true };
  }

  /* atividades dentro da etapa; "retirar" só marca arq (some da lista e das contagens, fica no histórico) */
  function addAtividade(p, i, nome) {
    const a = alvo(p, i); if (a.erro) return falha(a.erro);
    const n = String(nome == null ? "" : nome).trim();
    if (!n) return falha("Escreva o nome da atividade.");
    if (n.length > 120) return falha(`O nome da atividade pode ter no máximo 120 caracteres (agora tem ${n.length}). Escreva um nome mais curto.`);
    if (ativs(a.e).some(x => !x.arq && V.fold(x.nome) === V.fold(n))) return falha("Esta etapa já tem uma atividade com esse nome.");
    a.e.ativ.push({ nome: n, ok: false, em: null, por: null });
    track(p.code, "Atividade adicionada", "—", `${a.e.nome}: ${n}`); save();
    return { ok: true };
  }
  function atividade(p, i, j) {
    const a = alvo(p, i); if (a.erro) return a;
    const x = ativs(a.e)[j]; if (!x || x.arq) return { erro: "Atividade não encontrada nesta etapa." };
    return { who: a.who, e: a.e, x };
  }
  function marcarAtividade(p, i, j, ok) {
    const a = atividade(p, i, j); if (a.erro) return falha(a.erro);
    ok = !!ok; if (!!a.x.ok === ok) return { ok: true };
    a.x.ok = ok; a.x.em = ok ? off(0) : null; a.x.por = ok ? a.who : null;
    track(p.code, "Atividade", `${a.e.nome}: ${a.x.nome}`, ok ? "feita" : "pendente"); save();
    return { ok: true };
  }
  function retirarAtividade(p, i, j) {
    const a = atividade(p, i, j); if (a.erro) return falha(a.erro);
    a.x.arq = { em: off(0), por: a.who };
    track(p.code, "Atividade retirada", `${a.e.nome}: ${a.x.nome}`, "retirada"); save();
    return { ok: true };
  }

  /* "Não se aplica": só com motivo, nunca no contrato, nunca em etapa já feita */
  function naoSeAplica(p, i, motivo) {
    const a = alvo(p, i); if (a.erro) return falha(a.erro);
    const e = a.e, m = String(motivo == null ? "" : motivo).trim();
    if (i === 0 || e.nome === V.CONTRATO) return falha("O contrato não pode ser marcado como “Não se aplica”: ele libera o agendamento.");
    if (e.ok) return falha("Esta etapa já foi feita. Desmarque a etapa antes de marcar “Não se aplica”.");
    if (e.na) return falha("Esta etapa já está como “Não se aplica”.");
    if (!m) return falha("Escreva o motivo de a etapa não se aplicar a este projeto.");
    if (m.length > 200) return falha(`O motivo pode ter no máximo 200 caracteres (agora tem ${m.length}). Escreva um motivo mais curto.`);
    e.na = { motivo: m, em: off(0), por: a.who };
    track(p.code, "Etapa: " + e.nome, "pendente", "não se aplica: " + m); save();
    return { ok: true };
  }
  function desfazerNaoSeAplica(p, i) {
    const a = alvo(p, i); if (a.erro) return falha(a.erro);
    if (!a.e.na) return falha("Esta etapa não está como “Não se aplica”.");
    const m = a.e.na.motivo; delete a.e.na;
    track(p.code, "Etapa: " + a.e.nome, "não se aplica: " + m, "pendente"); save();
    return { ok: true };
  }

  /* modelo de conferência: os itens que entram na etapa "Testes e conferência" dos projetos NOVOS de um tipo */
  function salvarModeloConferencia(tipo, itens) {
    V.load(); if (!needActor()) return falha(SEM_LOGIN);
    if (!Object.values(V.SETORES).some(l => l.includes(tipo))) return falha("Escolha um tipo de serviço da lista.");
    if (!Array.isArray(itens) || !itens.length) return falha("A lista de conferência precisa ter ao menos um item.");
    const lista = itens.map(x => String(x == null ? "" : x).trim());
    if (lista.some(x => !x)) return falha("Há um item vazio na lista. Escreva o item ou apague a linha.");
    if (lista.some(x => x.length > 120)) return falha("Cada item pode ter no máximo 120 caracteres. Escreva itens mais curtos.");
    const vistos = new Set();
    for (const x of lista) { const k = V.fold(x); if (vistos.has(k)) return falha(`O item “${x}” está repetido. Deixe cada item uma vez só.`); vistos.add(k); }
    const antes = V.db.modelosConferencia[tipo] || [];
    V.db.modelosConferencia[tipo] = lista;
    track(tipo, "Modelo de conferência", antes.join("; "), lista.join("; ")); save();
    return { ok: true };
  }

  /* ---------- telas ---------- */
  const dias = n => `${n} ${n === 1 ? "dia" : "dias"}`;
  const ST = "padding:10px 0;border-bottom:1px solid var(--line)", IND = "margin:4px 0 0 38px";
  function situacao(p, e, i, prox) {
    if (e.ok) return `Feita em ${fmtDate(e.em)}${e.por ? " por " + esc(e.por) : ""}`;
    if (e.na) return `<b>Não se aplica:</b> ${esc(e.na.motivo)} <span class="muted">(${fmtDate(e.na.em)}${e.na.por ? ", " + esc(e.na.por) : ""})</span>`;
    const atraso = e.prazo ? -daysFromToday(e.prazo) : 0;
    return (atraso > 0 ? `<span class="tag alta">Atrasada há ${dias(atraso)}</span> ` : "") + (i === prox ? `<span class="tag media">Próxima</span>` : atraso > 0 ? "" : `<span class="tag cold">Pendente</span>`);
  }
  function ativHtml(p, e, i) {
    return ativs(e).map((a, j) => a.arq ? "" : `<div class="atv" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:3px 0"><input type="checkbox" style="width:auto;flex:none" data-ativ="${i}:${j}" ${a.ok ? "checked" : ""} ${p.arq ? "disabled" : ""} aria-label="${esc(a.nome)}">
      <span style="flex:1;min-width:0;overflow-wrap:anywhere">${esc(a.nome)}${a.conf ? ` <span class="tag cold">conferência</span>` : ""}</span>${a.ok ? `<span class="small muted">feita em ${fmtDate(a.em)}${a.por ? " · " + esc(a.por) : ""}</span>` : ""}
      ${p.arq ? "" : `<button type="button" class="btn ghost sm" data-ret="${i}:${j}">Retirar</button>`}</div>`).join("");
  }
  function matHtml(p, e) {
    if (p.arq) return `<div class="small" style="${IND}">Pedido: ${fmtDate(e.pedido)} · Previsão de entrega: ${fmtDate(e.previsao)} · Recebido: ${fmtDate(e.recebido)}</div>`;
    return `<form id="f-mat" class="grid g3" style="${IND};gap:8px">
      <div><label style="margin-top:0">Pedido</label><input type="date" name="pedido" value="${esc(e.pedido || "")}"></div>
      <div><label style="margin-top:0">Previsão de entrega</label><input type="date" name="previsao" value="${esc(e.previsao || "")}"></div>
      <div><label style="margin-top:0">Recebido</label><input type="date" name="recebido" value="${esc(e.recebido || "")}"></div>
      <div><button class="btn sec sm">Salvar materiais</button></div></form>`;
  }
  function etapaHtml(p, e, i, prox) {
    const fechada = etapaFechada(e), resp = e.resp || p.resp;
    return `<div class="et" data-i="${i}" style="${ST}">
      <div class="etapa ${fechada ? "ok" : ""}" style="padding:0;border:0"><span class="num">${i + 1}</span><input type="checkbox" data-et="${i}" ${e.ok ? "checked" : ""} ${p.arq ? "disabled" : ""} aria-label="${esc(e.nome)}">
        <span class="n" style="min-width:0">${esc(e.nome)}${e.nome === V.CONTRATO ? ` <span class="small muted">(pós-venda)</span>` : ""}</span></div>
      <div class="small" style="${IND}"><span class="muted">Responsável:</span> ${esc(resp)} · <span class="muted">Prazo:</span> ${e.prazo ? fmtDate(e.prazo) : "sem prazo"}</div>
      <div class="small" style="${IND}">${situacao(p, e, i, prox)}</div>
      ${p.arq ? "" : `<div style="${IND};display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn ghost sm" data-ed="${i}">Editar</button>${e.na ? `<button type="button" class="btn ghost sm" data-nadesf="${i}">Desfazer “Não se aplica”</button>` : i > 0 && !e.ok ? `<button type="button" class="btn ghost sm" data-na="${i}">Não se aplica</button>` : ""}</div>`}
      ${ativs(e).some(a => !a.arq) ? `<div style="${IND}">${ativHtml(p, e, i)}</div>` : ""}
      ${p.arq ? "" : `<div class="adds" style="${IND}"><input id="nova-at-${i}" maxlength="120" placeholder="Adicionar atividade a esta etapa" aria-label="Nova atividade da etapa ${esc(e.nome)}"><button type="button" class="btn sec sm" data-addat="${i}">Adicionar</button></div>`}
      ${e.nome === V.MACRO[1] ? matHtml(p, e) : ""}
    </div>`;
  }
  /* o cartão da aba Etapas do projeto */
  function etapasHtml(p) {
    const n = p.etapas.length, k = p.etapas.filter(etapaFechada).length, prox = p.etapas.findIndex(e => !etapaFechada(e));
    return `<div class="card" id="p-etapas"><h2><span>Etapas · ${k} de ${n}</span><span>${V.progress(p)}</span></h2>
    ${p.etapas.map((e, i) => etapaHtml(p, e, i, prox)).join("")}
    <p class="note">O contrato é a primeira etapa de todo projeto e é feito pelo pós-venda. As outras seis etapas são as mesmas em todos os serviços; as atividades de ${esc(p.setor)} entram dentro delas, e os itens de conferência vêm do modelo do tipo de serviço (provisório: a engenharia vai confirmar). Toda etapa é obrigatória, em qualquer ordem. Se uma etapa não valer para este projeto, use “Não se aplica” e escreva o motivo. Em Materiais, registre só as datas.</p>
  </div>`;
  }
  /* liga os botões do cartão; render() redesenha a página */
  function bindEtapas(root, p, render) {
    const ver = r => { if (!r.ok) { toast(r.erro); return false; } return true; };
    const par = s => s.split(":").map(Number);
    root.querySelectorAll("[data-et]").forEach(cb => cb.onchange = () => {
      if (!needActor()) { cb.checked = !cb.checked; return; }
      const i = +cb.dataset.et, n = cb.checked ? atividadesAbertas(p, i) : 0;
      if (n && !confirm(`Esta etapa tem ${n} atividade(s) em aberto. Marcar como feita mesmo assim?`)) { render(); return; }
      V.marcarEtapa(p, i, cb.checked); render();
    });
    root.querySelectorAll("[data-ativ]").forEach(cb => cb.onchange = () => { const [i, j] = par(cb.dataset.ativ); ver(V.marcarAtividade(p, i, j, cb.checked)); render(); });
    root.querySelectorAll("[data-ret]").forEach(b => b.onclick = () => { const [i, j] = par(b.dataset.ret); if (ver(V.retirarAtividade(p, i, j))) { toast("Atividade retirada. Ela continua no histórico."); render(); } });
    root.querySelectorAll("[data-addat]").forEach(b => {
      const i = +b.dataset.addat, inp = root.querySelector("#nova-at-" + i);
      b.onclick = () => { if (ver(V.addAtividade(p, i, inp.value))) render(); else inp.focus(); };
      inp.onkeydown = ev => { if (ev.key === "Enter") { ev.preventDefault(); b.click(); } };
    });
    root.querySelectorAll("[data-ed]").forEach(b => b.onclick = () => {
      const i = +b.dataset.ed, e = p.etapas[i];
      modal(`Editar etapa · ${e.nome}`, `<label>Responsável</label><select name="resp">${optsPessoa(e.resp || p.resp)}</select>
        <label>Prazo (opcional)</label><input type="date" name="prazo" value="${esc(e.prazo || "")}"><p class="note">Sem prazo, a etapa não fica atrasada.</p>`,
        f => { if (!ver(V.editarEtapa(p, i, { resp: f.resp.value, prazo: f.prazo.value }))) return false; toast("Etapa atualizada."); render(); });
    });
    root.querySelectorAll("[data-na]").forEach(b => b.onclick = () => {
      const i = +b.dataset.na, e = p.etapas[i];
      modal(`Não se aplica · ${e.nome}`, `<label>Motivo</label><textarea name="motivo" style="min-height:80px" maxlength="200" placeholder="Por que esta etapa não vale para este projeto?"></textarea><p class="note">A etapa conta como fechada. Dá para desfazer depois.</p>`,
        f => { if (!ver(V.naoSeAplica(p, i, f.motivo.value))) return false; toast("Etapa marcada como “Não se aplica”."); render(); }, "Confirmar");
    });
    root.querySelectorAll("[data-nadesf]").forEach(b => b.onclick = () => { if (ver(V.desfazerNaoSeAplica(p, +b.dataset.nadesf))) render(); });
    const fm = root.querySelector("#f-mat");
    if (fm) fm.onsubmit = ev => { ev.preventDefault(); if (ver(V.salvarMateriais(p, { pedido: fm.pedido.value, previsao: fm.previsao.value, recebido: fm.recebido.value }))) { toast("Datas de materiais salvas."); render(); } };
  }

  /* botão "Modelos de conferência" da lista de projetos: escolher o tipo e editar os itens, um por linha */
  function modelosForm() {
    V.load(); const tipos = Object.entries(V.SETORES).flatMap(([s, l]) => l.map(t => [t, `${s} · ${t}`]));
    const bg = modal("Modelos de conferência", `<p class="small">Estes itens entram na etapa “Testes e conferência” dos projetos <b>novos</b> do tipo escolhido. Os projetos que já existem não mudam. A lista é provisória: a engenharia vai confirmar.</p>
      <label>Tipo de serviço</label><select name="tipo">${V.opts(tipos, tipos[0][0])}</select>
      <label>Itens (um por linha)</label><textarea name="itens" style="min-height:150px"></textarea>`, f => {
      const r = salvarModeloConferencia(f.tipo.value, f.itens.value.split("\n").map(x => x.trim()).filter(Boolean));
      if (!r.ok) { toast(r.erro); return false; }
      toast(`Modelo de ${f.tipo.value} salvo. Vale para os projetos novos.`);
    });
    const f = bg.querySelector("form"), fill = () => { f.itens.value = (V.db.modelosConferencia[f.tipo.value] || []).join("\n"); };
    f.tipo.onchange = fill; fill();
  }

  Object.assign(V, { editarEtapa, salvarMateriais, addAtividade, marcarAtividade, retirarAtividade, atividadesAbertas, naoSeAplica, desfazerNaoSeAplica, salvarModeloConferencia, etapasHtml, bindEtapas, modelosForm });
})();
