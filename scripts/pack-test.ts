#!/usr/bin/env node
/**
 * The packaging test: does the tarball work for a project that is not this
 * checkout? Packs, installs into an empty project outside the repository,
 * runs `powerdocs init` and `powerdocs build` through the installed bin, and
 * checks the output. This is the test that answers the question an npm release
 * asks, so it installs peers from the registry rather than borrowing the
 * checkout's node_modules.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import process from 'node:process';

const REPO = resolve(import.meta.dirname, '..');
const KEEP = process.env.POWERDOCS_PACK_KEEP === '1';

const REQUIRED_FILES = [
  'dist/cli/index.js',
  'dist/core/index.js',
  'dist/core/config.js',
  'dist/core/content.js',
  'dist/site/build.js',
  'dist/rsbuild/content.js',
  'dist/product.js',
  'theme/app.css',
  'theme/root.tsx',
  'theme/routes/doc.tsx',
  'product.yaml',
  'schema.json',
  'README.md',
  'package.json',
];

// Source, tests, and build configs stay in the repository. Shipping them would
// publish a second copy of the code the dist/ build already carries.
const EXCLUDED_PREFIXES = ['src/', 'test/', 'test-fixtures/', 'scripts/', 'docs/', 'node_modules/', '.powerdocs/'];
const EXCLUDED_FILES = [
  'PLAN.md',
  'tsconfig.json',
  'tsconfig.build.json',
  'tsconfig.theme.json',
  'rstack.config.ts',
  'powerdocs.yml',
  'product.yml',
  'schema.test.ts',
];

function run(command: string, args: string[], cwd: string) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1', npm_config_audit: 'false' },
  });
  if (result.status !== 0) {
    const output = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim();
    throw new Error(
      `${command} ${args.join(' ')} failed (exit ${String(result.status)})${output ? `:\n${output}` : ''}`,
    );
  }
  return result;
}

function capture(command: string, args: string[], cwd: string) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1' },
  });
  return {
    status: result.status,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

function checkTarball(files: string[]) {
  for (const required of REQUIRED_FILES) {
    if (!files.includes(required)) {
      throw new Error(`the tarball is missing ${required}`);
    }
  }
  const leaked = files.filter(
    (file) => EXCLUDED_PREFIXES.some((prefix) => file.startsWith(prefix)) || EXCLUDED_FILES.includes(file),
  );
  if (leaked.length > 0) {
    throw new Error(`the tarball includes ${leaked.join(', ')}`);
  }
}

async function main() {
  const workspace = await mkdtemp(join(tmpdir(), 'powerdocs-pack-'));
  const project = join(workspace, 'project');

  try {
    console.log('~ building the package');
    run('npm', ['run', 'build'], REPO);

    console.log('~ packing');
    const pack = run('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', workspace], REPO);
    const start = pack.stdout.search(/[[{]/);
    if (start === -1) {
      throw new Error(`npm pack printed no JSON:\n${pack.stdout}`);
    }
    interface PackInfo {
      filename: string;
      files: { path: string }[];
    }
    const parsed = JSON.parse(pack.stdout.slice(start)) as PackInfo[] | Record<string, PackInfo>;
    const info = Array.isArray(parsed) ? parsed[0] : Object.values(parsed)[0];
    if (info === undefined) {
      throw new Error(`npm pack printed no package entry:\n${pack.stdout}`);
    }
    const tarball = join(workspace, info.filename);
    const files = info.files.map((file) => file.path);
    checkTarball(files);
    console.log(`  ${info.filename} (${files.length} files)`);

    console.log('~ installing the tarball and its peers');
    await mkdir(project, { recursive: true });
    await writeFile(
      join(project, 'package.json'),
      `${JSON.stringify({ name: 'powerdocs-pack-smoke', version: '0.0.0', private: true }, null, 2)}\n`,
    );
    run('npm', ['install', '--save-dev', tarball, '--no-audit', '--no-fund'], project);

    for (const peer of ['react', 'react-dom', 'react-router']) {
      if (!existsSync(join(project, 'node_modules', peer, 'package.json'))) {
        throw new Error(`the install did not provide the peer ${peer}`);
      }
    }

    const bin = join(project, 'node_modules', '.bin', 'powerdocs');
    if (!existsSync(bin)) throw new Error('the install provided no powerdocs bin');

    console.log('~ running init');
    const init = capture(bin, ['init'], project);
    if (init.status !== 0) {
      throw new Error(`powerdocs init failed:\n${init.stderr}`);
    }
    const config = await readFile(join(project, 'powerdocs.yml'), 'utf8');
    if (!config.includes('dir: docs')) {
      throw new Error('init did not write powerdocs.yml');
    }
    if (existsSync(join(project, 'product.yaml')) || existsSync(join(project, 'product.yml'))) {
      throw new Error('init wrote a product manifest into the project');
    }

    // Content addresses the theme by package path. This page is what proves
    // that import resolves from an installed package, not this checkout.
    await mkdir(join(project, 'docs', 'guide'), { recursive: true });
    await writeFile(
      join(project, 'docs', 'guide', '01-components.mdx'),
      [
        '---',
        'title: Components',
        '---',
        '',
        'import { Callout } from "@triflarejs/powerdocs/theme/components/mdx"',
        '',
        '<Callout type="tip">Pack smoke callout.</Callout>',
        '',
      ].join('\n'),
    );

    console.log('~ running build');
    const build = capture(bin, ['build'], project);
    if (build.status !== 0) {
      throw new Error(`powerdocs build failed:\n${build.stderr}`);
    }
    if (!/Built 2 pages/.test(build.stderr) || !/Your docs are ready/.test(build.stdout)) {
      throw new Error(`unexpected build output:\n${build.stdout}\n${build.stderr}`);
    }

    const dist = join(project, 'dist');
    const index = await readFile(join(dist, 'index.html'), 'utf8');
    if (!index.includes('Introduction')) {
      throw new Error('dist/index.html does not contain the starter page');
    }
    if (!index.includes('powerdocs-pack-smoke')) {
      throw new Error('dist/index.html does not contain the product name');
    }
    const componentPage = await readFile(join(dist, 'guide', 'components', 'index.html'), 'utf8');
    if (!componentPage.includes('Pack smoke callout.')) {
      throw new Error("the MDX page did not render the theme's Callout");
    }
    for (const artifact of ['404.html', 'robots.txt', 'search-index.json']) {
      if (!existsSync(join(dist, artifact))) {
        throw new Error(`the build did not write ${artifact}`);
      }
    }

    console.log('✓ the published tarball installs and builds a docs site');
  } finally {
    if (KEEP) {
      console.log(`  kept ${workspace}`);
    } else {
      await rm(workspace, { recursive: true, force: true });
    }
  }
}

try {
  await main();
} catch (error) {
  process.stderr.write(`✗ ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
