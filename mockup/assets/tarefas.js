/* Tarefas entre pessoas: quem pediu, quem faz, prazo, status e o registro ligado (lead, prospect ou cliente, orçamento, projeto).
   Os itens de ação das reuniões são tarefas comuns (campo "reuniao" = código da reunião). Tudo fica em DB.tasks.
   Regras aqui; as telas só chamam. Cada função devolve { ok, erro }. */
(function () {
  const { esc, fmtDate, fmtDateTime, off, now, daysFromToday, rel } = V;
  const TIPOS = ["lead", "cliente", "orcamento", "projeto"];
  const TIPOS_OPC = [["lead", "Lead"], ["cliente", "Prospect ou cliente"], ["orcamento", "Orçamento"], ["projeto", "Projeto"]];
  const STATUS = { a_fazer: "A fazer", andamento: "Em andamento", concluida: "Concluída" };
  const AREAS_DO_TIPO = { lead: ["comercial"], orcamento: ["comercial"], projeto: ["posvenda"], cliente: ["comercial", "posvenda"] };
  const txt = x => String(x == null ? "" : x).trim();
  const er = (erro, campo) => ({ ok: false, erro, campo: campo || "" });
  const semUsuario = er("Entre de novo para continuar.");
  const dataOk = s => typeof s === "string" && /^\d{4}-\d\d-\d\d$/.test(s) && V.iso(V.parse(s)) === s;
  const db = () => V.load();
  const aberta = t => t.status !== "concluida";
  const atraso = t => aberta(t) && t.due && daysFromToday(t.due) < 0 ? -daysFromToday(t.due) : 0;
  const porPrazo = (a, b) => String(a.due).localeCompare(String(b.due)) || a.id - b.id;
  const dias = n => `${n} ${n === 1 ? "dia" : "dias"}`;
  const pegar = id => db().tasks.find(t => t.id === Number(id)) || null;

  /* ---------- registro relacionado ---------- */
  function registro(ref) {
    if (!ref || !TIPOS.includes(ref.tipo)) return null;
    db();
    if (ref.tipo === "lead") { const l = V.lead(ref.id); return l ? { rot: "Lead", txt: `${l.nome} (${l.id})`, href: "leads.html", arq: !!l.arq } : null; }
    if (ref.tipo === "cliente") { const c = V.client(ref.id); return c ? { rot: c.cli ? "Cliente" : "Prospect", txt: `${c.nome} (${V.code(c)})`, href: `cliente.html?id=${c.id}`, arq: !!c.arq } : null; }
    if (ref.tipo === "orcamento") { const d = V.deal(ref.id); return d ? { rot: "Orçamento", txt: `${d.id} · ${d.titulo}`, href: `orcamento.html?id=${d.id}`, arq: !!d.arq } : null; }
    const f = V.projeto(ref.id); return f ? { rot: "Projeto", txt: `${f.p.code} · ${f.p.tipo}`, href: `projeto.html?id=${f.p.code}`, arq: !!(f.p.arq || f.o.arq) } : null;
  }
  V.registroTarefa = t => registro(t.ref);

  /* ---------- validação ---------- */
  function validarPrazo(due) {
    if (!txt(due)) return er("Informe o prazo da tarefa.", "due");
    if (!dataOk(due)) return er("Informe um prazo válido.", "due");
    if (daysFromToday(due) < 0) return er("O prazo não pode ser antes de hoje.", "due");
    return null;
  }
  function validarResp(resp) {
    if (!txt(resp)) return er("Escolha quem vai fazer a tarefa.", "resp");
    if (!V.TEAM.includes(resp)) return er("O responsável precisa ser uma pessoa ativa da equipe.", "resp");
    return null;
  }
  /* descrição, responsável, prazo e registro, nessa ordem; campo = nome do campo do formulário */
  V.validarTarefa = d => {
    d = d || {}; db();
    if (!txt(d.t)) return er("Escreva o que precisa ser feito.", "t");
    const r = validarResp(d.resp) || validarPrazo(d.due); if (r) return r;
    const rf = d.ref;
    if (!rf || !TIPOS.includes(rf.tipo)) return er("Escolha o registro relacionado: lead, prospect ou cliente, orçamento ou projeto.", "tipo");
    if (rf.id == null || rf.id === "") return er("Escolha o registro relacionado.", "rid");
    if (!registro(rf)) return er("O registro relacionado não foi encontrado. Escolha outro.", "rid");
    return { ok: true, erro: "", campo: "" };
  };

  /* ---------- regras ---------- */
  /* grava o histórico no registro relacionado, salva e atualiza o número do menu */
  function fim(t, linha) { V.track(V.histRefTarefa(t), "Tarefa", "—", linha); V.save(); V.atualizarAvisos(); return { ok: true, tarefa: t }; }
  function operar(id, fn) {
    const who = V.needActor(); if (!who) return semUsuario;
    const t = pegar(id); if (!t) return er("Tarefa não encontrada.");
    if (t.arq) return er("Essa tarefa está arquivada.");
    return fn(t, who);
  }

  V.criarTarefa = d => {
    const who = V.needActor(); if (!who) return semUsuario;
    const v = V.validarTarefa(d); if (!v.ok) return v;
    const D = db(), rf = d.ref;
    const t = { id: ++D.seq.tk, t: txt(d.t), pediu: who, resp: d.resp, due: d.due, status: "a_fazer", ref: { tipo: rf.tipo, id: rf.tipo === "cliente" ? Number(rf.id) : String(rf.id) },
      reuniao: d.reuniao || null, criada: now(), feita: null, vistaResp: d.resp === who, vistaPediu: true, arq: null };
    D.tasks.push(t);
    return fim(t, `pedida a ${t.resp}: ${t.t}`);
  };
  V.iniciarTarefa = id => operar(id, (t, who) => {
    if (t.status === "andamento") return er("Essa tarefa já está em andamento.");
    if (t.status === "concluida") return er("Essa tarefa já foi concluída. Reabra para voltar a trabalhar nela.");
    t.status = "andamento"; if (who === t.resp) t.vistaResp = true;
    return fim(t, `iniciada: ${t.t}`);
  });
  V.concluirTarefa = id => operar(id, (t, who) => {
    if (t.status === "concluida") return er("Essa tarefa já está concluída.");
    t.status = "concluida"; t.feita = { em: now(), por: who }; t.vistaResp = who === t.resp; /* quem faz só fica sem aviso se foi ele quem concluiu */
    t.vistaPediu = t.pediu === t.resp || t.pediu === who; /* quem pediu e concluiu (ou pediu para si mesmo) não precisa do aviso */
    return fim(t, `concluída: ${t.t}`);
  });
  V.reabrirTarefa = (id, motivo) => operar(id, (t, who) => {
    if (t.status !== "concluida") return er("Só dá para reabrir uma tarefa concluída.");
    if (!txt(motivo)) return er("Escreva o motivo para reabrir a tarefa.", "motivo");
    t.status = "a_fazer"; t.feita = null; t.vistaResp = who === t.resp; t.vistaPediu = t.pediu === t.resp;
    return fim(t, `reaberta: ${txt(motivo)}`);
  });
  /* passa para outra pessoa e/ou muda o prazo (a tarefa precisa estar aberta) */
  V.reatribuirTarefa = (id, resp, due) => operar(id, (t, who) => {
    if (t.status === "concluida") return er("Reabra a tarefa antes de passar para outra pessoa.");
    const v = validarResp(resp) || validarPrazo(due); if (v) return v;
    if (resp === t.resp && due === t.due) return er("Escolha outra pessoa ou outro prazo.", "resp");
    const de = t.resp, antes = t.due;
    if (resp !== de) { t.resp = resp; t.status = "a_fazer"; t.vistaResp = resp === who; if (t.pediu === resp) t.vistaPediu = true; V.track(V.histRefTarefa(t), "Tarefa", "—", `passada de ${de} para ${resp}: ${t.t}`); }
    if (due !== antes) { t.due = due; V.track(V.histRefTarefa(t), "Tarefa", "—", `prazo de ${fmtDate(antes)} para ${fmtDate(due)}: ${t.t}`); }
    V.save(); V.atualizarAvisos();
    return { ok: true, tarefa: t };
  });
  /* "Ok, vi": quem pediu confirma que viu a conclusão */
  V.verTarefa = id => operar(id, (t, who) => {
    if (t.pediu !== who) return er("Só quem pediu a tarefa confirma que viu a conclusão.");
    if (t.status !== "concluida") return er("A tarefa ainda não foi concluída.");
    if (!t.vistaPediu) { t.vistaPediu = true; V.save(); V.atualizarAvisos(); }
    return { ok: true, tarefa: t };
  });
  /* abrir a Hoje: as tarefas novas para mim passam a vistas. Devolve os ids das que eram novas (a tela as marca "nova" nesta visita) */
  V.verNovasTarefas = () => {
    const me = V.actor(); if (!me) return [];
    const novas = db().tasks.filter(t => V.ativo(t) && t.resp === me && !t.vistaResp);
    if (!novas.length) return [];
    novas.forEach(t => { t.vistaResp = true; });
    V.save(); V.atualizarAvisos();
    return novas.map(t => t.id); /* abertas ("nova") e concluídas por outra pessoa (aparecem concluídas só nesta visita) */
  };

  /* ---------- listas ---------- */
  const ativas = () => db().tasks.filter(V.ativo);
  /* vistas: ids das concluídas por outra pessoa que o responsável acabou de ver; ficam na lista só nesta visita */
  V.tarefasPara = (nome, vistas) => ativas().filter(t => t.resp === nome && (aberta(t) || (vistas && vistas.has(t.id) && t.feita && t.feita.por !== nome))).sort((a, b) => aberta(b) - aberta(a) || porPrazo(a, b));
  /* o que pedi para outros: abertas e concluídas que ainda não vi (as concluídas primeiro) */
  V.tarefasPedidas = nome => ativas().filter(t => t.pediu === nome && t.resp !== nome && (aberta(t) || !t.vistaPediu)).sort((a, b) => aberta(a) - aberta(b) || porPrazo(a, b));
  V.tarefasDe = (tipo, id) => ativas().filter(t => t.ref && t.ref.tipo === tipo && String(t.ref.id) === String(id));
  V.tarefasDaReuniao = codigo => ativas().filter(t => t.reuniao === codigo).sort((a, b) => a.id - b.id);
  /* a página do cliente mostra também as tarefas dos orçamentos e dos projetos dele */
  V.tarefasDoCliente = id => {
    const D = db(), ds = new Set(D.deals.filter(d => d.clientId === Number(id)).map(d => d.id)), ps = new Set(D.locais.filter(o => o.clientId === Number(id)).flatMap(o => o.projetos.map(p => p.code)));
    return ativas().filter(t => t.ref && ((t.ref.tipo === "cliente" && Number(t.ref.id) === Number(id)) || (t.ref.tipo === "orcamento" && ds.has(t.ref.id)) || (t.ref.tipo === "projeto" && ps.has(t.ref.id)))).sort((a, b) => aberta(b) - aberta(a) || porPrazo(a, b));
  };
  /* abertas de uma área: lead e orçamento no Comercial, projeto no Pós-venda, cliente nos dois */
  V.tarefasArea = ar => ativas().filter(t => aberta(t) && t.ref && (AREAS_DO_TIPO[t.ref.tipo] || []).includes(ar)).sort(porPrazo);
  /* "Da equipe": as abertas da área que não são minhas nem pedidas por mim, e cujo registro não está arquivado */
  V.tarefasEquipe = (ar, nome) => V.tarefasArea(ar).filter(t => t.resp !== nome && t.pediu !== nome && !(registro(t.ref) || {}).arq);
  /* número do menu: tarefas distintas novas para mim, atrasadas (minhas ou que pedi) ou concluídas que pedi e ainda não vi */
  V.avisosTarefas = nome => {
    const ids = new Set();
    ativas().forEach(t => {
      if (t.resp === nome && !t.vistaResp) ids.add(t.id); /* nova para mim, ou concluída por outra pessoa */
      if (atraso(t) && (t.resp === nome || t.pediu === nome)) ids.add(t.id);
      if (!aberta(t) && t.pediu === nome && !t.vistaPediu) ids.add(t.id);
    });
    return ids.size;
  };
  V.atualizarAvisos = () => {
    const me = V.actor(), n = me ? V.avisosTarefas(me) : 0;
    document.querySelectorAll('.side nav a[href="hoje.html"], .side nav a[href="pv-hoje.html"]').forEach(a => {
      const b = a.querySelector(".badge"); if (b) b.remove();
      if (n) a.insertAdjacentHTML("beforeend", `<span class="badge" aria-label="${n === 1 ? "1 tarefa pede atenção" : `${n} tarefas pedem atenção`}">${n > 99 ? "99+" : n}</span>`);
    });
  };

  /* ---------- precisa de intervenção ---------- */
  /* só orçamento em andamento e não arquivado; motivos escritos, nessa ordem. Mais motivos primeiro, depois maior valor. */
  V.intervencao = deals => {
    const D = db(), ENV = V.STAGES.indexOf("Orçamento enviado");
    return (deals || []).filter(d => d.status === "aberta" && !d.arq).map(d => {
      const motivos = [], n = V.STAGES.indexOf(d.stage);
      if (d.temp === "Quente" && d.prox && daysFromToday(d.prox) < 0) motivos.push(`Quente e atrasado há ${dias(-daysFromToday(d.prox))}`);
      if (d.orcEnviado && n >= ENV) { /* mesma regra do alerta "enviado sem retorno" */
        const ult = D.interactions.filter(i => i.dealId === d.id).map(i => i.at).sort().pop(), idade = -daysFromToday(d.orcEnviado);
        if (idade > D.alertas.orcSemRetorno && (!ult || ult <= d.orcEnviado)) motivos.push(`Enviado há ${dias(idade)}, sem retorno`);
      }
      if (n >= ENV && !txt(d.estrategia)) motivos.push("Sem estratégia de fechamento");
      V.tarefasDe("orcamento", d.id).filter(t => atraso(t)).sort(porPrazo).forEach(t => motivos.push(`Tarefa atrasada: ${t.t} (com ${t.resp})`));
      return { d, motivos };
    }).filter(x => x.motivos.length).sort((a, b) => b.motivos.length - a.motivos.length || b.d.valor - a.d.valor || String(a.d.id).localeCompare(String(b.d.id)));
  };

  /* ---------- telas ---------- */
  V.tarefaSituacao = t => `<span class="tag ${{ a_fazer: "cold", andamento: "navy", concluida: "ok" }[t.status] || "cold"}">${STATUS[t.status] || esc(t.status)}</span>${atraso(t) ? ` <span class="tag alta">Atrasada há ${dias(atraso(t))}</span>` : ""}`;
  /* o.aqui ({ tipo, id }): a linha está na página desse registro. Fica só o que fazer, o responsável e o prazo;
     a situação aparece quando foge do normal, e o código só quando a tarefa é de outro registro (orçamento ou projeto na página do cliente) */
  function detalhe(t, reg, o) {
    const abre = aberta(t);
    if (!o.aqui) {
      const quem = t.pediu === t.resp ? `pedida por ${esc(t.pediu)} para si` : `pedida por ${esc(t.pediu)} para ${esc(t.resp)}`;
      return `${reg ? `${reg.rot}: <a href="${esc(reg.href)}">${esc(reg.txt)}</a>${reg.arq ? " (arquivado)" : ""}` : `<span class="tag alta">registro não encontrado</span>`} · ${quem} · prazo ${fmtDate(t.due)}${abre ? ` (${rel(t.due)})` : ""}`;
    }
    const daqui = t.ref.tipo === o.aqui.tipo && String(t.ref.id) === String(o.aqui.id);
    return `${esc(t.resp)} · prazo ${fmtDate(t.due)}${abre && !atraso(t) ? ` (${rel(t.due)})` : ""}${daqui || !reg ? "" : ` · <a href="${esc(reg.href)}">${esc(t.ref.id)}</a>`}`;
  }
  function linha(t, o, eu) {
    const reg = registro(t.ref), abre = aberta(t), ver = !abre && t.pediu === eu && !t.vistaPediu;
    const situacao = o.aqui && t.status === "a_fazer" ? (atraso(t) ? `<span class="tag alta">Atrasada há ${dias(atraso(t))}</span> ` : "") : `${V.tarefaSituacao(t)} `;
    const minha = t.resp === eu; /* em tarefa de outra pessoa, "Concluir" fica no menu, para não ser clicado sem querer */
    const menu = [abre && !minha ? ["concluir", "Concluir"] : null, abre && t.status === "a_fazer" ? ["iniciar", "Iniciar"] : null, abre ? ["passar", "Passar para outra pessoa"] : ["reabrir", "Reabrir"], ["arquivar", "Arquivar"]].filter(Boolean);
    return `<div class="tk${ver ? " tk-ver" : ""}" data-tk="${t.id}">
      <div class="tk-txt"><div>${situacao}${abre && o.novas && o.novas.has(t.id) ? `<span class="tag media">nova</span> ` : ""}<b class="tk-t">${esc(t.t)}</b></div>
        <div class="small muted">${detalhe(t, reg, o)}</div>
        ${abre || o.aqui ? "" : `<div class="small">${ver ? "<b>Concluída</b>" : "Concluída"} por ${esc(t.feita ? t.feita.por : "—")} em ${fmtDateTime(t.feita ? t.feita.em : null)}${ver ? ". Confirme que viu." : ""}</div>`}</div>
      <div class="tk-btns">${abre && minha ? `<button type="button" class="btn sm" data-ta="concluir" data-id="${t.id}">Concluir</button>` : ver ? `<button type="button" class="btn sm" data-ta="ver" data-id="${t.id}">Ok, vi</button>` : ""}
        <details class="more"><summary class="btn ghost sm">Mais ▾</summary><div class="menu">${menu.map(([k, l]) => `<button type="button" data-ta="${k}" data-id="${t.id}">${l}</button>`).join("")}</div></details></div>
    </div>`;
  }
  /* o.novas: ids a marcar com a etiqueta "nova" (a Hoje, na visita em que as tarefas foram vistas); o.aqui: ver detalhe() */
  V.tarefasHtml = (lista, o) => { const eu = V.actor(); return lista.map(t => linha(t, o || {}, eu)).join(""); };
  /* abertas e as concluídas mais recentes (mais as concluídas que eu ainda não vi) */
  function recentes(lista) {
    const eu = V.actor(), conc = lista.filter(t => !aberta(t)).sort((a, b) => String(b.feita && b.feita.em).localeCompare(String(a.feita && a.feita.em)));
    const mostra = new Set(conc.filter((t, i) => i < 3 || (t.pediu === eu && !t.vistaPediu)));
    return { lista: lista.filter(t => aberta(t) || mostra.has(t)), ocultas: conc.length - conc.filter(t => mostra.has(t)).length };
  }
  /* cartão "Tarefas" das páginas de cliente, orçamento e projeto: botão "+ Tarefa" com id nt */
  V.tarefasCard = (lista, aqui) => {
    const r = recentes(lista), n = lista.filter(aberta).length;
    return `<div class="card" id="tk-card"><h2><span>Tarefas${n ? ` <span class="tag navy">${n} em aberto</span>` : ""}</span><button type="button" class="btn sec sm" id="nt">+ Tarefa</button></h2>
      ${V.tarefasHtml(r.lista, { aqui }) || `<p class="empty">Nenhuma tarefa por aqui. Use <b>+ Tarefa</b> para pedir algo a alguém.</p>`}
      ${r.ocultas ? `<p class="small muted">${r.ocultas} ${r.ocultas === 1 ? "tarefa concluída mais antiga fica" : "tarefas concluídas mais antigas ficam"} só no histórico.</p>` : ""}</div>`;
  };
  /* Hoje: Para mim, Pedi para outros e (só com "Todos") Da equipe */
  V.tarefasHoje = (ar, o) => {
    const me = V.actor(), op = { novas: o && o.novas };
    const para = V.tarefasPara(me, op.novas), pedi = V.tarefasPedidas(me), eq = o && o.todos ? V.tarefasEquipe(ar, me) : null;
    const card = (id, titulo, lista, vazio, nota, n) => `<div class="card" id="${id}" style="margin-bottom:16px"><h2>${titulo} <span class="tag navy">${n == null ? lista.length : n}</span></h2>${V.tarefasHtml(lista, op) || `<p class="empty">${vazio}</p>`}${nota ? `<p class="small muted">${nota}</p>` : ""}</div>`;
    return card("h-para-mim", "Para mim", para, "Nenhuma tarefa para você. Bom trabalho!", "Todas as suas tarefas abertas, das duas áreas. As atrasadas vêm primeiro. Se alguém concluir uma delas, ela aparece concluída nesta visita e depois sai.", para.filter(aberta).length)
      + card("h-pedi", "Pedi para outros", pedi, "Você não está esperando nada de ninguém.", "O que você pediu e ainda está aberto, e o que foi concluído e espera o seu <b>Ok, vi</b>.")
      + (eq ? card("h-equipe", "Da equipe", eq, "Nenhuma outra tarefa em aberto nesta área.", "Tarefas de outras pessoas ligadas a esta área.") : "");
  };

  /* + Tarefa. Com { ref }, o registro vem fixo; sem ref, escolhe-se o tipo e o registro. Só cria: passar para outra pessoa é outra ação. */
  function opcoesRegistro(tipo) {
    const D = db();
    if (tipo === "lead") return D.leads.filter(V.ativo).map(l => [l.id, `${l.nome} · ${l.id}`]);
    if (tipo === "cliente") return D.clients.filter(V.ativo).sort((a, b) => V.fold(a.nome).localeCompare(V.fold(b.nome))).map(c => [c.id, `${c.nome} · ${V.code(c)}`]);
    if (tipo === "orcamento") return D.deals.filter(V.ativo).map(d => [d.id, `${d.id} · ${d.titulo} · ${(V.client(d.clientId) || {}).nome || "—"}`]);
    if (tipo === "projeto") return V.allProjects().map(p => [p.code, `${p.code} · ${p.tipo} · ${(V.client(p.obra.clientId) || {}).nome || "—"}`]);
    return [];
  }
  V.tarefaForm = (o, after) => {
    o = o || {}; const fixo = o.ref ? registro(o.ref) : null;
    const reg = !o.ref ? `<div class="grid g2"><div><label>Registro relacionado</label><select name="tipo">${V.opts(TIPOS_OPC, "", "— escolha o tipo —")}</select></div>
        <div><label>Qual</label><select name="rid"><option value="">— escolha o tipo primeiro —</option></select></div></div>`
      : `<p class="small muted">${fixo ? `${fixo.rot}: ${esc(fixo.txt)}` : "Registro não encontrado."}</p>`;
    const bg = V.modal("Nova tarefa", `
      <label>O que fazer</label><input name="t" placeholder="Ex.: validar a solução técnica">
      <div class="grid g2"><div><label>Responsável</label><select name="resp">${V.opts(V.TEAM, V.actor())}</select></div><div><label>Prazo</label><input type="date" name="due" value="${off(1)}"></div></div>
      ${reg}`, f => {
      const r = V.criarTarefa({ t: f.t.value, resp: f.resp.value, due: f.due.value, ref: o.ref || { tipo: f.tipo.value, id: f.rid.value } });
      if (!r.ok) { if (r.erro) V.toast(r.erro); const c = r.campo && f[r.campo]; if (c && c.focus) c.focus(); return false; }
      V.toast(r.tarefa.resp === V.actor() ? "Tarefa criada." : `Tarefa pedida a ${r.tarefa.resp}.`); after && after(r.tarefa);
    }, "Criar tarefa");
    if (!o.ref) { const f = bg.querySelector("form"); f.tipo.onchange = () => { f.rid.innerHTML = V.opts(opcoesRegistro(f.tipo.value), "", f.tipo.value ? "— escolha —" : "— escolha o tipo primeiro —"); }; }
  };

  let menuLigado = false;
  /* liga os botões das linhas (data-ta) dentro de root; after redesenha a tela */
  V.bindTarefas = (root, after) => {
    if (!menuLigado) { menuLigado = true; document.addEventListener("click", e => document.querySelectorAll("details.more[open]").forEach(m => { if (!m.contains(e.target)) m.open = false; })); }
    const feito = (r, msg) => { if (!r.ok) { V.toast(r.erro); return; } V.toast(msg); after && after(); };
    root.querySelectorAll("[data-ta]").forEach(b => b.onclick = () => {
      const id = +b.dataset.id, ac = b.dataset.ta, t = pegar(id), d = b.closest("details"); if (d) d.open = false;
      if (!t) return V.toast("Tarefa não encontrada.");
      if (ac === "concluir") feito(V.concluirTarefa(id), "Tarefa concluída.");
      else if (ac === "iniciar") feito(V.iniciarTarefa(id), "Tarefa iniciada.");
      else if (ac === "ver") feito(V.verTarefa(id), "Confirmado.");
      else if (ac === "reabrir") V.modal("Reabrir tarefa", `<p class="small muted">${esc(t.t)}</p><label>Motivo para reabrir</label><textarea name="motivo" style="min-height:80px" placeholder="Ex.: faltou anexar a planilha"></textarea>`, f => {
        const r = V.reabrirTarefa(id, f.motivo.value); if (!r.ok) { V.toast(r.erro); f.motivo.focus(); return false; }
        V.toast("Tarefa reaberta."); after && after();
      }, "Reabrir");
      else if (ac === "passar") V.modal("Passar para outra pessoa", `<p class="small muted">${esc(t.t)} · agora com ${esc(t.resp)}, prazo ${fmtDate(t.due)}</p>
        <div class="grid g2"><div><label>Passar para</label><select name="resp">${V.opts(V.TEAM, "", "— escolha —")}</select></div><div><label>Novo prazo</label><input type="date" name="due" value="${t.due >= off(0) ? t.due : off(1)}"></div></div>`, f => {
        const r = V.reatribuirTarefa(id, f.resp.value, f.due.value); if (!r.ok) { V.toast(r.erro); const c = r.campo && f[r.campo]; if (c) c.focus(); return false; }
        V.toast(`Tarefa passada para ${r.tarefa.resp}.`); after && after();
      }, "Passar");
      else if (ac === "arquivar") V.arquivar(t, V.histRefTarefa(t), `a tarefa “${t.t}”`, () => { V.atualizarAvisos(); after && after(); }, "Tarefa arquivada");
    });
  };
})();
