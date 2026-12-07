/* Lista de pessoas: a mesma tela serve "Prospects" (comercial) e "Clientes" (pós-venda).
   É um cadastro só. Quem vira cliente continua em Prospects, com a marca "já é cliente",
   porque novos orçamentos podem ser feitos para ele. */
function listaPessoas(tipo) {
  const { esc, rel, fold, digits, money } = V;
  const isP = tipo === "prospect";
  const st = { q: V.qs("q") || "", resp: "", origem: "", sit: "", extra: "", arq: "" };
  const page = V.layout(isP ? "prospects.html" : "clientes.html", isP ? "Prospects" : "Clientes",
    isP ? "Pessoas e empresas qualificadas pelo comercial (vindas dos Leads ou cadastradas direto). Quem já fechou algum serviço aparece com a marca <b>JÁ É CLIENTE</b>: não é o primeiro contato."
      : "Quem já fechou pelo menos um serviço (código CLI). É o mesmo cadastro do prospect: o código PSP continua guardado.",
    isP ? `<button class="btn" id="novo">+ Novo prospect</button>` : "");
  if (isP) document.getElementById("novo").onclick = () => V.clientForm(null, c => { location.href = "cliente.html?id=" + c.id; });

  V.live(render);
  function render() {
    const db = V.db; const nq = fold(st.q), dq = digits(st.q);
    const base = db.clients.filter(c => (isP || V.isClient(c)) && (st.arq === "sim" ? c.arq : st.arq === "todos" ? true : !c.arq));
    const list = base
      .filter(c => !st.q || fold(c.nome + " " + c.psp + " " + (c.cli || "") + " " + c.cidade + " " + c.email).includes(nq) || (dq.length >= 3 && digits(c.tel).includes(dq)))
      .filter(c => !st.resp || c.resp === st.resp)
      .filter(c => !st.origem || c.origem === st.origem)
      .filter(c => !st.sit || (st.sit === "cli" ? V.isClient(c) : !V.isClient(c)))
      .filter(c => {
        if (!st.extra) return true;
        if (isP) { const n = V.openDeals().filter(d => d.clientId === c.id).length; return st.extra === "com" ? n > 0 : n === 0; }
        const ativos = V.allProjects().filter(p => p.obra.clientId === c.id && p.sit !== "Concluído" && p.sit !== "Cancelado").length;
        return st.extra === "com" ? ativos > 0 : ativos === 0;
      })
      .sort((a, b) => a.nome.localeCompare(b.nome));
    page.innerHTML = `<div class="card">
      <div class="filters">
        <div class="grow"><label>Buscar</label><input id="q" placeholder="Nome, código, telefone, cidade ou e-mail" value="${esc(st.q)}"></div>
        ${isP ? `<div><label>Situação</label><select id="f-sit">${V.opts([["psp", "Nunca fechou"], ["cli", "Já é cliente"]], st.sit, "Todos")}</select></div>` : ""}
        <div><label>Responsável</label><select id="f-resp">${V.opts(V.TEAM, st.resp, "Todos")}</select></div>
        <div><label>Origem</label><select id="f-origem">${V.opts(V.ORIGENS, st.origem, "Todas")}</select></div>
        <div><label>${isP ? "Orçamento aberto" : "Projeto em andamento"}</label><select id="f-extra">${V.opts([["com", "Com"], ["sem", "Sem"]], st.extra, "Tanto faz")}</select></div>
        <div><label>Arquivados</label><select id="f-arq">${V.opts([["sim", "Só arquivados"], ["todos", "Mostrar todos"]], st.arq, "Ocultar")}</select></div>
        <span class="count muted small">${list.length} de ${base.length}</span>
      </div>
      <table><tr><th>Código</th><th>Nome</th><th>Telefone</th><th>Cidade</th>${isP ? "<th>Orçamentos abertos</th>" : "<th>Obras</th><th>Projetos</th>"}<th>Responsável</th><th>Último contato</th><th></th></tr>
      ${list.map(c => {
        const last = V.lastTouch(c.id);
        let mid;
        if (isP) { const ds = V.openDeals().filter(d => d.clientId === c.id); mid = `<td>${ds.length ? `${ds.length} · ${money(ds.reduce((t, d) => t + d.valor, 0))}<div>${ds.map(d => V.tempTag(d.temp)).join(" ")}</div>` : `<span class="muted">—</span>`}</td>`; }
        else { const os = db.locais.filter(o => o.clientId === c.id && o.obr && V.ativo(o)); const ps = os.flatMap(o => o.projetos.filter(V.ativo)); const at = ps.filter(p => p.sit !== "Concluído" && p.sit !== "Cancelado").length; mid = `<td>${os.length}</td><td>${ps.length}${at ? `<div class="small muted">${at} em curso</div>` : ""}</td>`; }
        return `<tr class="click" data-id="${c.id}"><td><span class="code">${esc(isP ? c.psp : c.cli)}</span>${isP && c.cli ? `<div class="small muted">${esc(c.cli)}</div>` : !isP ? `<div class="small muted">${esc(c.psp)}</div>` : ""}</td>
        <td><a href="cliente.html?id=${c.id}">${esc(c.nome)}</a> ${isP ? V.clientTag(c) + " " + V.pausaTag(c) : ""} ${V.arqTag(c)}<div class="small muted">${c.pessoa} · ${esc(c.origem)}</div></td>
        <td>${esc(c.tel)}</td><td>${esc(c.cidade)}</td>${mid}<td>${esc(c.resp)}</td><td class="small">${last ? rel(last) : "—"}</td>
        <td class="right"><button class="btn ghost sm" data-edit="${c.id}">Editar</button></td></tr>`;
      }).join("") || `<tr><td colspan="9" class="empty">Nada encontrado com esses filtros.</td></tr>`}
      </table></div>`;
    const qi = page.querySelector("#q");
    qi.oninput = () => { st.q = qi.value; const pos = qi.selectionStart; render(); const n = page.querySelector("#q"); n.focus(); n.setSelectionRange(pos, pos); };
    [["f-sit", "sit"], ["f-resp", "resp"], ["f-origem", "origem"], ["f-extra", "extra"], ["f-arq", "arq"]].forEach(([id, k]) => { const el = page.querySelector("#" + id); if (el) el.onchange = e => { st[k] = e.target.value; render(); }; });
    page.querySelectorAll("[data-edit]").forEach(b => b.onclick = e => { e.stopPropagation(); V.clientForm(V.client(b.dataset.edit), render); });
    page.querySelectorAll("tr[data-id]").forEach(tr => tr.onclick = e => { if (!e.target.closest("a,button")) location.href = "cliente.html?id=" + tr.dataset.id; });
  }
  render();
  V.tutorial(isP ? "prospects" : "clientes", isP ? [
    { title: "Prospects", text: "Todas as pessoas e empresas com quem o comercial fala. Quando um orçamento é ganho, a pessoa ganha também o código de cliente (CLI), mas <b>continua aqui</b>: novos orçamentos podem ser feitos para ela." },
    { sel: ".filters", title: "Buscar e filtrar", text: "Os filtros se somam. <b>Situação</b> separa quem nunca fechou de quem já é cliente. Os <b>arquivados</b> ficam escondidos, mas não são apagados." },
    { sel: "table", title: "Já é cliente", text: "A marca <b>JÁ É CLIENTE</b> avisa que não é o primeiro contato: antes de ligar, veja o que essa pessoa já comprou. Clique na linha para abrir a página." },
    { sel: "[data-edit]", title: "Editar", text: "Altera qualquer dado, inclusive o <b>responsável</b>. Cada alteração fica registrada com o nome de quem fez." },
    { sel: "#novo", title: "Novo prospect", text: "Só o nome é obrigatório. Se o telefone ou o nome já existir, aparece um aviso de possível duplicado (teste com <b>(16) 99100-0001</b>)." },
  ] : [
    { title: "Clientes", text: "Quem já fechou pelo menos um serviço com a Viktra. É o mesmo cadastro do prospect: o código PSP antigo continua guardado." },
    { sel: ".filters", title: "Buscar e filtrar", text: "Busque e filtre por responsável, origem e se o cliente tem projeto em andamento." },
    { sel: "table", title: "Lista", text: "Mostra quantas obras e projetos cada cliente tem. Clique na linha para abrir a página do cliente." },
    { sel: "[data-edit]", title: "Editar", text: "Altera qualquer dado do cliente, inclusive o <b>responsável</b>. Tudo fica no histórico de alterações." },
  ]);
}
