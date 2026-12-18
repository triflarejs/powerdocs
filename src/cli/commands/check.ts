import { defineCommand } from '@triflarejs/libconsole';
import type { Command } from '@triflarejs/libconsole';

import type { PowerdocsProduct } from '../../product.ts';
import { checkMessage, runCheck } from '../check.ts';
import { loadProjectConfig } from '../config.ts';
import { reportError } from '../errors.ts';
import { configFlag } from '../flags.ts';
import { plural } from '../format.ts';

export function checkCommand(product: PowerdocsProduct): Command {
  return defineCommand({
    name: 'check',
    aliases: ['c'],
    description: 'Check your docs for broken links and drafts',
    flags: {
      config: configFlag(product),
    },
    run: async (ctx) => {
      const started = Date.now();
      let project;
      try {
        project = loadProjectConfig(ctx.flags.config);
      } catch (error) {
        reportError(ctx, 'E_CHECK_CONFIG', error);
        return 1;
      }

      let result;
      try {
        result = await runCheck({ root: project.root, config: project.config });
      } catch (error) {
        reportError(ctx, 'E_CHECK', error);
        return 1;
      }

      for (const finding of result.findings) {
        ctx.diagnostic({
          severity: finding.severity,
          code: finding.code,
          message: finding.message,
        });
      }

      if (result.code !== 0) {
        ctx.log.error("We found a few things to fix. Here's what we noticed:");
        ctx.summary({
          durationMs: Date.now() - started,
          files: result.summary.pages,
          errors: result.summary.brokenLinks,
          warnings: result.summary.warnings,
          ok: false,
          message: `${plural(result.summary.brokenLinks, 'broken link')} found.`,
          meta: { ...result.summary },
        });
        return 1;
      }

      ctx.summary({
        durationMs: Date.now() - started,
        files: result.summary.pages,
        errors: 0,
        warnings: result.summary.warnings,
        message: `${checkMessage(result.summary)}. Everything looks good!`,
        meta: { ...result.summary },
      });
      return 0;
    },
  });
}
