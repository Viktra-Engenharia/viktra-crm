/* Formulários de Local (empreendimento/obra), Projeto e Metas, usados em várias telas. */
(function () {
  const { esc, opts, modal, needActor, toast, track, applyEdits, save } = V;

  /* Local: só tipo e endereço (com mapa). Os dados técnicos ficam no projeto. */
  const LOCAL_LABELS = { end: "Endereço", cidade: "Cidade", tipo: "Tipo" };
  function localForm(o, clientId, after) {
    const isNew = !o; const c = clientId ? V.client(clientId) : o ? V.client(o.clientId) : null;
    o = o || { end: "", cidade: c ? c.cidade : "São Carlos", tipo: c && c.pessoa === "PJ" ? "Comercial" : "Residencial" };
    modal(isNew ? `Novo empreendimento${c ? " · " + c.nome : ""}` : `Editar ${V.lcode(o)}`, `
      ${isNew && !c ? `<label>Prospect ou cliente dono do local</label><select name="cli">${opts(V.db.clients.filter(V.ativo).map(x => [x.id, `${x.nome} (${V.code(x)})`]))}</select>` : ""}
      <div class="grid g2"><div><label>Endereço</label><input name="end" required value="${esc(o.end)}" placeholder="Rua, número – bairro"></div><div><label>Cidade</label><input name="cidade" value="${esc(o.cidade)}"></div></div>
      <label>Tipo</label><select name="tipo">${opts(V.TIPOS_OBRA, o.tipo)}</select>
      ${isNew ? `<p class="note">O local nasce como <b>empreendimento</b> (código EMP). Quando o primeiro orçamento dele for ganho, vira <b>obra</b> (ganha o código OBR) e continua aqui, marcado como “já é obra”.</p>` : ""}`, f => {
      if (!needActor()) return false;
      const data = {}; Object.keys(LOCAL_LABELS).forEach(k => { data[k] = f[k].value.trim(); });
      if (isNew) { const dono = c || V.client(f.cli.value); const no = V.criarLocal(dono, data.end, data.cidade, data.tipo); save(); toast(`${no.id} criado.`); after && after(no); }
      else { const n = applyEdits(o, data, LOCAL_LABELS, o.id); save(); toast(n ? `${n} campo(s) alterado(s).` : "Nada foi alterado."); after && after(o); }
    }, isNew ? "Criar empreendimento" : "Salvar alterações");
  }

  /* projeto direto numa obra (sem orçamento de origem, ex.: manutenção combinada com o cliente) */
  const PROJ_LABELS = { tipo: "Tipo", resp: "Responsável", valor: "valor", agendado: "Agendado para" };
  function projetoForm(p, o, after) {
    const isNew = !p;
    p = p || { setor: "Energia Solar", tipo: "", resp: V.actor() || "João", valor: 0, agendado: "" };
    const bg = modal(isNew ? `Novo projeto em ${o.obr}` : `Editar ${p.code}`, `
      <div class="grid g2"><div><label>Setor</label><select name="setor" ${isNew ? "" : "disabled"}>${opts(Object.keys(V.SETORES), p.setor)}</select></div><div><label>Tipo</label><select name="tipo"></select></div></div>
      <div class="grid g2"><div><label>Responsável técnico</label><select name="resp">${opts(V.TEAM, p.resp)}</select></div><div><label>Valor (R$)</label><input name="valor" type="number" min="0" value="${p.valor}"></div></div>
      ${isNew ? `<p class="note">Normalmente o projeto é gerado por um orçamento ganho. Use isto para um serviço combinado direto com o cliente. Ele começa “Aguardando contrato”, com as etapas padrão do setor.</p>` : `<label>Agendado para</label><input type="date" name="agendado" value="${p.agendado || ""}">`}`, f => {
      if (!needActor()) return false;
      if (isNew) {
        const setor = f.setor.value;
        const code = `${o.obr}-PRO-${String(o.projetos.length + 1).padStart(2, "0")}`;
        const np = { code, setor, tipo: f.tipo.value, resp: f.resp.value, valor: +f.valor.value || 0, sit: "Aguardando contrato", orc: null, criado: V.off(0), contrato: null, concluido: null, agendado: null, arq: null,
          etapas: V.ETAPAS[setor].map(nome => ({ nome, ok: false, em: null, por: null })), info: { uc: "", conc: "CPFL Paulista", padrao: "", telhado: "", contato: "", potencia: "", equipamentos: "", garantia: "", obs: "" } };
        o.projetos.push(np); track(code, "Projeto", "—", "criado direto na obra"); save(); toast(`${code} criado.`); after && after(np);
      } else {
        const data = { tipo: f.tipo.value, resp: f.resp.value, valor: +f.valor.value || 0, agendado: f.agendado.value || null };
        const n = applyEdits(p, data, PROJ_LABELS, p.code); save(); toast(n ? `${n} campo(s) alterado(s).` : "Nada foi alterado."); after && after(p);
      }
    }, isNew ? "Criar projeto" : "Salvar alterações");
    const f = bg.querySelector("form");
    const fill = () => { f.tipo.innerHTML = opts(V.SETORES[f.setor.value], p.tipo); };
    f.setor.onchange = fill; fill();
  }

  /* muda a situação do projeto, registrando no histórico */
  function setSituacao(p, sit, extra) {
    if (p.sit === sit) return;
    V.track(p.code, "Situação", p.sit, sit);
    p.sit = sit;
    if (sit === "Concluído") p.concluido = V.off(0); else p.concluido = null;
    if (extra && extra.agendado) { V.track(p.code, "Agendado para", V.fmtDate(p.agendado), V.fmtDate(extra.agendado)); p.agendado = extra.agendado; }
    V.save();
  }
  /* marca ou desmarca uma etapa. O contrato é uma etapa: assinado, o projeto passa a aguardar agendamento */
  function marcarEtapa(p, i, ok) {
    const who = V.actor(); const e = p.etapas[i];
    e.ok = ok; e.em = ok ? V.off(0) : null; e.por = ok ? who : null;
    V.track(p.code, "Etapa: " + e.nome, ok ? "pendente" : "feita", ok ? "feita" : "pendente");
    if (e.nome === V.CONTRATO) {
      p.contrato = ok ? V.off(0) : null;
      if (ok && p.sit === "Aguardando contrato") setSituacao(p, "Aguardando agendamento");
      if (!ok && p.sit === "Aguardando agendamento") setSituacao(p, "Aguardando contrato");
    } else if (ok && p.sit === "Agendada") setSituacao(p, "Em andamento");
    V.save();
  }
  function agendarForm(p, after) {
    if (!p.contrato) { toast("Primeiro registre o contrato assinado (etapa 1 do projeto)."); return; }
    modal(`Agendar ${p.code}`, `<label>Data da instalação / início</label><input type="date" name="d" required value="${p.agendado || V.off(7)}">`, f => {
      if (!needActor()) return false;
      if (p.sit === "Agendada") { if (p.agendado !== f.d.value) { V.track(p.code, "Agendado para", V.fmtDate(p.agendado), V.fmtDate(f.d.value)); p.agendado = f.d.value; V.save(); } }
      else setSituacao(p, "Agendada", { agendado: f.d.value });
      toast(`${p.code} agendado para ${V.fmtDate(f.d.value)}.`); after && after();
    }, "Agendar");
  }

  /* metas de venda: R$ por mês, da empresa e de cada vendedor */
  function metasForm(after) {
    const m = V.db.metas;
    modal("Metas de venda do mês (R$)", `
      <label>Empresa</label><input name="empresa" type="number" min="0" value="${m.empresa}">
      <div class="grid g3">${V.TEAM.map(t => `<div><label>${esc(t)}</label><input name="v_${esc(t)}" type="number" min="0" value="${m[t] || 0}"></div>`).join("")}</div>
      <p class="note">Conta o valor dos orçamentos <b>ganhos</b> no mês (versão aprovada), pela data em que foram ganhos.</p>`, f => {
      if (!needActor()) return false;
      const lab = { empresa: "Meta da empresa" }; V.TEAM.forEach(t => { lab[t] = "Meta de " + t; });
      const data = { empresa: +f.empresa.value || 0 }; V.TEAM.forEach(t => { data[t] = +f["v_" + t].value || 0; });
      const n = applyEdits(m, data, lab, "Metas"); save(); toast(n ? "Metas atualizadas." : "Nada foi alterado."); after && after();
    }, "Salvar metas");
  }

  Object.assign(V, { localForm, projetoForm, setSituacao, marcarEtapa, agendarForm, metasForm });
})();
