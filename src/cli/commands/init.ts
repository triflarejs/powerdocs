import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, statSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve } from 'node:path';
import process from 'node:process';

import { defineCommand } from '@triflarejs/libconsole';
import type { Command } from '@triflarejs/libconsole';

import { PACKAGE_ROOT, type PowerdocsProduct } from '../../product.ts';
import { reportError } from '../errors.ts';
import { logLayoutWidth } from '../layout.ts';
import { plural } from '../format.ts';

interface PackageJson {
  name?: string;
  scripts?: Record<string, string>;
  [key: string]: unknown;
}

async function readJson(path: string): Promise<PackageJson | null> {
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(await readFile(path, 'utf8')) as PackageJson;
  } catch {
    return null;
  }
}

function projectName(root: string, manifest: PackageJson | null): string {
  const name = manifest?.name?.replace(/^@[^/]+\//, '').trim();
  return name && name !== '' ? name : basename(root);
}

function yamlScalar(value: string): string {
  return /^[A-Za-z0-9][A-Za-z0-9._ -]*$/.test(value) ? value : JSON.stringify(value);
}

function configTemplate(product: PowerdocsProduct, name: string): string {
  const { contentDirectory, outputDirectory } = product.defaults;
  return `# Settings for the docs build.
content:
  dir: ${contentDirectory}
output:
  dir: ${outputDirectory}
  basePath: /
site:
  # Set this to the deployed origin to get a sitemap and absolute URLs.
  url: null
  nav: []
product:
  name: ${yamlScalar(name)}
search:
  enabled: true
`;
}

function docsTemplate(name: string): string {
  return `---
title: Introduction
description: Getting started with ${name}.
---

Write your docs in \`docs/\`. Every \`.md\` or \`.mdx\` file becomes a page, and
its path inside \`docs/\` becomes the URL.

## Next steps

- Add pages under \`docs/\`.
- Set \`site.url\` in \`powerdocs.yml\` before deploying.
`;
}

function packageManager(root: string): {
  command: string;
  args: string[];
} {
  if (existsSync(join(root, 'pnpm-lock.yaml'))) {
    return { command: 'pnpm', args: ['add', '--save-dev'] };
  }
  if (existsSync(join(root, 'yarn.lock'))) {
    return { command: 'yarn', args: ['add', '--dev'] };
  }
  if (existsSync(join(root, 'bun.lockb')) || existsSync(join(root, 'bun.lock'))) {
    return { command: 'bun', args: ['add', '--dev'] };
  }
  return { command: 'npm', args: ['install', '--save-dev'] };
}

function peers(): string[] {
  // Read the packaged manifest, not the consumer's.
  const manifest = JSON.parse(readFileSync(join(PACKAGE_ROOT, 'package.json'), 'utf8')) as {
    peerDependencies?: Record<string, string>;
  };
  return Object.entries(manifest.peerDependencies ?? {}).map(([name, range]) => `${name}@${range}`);
}

async function addScripts(manifestPath: string): Promise<void> {
  const manifest = await readJson(manifestPath);
  if (!manifest) return;
  manifest.scripts = {
    ...manifest.scripts,
    'docs:dev': 'powerdocs dev',
    'docs:build': 'powerdocs build',
  };
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
}

export function initCommand(product: PowerdocsProduct): Command {
  return defineCommand({
    name: 'init',
    aliases: ['i'],
    description: 'Create a docs project to build on',
    args: {
      directory: { type: 'string', description: 'Directory for the new docs project', required: false },
    },
    flags: {
      name: { type: 'string', description: 'Name used for the site and starter page' },
      force: { type: 'boolean', alias: 'f', description: 'Overwrite existing files' },
      install: {
        type: 'boolean',
        default: true,
        negatable: true,
        description: 'Install the React peer dependencies (use --no-install to skip)',
      },
      scripts: { type: 'boolean', description: 'Add docs:dev and docs:build to package.json' },
    },
    run: async (ctx) => {
      const dir = resolve(ctx.args.directory ?? '.');
      const manifestPath = join(dir, 'package.json');
      const manifest = await readJson(manifestPath);
      const name = ctx.flags.name?.trim() || projectName(dir, manifest);
      const force = ctx.flags.force ?? false;
      const install = ctx.flags.install;
      const scripts = ctx.flags.scripts ?? false;

      let existing = dir;
      while (!existsSync(existing)) {
        const parent = dirname(existing);
        if (parent === existing) break;
        existing = parent;
      }
      if (!statSync(existing).isDirectory()) {
        ctx.diagnostic({
          severity: 'error',
          code: 'E_INIT_TARGET',
          message: `We can't set up your project in ${relative(process.cwd(), existing)} because it's not a directory.`,
        });
        return 1;
      }

      const { configFilename, contentDirectory } = product.defaults;
      const files: Record<string, () => string> = {
        [configFilename]: () => configTemplate(product, name),
        [`${contentDirectory}/index.md`]: () => docsTemplate(name),
      };

      const conflicts: string[] = [];
      const nonRegular: string[] = [];
      for (const rel of Object.keys(files)) {
        const destination = join(dir, rel);
        if (!existsSync(destination)) continue;
        let stats;
        try {
          stats = lstatSync(destination);
        } catch {
          nonRegular.push(rel);
          continue;
        }
        if (!stats.isFile()) nonRegular.push(rel);
        else if (!force) conflicts.push(rel);
      }

      if (conflicts.length > 0 || nonRegular.length > 0) {
        for (const rel of nonRegular) {
          ctx.diagnostic({
            severity: 'error',
            code: 'E_INIT_CONFLICT',
            message: `We can't use ${relative(process.cwd(), resolve(dir, rel))} because it's not a regular file.`,
          });
        }
        for (const rel of conflicts) {
          ctx.diagnostic({
            severity: 'error',
            code: 'E_INIT_CONFLICT',
            message: `We found an existing file at ${relative(process.cwd(), resolve(dir, rel))}.`,
          });
        }
        if (conflicts.length > 0) {
          ctx.log.info("If you'd like to replace them, run this again with --force.");
        }
        return 1;
      }

      ctx.log.step('Creating your docs project');
      const created: string[] = [];
      try {
        for (const [rel, render] of Object.entries(files)) {
          const destination = resolve(dir, rel);
          await mkdir(dirname(destination), { recursive: true });
          await writeFile(destination, render(), 'utf8');
          created.push(relative(process.cwd(), destination));
        }
      } catch (error) {
        reportError(ctx, 'E_INIT_WRITE', error);
        return 1;
      }

      ctx.log.info(
        ctx.table({
          width: logLayoutWidth(),
          columns: [{ key: 'file', header: 'Created' }],
          rows: created.map((file) => ({ file })),
        }),
      );

      if (scripts) {
        if (manifest) {
          await addScripts(manifestPath);
          ctx.log.info('Added docs:dev and docs:build to package.json.');
        } else {
          ctx.log.warn('No package.json found, so no scripts were added.');
        }
      }

      if (install) {
        if (!manifest) {
          ctx.log.warn('No package.json found, so the React peer dependencies were not installed.');
        } else {
          const list = peers();
          if (list.length > 0) {
            const manager = packageManager(dir);
            ctx.log.info(
              `Installing ${plural(list.length, 'peer dependency', 'peer dependencies')} with ${manager.command}...`,
            );
            const result = spawnSync(manager.command, [...manager.args, ...list], {
              cwd: dir,
              stdio: 'inherit',
            });
            if (result.status !== 0) {
              ctx.diagnostic({
                severity: 'error',
                code: 'E_INIT_INSTALL',
                message: `${manager.command} exited with ${String(result.status)}. Install the peer dependencies yourself before running dev.`,
              });
              return 1;
            }
          }
        }
      }

      const display = relative(process.cwd(), dir) || dir;
      ctx.log.ok(`All set! Your new docs project is ready in ${display}.`, {
        meta: { directory: dir, files: created },
      });
      return 0;
    },
  });
}
