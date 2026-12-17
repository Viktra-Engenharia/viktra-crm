/* Loaded in <head>: the theme is applied before the first paint. */
(function () {
  var KEY = "crm-theme";
  var root = document.documentElement;
  var stored = localStorage.getItem(KEY);
  root.dataset.theme = stored || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");

  document.addEventListener("DOMContentLoaded", function () {
    var theme = document.getElementById("theme");
    function labelTheme() {
      var dark = root.dataset.theme === "dark";
      theme.textContent = dark ? "☀ Modo claro" : "☾ Modo escuro";
      theme.setAttribute("aria-pressed", dark);
    }
    if (theme) {
      theme.addEventListener("click", function () {
        root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
        localStorage.setItem(KEY, root.dataset.theme);
        labelTheme();
      });
      labelTheme();
    }

    var shell = document.querySelector(".shell");
    var button = document.getElementById("menu-btn");
    if (!shell || !button) return;
    function openMenu(open) {
      shell.classList.toggle("menu-aberto", open);
      button.setAttribute("aria-expanded", open);
      button.textContent = open ? "Fechar" : "Menu";
    }
    button.addEventListener("click", function () {
      openMenu(!shell.classList.contains("menu-aberto"));
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && shell.classList.contains("menu-aberto")) openMenu(false);
    });
  });
})();
