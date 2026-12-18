import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'rstack/test';

import { DEFAULT_CONFIG, type VersionsConfig } from '../src/core/config.ts';
import { CoreError } from '../src/core/error.ts';
import { currentDocsVersion, resolveVersions, versionHref } from '../src/core/versions.ts';

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8' });
}

async function makeRepo(t: TestContext): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'powerdocs-versions-'));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  git(dir, 'init', '-q');
  git(dir, 'config', 'user.email', 'test@example.com');
  git(dir, 'config', 'user.name', 'PowerDocs Test');
  return dir;
}

async function commitAndTag(dir: string, tag: string, contents = tag): Promise<void> {
  await writeFile(join(dir, 'docs.md'), `${contents}\n`);
  git(dir, 'add', 'docs.md');
  git(dir, 'commit', '-q', '-m', tag);
  git(dir, 'tag', tag);
}

async function taggedRepo(t: TestContext): Promise<string> {
  const dir = await makeRepo(t);
  await commitAndTag(dir, 'v1.0.0');
  await commitAndTag(dir, 'v1.2.0');
  await commitAndTag(dir, 'v2.0.0');
  await commitAndTag(dir, 'v2.1.0-beta.1');
  git(dir, 'tag', 'nightly');
  return dir;
}

function settings(overrides: Partial<VersionsConfig> = {}): VersionsConfig {
  return { ...DEFAULT_CONFIG.versions, ...overrides };
}

test('major granularity keeps the newest stable tag of each major', async (t) => {
  const dir = await taggedRepo(t);
  const versions = resolveVersions(dir, settings());

  assert.equal(versions.length, 2);
  assert.deepEqual(
    versions.map((version) => version.number),
    ['2', '1'],
  );
  assert.equal(versions[0].current, true);
  assert.equal(versions[0].id, 'current');
  assert.equal(versions[0].tag, 'v2.0.0');
  assert.equal(versions[0].label, '2.x');
  assert.equal(versions[0].prefix, '');
  assert.match(versions[0].released ?? '', /^\d{4}-\d{2}-\d{2}T/);

  assert.equal(versions[1].current, false);
  assert.equal(versions[1].id, 'v1');
  assert.equal(versions[1].tag, 'v1.2.0');
  assert.equal(versions[1].prefix, '/v1');
});

test('minor granularity keeps one version per major.minor', async (t) => {
  const dir = await taggedRepo(t);
  const versions = resolveVersions(dir, settings({ granularity: 'minor' }));

  assert.deepEqual(
    versions.map((version) => version.number),
    ['2.0', '1.2', '1.0'],
  );
  assert.deepEqual(
    versions.map((version) => version.id),
    ['current', 'v1.2', 'v1.0'],
  );
  assert.equal(versions[1].label, '1.2.x');
});

test('limit keeps the newest versions only', async (t) => {
  const dir = await taggedRepo(t);
  const versions = resolveVersions(dir, settings({ granularity: 'minor', limit: 2 }));
  assert.deepEqual(
    versions.map((version) => version.tag),
    ['v2.0.0', 'v1.2.0'],
  );
});

test('include and exclude narrow the selected versions', async (t) => {
  const dir = await taggedRepo(t);

  const included = resolveVersions(dir, settings({ include: ['1'] }));
  assert.equal(included.length, 1);
  assert.equal(included[0].tag, 'v1.2.0');
  assert.equal(included[0].current, true);

  const excluded = resolveVersions(dir, settings({ exclude: ['1'] }));
  assert.equal(excluded.length, 1);
  assert.equal(excluded[0].tag, 'v2.0.0');

  const byTag = resolveVersions(dir, settings({ include: ['v1.0.0'] }));
  assert.equal(byTag.length, 1);
  assert.equal(byTag[0].tag, 'v1.2.0');
  assert.equal(byTag[0].number, '1');
});

test('an explicitly included prerelease is used for its group', async (t) => {
  const dir = await taggedRepo(t);
  const versions = resolveVersions(dir, settings({ include: ['v2.1.0-beta.1'] }));
  assert.equal(versions.length, 1);
  assert.equal(versions[0].tag, 'v2.1.0-beta.1');
  assert.equal(versions[0].number, '2');
});

test('current pins the version served at the root', async (t) => {
  const dir = await taggedRepo(t);
  const versions = resolveVersions(dir, settings({ current: 'v1.2.0' }));

  const pinned = versions.find((version) => version.current);
  assert.equal(pinned?.tag, 'v1.2.0');
  assert.equal(pinned?.id, 'current');
  assert.equal(pinned?.prefix, '');

  const archived = versions.find((version) => !version.current);
  assert.equal(archived?.tag, 'v2.0.0');
  assert.equal(archived?.prefix, '/v2');
});

test('the tag pattern and path template are configurable', async (t) => {
  const dir = await makeRepo(t);
  await commitAndTag(dir, 'docs-v3.0.0');
  await commitAndTag(dir, 'docs-v3.1.0');
  await commitAndTag(dir, 'v9.0.0');

  const versions = resolveVersions(
    dir,
    settings({
      granularity: 'minor',
      tagPattern: 'docs-v{version}',
      path: '/docs/v{version}',
    }),
  );
  assert.equal(versions[0].tag, 'docs-v3.1.0');
  assert.equal(versions[1].id, 'docs/v3.0');
  assert.equal(versions[1].prefix, '/docs/v3.0');
});

test('missing tags and missing repositories are clear errors', async (t) => {
  const empty = await makeRepo(t);
  assert.throws(
    () => resolveVersions(empty, settings()),
    (error: unknown) => error instanceof CoreError && /no git tags found/.test(error.message),
  );

  const unknownPattern = await taggedRepo(t);
  assert.throws(
    () => resolveVersions(unknownPattern, settings({ tagPattern: 'rel-{version}' })),
    (error: unknown) => error instanceof CoreError && /no git tags match versions.tagPattern/.test(error.message),
  );

  const missing = join(empty, 'missing');
  assert.throws(
    () => resolveVersions(missing, settings()),
    (error: unknown) => error instanceof CoreError && /needs a git repository/.test(error.message),
  );

  const prereleaseOnly = await makeRepo(t);
  await commitAndTag(prereleaseOnly, 'v3.0.0-beta.1');
  assert.throws(
    () => resolveVersions(prereleaseOnly, settings()),
    (error: unknown) => error instanceof CoreError && /no stable versions/.test(error.message),
  );
});

test('an unmatched pin or include is rejected', async (t) => {
  const dir = await taggedRepo(t);
  assert.throws(
    () => resolveVersions(dir, settings({ current: '9.0.0' })),
    (error: unknown) => error instanceof CoreError && /versions.current/.test(error.message),
  );
  assert.throws(
    () => resolveVersions(dir, settings({ include: ['9.0.0'] })),
    (error: unknown) => error instanceof CoreError && /versions.include/.test(error.message),
  );
});

test('versionHref prefixes archived slugs only', () => {
  const current = { ...currentDocsVersion(), slug: '/' };
  assert.equal(currentDocsVersion().prefix, '');
  assert.equal(versionHref(current, '/'), '/');
  assert.equal(versionHref(current, '/guide/setup'), '/guide/setup');

  const archived = {
    ...currentDocsVersion(),
    current: false,
    id: 'v1',
    prefix: '/v1',
  };
  assert.equal(versionHref(archived, '/'), '/v1');
  assert.equal(versionHref(archived, '/guide/setup'), '/v1/guide/setup');
});
