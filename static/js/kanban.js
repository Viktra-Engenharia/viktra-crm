/* Dragging a card to another column of the Kanban (SortableJS, static/js/vendor). The move is asked to the
   server, which applies the rules of "Mover etapa" and, for Em negociação, answers with that dialog. */
(function () {
  function move(event) {
    var card = event.item, stage = event.to.dataset.stage;
    if (event.to === event.from) return;
    // Back where it was: the board only changes once the server has saved.
    event.from.insertBefore(card, event.from.children[event.oldIndex] || null);
    htmx.ajax("POST", card.dataset.move, {
      source: card, target: "#ui-dialog", values: {version: card.dataset.version, stage: stage}
    });
  }

  // Again after each refresh of the rows: the columns are new elements.
  function bind() {
    document.querySelectorAll("[data-stage]").forEach(function (column) {
      if (Sortable.get(column)) return;
      // The delay lets a finger scroll the board; on a phone there is also the "Mover etapa" button.
      Sortable.create(column, {group: "stages", sort: false, draggable: ".kcard", delay: 250,
                               delayOnTouchOnly: true, onEnd: move});
    });
  }

  document.addEventListener("DOMContentLoaded", bind);
  document.addEventListener("htmx:after:swap", bind);
})();
