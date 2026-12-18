import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { test, beforeAll as before, afterAll as after } from 'rstack/test';

import { loadConfig } from '../src/core/config.ts';
import { buildSite, type BuildResult } from '../src/site/build.ts';

const FIXTURE = resolve(import.meta.dirname, '..', 'test-fixtures', 'site');
const SUBPATH_OUT = join(FIXTURE, '.powerdocs-test', 'manual');

let result: BuildResult;

before(async () => {
  result = await buildSite({
    projectRoot: FIXTURE,
    outDir: join(FIXTURE, '.powerdocs-test', 'dist'),
  });
});

after(async () => {
  await rm(join(FIXTURE, '.powerdocs-test'), {
    recursive: true,
    force: true,
  });
});

async function read(path: string): Promise<string> {
  return readFile(join(result.outDir, path), 'utf8');
}

test('the build writes a directory index for every page', () => {
  assert.equal(result.pageCount, 2);
  for (const path of [
    'index.html',
    'guide/setup/index.html',
    '404.html',
    'robots.txt',
    'sitemap.xml',
    'search-index.json',
  ]) {
    assert.ok(existsSync(join(result.outDir, path)), `${path} is missing`);
  }
  assert.equal(existsSync(join(result.outDir, '__404')), false);
});

test('pages are prerendered with the theme and content', async () => {
  const html = await read('index.html');
  assert.match(html, /<title>Fixture home · Triflare PowerDocs<\/title>/);
  assert.match(html, /Fixture home/);
  assert.match(html, /href="\/guide\/setup"/);
  assert.match(html, /This page comes from/);
  assert.match(html, /--primary:#28aaed/);
  assert.match(html, /aria-label="Search"/);
  // A static site has no server for React Router's lazy route discovery.
  assert.doesNotMatch(html, /__manifest/);

  const nested = await read('guide/setup/index.html');
  assert.match(nested, /<title>Fixture setup · Triflare PowerDocs<\/title>/);
  assert.match(nested, /Second heading/);
});

test('drafts are in no artifact', async () => {
  const robots = await read('robots.txt');
  const sitemap = await read('sitemap.xml');
  const index = await read('search-index.json');
  const html = await read('index.html');

  for (const output of [robots, sitemap, index]) {
    assert.doesNotMatch(output, /Not ready/);
  }
  assert.doesNotMatch(index, /must not appear/);
  assert.doesNotMatch(html, /href="\/guide\/draft"/);
  assert.equal((index.match(/"slug"/g) ?? []).length, 2);
});

test('the sitemap and robots file use the configured site URL', async () => {
  const sitemap = await read('sitemap.xml');
  assert.match(sitemap, /<loc>https:\/\/example\.com\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/example\.com\/guide\/setup<\/loc>/);

  const robots = await read('robots.txt');
  assert.match(robots, /Sitemap: https:\/\/example\.com\/sitemap\.xml/);
});

test('the 404 page keeps the theme', async () => {
  const notFound = await read('404.html');
  assert.match(notFound, /Page not found/);
  assert.match(notFound, /Triflare PowerDocs/);
  // The pre-paint theme script stays; the hydration bootstrap does not, because
  // a host serves this file for a URL the build never prerendered.
  assert.match(notFound, /localStorage/);
  assert.doesNotMatch(notFound, /<script type="module"/);
  assert.doesNotMatch(notFound, /modulepreload/);
});

test('a subpath build keeps pages at the root and prefixes URLs', async () => {
  const config = loadConfig(FIXTURE);
  const subpath = await buildSite({
    projectRoot: FIXTURE,
    outDir: SUBPATH_OUT,
    config: {
      ...config,
      output: { ...config.output, basePath: '/manual' },
    },
  });

  assert.equal(subpath.pageCount, 2);
  assert.ok(existsSync(join(SUBPATH_OUT, 'index.html')));
  assert.ok(existsSync(join(SUBPATH_OUT, 'guide', 'setup', 'index.html')));
  assert.ok(existsSync(join(SUBPATH_OUT, '404.html')));
  assert.equal(existsSync(join(SUBPATH_OUT, 'manual')), false);

  const html = await readFile(join(SUBPATH_OUT, 'index.html'), 'utf8');
  assert.match(html, /href="\/manual\/guide\/setup"/);
  assert.match(html, /<link rel="stylesheet" href="\/manual\/assets\/[^"]+\.css"/);
  assert.match(html, /<script type="module" src="\/manual\/assets\/[^"]+\.js"/);
  assert.match(html, /href="\/manual\/favicon.ico"/);
  assert.doesNotMatch(html, /(?:href|src)="\/assets\//);

  const sitemap = await readFile(join(SUBPATH_OUT, 'sitemap.xml'), 'utf8');
  assert.match(sitemap, /<loc>https:\/\/example\.com\/manual\/<\/loc>/);
});
