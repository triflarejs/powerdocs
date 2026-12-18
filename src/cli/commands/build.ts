import { relative, resolve } from 'node:path';
import process from 'node:process';

import { defineCommand } from '@triflarejs/libconsole';
import type { Command } from '@triflarejs/libconsole';

import type { PowerdocsProduct } from '../../product.ts';
import { buildSite } from '../../site/build.ts';
import { loadProjectConfig } from '../config.ts';
import { reportError } from '../errors.ts';
import { configFlag, outFlag } from '../flags.ts';
import { plural } from '../format.ts';

export function buildCommand(product: PowerdocsProduct): Command {
  return defineCommand({
    name: 'build',
    aliases: ['b'],
    description: 'Build your docs site',
    flags: {
      config: configFlag(product),
      out: outFlag,
      strict: { type: 'boolean', description: 'Treat warnings as errors' },
    },
    run: async (ctx) => {
      const started = Date.now();
      let project;
      try {
        project = loadProjectConfig(ctx.flags.config);
      } catch (error) {
        reportError(ctx, 'E_BUILD_CONFIG', error);
        return 1;
      }

      const spinner = ctx.spinner({ text: 'Building your docs site...' });
      spinner.start();
      let result;
      try {
        result = await buildSite({
          projectRoot: project.root,
          config: project.config,
          product: product.site,
          ...(ctx.flags.out !== undefined && { outDir: resolve(ctx.flags.out) }),
          strict: ctx.flags.strict ?? false,
        });
      } catch (error) {
        spinner.fail('Build failed.');
        reportError(ctx, 'E_BUILD', error);
        return 1;
      }

      const versions = result.versionCount > 1 ? ` across ${plural(result.versionCount, 'version')}` : '';
      spinner.succeed(`Built ${plural(result.pageCount, 'page')}${versions}.`);
      for (const warning of result.warnings) {
        ctx.diagnostic({ severity: 'warning', code: 'W_BUILD', message: warning });
      }

      const display = relative(process.cwd(), result.outDir) || result.outDir;
      ctx.summary({
        durationMs: Date.now() - started,
        files: result.pageCount,
        errors: 0,
        warnings: result.warnings.length,
        message: `Done! Your docs are ready at ${display}.`,
        meta: {
          outDir: result.outDir,
          pages: result.pageCount,
          versions: result.versionCount,
          durationMs: result.durationMs,
        },
      });
      return 0;
    },
  });
}
