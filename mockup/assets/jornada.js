/* Etapas do projeto: responsável e prazo de cada etapa, atividades dentro da etapa, "Não se aplica" com motivo,
   datas de materiais (pedido, previsão, recebimento) e o modelo de conferência por tipo de serviço.
   As regras devolvem { ok, erro }, validam antes de mexer e registram no histórico. A tela só mostra.
   Marcar a etapa como feita continua em V.marcarEtapa (forms.js); etapaFechada, novasEtapas e etapasAtrasadas ficam em app.js. */
(function () {
  const { esc, off, fmtDate, fmtDateTime, daysFromToday, needActor, track, save, toast, modal, optsPessoa, etapaFechada } = V;
  const vazio = s => s == null || String(s).trim() === "";
  const dataValida = s => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s); if (!m) return false; const d = new Date(+m[1], +m[2] - 1, +m[3]); return d.getFullYear() === +m[1] && d.getMonth() === +m[2] - 1 && d.getDate() === +m[3]; };
  const falha = erro => ({ ok: false, erro });
  const SEM_LOGIN = "Entre de novo para continuar.";
  const sv = x => x == null ? "" : String(x).trim();
  /* "visto" = o que a janela aberta mostrou; se o dado de hoje é outro (outra aba mudou), nada é gravado */
  const fora = o => falha(`${o} Feche e abra de novo para ver os dados atuais.`);
  /* confere pessoa logada, projeto e etapa; devolve { who, e } ou { erro } */
  function alvo(p, i) {
    const who = needActor(); if (!who) return { erro: SEM_LOGIN };
    if (!p || !Array.isArray(p.etapas)) return { erro: "Projeto não encontrado." };
    if (V.parado(p)) return { erro: V.motivoParado(p, "mexer nas etapas") };
    const e = p.etapas[i]; if (!e) return { erro: "Etapa não encontrada neste projeto." };
    return { who, e };
  }
  const ativs = e => (Array.isArray(e.ativ) ? e.ativ : (e.ativ = []));
  const atividadesAbertas = (p, i) => { const e = p.etapas[i]; return e && Array.isArray(e.ativ) ? e.ativ.filter(a => !a.ok && !a.arq).length : 0; };

  /* responsável e prazo da etapa; prazo vazio = sem prazo */
  function editarEtapa(p, i, d) {
    const a = alvo(p, i); if (a.erro) return falha(a.erro);
    const e = a.e; d = d || {};
    if (d.visto && (sv(d.visto.resp) !== (e.resp || p.resp) || sv(d.visto.prazo) !== (e.prazo || ""))) return fora("A etapa foi alterada em outra janela.");
    const atual = e.resp || p.resp, resp = String(d.resp == null ? "" : d.resp);
    if (resp !== atual && !V.TEAM.includes(resp)) return falha("O responsável precisa ser uma pessoa ativa da equipe. Escolha outra pessoa em Responsável.");
    if (!resp) return falha("Escolha o responsável da etapa.");
    const prazo = vazio(d.prazo) ? null : String(d.prazo).trim();
    if (prazo && !dataValida(prazo)) return falha("O prazo precisa ser uma data válida (dia, mês e ano). Escolha no calendário ou deixe em branco.");
    if (resp !== atual) { track(p.code, `Etapa: ${e.nome} (responsável)`, atual, resp); e.resp = resp; }
    if ((e.prazo || null) !== prazo) { const antes = e.prazo; track(p.code, `Etapa: ${e.nome} (prazo)`, e.prazo ? fmtDate(e.prazo) : "sem prazo", prazo ? fmtDate(prazo) : "sem prazo"); e.prazo = prazo; V.sinalizarContato(p, "prazo", `Prazo da etapa ${e.nome} ${!antes ? "definido: " + fmtDate(prazo) : "mudou: " + (prazo ? "novo prazo " + fmtDate(prazo) : "sem prazo")}`, "prazo-etapa:" + e.nome); }
    save();
    return { ok: true };
  }

  /* materiais: só datas (pedido, previsão de entrega e recebimento), na etapa de materiais */
  function salvarMateriais(p, d) {
    const a = needActor(); if (!a) return falha(SEM_LOGIN);
    if (!p || !Array.isArray(p.etapas)) return falha("Projeto não encontrado.");
    if (V.parado(p)) return falha(V.motivoParado(p, "mexer nas etapas"));
    const e = p.etapas.find(x => x.nome === V.MACRO[1]); if (!e) return falha("Este projeto não tem a etapa de materiais.");
    d = d || {};
    if (d.visto && ["pedido", "previsao", "recebido"].some(k => sv(d.visto[k]) !== (e[k] || ""))) return fora("As datas de materiais foram alteradas em outra janela.");
    const novo = {}, nomes = { pedido: "pedido", previsao: "previsão de entrega", recebido: "recebimento" };
    for (const k of Object.keys(nomes)) {
      const v = d[k] === undefined ? (e[k] || null) : vazio(d[k]) ? null : String(d[k]).trim();
      if (v && !dataValida(v)) return falha(`A data de ${nomes[k]} precisa ser uma data válida (dia, mês e ano). Escolha no calendário ou deixe em branco.`);
      novo[k] = v;
    }
    if (novo.pedido && novo.recebido && novo.recebido < novo.pedido) return falha("O recebimento não pode ser antes do pedido. Corrija uma das duas datas.");
    const prevAntes = e.previsao || null;
    for (const k of Object.keys(nomes)) {
      if ((e[k] || null) !== novo[k]) { track(p.code, "Materiais: " + nomes[k], e[k] ? fmtDate(e[k]) : "—", novo[k] ? fmtDate(novo[k]) : "—"); e[k] = novo[k]; }
      else if (e[k] === undefined) e[k] = null;
    }
    /* avisar o cliente: previsão informada pela 1ª vez, ou mudada depois de informada (tirar a previsão só corrige o aviso pendente) */
    if (novo.previsao && novo.previsao !== prevAntes) V.sinalizarContato(p, prevAntes ? "prazo" : "previsao", `Previsão de entrega dos materiais ${prevAntes ? "mudou para" : "informada:"} ${fmtDate(novo.previsao)}`, "materiais");
    else if (!novo.previsao && prevAntes) V.corrigirAviso(p, "materiais", "Materiais: previsão retirada, sem data por enquanto");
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
    a.e.ativ.push(Object.assign({ nome: n, ok: false, em: null, por: null }, a.e.nome === V.MACRO[4] ? { conf: true } : {})); /* na etapa de testes o item novo é de conferência */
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
  function naoSeAplica(p, i, motivo, visto) {
    const a = alvo(p, i); if (a.erro) return falha(a.erro);
    const e = a.e, m = String(motivo == null ? "" : motivo).trim();
    if (visto && (!!visto.ok !== !!e.ok || !!visto.na !== !!e.na)) return fora("A etapa foi alterada em outra janela.");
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
    if (p.sit === "Concluída") return falha("Este projeto está concluído: mude a Situação antes de reabrir uma etapa.");
    const m = a.e.na.motivo; delete a.e.na;
    track(p.code, "Etapa: " + a.e.nome, "não se aplica: " + m, "pendente"); save();
    return { ok: true };
  }

  /* modelo de conferência: os itens que entram na etapa "Testes e conferência" dos projetos NOVOS de um tipo */
  function salvarModeloConferencia(tipo, itens, visto) {
    V.load(); if (!needActor()) return falha(SEM_LOGIN);
    if (!Object.values(V.SETORES).some(l => l.includes(tipo))) return falha("Escolha um tipo de serviço da lista.");
    if (visto && JSON.stringify((visto || []).map(sv)) !== JSON.stringify((V.db.modelosConferencia[tipo] || []).map(sv))) return fora("O modelo de conferência foi alterado em outra janela.");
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

  /* contrato: modelo, link e datas de preparo e envio em p.contratoInfo; a assinatura continua em p.contrato (etapa 0, V.marcarEtapa) */
  const CI_ROT = { modelo: "Contrato: modelo", link: "Contrato: link", preparado: "Contrato: preparado", enviado: "Contrato: enviado" };
  const ciDe = p => { const c = p.contratoInfo || {}; return { modelo: sv(c.modelo), link: sv(c.link), preparado: sv(c.preparado), enviado: sv(c.enviado) }; };
  const statusContrato = p => p.contrato ? "assinado" : ciDe(p).enviado ? "enviado" : ciDe(p).preparado ? "preparado" : "a preparar";
  /* alvo = projeto ou orçamento. No orçamento (antes do ganho) a data da assinatura pode ser corrigida ou apagada */
  function salvarContrato(p, d) {
    const who = needActor(); if (!who) return falha(SEM_LOGIN);
    if (!p) return falha("Registro não encontrado.");
    const proj = Array.isArray(p.etapas), ref = proj ? p.code : p.id;
    let i0 = -1;
    if (proj) {
      if (V.parado(p)) return falha(V.motivoParado(p, "mexer no contrato"));
      i0 = p.etapas.findIndex(e => e.nome === V.CONTRATO); if (i0 < 0) return falha("Este projeto não tem a etapa do contrato.");
    } else {
      if (p.arq) return falha("Orçamento arquivado: desarquive antes de mexer no contrato.");
      if (p.status !== "aberta") return falha("O contrato só muda enquanto o orçamento está em andamento.");
    }
    d = d || {}; const cur = ciDe(p), v = d.visto, antes = sv(p.contrato);
    if (v && (["modelo", "link", "preparado", "enviado"].some(k => sv(v[k]) !== cur[k]) || sv(v.contrato) !== antes)) return fora("O contrato foi alterado em outra janela.");
    const n = {}; for (const k of Object.keys(CI_ROT)) n[k] = d[k] === undefined ? cur[k] : sv(d[k]);
    if (n.modelo.length > 120) return falha(`O modelo pode ter no máximo 120 caracteres (agora tem ${n.modelo.length}). Escreva um nome mais curto.`);
    if (n.link) { let u = null; try { u = new URL(n.link); } catch (e) { u = null; } if (!/^https?:\/\/\S+$/i.test(n.link) || !u) return falha("O link do contrato precisa começar com http:// ou https:// e ser um endereço válido."); }
    const nomes = { preparado: "preparo", enviado: "envio" }, hoje = off(0);
    for (const k of ["preparado", "enviado"]) { if (!n[k]) continue; if (!dataValida(n[k])) return falha(`A data de ${nomes[k]} precisa ser uma data válida (dia, mês e ano). Escolha no calendário ou deixe em branco.`); if (n[k] > hoje) return falha(`A data de ${nomes[k]} não pode ser futura. Corrija a data de ${nomes[k]}.`); }
    /* no projeto a assinatura registrada só se desfaz desmarcando a etapa */
    const nova = proj ? (antes ? "" : sv(d.assinado)) : (d.assinado === undefined ? antes : sv(d.assinado));
    if (nova) { if (!dataValida(nova)) return falha("A data da assinatura precisa ser uma data válida (dia, mês e ano). Escolha no calendário ou deixe em branco."); if (nova > hoje) return falha("A data da assinatura não pode ser futura. Corrija a data de assinatura."); }
    if (n.enviado && !n.preparado) return falha("Informe a data de preparo antes da data de envio.");
    if (n.preparado && n.enviado && n.enviado < n.preparado) return falha("A data de envio não pode ser antes da data de preparo. Corrija a data de envio.");
    const registrada = proj && antes, ass = registrada ? antes : nova, qual = registrada ? "da assinatura já registrada" : "da assinatura informada";
    if (ass) for (const k of ["enviado", "preparado"]) if (n[k] && n[k] > ass) return falha(`A data de ${nomes[k]} (${fmtDate(n[k])}) não pode ser depois ${qual} (${fmtDate(ass)}). Corrija a data de ${registrada ? nomes[k] : "assinatura"}.`);
    if (!p.contratoInfo) p.contratoInfo = { modelo: "", link: "", preparado: "", enviado: "" };
    V.applyEdits(p.contratoInfo, n, CI_ROT, ref);
    if (proj && nova) {
      const e = p.etapas[i0], estava = e.na ? "não se aplica: " + e.na.motivo : "pendente";
      delete e.na; e.ok = true; e.em = nova; e.por = who; p.contrato = nova;
      track(p.code, "Etapa: " + e.nome, estava, "feita");
      V.sinalizarContato(p, "contrato", `Contrato assinado em ${fmtDate(nova)}`);
    } else if (!proj && nova !== antes) {
      p.contrato = nova || null; p.contratoPor = nova ? who : null;
      track(p.id, "Contrato: assinatura", antes ? fmtDate(antes) : "—", nova ? fmtDate(nova) : "—");
    }
    save();
    return { ok: true };
  }

  /* ---------- Entrega ao cliente ----------
     A reunião de entrega nasce no projeto (area "posvenda", projeto = código, satisfacao null até ser realizada).
     Realizada = anotações + satisfação; só então a etapa "Entrega ao cliente" é marcada. Pendências e conclusão do projeto ficam aqui também. */
  const K_ENTREGA = "Reunião de entrega", SATISFACAO = ["Satisfeito", "Satisfeito com ressalvas", "Insatisfeito"];
  const reunioesEntrega = p => (V.db.contatos || []).filter(m => m.projeto === p.code && m.kind === K_ENTREGA && V.ativo(m)).sort((a, b) => a.at.localeCompare(b.at));
  const realizada = m => !!m.satisfacao;
  const hora = at => `${at.slice(8, 10)}/${at.slice(5, 7)} às ${at.slice(11, 16)}`;
  const atValido = at => { const m = /^(\d{4}-\d\d-\d\d)T(\d\d):(\d\d)$/.exec(at); return !!m && dataValida(m[1]) && +m[2] < 24 && +m[3] < 60; };
  /* confere pessoa logada, projeto, arquivo e cliente; devolve { who, c } ou { erro } */
  function alvoEntrega(p) {
    V.load(); const who = needActor(); if (!who) return { erro: SEM_LOGIN };
    if (!p || !Array.isArray(p.etapas)) return { erro: "Projeto não encontrado." };
    if (V.parado(p)) return { erro: V.motivoParado(p, "mexer na reunião de entrega") };
    const o = V.db.locais.find(x => x.projetos.includes(p)), c = o && V.client(o.clientId);
    return c ? { who, c } : { erro: "Cliente do projeto não encontrado." };
  }
  function reuniaoDe(p, id) {
    const m = V.db.contatos.find(x => x.id === Number(id) && x.projeto === p.code && x.kind === K_ENTREGA);
    return !m ? { erro: "Reunião de entrega não encontrada neste projeto." } : m.arq ? { erro: "Esta reunião de entrega está arquivada." } : { m };
  }
  function agendarEntrega(p, d) {
    const a = alvoEntrega(p); if (a.erro) return falha(a.erro);
    d = d || {}; const at = sv(d.at), cli = sv(d.cliPart);
    if (!atValido(at)) return falha("Informe a data e a hora da reunião de entrega.");
    const team = Array.isArray(d.team) ? [...new Set(d.team.map(sv))] : [];
    if (!team.length || team.some(x => !x)) return falha("Escolha pelo menos uma pessoa da Viktra para a reunião.");
    if (team.some(x => !V.TEAM.includes(x))) return falha("A equipe da reunião só pode ter pessoas ativas. Tire da lista a pessoa que não está ativa.");
    if (cli.length > 120) return falha(`Os participantes do cliente podem ter no máximo 120 caracteres (agora tem ${cli.length}). Escreva menos.`);
    const aberta = reunioesEntrega(p).find(m => !realizada(m));
    if (aberta) return falha(`Este projeto já tem uma reunião de entrega marcada para ${fmtDateTime(aberta.at)}. Para mudar a data, reagende a reunião.`);
    const m = V.criarContato({ area: "posvenda", clientId: a.c.id, at, kind: K_ENTREGA, team, cliPart: cli, by: a.who, projeto: p.code });
    track(p.code, K_ENTREGA, "—", `agendada para ${fmtDateTime(at)} (${m.code})`);
    V.sinalizarContato(p, "reuniao", `Reunião de entrega marcada para ${hora(at)}`, "entrega");
    save();
    return { ok: true };
  }
  function reagendarEntrega(p, id, d) {
    const a = alvoEntrega(p); if (a.erro) return falha(a.erro);
    const r = reuniaoDe(p, id); if (r.erro) return falha(r.erro);
    const m = r.m; d = d || {};
    if (d.visto && sv(d.visto.at) !== m.at) return fora("A reunião de entrega foi alterada em outra janela.");
    if (realizada(m)) return falha("Esta reunião de entrega já foi realizada: não dá para reagendar.");
    const at = sv(d.at); if (!atValido(at)) return falha("Informe a data e a hora da reunião de entrega.");
    if (at === m.at) return falha("A reunião já está marcada para essa data e hora. Escolha outra.");
    track(p.code, K_ENTREGA, `marcada para ${fmtDateTime(m.at)}`, `reagendada para ${fmtDateTime(at)}`); m.at = at;
    V.sinalizarContato(p, "prazo", `Reunião de entrega reagendada para ${hora(at)}`, "entrega");
    save();
    return { ok: true };
  }
  /* realizada = anotações e satisfação; grava e marca a etapa "Entrega ao cliente" (se ela está como "Não se aplica", só a reunião) */
  function realizarEntrega(p, id, d) {
    const a = alvoEntrega(p); if (a.erro) return falha(a.erro);
    const r = reuniaoDe(p, id); if (r.erro) return falha(r.erro);
    const m = r.m; d = d || {};
    if (d.visto && (sv(d.visto.notes) !== sv(m.text) || sv(d.visto.satisfacao) !== sv(m.satisfacao))) return fora("A reunião de entrega foi alterada em outra janela.");
    if (realizada(m)) return falha(`Esta reunião de entrega já foi realizada. Satisfação do cliente: ${m.satisfacao}. Anotações: ${sv(m.text) || "—"}`);
    if (m.at.slice(0, 10) > off(0)) return falha(`A reunião está marcada para ${fmtDate(m.at.slice(0, 10))}, depois de hoje. Se ela já aconteceu, reagende para a data em que aconteceu e depois registre.`);
    const notes = sv(d.notes);
    if (!notes) return falha("Escreva as anotações da reunião de entrega: o que foi conferido e combinado com o cliente.");
    if (notes.length > 2000) return falha(`As anotações podem ter no máximo 2000 caracteres (agora têm ${notes.length}). Escreva menos.`);
    if (!SATISFACAO.includes(d.satisfacao)) return falha("Escolha como o cliente ficou: Satisfeito, Satisfeito com ressalvas ou Insatisfeito.");
    m.text = notes; m.satisfacao = d.satisfacao;
    track(p.code, K_ENTREGA, "agendada", `realizada · satisfação: ${d.satisfacao}`);
    const i = p.etapas.findIndex(e => e.nome === V.MACRO[5]);
    if (i >= 0 && !p.etapas[i].ok && !p.etapas[i].na) V.marcarEtapa(p, i, true);
    save();
    return { ok: true };
  }

  /* o que impede ou pede cuidado ao concluir: bloqueios = etapas em aberto; avisos = tarefas abertas e saldo (o saldo só existe para quem cobra) */
  function pendenciasProjeto(p) {
    V.load(); const bloqueios = [], avisos = [];
    (p.etapas || []).forEach(e => {
      if (etapaFechada(e)) return;
      let t = `Falta concluir a etapa «${e.nome}»`;
      if (e.nome === V.MACRO[5]) {
        const l = reunioesEntrega(p), m = l.find(x => !realizada(x));
        t += m ? ` (reunião de entrega marcada para ${hora(m.at)}, ainda não realizada)` : l.length ? " (reunião de entrega já realizada: marque a etapa como feita)" : " (sem reunião de entrega marcada)";
      }
      bloqueios.push(t);
    });
    V.tarefasDe("projeto", p.code).filter(t => t.status !== "concluida").forEach(t => avisos.push(`Tarefa aberta: ${t.t} (com ${t.resp})`));
    const d = p.orc && V.podeCobrar() ? V.deal(p.orc) : null, g = d && d.status === "ganha" && V.ativo(d) ? V.pgto(d) : null;
    if (g && g.saldo > 0) avisos.push(`Saldo a receber: ${V.money2(g.saldo)}`);
    return { bloqueios, avisos };
  }
  /* concluir: etapa em aberto recusa; tarefa ou saldo pedem confirmação; "visto" = os textos que a janela mostrou */
  function concluirProjeto(p, d) {
    V.load(); const who = needActor(); if (!who) return falha(SEM_LOGIN);
    if (!p || !Array.isArray(p.etapas)) return falha("Projeto não encontrado.");
    if (V.parado(p)) return falha(V.motivoParado(p, "concluir"));
    if (p.sit === "Concluída") return falha("Este projeto já está concluído.");
    d = d || {}; const pe = pendenciasProjeto(p), agora = pe.bloqueios.concat(pe.avisos);
    if (Array.isArray(d.visto) && JSON.stringify(d.visto) !== JSON.stringify(agora)) return fora("As pendências do projeto mudaram em outra janela.");
    if (pe.bloqueios.length) return falha(`Não dá para concluir o projeto: ${pe.bloqueios.join("; ")}.`);
    if (pe.avisos.length && d.confirmar !== true) return { ok: false, erro: "Há pendências abertas. Confirme para concluir mesmo assim.", precisaConfirmar: true, avisos: pe.avisos };
    V.setSituacao(p, "Concluída");
    return { ok: true };
  }

  /* ---------- Avisar o cliente ----------
     Os eventos nascem em V.sinalizarContato (app.js). Aqui: quem vê cada evento, o contato que resolve a pendência e os cartões das telas.
     Dado restrito: "cobranca" só para quem cobra, "compra" só para a Diretoria; o projeto que só tem eventos que a pessoa não vê não aparece para ela. */
  const KINDS = ["Ligação", "WhatsApp", "E-mail", "Reunião"];
  const visivel = e => !e.restrito || (e.restrito === "cobranca" ? V.podeCobrar() : V.ehDiretoria());
  const eventosVisiveis = p => (p && p.avisar && Array.isArray(p.avisar.eventos) ? p.avisar.eventos : []).filter(visivel);
  const chaveEv = e => e.tipo + "|" + e.em + (e.n ? "|" + e.n : ""); /* "n" muda quando o texto do aviso é trocado */
  function avisosPendentes() {
    V.load();
    return V.db.locais.filter(V.ativo).flatMap(o => o.projetos.filter(V.ativo).map(p => ({ p, c: V.client(o.clientId), eventos: eventosVisiveis(p) })))
      .filter(x => x.eventos.length && x.c && V.ativo(x.c)).sort((a, b) => a.eventos[0].em.localeCompare(b.eventos[0].em));
  }
  /* um contato registrado resolve os avisos do projeto que a pessoa enxerga; "visto" = as chaves dos eventos que a janela mostrou */
  function contatoProjeto(p, d) {
    const who = needActor(); if (!who) return falha(SEM_LOGIN);
    if (!p || !Array.isArray(p.etapas)) return falha("Projeto não encontrado.");
    d = d || {}; const texto = sv(d.text);
    if (!KINDS.includes(d.kind)) return falha("Escolha como foi o contato: ligação, WhatsApp, e-mail ou reunião.");
    if (!texto) return falha("Escreva o que foi conversado com o cliente.");
    if (p.arq) return falha("Este projeto está arquivado. Desarquive antes de registrar o contato.");
    const o = V.db.locais.find(x => x.projetos.includes(p)), c = o && V.client(o.clientId);
    if (!c) return falha("Cliente do projeto não encontrado.");
    if (!p.avisar || !Array.isArray(p.avisar.eventos) || !p.avisar.eventos.length) return falha("Este projeto não tem aviso pendente. Feche e abra de novo para ver os dados atuais.");
    if (Array.isArray(d.visto)) { const agora = eventosVisiveis(p).map(chaveEv); if (agora.some(k => !d.visto.includes(k)) || d.visto.some(k => !agora.includes(k))) return fora("Os avisos deste projeto mudaram em outra janela."); }
    V.criarContato({ area: "posvenda", clientId: c.id, projeto: p.code, at: off(0), kind: d.kind, text: texto, by: who, team: [who] });
    /* resolve só o que esta pessoa vê: o aviso restrito continua pendente para quem pode vê-lo */
    const restam = p.avisar.eventos.filter(e => !visivel(e));
    p.avisar = restam.length ? { eventos: restam } : null;
    track(p.code, "Avisar o cliente", "avisos pendentes", `contato registrado (${d.kind})`); save();
    return { ok: true };
  }
  const evTxt = e => `${fmtDate(String(e.em).slice(0, 10))}: ${esc(e.texto)}`;
  const evLinhas = ev => ev.map(e => `<div class="small">${evTxt(e)}</div>`).join("");
  const NOTA_AVISO = `O sistema não envia nada ao cliente: fale com ele e registre o contato aqui.`;
  /* cartão das duas Hoje: só os clientes de quem está na tela (mine = filtro "Todos | Meus") */
  function avisosHoje(mine) {
    const l = avisosPendentes().filter(x => mine(x.c.resp));
    return `<div class="card" id="h-avisar" style="margin-bottom:16px"><h2>Avisar o cliente <span class="tag ${l.length ? "alta" : "cold"}">${l.length}</span></h2>
      ${l.map(x => `<div class="row"><div class="t" style="min-width:0;overflow-wrap:anywhere"><a href="cliente.html?id=${x.c.id}">${esc(x.c.nome)}</a> · ${V.L.proj(x.p)}${evLinhas(x.eventos)}<div class="small muted">Relacionamento: ${esc(x.c.resp)}</div></div><button type="button" class="btn sm" data-av="${x.p.code}">Registrar contato</button></div>`).join("") || `<p class="empty">Nenhum cliente para avisar.</p>`}
      <p class="note">${NOTA_AVISO}</p></div>`;
  }
  /* aviso curto no projeto e no cliente, enquanto houver pendência */
  function avisoProjetoHtml(p) {
    const ev = p.arq ? [] : eventosVisiveis(p); if (!ev.length) return "";
    return `<div class="warn" id="p-avisar" style="margin:0 0 12px;overflow-wrap:anywhere"><b>Avisar o cliente.</b>${evLinhas(ev)}<div style="margin-top:6px"><button type="button" class="btn sm" data-av="${p.code}">Registrar contato</button></div><div class="small muted">${NOTA_AVISO}</div></div>`;
  }
  function avisoClienteHtml(c) {
    const l = avisosPendentes().filter(x => x.c.id === c.id); if (!l.length) return "";
    return `<div class="warn" id="c-avisar" style="margin:12px 0;overflow-wrap:anywhere"><b>Avisar o cliente.</b>${l.map(x => `<div style="margin-top:4px">${V.L.proj(x.p)}${evLinhas(x.eventos)}<button type="button" class="btn sm" data-av="${x.p.code}" style="margin-top:4px">Registrar contato</button></div>`).join("")}<div class="small muted">${NOTA_AVISO}</div></div>`;
  }
  /* "Contatos com o cliente" do projeto: o que foi conversado, por quem e quando */
  function contatosProjetoHtml(p) {
    const l = V.db.contatos.filter(i => i.projeto === p.code && i.kind !== K_ENTREGA && V.ativo(i)).sort((a, b) => b.at.localeCompare(a.at) || b.id - a.id);
    return `<div class="card" id="p-contatos"><h2>Contatos com o cliente</h2>${l.map(i => `<div class="checkrow"><div style="flex:1"><div class="small muted">${esc(i.by)} · ${fmtDate(i.at)} · ${esc(i.kind)}</div><div class="notes">${esc(i.text)}</div></div></div>`).join("") || `<p class="empty">Nenhum contato registrado para este projeto ainda.</p>`}</div>`;
  }
  /* janela do contato; guarda os eventos como os mostrou e a regra recusa se outra aba sinalizou algo novo */
  function contatoProjetoForm(p, after) {
    if (!needActor()) return;
    const ev = eventosVisiveis(p), visto = ev.map(chaveEv), o = V.projeto(p.code), c = o && V.client(o.o.clientId);
    modal(`Registrar contato · ${c ? c.nome : ""} · ${p.code}`, `<p class="small"><b>Avisos deste projeto</b></p>${evLinhas(ev)}<p class="note">${NOTA_AVISO} Um contato resolve todos os avisos do projeto.</p>
      <label>Como foi o contato</label><select name="kind">${V.opts(KINDS)}</select>
      <label>O que foi conversado</label><textarea name="text" placeholder="Ex.: avisei que a previsão de entrega mudou"></textarea>`, f => {
      const r = contatoProjeto(p, { kind: f.kind.value, text: f.text.value, visto });
      if (!r.ok) { toast(r.erro); if (!sv(f.text.value)) f.text.focus(); return false; }
      toast("Contato registrado. Os avisos deste projeto foram resolvidos."); after && after();
    }, "Registrar");
  }
  function bindAvisos(root, render) { root.querySelectorAll("[data-av]").forEach(b => b.onclick = () => { const f = V.projeto(b.dataset.av); if (f) contatoProjetoForm(f.p, render); }); }

  /* ---------- telas ---------- */
  const dias = n => `${n} ${n === 1 ? "dia" : "dias"}`;
  const ST = "padding:10px 0;border-bottom:1px solid var(--line)", IND = "margin:4px 0 0 38px";
  function situacao(p, e, i, prox) {
    if (e.ok) return `Feita em ${fmtDate(e.em)}${e.por ? " por " + esc(e.por) : ""}`;
    if (e.na) return `<b>Não se aplica:</b> ${esc(e.na.motivo)} <span class="muted">(${fmtDate(e.na.em)}${e.na.por ? ", " + esc(e.na.por) : ""})</span>`;
    const atraso = e.prazo ? -daysFromToday(e.prazo) : 0;
    return (atraso > 0 ? `<span class="tag alta">Atrasada há ${dias(atraso)}</span> ` : "") + (i === prox ? `<span class="tag media">Próxima</span>` : atraso > 0 ? "" : `<span class="tag cold">Pendente</span>`);
  }
  /* uma linha por atividade; o item de conferência diz "feito por X em DD mmm AAAA" ou "pendente" */
  function ativHtml(p, e, i, filtro) {
    return ativs(e).map((a, j) => a.arq || (filtro && !filtro(a)) ? "" : `<div class="atv" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:3px 0"><input type="checkbox" style="width:auto;flex:none" data-ativ="${i}:${j}" ${a.ok ? "checked" : ""} ${V.parado(p) ? "disabled" : ""} aria-label="${esc(a.nome)}">
      <span style="flex:1 1 9em;min-width:0;overflow-wrap:anywhere">${esc(a.nome)}${a.conf && !filtro ? ` <span class="tag cold">conferência</span>` : ""}</span>${a.conf ? `<span class="small muted">${a.ok ? `feito${a.por ? " por " + esc(a.por) : ""} em ${fmtDate(a.em)}` : "pendente"}</span>` : a.ok ? `<span class="small muted">feita em ${fmtDate(a.em)}${a.por ? " · " + esc(a.por) : ""}</span>` : ""}
      ${V.parado(p) ? "" : `<button type="button" class="btn ghost sm" data-ret="${i}:${j}">Retirar</button>`}</div>`).join("");
  }
  /* grupo "Itens de conferência" da etapa Testes e conferência: o item novo entra aqui como conferência */
  function confHtml(p, e, i) {
    const l = ativs(e).filter(a => !a.arq && a.conf), k = l.filter(a => a.ok).length;
    return `<div id="p-conf" style="${IND}"><div class="small"><b>Itens de conferência</b> <span class="muted">· ${k} de ${l.length} feitos</span></div>
      ${l.length ? ativHtml(p, e, i, a => a.conf) : `<p class="empty" style="margin:4px 0">Nenhum item de conferência. Escreva um item abaixo.</p>`}
      ${V.parado(p) ? "" : `<div class="adds"><input id="nova-at-${i}" maxlength="120" placeholder="Adicionar item de conferência" aria-label="Novo item de conferência da etapa ${esc(e.nome)}"><button type="button" class="btn sec sm" data-addat="${i}">Adicionar</button></div>`}</div>`;
  }
  /* reunião de entrega dentro da etapa "Entrega ao cliente": marcada, realizada (satisfação em texto) e os botões */
  function entregaHtml(p) {
    const l = reunioesEntrega(p), aberta = l.find(m => !realizada(m));
    return `<div id="p-entrega" style="${IND}"><div class="small"><b>Reunião de entrega</b>${l.length ? "" : ` <span class="muted">· ainda não marcada</span>`}</div>
      ${l.map(m => `<div class="mtg-entrega small" style="padding:6px 0;overflow-wrap:anywhere">${realizada(m)
        ? `<b>Reunião de entrega realizada</b> em ${fmtDate(m.at)} · <span class="code">${esc(m.code)}</span><div>Satisfação do cliente: <b>${esc(m.satisfacao)}</b></div><div class="notes">${esc(m.text)}</div>`
        : `<b>Reunião de entrega marcada para ${fmtDateTime(m.at)}</b> <span class="muted">(ainda não realizada)</span> · <span class="code">${esc(m.code)}</span>`}
        <div class="muted">Viktra: ${esc(m.team.join(", ") || "—")} · Cliente: ${esc(m.cliPart || "—")}</div></div>`).join("")}
      ${V.parado(p) ? "" : `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:4px">${aberta ? `<button type="button" class="btn ghost sm" id="ent-re">Reagendar</button><button type="button" class="btn sm" id="ent-real">Registrar reunião realizada</button>` : l.length ? "" : `<button type="button" class="btn sec sm" id="ent-ag">Agendar reunião de entrega</button>`}</div>`}
      <p class="note" style="margin:6px 0 0">A reunião só conta como realizada com as anotações e a satisfação do cliente; então a etapa é marcada como feita. O sistema não envia nada ao cliente.</p></div>`;
  }
  function matHtml(p, e) {
    if (V.parado(p)) return `<div class="small" style="${IND}">Pedido: ${fmtDate(e.pedido)} · Previsão de entrega: ${fmtDate(e.previsao)} · Recebido: ${fmtDate(e.recebido)}</div>`;
    return `<form id="f-mat" class="grid g3" style="${IND};gap:8px">
      <div><label style="margin-top:0">Pedido</label><input type="date" name="pedido" value="${esc(e.pedido || "")}"></div>
      <div><label style="margin-top:0">Previsão de entrega</label><input type="date" name="previsao" value="${esc(e.previsao || "")}"></div>
      <div><label style="margin-top:0">Recebido</label><input type="date" name="recebido" value="${esc(e.recebido || "")}"></div>
      <div><button class="btn sec sm">Salvar materiais</button></div></form>`;
  }
  function etapaHtml(p, e, i, prox) {
    const fechada = etapaFechada(e), resp = e.resp || p.resp, teste = e.nome === V.MACRO[4];
    return `<div class="et" data-i="${i}" style="${ST}">
      <div class="etapa ${fechada ? "ok" : ""}" style="padding:0;border:0"><span class="num">${i + 1}</span><input type="checkbox" data-et="${i}" ${e.ok ? "checked" : ""} ${V.parado(p) ? "disabled" : ""} aria-label="${esc(e.nome)}">
        <span class="n" style="min-width:0">${esc(e.nome)}${e.nome === V.CONTRATO ? ` <span class="small muted">(pós-venda)</span>` : ""}</span></div>
      <div class="small" style="${IND}"><span class="muted">Responsável:</span> ${esc(resp)} · <span class="muted">Prazo:</span> ${e.prazo ? fmtDate(e.prazo) : "sem prazo"}</div>
      <div class="small" style="${IND}">${situacao(p, e, i, prox)}</div>
      ${V.parado(p) ? "" : `<div style="${IND};display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn ghost sm" data-ed="${i}">Editar</button>${e.na ? `<button type="button" class="btn ghost sm" data-nadesf="${i}">Desfazer “Não se aplica”</button>` : i > 0 && !e.ok ? `<button type="button" class="btn ghost sm" data-na="${i}">Não se aplica</button>` : ""}</div>`}
      ${ativs(e).some(a => !a.arq && !(teste && a.conf)) ? `<div style="${IND}">${ativHtml(p, e, i, teste ? a => !a.conf : null)}</div>` : ""}
      ${teste ? confHtml(p, e, i) : V.parado(p) ? "" : `<div class="adds" style="${IND}"><input id="nova-at-${i}" maxlength="120" placeholder="Adicionar atividade a esta etapa" aria-label="Nova atividade da etapa ${esc(e.nome)}"><button type="button" class="btn sec sm" data-addat="${i}">Adicionar</button></div>`}
      ${e.nome === V.MACRO[1] ? matHtml(p, e) : ""}${e.nome === V.MACRO[5] ? entregaHtml(p) : ""}
    </div>`;
  }
  /* resumo do contrato na página do projeto */
  const TAG_CT = { "a preparar": "media", preparado: "cold", enviado: "navy", assinado: "ok" };
  function contratoHtml(p) {
    const c = ciDe(p), st = statusContrato(p), x = (r, v) => v ? ` · ${r} ${fmtDate(v)}` : "";
    return `<div id="p-contrato"><div class="k">Contrato</div><div class="v"><b>Contrato:</b> <span class="tag ${TAG_CT[st]}">${st}</span>
      <div class="small">${c.modelo ? "Modelo: " + esc(c.modelo) : `<span class="muted">sem modelo informado</span>`}${c.link ? ` · <a href="${esc(c.link)}" target="_blank" rel="noopener">Abrir ↗</a>` : ""}</div>
      <div class="small">${[c.preparado && "Preparado em " + fmtDate(c.preparado), c.enviado && "Enviado em " + fmtDate(c.enviado), p.contrato && "Assinado em " + fmtDate(p.contrato)].filter(Boolean).join(" · ") || `<span class="muted">sem datas</span>`}</div>
      ${V.parado(p) ? "" : `<div style="margin-top:6px"><button type="button" class="btn ghost sm" id="ct-dados">Dados do contrato</button></div>`}</div></div>`;
  }
  /* janela "Dados do contrato" (projeto e Hoje do pós-venda); a janela guarda o contrato como o mostrou e a regra recusa se mudou */
  function contratoForm(p, after) {
    if (!needActor()) return;
    const c = ciDe(p), visto = Object.assign({}, c, { contrato: p.contrato || "" }), hoje = off(0);
    const proj = Array.isArray(p.etapas), travada = proj && p.contrato;
    modal(`Dados do contrato · ${proj ? p.code : p.id}`, `<p class="small muted">Situação agora: <b>${statusContrato(p)}</b>. ${proj ? "O envio não libera o agendamento: só a assinatura libera." : "Sem a assinatura o orçamento não vira projeto."}</p>
      <label>Modelo do contrato</label><input name="modelo" maxlength="120" value="${esc(c.modelo)}" placeholder="Ex.: contrato padrão de instalação">
      <label>Link do contrato (opcional)</label><input name="link" inputmode="url" value="${esc(c.link)}" placeholder="https://…">
      <div class="grid g3"><div><label>Preparado em</label><input type="date" name="preparado" max="${hoje}" value="${esc(c.preparado)}"></div>
      <div><label>Enviado em</label><input type="date" name="enviado" max="${hoje}" value="${esc(c.enviado)}"></div>
      ${travada ? `<div><label>Assinado em</label><div style="padding:8px 0">${fmtDate(p.contrato)}</div></div>` : `<div><label>Assinado em (opcional)</label><input type="date" name="assinado" max="${hoje}" value="${esc(p.contrato || "")}"></div>`}</div>
      ${travada ? `<p class="note">A assinatura já está registrada.</p>` : `<p class="note">Preencha a assinatura só se o contrato já foi assinado${proj ? ": o projeto passa a poder ser agendado" : ""}.</p>`}`, f => {
      const r = salvarContrato(p, { modelo: f.modelo.value, link: f.link.value, preparado: f.preparado.value, enviado: f.enviado.value, assinado: f.assinado ? f.assinado.value : undefined, visto });
      if (!r.ok) { toast(r.erro); return false; }
      toast(f.assinado && f.assinado.value ? (proj ? "Contrato assinado registrado. Agora o projeto pode ser agendado." : "Contrato assinado registrado.") : "Dados do contrato salvos."); after && after();
    });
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
    root.querySelectorAll("[data-et]").forEach(cb => {
      const i = +cb.dataset.et, visto = { ok: !!p.etapas[i].ok, na: !!p.etapas[i].na }; /* como a tela mostrou */
      cb.onchange = async () => {
        if (!needActor()) { cb.checked = !cb.checked; return; }
        const marcar = cb.checked, n = marcar ? atividadesAbertas(p, i) : 0;
        if (n) {
          if (!confirm(`Esta etapa tem ${n} atividade(s) em aberto. Marcar como feita mesmo assim?`)) { render(); return; }
          await V.relerDepoisDoAviso();
        }
        V.marcarEtapa(p, i, marcar, visto); render();
      };
    });
    root.querySelectorAll("[data-ativ]").forEach(cb => cb.onchange = () => { const [i, j] = par(cb.dataset.ativ); ver(V.marcarAtividade(p, i, j, cb.checked)); render(); });
    root.querySelectorAll("[data-ret]").forEach(b => b.onclick = () => { const [i, j] = par(b.dataset.ret); if (ver(V.retirarAtividade(p, i, j))) { toast("Atividade retirada. Ela continua no histórico."); render(); } });
    root.querySelectorAll("[data-addat]").forEach(b => {
      const i = +b.dataset.addat, inp = root.querySelector("#nova-at-" + i);
      b.onclick = () => { if (ver(V.addAtividade(p, i, inp.value))) render(); else inp.focus(); };
      inp.onkeydown = ev => { if (ev.key === "Enter") { ev.preventDefault(); b.click(); } };
    });
    root.querySelectorAll("[data-ed]").forEach(b => b.onclick = () => {
      const i = +b.dataset.ed, e = p.etapas[i], visto = { resp: e.resp || p.resp, prazo: e.prazo || "" };
      modal(`Editar etapa · ${e.nome}`, `<label>Responsável</label><select name="resp">${optsPessoa(e.resp || p.resp)}</select>
        <label>Prazo (opcional)</label><input type="date" name="prazo" value="${esc(e.prazo || "")}"><p class="note">Sem prazo, a etapa não fica atrasada.</p>`,
        f => { if (!ver(V.editarEtapa(p, i, { resp: f.resp.value, prazo: f.prazo.value, visto }))) return false; toast("Etapa atualizada."); render(); });
    });
    root.querySelectorAll("[data-na]").forEach(b => b.onclick = () => {
      const i = +b.dataset.na, e = p.etapas[i], visto = { ok: !!e.ok, na: !!e.na };
      modal(`Não se aplica · ${e.nome}`, `<label>Motivo</label><textarea name="motivo" style="min-height:80px" maxlength="200" placeholder="Por que esta etapa não vale para este projeto?"></textarea><p class="note">A etapa conta como fechada. Dá para desfazer depois.</p>`,
        f => { if (!ver(V.naoSeAplica(p, i, f.motivo.value, visto))) return false; toast("Etapa marcada como “Não se aplica”."); render(); }, "Confirmar");
    });
    root.querySelectorAll("[data-nadesf]").forEach(b => b.onclick = () => { if (ver(V.desfazerNaoSeAplica(p, +b.dataset.nadesf))) render(); });
    const ea = root.querySelector("#ent-ag"); if (ea) ea.onclick = () => entregaForm(p, null, render);
    const er = root.querySelector("#ent-re"), el = root.querySelector("#ent-real"), ab = reunioesEntrega(p).find(m => !realizada(m));
    if (er && ab) er.onclick = () => entregaForm(p, ab, render);
    if (el && ab) el.onclick = () => realizarForm(p, ab, render);
    const fm = root.querySelector("#f-mat");
    const em = fm && p.etapas.find(x => x.nome === V.MACRO[1]), vm = em && { pedido: em.pedido || "", previsao: em.previsao || "", recebido: em.recebido || "" };
    if (fm) fm.onsubmit = ev => { ev.preventDefault(); if (ver(V.salvarMateriais(p, { pedido: fm.pedido.value, previsao: fm.previsao.value, recebido: fm.recebido.value, visto: vm }))) { toast("Datas de materiais salvas."); render(); } };
  }

  /* janelas da reunião de entrega; a janela guarda o que mostrou (visto) e a regra recusa se outra aba mudou */
  function entregaForm(p, m, after) {
    if (!needActor()) return;
    modal(`${m ? "Reagendar" : "Agendar"} reunião de entrega · ${p.code}`, `<label>Data e hora</label><input type="datetime-local" name="at" required value="${esc(m ? m.at : off(7) + "T09:00")}">
      ${m ? "" : `<label>Participantes da Viktra</label><div>${V.TEAM.map(t => `<label class="inline"><input type="checkbox" name="team" value="${esc(t)}" ${t === V.actor() ? "checked" : ""}>${esc(t)}</label>`).join("")}</div>
      <label>Participantes do cliente</label><input name="cliPart" maxlength="120" placeholder="Nomes de quem vai estar do lado do cliente">`}
      <p class="note">Avisa a equipe de que o cliente precisa saber da data. O sistema não envia nada: fale com ele e registre o contato.</p>`, f => {
      const r = m ? reagendarEntrega(p, m.id, { at: f.at.value, visto: { at: m.at } }) : agendarEntrega(p, { at: f.at.value, team: [...f.querySelectorAll("[name=team]:checked")].map(x => x.value), cliPart: f.cliPart.value });
      if (!r.ok) { toast(r.erro); return false; }
      toast(m ? "Reunião de entrega reagendada." : "Reunião de entrega marcada."); after && after();
    }, m ? "Reagendar" : "Agendar");
  }
  function realizarForm(p, m, after) {
    if (!needActor()) return;
    const visto = { notes: m.text || "", satisfacao: m.satisfacao || "" };
    modal(`Reunião de entrega realizada · ${p.code}`, `<p class="small">Marcada para ${fmtDateTime(m.at)} · Viktra: ${esc(m.team.join(", ") || "—")}</p>
      <label>Anotações da reunião</label><textarea name="notes" style="min-height:120px" maxlength="2000" placeholder="O que foi conferido e combinado com o cliente">${esc(m.text || "")}</textarea>
      <label>Satisfação do cliente</label><select name="satisfacao">${V.opts(SATISFACAO, "", "— escolha —")}</select>
      <p class="note">Conta como realizada só com as anotações e a satisfação. Ao registrar, a etapa “Entrega ao cliente” é marcada como feita.</p>`, f => {
      const r = realizarEntrega(p, m.id, { notes: f.notes.value, satisfacao: f.satisfacao.value, visto });
      if (!r.ok) { toast(r.erro); return false; }
      toast("Reunião de entrega registrada."); after && after();
    }, "Registrar");
  }

  /* botão "Modelos de conferência" da lista de projetos: escolher o tipo e editar os itens, um por linha */
  function modelosForm() {
    V.load(); const tipos = Object.entries(V.SETORES).flatMap(([s, l]) => l.map(t => [t, `${s} · ${t}`]));
    const bg = modal("Modelos de conferência", `<p class="small">Estes itens entram na etapa “Testes e conferência” dos projetos <b>novos</b> do tipo escolhido. Os projetos que já existem não mudam. A lista é provisória: a engenharia vai confirmar.</p>
      <label>Tipo de serviço</label><select name="tipo">${V.opts(tipos, tipos[0][0])}</select>
      <label>Itens (um por linha)</label><textarea name="itens" style="min-height:150px"></textarea>`, f => {
      const r = salvarModeloConferencia(f.tipo.value, f.itens.value.split("\n").map(x => x.trim()).filter(Boolean), visto);
      if (!r.ok) { toast(r.erro); return false; }
      toast(`Modelo de ${f.tipo.value} salvo. Vale para os projetos novos.`);
    });
    const f = bg.querySelector("form"); let visto = []; /* a lista como a janela a mostrou */
    const fill = () => { visto = (V.db.modelosConferencia[f.tipo.value] || []).slice(); f.itens.value = visto.join("\n"); };
    f.tipo.onchange = fill; fill();
  }

  Object.assign(V, { editarEtapa, salvarMateriais, addAtividade, marcarAtividade, retirarAtividade, atividadesAbertas, naoSeAplica, desfazerNaoSeAplica, salvarModeloConferencia, salvarContrato, agendarEntrega, reagendarEntrega, realizarEntrega, pendenciasProjeto, concluirProjeto, SATISFACAO, avisosPendentes, contatoProjeto, avisosHoje, avisoProjetoHtml, avisoClienteHtml, contatosProjetoHtml, contatoProjetoForm, bindAvisos, statusContrato, contratoHtml, contratoForm, etapasHtml, bindEtapas, modelosForm });
})();
