---
title: Local development
description: Run the docs site from this checkout.
order: 1
---

## Requirements

Node 26.13.0 or newer, and npm.

## Install

```bash
npm install
npm run dev
```

The dev server reads `powerdocs.yml`, scans the content directory, and renders
the theme with Rsbuild. The default address is `http://localhost:4321`.

## Build

`npm run build` runs `tsc -p tsconfig.build.json` and compiles the CLI and
runtime modules into `dist/`, which is what `package.json` points the
`powerdocs` bin at. Run it after changing anything under `src/` when you want to
exercise the binary rather than the source entry.

```bash
npm run build
node dist/cli/index.js build --config test-fixtures/site/powerdocs.yml
```

`npm run build:site` runs `node scripts/build.ts`, a thin wrapper around the
site build for the repository's own docs. This repository sets `output.dir` to
`site-dist`, so the docs output does not collide with the package `dist/`.

The build writes an `index.html` per page, `404.html`, `robots.txt`,
`sitemap.xml` when `site.url` is set, and `search-index.json`. See
[Command line](/reference/cli) for the commands and exit codes.

## Serve another project

`npm run dev` serves this repository's `docs/`. To serve another project with
the theme in this checkout, point `POWERDOCS_ROOT` at it:

```bash
POWERDOCS_ROOT=test-fixtures/site npm run dev
```

Or use the CLI directly. The config file's directory becomes the project root,
and the project's own theme overrides are copied into the build:

```bash
node dist/cli/index.js dev --config test-fixtures/site/powerdocs.yml
```

## Static output

`powerdocs build`, `npm run build:site`, and `node scripts/build.ts` all run a
production Rsbuild build from `.powerdocs/site`. Rsbuild compiles the browser
bundle and a Node renderer; each page is prerendered from the same React tree
the browser hydrates and written as `<slug>/index.html`, so a host serves clean
URLs without rewrites.

When `output.basePath` is not `/`, the base path is kept: pages are written
under `dist/<base>/`, links carry the prefix, and assets stay at `/assets`.
Deploy the output at the host root with the app served from the base path.
