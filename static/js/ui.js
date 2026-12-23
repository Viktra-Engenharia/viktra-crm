/* The dialog, the notices and the filters of every screen (templates/ui, apps/core/screens.py). htmx 4: the
   request context comes in event.detail.ctx, and error answers are swapped unless stopped here. */
(function () {
  var TOAST_MS = 5000, SEARCH_MS = 300, toastTimer, searchTimer;

  function box() { return document.getElementById("ui-dialog"); }

  function toast(message) {
    var element = document.getElementById("ui-toast");
    element.textContent = message;
    element.className = "toast";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      element.textContent = "";
      element.className = "";
    }, TOAST_MS);
  }

  function refreshLists() {
    document.querySelectorAll("[data-live]").forEach(function (region) { htmx.trigger(region, "live:refresh"); });
  }

  /* ---------- dialog ---------- */

  function forDialog(ctx) {
    var dialog = box();
    return !!dialog && !!ctx && (ctx.target === dialog || ctx.target === "#" + dialog.id);
  }

  // The dialog that asked was closed while the answer was on its way: the one there now is another.
  function late(ctx) {
    return !!ctx.fromDialog && !ctx.sourceElement.isConnected;
  }

  function failed(ctx) {
    var message = "Não foi possível concluir. Recarregue a página e tente de novo.";
    var dialog = box();
    if (!dialog.open || late(ctx)) return toast(message);
    var notice = document.createElement("div");
    notice.className = "notice error";
    notice.setAttribute("role", "alert");
    notice.textContent = message;
    dialog.prepend(notice);
    dialog.scrollTop = 0;
  }

  document.addEventListener("htmx:before:request", function (event) {
    var ctx = event.detail.ctx;
    if (forDialog(ctx)) ctx.fromDialog = box().contains(ctx.sourceElement);
  });

  document.addEventListener("htmx:before:swap", function (event) {
    var ctx = event.detail.ctx;
    if (!forDialog(ctx)) return;
    if ([200, 204, 422].indexOf(ctx.response.status) < 0) {
      event.preventDefault();
      failed(ctx);
    } else if (late(ctx)) {
      event.preventDefault();
    }
  });

  document.addEventListener("htmx:after:swap", function (event) {
    var ctx = event.detail.ctx;
    if (!forDialog(ctx) || ctx.response.status === 204) return;
    if (!box().open) box().showModal();
    box().scrollTop = 0;
  });

  document.addEventListener("htmx:error", function (event) {
    if (event.detail && forDialog(event.detail.ctx)) failed(event.detail.ctx);
  });

  // The server's saved(): see apps/core/screens.py.
  // htmx fires it on the sender, or on the document once the sender is gone: only the open dialog's closes it.
  document.addEventListener("ui:saved", function (event) {
    // The page's own record is gone: the next page shows the notice, and Back does not return here.
    if (event.detail.goto) {
      sessionStorage.setItem("ui-toast", event.detail.message);
      return location.replace(event.detail.goto);
    }
    if (box().open && box().contains(event.target)) box().close();
    toast(event.detail.message);
    refreshLists();
  });

  // "close" does not bubble, hence the capture. A list may have changed under a refused form.
  document.addEventListener("close", function (event) {
    if (event.target !== box() || box().open) return;
    box().textContent = "";
    refreshLists();
  }, true);

  /* ---------- filters ---------- */

  function filtersForm() { return document.getElementById("filtros"); }

  function labelFilters(form) {
    var button = form.querySelector("[data-filtrar]");
    var open = form.classList.contains("aberto");
    var used = Array.from(form.querySelectorAll("select")).filter(function (s) { return s.value; }).length;
    button.textContent = open ? "Fechar filtros" : used ? "Filtros (" + used + " em uso)" : "Filtros";
    button.setAttribute("aria-expanded", open);
  }

  // The address keeps the filters, so that reloading the page keeps them too.
  function keepInAddress(form) {
    var params = new URLSearchParams();
    new FormData(form).forEach(function (value, name) { if (value) params.append(name, value); });
    var query = params.toString();
    history.replaceState(history.state, "", location.pathname + (query ? "?" + query : ""));
  }

  function inFilters(target) {
    var form = filtersForm();
    return form && form.contains(target) ? form : null;
  }

  // static/js/live.js already asks for the rows when a filter changes.
  document.addEventListener("change", function (event) {
    var form = inFilters(event.target);
    if (!form) return;
    keepInAddress(form);
    labelFilters(form);
  });

  document.addEventListener("input", function (event) {
    var form = inFilters(event.target);
    if (!form || event.target.type !== "search") return;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () {
      keepInAddress(form);
      refreshLists();
    }, SEARCH_MS);
  });

  document.addEventListener("submit", function (event) {
    if (event.target !== filtersForm()) return;
    event.preventDefault();
    keepInAddress(event.target);
    refreshLists();
  });

  /* ---------- clicks ---------- */

  document.addEventListener("click", function (event) {
    if (event.target.closest("[data-close]")) box().close();
    // A menu left open would keep its list from refreshing: a choice or a click outside closes it.
    var choice = event.target.closest("details.more .menu button");
    document.querySelectorAll("details.more[open]").forEach(function (menu) {
      if (choice || !menu.contains(event.target)) menu.open = false;
    });
    if (event.target.closest("[data-filtrar]")) {
      var form = filtersForm();
      form.classList.toggle("aberto");
      labelFilters(form);
    }
  });

  document.addEventListener("DOMContentLoaded", function () {
    if (filtersForm()) labelFilters(filtersForm());
    var waiting = sessionStorage.getItem("ui-toast");
    if (waiting && document.getElementById("ui-toast")) {
      sessionStorage.removeItem("ui-toast");
      toast(waiting);
    }
  });
})();
