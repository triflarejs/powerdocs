import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { test } from 'rstack/test';

import { runCheck } from '../src/cli/check.ts';
import { buildSite } from '../src/site/build.ts';

const REPO = resolve(import.meta.dirname, '..');

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8' });
}

function commit(root: string, message: string): void {
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', message);
}

/**
 * The project lives inside the checkout so the generated site resolves the
 * package's peer dependencies from the repository's node_modules.
 */
test('versions build the current docs at the root and tagged docs below prefixes', async (t) => {
  const root = await mkdtemp(join(REPO, '.powerdocs-version-test-'));
  t.onTestFinished(() => rm(root, { recursive: true, force: true }));

  await mkdir(join(root, 'docs', 'guide'), { recursive: true });
  await writeFile(
    join(root, 'powerdocs.yml'),
    [
      'site:',
      '  url: https://example.com',
      '  editLink: https://github.com/example/repo/edit/main/{path}',
      'versions:',
      '  enabled: true',
      '',
    ].join('\n'),
  );
  await writeFile(
    join(root, 'docs', 'index.md'),
    ['---', 'title: Home', '---', '# Home v1', '', 'Old home.', '', '[Setup](/guide/setup)', ''].join('\n'),
  );
  await writeFile(join(root, 'docs', 'guide', 'setup.md'), '# Setup v1\n\nOld setup.\n');

  git(root, 'init', '-q');
  git(root, 'config', 'user.email', 'test@example.com');
  git(root, 'config', 'user.name', 'PowerDocs Test');
  commit(root, 'v1');
  git(root, 'tag', 'v1.0.0');

  await writeFile(
    join(root, 'docs', 'index.md'),
    ['---', 'title: Home', '---', '# Home v2', '', 'New home.', '', '[Setup](/guide/setup)', ''].join('\n'),
  );
  await writeFile(join(root, 'docs', 'guide', 'setup.md'), '# Setup v2\n\nNew setup.\n');
  await writeFile(join(root, 'docs', 'guide', 'new.md'), '# New guide\n\nOnly in v2.\n');
  commit(root, 'v2');
  git(root, 'tag', 'v2.0.0');

  const result = await buildSite({
    projectRoot: root,
    outDir: join(root, 'out'),
  });

  assert.equal(result.versionCount, 2);
  assert.equal(result.pageCount, 5);
  assert.deepEqual(result.warnings, []);

  const read = (path: string) => readFile(join(root, 'out', path), 'utf8');

  const current = await read('index.html');
  assert.match(current, /New home/);
  assert.match(current, /href="\/guide\/setup"/);
  assert.match(current, /aria-label="Version"/);
  assert.match(current, /2\.x/);
  assert.match(current, /\(latest\)/);
  assert.match(current, /1\.x/);
  assert.match(current, /Edit this page/);
  assert.doesNotMatch(current, /viewing docs for version/);

  const archived = await read('v1/index.html');
  assert.match(archived, /Old home/);
  assert.doesNotMatch(archived, /New home/);
  assert.match(archived, /viewing docs for version 1\.x/);
  // MDX links stay inside the version being read.
  assert.match(archived, /href="\/v1\/guide\/setup"/);
  // Archived content is frozen, so there is nothing useful to edit.
  assert.doesNotMatch(archived, /Edit this page/);
  // The archived sidebar comes from the tag, not from the current tree.
  assert.match(archived, /href="\/v1\/guide\/setup"/);
  assert.doesNotMatch(archived, /href="\/v1\/guide\/new"/);

  assert.ok(existsSync(join(root, 'out', 'v1', 'guide', 'setup', 'index.html')));
  assert.ok(existsSync(join(root, 'out', 'guide', 'new', 'index.html')));
  assert.ok(existsSync(join(root, 'out', '404.html')));

  const search = JSON.parse(await read('search-index.json')) as unknown as {
    slug: string;
    version: string;
    href: string;
  }[];
  assert.equal(search.length, 5);
  assert.ok(search.some((record) => record.version === 'v1' && record.href === '/v1/guide/setup'));
  assert.ok(search.some((record) => record.version === 'current' && record.href === '/guide/new'));

  const sitemap = await read('sitemap.xml');
  assert.match(sitemap, /<loc>https:\/\/example\.com\/v1<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/example\.com\/v1\/guide\/setup<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/example\.com\/guide\/new<\/loc>/);

  const checked = await runCheck({ root });
  assert.equal(checked.code, 0);
  assert.equal(checked.summary.pages, 5);
  assert.equal(checked.summary.versions, 2);
  assert.equal(checked.summary.brokenLinks, 0);
  assert.deepEqual(checked.findings, []);
});
