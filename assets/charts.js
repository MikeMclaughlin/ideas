/* Graphical blocks for Ideas pages: kpis, chart_grid, bar_chart, growth_chart,
   card_grid and details. Charts are inline SVG built with DOM APIs (no innerHTML,
   no inline styles, no external libraries), so the site CSP stays unchanged. */
(function () {
  "use strict";
  var I = window.Ideas;
  var el = I.el;
  var SVG_NS = "http://www.w3.org/2000/svg";
  var uid = 0;

  function svg(tag, attrs, text) {
    var n = document.createElementNS(SVG_NS, tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (attrs[k] != null) n.setAttribute(k, String(attrs[k]));
    });
    if (text != null) n.textContent = String(text);
    return n;
  }
  function r1(v) { return Math.round(v * 10) / 10; }

  /* Re-draw a chart whenever its container width changes (rotation, resize). */
  function responsive(container, draw) {
    var last = -1;
    function run() {
      var w = Math.round(container.clientWidth);
      if (w === last || w === 0) return;
      last = w;
      draw(w);
    }
    if (window.ResizeObserver) new ResizeObserver(run).observe(container);
    else window.addEventListener("resize", run);
    // First draw happens once the node is in the document.
    if (window.requestAnimationFrame) requestAnimationFrame(run); else setTimeout(run, 0);
    setTimeout(run, 50);
  }

  function niceStep(max) {
    var raw = max / 4, mag = Math.pow(10, Math.floor(Math.log10(raw || 1))), n = raw / mag;
    var s = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
    return s * mag;
  }
  function trimNum(v) {
    var a = Math.abs(v);
    var d = a >= 100 ? 0 : a >= 10 ? 1 : a >= 1 ? 1 : 2;
    var s = v.toFixed(d);
    return s.indexOf(".") >= 0 ? s.replace(/0+$/, "").replace(/\.$/, "") : s;
  }
  function fmtUnit(v, unit) {
    unit = unit || "";
    if (unit.charAt(0) === "$") return "$" + trimNum(v) + unit.slice(1);
    return trimNum(v) + unit;
  }

  function wrapText(text, maxChars) {
    var words = String(text).split(/\s+/), lines = [], cur = "";
    words.forEach(function (w) {
      if (!cur) cur = w;
      else if ((cur + " " + w).length <= maxChars) cur += " " + w;
      else { lines.push(cur); cur = w; }
    });
    if (cur) lines.push(cur);
    return lines;
  }
  function textLines(x, cy, lines, attrs, lh) {
    var t = svg("text", attrs);
    var start = cy - (lines.length - 1) * lh / 2;
    lines.forEach(function (ln, i) {
      t.appendChild(svg("tspan", { x: x, y: r1(start + i * lh) }, ln));
    });
    return t;
  }

  function head(b, cls) {
    var h = el("div", { class: "chart-head" });
    if (b.title) h.appendChild(el("h3", { class: "chart-title" + (cls ? " " + cls : ""), text: b.title }));
    if (b.subtitle) h.appendChild(el("p", { class: "chart-sub", text: b.subtitle }));
    return h;
  }

  function swatch(cls) { return el("span", { class: "swatch " + cls, "aria-hidden": "true" }); }

  function legend(items) {
    var l = el("ul", { class: "legend" });
    items.forEach(function (it) {
      l.appendChild(el("li", null, [swatch(it.cls), it.text]));
    });
    return l;
  }

  /* ---------- KPIs ---------- */
  function kpis(b) {
    var wrap = el("div", { class: "kpis", role: "list" });
    (b.items || []).forEach(function (it) {
      var k = el("div", { class: "kpi", role: "listitem" });
      k.appendChild(el("div", { class: "kpi-value", text: it.value }));
      k.appendChild(el("div", { class: "kpi-label", text: it.label }));
      if (it.note) k.appendChild(el("div", { class: "kpi-note", text: it.note }));
      wrap.appendChild(k);
    });
    return wrap;
  }

  /* ---------- Horizontal bar chart ---------- */
  function barChart(b) {
    var fig = el("figure", { class: "chart bar-chart" });
    var hd = head(b);
    var items = b.items || [];
    var hasHi = items.some(function (it) { return it.highlight; });
    if (hasHi) {
      var lg = [];
      if (items.some(function (it) { return !it.highlight; })) lg.push({ cls: "sw-base", text: b.base_label || "Other" });
      lg.push({ cls: "sw-hi", text: b.highlight_label || "Highlighted" });
      hd.appendChild(legend(lg));
    }
    fig.appendChild(hd);
    var plot = el("div", { class: "chart-plot" });
    fig.appendChild(plot);

    responsive(plot, function (W) {
      plot.textContent = "";
      var narrow = W < 480;
      var fs = narrow ? 12 : 13;
      var labelW = narrow ? 0 : Math.min(210, Math.round(W * 0.32));
      var valReserve = narrow ? 66 : 84;
      var x0 = narrow ? 2 : labelW + 8;
      var x1 = Math.max(x0 + 40, W - valReserve);
      var barH = narrow ? 14 : 18, top = 4;
      var axisH = 22;
      var maxV = 0;
      items.forEach(function (it) { if (it.value > maxV) maxV = it.value; });
      var step = niceStep(maxV || 1);
      var axisMax = Math.ceil((maxV || 1) / step - 1e-9) * step;
      function X(v) { return x0 + (v / axisMax) * (x1 - x0); }

      // Row geometry: on phones the name sits above a full-width bar.
      var rows = [], y = top;
      var nameChars = Math.floor((labelW - 4) / (fs * 0.56));
      items.forEach(function (it) {
        var lines = narrow ? [it.label] : wrapText(it.label, Math.max(6, nameChars));
        var h = narrow ? 42 : Math.max(32, lines.length * 15 + 12);
        rows.push({ it: it, lines: lines, y: y, h: h });
        y += h;
      });
      var H = y + axisH;

      var s = svg("svg", { width: W, height: H, viewBox: "0 0 " + W + " " + H, role: "img" });
      var id = "bc" + (++uid);
      s.appendChild(svg("title", { id: id }, (b.title || "Bar chart") + (b.subtitle ? ". " + b.subtitle : "")));
      s.setAttribute("aria-labelledby", id);

      for (var t = 0; t <= axisMax + 1e-9; t += step) {
        var gx = r1(X(t));
        s.appendChild(svg("line", { x1: gx, x2: gx, y1: top, y2: H - axisH + 2, class: "grid" }));
        var anchor = t === 0 ? "start" : "middle";
        if (gx > W - 18) anchor = "end";
        s.appendChild(svg("text", { x: gx, y: H - 6, class: "axis-label", "text-anchor": anchor, "font-size": fs - 1 }, t === 0 ? "0" : fmtUnit(t, b.unit)));
      }

      rows.forEach(function (rw) {
        var it = rw.it;
        var g = svg("g", { class: "bar-row" });
        g.appendChild(svg("title", null, it.label + ": " + (it.display || fmtUnit(it.value, b.unit)) + (it.highlight ? " (" + (b.highlight_label || "highlighted") + ")" : "")));
        var bw = Math.max(1.5, X(it.value) - x0);
        var by, cy;
        if (narrow) {
          g.appendChild(svg("text", { x: 0, y: r1(rw.y + 14), class: "bar-label", "font-size": fs }, it.label));
          by = rw.y + 21;
        } else {
          cy = rw.y + rw.h / 2;
          g.appendChild(textLines(labelW, cy, rw.lines, { class: "bar-label", "text-anchor": "end", "dominant-baseline": "central", "font-size": fs }, 15));
          by = cy - barH / 2;
        }
        cy = by + barH / 2;
        g.appendChild(svg("rect", { x: x0, y: r1(by), width: r1(bw), height: barH, rx: 3, class: "bar" + (it.highlight ? " bar-hi" : "") }));
        g.appendChild(svg("text", { x: r1(x0 + bw + 5), y: r1(cy), class: "bar-value", "dominant-baseline": "central", "font-size": fs }, it.display || fmtUnit(it.value, b.unit)));
        s.appendChild(g);
      });
      s.appendChild(svg("line", { x1: x0, x2: x0, y1: top, y2: H - axisH + 2, class: "axis" }));
      plot.appendChild(s);
    });
    if (b.footnote) fig.appendChild(el("figcaption", { class: "chart-foot", text: b.footnote }));
    return fig;
  }

  function chartGrid(b) {
    var g = el("div", { class: "chart-grid" });
    (b.charts || []).forEach(function (c) { g.appendChild(barChart(c)); });
    return g;
  }

  /* ---------- Growth chart (dumbbell: now -> projected) ---------- */
  function growthChart(b) {
    var fig = el("figure", { class: "chart growth-chart" });
    var hd = head(b);
    hd.appendChild(legend([
      { cls: "sw-now", text: b.current_label || "Now" },
      { cls: "sw-proj", text: b.projected_label || "Projected" }
    ]));
    fig.appendChild(hd);
    var plot = el("div", { class: "chart-plot" });
    fig.appendChild(plot);
    var items = b.items || [];
    var log = b.scale === "log";

    responsive(plot, function (W) {
      plot.textContent = "";
      var narrow = W < 520;
      var fs = narrow ? 12 : 13;
      var pad = narrow ? 12 : 16;
      var labelW = narrow ? 0 : Math.min(190, Math.round(W * 0.2));
      var x0 = narrow ? pad + 34 : labelW + 10;
      var x1 = W - pad - (narrow ? 34 : 30);
      var top = 6, axisH = 24;
      var rowH = narrow ? 68 : 46;
      var H = top + items.length * rowH + axisH;

      var vals = [];
      items.forEach(function (it) { vals.push(it.current, it.projected); });
      var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
      var ticks = [];
      var dMin, dMax;
      if (log) {
        dMin = Math.floor(Math.log10(lo)); dMax = Math.log10(hi) + 0.12;
        if (dMax - dMin < 1) dMax = dMin + 1;
        for (var e = dMin; e <= dMax; e++) ticks.push(Math.pow(10, e));
      } else {
        var st = niceStep(hi);
        dMin = 0; dMax = Math.ceil(hi / st - 1e-9) * st;
        for (var t = 0; t <= dMax + 1e-9; t += st) ticks.push(t);
      }
      function X(v) {
        var f = log ? (Math.log10(v) - dMin) / (dMax - dMin) : (v - dMin) / (dMax - dMin);
        return x0 + f * (x1 - x0);
      }

      function axisText(v) {
        if (b.unit === "$B" && v >= 1000) return "$" + trimNum(v / 1000) + "T";
        if (b.unit === "$B" && v < 1) return "$" + trimNum(v * 1000) + "M";
        return fmtUnit(v, b.unit);
      }
      var s = svg("svg", { width: W, height: H, viewBox: "0 0 " + W + " " + H, role: "img" });
      var id = "gc" + (++uid);
      s.appendChild(svg("title", { id: id }, (b.title || "Growth chart") + (b.subtitle ? ". " + b.subtitle : "")));
      s.setAttribute("aria-labelledby", id);
      var plotBottom = H - axisH;

      ticks.forEach(function (tv) {
        var gx = r1(X(tv));
        s.appendChild(svg("line", { x1: gx, x2: gx, y1: top, y2: plotBottom + 2, class: "grid" }));
        var anchor = gx < 18 ? "start" : (gx > W - 18 ? "end" : "middle");
        s.appendChild(svg("text", { x: gx, y: H - 6, class: "axis-label", "text-anchor": anchor, "font-size": fs - 1 }, axisText(tv)));
      });

      items.forEach(function (it, i) {
        var y = top + i * rowH;
        var g = svg("g", { class: "growth-row" });
        var cy, labelY;
        if (narrow) {
          labelY = y + 15;
          cy = y + 36;
          var lt = svg("text", { x: 0, y: r1(labelY), class: "bar-label", "font-size": fs });
          lt.appendChild(svg("tspan", { class: "row-name" }, it.label));
          if (it.multiple) lt.appendChild(svg("tspan", { class: "row-mult", dx: 6 }, it.multiple));
          g.appendChild(lt);
        } else {
          cy = y + rowH / 2;
          g.appendChild(svg("text", { x: labelW, y: r1(it.multiple ? cy - 7 : cy), class: "bar-label row-name", "text-anchor": "end", "dominant-baseline": "central", "font-size": fs }, it.label));
          if (it.multiple) g.appendChild(svg("text", { x: labelW, y: r1(cy + 9), class: "row-mult", "text-anchor": "end", "dominant-baseline": "central", "font-size": fs - 1 }, it.multiple));
        }
        var cx = X(it.current), px = X(it.projected);
        var cText = it.current_display || fmtUnit(it.current, b.unit);
        var pText = it.projected_display || fmtUnit(it.projected, b.unit);
        g.appendChild(svg("title", null, it.label + ": " + cText + (it.current_year ? " (" + it.current_year + ")" : "") + " → " + pText + (it.target_year ? " (" + it.target_year + ")" : "")));
        g.appendChild(svg("line", { x1: r1(cx), x2: r1(px), y1: r1(cy), y2: r1(cy), class: "dumbbell" }));

        var cLabel = cText + (it.current_year ? " · " + it.current_year : "");
        var pLabel = pText + (it.target_year ? " · " + it.target_year : "");
        var cw = cLabel.length * (fs - 1) * 0.56, pw = pLabel.length * (fs - 1) * 0.58;
        // Candidate placements, in order of preference: beside the dot, centred above, centred below.
        function cands(x, w, side) {
          var list = [];
          if (side === "left" && x - 9 - w >= 0) list.push({ x: x - 9, a: "end", pos: "mid", x0: x - 9 - w, x1: x - 9 });
          if (side === "right" && x + 9 + w <= W) list.push({ x: x + 9, a: "start", pos: "mid", x0: x + 9, x1: x + 9 + w });
          var l = Math.max(0, Math.min(W - w, x - w / 2));
          var above = { x: l, a: "start", pos: "above", x0: l, x1: l + w };
          var below = { x: l, a: "start", pos: "below", x0: l, x1: l + w };
          // Phones: values go under the dots, never up into the row title.
          if (narrow) list.push(below, above); else list.push(above, below);
          return list;
        }
        function clash(a, b2) {
          if (a.pos === "mid" && b2.pos === "mid") return !(a.x1 + 6 < b2.x0 || b2.x1 + 6 < a.x0);
          if (a.pos !== b2.pos && a.pos !== "mid" && b2.pos !== "mid") return false;
          return !(a.x1 + 4 < b2.x0 || b2.x1 + 4 < a.x0);
        }
        var cc = cands(cx, cw, "left"), pc = cands(px, pw, "right");
        var pick = null;
        for (var ci = 0; ci < cc.length && !pick; ci++)
          for (var pi = 0; pi < pc.length && !pick; pi++)
            if (!clash(cc[ci], pc[pi])) pick = [cc[ci], pc[pi]];
        if (!pick) pick = [cc[cc.length - 1], pc[pc.length - 2]];
        function yFor(c) { return r1(c.pos === "above" ? cy - 11 : c.pos === "below" ? cy + 19 : cy); }
        function labelAttrs(c, cls) {
          var at = { x: r1(c.x), y: yFor(c), class: cls, "text-anchor": c.a, "font-size": fs - 1 };
          if (c.pos === "mid") at["dominant-baseline"] = "central";
          return at;
        }
        g.appendChild(svg("text", labelAttrs(pick[0], "val-now"), cLabel));
        g.appendChild(svg("text", labelAttrs(pick[1], "val-proj"), pLabel));
        g.appendChild(svg("circle", { cx: r1(cx), cy: r1(cy), r: 6, class: "dot-now" }));
        g.appendChild(svg("circle", { cx: r1(px), cy: r1(cy), r: 6.5, class: "dot-proj" }));
        s.appendChild(g);
      });
      plot.appendChild(s);
    });
    if (b.footnote) fig.appendChild(el("figcaption", { class: "chart-foot", text: b.footnote }));
    return fig;
  }

  /* ---------- Company cards ---------- */
  function richPara(label, value) {
    if (value == null || value === "") return null;
    var p = el("p", { class: "cc-line" });
    if (label) p.appendChild(el("span", { class: "cc-key", text: label + ": " }));
    I.appendRich(p, value);
    return p;
  }

  function cardGrid(b) {
    var grid = el("div", { class: "card-grid" });
    (b.cards || []).forEach(function (c) {
      var d = el("details", { class: "co-card" + (c.highlight ? " co-hi" : "") });
      var sm = el("summary", { class: "co-summary" });
      var top = el("div", { class: "co-top" });
      top.appendChild(el("span", { class: "co-name", text: c.display_name || c.name }));
      if (c.highlight || c.badge || c.founder_led) {
        var badges = el("span", { class: "co-badges" });
        if (c.highlight) badges.appendChild(el("span", { class: "co-badge", text: c.badge || b.badge_label || "★" }));
        else if (c.badge) badges.appendChild(el("span", { class: "co-badge co-badge-muted", text: c.badge }));
        if (c.founder_led) badges.appendChild(el("span", { class: "co-badge co-badge-founder", text: "Founder-led" }));
        top.appendChild(badges);
      }
      sm.appendChild(top);
      sm.appendChild(el("div", { class: "co-value", text: c.value }));
      if (c.ceo) sm.appendChild(el("div", { class: "co-ceo", text: "CEO: " + c.ceo }));
      var meta = el("div", { class: "co-meta" });
      // Public tickers are shown in the card title (display_name); don't repeat them as a tag.
      var tagInTitle = c.display_name && c.tag && c.tag !== "Private" && c.display_name.indexOf("(" + c.tag + ")") >= 0;
      if (c.tag && !tagInTitle) meta.appendChild(el("span", { class: "co-tag" + (c.tag === "Private" ? " co-private" : ""), text: c.tag }));
      if (c.group) meta.appendChild(el("span", { class: "co-group", text: c.group }));
      sm.appendChild(meta);
      if (c.signals && c.signals.length) {
        var sigs = el("div", { class: "co-signals" });
        c.signals.forEach(function (s) { sigs.appendChild(el("span", { class: "co-sig", text: s })); });
        sm.appendChild(sigs);
      }
      sm.appendChild(el("span", { class: "co-more", "aria-hidden": "true", text: "Details" }));
      d.appendChild(sm);

      var body = el("div", { class: "co-body" });
      [
        ["Status", c.status], ["Value", c.value_detail], ["As of", c.as_of],
        ["DARPA", c.highlight_detail], ["What they do", c.description]
      ].forEach(function (pair) {
        var p = richPara(pair[0], pair[1]);
        if (p) body.appendChild(p);
      });
      (c.details || []).forEach(function (line) {
        var p = richPara(null, line);
        if (p) body.appendChild(p);
      });
      if (c.management) body.appendChild(managementBlock(c.management));
      if (c.sources && c.sources.length) {
        var sp = el("p", { class: "cc-line" });
        sp.appendChild(el("span", { class: "cc-key", text: "Sources: " }));
        c.sources.forEach(function (src, i) {
          if (i) sp.appendChild(document.createTextNode(" · "));
          I.appendRich(sp, src);
        });
        body.appendChild(sp);
      }
      d.appendChild(body);
      grid.appendChild(d);
    });
    return grid;
  }

  function srcLine(label, list) {
    var sp = el("p", { class: "cc-line cc-sources" });
    sp.appendChild(el("span", { class: "cc-key", text: label + ": " }));
    list.forEach(function (src, i) {
      if (i) sp.appendChild(document.createTextNode(" · "));
      I.appendRich(sp, src);
    });
    return sp;
  }

  function managementBlock(m) {
    var wrap = el("div", { class: "co-mgmt" });
    wrap.appendChild(el("div", { class: "co-mgmt-title", text: "Management" + (m.as_of ? " (as of " + m.as_of + ")" : "") }));
    var tw = el("div", { class: "table-wrap co-mgmt-table" });
    var t = el("table");
    var thead = el("thead"), hr = el("tr");
    (m.columns || []).forEach(function (col) { hr.appendChild(el("th", { scope: "col", text: col })); });
    thead.appendChild(hr); t.appendChild(thead);
    var tb = el("tbody");
    (m.rows || []).forEach(function (row) {
      var tr = el("tr");
      row.forEach(function (cell) { var td = el("td"); I.appendRich(td, cell); tr.appendChild(td); });
      tb.appendChild(tr);
    });
    t.appendChild(tb); tw.appendChild(t);
    wrap.appendChild(tw);
    var ch = richPara("Leadership changes", m.changes);
    if (ch) wrap.appendChild(ch);
    if (m.note) wrap.appendChild(richPara("Note", m.note));
    if (m.sources && m.sources.length) wrap.appendChild(srcLine("Management sources", m.sources));
    var star = (m.rows || []).some(function (r) { return r.some(function (c) { return typeof c === "string" && c.indexOf("*") === c.length - 1 && c.length > 1; }); });
    if (star) wrap.appendChild(el("p", { class: "cc-line co-mgmt-foot", text: "* Age from a sourced birth year (the person turns this age during 2026). Other ages are as stated in the dated filing." }));
    return wrap;
  }


  /* ---------- Scatter plot (e.g., age vs. valuation on log scale) ---------- */
  function fmtLogDollarB(v) {
    if (v >= 1000) return "$" + trimNum(v / 1000) + "T";
    if (v >= 1) return "$" + trimNum(v) + "B";
    return "$" + trimNum(v * 1000) + "M";
  }

  function scatterPlot(b) {
    var fig = el("figure", { class: "chart scatter-chart" });
    fig.appendChild(head(b));
    var pts = b.points || [];
    var hasHi = pts.some(function (p) { return p.highlight; });
    var legItems = [];
    if (hasHi) {
      legItems.push({ cls: "sw-hi", text: b.highlight_label || "Highlighted" });
      legItems.push({ cls: "sw-base", text: b.base_label || "Other" });
    }
    if (b.band) {
      legItems.push({ cls: "sw-band", text: b.band.label || ("Baseline (" + b.band.x_start + "–" + b.band.x_end + ")") });
    }
    if (legItems.length) fig.appendChild(legend(legItems));

    var host = el("div", { class: "svg-host" });
    fig.appendChild(host);
    if (b.footnote) fig.appendChild(el("figcaption", { class: "chart-foot", text: b.footnote }));

    var isLog = b.y_scale === "log";
    var xs = pts.map(function (p) { return p.x; });
    var ys = pts.map(function (p) { return p.y; });
    var xMin = b.x_min != null ? b.x_min : Math.floor((Math.min.apply(null, xs) - 2) / 5) * 5;
    var xMax = b.x_max != null ? b.x_max : Math.ceil((Math.max.apply(null, xs) + 2) / 5) * 5;
    var yMinLog = isLog ? Math.floor(Math.log10(Math.min.apply(null, ys))) : Math.min.apply(null, ys);
    var yMaxLog = isLog ? Math.ceil(Math.log10(Math.max.apply(null, ys))) : Math.max.apply(null, ys);
    if (isLog && yMaxLog < Math.log10(Math.max.apply(null, ys)) + 0.18) yMaxLog += 0.35;

    responsive(host, function (w) {
      host.textContent = "";
      var narrow = w < 480;
      var padL = narrow ? 46 : 58;
      var padR = narrow ? 18 : 26;
      var padT = 22;
      var padB = narrow ? 42 : 46;
      var plotW = Math.max(180, w - padL - padR);
      var plotH = narrow ? 290 : 370;
      var H = padT + plotH + padB;

      function xPx(v) { return padL + ((v - xMin) / (xMax - xMin)) * plotW; }
      function yPx(v) {
        var val = isLog ? Math.log10(v) : v;
        return padT + plotH - ((val - yMinLog) / (yMaxLog - yMinLog)) * plotH;
      }

      var s = svg("svg", { viewBox: "0 0 " + w + " " + H, width: w, height: H, role: "img", "aria-label": b.title || "Scatter plot" });

      // Horizontal gridlines & Y ticks
      if (isLog) {
        for (var e = Math.ceil(yMinLog); e <= Math.floor(yMaxLog); e++) {
          var yv = Math.pow(10, e);
          var py = r1(yPx(yv));
          s.appendChild(svg("line", { x1: padL, y1: py, x2: padL + plotW, y2: py, class: "grid" }));
          s.appendChild(svg("text", { x: padL - 7, y: py, "text-anchor": "end", "dominant-baseline": "central", class: "axis-tick" }, fmtLogDollarB(yv)));
        }
      } else {
        var stepY = niceStep(yMaxLog - yMinLog);
        for (var gv = Math.ceil(yMinLog / stepY) * stepY; gv <= yMaxLog; gv += stepY) {
          var py2 = r1(yPx(gv));
          s.appendChild(svg("line", { x1: padL, y1: py2, x2: padL + plotW, y2: py2, class: "grid" }));
          s.appendChild(svg("text", { x: padL - 7, y: py2, "text-anchor": "end", "dominant-baseline": "central", class: "axis-tick" }, trimNum(gv)));
        }
      }

      // Vertical gridlines & X ticks
      var xStep = narrow ? 10 : 5;
      for (var xv = Math.ceil(xMin / xStep) * xStep; xv <= xMax; xv += xStep) {
        var px = r1(xPx(xv));
        s.appendChild(svg("line", { x1: px, y1: padT, x2: px, y2: padT + plotH, class: "grid grid-v" }));
        s.appendChild(svg("text", { x: px, y: padT + plotH + 15, "text-anchor": "middle", class: "axis-tick" }, String(xv)));
      }

      // Baseline band
      if (b.band) {
        var bx1 = r1(xPx(Math.max(xMin, b.band.x_start)));
        var bx2 = r1(xPx(Math.min(xMax, b.band.x_end)));
        s.appendChild(svg("rect", { x: bx1, y: padT, width: Math.max(2, r1(bx2 - bx1)), height: plotH, class: "scatter-band" }));
        s.appendChild(svg("line", { x1: bx1, y1: padT, x2: bx1, y2: padT + plotH, class: "scatter-band-edge" }));
        s.appendChild(svg("line", { x1: bx2, y1: padT, x2: bx2, y2: padT + plotH, class: "scatter-band-edge" }));
        s.appendChild(svg("text", { x: r1((bx1 + bx2) / 2), y: padT - 6, "text-anchor": "middle", class: "scatter-band-lbl" }, narrow ? "Avg 42–45" : "Baseline 42–45"));
      }

      // Axes border
      s.appendChild(svg("line", { x1: padL, y1: padT + plotH, x2: padL + plotW, y2: padT + plotH, class: "axis-line" }));
      s.appendChild(svg("line", { x1: padL, y1: padT, x2: padL, y2: padT + plotH, class: "axis-line" }));

      // Axis labels
      if (b.x_label) {
        s.appendChild(svg("text", { x: r1(padL + plotW / 2), y: H - 6, "text-anchor": "middle", class: "axis-title" }, b.x_label));
      }

      // Draw non-highlighted points first, then highlighted on top
      var ordered = pts.filter(function (p) { return !p.highlight; }).concat(pts.filter(function (p) { return p.highlight; }));
      var placedBoxes = [];

      function overlaps(box) {
        for (var i = 0; i < placedBoxes.length; i++) {
          var o = placedBoxes[i];
          if (!(box.x2 < o.x1 || box.x1 > o.x2 || box.y2 < o.y1 || box.y1 > o.y2)) return true;
        }
        return false;
      }

      // First draw all circles
      ordered.forEach(function (p) {
        var cx = r1(xPx(p.x));
        var cy = r1(yPx(p.y));
        var rad = p.highlight ? (narrow ? 5.2 : 6) : (narrow ? 3.8 : 4.4);
        var c = svg("circle", { cx: cx, cy: cy, r: rad, class: p.highlight ? "pt-hi" : "pt-base" });
        c.appendChild(svg("title", null, p.label + " · Age " + p.x + (p.display ? " · " + p.display : "")));
        s.appendChild(c);
      });

      // Then draw labels: highlighted first so they always win placement
      var labelList = pts.filter(function (p) { return p.highlight; }).concat(
        pts.filter(function (p) { return !p.highlight && p.show_label; })
      );
      var fontSize = narrow ? 10 : 11;
      var charW = narrow ? 5.7 : 6.3;

      labelList.forEach(function (p) {
        if (!p.highlight && narrow && !p.short_label) return;
        var text = narrow ? (p.short_label || p.label) : (p.short_label || p.label);
        var cx = xPx(p.x);
        var cy = yPx(p.y);
        var tw = text.length * charW + 4;
        var th = fontSize + 3;
        var pref = p.label_pos || "right";
        var candidates = [pref, "right", "top", "left", "bottom", "tr", "tl", "br", "bl"];
        var chosen = null;
        for (var ci = 0; ci < candidates.length; ci++) {
          var pos = candidates[ci];
          var lx = cx, ly = cy, anchor = "start", baseline = "central";
          var gap = p.highlight ? 8 : 7;
          if (pos === "right") { lx = cx + gap; ly = cy; anchor = "start"; }
          else if (pos === "left") { lx = cx - gap; ly = cy; anchor = "end"; }
          else if (pos === "top") { lx = cx; ly = cy - gap - 3; anchor = "middle"; }
          else if (pos === "bottom") { lx = cx; ly = cy + gap + 4; anchor = "middle"; }
          else if (pos === "tr") { lx = cx + gap; ly = cy - gap; anchor = "start"; }
          else if (pos === "tl") { lx = cx - gap; ly = cy - gap; anchor = "end"; }
          else if (pos === "br") { lx = cx + gap; ly = cy + gap; anchor = "start"; }
          else if (pos === "bl") { lx = cx - gap; ly = cy + gap; anchor = "end"; }

          var x1 = anchor === "start" ? lx : anchor === "end" ? lx - tw : lx - tw / 2;
          var x2 = x1 + tw;
          var y1 = ly - th / 2;
          var y2 = ly + th / 2;
          if (x1 < padL + 2 || x2 > padL + plotW - 2 || y1 < padT + 2 || y2 > padT + plotH - 2) continue;
          var box = { x1: x1, y1: y1, x2: x2, y2: y2 };
          if (!overlaps(box)) {
            chosen = { lx: r1(lx), ly: r1(ly), anchor: anchor, baseline: baseline, box: box };
            break;
          }
        }
        if (chosen) {
          placedBoxes.push(chosen.box);
          s.appendChild(svg("text", {
            x: chosen.lx, y: chosen.ly,
            "text-anchor": chosen.anchor,
            "dominant-baseline": chosen.baseline,
            class: p.highlight ? "pt-lbl pt-lbl-hi" : "pt-lbl"
          }, text));
        }
      });

      host.appendChild(s);
    });
    return fig;
  }

  /* ---------- Collapsible group of blocks ---------- */
  function detailsBlock(b, renderBlock) {
    var d = el("details", { class: "more" });
    d.appendChild(el("summary", { text: b.summary }));
    var inner = el("div", { class: "more-body" });
    (b.blocks || []).forEach(function (child) {
      var n = renderBlock(child);
      if (n) inner.appendChild(n);
    });
    d.appendChild(inner);
    return d;
  }

  window.IdeasCharts = {
    kpis: kpis, barChart: barChart, chartGrid: chartGrid, growthChart: growthChart,
    cardGrid: cardGrid, scatterPlot: scatterPlot, detailsBlock: detailsBlock
  };
})();
