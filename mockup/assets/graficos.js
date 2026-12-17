/* Gráficos de barra compartilhados: bars (barra horizontal com rótulo, valor e link opcional), usada pelo Painel pós-venda,
   e colunas (colunas empilhadas por mês, com legenda), usada pelo Painel comercial. */
(function () {
  const { esc, money } = V;

  /* rows: [rótulo, valor, texto à direita, href?]; cls define a cor (ex.: "or" para origem) */
  function bars(rows, max, cls) {
    return rows.map(([l, v, txt, href]) => `<div class="bar"><span class="l">${href ? `<a href="${esc(href)}">${esc(l)}</a>` : esc(l)}</span><span class="b"><i class="${cls || ""}" style="width:${max ? Math.max(2, 100 * v / max) : 0}%"></i></span><span class="v">${esc(txt)}</span></div>`).join("");
  }

  /* colunas empilhadas: uma coluna por mês de abertura do orçamento (os 6 últimos; o que for mais antigo entra
     na primeira), um trecho por série, altura em R$. series: [{ nome, cor, ds: [orçamentos] }].
     A cor nunca vai sozinha: a legenda repete nome, quantidade e valor, na ordem dos trechos, de baixo para cima */
  const NOMES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const curto = v => (v || 0).toLocaleString("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
  const soma = ds => ds.reduce((t, d) => t + d.valor, 0);
  const plural = n => `${n} ${n === 1 ? "orçamento" : "orçamentos"}`;
  function colunas(series, vazio) {
    const todos = series.flatMap(s => s.ds);
    if (!todos.length) return `<p class="empty">${esc(vazio)}</p>`;
    const [ano, mes] = V.off(0).split("-").map(Number);
    const meses = Array.from({ length: 6 }, (_, i) => { const t = ano * 12 + mes - 6 + i, m = t % 12;
      return { chave: `${Math.floor(t / 12)}-${String(m + 1).padStart(2, "0")}`, nome: `${NOMES[m]}/${String(Math.floor(t / 12)).slice(2)}` }; });
    const chave = d => d.criado.slice(0, 7) < meses[0].chave ? meses[0].chave : d.criado.slice(0, 7);
    if (todos.some(d => d.criado.slice(0, 7) < meses[0].chave)) meses[0].nome = `até ${meses[0].nome}`;
    meses.forEach(m => m.total = soma(todos.filter(d => chave(d) === m.chave)));
    /* escala com 4 ou 5 marcas redondas */
    const alvo = Math.max(...meses.map(m => m.total), 1000) / 4, base = 10 ** Math.floor(Math.log10(alvo));
    const passo = [1, 2, 2.5, 5, 10].map(k => k * base).find(p => p >= alvo);
    const n = Math.ceil(Math.max(...meses.map(m => m.total), passo) / passo), topo = n * passo;
    const marcas = Array.from({ length: n + 1 }, (_, i) => i * passo);
    const pct = v => `${100 * v / topo}%`;
    const coluna = m => {
      const trechos = series.map(s => { const ds = s.ds.filter(d => chave(d) === m.chave); return { s, n: ds.length, valor: soma(ds) }; }).filter(t => t.valor);
      const rot = t => `${m.nome} · ${t.s.nome}: ${plural(t.n)}, ${money(t.valor)}`;
      return `<div class="cg-col">${m.total ? `<span class="cg-tot" style="bottom:${pct(m.total)}">${esc(curto(m.total))}</span>
        <div class="cg-pilha" style="height:${pct(m.total)}">${trechos.map(t => `<i role="img" tabindex="0" title="${esc(rot(t))}" aria-label="${esc(rot(t))}" style="flex-grow:${t.valor};background:${t.s.cor}"></i>`).join("")}</div>` : ""}</div>`;
    };
    return `<p class="cg-nota">Por mês de abertura do orçamento</p>
    <div class="cg">
      <div class="cg-y" aria-hidden="true">${marcas.map(v => `<span style="bottom:${pct(v)}">R$ ${esc(curto(v))}</span>`).join("")}</div>
      <div class="cg-plot">${marcas.map(v => `<hr style="bottom:${pct(v)}">`).join("")}${meses.map(coluna).join("")}</div>
      <div class="cg-x">${meses.map(m => `<span>${esc(m.nome)}</span>`).join("")}</div>
    </div>
    <ul class="pilha-leg">${series.map(s => `<li><i aria-hidden="true" style="background:${s.cor}"></i><span>${esc(s.nome)}</span><b>${s.ds.length}</b><span class="v">${money(soma(s.ds))}</span></li>`).join("")}</ul>`;
  }

  Object.assign(V, { bars, colunas });
})();
