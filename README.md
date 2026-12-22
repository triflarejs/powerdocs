<div align="center">

<p><img src="https://github.com/triflarejs/powerdocs/raw/refs/heads/alpha/assets/icon.svg" alt="Triflare PowerDocs" width="96" height="96"></p>

# Triflare PowerDocs

![](https://img.shields.io/github/v/release/triflarejs/powerdocs)
![](https://img.shields.io/github/issues/triflarejs/powerdocs)
![](https://img.shields.io/github/issues-pr/triflarejs/powerdocs)
![](https://github.com/triflarejs/powerdocs/actions/workflows/ci.yml/badge.svg)

_Generate documentation websites with Markdown._

</div>

## Why

Package authors need clean URLs, a sidebar, search, highlighted code, and old release docs, but they should not have to maintain a separate website. PowerDocs turns a `docs/` folder of Markdown and MDX files into a static documentation site. The same React theme renders the local preview and the built pages.

## Features

- **Markdown and MDX:** Every `.md` and `.mdx` file becomes a page. Frontmatter sets the title, description, order, draft status, and table of contents, and MDX pages can use the theme's components.
- **Navigation:** The sidebar follows the folder structure by default, or use `site.nav` to set it by hand. Pages get breadcrumbs and previous/next links.
- **Static output:** Each page is prerendered to its own `index.html`. The build also writes `404.html`, `robots.txt`, `sitemap.xml`, and `search-index.json`, and supports a subpath with `output.basePath`.
- **Built-in search:** Search runs in the browser against the generated index. The header button and Ctrl K (⌘K on macOS) open it.
- **Code blocks:** Shiki highlights code at build time, with light and dark themes and a copy button on each block.
- **Versioned docs:** Build archived copies of older git tags beside the current docs, with a version selector in the header.
- **Theme overrides:** Override any theme file in `powerdocs/theme/` before a dev run or build.
- **Command line:** `init`, `dev`, `build`, `preview`, `check`, and shell completion for bash, zsh, and fish.

## Install

```sh
npm install -g @triflarejs/powerdocs
```

`powerdocs init` installs dependencies for its website on your project.

## Usage

Create a docs project in the current folder, then start the dev server:

```sh
powerdocs init
powerdocs dev
```

`init` writes `powerdocs.yml` and `docs/index.md`. Add Markdown or MDX files to `docs/`, then build the static site:

```sh
powerdocs build
```

The default build directory is `dist`. `site.url` is optional, but the build needs it to write a sitemap and absolute links.

To configure the build, edit `powerdocs.yml`:

```yaml
content:
  dir: docs
output:
  dir: dist
  basePath: /
site:
  url: https://example.com
  nav: []
product:
  name: My Docs
  tagline: Documentation for My Product.
search:
  enabled: true
```

See the full configuration reference in `docs/getting-started/configuration.mdx`.

## Compatibility

| Runtime  | Supported     |
| -------- | ------------- |
| Node.js  | v26.13+       |
| Deno     | Not supported |
| Bun      | Not supported |
| CommonJS | Not supported |

## Part of Triflare

Triflare PowerDocs is part of [Triflare](https://github.com/triflarejs), building TypeScript tools for developers. See the [other products](https://github.com/triflarejs).

## Contributing

1. Fork and clone the repo
2. Install dependencies and run the checks:

   ```sh
   npm install
   npm run check   # lint, format and types
   npm test        # unit tests
   ```

3. Open a pull request against `alpha`
