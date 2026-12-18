---
title: Static output
description: What the build writes, and how drafts and the 404 page are handled.
order: 5
---

The build scans the content directory once. The same scan feeds the sidebar, the
prerender list, the sitemap, and the search index, so a page cannot appear in the
navigation without an HTML file behind it.

## Files

| File                | Source                                                        |
| ------------------- | ------------------------------------------------------------- |
| `<slug>/index.html` | A prerendered page. `/` is `index.html`.                      |
| `404.html`          | A prerendered standalone 404, without the docs sidebar.       |
| `assets/`           | Hashed JavaScript, CSS, and fonts.                            |
| `sitemap.xml`       | Built pages only; requires `site.url`.                        |
| `robots.txt`        | Always written; points at the sitemap when `site.url` is set. |
| `search-index.json` | Slugs, titles, descriptions, headings, and prose.             |

## Drafts

A page with `draft: true` is scanned for its slug and title but left out of the
sidebar, the prerender list, the sitemap, and the search index. Internal links
that point at a draft are reported as broken, because the page is not built.

## Search index

The index holds one record per built page: its slug, title, description, h2 to
h4 headings, and the page text with fenced code removed. Search runs in the
browser against this file; no request leaves the site. The header trigger opens
the dialog, and Ctrl K (⌘K on macOS) opens it from anywhere. Setting
`search.enabled` to `false` removes both the trigger and the keyboard shortcut.

## 404

The build renders the not-found page into `404.html` as a static document: it
keeps the stylesheet and the pre-paint theme script, but no hydration bundle. A
static host can use that file for unknown paths. The dev server renders the
same page through the client router.
