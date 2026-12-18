---
title: Code blocks
description: Highlighting, themes, and the copy button.
order: 4
---

Fenced code blocks are highlighted with Shiki at build time. The language after
the opening fence selects the grammar.

```ts
export function slugFromPath(pathname: string): string {
  const withoutTrailing = pathname.replace(/\/+$/, '');
  return withoutTrailing === '' ? '/' : withoutTrailing;
}
```

## Themes

Light mode uses `markdown.codeTheme` from `powerdocs.yml`, which defaults to
`github-light`. Dark mode uses `github-dark`. Both themes are emitted in the
same markup; the stylesheet selects the matching color, so switching themes
does not re-highlight anything.

## Copy button

Each block has a copy button in its top-right corner. It reads the rendered
text, so line numbers and highlighting markup do not end up in the clipboard.
