import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'rstack/test';

import { scanContent } from '../src/core/content.ts';
import { dispose, makeSite } from './helpers.ts';

async function scan(files: Record<string, string>) {
  const root = await makeSite(files);
  const pages = await scanContent(join(root, 'docs'));
  return { root, pages };
}

test('index pages collapse and numeric prefixes set the slug and order', async (t) => {
  const { root, pages } = await scan({
    'docs/index.md': '# Welcome\n',
    'docs/guide/index.md': '---\ntitle: Guide\n---\n',
    'docs/guide/01-install.md': '---\ntitle: Install\n---\n',
    'docs/02-about.mdx': '---\ntitle: About\n---\n',
  });
  t.onTestFinished(() => dispose(root));

  assert.deepEqual(
    pages.map((page) => page.slug),
    ['/', '/about', '/guide', '/guide/install'],
  );
  const install = pages.find((page) => page.slug === '/guide/install');
  assert.ok(install);
  assert.equal(install.order, 1);
  assert.equal(install.title, 'Install');
  assert.equal(pages.find((page) => page.slug === '/')?.title, 'Welcome');
  assert.equal(pages.find((page) => page.slug === '/about')?.format, 'mdx');
});

test('frontmatter overrides every derived field', async (t) => {
  const { root, pages } = await scan({
    'docs/setup.md': [
      '---',
      'title: Set up the project',
      'description: What you need first.',
      'sidebar_label: Setup',
      'order: 3',
      'group: Getting started',
      'slug: /start/setup',
      'draft: true',
      'toc: false',
      '---',
      '## Steps',
      '',
    ].join('\n'),
  });
  t.onTestFinished(() => dispose(root));

  const page = pages[0];
  assert.equal(page.slug, '/start/setup');
  assert.equal(page.description, 'What you need first.');
  assert.equal(page.sidebarLabel, 'Setup');
  assert.equal(page.order, 3);
  assert.equal(page.group, 'Getting started');
  assert.equal(page.draft, true);
  assert.equal(page.toc, false);
});

test('title falls back to the first h1, then the filename', async (t) => {
  const { root, pages } = await scan({
    'docs/api-reference.md': '# API reference\n',
    'docs/release-notes.md': 'No heading here.\n',
  });
  t.onTestFinished(() => dispose(root));

  assert.equal(pages.find((page) => page.slug === '/api-reference')?.title, 'API reference');
  assert.equal(pages.find((page) => page.slug === '/release-notes')?.title, 'Release notes');
});

test('duplicate slugs fail and name both files', async (t) => {
  const root = await makeSite({
    'docs/a.md': '# A\n',
    'docs/a.mdx': '# Another A\n',
  });
  t.onTestFinished(() => dispose(root));

  await assert.rejects(() => scanContent(join(root, 'docs')), /duplicate slug "\/a" already used by a.md/);
});

test('unknown frontmatter keys are rejected', async (t) => {
  const root = await makeSite({
    'docs/page.md': '---\ntitel: Typo\n---\n',
  });
  t.onTestFinished(() => dispose(root));

  await assert.rejects(() => scanContent(join(root, 'docs')), /frontmatter\.titel is not a recognized setting/);
});

test('an unclosed frontmatter block is an error', async (t) => {
  const root = await makeSite({
    'docs/page.md': '---\ntitle: Open\n',
  });
  t.onTestFinished(() => dispose(root));

  await assert.rejects(() => scanContent(join(root, 'docs')), /frontmatter block is not closed/);
});

test('a missing content directory is an error naming the path', async (t) => {
  const root = await makeSite({});
  t.onTestFinished(() => dispose(root));

  await assert.rejects(() => scanContent(join(root, 'docs')), /content directory does not exist/);
});

test('headings get unique ids and skip code fences', async (t) => {
  const { root, pages } = await scan({
    'docs/usage.md': [
      '# Usage',
      '',
      '## Install the package',
      '',
      '## Install the package',
      '',
      '### `useThing()` options',
      '',
      '~~~md',
      '## Not a heading',
      '~~~',
      '',
    ].join('\n'),
  });
  t.onTestFinished(() => dispose(root));

  const page = pages[0];
  assert.deepEqual(
    page.headings.map((heading) => heading.id),
    ['usage', 'install-the-package', 'install-the-package-1', 'usething-options'],
  );
  assert.equal(page.headings[3].text, 'useThing() options');
  assert.equal(page.headings.length, 4);
});

test('mdx content with JSX still yields headings', async (t) => {
  const { root, pages } = await scan({
    'docs/mdx.mdx': [
      "import { Callout } from '@/components/callout'",
      '',
      '# MDX page',
      '',
      '<Callout>Note</Callout>',
      '',
      '## After the component',
      '',
    ].join('\n'),
  });
  t.onTestFinished(() => dispose(root));

  assert.equal(pages[0].format, 'mdx');
  assert.deepEqual(
    pages[0].headings.map((heading) => heading.id),
    ['mdx-page', 'after-the-component'],
  );
});
