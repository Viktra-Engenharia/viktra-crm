/* Gráficos de barra compartilhados: bars (barra horizontal com rótulo, valor e link opcional) e funilHtml (funil por etapa de V.STAGES).
   Usados pelo Painel comercial, pelo Painel pós-venda e por Orçamentos. */
(function () {
  const { esc, money } = V;

  /* rows: [rótulo, valor, texto à direita, href?]; cls define a cor (ex.: "or" para origem) */
  function bars(rows, max, cls) {
    return rows.map(([l, v, txt, href]) => `<div class="bar"><span class="l">${href ? `<a href="${esc(href)}">${esc(l)}</a>` : esc(l)}</span><span class="b"><i class="${cls || ""}" style="width:${max ? Math.max(2, 100 * v / max) : 0}%"></i></span><span class="v">${esc(txt)}</span></div>`).join("");
  }

  /* uma linha por etapa: quantos orçamentos e quanto vale; href opcional torna o nome um link */
  function funilHtml(deals, href) {
    const funil = V.STAGES.map(s => { const ds = deals.filter(d => d.stage === s); return [s, ds.length, ds.reduce((t, d) => t + d.valor, 0)]; });
    const maxF = Math.max(1, ...funil.map(f => f[1]));
    return `<div class="card" id="w-funil"><h2>Funil por etapa</h2>${bars(funil.map(([s, n, v]) => [s, n, `${n} · ${money(v)}`, href]), maxF)}</div>`;
  }

  Object.assign(V, { bars, funilHtml });
})();
