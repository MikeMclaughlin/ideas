# Ideas

A small static site of research pages, published with GitHub Pages at
<https://mikemclaughlin.github.io/ideas/>.

When a research result is worth keeping, it gets "published" as a page. Each
page is one JSON data file, so adding or updating a page means committing data,
not writing HTML.

## Structure

```
index.html                 Home: directory of all pages, newest first, with search
page.html                  Generic page template; page.html?slug=<slug> loads data/pages/<slug>.json
404.html                   Not-found page
assets/style.css           Styles (light, responsive; tables scroll sideways on phones)
assets/common.js           Shared header (site title + page picker), footer, safe DOM helpers
assets/home.js             Home directory and search filter
assets/page.js             Renders a page from its JSON
data/pages.json            Manifest: slug, title, summary, version, updated_at for each page
data/pages/<slug>.json     One file per page: content in "sections"
schema/schema.json         Documents the data format
scripts/validate.py        Checks every page and manifest consistency (no dependencies)
scripts/new_page.py        Creates a page and its manifest entry
scripts/bump_version.py    Bumps version + updated_at and syncs the manifest
.github/workflows/pages.yml           Deploys to GitHub Pages on push to main
.github/workflows/validate.yml        Runs validate.py on every push and pull request
.github/workflows/refresh-example.yml Manual-only example of a scheduled data refresh
```

No build step and no framework: plain HTML, CSS and JavaScript.

### Page data format

```json
{
  "slug": "my-page",
  "title": "My Page",
  "summary": "One or two sentences shown on the home page.",
  "prompt": "The prompt that produced this page.",
  "version": "v1.0",
  "updated_at": "2026-12-22T23:59:00-05:00",
  "sections": [
    { "type": "heading", "level": 2, "text": "Section" },
    { "type": "paragraph", "text": ["Text with a ", { "text": "link", "url": "https://example.com" }] },
    { "type": "list", "items": ["First", "Second"] },
    { "type": "table", "columns": ["A", "B"], "rows": [["1", { "text": "source", "url": "https://example.com" }]] },
    { "type": "note", "text": "A highlighted note." }
  ]
}
```

Text fields accept a plain string, a link object `{"text": ..., "url": ...}`
(http/https only), or an array mixing the two. Heading `level` is 2, 3 or 4.
`updated_at` is ISO-8601 with the New York offset (`-05:00` in winter, `-04:00`
in summer). The footer shows it in America/New_York with an "ET" label.

## Add a page

1. Create it (starts at v1.0):
   ```
   python3 scripts/new_page.py my-page "My Page Title" --summary "Short summary" --prompt "The prompt used"
   ```
   Or start from a prepared JSON file (a full page object or a sections array):
   ```
   python3 scripts/new_page.py my-page "My Page Title" --from /path/to/content.json
   ```
2. Edit `data/pages/my-page.json` to hold the content. If you change the title
   or summary, copy them to the manifest with
   `python3 scripts/bump_version.py my-page --sync`.
3. Check: `python3 scripts/validate.py`
4. Commit and push to `main`. The Pages workflow validates and deploys:
   ```
   git add data && git commit -m "Add page: my-page" && git push origin main
   ```

## Update a page

1. Edit `data/pages/<slug>.json` with the new data.
2. Bump the version and timestamp and sync the manifest:
   ```
   python3 scripts/bump_version.py <slug>           # data refresh: v1.0 -> v1.1
   python3 scripts/bump_version.py <slug> --major   # redesign: v1.3 -> v2.0
   ```
3. Check, commit, push:
   ```
   python3 scripts/validate.py
   git add data && git commit -m "Update <slug> to vX.Y" && git push origin main
   ```

## Version convention

- **Minor bump** (v1.0 → v1.1): data refresh, same layout.
- **Major bump** (v1.x → v2.0): redesign or restructure of the page.
- A new page starts at v1.0.

## Safeguards

- Page content is inserted with `textContent`/`createElement` only, never `innerHTML`.
- Links are only rendered when they are `http://` or `https://`, and open with
  `rel="noopener noreferrer"` and `target="_blank"`.
- A strict Content-Security-Policy meta tag allows only same-origin scripts and
  styles; there are no inline scripts or styles.
- No secrets in the repo. `scripts/validate.py` runs in CI on every push and PR.

## Local preview

Serve the parent folder with this repo reachable as `/ideas/`:

```
mkdir -p /tmp/preview && ln -sfn "$PWD" /tmp/preview/ideas
cd /tmp/preview && python3 -m http.server 8000
# open http://localhost:8000/ideas/
```
