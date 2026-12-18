import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { test } from 'rstack/test';

import { CoreError } from '../src/core/error.ts';
import { loadConfig, parseConfig, type PowerdocsConfig } from '../src/core/config.ts';
import { dispose, makeSite } from './helpers.ts';

function failure(source: string): CoreError {
  try {
    parseConfig(source, { file: 'powerdocs.yml' });
  } catch (error) {
    assert.ok(error instanceof CoreError, 'expected a CoreError');
    return error;
  }
  assert.fail('expected parseConfig to throw');
}

test('a project without a config file runs on the defaults', async (t) => {
  const root = await makeSite({});
  t.onTestFinished(() => dispose(root));

  const config = loadConfig(root);
  assert.equal(config.configPath, null);
  assert.deepEqual(config.content, { dir: 'docs' });
  assert.equal(config.output.basePath, '/');
  assert.equal(config.theme.mode, 'system');
  assert.equal(config.search.enabled, true);
  assert.deepEqual(config.site.nav, []);
  assert.equal(config.versions.enabled, false);
  assert.equal(config.versions.granularity, 'major');
  assert.equal(config.versions.limit, 3);
  assert.equal(config.versions.tagPattern, 'v{version}');
  assert.equal(config.versions.path, '/v{version}');
  assert.equal(config.versions.current, null);
  assert.equal(config.paths.content, resolve(root, 'docs'));
  assert.equal(config.paths.output, resolve(root, 'dist'));
});

test('a partial config merges over the defaults', async (t) => {
  const root = await makeSite({
    'powerdocs.yml': [
      'site:',
      '  url: https://example.com/docs/',
      'output:',
      '  basePath: /manual/',
      'theme:',
      '  mode: dark',
      '',
    ].join('\n'),
  });
  t.onTestFinished(() => dispose(root));

  const config = loadConfig(root);
  assert.equal(config.configPath, resolve(root, 'powerdocs.yml'));
  assert.equal(config.site.url, 'https://example.com/docs');
  assert.equal(config.output.basePath, '/manual');
  assert.equal(config.theme.mode, 'dark');
  assert.equal(config.content.dir, 'docs');
  assert.equal(config.check.brokenLinks, 'error');
});

test('an empty config uses the defaults', () => {
  const config = parseConfig('');
  assert.deepEqual(config, parseConfig('{}'));
});

test('a config that is not a map is rejected', () => {
  const error = failure('- one\n- two\n');
  assert.match(error.message, /must be a map of settings/);
});

test('unknown top-level and nested keys are errors', () => {
  const top = failure('siteUrl: https://example.com\n');
  assert.match(top.message, /not a recognized setting/);
  assert.equal(top.key, 'siteUrl');

  const nested = failure('site:\n  urlx: https://example.com\n');
  assert.equal(nested.key, 'site.urlx');
});

test('the base path must be a rooted path', () => {
  const error = failure('output:\n  basePath: manual\n');
  assert.equal(error.key, 'output.basePath');
  assert.match(error.message, /must start with/);
});

test('theme and link-check modes are enums', () => {
  assert.equal(failure('theme:\n  mode: dim\n').key, 'theme.mode');
  assert.equal(failure('check:\n  brokenLinks: ignore\n').key, 'check.brokenLinks');
});

test('site.url must be an absolute http(s) URL', () => {
  assert.match(failure('site:\n  url: example.com\n').message, /absolute URL/);
  assert.match(failure('site:\n  url: ftp://example.com\n').message, /http or https/);
});

test('booleans are not coerced', () => {
  const error = failure('search:\n  enabled: "true"\n');
  assert.equal(error.key, 'search.enabled');
  assert.match(error.message, /true or false/);
});

test('versions settings are parsed and validated', () => {
  const config = parseConfig(
    [
      'versions:',
      '  enabled: true',
      '  granularity: minor',
      '  include:',
      '    - v1.0.0',
      '  exclude:',
      '    - v2.0.0',
      '  limit: 2',
      '  tagPattern: "docs-v{version}"',
      '  path: "/docs/v{version}"',
      '  current: v1.4.0',
      '',
    ].join('\n'),
  );
  assert.deepEqual(config.versions, {
    enabled: true,
    granularity: 'minor',
    include: ['v1.0.0'],
    exclude: ['v2.0.0'],
    limit: 2,
    tagPattern: 'docs-v{version}',
    path: '/docs/v{version}',
    current: 'v1.4.0',
  });

  assert.equal(failure('versions:\n  limit: 0\n').key, 'versions.limit');
  assert.equal(failure('versions:\n  granularity: patch\n').key, 'versions.granularity');
  assert.equal(failure('versions:\n  include: docs\n').key, 'versions.include');
  assert.match(failure('versions:\n  tagPattern: v2\n').message, /must contain "\{version\}"/);
  assert.match(failure('versions:\n  path: docs/v{version}\n').message, /must start with/);
  assert.match(failure('versions:\n  path: "/v{version}/"\n').message, /trailing slash/);
  assert.match(failure('versions:\n  path: "/v{version}/{major}"\n').message, /placeholder/);
});

test('nav entries are a slug, a titled page, or a titled group', () => {
  const group = failure('site:\n  nav:\n    - items:\n        - /guide\n');
  assert.match(group.message, /required for a group/);

  const both = failure('site:\n  nav:\n    - slug: /guide\n      items:\n        - /guide\n      title: Guide\n');
  assert.match(both.message, /exactly one of slug or items/);

  const empty = failure('site:\n  nav:\n    - title: Guide\n      items: []\n');
  assert.match(empty.message, /non-empty list/);

  const parsed: PowerdocsConfig = parseConfig(
    [
      'site:',
      '  nav:',
      '    - /',
      '    - slug: guide',
      '      title: Getting started',
      '    - title: Reference',
      '      items:',
      '        - /reference/api',
      '',
    ].join('\n'),
  );
  assert.deepEqual(parsed.site.nav, [
    '/',
    { slug: '/guide', title: 'Getting started' },
    { title: 'Reference', items: ['/reference/api'] },
  ]);
});
