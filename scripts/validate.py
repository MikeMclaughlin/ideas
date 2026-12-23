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
}


def check_block(where, b):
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
