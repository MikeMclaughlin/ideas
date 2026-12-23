"""Shared helpers for the Ideas site scripts (standard library only)."""
import json
import os
import re
from datetime import datetime
from zoneinfo import ZoneInfo

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGES_DIR = os.path.join(ROOT, "data", "pages")
MANIFEST = os.path.join(ROOT, "data", "pages.json")
NY = ZoneInfo("America/New_York")

SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
VERSION_RE = re.compile(r"^v(\d+)\.(\d+)$")


def now_ny_iso():
    return datetime.now(NY).replace(microsecond=0).isoformat()


def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def save(path, data):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")


def sync_manifest_entry(manifest, page):
    """Insert or update the manifest entry for a page."""
    entry = {k: page[k] for k in ("slug", "title", "summary", "version", "updated_at")}
    pages = manifest.setdefault("pages", [])
    for i, p in enumerate(pages):
        if p.get("slug") == page["slug"]:
            pages[i] = entry
            break
    else:
        pages.append(entry)
    pages.sort(key=lambda p: p.get("updated_at", ""), reverse=True)
