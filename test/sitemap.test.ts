import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'rstack/test';

import { scanContent } from '../src/core/content.ts';
import { buildSitemap } from '../src/core/sitemap.ts';
import { dispose, makeSite } from './helpers.ts';

async function pagesFor(files: Record<string, string>) {
  const root = await makeSite(files);
  return { root, pages: await scanContent(join(root, 'docs')) };
}

const FILES = {
  'docs/index.md': '# Home\n',
  'docs/guide/install.md': '---\ntitle: Install\n---\n',
  'docs/draft.md': '---\ndraft: true\n---\n# Draft\n',
};

test('the sitemap lists built pages under the site and base path', async (t) => {
  const { root, pages } = await pagesFor(FILES);
  t.onTestFinished(() => dispose(root));

  const sitemap = buildSitemap(pages, {
    siteUrl: 'https://example.com/',
    basePath: '/manual',
  });
  assert.match(sitemap, /<loc>https:\/\/example\.com\/manual\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/example\.com\/manual\/guide\/install<\/loc>/);
  assert.doesNotMatch(sitemap, /draft/);
  assert.equal((sitemap.match(/<url>/g) ?? []).length, 2);
  assert.ok(sitemap.indexOf('/manual/</loc>') < sitemap.indexOf('/manual/guide/install'));
});

test('the sitemap escapes XML in the URL', async (t) => {
  const { root, pages } = await pagesFor({ 'docs/index.md': '# Home\n' });
  t.onTestFinished(() => dispose(root));

  const sitemap = buildSitemap(pages, {
    siteUrl: 'https://example.com/?a=1&b=2',
  });
  assert.match(sitemap, /a=1&amp;b=2/);
});

test('a missing site URL is an error', async (t) => {
  const { root, pages } = await pagesFor(FILES);
  t.onTestFinished(() => dispose(root));

  assert.throws(() => buildSitemap(pages, { siteUrl: '' }), /site\.url is required/);
});
