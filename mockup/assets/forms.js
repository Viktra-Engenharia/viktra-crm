/* Formulários de Local (empreendimento/obra), e Projeto, usados em várias telas. */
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
      <div class="grid g2"><div><label>Responsável técnico</label><select name="resp">${V.optsPessoa(p.resp)}</select></div><div><label>Valor (R$)</label><input name="valor" type="number" min="0" step="0.01" value="${p.valor}"></div></div>
      ${isNew ? `<p class="note">Normalmente o projeto é gerado por um orçamento ganho. Use isto para um serviço combinado direto com o cliente. Ele começa “Aguardando agendamento”, sem contrato assinado, com as etapas padrão do setor.</p>` : `<label>Agendado para</label><input type="date" name="agendado" value="${p.agendado || ""}">`}`, f => {
      if (!needActor()) return false;
      if (isNew || (p.sit !== "Concluída" && !p.arq)) { if (!V.TEAM.includes(f.resp.value)) { f.resp.focus(); toast("O responsável precisa ser uma pessoa ativa da equipe. Escolha outra pessoa em Responsável."); return false; } } /* concluído ou arquivado mantém a pessoa de antes */
      if (isNew) {
        const setor = f.setor.value;
        const code = `${o.obr}-PRO-${String(o.projetos.length + 1).padStart(2, "0")}`;
        const np = { code, setor, tipo: f.tipo.value, resp: f.resp.value, valor: V.cents(f.valor.value) / 100 || 0, sit: "Aguardando agendamento", orc: null, criado: V.off(0), contrato: null, concluido: null, agendado: null, arq: null,
          etapas: V.novasEtapas(setor, f.tipo.value, null, f.resp.value), info: { uc: "", conc: "CPFL Paulista", padrao: "", telhado: "", contato: "", potencia: "", equipamentos: "", garantia: "", obs: "" } };
        o.projetos.push(np); track(code, "Projeto", "—", "criado direto na obra"); save(); toast(`${code} criado.`); after && after(np);
      } else {
        const data = { tipo: f.tipo.value, resp: f.resp.value, valor: V.cents(f.valor.value) / 100 || 0, agendado: f.agendado.value || null };
        const n = applyEdits(p, data, PROJ_LABELS, p.code); save(); toast(n ? `${n} campo(s) alterado(s).` : "Nada foi alterado."); after && after(p);
      }
    }, isNew ? "Criar projeto" : "Salvar alterações");
    const f = bg.querySelector("form");
    const fill = () => { f.tipo.innerHTML = opts(V.SETORES[f.setor.value], p.tipo); };
    f.setor.onchange = fill; fill();
  }

  /* muda a situação do projeto, registrando no histórico */
  function setSituacao(p, sit, extra) {
    if (p.sit === sit || p.arq) return;
    V.track(p.code, "Situação", p.sit, sit);
    p.sit = sit;
    if (sit === "Concluída") p.concluido = V.off(0); else p.concluido = null;
    if (sit === "Aguardando agendamento" && p.agendado) { V.track(p.code, "Agendado para", V.fmtDate(p.agendado), "—"); p.agendado = null; }
    if (extra && extra.agendado) { V.track(p.code, "Agendado para", V.fmtDate(p.agendado), V.fmtDate(extra.agendado)); p.agendado = extra.agendado; }
    V.save();
  }
  /* marca ou desmarca uma etapa; devolve true se mudou. O contrato é uma etapa: assinado, libera o agendamento (a situação não muda).
     Desmarcar o contrato só vale com a situação "Aguardando agendamento"; projeto arquivado não muda.
     Só marcar "Execução de infraestrutura" ou "Instalação e acabamento" passa o projeto de Agendada para Em andamento.
     Marcar como feita uma etapa "Não se aplica" retira a marca (fica no histórico). A pergunta sobre atividades em aberto é da tela. */
  function marcarEtapa(p, i, ok) {
    const who = V.actor(); const e = p.etapas[i];
    if (!e || p.arq || (!ok && !e.ok)) return false;
    if (e.nome === V.CONTRATO && !ok && p.sit !== "Aguardando agendamento") { V.toast("Volte a situação para “Aguardando agendamento” antes de desmarcar o contrato."); return false; }
    const antes = e.na ? "não se aplica: " + e.na.motivo : "pendente";
    if (ok) delete e.na;
    e.ok = ok; e.em = ok ? V.off(0) : null; e.por = ok ? who : null;
    V.track(p.code, "Etapa: " + e.nome, ok ? antes : "feita", ok ? "feita" : "pendente");
    if (e.nome === V.CONTRATO) {
      p.contrato = ok ? V.off(0) : null;
    } else if (ok && p.sit === "Agendada" && p.contrato && (e.nome === V.MACRO[2] || e.nome === V.MACRO[3])) setSituacao(p, "Em andamento");
    if (ok && e.nome === V.CONTRATO) V.sinalizarContato(p, "contrato", `Contrato assinado em ${V.fmtDate(p.contrato)}`); /* avisar o cliente (nada é enviado) */
    if (ok && e.nome === V.MACRO[3]) V.sinalizarContato(p, "instalacao", "Instalação concluída");
    V.save();
    return true;
  }
  function agendarForm(p, after) {
    if (!p.contrato) { toast("Primeiro registre o contrato assinado (etapa 1 do projeto)."); return; }
    modal(`Agendar ${p.code}`, `<label>Data da instalação / início</label><input type="date" name="d" required value="${p.agendado || V.off(7)}">`, f => {
      if (!needActor()) return false;
      if (p.sit === "Agendada") { if (p.agendado !== f.d.value) { V.track(p.code, "Agendado para", V.fmtDate(p.agendado), V.fmtDate(f.d.value)); p.agendado = f.d.value; V.sinalizarContato(p, "prazo", `Instalação reagendada para ${V.fmtDate(f.d.value)}`); V.save(); } }
      else { setSituacao(p, "Agendada", { agendado: f.d.value }); V.sinalizarContato(p, "agendamento", `Instalação agendada para ${V.fmtDate(f.d.value)}`); }
      toast(`${p.code} agendado para ${V.fmtDate(f.d.value)}.`); after && after();
    }, "Agendar");
  }

  Object.assign(V, { localForm, projetoForm, setSituacao, marcarEtapa, agendarForm });
})();
