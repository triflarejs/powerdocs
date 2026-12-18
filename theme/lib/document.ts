import themeScript from './theme-script.txt?raw';

import { brandStyle } from './brand';
import { basePath } from './powerdocs';

// Runs before paint so a dark-mode visitor does not see a white flash. The
// toggle writes the same `theme` key. The dev server inlines the same file.
export const THEME_SCRIPT = themeScript.trim();

export interface DocumentAssets {
  js: string[];
  css: string[];
}

export interface DocumentOptions {
  html: string;
  assets: DocumentAssets;
  title: string;
  description: string;
  noindex?: boolean;
  /** A 404 stays a static document with no hydration bootstrap. */
  staticPage?: boolean;
}

function escapeHtml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function escapeAttribute(value: string): string {
  return escapeHtml(value).replaceAll('"', '&quot;');
}

/**
 * Wraps the rendered app in a document. The head is composed here rather than
 * in React so the prerendered HTML and the client bundle cannot disagree about
 * the hashed asset URLs.
 */
export function documentHtml({
  html,
  assets,
  title,
  description,
  noindex = false,
  staticPage = false,
}: DocumentOptions): string {
  const styles = assets.css.map((href) => `<link rel="stylesheet" href="${href}" />`).join('\n    ');
  const scripts = staticPage
    ? ''
    : assets.js.map((src) => `<script type="module" src="${src}"></script>`).join('\n    ');
  const favicon = `${basePath}/favicon.ico`;

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <link rel="icon" href="${favicon}" sizes="any" />
    <script>${THEME_SCRIPT}</script>
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeAttribute(description)}" />${
      noindex ? '\n    <meta name="robots" content="noindex" />' : ''
    }
    ${styles}
    <style>${brandStyle()}</style>
  </head>
  <body class="min-h-svh bg-background text-foreground">
    <div id="root">${html}</div>
    ${scripts}
  </body>
</html>
`;
}
