import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'rstack/test';

import type { NavConfigEntry } from '../src/core/config.ts';
import { scanContent } from '../src/core/content.ts';
import { buildNav, buildNeighbors, type NavNode } from '../src/core/nav.ts';
import { dispose, makeSite } from './helpers.ts';

const PAGES = {
  'docs/index.md': '# Home\n',
  'docs/guide/index.md': '---\ntitle: Guide\norder: 2\n---\n',
  'docs/guide/01-install.md': '---\ntitle: Install\n---\n',
  'docs/guide/setup.md': '---\ntitle: Setup\n---\n',
  'docs/reference/api.md': '# API\n',
  'docs/advanced.md': '---\ntitle: Advanced usage\ngroup: Advanced\norder: 1\n---\n',
  'docs/draft.md': '---\ntitle: Draft\ndraft: true\n---\n',
};

async function navFor(files: Record<string, string>, nav: NavConfigEntry[] = []) {
  const root = await makeSite(files);
  const pages = await scanContent(join(root, 'docs'));
  return { root, pages, nav: buildNav(pages, nav) };
}

function outline(nodes: NavNode[]): unknown[] {
  return nodes.map((node) => (node.type === 'page' ? node.slug : { group: node.title, items: outline(node.items) }));
}

test('the automatic sidebar follows directories, orders, and groups', async (t) => {
  const { root, nav } = await navFor(PAGES);
  t.onTestFinished(() => dispose(root));

  assert.deepEqual(outline(nav), [
    '/',
    { group: 'Advanced', items: ['/advanced'] },
    { group: 'Guide', items: ['/guide/install', '/guide', '/guide/setup'] },
    { group: 'Reference', items: ['/reference/api'] },
  ]);
});

test('drafts stay out of the sidebar and neighbors', async (t) => {
  const { root, nav } = await navFor(PAGES);
  t.onTestFinished(() => dispose(root));

  assert.ok(!outline(nav).flat(Infinity).includes('/draft'));
  const neighbors = buildNeighbors(nav);
  assert.equal(neighbors.has('/draft'), false);
});

test('prev and next follow the visible sidebar order', async (t) => {
  const { root, nav } = await navFor(PAGES);
  t.onTestFinished(() => dispose(root));

  const neighbors = buildNeighbors(nav);
  assert.deepEqual(neighbors.get('/'), {
    prev: null,
    next: { title: 'Advanced usage', slug: '/advanced' },
  });
  assert.deepEqual(neighbors.get('/guide/install')?.prev, {
    title: 'Advanced usage',
    slug: '/advanced',
  });
  assert.deepEqual(neighbors.get('/reference/api')?.next, null);
});

test('a manual nav replaces the directory structure and its titles', async (t) => {
  const { root, nav } = await navFor(PAGES, [
    '/reference/api',
    { slug: '/guide/install', title: 'Getting started' },
    {
      title: 'More',
      items: ['/guide/setup', { title: 'Overview', items: ['/guide'] }],
    },
  ]);
  t.onTestFinished(() => dispose(root));

  assert.deepEqual(outline(nav), [
    '/reference/api',
    '/guide/install',
    {
      group: 'More',
      items: ['/guide/setup', { group: 'Overview', items: ['/guide'] }],
    },
  ]);
  assert.equal(nav[1].type === 'page' && nav[1].title, 'Getting started');
});

test('a nav entry for a page that will not be built is an error', async (t) => {
  const root = await makeSite(PAGES);
  t.onTestFinished(() => dispose(root));
  const pages = await scanContent(join(root, 'docs'));

  assert.throws(() => buildNav(pages, ['/does-not-exist']), /site\.nav refers to "\/does-not-exist"/);
  assert.throws(() => buildNav(pages, ['/draft']), /will be built/);
});
