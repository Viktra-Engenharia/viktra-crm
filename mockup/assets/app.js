/* Viktra CRM – protótipo. Dados fictícios guardados no navegador (localStorage).
   Nada aqui é código de produção: serve para mostrar telas e colher opiniões.
   Linguagem: ver GLOSSARIO.md. Lead → Prospect → Cliente: o lead SOME quando vira prospect;
   Prospect→Cliente e Empreendimento→Obra são o mesmo cadastro com dois códigos;
   o Orçamento (valor + link do arquivo no Drive) GERA um Projeto quando é ganho. */
(function () {
  "use strict";
  /* tema: escolha salva no navegador; sem escolha, segue o sistema operacional */
  const THEME_KEY = "viktra-crm-tema";
  function theme() { return localStorage.getItem(THEME_KEY) || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"); }
  function applyTheme(t) { document.documentElement.dataset.theme = t; }
  applyTheme(theme());

  const KEY = "viktra-crm-prototipo-v12";
  const TEAM = ["João", "Andrey", "Ricardo", "Jessica", "Vitor"];
  const STAGES = ["Novo", "Aguardando informações", "Aguardando orçamento", "Aguardando envio", "Em negociação"];
  const NEG = "Em negociação"; /* única etapa com temperatura; entrar nela marca o orçamento como enviado */
  const SITUACOES = ["Aguardando agendamento", "Agendada", "Em andamento", "Concluída"];
  const PRIORIDADES = ["Alta", "Média", "Baixa"];
  const FORMAS = ["Pix", "Boleto", "Cartão de crédito", "Cartão de débito", "Transferência", "Dinheiro", "Cheque", "Financiamento"];
  const PERDAS = ["Preço", "Escolheu concorrente", "Desistiu do serviço", "Sem retorno do cliente", "Sem viabilidade técnica", "Financiamento negado", "Outro"];
  const SETORES = {
    "Energia Solar": ["Fotovoltaico residencial", "Fotovoltaico comercial", "Fotovoltaico rural", "Armazenamento de energia"],
    "Climatização": ["Boiler", "Aquecedor solar"],
    "Piscina": ["Aquecimento de piscina", "Automação"],
    "Elétrica": ["Adequação", "Padrão de entrada", "Manutenção", "Carregador veicular"],
  };
  /* Todo projeto tem o contrato (feito pelo pós-venda) e as mesmas seis etapas, em qualquer serviço.
     As atividades de cada serviço entram DENTRO da etapa; os itens de conferência vêm de um modelo por tipo
     (DB.modelosConferencia). Tudo provisório: a engenharia confirma depois. */
  const CONTRATO = "Assinatura do contrato";
  const MACRO = ["Levantamento técnico", "Compra e recebimento de materiais", "Execução de infraestrutura", "Instalação e acabamento", "Testes e conferência", "Entrega ao cliente"];
  const ATIV_SETOR = {
    "Energia Solar": { "Levantamento técnico": ["Visita no local", "Projeto elétrico", "Homologação na concessionária"], "Testes e conferência": ["Vistoria da concessionária", "Ativação do sistema"] },
    "Climatização": { "Instalação e acabamento": ["Instalação hidráulica", "Instalação elétrica"] },
    "Piscina": { "Levantamento técnico": ["Dimensionamento"] },
    "Elétrica": { "Levantamento técnico": ["Projeto / ART"] },
  };
  const CONF_PADRAO = {
    "Fotovoltaico residencial": ["Módulos fixados e sem danos", "Cabos e conexões CC conferidos", "Inversor ligado e no Wi-Fi", "Aterramento medido", "Cliente orientado sobre o aplicativo"],
    "Fotovoltaico comercial": ["Módulos e estrutura fixados", "Conexões CC conferidas", "Inversor e proteções testados", "Aterramento e SPDA conferidos", "Monitoramento funcionando"],
    "Fotovoltaico rural": ["Estrutura firme no solo ou no telhado", "Cabos protegidos do tempo", "Inversor e proteções testados", "Aterramento medido", "Monitoramento funcionando"],
    "Armazenamento de energia": ["Baterias fixadas e ventiladas", "Cabos e proteções conferidos", "Inversor híbrido configurado", "Teste de queda de energia feito", "Cliente orientado sobre o uso"],
    "Boiler": ["Reservatório sem vazamentos", "Válvula de segurança testada", "Aquecimento na temperatura certa", "Isolamento térmico conferido"],
    "Aquecedor solar": ["Placas fixadas e sem vazamentos", "Circulação de água testada", "Isolamento das tubulações conferido", "Reservatório e válvulas testados", "Cliente orientado sobre o uso"],
    "Aquecimento de piscina": ["Trocador de calor sem vazamentos", "Circulação de água testada", "Temperatura combinada alcançada", "Comandos e proteções conferidos"],
    "Automação": ["Comandos respondem pelo aplicativo", "Bomba e filtro ligam e desligam", "Iluminação e acionamentos testados", "Cliente orientado sobre o uso"],
    "Adequação": ["Quadro identificado e organizado", "Disjuntores e DRs testados", "Aterramento medido", "Circuitos sem aquecimento", "Documentos da adequação separados"],
    "Padrão de entrada": ["Caixa e poste firmes", "Aterramento medido", "Disjuntor geral conferido", "Padrão aceito pela concessionária"],
    "Manutenção": ["Defeito corrigido e testado", "Conexões reapertadas", "Quadro limpo e identificado", "Cliente avisado do que foi feito"],
    "Carregador veicular": ["Circuito dedicado conferido", "Proteções e DR testados", "Carga de teste no veículo", "Aterramento medido", "Cliente orientado sobre o uso"],
  };
  const modelosPadrao = () => Object.fromEntries(Object.entries(CONF_PADRAO).map(([t, l]) => [t, l.slice()]));
  /* etapas de um projeto novo: contrato + as seis. modelos = modelo de conferência a usar (padrão: o do banco); resp = responsável de cada etapa */
  function novasEtapas(setor, tipo, modelos, resp) {
    const mod = modelos || (DB && DB.modelosConferencia) || {}, at = ATIV_SETOR[setor] || {};
    const A = (nome, ex) => Object.assign({ nome, ok: false, em: null, por: null }, ex);
    return [CONTRATO, ...MACRO].map(nome => {
      const e = { nome, ok: false, em: null, por: null, resp: resp || null, prazo: null, ativ: (at[nome] || []).map(n => A(n)) };
      if (nome === MACRO[1]) Object.assign(e, { pedido: null, previsao: null, recebido: null });
      if (nome === MACRO[4]) (mod[tipo] || []).forEach(n => e.ativ.push(A(n, { conf: true })));
      return e;
    });
  }
  const ORIGENS = ["Indicação", "Base de clientes", "Instalação", "Evento", "Instagram", "Site"];
  /* contato = toda conversa com o prospect ou cliente. CONTATO_KINDS são os tipos do formulário; a "Reunião de entrega" só nasce no projeto.
     MEETING_KINDS são os encontros: podem ficar agendados e sem anotações. Os demais tipos exigem o que foi conversado e data até hoje. */
  const CONTATO_KINDS = ["Ligação", "WhatsApp", "E-mail", "Reunião", "Visita técnica", "Apresentação de orçamento", "Pós-venda", "Outro"];
  const MEETING_KINDS = ["Reunião", "Visita técnica", "Apresentação de orçamento", "Pós-venda", "Reunião de entrega"];
  const ehReuniao = x => MEETING_KINDS.includes(x.kind);
  const TIPOS_OBRA = ["Residencial", "Comercial", "Rural", "Industrial"];
  const TELHADOS = ["Cerâmica", "Fibrocimento", "Metálico", "Laje", "Solo", "Não se aplica"];
  const AREAS = {
    comercial: { label: "Comercial", home: "index.html", nav: [["index.html", "Painel"], ["hoje.html", "Hoje"], ["orcamentos.html", "Orçamentos"], ["leads.html", "Leads"], ["prospects.html", "Prospects"], ["empreendimentos.html", "Empreendimentos"], ["metas.html", "Metas"]] },
    posvenda: { label: "Pós-venda", home: "pv-painel.html", nav: [["pv-painel.html", "Painel"], ["pv-hoje.html", "Hoje"], ["clientes.html", "Clientes"], ["projetos.html", "Projetos"], ["obras.html", "Obras"], ["fluxo.html", "Fluxo dos projetos", "dir"]] }, /* "dir": item só da Diretoria */
  };
  const AREA_OF = {};
  Object.entries(AREAS).forEach(([k, a]) => a.nav.forEach(([h]) => { AREA_OF[h] = k; }));

  /* ---------- datas (semana de segunda a domingo, horário local) ---------- */
  const DAY = 86400000;
  function today() { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }
  function iso(d) { const z = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; }
  function addDays(n, base) { const d = new Date(base || today()); d.setDate(d.getDate() + n); return d; }
  function off(n) { return iso(addDays(n)); }
  function now() { const d = new Date(); return iso(d) + "T" + d.toTimeString().slice(0, 5); }
  function parse(s) { if (!s) return null; const [y, m, d] = s.slice(0, 10).split("-").map(Number); const r = new Date(y, m - 1, d); if (s.length > 10) { const [hh, mm] = s.slice(11, 16).split(":").map(Number); r.setHours(hh, mm); } return r; }
  function daysFromToday(s) { const d = parse(s); d.setHours(0, 0, 0, 0); return Math.round((d - today()) / DAY); }
  function startOfWeek(d) { const r = new Date(d); r.setHours(0, 0, 0, 0); const wd = (r.getDay() + 6) % 7; r.setDate(r.getDate() - wd); return r; }
  function periodRange(kind, shift) {
    const t = today(); let a, b;
    if (kind === "semana") { a = startOfWeek(t); a.setDate(a.getDate() + 7 * shift); b = addDays(7, a); }
    else if (kind === "mes") { a = new Date(t.getFullYear(), t.getMonth() + shift, 1); b = new Date(a.getFullYear(), a.getMonth() + 1, 1); }
    else { a = new Date(t.getFullYear() + shift, 0, 1); b = new Date(a.getFullYear() + 1, 0, 1); }
    return [a, b];
  }
  function inRange(s, [a, b]) { if (!s) return false; const d = parse(s); return d >= a && d < b; }
  const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  function fmtDate(s) { if (!s) return "—"; const d = parse(s); return `${String(d.getDate()).padStart(2, "0")} ${MES[d.getMonth()]} ${d.getFullYear()}`; }
  function fmtDateTime(s) { if (!s) return "—"; const d = parse(s); return fmtDate(s) + (s.length > 10 ? ` · ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` : ""); }
  function rel(s) {
    const n = daysFromToday(s);
    if (n === 0) return "hoje"; if (n === -1) return "ontem"; if (n === 1) return "amanhã";
    return n < 0 ? `há ${-n} dias` : `em ${n} dias`;
  }
  /* centavos só aparecem quando existem: 28.500 → R$ 28.500; 28.500,50 → R$ 28.500,50 */
  function money(v) { return cents(v) % 100 ? money2(v) : (v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }); }
  function money2(v) { return (v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  /* dinheiro sempre em centavos inteiros: nunca comparar decimais */
  function cents(v) { return Math.round(Number(v) * 100); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
  function digits(s) { return String(s || "").replace(/\D/g, ""); }
  function fold(s) { return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); }
  function qs(name) { return new URLSearchParams(location.search).get(name); }
  function opts(list, sel, blank) { return (blank != null ? `<option value="">${esc(blank)}</option>` : "") + list.map(x => { const [v, l] = Array.isArray(x) ? x : [x, x]; return `<option value="${esc(v)}" ${String(v) === String(sel == null ? "" : sel) ? "selected" : ""}>${esc(l)}</option>`; }).join(""); }
  /* select de pessoa: só as ativas; se a atual está desativada, ela aparece escolhida como "Nome (desativada)".
     extra = opções fixas antes das pessoas (ex.: [["empresa", "Empresa"]]) */
  function optsPessoa(atual, blank, extra) {
    const fixas = extra || [], lista = fixas.concat(TEAM.map(n => [n, n]));
    if (atual && !TEAM.includes(atual) && !fixas.some(x => x[0] === atual)) lista.push([atual, atual + " (desativada)"]);
    return opts(lista, atual, blank);
  }
  const MSG_PESSOA = "O responsável precisa ser uma pessoa ativa da equipe. Escolha outra pessoa em Responsável.";
  const MSG_OUTRA_ABA = "Este registro foi alterado em outra aba. Abra de novo.";

  /* ---------- dados de exemplo (todos inventados) ---------- */
  function seed() {
    const md = -Math.min(2, today().getDate() - 1); /* um dia dentro do mês corrente, para as metas */
    const C = (id, nome, pessoa, tel, cidade, psp, cli, resp, origem, desde, extra) => Object.assign({ id, nome, pessoa, tel, email: "", doc: "", end: "", cidade, psp, cli, resp, origem, desde: off(desde), nota: "", arq: null }, extra || {});
    const clients = [
      C(1, "Maria Exemplo da Silva", "PF", "(16) 99100-0001", "São Carlos", "PSP-090", "CLI-058", "João", "Indicação", -400, { email: "maria@example.com", end: "Rua Exemplo, 100 – Jardim Exemplo" }),
      C(2, "Condomínio Exemplo Jardim", "PJ", "(16) 3300-0002", "São Carlos", "PSP-071", "CLI-041", "Andrey", "Base de clientes", -500, { email: "sindico@example.com" }),
      C(3, "Padaria Exemplo Ltda", "PJ", "(16) 99100-0003", "Ibaté", "PSP-104", "CLI-063", "Jessica", "Instagram", -120),
      C(4, "Carlos Exemplo Souza", "PF", "(16) 99100-0004", "São Carlos", "PSP-142", null, "João", "Indicação", -30, { nota: "Indicado pela Maria Exemplo da Silva." }),
      C(5, "Clínica Exemplo Saúde", "PJ", "(16) 3300-0005", "Araraquara", "PSP-150", null, "Andrey", "Site", -21),
      C(6, "Fazenda Exemplo Bela Vista", "PJ", "(16) 99100-0006", "Descalvado", "PSP-131", null, "Jessica", "Evento", -80),
      C(7, "Ana Exemplo Ribeiro", "PF", "(16) 99100-0007", "São Carlos", "PSP-066", "CLI-047", "Jessica", "Indicação", -300),
      C(8, "Academia Exemplo Fit", "PJ", "(16) 99100-0008", "São Carlos", "PSP-155", null, "João", "Instagram", -12, { lead: "LEAD-022", leadDesde: off(-19) }),
      C(9, "Roberto Exemplo Lima", "PF", "(16) 99100-0009", "Ribeirão Bonito", "PSP-052", "CLI-033", "Andrey", "Instalação", -700),
      C(10, "Hotel Exemplo Plaza", "PJ", "(16) 3300-0010", "São Carlos", "PSP-120", null, "Andrey", "Base de clientes", -95),
      C(11, "Paula Exemplo Mendes", "PF", "(16) 99100-0001", "São Carlos", "PSP-158", null, "Jessica", "Indicação", -5, { nota: "Mesmo telefone de Maria Exemplo da Silva (filha).", lead: "LEAD-024", leadDesde: off(-9) }),
      C(12, "Indústria Exemplo Metal", "PJ", "(16) 3300-0012", "São Carlos", "PSP-081", "CLI-052", "João", "Evento", -260),
      C(13, "Construtora Exemplo Verde", "PJ", "(16) 3300-0013", "Ibaté", "PSP-159", null, "João", "Evento", -18),
      C(14, "Mercado Exemplo Bom Preço", "PJ", "(16) 3300-0014", "São Carlos", "PSP-145", null, "Andrey", "Instagram", -70, { lead: "LEAD-019", leadDesde: off(-78) }),
      C(15, "Luiz Exemplo Prado", "PF", "(16) 99100-0015", "Ibaté", "PSP-137", null, "Jessica", "Indicação", -90),
    ];
    let o = 200;
    const D = (clientId, local, titulo, setor, tipo, stage, temp, prio, valor, extra) => {
      const c = clients.find(x => x.id === clientId); const ex = extra || {};
      /* ex.v = propostas enviadas (só o valor da última conta); quem tem proposta tem o link do arquivo no Drive (exemplo) */
      const v = ex.v || []; delete ex.v; const id = "ORC-" + (++o);
      return Object.assign({ id, clientId, local, titulo, setor, tipo, stage, status: "aberta", temp, prio, valor: v.length ? v[v.length - 1][0] : valor, link: v.length ? `https://drive.google.com/drive/folders/exemplo-${id.toLowerCase()}` : "", criado: off(-20), resp: c.resp, origem: c.origem, arq: null }, ex);
    };
    /* plano de pagamento de exemplo: parcelas numeradas por vencimento; baixas = pagamentos recebidos */
    const PA = (forma, valor, venc, baixas) => ({ forma, valor, venc, baixas: baixas || [] });
    const BX = (id, em, valor, forma, por) => ({ id, em, valor, forma, por, estorno: null });
    const SERIE = (forma, valor, k, ini) => Array.from({ length: k }, (_, i) => PA(forma, valor, addMeses(ini, i)));
    const PLANO = ps => ps.sort((a, b) => a.venc.localeCompare(b.venc)).map((p, i) => Object.assign({ n: i + 1 }, p));
    const deals = [
      D(4, "EMP-038", "Solar 6 kWp residência", "Energia Solar", "Fotovoltaico residencial", "Em negociação", "Quente", "Média", 0, { criado: off(-26), orcEnviado: off(-9), v: [[28500, -9, "6 kWp · 11 módulos 550 W + inversor 5 kW · instalação inclusa"]], checklist: [{ nome: "Conta de luz recebida (exemplo)", ok: true, em: off(-12), por: "João", modelo: false }, { nome: "Fotos do telhado (exemplo)", ok: false, em: null, por: null, modelo: false }] }),
      D(4, "EMP-038", "Boiler 300 L", "Climatização", "Boiler", "Aguardando informações", "", "Baixa", 9800, { criado: off(-22) }),
      D(5, "EMP-039", "Solar 15 kWp clínica", "Energia Solar", "Fotovoltaico comercial", "Em negociação", "Quente", "Alta", 0, { criado: off(-19), orcEnviado: off(-6), v: [[64000, -10, "15 kWp · pagamento à vista"], [61000, -6, "15 kWp · revisada: financiamento em 60x e 5% de desconto"]] }),
      D(6, "EMP-040", "Solar rural 30 kWp", "Energia Solar", "Fotovoltaico rural", "Aguardando orçamento", "", "Média", 112000, { criado: off(-65) }),
      D(8, "EMP-041", "Aquecimento piscina academia", "Piscina", "Aquecimento de piscina", "Novo", "", "Baixa", 0, { criado: off(-6) }),
      D(10, "EMP-042", "Solar hotel + boiler", "Energia Solar", "Fotovoltaico comercial", "Em negociação", "Morno", "Alta", 0, { criado: off(-90), orcEnviado: off(-12), v: [[145000, -12, "Solar 30 kWp + boiler 1.000 L"]] }),
      D(11, null, "Solar 4 kWp", "Energia Solar", "Fotovoltaico residencial", "Novo", "", "Baixa", 0, { criado: off(-5) }),
      D(1, "EMP-031", "Ampliação solar +3 kWp", "Energia Solar", "Fotovoltaico residencial", "Em negociação", "Quente", "Média", 0, { criado: off(-20), orcEnviado: off(-15), v: [[14200, -15, "+3 kWp · 6 módulos 550 W, mesmo inversor"]] }),
      D(12, "EMP-043", "Padrão de entrada novo galpão", "Elétrica", "Padrão de entrada", "Aguardando envio", "", "Alta", 0, { criado: off(-45), v: [[38000, -1, "Padrão de entrada trifásico para o galpão novo"]] }),
      D(7, "EMP-044", "Aquecedor solar casa de praia", "Climatização", "Aquecedor solar", "Aguardando informações", "", "Baixa", 7600, { criado: off(-130) }),
      D(9, "EMP-019", "Manutenção elétrica sítio", "Elétrica", "Manutenção", "Em negociação", "Frio", "Baixa", 0, { criado: off(-140), orcEnviado: off(-3), v: [[3200, -3, "Revisão do quadro e troca de disjuntores"]] }),
      D(6, "EMP-040", "Bomba solar irrigação", "Energia Solar", "Fotovoltaico rural", "Aguardando informações", "", "Média", 0, { status: "congelada", retomar: off(9), motivo: "Retomar após a colheita" }),
      D(10, "EMP-042", "Retrofit iluminação", "Elétrica", "Adequação", "Novo", "", "Baixa", 0, { status: "congelada", retomar: off(4), motivo: "Retomar em dezembro" }),
      D(3, "EMP-035", "Solar 10 kWp padaria", "Energia Solar", "Fotovoltaico comercial", "Em negociação", "Quente", "Média", 0, { status: "ganha", fechado: off(-12), projeto: "OBR-110-PRO-02", v: [[47000, -18, "10 kWp · 18 módulos 550 W"]],
        parcelas: PLANO([PA("Pix", 17000, off(-10), [BX(1, off(-10), 17000, "Pix", "Jessica")]), ...SERIE("Boleto", 10000, 3, off(20)).map((p, i) => i ? p : Object.assign(p, { cobrada: { em: off(-1), por: "Jessica", link: "https://exemplo.com/cobranca/orc-214-p2" } }))]) }),
      D(2, "EMP-028", "Solar área comum", "Energia Solar", "Fotovoltaico comercial", "Em negociação", "Quente", "Alta", 0, { status: "ganha", fechado: off(-40), projeto: "OBR-098-PRO-02", v: [[92000, -55, "20 kWp"], [88000, -45, "20 kWp · revisada depois da assembleia"]],
        parcelas: PLANO([PA("Pix", 28000, off(-38), [BX(1, off(-38), 28000, "Pix", "Andrey")]), ...SERIE("Boleto", 10000, 6, off(-8)).map((p, i) => i ? p : Object.assign(p, { baixas: [BX(2, off(-7), 4000, "Pix", "Andrey")] }))]) }),
      D(9, "EMP-012", "Boiler 500 L", "Climatização", "Boiler", "Em negociação", "Morno", "Baixa", 0, { status: "perdida", fechado: off(-25), motivo: "Escolheu concorrente", motivoTxt: "Já instalou com outra empresa.", v: [[12000, -35, "Boiler 500 L + instalação"]] }),
      D(7, "EMP-024", "Solar 5 kWp", "Energia Solar", "Fotovoltaico residencial", "Em negociação", "Quente", "Média", 0, { status: "ganha", fechado: off(-70), projeto: "OBR-087-PRO-01", v: [[24000, -75, "5 kWp"]],
        parcelas: PLANO([PA("Cartão de crédito", 24000, off(-68), [BX(1, off(-68), 24000, "Cartão de crédito", "Jessica")])]) }),
      D(5, "EMP-039", "Elétrica consultórios", "Elétrica", "Adequação", "Em negociação", "Frio", "Baixa", 0, { status: "perdida", fechado: off(-50), motivo: "Preço", motivoTxt: "Achou caro. Pediu para falar de novo no ano que vem.", retomar: off(40), v: [[8000, -55, "Adequação dos quadros dos consultórios"]] }),
      D(2, "EMP-028", "Carregadores veiculares na garagem", "Elétrica", "Carregador veicular", "Em negociação", "Morno", "Média", 0, { criado: off(-105), orcEnviado: off(-4), v: [[42000, -4, "6 carregadores 7 kW + infraestrutura"]] }),
      D(13, "EMP-045", "Solar nas 60 casas do loteamento", "Energia Solar", "Fotovoltaico residencial", "Aguardando orçamento", "", "Alta", 380000, { criado: off(-16) }),
      D(1, "EMP-031", "Carregador veicular na garagem", "Elétrica", "Carregador veicular", "Em negociação", "Quente", "Média", 0, { status: "ganha", fechado: off(md), projeto: "OBR-103-PRO-03", v: [[9500, md - 6, "Carregador 7 kW + circuito dedicado"]],
        parcelas: PLANO([PA("Pix", 9500, off(7))]) }),
      D(2, "EMP-028", "Iluminação LED da área comum", "Elétrica", "Adequação", "Em negociação", "Morno", "Baixa", 0, { status: "ganha", fechado: off(md), projeto: "OBR-098-PRO-03", v: [[18000, md - 8, "Troca de 120 luminárias por LED"]] }),
      /* prospects com TODOS os orçamentos perdidos: aparecem em Leads → Perdidos */
      D(14, null, "Solar 12 kWp mercado", "Energia Solar", "Fotovoltaico comercial", "Em negociação", "Morno", "Média", 0, { status: "perdida", fechado: off(-15), motivo: "Financiamento negado", motivoTxt: "Banco recusou o crédito. Tentar de novo com outra linha.", retomar: off(20), v: [[54000, -30, "12 kWp · financiamento 48x"]] }),
      D(15, null, "Boiler 200 L", "Climatização", "Boiler", "Em negociação", "Frio", "Baixa", 0, { status: "perdida", fechado: off(-35), motivo: "Escolheu concorrente", motivoTxt: "Fechou com outra empresa.", v: [[6900, -45, "Boiler 200 L + instalação"]] }),
    ];
    /* estratégia de fechamento só em dois */
    const ESTRAT = { "ORC-201": "Cliente aprovou a solução técnica e espera condição de pagamento", "ORC-203": "Sócio decide com o contador: oferecer 60x e mostrar a economia mensal na conta de luz (exemplo)" };
    deals.forEach(d => { if (ESTRAT[d.id]) d.estrategia = ESTRAT[d.id]; });
    /* leads: contatos ainda não qualificados. Quando viram prospect, saem desta lista. */
    const LD = (n, nome, pessoa, tel, cidade, origem, interesse, resp, prox, criado, nota, contatos) => ({ id: "LEAD-0" + n, nome, pessoa, tel, email: "", cidade, origem, interesse, resp, prox: prox == null ? null : off(prox), criado: off(criado), nota, arq: null,
      contatos: (contatos || []).map(([at, kind, text]) => ({ at: off(at), kind, text, by: resp })) });
    const leads = [
      LD(26, "Fernanda Exemplo Costa", "PF", "(16) 99100-0026", "São Carlos", "Instagram", "Energia Solar", "Jessica", -1, -6, "Comentou no post pedindo preço de solar.", [[-4, "WhatsApp", "Pediu valor. Pedi a conta de luz para dimensionar."]]),
      LD(27, "Oficina Exemplo Motor", "PJ", "(16) 3300-0027", "Ibaté", "Evento", "Elétrica", "João", 0, -3, "Conheceu a Viktra na feira. Quer carregador para os carros dos clientes."),
      LD(28, "Rafael Exemplo Nunes", "PF", "(16) 99100-0028", "São Carlos", "Site", "Piscina", "Andrey", null, -1, "Formulário do site: aquecimento de piscina."),
      LD(29, "Escola Exemplo Saber", "PJ", "(16) 3300-0029", "Araraquara", "Indicação", "Energia Solar", "Andrey", 5, -10, "Indicação do Hotel Exemplo Plaza.", [[-8, "Ligação", "Falou com a diretora. Ela vai levar ao conselho da escola."]]),
      LD(30, "Beatriz Exemplo Alves", "PF", "(16) 99100-0030", "São Carlos", "Instagram", "Climatização", "Jessica", -3, -12, "Quer saber de boiler para casa nova."),
      LD(31, "Sítio Exemplo Recanto", "PJ", "(16) 99100-0031", "Descalvado", "Evento", "", "João", 2, -2, "Ainda não sabe o que quer: falou de solar e de bomba."),
    ];
    const modelos = modelosPadrao();
    /* etapas do exemplo: contrato + seis; o progresso segue a situação (sem contrato: nenhuma; Aguardando: contrato; Agendada: +levantamento; Em andamento: 4 primeiras; Concluída: todas) */
    function mkEtapas(setor, tipo, sit, last, resp, semContrato) {
      const list = novasEtapas(setor, tipo, modelos, resp), n = list.length;
      const k = semContrato ? 0 : { "Concluída": n, "Em andamento": 4, "Agendada": 2, "Aguardando agendamento": 1 }[sit];
      list.forEach((e, i) => {
        if (i < k) {
          const dt = last - (k - 1 - i) * 4; Object.assign(e, { ok: true, em: off(dt), por: resp });
          e.ativ.forEach(a => Object.assign(a, { ok: true, em: e.em, por: resp }));
          if (i === 2) Object.assign(e, { pedido: off(dt - 8), previsao: off(dt - 2), recebido: off(dt) });
        } else if (sit === "Em andamento") e.prazo = off([0, 0, 0, 0, 5, 12, 16][i]);
        else if (sit === "Agendada") { if (i === 2) Object.assign(e, { prazo: off(6), pedido: off(-3), previsao: off(4) }); if (i === 3) e.prazo = off(12); }
      });
      return list;
    }
    /* [id EMP, código OBR (ou null), cliente, endereço, cidade, tipo, cadastro, {dados técnicos dos projetos}, projetos] */
    const locaisDef = [
      ["EMP-031", "OBR-103", 1, "Rua Exemplo, 100 – Jardim Exemplo", "São Carlos", "Residencial", -400, { padrao: "Bifásico 63 A", telhado: "Cerâmica", contato: "A própria cliente" },
        [["Energia Solar", "Fotovoltaico residencial", "Concluída", -2, { valor: 26000, resp: "João" }], ["Climatização", "Boiler", "Em andamento", -14, { valor: 9800, resp: "Andrey", atraso: 3 }], ["Elétrica", "Carregador veicular", "Aguardando agendamento", md, { valor: 9500, resp: "João", orc: "ORC-221", semContrato: true }]]],
      ["EMP-028", "OBR-098", 2, "Av. Exemplo, 2000 – Área comum", "São Carlos", "Comercial", -500, { padrao: "Trifásico 100 A", telhado: "Laje", contato: "Síndico – via portaria" },
        [["Piscina", "Aquecimento de piscina", "Concluída", -5, { valor: 31000, resp: "Jessica" }], ["Energia Solar", "Fotovoltaico comercial", "Agendada", -30, { valor: 88000, resp: "Andrey", orc: "ORC-215", agendado: off(3) }], ["Elétrica", "Adequação", "Aguardando agendamento", md, { valor: 18000, resp: "Andrey", orc: "ORC-222" }]]],
      ["EMP-035", "OBR-110", 3, "Rua da Padaria Exemplo, 45", "Ibaté", "Comercial", -120, { padrao: "Trifásico 63 A", telhado: "Fibrocimento", contato: "Dono da padaria" },
        [["Elétrica", "Adequação", "Concluída", -1, { valor: 6500, resp: "Jessica" }], ["Energia Solar", "Fotovoltaico comercial", "Aguardando agendamento", -11, { valor: 47000, resp: "Jessica", orc: "ORC-214" }]]],
      ["EMP-024", "OBR-087", 7, "Rua Exemplo das Flores, 12", "São Carlos", "Residencial", -300, { padrao: "Bifásico 50 A", telhado: "Cerâmica", contato: "A própria cliente" },
        [["Energia Solar", "Fotovoltaico residencial", "Concluída", -18, { valor: 24000, resp: "Jessica", orc: "ORC-217" }], ["Climatização", "Boiler", "Concluída", -24, { valor: 8200, resp: "Andrey" }]]],
      ["EMP-019", "OBR-075", 9, "Estrada Exemplo, km 4 – Sítio", "Ribeirão Bonito", "Rural", -650, { padrao: "Trifásico 63 A", telhado: "Solo", contato: "Caseiro do sítio" },
        [["Energia Solar", "Fotovoltaico rural", "Concluída", -33, { valor: 52000, resp: "Andrey" }], ["Elétrica", "Padrão de entrada", "Concluída", -47, { valor: 7400, resp: "João" }]]],
      ["EMP-015", "OBR-061", 12, "Rua Industrial Exemplo, 900 – Galpão 1", "São Carlos", "Industrial", -260, { padrao: "Trifásico 225 A", telhado: "Metálico", contato: "Engenheiro da planta" },
        [["Energia Solar", "Fotovoltaico comercial", "Concluída", -9, { valor: 135000, resp: "João" }], ["Elétrica", "Adequação", "Concluída", -6, { valor: 18000, resp: "João" }], ["Energia Solar", "Fotovoltaico comercial", "Concluída", -60, { valor: 96000, resp: "Andrey" }]]],
      ["EMP-012", "OBR-052", 9, "Rua Exemplo, 77", "Ribeirão Bonito", "Residencial", -700, { padrao: "Bifásico 63 A", telhado: "Cerâmica", contato: "O próprio cliente" },
        [["Piscina", "Aquecimento de piscina", "Concluída", -90, { valor: 22000, resp: "Jessica" }], ["Energia Solar", "Fotovoltaico residencial", "Concluída", -120, { valor: 27000, resp: "Andrey" }]]],
      ["EMP-008", "OBR-040", 2, "Av. Exemplo, 2000 – Bloco B", "São Carlos", "Residencial", -480, { padrao: "Trifásico 100 A", telhado: "Laje", contato: "Síndico – via portaria" },
        [["Energia Solar", "Fotovoltaico comercial", "Concluída", -160, { valor: 61000, resp: "Andrey" }], ["Climatização", "Boiler", "Aguardando agendamento", -150, { valor: 14000, resp: "Andrey", arq: { em: off(-150), por: "Andrey", mot: "Cancelado pelo cliente" } }]]],
      ["EMP-037", "OBR-112", 12, "Rua Industrial Exemplo, 950 – Galpão 2", "São Carlos", "Industrial", -90, { padrao: "Trifásico 300 A", telhado: "Metálico", contato: "Engenheiro da planta" },
        [["Elétrica", "Padrão de entrada", "Em andamento", -3, { valor: 21000, resp: "João" }], ["Energia Solar", "Fotovoltaico comercial", "Agendada", -5, { valor: 74000, resp: "João", agendado: off(6) }]]],
      /* empreendimentos que ainda não viraram obra */
      ["EMP-038", null, 4, "Rua Exemplo dos Ipês, 230", "São Carlos", "Residencial", -28],
      ["EMP-039", null, 5, "Av. Exemplo da Saúde, 800", "Araraquara", "Comercial", -60],
      ["EMP-040", null, 6, "Estrada Exemplo Bela Vista, km 12", "Descalvado", "Rural", -78],
      ["EMP-041", null, 8, "Rua Exemplo Fit, 55", "São Carlos", "Comercial", -12],
      ["EMP-042", null, 10, "Av. Exemplo Plaza, 1500", "São Carlos", "Comercial", -95],
      ["EMP-043", null, 12, "Rua Industrial Exemplo, 1000 – Galpão 3 (novo)", "São Carlos", "Industrial", -10],
      ["EMP-044", null, 7, "Rua Exemplo da Praia, 9 – casa de praia", "Ubatuba", "Residencial", -40],
      ["EMP-045", null, 13, "Loteamento Exemplo Verde – Estrada Exemplo, s/n", "Ibaté", "Residencial", -18],
    ];
    const locais = locaisDef.map(([id, obr, clientId, end, cidade, tipo, desde, tec, ps], li) => {
      const projetos = (ps || []).map(([setor, tipo2, sit, last, ex], i) => {
        const solar = setor === "Energia Solar";
        const kwp = Math.max(2, Math.round(ex.valor / 4500));
        const etapas = mkEtapas(setor, tipo2, sit, last, ex.resp, ex.semContrato);
        if (ex.atraso) etapas[4].prazo = off(-ex.atraso); /* uma etapa com prazo vencido, para a tela Hoje */
        const contrato = etapas[0].ok ? etapas[0].em : null;
        return {
          code: `${obr}-PRO-${String(i + 1).padStart(2, "0")}`, setor, tipo: tipo2, sit, resp: ex.resp, valor: ex.valor, orc: ex.orc || null,
          criado: contrato || off(last), contrato, concluido: sit === "Concluída" ? off(last) : null, agendado: ex.agendado || null, etapas, arq: ex.arq || null,
          info: { uc: `UC ${String(4100 + li * 37).padStart(7, "0")}-${li} (fictícia)`, conc: "CPFL Paulista", padrao: tec.padrao, telhado: tec.telhado, contato: tec.contato,
            potencia: solar ? `${kwp} kWp` : "", equipamentos: solar ? `${Math.ceil(kwp * 1000 / 550)} módulos 550 W + inversor (exemplo)` : setor === "Climatização" ? "Reservatório 300 L + placas coletoras (exemplo)" : setor === "Piscina" ? "Trocador de calor (exemplo)" : "Quadro e cabeamento (exemplo)",
            garantia: solar ? "Módulos 25 anos · Inversor 10 anos · Instalação 1 ano" : "Instalação 1 ano", obs: "" },
        };
      });
      const virou = projetos.map(p => p.criado).sort()[0] || null;
      return { id, obr, clientId, end, cidade, tipo, desde: off(desde), virouObra: obr ? virou : null, arq: null, projetos };
    });
    /* contatos (ligações, mensagens, reuniões, visitas…). Código numerado por cliente na ordem em que aparece: as tarefas apontam para ele. */
    const contatos = [];
    const CT = (clientId, at, kind, by, text, dealIds, ex) => {
      const c = clients.find(x => x.id === clientId), n = contatos.filter(x => x.clientId === clientId).length + 1;
      contatos.push(Object.assign({ id: contatos.length + 1, clientId, code: `${c.cli || c.psp}/C${n}`, at, kind, text, by, area: "comercial", team: [by], cliPart: "", dealIds: dealIds || [], projeto: null, satisfacao: null, arq: null }, ex || {}));
    };
    CT(1, off(-60) + "T10:00", "Visita técnica", "João", "Telhado de cerâmica, face norte livre. Quadro elétrico antigo – avaliar troca do disjuntor geral.\nCliente quer boiler junto, mas só depois do solar.", [], { cliPart: "Maria" });
    CT(1, off(-20) + "T15:30", "Reunião", "Andrey", "Satisfeitos com a geração do primeiro mês. Pediram ampliação de 3 kWp para o carro elétrico que vão comprar em 2027.\nAndrey ofereceu condição especial se fecharem até o fim do ano.", ["ORC-208"], { area: "posvenda", team: ["Andrey", "João"], cliPart: "Maria e o marido" });
    CT(5, off(-8) + "T09:00", "Apresentação de orçamento", "Andrey", "Gostaram do orçamento. Dúvida principal: financiamento em 60x. Sócio decide com o contador até sexta.", ["ORC-203"], { cliPart: "Dr. Exemplo (sócio)" });
    CT(6, off(-2) + "T14:00", "Visita técnica", "Jessica", "", ["ORC-204"], { cliPart: "Gerente da fazenda" });
    CT(10, off(-12) + "T11:00", "Apresentação de orçamento", "Andrey", "Hotel quer começar pelo boiler (custo de gás alto). Solar fica para o segundo semestre.", ["ORC-206"], { cliPart: "Diretora do hotel" });
    CT(12, off(2) + "T10:00", "Visita técnica", "João", "", ["ORC-209"], { team: ["João", "Andrey"], cliPart: "Engenheiro da planta" });
    CT(4, off(4) + "T16:00", "Apresentação de orçamento", "João", "", ["ORC-201", "ORC-202"], { team: ["Andrey", "João"], cliPart: "Carlos" });
    CT(3, off(-5) + "T08:30", "Pós-venda", "Jessica", "", [], { area: "posvenda", cliPart: "Dono da padaria" });
    CT(4, off(-9), "E-mail", "João", "Orçamento v1 enviado por e-mail.", ["ORC-201"]);
    CT(4, off(-14), "WhatsApp", "João", "Cliente pediu orçamento de solar e de boiler depois de indicação da Maria.", ["ORC-201", "ORC-202"]);
    CT(5, off(-6), "E-mail", "Andrey", "Orçamento revisado enviado, com financiamento em 60x.", ["ORC-203"]);
    CT(1, off(-15), "WhatsApp", "João", "Orçamento da ampliação enviado.", ["ORC-208"]);
    CT(10, off(-12), "E-mail", "Andrey", "Orçamento enviado por e-mail.", ["ORC-206"]);
    CT(12, off(-3), "Ligação", "João", "Visita ao galpão novo feita. Orçamento pronto para enviar.", ["ORC-209"]);
    CT(7, off(-30), "Ligação", "Jessica", "Cliente vai pensar até o verão.", ["ORC-210"]);
    CT(11, off(-5), "WhatsApp", "Jessica", "Primeiro contato pelo site, mandou conta de luz.", ["ORC-207"]);
    CT(13, off(-7), "Reunião", "João", "Apresentação para a diretoria da construtora. Querem visita técnica no terreno.", ["ORC-220"]);
    CT(2, off(-4), "E-mail", "Andrey", "Orçamento dos carregadores enviado ao síndico.", ["ORC-219"]);
    /* tarefas entre pessoas (inclusive os itens de ação dos contatos, ligados pelo código do contato).
       Quem pediu e quem faz; "vista" = a pessoa já viu a tarefa nova (quem faz) ou a conclusão (quem pediu). */
    const TK = (t, pediu, resp, due, ref, ex) => Object.assign({ id: 0, t, pediu, resp, due: off(due), status: "a_fazer", ref: ref ? { tipo: ref[0], id: ref[1] } : null, contato: null, criada: off(due < 0 ? due - 5 : -1) + "T09:00", feita: null, vistaResp: true, vistaPediu: true, arq: null }, ex || {});
    const FEITA = (por, dias) => ({ status: "concluida", feita: { em: off(dias) + "T16:20", por } });
    const tasks = [
      TK("Enviar fotos da visita para o projetista", "Andrey", "Jessica", -1, ["cliente", 6]),
      TK("Confirmar acesso da equipe ao telhado (Bloco A)", "João", "Andrey", 0, ["cliente", 2]),
      TK("Ligar para agendar instalação do solar", "Andrey", "Jessica", -3, ["cliente", 3]),
      TK("Pesquisa de satisfação após a instalação", "Andrey", "Andrey", 1, ["cliente", 9]),
      /* itens de ação dos contatos */
      TK("Enviar orçamento solar + opção com boiler", "João", "João", -55, ["cliente", 1], Object.assign({ contato: "CLI-058/C1" }, FEITA("João", -55))),
      TK("Orçamento da ampliação +3 kWp", "Andrey", "João", -15, ["cliente", 1], Object.assign({ contato: "CLI-058/C2" }, FEITA("João", -15))),
      TK("Confirmar prazo do boiler com fornecedor", "Andrey", "Andrey", -2, ["cliente", 1], { contato: "CLI-058/C2" }),
      TK("Simular financiamento 60x", "Andrey", "Andrey", 0, ["cliente", 5], { contato: "PSP-150/C1" }),
      TK("Refazer o orçamento em duas fases", "Andrey", "Andrey", -5, ["cliente", 10], { contato: "PSP-120/C1" }),
      /* exemplos para ver o fluxo: um pedido novo, um atrasado e uma conclusão ainda não vista */
      TK("Validar a solução técnica antes de fechar a condição de pagamento", "João", "Ricardo", 1, ["orcamento", "ORC-201"], { vistaResp: false, criada: off(0) + "T08:40" }),
      TK("Conferir a economia da simulação em 60x com o sócio", "Andrey", "João", -2, ["orcamento", "ORC-203"], { vistaResp: false, criada: off(-4) + "T10:15" }),
      TK("Mandar o relatório da visita da fazenda", "João", "Jessica", -1, ["orcamento", "ORC-204"], Object.assign({ vistaPediu: false, criada: off(-3) + "T09:30" }, FEITA("Jessica", -1))),
      /* atividades pessoais: sem registro ligado */
      TK("Entregar o relatório de despesas da semana", "João", "João", 0, null),
      TK("Renovar o curso de NR-10", "Andrey", "João", 5, null),
    ].map((t, i) => Object.assign(t, { id: i + 1 }));
    const hist = [
      { at: off(-3) + "T10:12", who: "Andrey", ref: "CLI-063", label: "Responsável", from: "João", to: "Jessica" },
      { at: off(-2) + "T16:40", who: "João", ref: "ORC-201", label: "Etapa", from: "Aguardando envio", to: "Em negociação" },
      { at: off(-3) + "T09:30", who: "João", ref: "ORC-204", label: "Tarefa", from: "—", to: "pedida a Jessica: Mandar o relatório da visita da fazenda" },
      { at: off(-1) + "T16:20", who: "Jessica", ref: "ORC-204", label: "Tarefa", from: "—", to: "concluída: Mandar o relatório da visita da fazenda" },
      { at: off(-4) + "T10:15", who: "Andrey", ref: "ORC-203", label: "Tarefa", from: "—", to: "pedida a João: Conferir a economia da simulação em 60x com o sócio" },
      { at: off(0) + "T08:40", who: "João", ref: "ORC-201", label: "Tarefa", from: "—", to: "pedida a Ricardo: Validar a solução técnica antes de fechar a condição de pagamento" },
    ];
    const metas = seedMetas();
    /* custos de materiais de exemplo (só a Diretoria vê): fora do orçamento, por código. CU(estimado, [[descrição, previsto, prevista para (dias), [real, em (dias), quem] ou null]], concluídas) */
    const CU = (est, compras, concluidas) => ({ est, compras: compras.map(([desc, valor, prev, real], i) => ({ id: i + 1, desc, valor, prev: off(prev), real: real ? { valor: real[0], em: off(real[1]), por: real[2] } : null, arq: null })), concluidas: !!concluidas, decisoes: [] });
    const custos = {
      "ORC-215": CU(62000, [["Exemplo: módulos e inversores", 41000, -35, [40500, -34, "Andrey"]], ["Exemplo: estruturas e cabos", 9000, -30, [9300, -28, "Ricardo"]], ["Exemplo: proteções e quadro", 6000, 5, null]]),
      "ORC-217": CU(14000, [["Exemplo: kit fotovoltaico 5 kWp", 13500, -65, [13500, -64, "Ricardo"]]], true),
      "ORC-214": CU(26000, [["Exemplo: módulos 10 kWp", 20000, -10, [21500, -9, "Andrey"]], ["Exemplo: inversor e estrutura", 4500, -5, [5200, -4, "Andrey"]]]),
      "ORC-201": CU(16000, []),
    };
    return { team: seedTeam(), clients, leads, locais, deals, contatos, tasks, hist, metas, custos, modelosConferencia: modelos, seq: { lead: 31, psp: 159, cli: 70, orc: o, ct: contatos.length, tk: tasks.length, emp: 45, obr: 112, meta: metas.length }, alertas: { cobranca: 7, contratoPendente: 5, semAgendamento: 7, orcSemRetorno: 7, reuniaoSemNotas: 1, etapaParada: 10, posSemContato: 30 } };
  }

  /* equipe: contas de acesso (no sistema real, criadas por Admin ou Diretoria; sem cadastro aberto).
     Perfis: Equipe (sem marca), Cobrança, Admin e Diretoria (campos booleanos; Diretoria inclui Cobrança).
     Todos usam as duas áreas (Comercial e Pós-venda); ao entrar, abre a última área que a pessoa usou. */
  function seedTeam() {
    const P = (usuario, nome, perfil, ex) => Object.assign({ usuario, nome, admin: false, diretoria: false, cobranca: false }, perfil, { ativo: true, trocar: false }, ex);
    return [
      P("joao", "João", {}, { ultimo: off(0) + "T08:12" }),
      P("andrey", "Andrey", { diretoria: true }, { ultimo: off(-1) + "T17:40" }),
      P("ricardo", "Ricardo", { diretoria: true }, { ultimo: off(-2) + "T11:20" }),
      P("jessica", "Jessica", { cobranca: true }, { ultimaArea: "posvenda", ultimo: off(0) + "T09:05" }),
      P("vitor", "Vitor", { admin: true }, { ultimo: off(-1) + "T14:30" }),
    ];
  }

  /* metas de exemplo: o ponto de partida sugerido (valor fechado e orçamentos enviados por vendedor,
     novos leads da empresa) nos três últimos meses, mais exemplos de filtro por setor, trimestre e pós-venda */
  function seedMetas() {
    const t = today(), z = n => String(n).padStart(2, "0");
    const mes = k => { const d = new Date(t.getFullYear(), t.getMonth() + k, 1); return `${d.getFullYear()}-${z(d.getMonth() + 1)}`; };
    const list = [];
    const M = (ind, quem, per, alvo, ex) => list.push(Object.assign({ id: list.length + 1, ind, quem, per, alvo, setor: "", origem: "", arq: null }, ex || {}));
    [-2, -1, 0].forEach(k => {
      const p = mes(k);
      M("valorFechado", "empresa", p, 150000);
      M("valorFechado", "João", p, 60000); M("valorFechado", "Andrey", p, 60000); M("valorFechado", "Jessica", p, 30000);
      M("enviados", "João", p, 4); M("enviados", "Andrey", p, 4); M("enviados", "Jessica", p, 2);
      M("leads", "empresa", p, 8);
      M("valorRecebido", "empresa", p, 60000);
    });
    M("valorFechado", "empresa", mes(0), 100000, { setor: "Energia Solar" });
    M("pvReunioes", "Jessica", mes(0), 3);
    M("concluidos", "empresa", `${t.getFullYear()}-T${Math.floor(t.getMonth() / 3) + 1}`, 8);
    return list;
  }

  /* ---------- armazenamento ---------- */
  let DB;
  /* dados antigos: tarefa no formato { area, clientId, done } vira tarefa comum (sem perder nada) */
  function migrarTarefas() {
    let mudou = false;
    if (!DB.seq) DB.seq = {};
    if (!Array.isArray(DB.tasks)) { DB.tasks = []; mudou = true; }
    DB.seq.tk = Math.max(DB.seq.tk || 0, ...DB.tasks.map(t => t.id || 0));
    DB.tasks = DB.tasks.map(t => {
      if (!t || t.status) return t;
      mudou = true; const due = t.due || off(0);
      return { id: t.id, t: t.t, pediu: t.resp, resp: t.resp, due, status: t.done ? "concluida" : "a_fazer", ref: { tipo: "cliente", id: t.clientId }, contato: null, criada: now(), feita: t.done ? { em: due, por: t.resp } : null, vistaResp: true, vistaPediu: true, arq: t.arq || null };
    });
    if (mudou) save();
  }
  function load() {
    if (DB) return DB;
    try { DB = JSON.parse(localStorage.getItem(KEY)); } catch (e) { DB = null; }
    if (!DB || !DB.leads || !DB.contatos) { DB = seed(); save(); } /* sem contatos: banco de antes de reuniões e interações virarem uma coleção só */
    if (!DB.team) { DB.team = seedTeam(); save(); }
    if (!Array.isArray(DB.metas)) { DB.metas = seedMetas(); DB.seq.meta = DB.metas.length; save(); } /* formato antigo: só R$ por pessoa */
    if (!DB.custos || typeof DB.custos !== "object" || Array.isArray(DB.custos)) { DB.custos = {}; save(); } /* banco gravado antes dos custos: começa sem nenhum */
    if (!DB.modelosConferencia || typeof DB.modelosConferencia !== "object" || Array.isArray(DB.modelosConferencia)) { DB.modelosConferencia = modelosPadrao(); save(); } /* banco gravado antes dos modelos de conferência */
    migrarTarefas();
    TEAM.splice(0, TEAM.length, ...DB.team.filter(t => t.ativo).map(t => t.nome));
    return DB;
  }
  function save() { localStorage.setItem(KEY, JSON.stringify(DB)); }
  function reset() { localStorage.removeItem(KEY); location.reload(); }

  /* ---------- login (simulado) ----------
     A sessão fica só nesta aba (sessionStorage); "Manter conectado" guarda por 30 dias (localStorage).
     Assim dá para abrir duas abas, entrar como pessoas diferentes e ver uma lista se atualizar sozinha. */
  const SESS = KEY + "-sessao";
  function session() {
    let s = null;
    try { s = JSON.parse(sessionStorage.getItem(SESS) || localStorage.getItem(SESS)); } catch (e) { s = null; }
    if (s && s.ate && s.ate < Date.now()) { logout(true); return null; }
    return s;
  }
  function member() { const s = session(); if (!s) return null; load(); return DB.team.find(t => t.usuario === s.usuario && t.ativo) || null; }
  function actor() { const m = member(); return m ? m.nome : ""; }
  /* "Diretoria", "Cobrança", "Admin" nessa ordem, ligados por " · "; diretor não repete "Cobrança"; sem nada: "Equipe" */
  function perfil(m) { const p = []; if (m.diretoria) p.push("Diretoria"); else if (m.cobranca) p.push("Cobrança"); if (m.admin) p.push("Admin"); return p.join(" · ") || "Equipe"; }
  function ehDiretoria() { const m = member(); return !!(m && m.diretoria); }
  function podeCobrar() { const m = member(); return !!(m && (m.diretoria || m.cobranca)); }
  function login(usuario, manter) {
    const s = { usuario, em: Date.now(), ate: manter ? Date.now() + 30 * 864e5 : null };
    sessionStorage.setItem(SESS, JSON.stringify(s));
    if (manter) localStorage.setItem(SESS, JSON.stringify(s)); else localStorage.removeItem(SESS);
    const m = DB.team.find(t => t.usuario === usuario); m.ultimo = now(); save();
    localStorage.setItem(KEY + "-area", m.ultimaArea || "comercial");
  }
  function logout(silent) { sessionStorage.removeItem(SESS); localStorage.removeItem(SESS); if (!silent) location.href = "entrar.html"; }
  function pageName() { return location.pathname.split("/").pop() || "index.html"; }
  /* toda tela, menos a de entrar, exige login */
  function requireLogin() {
    if (pageName() === "entrar.html") return;
    const m = member();
    if (!m || m.trocar) { document.documentElement.style.visibility = "hidden"; location.replace("entrar.html?next=" + encodeURIComponent(pageName() + location.search)); }
  }

  /* ---------- contas da equipe ----------
     Quem mexe: Admin ou Diretoria. Só a Diretoria concede Diretoria e Cobrança e mexe em conta de diretor.
     Ninguém muda o próprio Admin nem o próprio Diretoria, nem se desativa. Sempre sobra um diretor ativo.
     As regras ficam aqui; a tela só chama. */
  function senhaProvisoria() {
    const abc = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789", r = new Uint32Array(12); crypto.getRandomValues(r);
    return Array.from(r, x => abc[x % abc.length]).join("");
  }
  const pessoa = x => DB.team.find(t => t.nome === x) || DB.team.find(t => t.usuario === x) || null;
  const syncTeam = () => TEAM.splice(0, TEAM.length, ...DB.team.filter(t => t.ativo).map(t => t.nome));
  const outroDiretor = t => DB.team.some(x => x !== t && x.ativo && x.diretoria);
  function quemMexe() {
    if (!needActor()) return { erro: "Entre de novo para continuar." };
    const me = member();
    return me.admin || me.diretoria ? { me } : { erro: "Só Admin ou Diretoria cuidam das contas da equipe." };
  }
  /* onde a tarefa aparece no histórico: o código do registro relacionado (lead, cliente ou prospect, orçamento, projeto) */
  function histRefTarefa(t) { const r = t.ref; if (!r) return ""; const c = r.tipo === "cliente" ? client(r.id) : null; return c ? code(c) : String(r.id); } /* sem registro: "" e track não grava */
  /* o que está em aberto no nome da pessoa: [{ o: registro, ref: código no histórico }] por tipo */
  function abertos(nome) {
    const lista = (arr, ref) => arr.map(o => ({ o, ref: ref(o) }));
    return {
      orcamentos: lista(DB.deals.filter(d => d.status === "aberta" && ativo(d) && d.resp === nome), d => d.id),
      leads: lista(DB.leads.filter(l => ativo(l) && l.resp === nome), l => l.id),
      tarefas: lista(DB.tasks.filter(t => t.status !== "concluida" && ativo(t) && t.resp === nome), histRefTarefa),
      projetos: lista(DB.locais.flatMap(o => o.projetos.filter(p => ativo(p) && p.sit !== "Concluída" && p.resp === nome)), p => p.code),
      clientes: lista(DB.clients.filter(c => ativo(c) && c.resp === nome), c => code(c)),
      /* etapas ainda abertas em nome da pessoa (em projeto que não terminou), mesmo que o projeto seja de outra */
      etapas: DB.locais.flatMap(o => o.projetos.filter(p => ativo(p) && p.sit !== "Concluída").flatMap(p => p.etapas.filter(e => e.resp === nome && !etapaFechada(e)).map(e => ({ o: e, ref: p.code })))),
    };
  }
  function emAberto(nome) { load(); const a = abertos(nome); return Object.fromEntries(Object.entries(a).map(([k, l]) => [k, l.map(x => x.o)])); }
  const totalAberto = a => Object.values(a).reduce((n, l) => n + l.length, 0);
  /* a pessoa é a mesma com outro nome: troca em todos os registros, abertos e fechados (senão as metas dela perderiam o que já contou).
     O histórico de alterações fica como foi escrito. */
  const CAMPOS_PESSOA = new Set(["resp", "by", "por", "quem", "editedBy", "pediu"]);
  function renomear(de, para) {
    const troca = x => {
      if (!x || typeof x !== "object") return;
      for (const k of Object.keys(x)) {
        if (CAMPOS_PESSOA.has(k) && x[k] === de) x[k] = para;
        else if (k === "team" && Array.isArray(x[k])) x[k] = x[k].map(n => n === de ? para : n);
        else troca(x[k]);
      }
    };
    Object.keys(DB).filter(k => k !== "team" && k !== "hist").forEach(k => troca(DB[k]));
  }
  /* muda o responsável em tudo o que está em aberto e grava "Responsável" no histórico de cada registro */
  function moverResp(de, para) {
    const a = abertos(de);
    Object.entries(a).forEach(([k, l]) => l.forEach(x => {
      x.o.resp = para;
      if (k === "tarefas") { x.o.vistaResp = false; track(x.ref, "Tarefa", "—", `passada de ${de} para ${para}: ${x.o.t}`); } /* a pessoa que recebeu ainda não viu */
      else track(x.ref, k === "etapas" ? `Etapa: ${x.o.nome} (responsável)` : "Responsável", de, para);
    }));
    return totalAberto(a);
  }
  function resumoAberto(a) {
    const q = [["orcamentos", "orçamento", "orçamentos"], ["leads", "lead", "leads"], ["tarefas", "tarefa", "tarefas"], ["projetos", "projeto", "projetos"], ["clientes", "cliente ou prospect", "clientes ou prospects"], ["etapas", "etapa", "etapas"]];
    return q.filter(([k]) => a[k].length).map(([k, s, p]) => `${a[k].length} ${a[k].length === 1 ? s : p}`).join(", ");
  }
  function transferir(de, para) {
    load(); const q = quemMexe(); if (q.erro) return { ok: false, erro: q.erro };
    const a = pessoa(de), b = pessoa(para);
    if (!a) return { ok: false, erro: "Escolha de quem são os itens a passar." };
    if (!b) return { ok: false, erro: "Escolha quem vai assumir os itens." };
    if (a === b) return { ok: false, erro: "Quem assume precisa ser outra pessoa, diferente de " + a.nome + "." };
    if (!b.ativo) return { ok: false, erro: `${b.nome} está desativada e não pode assumir itens. Escolha uma pessoa ativa.` };
    if (a.diretoria && !q.me.diretoria) return { ok: false, erro: "Só a Diretoria passa para outra pessoa os itens de um diretor." };
    const n = moverResp(a.nome, b.nome); save();
    return { ok: true, n };
  }
  function salvarConta(usuario, d) {
    load(); const q = quemMexe(); if (q.erro) return { ok: false, erro: q.erro };
    const me = q.me, novo = usuario == null, t = novo ? null : DB.team.find(x => x.usuario === usuario);
    if (!novo && !t) return { ok: false, erro: "Essa pessoa não está na equipe." };
    d = d || {};
    const nome = String(d.nome == null ? (t ? t.nome : "") : d.nome).trim(), user = t ? t.usuario : String(d.usuario || "").trim().toLowerCase();
    if (!nome) return { ok: false, erro: "Informe o nome." };
    if (novo || nome !== t.nome) {
      if (/[<>"&]/.test(nome)) return { ok: false, erro: "O nome não pode ter os sinais < > \" ou &. Use só letras, números e espaços." };
      if (nome.length > 60) return { ok: false, erro: `O nome pode ter no máximo 60 caracteres (agora tem ${nome.length}). Escreva um nome mais curto.` };
    }
    if (fold(nome) === "empresa") return { ok: false, erro: "Esse nome é reservado para as metas da empresa. Escolha outro." };
    if (DB.team.some(x => x !== t && fold(x.nome) === fold(nome))) return { ok: false, erro: "Já existe alguém com esse nome." };
    if (novo) {
      if (!/^[a-z0-9.]{3,30}$/.test(user)) return { ok: false, erro: "Usuário: 3 a 30 letras minúsculas, números ou ponto." };
      if (DB.team.some(x => x.usuario === user)) return { ok: false, erro: "Esse usuário já existe." };
    }
    const fl = k => d[k] === undefined ? !!(t && t[k]) : !!d[k];
    const ant = { admin: !!(t && t.admin), diretoria: !!(t && t.diretoria), cobranca: !!(t && t.cobranca) }, nv = { admin: fl("admin"), diretoria: fl("diretoria"), cobranca: fl("cobranca") };
    if (t && t.diretoria && !me.diretoria) return { ok: false, erro: "Só a Diretoria edita a conta de um diretor." };
    if ((nv.diretoria !== ant.diretoria || nv.cobranca !== ant.cobranca) && !me.diretoria) return { ok: false, erro: "Só a Diretoria concede ou retira os perfis Diretoria e Cobrança." };
    if (t && ant.diretoria && !nv.diretoria && t.ativo && !outroDiretor(t)) return { ok: false, erro: `Precisa haver ao menos um diretor ativo. ${t.nome} é o único e não pode perder o perfil Diretoria.` };
    if (t === me && nv.admin !== ant.admin) return { ok: false, erro: "Você não pode mudar o seu próprio perfil Admin. Peça a outra pessoa." };
    if (t === me && nv.diretoria !== ant.diretoria) return { ok: false, erro: "Você não pode mudar o seu próprio perfil Diretoria. Peça a outro diretor." };
    if (novo) {
      const n = Object.assign({ usuario: user, nome, ativo: true, trocar: true, temp: senhaProvisoria(), ultimo: null }, nv); DB.team.push(n);
      track(user, "Conta", "—", "criada");
      if (nv.diretoria) track(user, "Diretoria", "não", "sim", { restrito: true });
      if (nv.cobranca) track(user, "Cobrança", "não", "sim", { restrito: true });
      syncTeam(); save(); return { ok: true, conta: n };
    }
    if (t.nome !== nome) { track(t.usuario, "Nome", t.nome, nome); renomear(t.nome, nome); }
    [["admin", "Admin", false], ["diretoria", "Diretoria", true], ["cobranca", "Cobrança", true]].forEach(([k, l, r]) => { if (ant[k] !== nv[k]) track(t.usuario, l, ant[k] ? "sim" : "não", nv[k] ? "sim" : "não", r ? { restrito: true } : null); });
    Object.assign(t, { nome }, nv); syncTeam(); save();
    return { ok: true, conta: t };
  }
  function redefinirSenha(usuario, senha) {
    load(); const q = quemMexe(); if (q.erro) return { ok: false, erro: q.erro };
    const t = DB.team.find(x => x.usuario === usuario);
    if (!t) return { ok: false, erro: "Essa pessoa não está na equipe." };
    if (t.diretoria && !q.me.diretoria) return { ok: false, erro: "Só a Diretoria redefine a senha de um diretor." };
    if (t.cobranca && !q.me.diretoria) return { ok: false, erro: "Só a Diretoria redefine a senha de quem tem o perfil Cobrança." };
    if (!t.ativo) return { ok: false, erro: `${t.nome} está desativada. Reative a conta antes de redefinir a senha.` };
    if (typeof senha !== "string" || senha.trim().length < 8) return { ok: false, erro: "A senha provisória precisa ter ao menos 8 caracteres." };
    Object.assign(t, { temp: senha, trocar: true, falhas: 0, bloqueadoAte: null });
    track(t.usuario, "Senha", "—", "redefinida (provisória)"); save();
    return { ok: true };
  }
  /* ativo = false desativa; com itens em aberto, "assume" (nome ou usuário de pessoa ativa) fica com todos eles */
  function mudarAcesso(usuario, ativoNovo, assume) {
    load(); const q = quemMexe(); if (q.erro) return { ok: false, erro: q.erro };
    const t = DB.team.find(x => x.usuario === usuario), lig = !!ativoNovo;
    if (!t) return { ok: false, erro: "Essa pessoa não está na equipe." };
    if (t.ativo === lig) return { ok: false, erro: `${t.nome} já está ${lig ? "ativa" : "desativada"}.` };
    if (t.diretoria && !q.me.diretoria) return { ok: false, erro: "Só a Diretoria desativa ou reativa um diretor." };
    let quem = null, n = 0;
    if (!lig) {
      if (t.diretoria && !outroDiretor(t)) return { ok: false, erro: `Precisa haver ao menos um diretor ativo. ${t.nome} é o último e não pode ser desativado.` };
      if (t === q.me) return { ok: false, erro: "Você não pode desativar a própria conta." };
      const ab = abertos(t.nome);
      if (totalAberto(ab)) {
        quem = pessoa(assume);
        const falta = resumoAberto(ab);
        if (!quem) return { ok: false, erro: `${t.nome} tem ${falta} em aberto. Escolha quem assume antes de desativar.` };
        if (quem === t || !quem.ativo) return { ok: false, erro: `Quem assume os itens de ${t.nome} precisa ser outra pessoa e estar ativa.` };
      }
    }
    if (quem) n = moverResp(t.nome, quem.nome);
    t.ativo = lig; track(t.usuario, "Acesso", lig ? "desativado" : "ativo", lig ? "ativo" : "desativado"); syncTeam(); save();
    return { ok: true, n, assumiu: quem ? quem.nome : null };
  }

  /* ---------- listas ao vivo ----------
     No sistema real: a lista pergunta ao servidor a cada 20 s, só com a aba visível.
     Aqui: quando outra aba salva algo, esta aba redesenha a lista, sem atrapalhar quem está digitando. */
  let liveFn = null, livePending = false, liveDetalhe = false;
  /* detalhe = página de orçamento, projeto, cliente ou local: não redesenha com texto digitado e ainda não salvo */
  function live(fn, detalhe) { liveFn = fn; liveDetalhe = !!detalhe; const el = document.getElementById("live"); if (el) el.hidden = false; }
  function liveSafe() {
    if (document.visibilityState !== "visible" || document.body.dataset.dragging === "1") return false;
    if (document.querySelector(".modal-bg, .tour-catch, [data-live-pause]")) return false;
    if (liveDetalhe && [...document.querySelectorAll("#page textarea, #page input")].some(i => !/^(checkbox|radio|button|submit|file)$/.test(i.type) && i.value !== i.defaultValue)) return false;
    const a = document.activeElement;
    return !(a && a !== document.body && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName) && a.closest("#page"));
  }
  function liveApply() {
    if (!livePending || !liveSafe()) return;
    livePending = false;
    if (liveFn) liveFn();
    const h = [...DB.hist].reverse().find(histVisivel); /* linha que a pessoa não vê não aparece nem como aviso */
    const el = document.getElementById("live");
    if (el) { el.textContent = "● Atualizado agora" + (h && h.who && h.who !== actor() ? ` · alteração de ${h.who}` : ""); el.classList.add("pulse"); setTimeout(() => el.classList.remove("pulse"), 1600); }
  }
  /* depois de ler os dados de outra aba, reaproveita os objetos antigos (mesma chave): as referências das páginas continuam valendo */
  function manter(velho, novo, chave, filho) {
    if (!Array.isArray(velho) || !Array.isArray(novo)) return novo;
    return novo.map(n => {
      const v = n && velho.find(x => x && x[chave] === n[chave]);
      if (!v) return n;
      if (filho) n[filho[0]] = manter(v[filho[0]], n[filho[0]], filho[1]);
      for (const k of Object.keys(v)) if (!(k in n)) delete v[k];
      return Object.assign(v, n);
    });
  }
  function preservar(antigo, novo) {
    novo.clients = manter(antigo.clients, novo.clients, "id");
    novo.deals = manter(antigo.deals, novo.deals, "id");
    novo.locais = manter(antigo.locais, novo.locais, "id", ["projetos", "code"]);
    novo.leads = manter(antigo.leads, novo.leads, "id");
    novo.tasks = manter(antigo.tasks, novo.tasks, "id");
    novo.contatos = manter(antigo.contatos, novo.contatos, "id");
    novo.metas = manter(antigo.metas, novo.metas, "id");
    novo.team = manter(antigo.team, novo.team, "usuario");
  }
  function reler() { const antigo = DB; DB = null; load(); if (antigo) preservar(antigo, DB); }
  /* depois de um confirm(): o que outra aba gravou com o aviso aberto só aparece no localStorage instantes depois; espera e relê antes de validar e gravar */
  const relerDepoisDoAviso = () => new Promise(ok => setTimeout(() => { reler(); ok(); }, 150));
  /* quem está na tela (usuário e perfis): se mudar, a tela é recarregada para não mostrar o que a pessoa não vê mais */
  const assinaturaPessoa = () => { const m = member(); return m ? [m.usuario, m.admin, m.diretoria, m.cobranca].join("|") : ""; };
  const PESSOA0 = assinaturaPessoa();
  /* voltar do navegador devolve a página guardada, com a pessoa de antes: recarrega */
  window.addEventListener("pageshow", e => { if (e.persisted) location.reload(); });
  window.addEventListener("storage", e => {
    if (e.key === SESS && !member() && pageName() !== "entrar.html") { location.href = "entrar.html"; return; }
    if (e.key !== KEY || !e.newValue) return;
    reler();
    if (pageName() !== "entrar.html" && (!member() || member().trocar)) { location.href = "entrar.html"; return; }
    if (assinaturaPessoa() !== PESSOA0) { location.reload(); return; }
    if (V.atualizarAvisos) V.atualizarAvisos();
    livePending = true; liveApply();
  });
  document.addEventListener("visibilitychange", liveApply);
  setInterval(liveApply, 2000);
  let AREA = "comercial";
  function area() { return AREA; }
  function lastArea() { return localStorage.getItem(KEY + "-area") || "comercial"; }

  const ativo = x => !x.arq;
  function client(id) { return DB.clients.find(c => c.id === Number(id)); }
  function deal(id) { return DB.deals.find(d => d.id === id); }
  /* local = empreendimento ou obra (o mesmo cadastro); acha pelo código EMP ou OBR */
  function local(code) { return DB.locais.find(o => o.id === code || o.obr === code); }
  function lcode(o) { return o.obr || o.id; }
  function projeto(code) { for (const o of DB.locais) { const p = o.projetos.find(x => x.code === code); if (p) return { p, o }; } return null; }
  function code(c) { return c.cli || c.psp; }
  /* projeto arquivado, ou de obra arquivada: etapas, contrato, agendamento, reunião de entrega e conclusão ficam parados.
     motivoParado devolve a frase da recusa ("" se nada impede); acao completa "Desarquive ... antes de ___." */
  const obraArquivada = p => !!((projeto(p.code) || {}).o || {}).arq;
  const parado = p => !!p.arq || obraArquivada(p);
  const motivoParado = (p, acao) => p.arq ? `Este projeto está arquivado. Desarquive antes de ${acao}.` : obraArquivada(p) ? `A obra deste projeto está arquivada. Desarquive a obra antes de ${acao}.` : "";
  function lead(id) { return DB.leads.find(l => l.id === id); }
  /* Leads → abas Congelados e Perdidos guardam PROSPECTS (não orçamentos):
     congelado = tem pelo menos um orçamento congelado; perdido = todos os orçamentos foram perdidos */
  function pausa(c) {
    const ds = DB.deals.filter(d => d.clientId === c.id && ativo(d));
    const cong = ds.filter(d => d.status === "congelada");
    const first = list => list.map(d => d.retomar).filter(Boolean).sort()[0] || null;
    if (cong.length) return { kind: "congelado", deals: cong, retomar: first(cong) };
    if (ds.length && ds.every(d => d.status === "perdida" || d.status === "cancelada")) return { kind: "perdido", deals: ds, retomar: first(ds) };
    return null;
  }
  function isClient(c) { return !!c.cli; }
  function openDeals() { return DB.deals.filter(d => d.status === "aberta" && ativo(d)); }
  function allProjects() { return DB.locais.filter(ativo).flatMap(o => o.projetos.filter(ativo).map(p => Object.assign({ obra: o }, p))); }
  /* data (sem hora) do último contato já acontecido: não arquivado e até hoje */
  const ultimoContato = filtro => DB.contatos.filter(x => ativo(x) && daysFromToday(x.at) <= 0 && filtro(x)).map(x => x.at.slice(0, 10)).sort().pop() || null;
  const lastTouch = clientId => ultimoContato(x => x.clientId === clientId);
  const ultimoContatoDeal = dealId => ultimoContato(x => x.dealIds.includes(dealId));
  /* orçamento enviado e sem nenhum contato depois do envio, há mais dias que o limite: devolve os dias (ou 0) */
  function semRetorno(d) {
    if (!d.orcEnviado || d.stage !== NEG) return 0;
    const last = ultimoContatoDeal(d.id), age = -daysFromToday(d.orcEnviado);
    return age > DB.alertas.orcSemRetorno && (!last || last <= d.orcEnviado) ? age : 0;
  }
  /* "Retomar contato" da Hoje: lead com o próximo contato vencido, prospect congelado ou perdido com a data de retomada vencida
     (some quando há contato registrado a partir dessa data) e orçamento enviado sem retorno. Só o que é da pessoa. */
  function paraRetomar(nome) {
    const out = [];
    DB.leads.filter(l => ativo(l) && l.resp === nome && l.prox && daysFromToday(l.prox) <= 0).forEach(l =>
      out.push({ tipo: "Lead", nome: l.nome, href: "leads.html", det: `próximo contato em ${fmtDate(l.prox)}`, dias: -daysFromToday(l.prox) }));
    DB.clients.filter(c => ativo(c) && c.resp === nome).forEach(c => {
      const p = pausa(c);
      if (!p || !p.retomar || daysFromToday(p.retomar) > 0 || (lastTouch(c.id) || "") >= p.retomar) return;
      out.push({ tipo: p.kind === "perdido" ? "Perdido" : "Congelado", nome: c.nome, href: `cliente.html?id=${c.id}`, det: `retomar desde ${fmtDate(p.retomar)}`, dias: -daysFromToday(p.retomar) });
    });
    openDeals().filter(d => d.resp === nome).forEach(d => {
      const age = semRetorno(d);
      if (age) out.push({ tipo: d.id, nome: (client(d.clientId) || {}).nome || d.titulo, href: `orcamento.html?id=${d.id}`, det: `enviado há ${age} dias, sem retorno`, dias: age });
    });
    return out.sort((a, b) => b.dias - a.dias);
  }
  /* cria o contato (sem save). Código <código do prospect>/C<n>: o número não se repete no cliente, mesmo quando o PSP vira CLI */
  function criarContato(dados) {
    const c = client(dados.clientId);
    const n = 1 + Math.max(0, ...DB.contatos.filter(x => x.clientId === c.id).map(x => +x.code.split("/C")[1] || 0));
    const x = Object.assign({ id: ++DB.seq.ct, clientId: c.id, code: `${code(c)}/C${n}`, at: off(0), kind: "Reunião", text: "", by: actor(), area: "comercial", team: [], cliPart: "", dealIds: [], projeto: null, satisfacao: null, arq: null }, dados);
    DB.contatos.push(x); return x;
  }
  const contatoOrcsHtml = ids => ids.map(id => `<a class="code small" href="orcamento.html?id=${id}">${id}</a>`).join(" ");
  /* etapa fechada = feita ou "Não se aplica" (com motivo) */
  const etapaFechada = e => !!(e && (e.ok || e.na));
  function lastEtapa(p) { return p.etapas.filter(etapaFechada).map(e => e.ok ? e.em : e.na.em).filter(Boolean).sort().pop() || p.criado; }
  /* etapas com prazo vencido (projetos ativos, ainda não concluídos), da mais atrasada para a menos */
  function etapasAtrasadas() {
    return allProjects().filter(p => p.sit !== "Concluída").flatMap(p => p.etapas.map((e, i) => ({ p, i, e, dias: e.prazo && !etapaFechada(e) ? -daysFromToday(e.prazo) : 0 })))
      .filter(x => x.dias > 0).sort((a, b) => b.dias - a.dias || a.p.code.localeCompare(b.p.code) || a.i - b.i);
  }
  /* "vendido" = orçamentos ganhos no período (valor fechado) */
  function vendido(range, resp) { return DB.deals.filter(d => d.status === "ganha" && ativo(d) && inRange(d.fechado, range) && (!resp || d.resp === resp)).reduce((t, d) => t + d.valor, 0); }

  /* links */
  const L = {
    cliente: c => `<a href="cliente.html?id=${c.id}">${esc(c.nome)}</a>`,
    orc: d => `<a href="orcamento.html?id=${d.id}" class="code">${d.id}</a>`,
    local: o => `<a href="local.html?id=${o.id}" class="code">${lcode(o)}</a>`,
    proj: p => `<a href="projeto.html?id=${p.code}" class="code">${p.code}</a>`,
  };
  function clientLink(c) { return `${L.cliente(c)} <span class="code">${esc(code(c))}</span>`; }

  /* tags */
  function sevTag(s) { return `<span class="tag ${fold(s)}">${s}</span>`; }
  function statusTag(s) { return `<span class="tag ${{ aberta: "navy", ganha: "ok", perdida: "alta", congelada: "cold", cancelada: "alta" }[s]}">${{ aberta: "em andamento", ganha: "ganho", perdida: "perdido", congelada: "congelado", cancelada: "cancelado" }[s]}</span>`; }
  /* projeto sem contrato assinado (e ainda não concluído): não pode agendar */
  function semContrato(p) { return !p.contrato && p.sit !== "Concluída"; }
  /* para virar projeto, o orçamento precisa do contrato assinado e de uma forma de pagamento que feche com o valor */
  /* ganhos de antes da regra guardam a assinatura só no projeto */
  const assinadoEm = d => d.contrato || (d.status === "ganha" && d.projeto && (projeto(d.projeto) || { p: {} }).p.contrato) || null;
  function faltaParaGanhar(d, valor = d.valor) {
    const falta = [], ps = d.parcelas || [], soma = ps.reduce((t, p) => t + cents(p.valor), 0);
    if (!assinadoEm(d)) falta.push("o contrato assinado");
    if (!ps.length) falta.push("a forma de pagamento");
    else if (soma !== cents(valor)) falta.push(`a forma de pagamento somando ${money2(valor)} (hoje soma ${money2(soma / 100)})`);
    return falta;
  }
  /* contratos que ainda vão ser assinados: já começados, ou de orçamento quente em negociação (está para fechar) */
  const orcsAguardandoContrato = () => DB.deals.filter(d => d.status === "aberta" && ativo(d) && !d.contrato && ((d.contratoInfo && (d.contratoInfo.preparado || d.contratoInfo.enviado)) || (d.stage === NEG && d.temp === "Quente")));
  function sitTag(s) { return `<span class="tag ${{ "Aguardando agendamento": "media", "Agendada": "navy", "Em andamento": "navy", "Concluída": "ok" }[s]}">${esc(s)}</span>`; }
  function tempTag(t) { return !t ? "" : `<span class="tag ${t === "Quente" ? "media" : "cold"}" title="Temperatura: interesse do cliente">${esc(t)}</span>`; }
  function prioTag(p) { return p ? `<span class="tag ${{ Alta: "alta", "Média": "navy", Baixa: "cold" }[p]}" title="Prioridade: quanto importa para a Viktra">Prior. ${esc(p.toLowerCase())}</span>` : ""; }
  /* marca para o vendedor não achar que é o primeiro contato */
  function clientTag(c) { return c && c.cli ? `<span class="tag ok" title="Já fechou com a Viktra (${esc(c.cli)}): não é o primeiro contato">Já é cliente</span>` : ""; }
  function obraTag(o) { return o && o.obr ? `<span class="tag ok" title="Este local já teve serviço fechado (${esc(o.obr)})">Já é obra</span>` : ""; }
  function pausaTag(c) { const p = c && pausa(c); return p ? `<span class="tag ${p.kind === "perdido" ? "alta" : "cold"}" title="Está em Leads → ${p.kind === "perdido" ? "Perdidos" : "Congelados"}">${p.kind}</span>` : ""; }
  function arqTag(x) { return x && x.arq ? `<span class="tag cold">arquivado</span>` : ""; }
  function progress(p) { const n = p.etapas.length, k = p.etapas.filter(etapaFechada).length; return `<span class="prog" title="${k} de ${n} etapas"><i style="width:${n ? 100 * k / n : 0}%"></i></span><span class="small">${k}/${n}</span>`; }
  function localLabel(o) { return `${lcode(o)} · ${o.end}${o.obr ? " (obra)" : " (empreendimento)"}`; }

  /* ---------- histórico de alterações ---------- */
  function fmtVal(k, v) { if (v == null || v === "") return "—"; if (k === "valor") return money(+v); if (/^\d{4}-\d\d-\d\d$/.test(String(v))) return fmtDate(v); return String(v); }
  /* o = { restrito: true }: a linha só aparece no histórico para a Diretoria; { restrito: "cobranca" }: para quem tem podeCobrar() */
  function track(ref, label, from, to, o) { if (!ref) return; const h = { at: now(), who: actor() || "—", ref, label, from: from == null || from === "" ? "—" : String(from), to: to == null || to === "" ? "—" : String(to) }; if (o && o.restrito) h.restrito = o.restrito === "cobranca" ? "cobranca" : true; DB.hist.push(h); }
  const histVisivel = h => !h.restrito || (h.restrito === "cobranca" ? podeCobrar() : ehDiretoria());
  /* "Avisar o cliente": p.avisar = { eventos: [{ tipo, em, texto, restrito? }] } ou null. O sistema só lembra a equipe de falar com o cliente: nunca envia nada.
     Mora aqui (e não em jornada.js) porque a venda, a cobrança e a compra acontecem em telas que não carregam jornada.js.
     Dado restrito: "cobranca" só para quem cobra, "compra" só para a Diretoria (o texto do evento nunca traz valor, fornecedor nem descrição). */
  const AVISOS = ["venda", "contrato", "cobranca", "compra", "previsao", "agendamento", "prazo", "instalacao", "reuniao"];
  const avisoRestrito = tipo => tipo === "cobranca" ? "cobranca" : tipo === "compra" ? true : undefined;
  /* "assunto" (opcional) = o dado que o aviso informa: previsão dos materiais, data da instalação, reunião de entrega ou o prazo de uma etapa.
     Há um só aviso pendente por assunto, com o dado atual; "n" muda a cada texto, para a janela do contato perceber a troca.
     Sem assunto, o mesmo tipo entra uma vez por dia. */
  function sinalizarContato(p, tipo, texto, assunto) {
    if (!p || p.arq || !AVISOS.includes(tipo)) return { ok: false, erro: "Este projeto não pode ser sinalizado (arquivado ou tipo de aviso desconhecido)." };
    const tx = texto == null ? "" : String(texto).trim();
    if (!tx) return { ok: false, erro: "Escreva o que aconteceu no aviso." };
    const hoje = off(0), r = avisoRestrito(tipo);
    const evs = p.avisar && Array.isArray(p.avisar.eventos) ? p.avisar.eventos : [];
    const antigo = assunto ? evs.find(e => e.assunto === assunto) : evs.find(e => e.tipo === tipo && String(e.em).slice(0, 10) === hoje);
    if (antigo && (!assunto || antigo.texto === tx)) return { ok: true };
    const ev = { tipo, em: now(), texto: tx }; if (r) ev.restrito = r;
    if (assunto) { ev.assunto = assunto; ev.n = DB.seq.av = (DB.seq.av || 0) + 1; }
    p.avisar = { eventos: evs.filter(e => e !== antigo).concat(ev) };
    track(p.code, "Avisar o cliente", antigo ? antigo.texto : "—", tx, r ? { restrito: r } : undefined);
    save();
    return { ok: true };
  }
  /* o dado foi desfeito: troca o texto do aviso pendente daquele assunto; sem pendência, nada é criado */
  function corrigirAviso(p, assunto, texto) {
    if (p && p.avisar && (p.avisar.eventos || []).some(e => e.assunto === assunto)) sinalizarContato(p, "prazo", texto, assunto);
  }
  /* marcação desfeita (foi correção): o aviso pendente daquele tipo sai; o histórico fica */
  function retirarAviso(p, tipo) {
    const evs = (p.avisar && p.avisar.eventos) || [], fora = evs.filter(e => e.tipo === tipo);
    if (!fora.length) return;
    p.avisar = fora.length === evs.length ? null : { eventos: evs.filter(e => e.tipo !== tipo) };
    fora.forEach(e => track(p.code, "Avisar o cliente", e.texto, "aviso retirado"));
    save();
  }
  /* aplica os campos de data em obj, registra o que mudou; devolve quantos mudaram */
  function applyEdits(obj, data, labels, ref) {
    let n = 0;
    Object.keys(data).forEach(k => {
      const a = obj[k] == null ? "" : String(obj[k]), b = data[k] == null ? "" : String(data[k]);
      if (a !== b) { track(ref, labels[k] || k, fmtVal(k, obj[k]), fmtVal(k, data[k])); obj[k] = data[k]; n++; }
    });
    return n;
  }
  function histHtml(refs) {
    const rows = DB.hist.filter(h => refs.includes(h.ref) && histVisivel(h)).sort((a, b) => b.at.localeCompare(a.at));
    return `<div class="card"><table><tr><th>Quando</th><th>Quem</th><th>Registro</th><th>Campo</th><th>De</th><th>Para</th></tr>
      ${rows.map(h => `<tr><td class="small">${fmtDateTime(h.at)}</td><td>${esc(h.who)}</td><td class="code">${esc(h.ref)}</td><td>${esc(h.label)}</td><td class="muted" style="overflow-wrap:anywhere">${esc(h.from)}</td><td style="overflow-wrap:anywhere">${esc(h.to)}</td></tr>`).join("") || `<tr><td colspan="6" class="empty">Nenhuma alteração registrada ainda.</td></tr>`}</table>
      <p class="small muted">Cada mudança fica guardada com o nome de quem fez. Nada se perde.</p></div>`;
  }

  /* ---------- arquivar (nunca apagar) ---------- */
  /* campo: o que aparece no histórico quando o item arquivado não é o próprio cadastro (ex.: "Observação arquivada") */
  function arquivar(obj, ref, nome, after, campo = "Arquivado", trk, aviso) {
    modal(`Arquivar ${nome}`, `<p>Sai das listas e dos painéis, mas <b>nada é apagado</b>: o histórico continua guardado e dá para desarquivar a qualquer momento.</p>
      ${aviso ? `<div class="warn">${aviso}</div>` : ""}
      <label>Motivo (opcional)</label><input name="mot" placeholder="Ex.: cadastro duplicado, desistiu de vez">`, f => {
      const who = needActor(); if (!who) return false;
      const mot = f.mot.value.trim();
      obj.arq = { em: off(0), por: who, mot }; track(ref, campo, "não", mot ? `sim · ${mot}` : "sim", trk); save(); toast(`${nome} arquivado.`); after && after();
    }, "Arquivar");
  }
  /* registro com responsável que ainda está em aberto: orçamento em andamento, lead, cliente, projeto não concluído, tarefa não concluída */
  function emAbertoComResp(o) {
    if (!o || !o.resp) return false;
    if ("sit" in o) return o.sit !== "Concluída";
    if ("status" in o) return o.status === "aberta" || o.status === "a_fazer" || o.status === "andamento";
    return true;
  }
  function desarquivar(obj, ref, after, campo = "Arquivado") {
    if (!needActor()) return;
    const volta = () => { track(ref, campo, "sim", "não"); obj.arq = null; save(); toast("Desarquivado."); after && after(); };
    if (!emAbertoComResp(obj) || TEAM.includes(obj.resp)) return volta();
    /* a pessoa responsável foi desativada enquanto o registro estava arquivado: sem pessoa ativa, não volta */
    modal("Quem assume?", `<p><b>${esc(obj.resp)}</b> está desativada. Para voltar a trabalhar neste registro, escolha quem fica como responsável.</p>
      <label>Responsável</label><select name="resp">${opts(TEAM, "", "— escolha —")}</select>`, f => {
      if (!needActor()) return false;
      if (!TEAM.includes(f.resp.value)) { f.resp.focus(); toast("Escolha uma pessoa ativa para assumir."); return false; }
      track(ref, "Responsável", obj.resp, f.resp.value); obj.resp = f.resp.value;
      if ("vistaResp" in obj) obj.vistaResp = false; /* tarefa: a pessoa que assumiu ainda não viu */
      volta(); if (V.atualizarAvisos) V.atualizarAvisos();
    }, "Desarquivar");
  }
  function arqBanner(obj) { return obj.arq ? `<div class="warn" style="margin:0 0 12px">Arquivado em ${fmtDate(obj.arq.em)} por ${esc(obj.arq.por)}${obj.arq.mot ? ` · ${esc(obj.arq.mot)}` : ""}. Não aparece nas listas nem nos painéis.</div>` : ""; }

  /* ---------- pagamentos ----------
     O plano do orçamento (d.parcelas) é uma lista de parcelas: forma, valor e vencimento.
     Cada parcela recebe baixas (pagamentos). Baixa errada não se apaga: estorna. Tudo em centavos inteiros. */
  /* divide em n partes, a sobra de centavos vai um a um a partir da primeira */
  function dividir(total, n) {
    const c = cents(total), base = Math.floor(c / n), sobra = c - base * n;
    return Array.from({ length: n }, (_, i) => (base + (i < sobra ? 1 : 0)) / 100);
  }
  /* mesmo dia, limitado ao último dia do mês; sempre a partir da data original */
  function addMeses(s, k) {
    const [y, m, d] = s.slice(0, 10).split("-").map(Number);
    const t = m - 1 + k, ano = y + Math.floor(t / 12), mes = ((t % 12) + 12) % 12;
    return iso(new Date(ano, mes, Math.min(d, new Date(ano, mes + 1, 0).getDate())));
  }
  const dataOk = s => typeof s === "string" && /^\d{4}-\d\d-\d\d$/.test(s) && iso(parse(s)) === s;
  const baixasOk = p => (p.baixas || []).filter(b => !b.estorno);
  function pagoParcela(p) { return baixasOk(p).reduce((t, b) => t + cents(b.valor), 0) / 100; }
  const saldoCents = p => cents(p.valor) - cents(pagoParcela(p));
  /* cálculo interno: as regras usam este; o que sai em V (pgto) só responde a quem pode cobrar */
  function pgtoI(d) {
    const ps = d.parcelas || [], total = d.valor || 0;
    const plano = ps.reduce((t, p) => t + cents(p.valor), 0), pago = ps.reduce((t, p) => t + cents(pagoParcela(p)), 0), tc = cents(total);
    const status = tc > 0 && pago >= tc ? "total" : pago > 0 ? "parcial" : ps.length ? "nada" : "sem";
    const atrasadas = d.status === "ganha" ? ps.filter(p => saldoCents(p) > 0 && p.venc < off(0)).map(p => ({ n: p.n, saldo: saldoCents(p) / 100, dias: -daysFromToday(p.venc) })) : [];
    const prox = ps.filter(p => saldoCents(p) > 0 && p.venc >= off(0)).sort((a, b) => a.venc.localeCompare(b.venc))[0];
    return { status, total, pago: pago / 100, saldo: Math.max(0, tc - pago) / 100, plano: plano / 100, difere: ps.length > 0 && plano !== tc, atrasadas, proxima: prox ? { n: prox.n, saldo: saldoCents(prox) / 100, venc: prox.venc } : null };
  }
  const pgto = d => podeCobrar() ? pgtoI(d) : null;
  function pgtoTag(d) {
    if (!podeCobrar()) return "";
    const g = pgtoI(d), n = g.atrasadas.length;
    const t = { sem: ["cold", "Sem forma de pagamento"], nada: ["navy", "Nada pago"], parcial: ["media", "Pago parcialmente"], total: ["ok", "Pago"] }[g.status];
    return `<span class="tag ${t[0]}">${t[1]}</span>` + (n ? ` <span class="tag alta">${n} ${n > 1 ? "vencidas" : "vencida"}</span>` : "");
  }
  /* ex.: Pix 1x R$ 17.000,00 + Boleto 3x R$ 30.000,00 (soma por forma, na ordem em que aparecem) */
  function resumoForma(d) {
    const por = new Map();
    (d.parcelas || []).forEach(p => { const x = por.get(p.forma) || { n: 0, c: 0 }; x.n++; x.c += cents(p.valor); por.set(p.forma, x); });
    return [...por].map(([f, x]) => `${f} ${x.n}x ${money2(x.c / 100)}`).join(" + ");
  }
  const assinatura = ps => ps.map(p => `${p.forma}|${cents(p.valor)}|${p.venc}`).join(";");
  /* lista: [{ n?, forma, valor, venc }]. `n` aponta a parcela que já existia (mantém as baixas); sem `n` é nova.
     Valida tudo antes de mexer em qualquer coisa. */
  /* a condição combinada é informada por todos; depois de ganho e com parcelas, só quem pode cobrar muda */
  const formaTrancada = d => d.status === "ganha" && (d.parcelas || []).length > 0 && !podeCobrar();
  const podeMexerForma = d => !d.arq && (d.status === "aberta" || d.status === "ganha") && !formaTrancada(d);
  function salvarParcelas(d, lista) {
    if (!needActor()) return { ok: false, erro: "" };
    if (d.status !== "aberta" && d.status !== "ganha") return { ok: false, erro: "Só dá para combinar o pagamento de um orçamento em andamento ou ganho." };
    if (formaTrancada(d)) return { ok: false, erro: "Depois do orçamento ganho, só Cobrança e Diretoria mudam a forma de pagamento." };
    if (!Array.isArray(lista)) return { ok: false, erro: "Confira as parcelas." };
    if (d.status === "ganha" && !lista.length) return { ok: false, erro: "Um orçamento ganho precisa ter forma de pagamento." };
    const antes = d.parcelas || [], novas = [], usados = new Set();
    for (let i = 0; i < lista.length; i++) {
      const it = lista[i] || {}, ant = Number.isInteger(it.n) ? antes.find(p => p.n === it.n) : null, N = ant ? ant.n : i + 1;
      if (!FORMAS.includes(it.forma)) return { ok: false, erro: `Escolha a forma da parcela ${N}.` };
      const c = typeof it.valor === "number" || (typeof it.valor === "string" && it.valor.trim() !== "") ? cents(it.valor) : NaN;
      if (!Number.isFinite(c) || c <= 0 || !dataOk(it.venc)) return { ok: false, erro: `Confira o valor e o vencimento da parcela ${N}.` };
      if (ant && usados.has(ant.n)) return { ok: false, erro: `A parcela ${N} aparece mais de uma vez.` };
      if (ant) usados.add(ant.n);
      novas.push({ ant, forma: it.forma, valor: c / 100, venc: it.venc });
    }
    const soma = novas.reduce((t, p) => t + cents(p.valor), 0);
    if (novas.length && soma !== cents(d.valor)) return { ok: false, erro: `As parcelas somam ${money2(soma / 100)} e o orçamento é ${money2(d.valor)}.` };
    for (const a of antes) if ((a.baixas || []).length && !usados.has(a.n)) return { ok: false, erro: baixasOk(a).length ? `A parcela ${a.n} já tem pagamento registrado.` : `A parcela ${a.n} tem um pagamento estornado no histórico e não pode ser removida.` };
    for (const p of novas) if (p.ant && cents(p.valor) < cents(pagoParcela(p.ant))) return { ok: false, erro: `A parcela ${p.ant.n} já tem pagamento registrado.` };
    const ordem = novas.map((p, i) => [p, i]).sort((a, b) => a[0].venc.localeCompare(b[0].venc) || a[1] - b[1]).map(x => x[0]);
    /* parcela que já existia mantém tudo o que tem (baixas, cobrança, ...): só n, forma, valor e vencimento mudam */
    const depois = ordem.map((p, i) => Object.assign({}, p.ant || {}, { n: i + 1, forma: p.forma, valor: p.valor, venc: p.venc, baixas: p.ant ? p.ant.baixas || [] : [] }));
    const de = resumoForma(d), mudou = assinatura(antes) !== assinatura(depois), restrito = d.status === "ganha" && antes.length > 0;
    d.parcelas = depois;
    if (mudou) { const para = resumoForma(d); track(d.id, "Forma de pagamento", de, para === de ? `${para} · vencimentos alterados` : para, restrito ? { restrito: "cobranca" } : null); }
    save();
    return { ok: true };
  }
  const MSG_RECEBER = "Só Cobrança e Diretoria registram recebimentos.";
  /* visto = { venc, valor } da parcela que a janela mostrou: se a parcela n de hoje é outra (renumerada em outra aba), recusa */
  const MSG_VISTO = "As parcelas mudaram enquanto esta janela estava aberta. Feche e abra de novo.";
  const vistoOk = (p, v) => !v || (p.venc === v.venc && cents(p.valor) === cents(v.valor));
  function registrarBaixa(d, n, x) {
    if (!needActor()) return { ok: false, erro: "" };
    if (!podeCobrar()) return { ok: false, erro: MSG_RECEBER };
    const who = actor(), a = x || {};
    if (d.status !== "ganha") return { ok: false, erro: "Só orçamento ganho recebe pagamento." };
    if (pgtoI(d).difere) return { ok: false, erro: "As parcelas não batem com o valor do orçamento. Ajuste a forma de pagamento antes de registrar." };
    const p = (d.parcelas || []).find(q => q.n === n);
    if (!p) return { ok: false, erro: "Parcela não encontrada." };
    if (!vistoOk(p, a.visto)) return { ok: false, erro: MSG_VISTO };
    const c = typeof a.valor === "number" || (typeof a.valor === "string" && a.valor.trim() !== "") ? cents(a.valor) : NaN;
    if (!Number.isFinite(c) || c <= 0) return { ok: false, erro: "Informe o valor recebido." };
    if (c > saldoCents(p)) return { ok: false, erro: `O valor passa do saldo da parcela (${money2(saldoCents(p) / 100)}).` };
    const em = a.em == null ? off(0) : a.em;
    if (!dataOk(em)) return { ok: false, erro: "Informe a data do recebimento." };
    if (em > off(0)) return { ok: false, erro: "A data do recebimento não pode ser futura." };
    const forma = a.forma == null ? p.forma : a.forma;
    if (!FORMAS.includes(forma)) return { ok: false, erro: "Escolha a forma do pagamento." };
    const id = Math.max(0, ...d.parcelas.flatMap(q => (q.baixas || []).map(b => b.id))) + 1;
    (p.baixas || (p.baixas = [])).push({ id, em, valor: c / 100, forma, por: who, estorno: null });
    track(d.id, `Pagamento da parcela ${n}`, "—", `${money2(c / 100)} · ${forma} · ${fmtDate(em)}`, { restrito: "cobranca" });
    save();
    return { ok: true };
  }
  function estornarBaixa(d, n, baixaId) {
    if (!needActor()) return { ok: false, erro: "" };
    if (!podeCobrar()) return { ok: false, erro: MSG_RECEBER };
    const p = (d.parcelas || []).find(q => q.n === n), b = p && (p.baixas || []).find(x => x.id === baixaId);
    if (!b || b.estorno) return { ok: false, erro: "Pagamento não encontrado." };
    b.estorno = { em: off(0), por: actor() };
    track(d.id, `Pagamento da parcela ${n}`, `${money2(b.valor)} · ${b.forma} · ${fmtDate(b.em)}`, "estornado", { restrito: "cobranca" });
    save();
    return { ok: true };
  }
  /* cobrança: a parcela guarda quando foi cobrada, por quem e o link (p.cobrada = { em, por, link } ou nada). Cobrar de novo substitui; o histórico guarda a anterior. */
  function registrarCobranca(d, n, x) {
    if (!needActor()) return { ok: false, erro: "" };
    if (!podeCobrar()) return { ok: false, erro: "Só Cobrança e Diretoria registram cobranças." };
    const a = x || {};
    if (d.status !== "ganha" || d.arq) return { ok: false, erro: "Só orçamento ganho e não arquivado tem cobrança." };
    const p = (d.parcelas || []).find(q => q.n === n);
    if (!p) return { ok: false, erro: "Parcela não encontrada." };
    if (!vistoOk(p, a.visto)) return { ok: false, erro: MSG_VISTO };
    if (saldoCents(p) <= 0) return { ok: false, erro: "Essa parcela já está paga: não há o que cobrar." };
    const em = a.em == null ? off(0) : a.em;
    if (!dataOk(em)) return { ok: false, erro: "Informe a data da cobrança." };
    if (em > off(0)) return { ok: false, erro: "A data da cobrança não pode ser futura." };
    const link = a.link == null ? "" : String(a.link).trim();
    if (link) { let url = null; try { url = new URL(link); } catch (e) { url = null; }
      if (!/^https:\/\/\S+$/i.test(link) || !url || url.protocol !== "https:") return { ok: false, erro: "O link da cobrança precisa começar com https:// e ser um endereço válido." }; }
    const who = actor(), ant = p.cobrada;
    p.cobrada = { em, por: who, link };
    const pr = d.projeto && projeto(d.projeto); if (pr) sinalizarContato(pr.p, "cobranca", `Cobrança da parcela ${n} registrada`); /* sem valor nem link: só para quem cobra */
    track(d.id, `Cobrança da parcela ${n}`, ant ? `${fmtDate(ant.em)} · ${ant.por}${ant.link ? " · " + ant.link : ""}` : "—", `${fmtDate(em)} · ${who}${link ? " · " + link : ""}`, { restrito: "cobranca" });
    save();
    return { ok: true };
  }
  /* valor de ganho com parcelas mudou e a soma não bate: texto do aviso (só fala de pagamento quem pode cobrar já sabe; os outros só são avisados de que a Cobrança precisa agir) */
  function avisoValor(d, antes) {
    if (cents(antes) === cents(d.valor) || d.status !== "ganha" || !(d.parcelas || []).length || !pgtoI(d).difere) return null;
    return podeCobrar() ? "Valor alterado. Ajuste a forma de pagamento: as parcelas não somam o novo valor." : "Valor alterado. Avise a Cobrança: a forma de pagamento precisa ser ajustada.";
  }
  const ganhosAtivos = () => DB.deals.filter(d => d.status === "ganha" && ativo(d));
  /* dinheiro que entrou continua contando mesmo que a venda seja cancelada depois */
  function recebimentos() { return podeCobrar() ? DB.deals.filter(d => (d.status === "ganha" || d.status === "cancelada") && ativo(d)).flatMap(d => (d.parcelas || []).flatMap(p => baixasOk(p).map(b => ({ d, p, b })))) : []; }
  function aReceber() { return podeCobrar() ? ganhosAtivos().flatMap(d => (d.parcelas || []).filter(p => saldoCents(p) > 0).map(p => ({ d, p, saldo: saldoCents(p) / 100 }))) : []; }
  /* parcelas ainda sem cobrança, vencidas ou vencendo em até DB.alertas.cobranca dias (dias < 0 = vencida), por vencimento */
  function cobrancasPendentes() {
    if (!podeCobrar()) return [];
    const lim = DB.alertas && DB.alertas.cobranca != null ? DB.alertas.cobranca : 7;
    return ganhosAtivos().flatMap(d => (d.parcelas || []).filter(p => !p.cobrada && saldoCents(p) > 0).map(p => ({ d, p, dias: daysFromToday(p.venc) })))
      .filter(x => x.dias <= lim).sort((a, b) => a.p.venc.localeCompare(b.p.venc) || a.d.id.localeCompare(b.d.id) || a.p.n - b.p.n);
  }

  /* ---------- regras de atenção, separadas por área ---------- */
  const SEV = { Alta: 3, "Média": 2, Baixa: 1 };
  function alerts(ar) {
    const out = [];
    const push = (c, sev, reason, days, href) => { if (c && ativo(c)) out.push({ c, sev, reason, days, href }); };
    if (ar === "comercial") {
      openDeals().forEach(d => {
        const c = client(d.clientId);
        const age = semRetorno(d);
        if (age) {
          push(c, "Média", `Orçamento ${d.id} enviado sem retorno há ${age} dias`, age, `orcamento.html?id=${d.id}`);
        }
      });
      if (podeCobrar()) ganhosAtivos().filter(d => pgtoI(d).difere).forEach(d => push(client(d.clientId), "Alta", `As parcelas do ${d.id} não somam o valor do orçamento`, 0, `orcamento.html?id=${d.id}&tab=pag`));
      if (podeCobrar()) ganhosAtivos().forEach(d => pgtoI(d).atrasadas.forEach(x => push(client(d.clientId), "Alta", `Parcela ${x.n} do ${d.id} vencida há ${x.dias} ${x.dias === 1 ? "dia" : "dias"}`, x.dias, `orcamento.html?id=${d.id}&tab=pag`)));
      DB.clients.filter(ativo).forEach(c => { const p = pausa(c);
        if (p && p.retomar && daysFromToday(p.retomar) <= 0) push(c, "Baixa", `Prospect ${p.kind} para retomar desde ${fmtDate(p.retomar)}`, -daysFromToday(p.retomar), `leads.html?aba=${p.kind === "perdido" ? "perdidos" : "congelados"}`); });
    } else {
      allProjects().forEach(p => {
        const c = client(p.obra.clientId);
        if (semContrato(p)) { const age = -daysFromToday(p.criado); if (age > DB.alertas.contratoPendente) push(c, "Média", `Projeto ${p.code} sem contrato assinado há ${age} dias`, age, `projeto.html?id=${p.code}`); }
        if (p.sit === "Aguardando agendamento" && p.contrato) { const age = -daysFromToday(p.contrato > p.criado ? p.contrato : p.criado); if (age > DB.alertas.semAgendamento) push(c, "Alta", `Projeto ${p.code} sem agendamento há ${age} dias após o contrato`, age, `projeto.html?id=${p.code}`); }
        if (p.sit === "Em andamento") { const age = -daysFromToday(lastEtapa(p)); if (age > DB.alertas.etapaParada) push(c, "Média", `Projeto ${p.code} sem avanço de etapa há ${age} dias`, age, `projeto.html?id=${p.code}`); }
      });
      etapasAtrasadas().forEach(x => push(client(x.p.obra.clientId), "Média", `Etapa «${x.e.nome}» do projeto ${x.p.code} atrasada há ${x.dias} ${x.dias === 1 ? "dia" : "dias"}`, x.dias, `projeto.html?id=${x.p.code}`));
      DB.clients.filter(c => isClient(c) && ativo(c)).forEach(c => {
        const done = allProjects().filter(p => p.obra.clientId === c.id && p.concluido).map(p => p.concluido).sort().pop();
        if (!done) return; const age = -daysFromToday(done); const touch = lastTouch(c.id);
        if (age >= DB.alertas.posSemContato && age <= 180 && (!touch || touch <= done)) push(c, "Baixa", `Pós-venda sem contato: serviço concluído há ${age} dias`, age, `cliente.html?id=${c.id}`);
      });
    }
    DB.contatos.filter(x => ativo(x) && ehReuniao(x) && (x.area || "comercial") === ar).forEach(x => {
      const age = -daysFromToday(x.at);
      if (!x.text.trim() && age >= DB.alertas.reuniaoSemNotas) push(client(x.clientId), "Baixa", `Reunião de ${fmtDate(x.at)} sem anotações`, age, `cliente.html?id=${x.clientId}&tab=contatos`);
    });
    const by = new Map();
    out.forEach(a => { const cur = by.get(a.c.id); if (!cur || SEV[a.sev] > SEV[cur.sev] || (SEV[a.sev] === SEV[cur.sev] && a.days > cur.days)) by.set(a.c.id, Object.assign({ count: (cur ? cur.count : 0) + 1 }, a)); else cur.count++; });
    return [...by.values()].sort((a, b) => SEV[b.sev] - SEV[a.sev] || b.days - a.days);
  }

  /* ---------- layout ---------- */
  function layout(active, title, subtitle, actionsHtml, opt) {
    load();
    AREA = AREA_OF[active] || (opt && opt.area) || lastArea();
    localStorage.setItem(KEY + "-area", AREA);
    { const m = member(); if (m && m.ultimaArea !== AREA) { m.ultimaArea = AREA; save(); } }
    document.title = title + " · Viktra CRM (protótipo)";
    const me = member() || { nome: "", admin: false, diretoria: false };
    document.body.innerHTML = `
      <div class="shell">
        <header class="topbar"><img src="assets/logo-branca.svg" alt="Viktra"><span>${AREAS[AREA].label}</span></header>
        <aside class="side" id="menu">
          <div class="logo"><img src="assets/logo-branca.svg" alt="Viktra"></div>
          <div class="areas" role="tablist" aria-label="Área">${Object.entries(AREAS).map(([k, a]) => `<a href="${a.home}" class="${k === AREA ? "on" : ""}" role="tab" aria-selected="${k === AREA}">${a.label}</a>`).join("")}</div>
          <nav>${AREAS[AREA].nav.filter(n => n[2] !== "dir" || me.diretoria).map(([h, l]) => `<a href="${h}" class="${h === AREAS[AREA].home ? "home" : ""} ${h === active ? "on" : ""}">${l}</a>`).join("")}</nav>
          <div class="who" id="me">
            <div class="me-name">${esc(me.nome)}</div><div class="me-role">${esc(me.nome ? perfil(me) : "")}</div>
            ${me.admin || me.diretoria ? `<a class="theme-btn" href="equipe.html">⚙ Equipe e acessos</a>` : ""}
            <button type="button" class="theme-btn" id="sair">Sair</button>
            <button type="button" class="theme-btn" id="theme"></button>
            <button type="button" class="theme-btn" id="help">? Como usar esta tela</button>
          </div>
        </aside>
        <div class="main">
          <div class="proto"><span>PROTÓTIPO · dados fictícios · nada aqui é salvo no servidor</span><span class="live" id="live" hidden title="No sistema real, as listas se atualizam sozinhas a cada 20 segundos enquanto a aba está aberta na tela.">● Ao vivo · atualiza sozinho</span><button id="reset" title="Apaga as alterações feitas neste navegador">Restaurar dados de exemplo</button></div>
          <div class="content">
            <div class="pagehead"><div><div class="crumb">${AREAS[AREA].label}</div><h1>${esc(title)}</h1>${subtitle ? `<p class="muted">${subtitle}</p>` : ""}</div><div class="actions">${actionsHtml || ""}</div></div>
            <div id="page"></div>
          </div>
        </div>
        <nav class="tabbar" aria-label="Atalhos">${ATALHOS[AREA].map(h => `<a href="${h}" class="${h === active ? "on" : ""}">${AREAS[AREA].nav.find(n => n[0] === h)[1]}</a>`).join("")}<button type="button" id="menu-btn" aria-controls="menu" aria-expanded="false">Menu</button></nav>
      </div>`;
    document.getElementById("sair").onclick = () => logout();
    const shell = document.querySelector(".shell"), mb = document.getElementById("menu-btn");
    const abreMenu = sim => { shell.classList.toggle("menu-aberto", sim); mb.setAttribute("aria-expanded", sim); mb.textContent = sim ? "Fechar" : "Menu"; };
    mb.onclick = () => abreMenu(!shell.classList.contains("menu-aberto"));
    document.addEventListener("keydown", e => { if (e.key === "Escape" && shell.classList.contains("menu-aberto")) abreMenu(false); });
    document.getElementById("help").addEventListener("click", () => abreMenu(false));
    const pg = document.getElementById("page");
    new MutationObserver(() => { rotularTabelas(pg); botaoFiltros(pg); }).observe(pg, { childList: true, subtree: true });
    const tb = document.getElementById("theme");
    const label = () => { const dark = theme() === "dark"; tb.textContent = dark ? "☀ Modo claro" : "☾ Modo escuro"; tb.setAttribute("aria-pressed", dark); };
    tb.onclick = () => { const t = theme() === "dark" ? "light" : "dark"; localStorage.setItem(THEME_KEY, t); applyTheme(t); label(); };
    label();
    document.getElementById("reset").onclick = () => { if (confirm("Apagar as alterações feitas neste navegador e voltar aos dados de exemplo?")) reset(); };
    if (V.atualizarAvisos) V.atualizarAvisos(); /* número de tarefas ao lado de "Hoje" (tarefas.js) */
    return document.getElementById("page");
  }
  /* atalhos da barra de baixo no telefone; o resto fica em Menu */
  const ATALHOS = { comercial: ["hoje.html", "orcamentos.html", "leads.html"], posvenda: ["pv-hoje.html", "projetos.html", "clientes.html"] };
  /* no telefone as tabelas viram cartões (style.css): cada célula leva o nome da sua coluna */
  function rotularTabelas(root) {
    root.querySelectorAll("table:not(.metas-hist)").forEach(t => {
      const cab = t.rows[0]; if (!cab || !cab.querySelector("th")) return;
      const nomes = [...cab.cells].flatMap(c => Array(c.colSpan).fill(c.textContent.replace(/[↑↓▲▼]/g, "").trim()));
      t.classList.add("cartoes"); cab.classList.add("cab");
      [...t.rows].slice(1).forEach(tr => { let col = 0; [...tr.cells].forEach(td => { if (td.colSpan === 1) td.dataset.l = nomes[col] || ""; col += td.colSpan; }); });
    });
  }
  /* no telefone só a busca fica à vista; os outros filtros abrem por este botão, que diz quantos estão em uso */
  let filtrosAbertos = false;
  function botaoFiltros(root) {
    root.querySelectorAll(".filters").forEach(f => {
      f.classList.toggle("aberto", filtrosAbertos);
      if (f.querySelector(".filtrar") || !f.querySelector(":scope > div:not(.grow) select")) return;
      const b = document.createElement("button");
      b.type = "button"; b.className = "btn ghost sm filtrar";
      const rotulo = () => { const n = [...f.querySelectorAll("select")].filter(s => s.selectedIndex > 0).length; b.textContent = filtrosAbertos ? "Fechar filtros" : n ? `Filtros (${n} em uso)` : "Filtros"; b.setAttribute("aria-expanded", filtrosAbertos); };
      b.onclick = () => { filtrosAbertos = !filtrosAbertos; f.classList.toggle("aberto", filtrosAbertos); rotulo(); };
      f.addEventListener("change", rotulo);
      rotulo(); f.appendChild(b);
    });
  }
  /* "Todos | Meus" no cabeçalho */
  function scopeHtml() { return `<div class="seg" role="group" aria-label="Escopo"><button data-s="todos" class="on">Todos</button><button data-s="meus">Meus</button></div>`; }
  function bindScope(render) {
    const st = { v: "todos" };
    document.querySelectorAll("[data-s]").forEach(b => b.onclick = () => {
      st.v = b.dataset.s; document.querySelectorAll("[data-s]").forEach(x => x.classList.toggle("on", x === b)); render();
    });
    window.onActorChange = render;
    return r => st.v === "todos" || r === actor();
  }
  function toast(msg) { const t = document.createElement("div"); t.className = "toast"; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 5200); }
  function modal(title, bodyHtml, onSave, saveLabel) {
    const bg = document.createElement("div"); bg.className = "modal-bg";
    bg.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><h2>${esc(title)}</h2><form>${bodyHtml}<div class="foot"><button type="button" class="btn ghost" data-x>${onSave ? "Cancelar" : "Fechar"}</button>${onSave ? `<button class="btn">${saveLabel || "Salvar"}</button>` : ""}</div></form></div>`;
    const close = () => { bg.remove(); document.removeEventListener("keydown", k); };
    function k(e) { if (e.key === "Escape" && bg === [...document.querySelectorAll(".modal-bg")].pop()) close(); }
    bg.querySelector("[data-x]").onclick = close;
    bg.addEventListener("mousedown", e => { if (e.target === bg) close(); });
    document.addEventListener("keydown", k);
    bg.querySelector("form").onsubmit = e => { e.preventDefault(); if (onSave && onSave(bg.querySelector("form")) !== false) close(); };
    document.body.appendChild(bg);
    const f = bg.querySelector("input,select,textarea"); if (f) f.focus();
    return bg;
  }
  function needActor() { if (actor()) return actor(); logout(); return null; }

  /* ---------- formulários compartilhados ---------- */
  /* possíveis duplicados entre prospects/clientes e também entre leads */
  function similares(nome, tel, selfId, lista) {
    const t = digits(tel), toks = fold(nome).split(/\s+/).filter(w => w.length > 2 && !["exemplo", "ltda", "da", "de", "dos"].includes(w));
    return (lista || DB.clients).filter(c => c.id !== selfId && ativo(c)).map(c => {
      const why = [];
      if (t.length >= 8 && digits(c.tel).endsWith(t.slice(-8))) why.push("mesmo telefone");
      const ct = fold(c.nome).split(/\s+/); const hit = toks.filter(w => ct.includes(w)).length;
      if (toks.length && hit >= Math.min(2, toks.length)) why.push("nome parecido");
      return { c, why };
    }).filter(x => x.why.length);
  }
  const CLIENT_LABELS = { nome: "Nome", pessoa: "Pessoa", doc: "CPF/CNPJ", tel: "Telefone", email: "E-mail", cidade: "Cidade", end: "Endereço", origem: "Origem", resp: "Responsável", nota: "Observações" };
  /* cria o prospect (sem save nem toast): usado por clientForm e pelo "Gerar orçamento" */
  function criarProspect(data) {
    const nc = Object.assign({ id: Math.max(...DB.clients.map(x => x.id)) + 1, psp: "PSP-" + (++DB.seq.psp), cli: null, desde: off(0), arq: null }, data);
    DB.clients.push(nc); track(nc.psp, "Cadastro", "—", "criado"); return nc;
  }
  function clientForm(c, after) {
    const isNew = !c; c = c || { nome: "", pessoa: "PF", doc: "", tel: "", email: "", cidade: "São Carlos", end: "", origem: "Indicação", resp: actor() || "João", nota: "" };
    const bg = modal(isNew ? "Novo prospect" : `Editar ${code(c)} · ${c.nome}`, `
      ${isNew ? `<p class="small muted">Só o nome é obrigatório. CPF/CNPJ só é exigido quando o orçamento é ganho.</p>` : ""}
      <label>Nome</label><input name="nome" required value="${esc(c.nome)}">
      <div class="grid g2"><div><label>Pessoa</label><select name="pessoa">${opts(["PF", "PJ"], c.pessoa)}</select></div><div><label>CPF / CNPJ</label><input name="doc" value="${esc(c.doc)}"></div></div>
      <div class="grid g2"><div><label>Telefone</label><input name="tel" value="${esc(c.tel)}" placeholder="(16) 9…"></div><div><label>E-mail</label><input name="email" type="email" value="${esc(c.email)}"></div></div>
      <div class="grid g2"><div><label>Cidade</label><input name="cidade" value="${esc(c.cidade)}"></div><div><label>Endereço para contato</label><input name="end" value="${esc(c.end)}"></div></div>
      <div class="grid g2"><div><label>Origem</label><select name="origem">${opts(ORIGENS, c.origem)}</select></div><div><label>Responsável</label><select name="resp">${optsPessoa(c.resp)}</select></div></div>
      <label>Observações</label><textarea name="nota" style="min-height:70px">${esc(c.nota)}</textarea>
      <div id="dup"></div>`, f => {
      const who = needActor(); if (!who) return false;
      if (!c.arq && !TEAM.includes(f.resp.value)) { f.resp.focus(); toast(MSG_PESSOA); return false; } /* arquivado mantém a pessoa de antes */
      const data = {}; Object.keys(CLIENT_LABELS).forEach(k => { data[k] = f[k].value.trim(); });
      if (isNew) {
        const nc = criarProspect(data); save(); toast(`${nc.nome} cadastrado como ${nc.psp}.`); after && after(nc);
      } else {
        const n = applyEdits(c, data, CLIENT_LABELS, code(c)); save(); toast(n ? `${n} campo(s) alterado(s).` : "Nada foi alterado."); after && after(c);
      }
    }, isNew ? "Cadastrar" : "Salvar alterações");
    const f = bg.querySelector("form"), dup = bg.querySelector("#dup");
    const check = () => { dup.innerHTML = dupHtml(f.nome.value, f.tel.value, isNew ? null : c.id, null); };
    f.nome.oninput = f.tel.oninput = check;
  }

  function dupHtml(nome, tel, selfClient, selfLead) {
    const s = similares(nome, tel, selfClient), sl = similares(nome, tel, selfLead, DB.leads);
    if (!s.length && !sl.length) return "";
    return `<div class="warn"><b>Possível duplicado.</b> Confira antes de salvar (você pode salvar mesmo assim):${s.slice(0, 4).map(x => `<div>· <a href="cliente.html?id=${x.c.id}" target="_blank">${esc(x.c.nome)}</a> <span class="code">${esc(code(x.c))}</span> ${x.c.cli ? "(já é cliente)" : "(já é prospect)"} — ${x.why.join(" e ")} (${esc(x.c.tel)})</div>`).join("")}
      ${sl.slice(0, 4).map(x => `<div>· ${esc(x.c.nome)} <span class="code">${esc(x.c.id)}</span> (lead) — ${x.why.join(" e ")} (${esc(x.c.tel)})</div>`).join("")}
      ${s.length ? `<div class="small" style="margin-top:4px">Se for a mesma pessoa, use o cadastro existente: abra a página dela e crie um novo orçamento.</div>` : ""}</div>`;
  }

  /* ---------- leads: entram aqui e SAEM quando viram prospect ---------- */
  const LEAD_LABELS = { nome: "Nome", pessoa: "Pessoa", tel: "Telefone", email: "E-mail", cidade: "Cidade", origem: "Origem", interesse: "Interesse", resp: "Responsável", prox: "Próximo contato", nota: "Observações" };
  function leadForm(l, after) {
    const isNew = !l; l = l || { nome: "", pessoa: "PF", tel: "", email: "", cidade: "São Carlos", origem: "Instagram", interesse: "", resp: actor() || "João", prox: off(0), nota: "" };
    const bg = modal(isNew ? "Novo lead" : `Editar ${l.id} · ${l.nome}`, `
      ${isNew ? `<p class="small muted">Lead é um contato que ainda não foi qualificado. Basta o nome e um jeito de falar com ele. Quando virar prospect, ele sai da lista de Leads.</p>` : ""}
      <label>Nome</label><input name="nome" required value="${esc(l.nome)}">
      <div class="grid g2"><div><label>Pessoa</label><select name="pessoa">${opts(["PF", "PJ"], l.pessoa)}</select></div><div><label>Telefone</label><input name="tel" value="${esc(l.tel)}" placeholder="(16) 9…"></div></div>
      <div class="grid g2"><div><label>E-mail</label><input name="email" type="email" value="${esc(l.email)}"></div><div><label>Cidade</label><input name="cidade" value="${esc(l.cidade)}"></div></div>
      <div class="grid g3"><div><label>Origem</label><select name="origem">${opts(ORIGENS, l.origem)}</select></div><div><label>Interesse</label><select name="interesse">${opts(Object.keys(SETORES), l.interesse, "Ainda não sabe")}</select></div><div><label>Responsável</label><select name="resp">${optsPessoa(l.resp)}</select></div></div>
      <label>Próximo contato</label><input type="date" name="prox" value="${l.prox || ""}">
      <label>Observações</label><textarea name="nota" style="min-height:70px">${esc(l.nota)}</textarea>
      <div id="dup"></div>`, f => {
      const who = needActor(); if (!who) return false;
      if (!isNew && !DB.leads.includes(l)) { toast(MSG_OUTRA_ABA); return; } /* outra aba já converteu este lead */
      if (!l.arq && !TEAM.includes(f.resp.value)) { f.resp.focus(); toast(MSG_PESSOA); return false; }
      const data = {}; Object.keys(LEAD_LABELS).forEach(k => { data[k] = f[k].value.trim(); }); data.prox = data.prox || null;
      if (isNew) {
        const nl = Object.assign({ id: "LEAD-" + String(++DB.seq.lead).padStart(3, "0"), criado: off(0), contatos: [], arq: null }, data);
        DB.leads.push(nl); track(nl.id, "Lead", "—", "criado"); save(); toast(`${nl.nome} cadastrado como ${nl.id}.`); after && after(nl);
      } else { const n = applyEdits(l, data, LEAD_LABELS, l.id); save(); toast(n ? `${n} campo(s) alterado(s).` : "Nada foi alterado."); after && after(l); }
    }, isNew ? "Cadastrar lead" : "Salvar alterações");
    const f = bg.querySelector("form"), dup = bg.querySelector("#dup");
    f.nome.oninput = f.tel.oninput = () => { dup.innerHTML = dupHtml(f.nome.value, f.tel.value, null, isNew ? null : l.id); };
  }
  function leadContact(l, after) {
    modal(`Registrar contato · ${l.nome}`, `<p class="muted small">${esc(l.id)} · lead</p>
      <label>Como foi o contato</label><select name="kind">${opts(["Ligação", "WhatsApp", "E-mail", "Reunião"])}</select>
      <label>O que foi conversado</label><textarea name="text" required></textarea>
      <label>Próximo contato</label><input type="date" name="prox" value="${off(3)}">
      <p class="note">Se o contato mostrou que existe um serviço para orçar, use <b>Virar prospect</b>.</p>`, f => {
      const who = needActor(); if (!who) return false;
      if (!DB.leads.includes(l)) { toast(MSG_OUTRA_ABA); return; } /* outra aba já converteu este lead */
      l.contatos.push({ at: off(0), kind: f.kind.value, text: f.text.value.trim(), by: who });
      if ((l.prox || "") !== f.prox.value) { track(l.id, "Próximo contato", fmtVal("prox", l.prox), fmtVal("prox", f.prox.value)); l.prox = f.prox.value || null; }
      save(); toast("Contato registrado."); after && after();
    });
  }
  /* lead → prospect: cria o PSP com os dados e os contatos do lead, e o lead SAI da lista */
  function converterLead(l, after, comOrc) {
    modal(`Virar prospect · ${l.nome}`, `
      <p>O lead <span class="code">${esc(l.id)}</span> vira o prospect <span class="code">PSP-${DB.seq.psp + 1}</span> e <b>sai da lista de Leads</b>. Os dados e os ${l.contatos.length} contato(s) registrados passam para o prospect.</p>
      <label class="inline"><input type="checkbox" name="orc" ${comOrc ? "checked" : ""}> Abrir o primeiro orçamento agora</label>
      <p class="note">Orçamento só existe para prospect. Por isso, criar um orçamento a partir de um lead faz a conversão.</p>`, f => {
      const who = needActor(); if (!who) return false;
      /* antes de criar qualquer coisa: o lead ainda precisa estar na lista (outra aba pode ter convertido) */
      const pos = DB.leads.indexOf(l);
      if (pos === -1 || DB.clients.some(x => x.lead === l.id)) { toast(MSG_OUTRA_ABA); return; }
      const nc = { id: Math.max(...DB.clients.map(x => x.id)) + 1, nome: l.nome, pessoa: l.pessoa, tel: l.tel, email: l.email, doc: "", end: "", cidade: l.cidade, psp: "PSP-" + (++DB.seq.psp), cli: null,
        resp: l.resp, origem: l.origem, desde: off(0), nota: l.nota, lead: l.id, leadDesde: l.criado, arq: null };
      DB.clients.push(nc);
      DB.tasks.filter(t => t.ref && t.ref.tipo === "lead" && t.ref.id === l.id).forEach(t => { /* as tarefas do lead vão junto */
        t.ref = { tipo: "cliente", id: nc.id };
        track(nc.psp, "Tarefa", "—", `veio do ${l.id}: ${t.t}`); track(l.id, "Tarefa", "—", `levada para o prospect ${nc.psp}: ${t.t}`);
      });
      l.contatos.forEach(x => criarContato({ clientId: nc.id, at: x.at, kind: x.kind, text: x.text, by: x.by, team: [x.by] }));
      track(l.id, "Virou prospect", "—", nc.psp); track(nc.psp, "Cadastro", "—", `criado a partir do ${l.id}`);
      DB.leads.splice(pos, 1); save();
      toast(`${l.id} virou o prospect ${nc.psp} e saiu da lista de Leads.`);
      const orc = f.orc.checked;
      after && after(nc, orc);
      if (orc) setTimeout(() => dealForm(nc.id, null, d => { location.href = "orcamento.html?id=" + d.id; }, l.interesse ? { setor: l.interesse } : null), 0);
    }, "Virar prospect");
  }

  /* novo empreendimento (local) dentro de outro formulário */
  const novoLocalHtml = c => `<div id="novo-local" class="hidden"><div class="grid g2"><div><label>Endereço do novo local</label><input name="l_end" placeholder="Rua, número – bairro"></div><div><label>Cidade</label><input name="l_cidade" value="${esc(c.cidade)}"></div></div>
    <label>Tipo</label><select name="l_tipo">${opts(TIPOS_OBRA, c.pessoa === "PJ" ? "Comercial" : "Residencial")}</select></div>`;
  function criarLocal(c, end, cidade, tipo) {
    const o = { id: "EMP-" + String(++DB.seq.emp).padStart(3, "0"), obr: null, clientId: c.id, end, cidade, tipo, desde: off(0), virouObra: null, arq: null, projetos: [] };
    DB.locais.push(o); track(o.id, "Empreendimento", "—", "criado"); return o;
  }
  function localOpts(c, sel, blank) { return opts(DB.locais.filter(o => o.clientId === c.id && (ativo(o) || o.id === sel)).map(o => [o.id, localLabel(o)]).concat([["__novo", "+ Novo empreendimento (outro endereço)"]]), sel, blank); }
  function bindNovoLocal(bg) { const f = bg.querySelector("form"), nv = bg.querySelector("#novo-local"); const tog = () => nv.classList.toggle("hidden", f.local.value !== "__novo"); f.local.addEventListener("change", tog); tog(); }
  /* lê o campo "local" de um formulário; cria o empreendimento se for novo. undefined = erro */
  function lerLocal(f, c) {
    if (f.local.value !== "__novo") return f.local.value || null;
    if (!f.l_end.value.trim()) { f.l_end.focus(); toast("Informe o endereço do novo local."); return undefined; }
    return criarLocal(c, f.l_end.value.trim(), f.l_cidade.value.trim(), f.l_tipo.value).id;
  }

  const DEAL_LABELS = { titulo: "Título", setor: "Setor", tipo: "Tipo", stage: "Etapa", temp: "Temperatura", prio: "Prioridade", valor: "Valor", link: "Link do Drive", orcEnviado: "Enviado ao cliente em", estrategia: "Estratégia de fechamento", resp: "Responsável", local: "Local" };
  const TEMPS = ["Quente", "Morno", "Frio"];
  /* orçamento em andamento: responsável e temperatura. o.campos limita o que se confere (a temperatura só se exige em Em negociação).
     Devolve o primeiro problema, na ordem resp, temp; campo = nome do campo do formulário */
  function validarAtivo(v, o) {
    o = o || {}; const campos = o.campos || ["resp", "temp"], txt = x => String(x == null ? "" : x).trim(), er = (campo, erro) => ({ ok: false, erro, campo });
    if (campos.includes("resp")) { if (!txt(v.resp)) return er("resp", "Escolha o responsável."); if (!TEAM.includes(v.resp)) return er("resp", "O responsável precisa ser uma pessoa ativa da equipe."); }
    if (campos.includes("temp") && !TEMPS.includes(v.temp)) return er("temp", "Escolha a temperatura: Quente, Morno ou Frio.");
    return { ok: true, erro: "", campo: "" };
  }
  const tempSelect = sel => `<select name="temp">${opts(TEMPS, sel, TEMPS.includes(sel) ? null : "— escolha —")}</select>`;
  const ROT_TEMP = `Temperatura <span class="muted small">(interesse do cliente)</span>`;
  /* grava a mudança de etapa: a temperatura só existe em Em negociação; ao entrar nela, marca o envio se ainda não havia */
  const campoEnvio = (v) => `<label>Enviado ao cliente em</label><input type="date" name="env" value="${v || off(0)}" max="${off(0)}">`;
  const envioOk = v => dataOk(v) && daysFromToday(v) <= 0;
  const MSG_ENVIO = "Informe a data em que o orçamento foi enviado ao cliente (hoje ou antes).";
  function aplicarEtapa(d, etapa, temp, env) {
    if (etapa === NEG && !d.orcEnviado) d.orcEnviado = env || off(0);
    applyEdits(d, { stage: etapa, temp: etapa === NEG ? temp : "" }, DEAL_LABELS, d.id);
  }
  /* toda mudança de etapa fora do formulário completo passa por aqui. Entrar em Em negociação pede a temperatura numa janela
     (só muda ao salvar); after() roda depois de gravar */
  function moverEtapa(d, etapa, after) {
    if (!d || d.stage === etapa || !STAGES.includes(etapa)) return;
    if (!needActor()) return;
    const mover = (temp, env) => { aplicarEtapa(d, etapa, temp, env); save(); toast(`${d.id} movido para “${d.stage}”.`); after && after(d); };
    if (etapa !== NEG) return mover("");
    modal(`${NEG} · ${d.id}`, `<p class="muted small">${esc(d.titulo)}</p><label>${ROT_TEMP}</label>${tempSelect("")}${d.orcEnviado ? "" : campoEnvio()}`, f => {
      if (!needActor()) return false;
      if (d.status !== "aberta") { toast(MSG_OUTRA_ABA); return; }
      const v = validarAtivo({ temp: f.temp.value }, { campos: ["temp"] }); if (!v.ok) { f.temp.focus(); toast(v.erro); return false; }
      if (f.env && !envioOk(f.env.value)) { f.env.focus(); toast(MSG_ENVIO); return false; }
      mover(f.temp.value, f.env && f.env.value);
    }, "Mover");
  }
  /* edição direta da estratégia (e da temperatura, se em negociação), sem abrir o formulário completo */
  function estrategiaForm(d, after) {
    const neg = d.stage === NEG;
    modal(`Estratégia de fechamento · ${d.id}`, `
      ${neg ? `<label>${ROT_TEMP}</label>${tempSelect(d.temp)}` : ""}
      <label>Estratégia de fechamento <span class="muted small">(opcional)</span></label><textarea name="estrategia" style="min-height:90px" placeholder="Ex.: cliente aprovou a solução e espera a condição de pagamento">${esc(d.estrategia || "")}</textarea>`, f => {
      const who = needActor(); if (!who) return false;
      const data = { estrategia: f.estrategia.value.trim() };
      if (neg) { const v = validarAtivo({ temp: f.temp.value }, { campos: ["temp"] }); if (!v.ok) { f[v.campo].focus(); toast(v.erro); return false; } data.temp = f.temp.value; }
      const n = applyEdits(d, data, DEAL_LABELS, d.id); save(); toast(n ? `${n} campo(s) alterado(s).` : "Nada foi alterado."); after && after(d);
    });
  }
  /* link do arquivo do orçamento: só endereços https (normalmente uma pasta ou arquivo do Google Drive) */
  function linkOk(v) { return !v || /^https:\/\/\S+$/i.test(v); }
  function driveLink(d, label) { return d.link ? `<a href="${esc(d.link)}" target="_blank" rel="noopener noreferrer">${label || "Abrir no Drive ↗"}</a>` : ""; }
  function dealForm(clientId, d, after, preset) {
    const isNew = !d, pick = isNew && clientId == null; /* pick = "Gerar orçamento", com a escolha do prospect */
    const c = pick ? { cidade: "São Carlos", pessoa: "PF", resp: actor() || "João", origem: "Indicação" } : client(clientId);
    /* o responsável do prospect só vale se ainda estiver na equipe; senão, quem está usando */
    const respOk = r => TEAM.includes(r) ? r : (TEAM.includes(actor()) ? actor() : TEAM[0] || r);
    d = d || Object.assign({ titulo: "", setor: "Energia Solar", tipo: "", stage: "Novo", temp: "", prio: "Média", valor: 0, link: "", estrategia: "", resp: respOk(c.resp), local: "" }, preset || {});
    const exige = isNew || (d.status === "aberta" && !d.arq); /* ganho, perdido, congelado e arquivado podem manter uma pessoa desativada */
    const pickHtml = !pick ? "" : `
      <label>Prospect</label><select name="cli"><option value="__novo">+ Novo prospect</option><option value="" selected>— escolha —</option>${DB.clients.filter(ativo).sort((a, b) => fold(a.nome).localeCompare(fold(b.nome))).map(x => `<option value="${x.id}">${esc(x.nome)} · ${esc(code(x))}</option>`).join("")}</select>
      <div id="aviso-cli"></div>
      <div id="novo-psp" class="hidden"><div class="grid g2"><div><label>Nome do prospect</label><input name="p_nome"></div><div><label>Pessoa</label><select name="p_pessoa">${opts(["PF", "PJ"], "PF")}</select></div></div>
        <div class="grid g3"><div><label>Telefone</label><input name="p_tel" placeholder="(16) 9…"></div><div><label>Cidade</label><input name="p_cidade" value="${esc(c.cidade)}"></div><div><label>Origem</label><select name="p_origem">${opts(ORIGENS, c.origem)}</select></div></div>
        <div id="dup"></div></div>`;
    const localHtml = `<div><label>Local (empreendimento ou obra)</label><select name="local">${pick ? localOptsPick(null) : localOpts(c, d.local, "— a definir —")}</select></div>`;
    const bg = modal(pick ? "Gerar orçamento" : isNew ? `Novo orçamento · ${c.nome}` : `Editar ${d.id}`, `
      ${pick ? pickHtml + localHtml + novoLocalHtml(c) : ""}
      ${isNew && !pick && c.cli ? `<div class="warn" style="margin:0 0 8px">${esc(c.nome)} <b>já é cliente</b> (${esc(c.cli)}). Não é o primeiro contato: veja o histórico antes de ligar.</div>` : ""}
      <label>Título</label><input name="titulo" required value="${esc(d.titulo)}" placeholder="Ex.: Solar 8 kWp residência">
      <div class="grid g2"><div><label>Setor</label><select name="setor">${opts(Object.keys(SETORES), d.setor)}</select></div><div><label>Tipo</label><select name="tipo"></select></div></div>
      <div class="grid g3"><div><label>Etapa</label><select name="stage">${opts(STAGES, d.stage)}</select></div><div><label>Prioridade <span class="muted small">(para a Viktra)</span></label><select name="prio">${opts(PRIORIDADES, d.prio)}</select></div>
        <div id="temp-box"><label>${ROT_TEMP}</label>${tempSelect(d.temp)}</div></div>
      ${d.orcEnviado ? "" : `<div id="env-box">${campoEnvio()}</div>`}
      <label>Estratégia de fechamento <span class="muted small">(opcional)</span></label><textarea name="estrategia" style="min-height:56px" placeholder="Ex.: cliente aprovou a solução e espera a condição de pagamento">${esc(d.estrategia || "")}</textarea>
      <div class="grid g2"><div><label>Valor (R$)</label><input name="valor" type="number" min="0" step="0.01" value="${d.valor || ""}" placeholder="estimado, até enviar o orçamento"></div>
        <div><label>Link do orçamento no Drive <span class="muted small">(opcional)</span></label><input name="link" type="url" value="${esc(d.link || "")}" placeholder="https://drive.google.com/…"></div></div>
      <div class="grid g2"><div><label>Responsável</label><select name="resp">${optsPessoa(d.resp)}</select></div>${pick ? "" : localHtml}</div>
      ${pick ? "" : novoLocalHtml(c)}`, f => {
      const who = needActor(); if (!who) return false;
      /* 1. validar tudo, sem criar nada (assim nenhum contador de código é gasto à toa) */
      let pc = c, novoPsp = false;
      if (pick) {
        if (!f.cli.value) { f.cli.focus(); toast("Escolha o prospect ou cadastre um novo."); return false; }
        novoPsp = f.cli.value === "__novo";
        if (novoPsp && !f.p_nome.value.trim()) { f.p_nome.focus(); toast("Informe o nome do novo prospect."); return false; }
        if (!novoPsp) pc = client(+f.cli.value);
      }
      if (f.local.value === "__novo" && !f.l_end.value.trim()) { f.l_end.focus(); toast("Informe o endereço do novo local."); return false; }
      const link = f.link.value.trim(); if (!linkOk(link)) { toast("O link precisa começar com https://"); f.link.focus(); return false; }
      const neg = f.stage.value === NEG, temp = neg ? f.temp.value : "";
      const v = validarAtivo({ resp: f.resp.value, temp }, { campos: [...(exige ? ["resp"] : []), ...(neg ? ["temp"] : [])] }); /* fechado ou arquivado: mantém a pessoa de antes */
      if (!v.ok) { f[v.campo].focus(); toast(v.erro); return false; }
      const enviaAgora = neg && !d.orcEnviado && (isNew || d.stage !== NEG);
      if (enviaAgora && !envioOk(f.env.value)) { f.env.focus(); toast(MSG_ENVIO); return false; }
      /* 2. criar: prospect, local, orçamento */
      if (novoPsp) pc = criarProspect({ nome: f.p_nome.value.trim(), pessoa: f.p_pessoa.value, doc: "", tel: f.p_tel.value.trim(), email: "", cidade: f.p_cidade.value.trim(), end: "", origem: f.p_origem.value, resp: f.resp.value, nota: "" });
      const loc = f.local.value === "__novo" ? criarLocal(pc, f.l_end.value.trim(), f.l_cidade.value.trim(), f.l_tipo.value).id : f.local.value || null;
      const data = { titulo: f.titulo.value.trim(), setor: f.setor.value, tipo: f.tipo.value, stage: f.stage.value, temp, prio: f.prio.value, valor: cents(f.valor.value) / 100 || 0, link, estrategia: f.estrategia.value.trim(), resp: f.resp.value, local: loc };
      if (isNew) {
        const nd = Object.assign({ id: "ORC-" + (++DB.seq.orc), clientId: pc.id, status: "aberta", criado: off(0), origem: pc.origem, arq: null }, data);
        if (nd.stage === NEG) nd.orcEnviado = f.env.value;
        DB.deals.push(nd); track(nd.id, "Orçamento", "—", "criado"); save(); toast(`${nd.id} criado na etapa “${nd.stage}”.`); after && after(nd);
      } else {
        if (enviaAgora) d.orcEnviado = f.env.value;
        const v0 = d.valor, n = applyEdits(d, data, DEAL_LABELS, d.id); save(); toast(avisoValor(d, v0) || (n ? `${n} campo(s) alterado(s).` : "Nada foi alterado.")); after && after(d);
      }
    }, pick ? "Gerar orçamento" : isNew ? "Criar orçamento" : "Salvar alterações");
    const f = bg.querySelector("form");
    const fill = () => { f.tipo.innerHTML = opts(SETORES[f.setor.value], d.tipo); };
    f.setor.onchange = fill; fill(); bindNovoLocal(bg);
    const togTemp = () => { const fora = f.stage.value !== NEG; bg.querySelector("#temp-box").classList.toggle("hidden", fora); const e = bg.querySelector("#env-box"); if (e) e.classList.toggle("hidden", fora || (!isNew && d.stage === NEG)); };
    f.stage.onchange = togTemp; togTemp();
    if (pick) {
      const nv = bg.querySelector("#novo-psp"), dup = bg.querySelector("#dup"), av = bg.querySelector("#aviso-cli");
      f.cli.onchange = () => {
        const novo = f.cli.value === "__novo", pc = !novo && f.cli.value ? client(+f.cli.value) : null;
        nv.classList.toggle("hidden", !novo);
        av.innerHTML = pc && pc.cli ? `<div class="warn" style="margin:0 0 8px">${esc(pc.nome)} <b>já é cliente</b> (${esc(pc.cli)}). Não é o primeiro contato: veja o histórico antes de ligar.</div>` : "";
        f.local.innerHTML = localOptsPick(pc); f.local.dispatchEvent(new Event("change"));
        if (pc) { f.resp.value = respOk(pc.resp); f.l_cidade.value = pc.cidade; f.l_tipo.value = pc.pessoa === "PJ" ? "Comercial" : "Residencial"; }
        else { f.resp.value = respOk(c.resp); f.l_cidade.value = c.cidade; f.l_tipo.selectedIndex = 0; } /* "+ Novo prospect" ou "— escolha —": volta ao padrão */
      };
      f.p_nome.oninput = f.p_tel.oninput = () => { dup.innerHTML = dupHtml(f.p_nome.value, f.p_tel.value, null, null); };
    }
  }
  /* locais do prospect escolhido (só "novo" e "a definir" para prospect novo ou sem escolha) */
  function localOptsPick(pc) { return pc ? localOpts(pc, "", "— a definir —") : opts([["__novo", "+ Novo empreendimento (outro endereço)"]], "", "— a definir —"); }
  /* orçamento feito fora do CRM (planilha, PDF…): guarda o valor e o link do arquivo no Drive.
     Marcar "enviado ao cliente" registra a data e leva o orçamento para a etapa "Em negociação" (que pede a temperatura). */
  function driveForm(d, after) {
    const pedeTemp = d.status === "aberta" && d.stage !== NEG && !TEMPS.includes(d.temp);
    const bg = modal(`Orçamento no Drive · ${d.id}`, `
      <label>Link do orçamento no Drive</label><input name="link" type="url" required value="${esc(d.link || "")}" placeholder="https://drive.google.com/…">
      <div class="grid g2"><div><label>Valor (R$)</label><input name="valor" type="number" min="0" step="0.01" required value="${d.valor || ""}"></div>
        <div><label>Enviado ao cliente em</label><input type="date" name="env" value="${d.orcEnviado || off(0)}"></div></div>
      <label class="inline"><input type="checkbox" name="foi" ${d.orcEnviado || d.stage !== NEG ? "checked" : ""}> Já foi enviado ao cliente</label>
      ${pedeTemp ? `<div id="temp-box"><label>${ROT_TEMP}</label>${tempSelect("")}<p class="small muted">Enviado ao cliente, o orçamento passa para <b>${NEG}</b>.</p></div>` : ""}
      <p class="note">O arquivo fica no Drive da Viktra; o CRM guarda o link e o valor. Se o orçamento mudar, atualize o arquivo (ou troque o link) e o valor: a aba <b>Evolução</b> guarda os valores anteriores.</p>`, f => {
      const who = needActor(); if (!who) return false;
      const link = f.link.value.trim(); if (!linkOk(link) || !link) { toast("O link precisa começar com https://"); f.link.focus(); return false; }
      const data = { link, valor: cents(f.valor.value) / 100 || 0 };
      if (f.foi.checked) data.orcEnviado = f.env.value || off(0);
      const move = f.foi.checked && d.status === "aberta" && d.stage !== NEG, temp = f.temp ? f.temp.value : d.temp;
      if (move && !TEMPS.includes(temp)) {
        if (!f.temp) { toast(MSG_OUTRA_ABA); return; }
        f.temp.focus(); toast(validarAtivo({ temp }, { campos: ["temp"] }).erro); return false;
      }
      const v0 = d.valor; applyEdits(d, data, DEAL_LABELS, d.id);
      if (move) aplicarEtapa(d, NEG, temp);
      save(); toast(avisoValor(d, v0) || (f.foi.checked ? "Orçamento salvo e marcado como enviado." : "Link do orçamento salvo.")); after && after();
    }, "Salvar");
    if (pedeTemp) { const f = bg.querySelector("form"), tog = () => bg.querySelector("#temp-box").classList.toggle("hidden", !f.foi.checked); f.foi.onchange = tog; tog(); }
  }
  /* "Registrar contato" do orçamento: o mesmo formulário de contato, com este orçamento marcado */
  function logContact(d, after) { contatoForm(d.clientId, null, after, { kind: "Ligação", dealIds: [d.id] }); }
  /* ganhar: o orçamento GERA um projeto. O local vira obra (se ainda não for) e o prospect vira cliente (se ainda não for).
     Nenhum dos dois some: continuam no comercial, marcados, para novos orçamentos. */
  function winDeal(d, after) {
    const c = client(d.clientId);
    const bg = modal(`Ganhar ${d.id} · ${c.nome}`, `
      <p class="small">O orçamento fica registrado como <b>ganho</b> e <b>gera um projeto</b> no pós-venda.${c.cli ? "" : ` <b>${esc(c.psp)}</b> recebe também o código de cliente (CLI).`}</p>
      <label>Valor fechado (R$)</label><input name="valor" type="number" min="0" step="0.01" required value="${d.valor || ""}">
      <p class="note">Confira com o orçamento aprovado pelo cliente${d.link ? ` (${driveLink(d)})` : ""}. Este valor conta para a meta e vira o valor do projeto.</p>
      <label>Local do serviço</label><select name="local">${localOpts(c, d.local || "", "— escolha —")}</select>
      ${novoLocalHtml(c)}
      <p class="small muted" id="vira"></p>
      <label>Responsável técnico do projeto</label><select name="resp">${optsPessoa(d.resp)}</select>
      <h3 style="margin:16px 0 4px">Obrigatório para virar projeto</h3><div id="req"></div>`, f => {
      const who = needActor(); if (!who) return false;
      if (!TEAM.includes(f.resp.value)) { f.resp.focus(); toast(MSG_PESSOA); return false; }
      if (!f.local.value) { f.local.focus(); toast("Escolha o local do serviço."); return false; }
      if (d.status !== "aberta") { toast(MSG_OUTRA_ABA); return; }
      const valor = cents(f.valor.value) / 100 || 0;
      const falta = faltaParaGanhar(d, valor); if (falta.length) { toast(`Para ganhar falta ${falta.join(" e ")}.`); return false; } /* antes de criar qualquer coisa */
      const lid = lerLocal(f, c); if (lid === undefined) return false;
      const o = local(lid); const msgs = [];
      if (!o.obr) { o.obr = "OBR-" + (++DB.seq.obr); o.virouObra = off(0); track(o.id, "Código de obra", "—", o.obr); msgs.push(`${o.id} virou a obra ${o.obr}`); }
      const pc = `${o.obr}-PRO-${String(o.projetos.length + 1).padStart(2, "0")}`;
      const np = { code: pc, setor: d.setor, tipo: d.tipo, sit: "Aguardando agendamento", resp: f.resp.value, valor, orc: d.id, criado: off(0), contrato: d.contrato, contratoInfo: Object.assign({ modelo: "", link: "", preparado: "", enviado: "" }, d.contratoInfo), concluido: null, agendado: null, arq: null, avisar: null,
        etapas: novasEtapas(d.setor, d.tipo, null, f.resp.value), info: { uc: "", conc: "CPFL Paulista", padrao: "", telhado: "", contato: "", potencia: "", equipamentos: "", garantia: "", obs: "" } };
      Object.assign(np.etapas[0], { ok: true, em: d.contrato, por: d.contratoPor || who }); /* o projeto já nasce com o contrato assinado */
      o.projetos.push(np);
      track(pc, "Projeto", "—", "gerado pelo " + d.id);
      track(pc, "Etapa: " + CONTRATO, "pendente", "feita");
      if (!c.cli) { c.cli = "CLI-" + String(++DB.seq.cli).padStart(3, "0"); track(c.psp, "Código de cliente", "—", c.cli); msgs.push(`${c.psp} agora também é ${c.cli}`); }
      track(d.id, "Status", "em andamento", "ganho");
      if (d.local !== o.id) { track(d.id, "Local", d.local || "—", o.id); d.local = o.id; }
      if (d.valor !== valor) { track(d.id, "Valor", money(d.valor), money(valor)); d.valor = valor; }
      d.status = "ganha"; d.fechado = off(0); d.projeto = pc;
      sinalizarContato(np, "venda", `Venda fechada: ${d.id} virou o projeto ${pc}`); /* avisar o cliente (a própria regra salva) */
      save();
      toast(`Ganho! O ${d.id} gerou o projeto ${pc}.${msgs.length ? " " + msgs.join("; ") + "." : ""}`);
      after && after(pc);
    }, "Confirmar ganho");
    const f = bg.querySelector("form"), vira = bg.querySelector("#vira"), req = bg.querySelector("#req");
    const fechado = () => cents(f.valor.value) / 100 || 0;
    /* os dois requisitos, com o botão que resolve cada um sem sair desta janela */
    const requisitos = () => {
      const soma = (d.parcelas || []).reduce((t, p) => t + cents(p.valor), 0), pagOk = soma > 0 && soma === cents(fechado());
      const linha = (ok, nome, det, id, rot) => `<div class="row"><div class="t"><span class="tag ${ok ? "ok" : "alta"}">${ok ? "ok" : "falta"}</span> <b>${nome}</b><div class="small muted">${det}</div></div><button type="button" class="btn ghost sm" id="${id}">${rot}</button></div>`;
      req.innerHTML = linha(!!d.contrato, "Contrato assinado", d.contrato ? `assinado em ${fmtDate(d.contrato)}` : "registre a data da assinatura", "req-ct", "Contrato")
        + linha(pagOk, "Forma de pagamento", pagOk ? esc(resumoForma(d)) : soma ? `as parcelas somam ${money2(soma / 100)}; precisam somar ${money2(fechado())}` : "informe as parcelas combinadas", "req-pag", "Pagamento");
      req.querySelector("#req-ct").onclick = () => window.V.contratoForm(d, requisitos);
      req.querySelector("#req-pag").onclick = () => {
        const v = fechado(); if (!(v > 0)) { toast("Informe o valor fechado primeiro."); return f.valor.focus(); }
        if (cents(v) !== cents(d.valor)) { track(d.id, "Valor", money(d.valor), money(v)); d.valor = v; save(); }
        window.V.parcelasForm(d, requisitos);
      };
    };
    f.valor.addEventListener("input", requisitos);
    const upd = () => { const o = f.local.value && f.local.value !== "__novo" ? local(f.local.value) : null; vira.textContent = f.local.value === "__novo" || (o && !o.obr) ? "Este empreendimento vai virar obra (ganha o código OBR) e continua no comercial, marcado como “já é obra”." : o ? `Novo projeto na obra ${o.obr}.` : ""; };
    f.local.addEventListener("change", upd); bindNovoLocal(bg); upd(); requisitos();
  }
  /* congelado: o prospect aparece em Leads → Congelados; todos perdidos: em Leads → Perdidos. O perdido precisa de uma classificação */
  function loseDeal(d, after) {
    modal(`Marcar ${d.id} como perdido`, `
      <label>Classificação da perda</label><select name="mot" required>${opts(PERDAS, "", "— escolha —")}</select>
      <label>Detalhe (opcional)</label><input name="txt" placeholder="Ex.: fechou com a empresa X por 10% menos">
      <label>Tentar de novo em (opcional)</label><input type="date" name="ret">
      <p class="note">Se <b>todos</b> os orçamentos deste prospect forem perdidos, ele aparece em <b>Leads → Perdidos</b>. Com data para retomar, a página do prospect avisa quando chegar a hora.</p>`, f => {
      if (!needActor()) return false;
      if (!f.mot.value) { f.mot.focus(); toast("Escolha a classificação da perda."); return false; }
      track(d.id, "Status", "em andamento", `perdido · ${f.mot.value}`); d.status = "perdida"; d.motivo = f.mot.value; d.motivoTxt = f.txt.value.trim(); d.retomar = f.ret.value || null; d.fechado = off(0); save(); const pp = pausa(client(d.clientId)); toast(`${d.id} perdido.${pp && pp.kind === "perdido" ? " Todos os orçamentos do prospect foram perdidos: ele foi para Leads → Perdidos." : ""}`); after && after();
    }, "Confirmar perda");
  }
  function freezeDeal(d, after) {
    modal(`Congelar ${d.id}`, `<div class="grid g2"><div><label>Retomar em</label><input type="date" name="ret" required value="${off(30)}"></div><div><label>Motivo</label><input name="mot" placeholder="Ex.: retomar em janeiro"></div></div>
      <p class="note">O prospect passa a aparecer em <b>Leads → Congelados</b> e a página dele avisa quando chegar a data marcada.</p>`, f => {
      if (!needActor()) return false;
      track(d.id, "Status", "em andamento", "congelado"); d.status = "congelada"; d.retomar = f.ret.value; d.motivo = f.mot.value; d.motivoTxt = ""; save(); toast(`${d.id} congelado até ${fmtDate(d.retomar)}. O prospect foi para Leads → Congelados.`); after && after();
    }, "Congelar");
  }
  /* cancelar venda (ganha por engano ou obra que não vai acontecer): só Admin e Diretoria, com motivo. O projeto é arquivado,
     as parcelas deixam de ser cobradas e os pagamentos já registrados ficam. Sem outra venda nem projeto, volta a ser só prospect. */
  const podeCancelarVenda = () => { const m = member(); return !!(m && (m.admin || m.diretoria)); };
  function cancelarVenda(d, after) {
    if (!needActor()) return;
    const recebeu = (d.parcelas || []).some(p => baixasOk(p).length);
    modal(`Cancelar a venda ${d.id}`, `<p>O orçamento fica <b>cancelado</b>, o projeto ${esc(d.projeto || "")} é arquivado e as parcelas deixam de ser cobradas. Nada é apagado.</p>
      ${recebeu ? `<div class="warn">Há pagamentos registrados neste orçamento. Eles continuam no histórico; uma devolução é combinada fora do CRM.</div>` : ""}
      <label>Motivo</label><input name="mot" required placeholder="Ex.: ganho marcado por engano, cliente desistiu da obra">`, f => {
      const who = needActor(); if (!who) return false;
      if (!podeCancelarVenda()) { toast("Só Admin e Diretoria cancelam uma venda."); return false; }
      if (d.status !== "ganha") { toast(MSG_OUTRA_ABA); return; }
      const mot = f.mot.value.trim(); if (!mot) { f.mot.focus(); toast("Escreva o motivo do cancelamento."); return false; }
      const pr = d.projeto && projeto(d.projeto);
      if (pr && !pr.p.arq) { pr.p.arq = { em: off(0), por: who, mot: `Venda cancelada: ${mot}` }; track(pr.p.code, "Arquivado", "não", `sim · venda cancelada: ${mot}`); }
      track(d.id, "Status", "ganho", `cancelado · ${mot}`);
      d.status = "cancelada"; d.motivo = "Venda cancelada"; d.motivoTxt = mot; d.retomar = null;
      const c = client(d.clientId);
      const temOutra = DB.deals.some(x => x.clientId === c.id && x.status === "ganha" && ativo(x)) || DB.locais.some(o => o.clientId === c.id && o.projetos.some(ativo));
      if (c.cli && !temOutra) { track(c.psp, "Código de cliente", c.cli, "—"); c.cli = null; }
      save(); toast(`Venda ${d.id} cancelada.`); after && after();
    }, "Cancelar venda");
  }
  /* reabrir: o orçamento volta a andamento, então precisa de responsável (e de temperatura, se a etapa é Em negociação) */
  function reopenDeal(d, after) {
    if (!needActor()) return;
    const neg = d.stage === NEG;
    modal(`Reabrir ${d.id}`, `
      <p class="muted small">${esc(d.titulo)} · hoje está ${statusTag(d.status).replace(/<[^>]+>/g, "")}</p>
      <div class="grid g2"><div><label>Responsável</label><select name="resp">${opts(TEAM, TEAM.includes(d.resp) ? d.resp : "", TEAM.includes(d.resp) ? null : "— escolha —")}</select></div>
        ${neg ? `<div><label>${ROT_TEMP}</label>${tempSelect(d.temp)}</div>` : ""}</div>`, f => {
      const who = needActor(); if (!who) return false;
      const temp = neg ? f.temp.value : "";
      const v = validarAtivo({ resp: f.resp.value, temp }, { campos: neg ? ["resp", "temp"] : ["resp"] }); if (!v.ok) { f[v.campo].focus(); toast(v.erro); return false; }
      track(d.id, "Status", statusTag(d.status).replace(/<[^>]+>/g, ""), "em andamento"); if (d.status === "cancelada") { d.projeto = null; if (d.contrato) { track(d.id, "Contrato: assinatura", fmtDate(d.contrato), "—"); d.contrato = null; d.contratoPor = null; } } d.status = "aberta"; delete d.fechado;
      applyEdits(d, { resp: f.resp.value, temp }, DEAL_LABELS, d.id);
      save(); toast(`${d.id} reaberto.`); after && after();
    }, "Reabrir");
  }
  /* formulário único de contato (novo ou edição). preset = valores iniciais de um contato novo (tipo, orçamentos ligados…).
     Os itens de ação são tarefas comuns (campo "contato" = código do contato): aqui só se listam as que já existem e se incluem novas */
  function contatoForm(clientId, ct, after, preset) {
    const c = client(clientId); const isNew = !ct;
    if (ct && ct.kind === "Reunião de entrega") { toast(ct.projeto ? `A reunião de entrega é registrada no projeto ${ct.projeto}.` : "A reunião de entrega é registrada no projeto."); return; }
    const m = ct || Object.assign({ area: AREA, at: off(0) + "T" + new Date().toTimeString().slice(0, 5), kind: "Reunião", team: [actor()].filter(Boolean), cliPart: "", text: "", dealIds: [] }, preset || {});
    const acts = [], ref = { tipo: "cliente", id: c.id };
    const feitas = !isNew && V.tarefasDoContato ? V.tarefasDoContato(m.code) : [];
    const jaRows = () => feitas.map(t => `<div class="checkrow"><span style="flex:1;min-width:0;overflow-wrap:anywhere">${esc(t.t)} <span class="muted small">· pedida por ${esc(t.pediu)} para ${esc(t.resp)} · até ${fmtDate(t.due)}</span> ${V.tarefaSituacao(t)}</span></div>`).join("");
    const actRows = () => acts.map((a, i) => `<div class="checkrow"><span style="flex:1;min-width:0;overflow-wrap:anywhere">${esc(a.t)} <span class="muted small">· ${esc(a.resp)} · até ${fmtDate(a.due)} · nova</span></span><button type="button" class="btn ghost sm" data-rm="${i}">remover</button></div>`).join("");
    /* orçamentos do prospect, em andamento primeiro; o arquivado só aparece se já estava ligado */
    const orcs = DB.deals.filter(d => d.clientId === c.id && (ativo(d) || m.dealIds.includes(d.id))).sort((a, b) => (b.status === "aberta") - (a.status === "aberta") || a.id.localeCompare(b.id));
    const orcRows = orcs.map(d => `<div><label class="inline"><input type="checkbox" name="deal" value="${d.id}" ${m.dealIds.includes(d.id) ? "checked" : ""}><span><span class="code">${d.id}</span> · ${esc(d.titulo)} <span class="muted small">· ${d.status === "aberta" ? esc(d.stage) : statusTag(d.status)}${d.arq ? " · arquivado" : ""}</span></span></label></div>`).join("");
    const bg = modal(isNew ? `Novo contato · ${c.nome}` : `Contato ${m.code} · ${c.nome}`, `
      <div class="grid g2"><div><label>Data</label><input type="date" name="data" required value="${m.at.slice(0, 10)}"></div>
      <div><label>Hora <span class="muted small">(opcional)</span></label><input type="time" name="hora" value="${m.at.slice(11, 16)}"></div></div>
      <div class="grid g2"><div><label>Tipo</label><select name="kind">${opts(CONTATO_KINDS, m.kind)}</select></div>
      <div><label>Área</label><select name="area">${opts([["comercial", "Comercial"], ["posvenda", "Pós-venda"]], m.area || AREA)}</select></div></div>
      <label>Participantes da Viktra</label><div>${TEAM.map(t => `<label class="inline"><input type="checkbox" name="team" value="${esc(t)}" ${m.team.includes(t) ? "checked" : ""}>${esc(t)}</label>`).join("")}</div>
      <label>Participantes do cliente</label><input name="cliPart" value="${esc(m.cliPart)}" placeholder="Nomes de quem estava do lado do cliente">
      <label>O que foi conversado</label><textarea name="text" style="min-height:140px" placeholder="O que foi decidido, dúvidas do cliente, próximos passos…">${esc(m.text)}</textarea>
      <label>Orçamentos ligados</label><div id="ct-orcs">${orcRows || `<p class="empty">Este prospect ainda não tem orçamento.</p>`}</div>
      <label>Itens de ação</label><div id="acts-ja">${jaRows()}</div><div id="acts">${actRows()}</div>
      <p class="empty" id="acts-vazio">${feitas.length ? "" : "Nenhum item de ação. Cada item vira uma tarefa, que aparece na tela Hoje de quem vai fazer."}</p>
      <div class="adds" style="margin-top:8px"><input id="at_t" placeholder="Ex.: enviar simulação de financiamento"><select id="at_r" style="width:120px">${opts(TEAM, actor())}</select><input id="at_d" type="date" style="width:150px" value="${off(3)}"><button type="button" class="btn sec sm" id="at_add">Adicionar</button></div>`, f => {
      const who = needActor(); if (!who) return false;
      if (!f.data.value) { f.data.focus(); toast("Informe a data do contato."); return false; }
      const data = { area: f.area.value, at: f.data.value + (f.hora.value ? "T" + f.hora.value : ""), kind: f.kind.value, team: [...f.querySelectorAll("[name=team]:checked")].map(x => x.value), cliPart: f.cliPart.value, text: f.text.value.trim(), dealIds: [...f.querySelectorAll("[name=deal]:checked")].map(x => x.value) };
      if (!ehReuniao(data)) {
        if (!data.text) { f.text.focus(); toast("Escreva o que foi conversado."); return false; }
        if (f.data.value > off(0)) { f.data.focus(); toast("Ligação, mensagem, e-mail e “Outro” não podem ter data no futuro."); return false; }
      }
      for (const a of acts) { const v = V.validarTarefa({ t: a.t, resp: a.resp, due: a.due, ref }); if (!v.ok) { toast(v.erro); return false; } } /* valida tudo antes de gravar */
      let cod = m.code;
      if (isNew) cod = criarContato(Object.assign({ clientId: c.id, by: who }, data)).code;
      else Object.assign(m, data, { editedBy: who });
      save();
      acts.forEach(a => V.criarTarefa({ t: a.t, resp: a.resp, due: a.due, ref, contato: cod }));
      toast((isNew ? "Contato salvo." : "Contato atualizado.") + (acts.length ? ` ${acts.length} ${acts.length === 1 ? "tarefa criada" : "tarefas criadas"}.` : "")); after && after();
    }, "Salvar contato");
    const box = bg.querySelector("#acts"), vazio = bg.querySelector("#acts-vazio");
    const redesenha = () => { box.innerHTML = actRows(); vazio.hidden = !!(feitas.length || acts.length); box.querySelectorAll("[data-rm]").forEach(b => b.onclick = () => { acts.splice(+b.dataset.rm, 1); redesenha(); }); };
    redesenha();
    bg.querySelector("#at_add").onclick = () => {
      const t = bg.querySelector("#at_t"), r = bg.querySelector("#at_r"), d = bg.querySelector("#at_d");
      const v = V.validarTarefa({ t: t.value, resp: r.value, due: d.value, ref });
      if (!v.ok) { toast(v.erro); (({ t, resp: r, due: d })[v.campo] || t).focus(); return; }
      acts.push({ t: t.value.trim(), resp: r.value, due: d.value }); t.value = ""; redesenha();
    };
  }

  /* ---------- tutorial guiado por tela ----------
     Cada página chama V.tutorial("chave", [{ sel, title, text, before }]).
     Abre sozinho na primeira visita da tela; depois, pelo botão "Como usar esta tela". */
  function tutorial(key, steps) {
    const seen = "viktra-crm-tutorial-v4-" + key;
    const btn = document.getElementById("help");
    if (btn) btn.onclick = () => run();
    if (!localStorage.getItem(seen)) setTimeout(run, 400);

    function run() {
      localStorage.setItem(seen, "1");
      document.querySelectorAll(".modal-bg").forEach(m => m.remove());
      let i = 0;
      const catcher = document.createElement("div"); catcher.className = "tour-catch";
      const spot = document.createElement("div"); spot.className = "tour-spot";
      const pop = document.createElement("div"); pop.className = "tour-pop"; pop.setAttribute("role", "dialog"); pop.setAttribute("aria-live", "polite");
      document.body.append(catcher, spot, pop);
      const close = () => { catcher.remove(); spot.remove(); pop.remove(); removeEventListener("resize", place); document.removeEventListener("keydown", keys); };
      const keys = e => { if (e.key === "Escape") close(); else if (e.key === "ArrowRight") go(1); else if (e.key === "ArrowLeft") go(-1); };
      document.addEventListener("keydown", keys);
      addEventListener("resize", place);
      function target() { const s = steps[i]; const el = s.sel && document.querySelector(s.sel); return el && el.getClientRects().length ? el : null; }
      function place() {
        const el = target(), pad = 6, W = innerWidth, H = innerHeight;
        let r;
        if (el) { const b = el.getBoundingClientRect(); r = { l: b.left - pad, t: b.top - pad, w: b.width + 2 * pad, h: b.height + 2 * pad }; }
        else r = { l: W / 2, t: H / 2, w: 0, h: 0 };
        Object.assign(spot.style, { left: r.l + "px", top: r.t + "px", width: r.w + "px", height: r.h + "px", outlineWidth: el ? "3px" : "0" });
        const pw = pop.offsetWidth, ph = pop.offsetHeight, m = 12;
        let x, y;
        if (!el) { x = (W - pw) / 2; y = (H - ph) / 2; }
        else if (r.t + r.h + m + ph < H) { x = r.l; y = r.t + r.h + m; }
        else if (r.t - m - ph > 0) { x = r.l; y = r.t - m - ph; }
        else if (r.l + r.w + m + pw < W) { x = r.l + r.w + m; y = r.t; }
        else { x = r.l - m - pw; y = r.t; }
        pop.style.left = Math.max(m, Math.min(x, W - pw - m)) + "px";
        pop.style.top = Math.max(m, Math.min(y, H - ph - m)) + "px";
      }
      function show() {
        const s = steps[i];
        if (s.before) s.before();
        const el = target();
        if (el) el.scrollIntoView({ block: "center", behavior: "instant" });
        const last = i === steps.length - 1;
        pop.innerHTML = `<div class="small muted">PASSO ${i + 1} DE ${steps.length}</div><h3>${esc(s.title)}</h3><p>${s.text}</p>
          <div class="tour-foot"><button type="button" class="btn ghost sm" data-k="skip">${last ? "Fechar" : "Pular tutorial"}</button><span style="flex:1"></span>
          ${i ? `<button type="button" class="btn ghost sm" data-k="prev">Anterior</button>` : ""}<button type="button" class="btn sm" data-k="next">${last ? "Concluir" : "Próximo"}</button></div>`;
        pop.querySelector("[data-k=skip]").onclick = close;
        pop.querySelector("[data-k=next]").onclick = () => go(1);
        const pv = pop.querySelector("[data-k=prev]"); if (pv) pv.onclick = () => go(-1);
        requestAnimationFrame(place);
        pop.querySelector("[data-k=next]").focus();
      }
      function go(d) { const n = i + d; if (n < 0) return; if (n >= steps.length) return close(); i = n; show(); }
      show();
    }
  }

  requireLogin();

  window.V = {
    FORMAS, TEAM, STAGES, SITUACOES, semContrato, assinadoEm, faltaParaGanhar, orcsAguardandoContrato, PRIORIDADES, PERDAS, SETORES, MACRO, CONTRATO, novasEtapas, etapaFechada, etapasAtrasadas, ORIGENS, CONTATO_KINDS, MEETING_KINDS, ehReuniao, TIPOS_OBRA, TELHADOS, AREAS,
    load, save, get db() { return DB; }, actor, member, perfil, ehDiretoria, podeCobrar, salvarConta, redefinirSenha, mudarAcesso, emAberto, resumoAberto, transferir, senhaProvisoria, login, logout, live, area, lastArea, ativo, client, deal, lead, pausa, pausaTag, leadForm, leadContact, converterLead, local, lcode, localLabel, projeto, parado, motivoParado, obraArquivada, code, isClient, clientLink, L, openDeals, allProjects, lastTouch, ultimoContatoDeal, criarContato, contatoOrcsHtml, lastEtapa, vendido,
    alerts, sevTag, statusTag, sitTag, tempTag, prioTag, clientTag, obraTag, arqTag, progress, track, sinalizarContato, corrigirAviso, retirarAviso, relerDepoisDoAviso, AVISOS, applyEdits, histHtml, arquivar, desarquivar, arqBanner,
    layout, scopeHtml, bindScope, tutorial, toast, modal, needActor, opts, optsPessoa, criarLocal,
    clientForm, dealForm, validarAtivo, moverEtapa, estrategiaForm, driveForm, driveLink, logContact, winDeal, loseDeal, freezeDeal, reopenDeal, cancelarVenda, podeCancelarVenda, paraRetomar, contatoForm, histRefTarefa,
    cents, money2, dividir, addMeses, pagoParcela, pgto, pgtoTag, resumoForma, salvarParcelas, podeMexerForma, registrarBaixa, estornarBaixa, registrarCobranca, cobrancasPendentes, recebimentos, aReceber,
    off, now, iso, parse, today, addDays, daysFromToday, periodRange, inRange, startOfWeek, fmtDate, fmtDateTime, rel, money, esc, digits, fold, qs,
  };
})();
