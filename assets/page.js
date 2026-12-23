(function () {
  "use strict";
  var I = window.Ideas;
  var C = window.IdeasCharts;
  var SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

  function heading(b) {
    var lvl = b.level === 3 ? "h3" : b.level === 4 ? "h4" : "h2";
    return I.el(lvl, { text: b.text });
  }

  function block(b) {
    switch (b.type) {
      case "heading": return heading(b);
      case "paragraph": {
        var p = I.el("p"); I.appendRich(p, b.text); return p;
      }
      case "note": {
        var n = I.el("aside", { class: "note" }); I.appendRich(n, b.text); return n;
      }
      case "list": {
        var ul = I.el(b.ordered ? "ol" : "ul");
        (b.items || []).forEach(function (it) {
          var li = I.el("li"); I.appendRich(li, it); ul.appendChild(li);
        });
        return ul;
      }
      case "table": {
        var wrap = I.el("div", { class: "table-wrap", tabindex: "0", role: "region" });
        var t = I.el("table");
        var thead = I.el("thead"), hr = I.el("tr");
        (b.columns || []).forEach(function (c) {
          var th = I.el("th", { scope: "col" }); I.appendRich(th, c); hr.appendChild(th);
        });
        thead.appendChild(hr); t.appendChild(thead);
        var tb = I.el("tbody");
        (b.rows || []).forEach(function (row) {
          var tr = I.el("tr");
          row.forEach(function (cell) {
            var td = I.el("td"); I.appendRich(td, cell); tr.appendChild(td);
          });
          tb.appendChild(tr);
        });
        t.appendChild(tb); wrap.appendChild(t);
        if (b.caption) wrap.setAttribute("aria-label", b.caption);
        return wrap;
      }
      case "kpis": return C.kpis(b);
      case "bar_chart": return C.barChart(b);
      case "chart_grid": return C.chartGrid(b);
      case "growth_chart": return C.growthChart(b);
      case "card_grid": return C.cardGrid(b);
      case "scatter_plot": return C.scatterPlot(b);
      case "details": return C.detailsBlock(b, block);
      default:
        return null;
    }
  }

  function render(page) {
    document.title = page.title + " · Ideas";
    var c = document.getElementById("content");
    c.textContent = "";
    c.appendChild(I.el("h1", { class: "page-title", text: page.title }));
    if (page.summary) c.appendChild(I.el("p", { class: "lead", text: page.summary }));
    if (page.prompt) {
      var d = I.el("details", { class: "prompt" });
      d.appendChild(I.el("summary", { text: "Prompt used" }));
      d.appendChild(I.el("p", { text: page.prompt }));
      c.appendChild(d);
    }
    (page.sections || []).forEach(function (b) {
      var node = block(b);
      if (node) c.appendChild(node);
    });
  }

  var slug = new URLSearchParams(window.location.search).get("slug") || "";
  I.loadManifest().then(function (pages) {
    I.renderHeader(pages, slug);
    if (!SLUG_RE.test(slug)) throw new Error("No valid page was requested.");
    var entry = pages.filter(function (p) { return p.slug === slug; })[0];
    if (!entry) throw new Error("There is no page called \"" + slug + "\".");
    return I.loadJSON("data/pages/" + slug + ".json").then(function (page) {
      render(page);
      I.renderFooter({ version: page.version, updated_at: page.updated_at });
    });
  }).catch(function (e) {
    I.showError("content", e.message);
    I.renderFooter(null);
  });
})();
