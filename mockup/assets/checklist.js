/* Checklist por tipo de orçamento (setor + tipo, os mesmos de V.SETORES).
   As listas reais ainda não foram definidas: para definir, basta preencher aqui.
   "padrao" vale para todo o setor; "tipos" tem a lista de cada tipo (se vazia, vale a "padrao").
   Ex.: "Fotovoltaico rural": ["Conta de luz recebida", "Fotos do telhado"] */
(function () {
  V.CHECKLISTS = {};
  Object.entries(V.SETORES).forEach(([setor, tipos]) => {
    V.CHECKLISTS[setor] = { padrao: [], tipos: Object.fromEntries(tipos.map(t => [t, []])) };
  });

  /* a lista do tipo, se não estiver vazia; senão a padrão do setor */
  V.checklistModelo = (setor, tipo) => {
    const s = V.CHECKLISTS[setor];
    if (!s) return [];
    const l = s.tipos && s.tipos[tipo];
    return l && l.length ? l.slice() : (s.padrao || []).slice();
  };

  /* Garante d.checklist com itens { nome, ok, em, por, modelo }. Entram os itens do modelo atual que faltam;
     saem os vindos de modelo (modelo: true) que não estão no modelo atual e não foram marcados.
     Itens marcados e os adicionados à mão ficam. Devolve true se mudou. */
  V.sincronizarChecklist = d => {
    let mudou = false;
    if (!Array.isArray(d.checklist)) { d.checklist = []; mudou = true; }
    const modelo = V.checklistModelo(d.setor, d.tipo);
    const antes = d.checklist.length;
    d.checklist = d.checklist.filter(i => !(i.modelo && !i.ok && !modelo.includes(i.nome)));
    if (d.checklist.length !== antes) mudou = true;
    modelo.forEach(nome => {
      if (!d.checklist.some(i => i.nome === nome)) { d.checklist.push({ nome, ok: false, em: null, por: null, modelo: true }); mudou = true; }
    });
    return mudou;
  };
})();
