/* Kanban de orçamentos por etapa (V.STAGES), reutilizável: kanbanHtml(deals) monta as colunas; bindKanban(root, after) liga o arrastar.
   Só depende de app.js. */
(function () {
  const { esc, money } = V;

  function card(d) {
    const c = V.client(d.clientId); const o = d.local && V.local(d.local);
    return `<a class="dcard ${d.temp === "Quente" ? "quente" : ""}" draggable="true" data-id="${d.id}" href="orcamento.html?id=${d.id}">
    <div class="nm">${esc(c.nome)}</div><div class="small"><span class="code">${d.id}</span>${d.link ? ` <span title="Orçamento no Drive">📎</span>` : ""} · <span class="code">${esc(c.psp)}</span> ${V.clientTag(c)}</div>
    <div>${esc(d.titulo)}</div><div class="small muted">${o ? `📍 ${esc(V.lcode(o))} · ${esc(o.end)}` : "📍 local a definir"}</div>
    <div class="small" style="display:flex;justify-content:space-between;gap:6px;margin-top:4px;flex-wrap:wrap"><b>${d.valor ? money(d.valor) : "sem valor"}</b><span>${V.prioTag(d.prio)} ${V.tempTag(d.temp)}</span></div>
    <div class="small muted">${esc(d.resp)}</div></a>`;
  }

  /* uma coluna por etapa, com quantidade, soma e os cartões arrastáveis */
  function kanbanHtml(deals) {
    return `<div class="kanban">${V.STAGES.map(s => { const ds = deals.filter(d => d.stage === s);
      return `<div class="col" data-stage="${esc(s)}"><h3><span>${esc(s)}</span><span>${ds.length}</span></h3><div class="sum">${money(ds.reduce((t, d) => t + d.valor, 0))}</div>${ds.map(card).join("")}</div>`; }).join("")}</div>`;
  }

  /* root = elemento que contém o kanban já desenhado; after(deal) só roda depois de gravar a nova etapa.
     body.dataset.dragging segura a atualização ao vivo enquanto se arrasta */
  /* no telefone não se arrasta: o botão sob o cartão escolhe a etapa e passa pela mesma regra */
  function moverPeloBotao(id, after) {
    const d = V.deal(id);
    V.modal(`Mover ${d.id}`, `<label>Etapa</label><select name="etapa">${V.opts(V.STAGES, d.stage)}</select>`, f => {
      if (f.etapa.value !== d.stage) V.moverEtapa(d, f.etapa.value, after);
    }, "Mover");
  }
  function bindKanban(root, after) {
    root.querySelectorAll(".dcard").forEach(el => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "mover"; b.dataset.mv = el.dataset.id; b.textContent = "Mover etapa";
      b.onclick = () => moverPeloBotao(el.dataset.id, after);
      el.after(b);
      el.ondragstart = e => { document.body.dataset.dragging = "1"; e.dataTransfer.setData("text/plain", el.dataset.id); e.dataTransfer.effectAllowed = "move"; };
      el.ondragend = () => { document.body.dataset.dragging = ""; };
    });
    root.querySelectorAll(".col").forEach(col => {
      col.ondragover = e => { e.preventDefault(); col.classList.add("over"); };
      col.ondragleave = () => col.classList.remove("over");
      col.ondrop = e => { e.preventDefault(); col.classList.remove("over");
        document.body.dataset.dragging = ""; /* ao redesenhar, o cartão arrastado some e o dragend pode não disparar */
        V.moverEtapa(V.deal(e.dataTransfer.getData("text/plain")), col.dataset.stage, after); };
    });
  }

  Object.assign(V, { kanbanHtml, bindKanban });
})();
