import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'rstack/test';

import { scanContent } from '../src/core/content.ts';
import { findBrokenLinks } from '../src/core/links.ts';
import { dispose, makeSite, FIXTURE_LINKS } from './helpers.ts';

async function linksFor(files: Record<string, string>, options: { basePath?: string } = {}) {
  const root = await makeSite(files);
  const pages = await scanContent(join(root, 'docs'));
  return { root, findings: findBrokenLinks(pages, options) };
}

test('broken targets and anchors are reported with file lines', async (t) => {
  const { root, findings } = await linksFor({
    'docs/guide/install.md': FIXTURE_LINKS,
    'docs/guide/setup.md': '---\ntitle: Setup\n---\n## Prerequisites\n\n## Next\n',
    'docs/reference/api.md': '---\ntitle: API\n---\n## Routes\n',
  });
  t.onTestFinished(() => dispose(root));

  assert.deepEqual(
    findings.map((finding) => ({
      href: finding.href,
      line: finding.line,
      source: finding.source,
    })),
    [
      { href: './missing.md', line: 5, source: 'guide/install.md' },
      {
        href: './setup.md#missing-heading',
        line: 6,
        source: 'guide/install.md',
      },
    ],
  );
  assert.match(findings[0].reason, /no page is built at "\/guide\/missing"/);
  assert.match(findings[1].reason, /has no heading with id "missing-heading"/);
});

test('a base path in a link is stripped before resolution', async (t) => {
  const { root, findings } = await linksFor(
    {
      'docs/page.md': '[api](/manual/reference/api)\n',
      'docs/reference/api.md': '# API\n',
    },
    { basePath: '/manual' },
  );
  t.onTestFinished(() => dispose(root));

  assert.deepEqual(findings, []);
});

test('links to drafts count as broken', async (t) => {
  const { root, findings } = await linksFor({
    'docs/page.md': '[draft](/draft)\n',
    'docs/draft.md': '---\ndraft: true\n---\n# Draft\n',
  });
  t.onTestFinished(() => dispose(root));

  assert.equal(findings.length, 1);
  assert.match(findings[0].reason, /no page is built/);
});

test('same-page anchors are checked', async (t) => {
  const { root, findings } = await linksFor({
    'docs/page.md': '# Page\n\n[ok](#page)\n[bad](#elsewhere)\n',
  });
  t.onTestFinished(() => dispose(root));

  assert.deepEqual(
    findings.map((finding) => finding.href),
    ['#elsewhere'],
  );
});

test('external links and assets are not resolved', async (t) => {
  const { root, findings } = await linksFor({
    'docs/page.md': [
      '[one](https://example.com/missing)',
      '[two](mailto:docs@example.com)',
      '[three](//cdn.example.com/file.js)',
      '[four](./diagram.png)',
      '[five](/files/guide.pdf)',
      '',
    ].join('\n'),
  });
  t.onTestFinished(() => dispose(root));

  assert.deepEqual(findings, []);
});
