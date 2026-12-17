/* Checklist por tipo de orçamento (setor + tipo, os mesmos de V.SETORES).
   Todos os tipos começam com a mesma lista genérica; a equipe edita a de cada tipo na própria tela (DB.modelosChecklist).
   "padrao" vale para todo o setor; "tipos" tem a lista de cada tipo (se vazia, vale a "padrao").
   Ex.: "Fotovoltaico rural": ["Conta de luz recebida", "Fotos do telhado"] */
(function () {
  const GENERICA = ["Dados do cliente conferidos", "Informações técnicas recebidas", "Fotos do local recebidas", "Visita técnica feita, se necessária", "Arquivo do orçamento no Drive"];
  V.CHECKLISTS = {};
  Object.entries(V.SETORES).forEach(([setor, tipos]) => {
    V.CHECKLISTS[setor] = { padrao: GENERICA.slice(), tipos: Object.fromEntries(tipos.map(t => [t, []])) };
  });

  /* a lista do tipo, se não estiver vazia; senão a padrão do setor */
  V.checklistModelo = (setor, tipo) => {
    const editada = ((V.db && V.db.modelosChecklist) || {})[tipo];
    if (editada) return editada.slice();
    const s = V.CHECKLISTS[setor];
    if (!s) return [];
    const l = s.tipos && s.tipos[tipo];
    return l && l.length ? l.slice() : (s.padrao || []).slice();
  };

  /* troca a lista do tipo (lista vazia = o tipo não tem itens padrão). Itens já marcados nos orçamentos ficam. */
  V.salvarModeloChecklist = (tipo, itens) => {
    const DB = V.db; (DB.modelosChecklist = DB.modelosChecklist || {})[tipo] = [...new Set(itens.map(x => x.trim()).filter(Boolean))];
    V.save();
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
