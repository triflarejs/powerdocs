export interface SitemapPage {
  slug: string;
  draft?: boolean;
  /** App path, including any version prefix; defaults to the slug. */
  href?: string;
}

export interface SitemapOptions {
  siteUrl: string;
  basePath?: string;
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function stripTrailingSlashes(value: string): string {
  let end = value.length;
  while (end > 0 && value[end - 1] === '/') end -= 1;
  return value.slice(0, end);
}

function pageUrl(siteUrl: string, basePath: string, slug: string): string {
  const root = stripTrailingSlashes(siteUrl);
  const base = basePath === '/' ? '' : stripTrailingSlashes(basePath);
  if (slug === '/') return `${root}${base}/`;
  return `${root}${base}${slug}`;
}

export function buildSitemap(pages: SitemapPage[], { siteUrl, basePath = '/' }: SitemapOptions): string {
  if (!siteUrl || siteUrl.trim() === '') {
    throw new Error('site.url is required to generate a sitemap');
  }
  const urls = pages
    .filter((page) => !page.draft)
    .map((page) => page.href ?? page.slug)
    .sort((a, b) => a.localeCompare(b))
    .map((slug) => pageUrl(siteUrl.trim(), basePath, slug));

  const entries = urls.map((url) => `  <url>\n    <loc>${escapeXml(url)}</loc>\n  </url>`).join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    entries,
    '</urlset>',
    '',
  ].join('\n');
}
