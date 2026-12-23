#!/usr/bin/env python3
"""Validate every page JSON in data/pages/ and the manifest data/pages.json.

Standard library only. Mirrors schema/schema.json. Exits 1 on any error.
Usage: python3 scripts/validate.py
"""
import json
import os
import sys
from datetime import datetime

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sitelib import MANIFEST, PAGES_DIR, SLUG_RE, VERSION_RE, load  # noqa: E402

errors = []


def err(where, msg):
    errors.append(f"{where}: {msg}")


def check_updated_at(where, value):
    if not isinstance(value, str):
        return err(where, "updated_at must be a string")
    try:
        dt = datetime.fromisoformat(value)
    except ValueError:
        return err(where, f"updated_at is not ISO-8601: {value!r}")
    if dt.tzinfo is None or dt.utcoffset() is None:
        return err(where, "updated_at must carry a UTC offset")
    # Must be the real America/New_York offset for that instant (-05:00 EST / -04:00 EDT).
    from zoneinfo import ZoneInfo
    expected = dt.astimezone(ZoneInfo("America/New_York")).utcoffset()
    if dt.utcoffset() != expected:
        return err(where, f"updated_at offset {value[-6:]} is not the America/New_York offset for that time")
    if "T" not in value:
        return err(where, "updated_at must include a time")


def check_link(where, v):
    if set(v) - {"text", "url"}:
        err(where, f"link has unexpected keys {sorted(set(v) - {'text', 'url'})}")
    if not isinstance(v.get("text"), str):
        err(where, "link text must be a string")
    url = v.get("url")
    if not isinstance(url, str) or not url.lower().startswith(("http://", "https://")):
        err(where, f"link url must start with http:// or https:// (got {url!r})")


def check_rich(where, v):
    if isinstance(v, str):
        return
    if isinstance(v, dict):
        return check_link(where, v)
    if isinstance(v, list):
        for i, item in enumerate(v):
            if isinstance(item, list):
                err(f"{where}[{i}]", "nested arrays are not allowed")
            else:
                check_rich(f"{where}[{i}]", item)
        return
    err(where, "must be a string, a {text,url} link, or an array of those")


BLOCK_KEYS = {
    "heading": ({"type", "text"}, {"level"}),
    "paragraph": ({"type", "text"}, set()),
    "note": ({"type", "text"}, set()),
    "list": ({"type", "items"}, {"ordered"}),
    "table": ({"type", "columns", "rows"}, {"caption"}),
    # Graphical blocks (added for v2 pages)
    "kpis": ({"type", "items"}, set()),
    "bar_chart": ({"type", "items"}, {"title", "subtitle", "unit", "highlight_label", "base_label", "footnote"}),
    "chart_grid": ({"type", "charts"}, set()),
    "growth_chart": ({"type", "items"}, {"title", "subtitle", "unit", "scale", "current_label", "projected_label", "footnote"}),
    "card_grid": ({"type", "cards"}, {"badge_label"}),
    "scatter_plot": ({"type", "points"}, {"title", "subtitle", "x_label", "y_label", "y_scale", "x_min", "x_max", "band", "highlight_label", "base_label", "footnote"}),
    "details": ({"type", "summary", "blocks"}, set()),
}
DETAILS_MAX_DEPTH = 3


def is_num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and v == v and v not in (float("inf"), float("-inf"))


def check_str_fields(where, b, keys, what=None):
    for k in keys:
        if k in b and not isinstance(b[k], str):
            err(where, f"{what or b.get('type')} {k} must be a string")


def check_rich_fields(where, obj, keys):
    for k in keys:
        if k in obj:
            check_rich(f"{where}.{k}", obj[k])


def check_obj_list(where, v, name):
    if not isinstance(v, list) or not v:
        err(where, f"{name} must be a non-empty array")
        return None
    return v


def check_graphical(where, b, t, depth):
    if t == "kpis":
        items = check_obj_list(where, b.get("items"), "kpis items")
        for i, it in enumerate(items or []):
            w = f"{where}.items[{i}]"
            if not isinstance(it, dict):
                err(w, "kpi must be an object"); continue
            if {"value", "label"} - set(it):
                err(w, f"kpi missing {sorted({'value', 'label'} - set(it))}")
            if set(it) - {"value", "label", "note"}:
                err(w, f"kpi has unexpected keys {sorted(set(it) - {'value', 'label', 'note'})}")
            check_str_fields(w, it, ("value", "label", "note"), "kpi")
    elif t == "bar_chart":
        check_str_fields(where, b, ("title", "subtitle", "unit", "highlight_label", "base_label", "footnote"))
        items = check_obj_list(where, b.get("items"), "bar_chart items")
        for i, it in enumerate(items or []):
            w = f"{where}.items[{i}]"
            if not isinstance(it, dict):
                err(w, "bar item must be an object"); continue
            if {"label", "value"} - set(it):
                err(w, f"bar item missing {sorted({'label', 'value'} - set(it))}")
            if set(it) - {"label", "value", "display", "highlight"}:
                err(w, f"bar item has unexpected keys {sorted(set(it) - {'label', 'value', 'display', 'highlight'})}")
            check_str_fields(w, it, ("label", "display"), "bar item")
            if not is_num(it.get("value")) or it.get("value", 0) < 0:
                err(w, f"bar item value must be a number >= 0 (got {it.get('value')!r})")
            if "highlight" in it and not isinstance(it["highlight"], bool):
                err(w, "bar item highlight must be true/false")
    elif t == "chart_grid":
        charts = check_obj_list(where, b.get("charts"), "chart_grid charts")
        for i, c in enumerate(charts or []):
            w = f"{where}.charts[{i}]"
            if not isinstance(c, dict) or c.get("type") != "bar_chart":
                err(w, "chart_grid charts must be bar_chart blocks"); continue
            check_block(w, c, depth)
    elif t == "growth_chart":
        check_str_fields(where, b, ("title", "subtitle", "unit", "current_label", "projected_label", "footnote"))
        scale = b.get("scale", "linear")
        if scale not in ("linear", "log"):
            err(where, "growth_chart scale must be linear or log")
        items = check_obj_list(where, b.get("items"), "growth_chart items")
        keys = {"label", "current", "projected", "current_display", "projected_display", "current_year", "target_year", "multiple"}
        for i, it in enumerate(items or []):
            w = f"{where}.items[{i}]"
            if not isinstance(it, dict):
                err(w, "growth item must be an object"); continue
            if {"label", "current", "projected"} - set(it):
                err(w, f"growth item missing {sorted({'label', 'current', 'projected'} - set(it))}")
            if set(it) - keys:
                err(w, f"growth item has unexpected keys {sorted(set(it) - keys)}")
            check_str_fields(w, it, ("label", "current_display", "projected_display", "current_year", "target_year", "multiple"), "growth item")
            for k in ("current", "projected"):
                v = it.get(k)
                if not is_num(v) or v < 0 or (scale == "log" and v <= 0):
                    err(w, f"growth item {k} must be a number {'> 0 on a log scale' if scale == 'log' else '>= 0'} (got {v!r})")
    elif t == "card_grid":
        check_str_fields(where, b, ("badge_label",))
        cards = check_obj_list(where, b.get("cards"), "card_grid cards")
        strs = ("name", "value", "tag", "group", "badge", "status", "as_of")
        richs = ("value_detail", "highlight_detail", "description")
        allowed = set(strs) | set(richs) | {"highlight", "details", "sources", "display_name", "ceo", "founder_led", "management", "signals"}
        strs = strs + ("display_name", "ceo")
        for i, c in enumerate(cards or []):
            w = f"{where}.cards[{i}]"
            if not isinstance(c, dict):
                err(w, "card must be an object"); continue
            if {"name", "value"} - set(c):
                err(w, f"card missing {sorted({'name', 'value'} - set(c))}")
            if set(c) - allowed:
                err(w, f"card has unexpected keys {sorted(set(c) - allowed)}")
            check_str_fields(w, c, strs, "card")
            check_rich_fields(w, c, richs)
            if "highlight" in c and not isinstance(c["highlight"], bool):
                err(w, "card highlight must be true/false")
            if "signals" in c:
                if not isinstance(c["signals"], list) or not all(isinstance(s, str) for s in c["signals"]):
                    err(w, "card signals must be an array of strings")
            if "founder_led" in c and not isinstance(c["founder_led"], bool):
                err(w, "card founder_led must be true/false")
            if "management" in c:
                m = c["management"]
                mw = f"{w}.management"
                if not isinstance(m, dict):
                    err(mw, "card management must be an object")
                else:
                    mkeys = {"as_of", "columns", "rows", "changes", "note", "sources"}
                    if set(m) - mkeys:
                        err(mw, f"management has unexpected keys {sorted(set(m) - mkeys)}")
                    if "as_of" in m and not isinstance(m["as_of"], str):
                        err(mw, "management as_of must be a string")
                    cols = m.get("columns")
                    if not isinstance(cols, list) or not cols or not all(isinstance(x, str) for x in cols):
                        err(mw, "management columns must be a non-empty array of strings")
                        cols = None
                    rows = m.get("rows")
                    if not isinstance(rows, list):
                        err(mw, "management rows must be an array")
                    else:
                        for r_i, row in enumerate(rows):
                            if not isinstance(row, list):
                                err(f"{mw}.rows[{r_i}]", "row must be an array"); continue
                            if cols and len(row) != len(cols):
                                err(f"{mw}.rows[{r_i}]", f"row has {len(row)} cells, expected {len(cols)}")
                            for c_i, cell in enumerate(row):
                                check_rich(f"{mw}.rows[{r_i}][{c_i}]", cell)
                    for k in ("changes", "note"):
                        if k in m:
                            check_rich(f"{mw}.{k}", m[k])
                    if "sources" in m:
                        if not isinstance(m["sources"], list):
                            err(mw, "management sources must be an array")
                        else:
                            for j, x in enumerate(m["sources"]):
                                check_rich(f"{mw}.sources[{j}]", x)
            for k in ("details", "sources"):
                if k in c:
                    if not isinstance(c[k], list):
                        err(w, f"card {k} must be an array")
                    else:
                        for j, x in enumerate(c[k]):
                            check_rich(f"{w}.{k}[{j}]", x)
    elif t == "scatter_plot":
        check_str_fields(where, b, ("title", "subtitle", "x_label", "y_label", "highlight_label", "base_label", "footnote"))
        y_scale = b.get("y_scale", "linear")
        if y_scale not in ("linear", "log"):
            err(where, "scatter_plot y_scale must be linear or log")
        for k in ("x_min", "x_max"):
            if k in b and not is_num(b[k]):
                err(where, f"scatter_plot {k} must be a number")
        if "band" in b:
            band = b["band"]
            if not isinstance(band, dict):
                err(where + ".band", "band must be an object")
            else:
                if {"x_start", "x_end"} - set(band):
                    err(where + ".band", "band missing x_start/x_end")
                if set(band) - {"x_start", "x_end", "label"}:
                    err(where + ".band", f"band has unexpected keys {sorted(set(band) - {'x_start', 'x_end', 'label'})}")
                if not is_num(band.get("x_start")) or not is_num(band.get("x_end")):
                    err(where + ".band", "band x_start and x_end must be numbers")
                if "label" in band and not isinstance(band["label"], str):
                    err(where + ".band", "band label must be a string")
        pts = check_obj_list(where, b.get("points"), "scatter_plot points")
        pkeys = {"label", "short_label", "x", "y", "display", "highlight", "show_label", "label_pos"}
        for i, p in enumerate(pts or []):
            w = f"{where}.points[{i}]"
            if not isinstance(p, dict):
                err(w, "scatter point must be an object"); continue
            if {"label", "x", "y"} - set(p):
                err(w, f"scatter point missing {sorted({'label', 'x', 'y'} - set(p))}")
            if set(p) - pkeys:
                err(w, f"scatter point has unexpected keys {sorted(set(p) - pkeys)}")
            check_str_fields(w, p, ("label", "short_label", "display"), "scatter point")
            if not is_num(p.get("x")):
                err(w, f"scatter point x must be a number (got {p.get('x')!r})")
            if not is_num(p.get("y")) or (y_scale == "log" and p.get("y", 0) <= 0):
                err(w, f"scatter point y must be a number {'> 0 on a log scale' if y_scale == 'log' else ''} (got {p.get('y')!r})")
            for bk in ("highlight", "show_label"):
                if bk in p and not isinstance(p[bk], bool):
                    err(w, f"scatter point {bk} must be true/false")
            if "label_pos" in p and p["label_pos"] not in ("right", "left", "top", "bottom", "tr", "tl", "br", "bl"):
                err(w, f"scatter point label_pos invalid: {p['label_pos']!r}")
    elif t == "details":
        if not isinstance(b.get("summary"), str) or not b.get("summary"):
            err(where, "details summary must be a non-empty string")
        blocks = b.get("blocks")
        if not isinstance(blocks, list):
            err(where, "details blocks must be an array")
        elif depth >= DETAILS_MAX_DEPTH:
            err(where, f"details nested deeper than {DETAILS_MAX_DEPTH}")
        else:
            for i, c in enumerate(blocks):
                check_block(f"{where}.blocks[{i}]", c, depth + 1)


def check_block(where, b, depth=0):
    if not isinstance(b, dict):
        return err(where, "block must be an object")
    t = b.get("type")
    if t not in BLOCK_KEYS:
        return err(where, f"unknown block type {t!r}")
    req, opt = BLOCK_KEYS[t]
    missing = req - set(b)
    extra = set(b) - req - opt
    if missing:
        err(where, f"{t} missing {sorted(missing)}")
    if extra:
        err(where, f"{t} has unexpected keys {sorted(extra)}")
    if t == "heading":
        if not isinstance(b.get("text"), str):
            err(where, "heading text must be a string")
        if "level" in b and b["level"] not in (2, 3, 4):
            err(where, "heading level must be 2, 3 or 4")
    elif t in ("paragraph", "note"):
        check_rich(where + ".text", b.get("text"))
    elif t == "list":
        if "ordered" in b and not isinstance(b["ordered"], bool):
            err(where, "list ordered must be true/false")
        items = b.get("items")
        if not isinstance(items, list):
            err(where, "list items must be an array")
        else:
            for i, it in enumerate(items):
                check_rich(f"{where}.items[{i}]", it)
    elif t in ("kpis", "bar_chart", "chart_grid", "growth_chart", "card_grid", "scatter_plot", "details"):
        check_graphical(where, b, t, depth)
    elif t == "table":
        if "caption" in b and not isinstance(b["caption"], str):
            err(where, "table caption must be a string")
        cols = b.get("columns")
        rows = b.get("rows")
        if not isinstance(cols, list) or not cols:
            return err(where, "table columns must be a non-empty array")
        for i, c in enumerate(cols):
            check_rich(f"{where}.columns[{i}]", c)
        if not isinstance(rows, list):
            return err(where, "table rows must be an array")
        for r, row in enumerate(rows):
            if not isinstance(row, list):
                err(f"{where}.rows[{r}]", "row must be an array")
                continue
            if len(row) != len(cols):
                err(f"{where}.rows[{r}]", f"row has {len(row)} cells, expected {len(cols)}")
            for c, cell in enumerate(row):
                check_rich(f"{where}.rows[{r}][{c}]", cell)


PAGE_KEYS = {"slug", "title", "summary", "prompt", "version", "updated_at", "sections"}


def check_page(path):
    name = os.path.basename(path)
    try:
        p = load(path)
    except (OSError, json.JSONDecodeError) as e:
        err(name, f"cannot read JSON: {e}")
        return None
    if not isinstance(p, dict):
        err(name, "page must be an object")
        return None
    missing = PAGE_KEYS - set(p)
    extra = set(p) - PAGE_KEYS
    if missing:
        err(name, f"missing {sorted(missing)}")
    if extra:
        err(name, f"unexpected keys {sorted(extra)}")
    slug = p.get("slug")
    if not isinstance(slug, str) or not SLUG_RE.match(slug):
        err(name, f"invalid slug {slug!r}")
    elif name != slug + ".json":
        err(name, f"file name must be {slug}.json")
    for k in ("title", "summary", "prompt"):
        if k in p and not isinstance(p[k], str):
            err(name, f"{k} must be a string")
    if not p.get("title"):
        err(name, "title must not be empty")
    if not isinstance(p.get("version"), str) or not VERSION_RE.match(p.get("version", "")):
        err(name, f"version must look like v1.0 (got {p.get('version')!r})")
    check_updated_at(name, p.get("updated_at"))
    secs = p.get("sections")
    if not isinstance(secs, list):
        err(name, "sections must be an array")
    else:
        for i, b in enumerate(secs):
            check_block(f"{name}.sections[{i}]", b)
    return p


def main():
    pages = {}
    if not os.path.isdir(PAGES_DIR):
        err("data/pages", "directory missing")
    else:
        for fn in sorted(os.listdir(PAGES_DIR)):
            if fn.endswith(".json"):
                p = check_page(os.path.join(PAGES_DIR, fn))
                if p and isinstance(p.get("slug"), str):
                    pages[p["slug"]] = p
    try:
        m = load(MANIFEST)
    except (OSError, json.JSONDecodeError) as e:
        err("data/pages.json", f"cannot read JSON: {e}")
        m = None
    listed = set()
    if m is not None:
        if not isinstance(m, dict) or not isinstance(m.get("pages"), list):
            err("data/pages.json", "manifest must be an object with a 'pages' array")
        else:
            if set(m) - {"pages"}:
                err("data/pages.json", f"unexpected keys {sorted(set(m) - {'pages'})}")
            for i, e in enumerate(m["pages"]):
                w = f"data/pages.json.pages[{i}]"
                if not isinstance(e, dict):
                    err(w, "entry must be an object")
                    continue
                keys = {"slug", "title", "summary", "version", "updated_at"}
                if keys - set(e):
                    err(w, f"missing {sorted(keys - set(e))}")
                if set(e) - keys:
                    err(w, f"unexpected keys {sorted(set(e) - keys)}")
                slug = e.get("slug")
                if slug in listed:
                    err(w, f"duplicate slug {slug!r}")
                listed.add(slug)
                page = pages.get(slug)
                if page is None:
                    err(w, f"no data/pages/{slug}.json for manifest entry")
                    continue
                for k in ("title", "summary", "version", "updated_at"):
                    if e.get(k) != page.get(k):
                        err(w, f"{k} differs from data/pages/{slug}.json")
            for slug in sorted(set(pages) - listed):
                err("data/pages.json", f"page {slug} is not listed in the manifest")
    if errors:
        print("Validation FAILED:")
        for e in errors:
            print("  - " + e)
        return 1
    print(f"Validation OK: {len(pages)} page(s), manifest consistent.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
