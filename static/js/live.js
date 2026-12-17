/* Live list regions: the elements written with {% live_region %} (see apps/core/live.py). htmx keeps the time
   and makes the requests; here it is decided when not to ask, when not to swap, and which version is shown. */
(function () {
  var REGION = "[data-live]";
  // Something open or being dragged inside the region: a swap would undo it.
  var OPEN = "dialog[open], details[open], [aria-expanded='true'], .sortable-chosen, .sortable-ghost, [data-live-hold]";

  // Where a swap would take away what is being typed. A link or a button that kept the focus is not.
  var TYPING = "input:not([type=button]):not([type=submit]):not([type=reset]):not([type=checkbox]):not([type=radio]),"
    + " select, textarea, [contenteditable]:not([contenteditable='false'])";

  function typing(region) {
    var field = document.activeElement;
    return !!field && region.contains(field) && field.matches(TYPING);
  }

  function held(region) {
    return document.visibilityState !== "visible" || typing(region)
      || region.matches("[data-live-hold]") || !!region.querySelector(OPEN);
  }

  // The filters as they are now, to tell whether the rows on screen still answer to them.
  function filters(region) {
    var selector = region.getAttribute("hx-include");
    if (!selector) return "";
    var fields = "input, select, textarea";
    var found = Array.from(document.querySelectorAll(selector)).flatMap(function (box) {
      return box.matches(fields) ? [box] : Array.from(box.querySelectorAll(fields));
    });
    return JSON.stringify(found.map(function (field) {
      if (field.type === "checkbox" || field.type === "radio") return [field.name, field.value, field.checked];
      if (field.selectedOptions) return [field.name, Array.from(field.selectedOptions, function (o) { return o.value; })];
      return [field.name, field.value];
    }));
  }

  // htmx events of the region's own requests; those of buttons and forms inside it are not ours.
  function on(name, handle) {
    document.addEventListener(name, function (event) {
      var ctx = event.detail && event.detail.ctx;
      var element = ctx ? ctx.sourceElement : event.target;
      if (element && element.matches && element.matches(REGION)) handle(element, ctx, event);
    });
  }

  // The server rendered the region with the filters the page arrived with.
  on("htmx:after:init", function (region) {
    region.liveFilters = filters(region);
  });

  // With `v` the server answers only if something changed. New filters need the rows anyway.
  on("htmx:config:request", function (region, ctx) {
    ctx.liveFilters = filters(region);
    if (ctx.liveFilters === region.liveFilters) ctx.request.body.set("v", region.dataset.live);
    else ctx.request.body.delete("v");
  });

  on("htmx:before:request", function (region, ctx, event) {
    if (held(region)) event.preventDefault();
  });

  // Asked again: the person may have got to the region while the answer was on its way. And htmx 4 swaps
  // error pages too, so nothing goes in that live_response did not send.
  on("htmx:before:swap", function (region, ctx, event) {
    if (held(region) || !ctx.response.headers.get("X-Live-Version")) event.preventDefault();
  });

  on("htmx:after:swap", function (region, ctx) {
    var version = ctx.response.headers.get("X-Live-Version");
    if (!version) return;
    region.dataset.live = version;
    region.liveFilters = ctx.liveFilters;
  });

  function refresh(region) {
    htmx.trigger(region, "live:refresh");
  }

  document.addEventListener("change", function (event) {
    document.querySelectorAll(REGION).forEach(function (region) {
      var selector = region.getAttribute("hx-include");
      if (selector && event.target.closest(selector)) refresh(region);
    });
  });

  // Coming back to the tab shows what is new without waiting for the next turn.
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible") document.querySelectorAll(REGION).forEach(refresh);
  });
})();
