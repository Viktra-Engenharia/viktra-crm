/* Turns every textarea[data-rich] into an editor with bold, italic, underline and lists. The textarea stays in
   the form, hidden, with MARK + HTML (apps/core/richtext.py, which cleans it on the server). */
(function () {
  var MARK = "<!--rich-->";
  var TOOLS = [
    ["bold", "Negrito", "<b>N</b>"],
    ["italic", "Itálico", "<i>I</i>"],
    ["underline", "Sublinhado", "<u>S</u>"],
    ["insertUnorderedList", "Lista", "•&#8202;—"],
    ["insertOrderedList", "Lista numerada", "1.&#8202;—"]
  ];

  // Only a marked value, which the server has already cleaned, is read as HTML.
  function load(editor, value) {
    if (value.indexOf(MARK) === 0) {
      editor.innerHTML = value.slice(MARK.length);
      return;
    }
    value.split(/\r?\n/).forEach(function (line, index) {
      if (index) editor.appendChild(document.createElement("br"));
      editor.appendChild(document.createTextNode(line));
    });
  }

  function press(toolbar) {
    toolbar.querySelectorAll("button").forEach(function (button) {
      button.setAttribute("aria-pressed", document.queryCommandState(button.dataset.command));
    });
  }

  function enhance(textarea) {
    if (textarea.richEditor) return;
    var box = document.createElement("div");
    var toolbar = document.createElement("div");
    var editor = document.createElement("div");
    box.className = "rich";
    toolbar.className = "rich-toolbar";
    toolbar.setAttribute("role", "toolbar");
    toolbar.setAttribute("aria-label", "Formatação");
    TOOLS.forEach(function (tool) {
      var button = document.createElement("button");
      button.type = "button";
      button.dataset.command = tool[0];
      button.title = tool[1];
      button.setAttribute("aria-label", tool[1]);
      button.setAttribute("aria-pressed", "false");
      button.innerHTML = tool[2];
      // Keeps the selection in the editor.
      button.addEventListener("mousedown", function (event) { event.preventDefault(); });
      button.addEventListener("click", function () {
        editor.focus();
        document.execCommand("styleWithCSS", false, false);
        document.execCommand(tool[0]);
        press(toolbar);
      });
      toolbar.appendChild(button);
    });

    editor.className = "rich-editor rich-text";
    editor.contentEditable = "true";
    editor.setAttribute("role", "textbox");
    editor.setAttribute("aria-multiline", "true");
    if (textarea.placeholder) editor.dataset.placeholder = textarea.placeholder;
    editor.style.minHeight = Math.max(textarea.rows * 1.5 + 1, 5) + "em";
    load(editor, textarea.value);

    // The label now names the editor: it leaves the textarea, so that only one field answers to it.
    var label = textarea.id && document.querySelector('label[for="' + textarea.id + '"]');
    if (label) {
      label.id = textarea.id + "_label";
      label.removeAttribute("for");
      label.addEventListener("click", function () { editor.focus(); });
      editor.setAttribute("aria-labelledby", label.id);
    }

    function sync() {
      var empty = !editor.textContent.trim();
      // For the placeholder: an empty list still shows its bullet.
      editor.classList.toggle("is-empty", empty && !editor.querySelector("li"));
      textarea.value = empty ? "" : MARK + editor.innerHTML;
    }
    editor.classList.toggle("is-empty", !textarea.value);
    editor.addEventListener("input", sync);
    editor.addEventListener("paste", function (event) {
      event.preventDefault();
      document.execCommand("insertText", false, event.clipboardData.getData("text/plain"));
    });
    editor.addEventListener("drop", function (event) { event.preventDefault(); });
    ["keyup", "mouseup", "focus"].forEach(function (name) {
      editor.addEventListener(name, function () { press(toolbar); });
    });

    box.append(toolbar, editor);
    textarea.after(box);
    textarea.hidden = true;
    textarea.richEditor = editor;
  }

  function enhanceAll(root) {
    if (root.matches && root.matches("textarea[data-rich]")) enhance(root);
    root.querySelectorAll("textarea[data-rich]").forEach(enhance);
  }

  // Dialogs and other parts of the page arrive later, by htmx.
  new MutationObserver(function (changes) {
    changes.forEach(function (change) {
      change.addedNodes.forEach(function (node) { if (node.nodeType === 1) enhanceAll(node); });
    });
  }).observe(document.body, { childList: true, subtree: true });
  enhanceAll(document);
})();
