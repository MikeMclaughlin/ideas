/* Shared helpers: header, footer, manifest, safe DOM building. No innerHTML anywhere. */
(function () {
  "use strict";
  var ROOT = document.body.getAttribute("data-root") || "";

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === "class") node.className = attrs[k];
        else if (k === "text") node.textContent = attrs[k];
        else node.setAttribute(k, attrs[k]);
      });
    }
    (children || []).forEach(function (c) {
      if (c == null) return;
      node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    });
    return node;
  }

  function isSafeUrl(url) {
    if (typeof url !== "string") return false;
    try {
      var u = new URL(url, window.location.href);
      return u.protocol === "https:" || u.protocol === "http:";
    } catch (e) {
      return false;
    }
  }

  function externalLink(text, url) {
    if (!isSafeUrl(url)) return document.createTextNode(text);
    return el("a", { href: url, target: "_blank", rel: "noopener noreferrer", text: text });
  }

  /* Rich text: a plain string, a {text,url} link, or an array mixing both. */
  function appendRich(parent, value) {
    if (value == null) return;
    if (typeof value === "string") {
      parent.appendChild(document.createTextNode(value));
    } else if (Array.isArray(value)) {
      value.forEach(function (v) { appendRich(parent, v); });
    } else if (typeof value === "object" && typeof value.text === "string") {
      parent.appendChild(externalLink(value.text, value.url));
    }
  }

  function pageUrl(slug) {
    return ROOT + "page.html?slug=" + encodeURIComponent(slug);
  }

  function formatET(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    var s = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      year: "numeric", month: "short", day: "numeric",
      hour: "numeric", minute: "2-digit"
    }).format(d);
    return s + " ET";
  }

  function loadJSON(path) {
    return fetch(ROOT + path, { cache: "no-cache" }).then(function (r) {
      if (!r.ok) throw new Error("Could not load " + path + " (" + r.status + ")");
      return r.json();
    });
  }

  function loadManifest() {
    return loadJSON("data/pages.json").then(function (m) {
      var pages = Array.isArray(m.pages) ? m.pages.slice() : [];
      pages.sort(function (a, b) {
        return new Date(b.updated_at) - new Date(a.updated_at) || a.title.localeCompare(b.title);
      });
      return pages;
    });
  }

  function renderHeader(pages, currentSlug) {
    var header = document.getElementById("site-header");
    if (!header) return;
    header.textContent = "";
    var inner = el("div", { class: "container header-inner" });
    inner.appendChild(el("a", { class: "brand", href: ROOT + "index.html", text: "Ideas" }));

    var nav = el("nav", { class: "picker", "aria-label": "Page picker" });
    var label = el("label", { for: "page-picker", text: "Go to page" });
    var sel = el("select", { id: "page-picker" });
    sel.appendChild(el("option", { value: "", text: "Choose a page…" }));
    sel.appendChild(el("option", { value: "__home__", text: "Home: all pages" }));
    pages.forEach(function (p) {
      var o = el("option", { value: p.slug, text: p.title + " (" + p.version + ")" });
      if (p.slug === currentSlug) o.selected = true;
      sel.appendChild(o);
    });
    sel.addEventListener("change", function () {
      var v = sel.value;
      if (!v) return;
      window.location.href = v === "__home__" ? ROOT + "index.html" : pageUrl(v);
    });
    nav.appendChild(label);
    nav.appendChild(sel);
    inner.appendChild(nav);
    header.appendChild(inner);
  }

  function renderFooter(info) {
    var footer = document.getElementById("site-footer");
    if (!footer) return;
    footer.textContent = "";
    var inner = el("div", { class: "container footer-inner" });
    if (info && info.version) {
      inner.appendChild(el("span", { text: "Version " + info.version }));
      inner.appendChild(el("span", { class: "sep", text: "·" }));
      inner.appendChild(el("span", { text: "Last updated " + formatET(info.updated_at) }));
    } else if (info && info.count != null) {
      inner.appendChild(el("span", { text: info.count + (info.count === 1 ? " page" : " pages") }));
      if (info.updated_at) {
        inner.appendChild(el("span", { class: "sep", text: "·" }));
        inner.appendChild(el("span", { text: "Last updated " + formatET(info.updated_at) }));
      }
    }
    footer.appendChild(inner);
  }

  function showError(containerId, message) {
    var c = document.getElementById(containerId);
    if (!c) return;
    c.textContent = "";
    c.appendChild(el("p", { class: "error", text: message }));
    c.appendChild(el("p", null, [el("a", { href: ROOT + "index.html", text: "Back to all pages" })]));
  }

  window.Ideas = {
    el: el, appendRich: appendRich, isSafeUrl: isSafeUrl, pageUrl: pageUrl,
    formatET: formatET, loadJSON: loadJSON, loadManifest: loadManifest,
    renderHeader: renderHeader, renderFooter: renderFooter, showError: showError
  };
})();
