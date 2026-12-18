import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { test } from 'rstack/test';

import { loadConfig } from '../src/core/config.ts';
import { materializeSite } from '../src/site/materialize.ts';
import { dispose, makeSite } from './helpers.ts';

const REPO = resolve(import.meta.dirname, '..');
const CLI = join(REPO, 'src', 'cli', 'index.ts');
const FIXTURE = join(REPO, 'test-fixtures', 'site');
const exec = promisify(execFile);

async function cli(args: string[], cwd = REPO) {
  try {
    const { stdout, stderr } = await exec(process.execPath, [CLI, ...args], {
      cwd,
      env: { ...process.env, NO_COLOR: '1', LIBCONSOLE_GLYPHS: 'ascii' },
    });
    return { code: 0, stdout, stderr };
  } catch (error) {
    const failure = error as { code: number; stdout: string; stderr: string };
    return {
      code: failure.code,
      stdout: failure.stdout,
      stderr: failure.stderr,
    };
  }
}

test('help lists every command and exits successfully', async () => {
  const result = await cli(['--help']);
  assert.equal(result.code, 0);
  for (const command of ['init', 'dev', 'build', 'preview', 'check']) {
    assert.match(result.stdout, new RegExp(`\\b${command}\\b`));
  }
});

test('completion prints a script and completes commands', async () => {
  const script = await cli(['completion', 'bash']);
  assert.equal(script.code, 0);
  assert.match(script.stdout, /__complete bash/);

  const candidates = await cli(['__complete', 'bash', '--', 'b']);
  assert.equal(candidates.code, 0);
  assert.match(candidates.stdout, /^build$/m);

  const flags = await cli(['__complete', 'bash', '--', 'build', '--']);
  assert.equal(flags.code, 0);
  assert.match(flags.stdout, /^--strict$/m);
  assert.match(flags.stdout, /^--config$/m);
  assert.match(flags.stdout, /^--json$/m);

  const shells = await cli(['__complete', 'bash', '--', 'completion', '']);
  assert.equal(shells.code, 0);
  assert.match(shells.stdout, /^bash$/m);
});

test('--version and -v print the package version', async () => {
  const manifest = JSON.parse(await readFile(join(REPO, 'package.json'), 'utf8')) as { version: string };
  for (const flag of ['--version', '-v']) {
    const result = await cli([flag]);
    assert.equal(result.code, 0);
    assert.equal(result.stdout.trim(), manifest.version);
  }
});

test('help uses LibConsole layout and has no old command groups', async () => {
  const result = await cli(['--help']);
  assert.equal(result.code, 0);
  assert.doesNotMatch(result.stdout, /Core Commands:|Utility Commands:/);
  assert.match(result.stdout, /--json/);
  assert.match(result.stdout, /-v, --version/);
  const buildHelp = await cli(['build', '--help']);
  assert.equal(buildHelp.code, 0);
  assert.match(buildHelp.stdout, /-c, --config/);
});

test('--json emits NDJSON summary events and diagnostic errors', async () => {
  const ok = await cli(['check', '--json'], FIXTURE);
  assert.equal(ok.code, 0);
  const events = ok.stdout
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as Record<string, unknown>);
  assert.ok(events.length > 0);
  const summary = events.find((event) => event.type === 'summary');
  assert.ok(summary);
  assert.equal(summary.ok, true);
  assert.match(String(summary.message), /2 pages checked, 1 draft skipped/);
  assert.deepEqual(summary.meta, {
    pages: 2,
    drafts: 1,
    warnings: 0,
    versions: 1,
    brokenLinks: 0,
  });

  const bad = await cli(['inspect', '--json']);
  assert.equal(bad.code, 2);
  const failure = JSON.parse(bad.stderr.trim()) as Record<string, unknown>;
  assert.equal(failure.type, 'diagnostic');
  assert.equal(failure.code, 'E_UNKNOWN_COMMAND');
});

test('--config sets the project root from the config file path', async () => {
  const root = await makeSite({
    'site/powerdocs.yml': 'content:\n  dir: docs\n',
    'site/docs/index.md': '---\ntitle: Home\n---\n\nHello.\n',
  });
  try {
    const result = await cli(['check', '--config', join(root, 'site', 'powerdocs.yml')], root);
    assert.equal(result.code, 0, result.stderr);
    assert.match(result.stdout, /1 page checked/);
  } finally {
    await dispose(root);
  }
});

test('init writes config and starter content', async () => {
  const root = await makeSite({
    'package.json': JSON.stringify({ name: 'acme-docs' }),
  });
  try {
    const result = await cli(['init', '--no-install', '--scripts'], root);
    assert.equal(result.code, 0, result.stderr);

    const config = await readFile(join(root, 'powerdocs.yml'), 'utf8');
    assert.match(config, /dir: docs/);
    assert.equal(existsSync(join(root, 'README.md')), false);
    assert.equal(existsSync(join(root, 'product.yaml')), false);
    assert.equal(existsSync(join(root, 'product.yml')), false);
    assert.match(await readFile(join(root, 'docs', 'index.md'), 'utf8'), /acme-docs/);
    assert.match(await readFile(join(root, 'docs', 'index.md'), 'utf8'), /title: Introduction/);

    const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>;
    };
    assert.equal(manifest.scripts['docs:dev'], 'powerdocs dev');
    assert.equal(manifest.scripts['docs:build'], 'powerdocs build');

    const checked = await cli(['check'], root);
    assert.equal(checked.code, 0);
    assert.match(checked.stdout, /1 page checked/);
  } finally {
    await dispose(root);
  }
});

test('a second init refuses to overwrite', async () => {
  const root = await makeSite({
    'package.json': JSON.stringify({ name: 'acme-docs' }),
  });
  try {
    assert.equal((await cli(['init', '--no-install'], root)).code, 0);
    const before = await readFile(join(root, 'powerdocs.yml'), 'utf8');

    const second = await cli(['init', '--no-install'], root);
    assert.equal(second.code, 1);
    assert.match(second.stderr, /We found an existing file at powerdocs\.yml/);
    assert.match(second.stdout, /--force/);
    assert.equal(await readFile(join(root, 'powerdocs.yml'), 'utf8'), before);
  } finally {
    await dispose(root);
  }
});

test('check fails on a broken link and names the page and reason', async () => {
  const root = await makeSite({
    'powerdocs.yml': 'content:\n  dir: docs\n',
    'docs/index.md': ['---', 'title: Home', '---', '', 'A [missing page](/nope) link.', ''].join('\n'),
  });
  try {
    const result = await cli(['check'], root);
    assert.equal(result.code, 1);
    assert.match(result.stderr, /index\.md:5 \/nope/);
    assert.match(result.stderr, /no page is built/);
    assert.match(result.stderr, /E_CHECK_BROKEN_LINK/);
  } finally {
    await dispose(root);
  }
});

test('check passes on the fixture', async () => {
  const result = await cli(['check'], FIXTURE);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /2 pages checked, 1 draft skipped/);
});

test('materialize copies a project theme override over the packaged theme', async () => {
  const root = await makeSite({
    'powerdocs.yml': 'content:\n  dir: docs\n',
    'docs/index.md': '---\ntitle: Home\n---\n\nHello.\n',
    'powerdocs/theme/overlay-marker.ts': 'export const marker = true\n',
  });
  try {
    const config = loadConfig(root);
    const { siteDir } = await materializeSite({
      projectRoot: root,
      config,
      prerender: [],
    });

    const overlay = await readFile(join(siteDir, 'theme', 'overlay-marker.ts'), 'utf8');
    assert.match(overlay, /marker = true/);
    assert.ok(existsSync(join(siteDir, 'theme', 'routes', 'doc.tsx')));
  } finally {
    await dispose(root);
  }
});

test('build through the CLI writes the site', async () => {
  // A consumer build resolves peers from the nearest node_modules, so this
  // project has to live inside the checkout rather than in the system temp dir.
  const root = await mkdtemp(join(REPO, '.powerdocs-cli-test-'));
  try {
    await mkdir(join(root, 'docs'), { recursive: true });
    await writeFile(join(root, 'powerdocs.yml'), 'content:\n  dir: docs\n');
    await writeFile(join(root, 'docs', 'index.md'), '---\ntitle: Home\n---\n\nHello from the CLI.\n');

    const out = join(root, 'out');
    const result = await cli(['build', '--out', out], root);
    assert.equal(result.code, 0, result.stderr);
    assert.match(result.stderr, /Built 1 page/);
    assert.match(result.stdout, /Done! Your docs are ready/);
    assert.match(await readFile(join(out, 'index.html'), 'utf8'), /Hello from the CLI/);
    assert.match(result.stderr, /site\.url is not set/);
    assert.match(result.stderr, /W_BUILD/);
  } finally {
    await dispose(root);
  }
});
