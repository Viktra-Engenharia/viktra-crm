/* Gráficos de barra compartilhados: bars (barra horizontal com rótulo, valor e link opcional), usada pelo Painel pós-venda,
   e pilha (uma barra em pilha com legenda), usada pelo Painel comercial. */
(function () {
  const { esc, money } = V;

  /* rows: [rótulo, valor, texto à direita, href?]; cls define a cor (ex.: "or" para origem) */
  function bars(rows, max, cls) {
    return rows.map(([l, v, txt, href]) => `<div class="bar"><span class="l">${href ? `<a href="${esc(href)}">${esc(l)}</a>` : esc(l)}</span><span class="b"><i class="${cls || ""}" style="width:${max ? Math.max(2, 100 * v / max) : 0}%"></i></span><span class="v">${esc(txt)}</span></div>`).join("");
  }

  /* uma barra horizontal em pilha, com legenda. partes: [{ nome, n, valor, cor }]; a largura segue a quantidade.
     A cor nunca vai sozinha: a legenda repete nome, quantidade e valor, na mesma ordem dos trechos */
  function pilha(partes, vazio) {
    if (!partes.some(p => p.n)) return `<p class="empty">${esc(vazio)}</p>`;
    const rot = p => `${p.nome}: ${p.n} ${p.n === 1 ? "orçamento" : "orçamentos"}, ${money(p.valor)}`;
    return `<div class="pilha">${partes.filter(p => p.n).map(p => `<i role="img" tabindex="0" title="${esc(rot(p))}" aria-label="${esc(rot(p))}" style="flex-grow:${p.n};background:${p.cor}"></i>`).join("")}</div>
    <ul class="pilha-leg">${partes.map(p => `<li><i aria-hidden="true" style="background:${p.cor}"></i><span>${esc(p.nome)}</span><b>${p.n}</b><span class="v">${money(p.valor)}</span></li>`).join("")}</ul>`;
  }

  Object.assign(V, { bars, pilha });
})();
