/* search-select: a list of records is searched by typing part of the name (select[data-search]).
   The <select> stays in the form, hidden, and holds the value: choosing sets it and fires "change". */
(function () {
  var count = 0;

  function plain(text) {
    return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  }

  function make(tag, attributes, text) {
    var element = document.createElement(tag);
    Object.keys(attributes).forEach(function (name) { element.setAttribute(name, attributes[name]); });
    if (text) element.textContent = text;
    return element;
  }

  // The wrapper says it was done: htmx may rewrite the attributes of a swapped element by its id.
  function enhance(select) {
    if (select.parentElement.classList.contains("search-select")) return;
    var id = (select.id || "search-select-" + (++count)) + "-search";
    var label = select.labels && select.labels[0];
    var focused = document.activeElement === select;
    var empty = Array.from(select.options).find(function (option) { return !option.value; });
    var wrapper = make("div", { "class": "search-select" });
    var input = make("input", {
      type: "text", id: id, role: "combobox", "aria-expanded": "false", "aria-autocomplete": "list",
      "aria-controls": id + "-list", autocomplete: "off", spellcheck: "false",
      placeholder: empty ? empty.textContent : ""
    });
    var popup = make("div", { "class": "search-select-pop" });
    var list = make("div", { id: id + "-list", role: "listbox", "aria-label": "Opções" });
    var none = make("div", { "class": "search-select-none", role: "status" });
    var shown = [], active = -1, told = select.value;

    select.parentNode.insertBefore(wrapper, select);
    popup.append(list, none);
    wrapper.append(select, input, popup);
    popup.hidden = true;
    input.disabled = select.disabled;
    select.required = false; // the browser cannot point at a hidden field; the server validates
    if (label) label.htmlFor = id;

    function chosenText() {
      var option = select.options[select.selectedIndex];
      return option && option.value ? option.textContent : "";
    }

    function isOpen() { return !popup.hidden; }

    function highlight(index) {
      if (shown[active]) shown[active].classList.remove("active");
      active = index;
      if (!shown[active]) return input.removeAttribute("aria-activedescendant");
      shown[active].classList.add("active");
      shown[active].scrollIntoView({ block: "nearest" });
      input.setAttribute("aria-activedescendant", shown[active].id);
    }

    // Every typed word must be in the name, whatever its accents and case.
    function open(query) {
      var words = plain(query).split(/\s+/).filter(Boolean);
      var groups = new Map();
      list.textContent = "";
      shown = [];
      Array.from(select.options).forEach(function (option, index) {
        var name = plain(option.textContent);
        if (words.length && !option.value) return;
        if (!words.every(function (word) { return name.indexOf(word) >= 0; })) return;
        var parent = list, group = option.parentElement;
        if (group.tagName === "OPTGROUP") {
          if (!groups.has(group)) {
            var box = make("div", { role: "group", "aria-label": group.label });
            box.append(make("div", { "class": "search-select-group", "aria-hidden": "true" }, group.label));
            list.append(box);
            groups.set(group, box);
          }
          parent = groups.get(group);
        }
        var item = make("div", {
          id: id + "-" + index, role: "option", "aria-selected": String(option.selected), "data-index": index
        }, option.textContent);
        parent.append(item);
        shown.push(item);
      });
      none.textContent = shown.length ? "" : "Nada encontrado";
      popup.hidden = false;
      input.setAttribute("aria-expanded", "true");
      var current = shown.findIndex(function (item) { return item.getAttribute("aria-selected") === "true"; });
      active = -1;
      highlight(words.length || current < 0 ? 0 : current);
      popup.scrollIntoView({ block: "nearest" });
    }

    function close() {
      popup.hidden = true;
      input.setAttribute("aria-expanded", "false");
      input.removeAttribute("aria-activedescendant");
    }

    function tell() {
      if (select.value === told) return;
      told = select.value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }

    function choose(item) {
      select.selectedIndex = Number(item.dataset.index);
      input.value = chosenText();
      close();
      tell();
    }

    input.value = chosenText();

    input.addEventListener("click", function () {
      if (isOpen()) return;
      input.select();
      open("");
    });

    input.addEventListener("input", function () {
      // Emptied: nothing is chosen. Told on leaving, so that the next choice is the only request.
      if (!input.value) select.value = "";
      open(input.value);
    });

    input.addEventListener("keydown", function (event) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        if (!isOpen()) return open("");
        var step = event.key === "ArrowDown" ? 1 : -1;
        highlight(Math.max(0, Math.min(shown.length - 1, active + step)));
      } else if (event.key === "Enter" && isOpen()) {
        event.preventDefault();
        if (shown[active]) choose(shown[active]);
      } else if (event.key === "Escape" && isOpen()) {
        event.preventDefault(); // or the dialog would close too
        event.stopPropagation();
        input.value = chosenText();
        close();
      }
    });

    // What is typed is not a value: only the select's "change" leaves here.
    input.addEventListener("change", function (event) { event.stopPropagation(); });

    // The screen never shows one thing and sends another.
    input.addEventListener("blur", function () {
      input.value = chosenText();
      close();
      tell();
    });

    // Keeps the focus in the field while a finger or the mouse is on the list.
    popup.addEventListener("mousedown", function (event) { event.preventDefault(); });

    list.addEventListener("click", function (event) {
      var item = event.target.closest("[role=option]");
      if (item) choose(item);
    });

    if (focused) input.focus();
  }

  function enhanceAll() {
    document.querySelectorAll("select[data-search]").forEach(enhance);
  }

  // Dialogs and swaps of htmx bring new lists.
  new MutationObserver(enhanceAll).observe(document.documentElement, { childList: true, subtree: true });
  enhanceAll();
})();
