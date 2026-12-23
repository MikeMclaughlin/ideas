#!/usr/bin/env python3
"""Bump a page's version and updated_at, and sync its manifest entry.

Standard library only.
Usage:
  python3 scripts/bump_version.py SLUG            # minor bump: data refresh (v1.0 -> v1.1)
  python3 scripts/bump_version.py SLUG --major    # major bump: redesign (v1.3 -> v2.0)
  python3 scripts/bump_version.py SLUG --sync     # no bump: copy title/summary/version/updated_at to manifest
Options:
  --at ISO   set updated_at explicitly (default: now in America/New_York)
"""
import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sitelib import MANIFEST, PAGES_DIR, SLUG_RE, VERSION_RE, load, now_ny_iso, save, sync_manifest_entry  # noqa: E402


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("slug")
    g = ap.add_mutually_exclusive_group()
    g.add_argument("--major", action="store_true")
    g.add_argument("--minor", action="store_true")
    g.add_argument("--sync", action="store_true")
    ap.add_argument("--at")
    a = ap.parse_args()

    if not SLUG_RE.match(a.slug):
        sys.exit(f"Invalid slug {a.slug!r}")
    path = os.path.join(PAGES_DIR, a.slug + ".json")
    if not os.path.exists(path):
        sys.exit(f"No such page: {path}")
    page = load(path)
    old = page.get("version", "")
    m = VERSION_RE.match(old)
    if not m:
        sys.exit(f"Current version {old!r} is not in vMAJOR.MINOR form")
    major, minor = int(m.group(1)), int(m.group(2))
    if not a.sync:
        if a.major:
            major, minor = major + 1, 0
        else:
            minor += 1
        page["version"] = f"v{major}.{minor}"
        page["updated_at"] = a.at or now_ny_iso()
        save(path, page)
    manifest = load(MANIFEST)
    sync_manifest_entry(manifest, page)
    save(MANIFEST, manifest)
    print(f"{a.slug}: {old} -> {page['version']} (updated_at {page['updated_at']}); manifest synced")
    return 0


if __name__ == "__main__":
    sys.exit(main())
