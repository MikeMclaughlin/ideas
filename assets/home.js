(function () {
  "use strict";
  var I = window.Ideas;
  var all = [];

  function card(p) {
    var a = I.el("a", { class: "card", href: I.pageUrl(p.slug) });
    a.appendChild(I.el("h2", { class: "card-title", text: p.title }));
    if (p.summary) a.appendChild(I.el("p", { class: "card-summary", text: p.summary }));
    var meta = I.el("p", { class: "card-meta" });
    meta.appendChild(I.el("span", { class: "badge", text: p.version }));
    meta.appendChild(I.el("span", { text: "Updated " + I.formatET(p.updated_at) }));
    a.appendChild(meta);
    return a;
  }

  function draw(list) {
    var dir = document.getElementById("directory");
    dir.textContent = "";
    if (!list.length) {
      dir.appendChild(I.el("p", { class: "muted", text: all.length ? "No pages match your search." : "No pages published yet." }));
      return;
    }
    list.forEach(function (p) { dir.appendChild(card(p)); });
  }

  I.loadManifest().then(function (pages) {
    all = pages;
    I.renderHeader(pages, null);
    I.renderFooter({ count: pages.length, updated_at: pages.length ? pages[0].updated_at : null });
    draw(all);
    var input = document.getElementById("search");
    input.addEventListener("input", function () {
      var q = input.value.trim().toLowerCase();
      draw(!q ? all : all.filter(function (p) {
        return (p.title + " " + (p.summary || "") + " " + p.slug).toLowerCase().indexOf(q) !== -1;
      }));
    });
  }).catch(function (e) {
    I.renderHeader([], null);
    I.showError("directory", e.message);
  });
})();
