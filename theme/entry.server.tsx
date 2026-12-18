import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router';

import manifest from '@powerdocs/manifest';

import { App } from './root';
import { documentHtml, type DocumentAssets } from './lib/document';
import { product } from './lib/product';
import { basePath } from './lib/powerdocs';
import { resolveRoute } from './lib/routes';

export type Assets = DocumentAssets;

/** Prerender one URL, including the document around the app. */
export function render(url: string, assets: Assets): string {
  const html = renderToString(
    <StaticRouter location={url} basename={basePath || '/'}>
      <App manifest={manifest} />
    </StaticRouter>,
  );
  const { page } = resolveRoute(manifest, url);

  return documentHtml({
    html,
    assets,
    title: page ? `${page.title} · ${product.name}` : `Page not found · ${product.name}`,
    description: page?.description ?? product.tagline,
    noindex: !page,
  });
}

/**
 * The 404 document links back into the site, so it keeps the stylesheet but
 * drops the hydration bootstrap: a host serves it for URLs the build never
 * prerendered.
 */
export function renderNotFound(assets: Assets): string {
  const base = basePath || '/';
  const html = renderToString(
    <StaticRouter location={basePath ? `${basePath}/__404` : '/__404'} basename={base}>
      <App manifest={manifest} />
    </StaticRouter>,
  );

  return documentHtml({
    html,
    assets,
    title: `Page not found · ${product.name}`,
    description: 'The page you were looking for does not exist.',
    noindex: true,
    staticPage: true,
  });
}
