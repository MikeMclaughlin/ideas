#!/usr/bin/env python3
"""Create a new page: data/pages/<slug>.json plus its entry in data/pages.json.

Standard library only.
Usage:
  python3 scripts/new_page.py SLUG "Title" [--summary TEXT] [--prompt TEXT] [--from FILE]

FILE (optional) is a JSON file holding either a full page object or just a
"sections" array; its sections become the new page's content. Without it the
page starts with a single placeholder paragraph.
Refuses to overwrite an existing page.
"""
import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sitelib import MANIFEST, PAGES_DIR, SLUG_RE, load, now_ny_iso, save, sync_manifest_entry  # noqa: E402


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("slug")
    ap.add_argument("title")
    ap.add_argument("--summary", default="")
    ap.add_argument("--prompt", default="")
    ap.add_argument("--from", dest="src", help="JSON file with page content")
    a = ap.parse_args()

    if not SLUG_RE.match(a.slug):
        sys.exit(f"Invalid slug {a.slug!r}: use lowercase letters, digits and single hyphens.")
    path = os.path.join(PAGES_DIR, a.slug + ".json")
    if os.path.exists(path):
        sys.exit(f"{path} already exists; use scripts/bump_version.py to update it.")

    sections = [{"type": "paragraph", "text": "Content coming soon."}]
    summary, prompt = a.summary, a.prompt
    if a.src:
        data = load(a.src)
        if isinstance(data, dict):
            sections = data.get("sections", sections)
            summary = summary or data.get("summary", "")
            prompt = prompt or data.get("prompt", "")
        elif isinstance(data, list):
            sections = data
        else:
            sys.exit("--from file must be a page object or a sections array")

    page = {
        "slug": a.slug,
        "title": a.title,
        "summary": summary,
        "prompt": prompt,
        "version": "v1.0",
        "updated_at": now_ny_iso(),
        "sections": sections,
    }
    os.makedirs(PAGES_DIR, exist_ok=True)
    save(path, page)
    manifest = load(MANIFEST) if os.path.exists(MANIFEST) else {"pages": []}
    sync_manifest_entry(manifest, page)
    save(MANIFEST, manifest)
    print(f"Created {os.path.relpath(path)} ({page['version']}, {page['updated_at']}) and updated data/pages.json")
    print("Next: edit the page JSON, then run python3 scripts/validate.py")
    return 0


if __name__ == "__main__":
    sys.exit(main())
