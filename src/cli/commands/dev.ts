import { existsSync, watch } from 'node:fs';
import type { FSWatcher } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import process from 'node:process';

import { createRsbuild } from '@rsbuild/core';
import type { Rspack } from '@rsbuild/core';
import { defineCommand } from '@triflarejs/libconsole';
import type { Command } from '@triflarejs/libconsole';

import { manifestVersion } from '../../core/versions.ts';
import { resolveSiteProduct, type PowerdocsProduct } from '../../product.ts';
import { writeContentFiles } from '../../rsbuild/content.ts';
import { materializeSite } from '../../site/materialize.ts';
import { prepareSiteVersions } from '../../site/prepare.ts';
import { devConfig } from '../../site/rsbuild.ts';
import { loadProjectConfig } from '../config.ts';
import { reportError } from '../errors.ts';
import { configFlag, portFlag } from '../flags.ts';

function compileErrors(stats: Rspack.Stats | Rspack.MultiStats): string[] {
  interface Node {
    errors?: unknown[];
    children?: Node[];
  }
  const json = stats.toJson({ all: false, errors: true, children: true }) as Node;
  const lines: string[] = [];
  const visit = (node: Node | undefined): void => {
    if (!node) return;
    for (const item of node.errors ?? []) {
      const message = typeof item === 'string' ? item : String((item as { message?: unknown } | null)?.message ?? item);
      lines.push(...message.trimEnd().split('\n'));
    }
    for (const child of node.children ?? []) visit(child);
  };
  visit(json);
  return lines;
}

export function devCommand(product: PowerdocsProduct): Command {
  return defineCommand({
    name: 'dev',
    description: 'Preview your docs as you make changes',
    flags: {
      config: configFlag(product),
      port: portFlag(product.defaults.devPort),
    },
    run: async (ctx) => {
      let project;
      try {
        project = loadProjectConfig(ctx.flags.config);
      } catch (error) {
        reportError(ctx, 'E_DEV_CONFIG', error);
        return 1;
      }
      const { root, config } = project;

      let site;
      let versions;
      try {
        const prepared = await prepareSiteVersions({ projectRoot: root, config });
        site = await materializeSite({ projectRoot: root, config });
        versions = prepared.versions.map((entry) => ({
          ...manifestVersion(entry.version),
          contentDir: entry.contentDir,
        }));
      } catch (error) {
        reportError(ctx, 'E_DEV_PREPARE', error);
        return 1;
      }

      const listen = ctx.flags.port;
      const labels = versions.map((entry) => entry.label);

      // The dev server serves this directory; the search index is regenerated
      // there by the content plugin as pages change.
      const publicDir = site.publicDir ?? join(site.siteDir, 'public');
      await mkdir(publicDir, { recursive: true });

      const searchIndexFile = join(publicDir, 'search-index.json');
      await writeContentFiles({
        config,
        versions,
        generatedDir: site.generatedDir,
        searchIndexFile,
      });

      let rsbuild;
      try {
        rsbuild = await createRsbuild({
          cwd: site.siteDir,
          callerName: 'powerdocs',
          rsbuildConfig: devConfig(
            {
              projectRoot: root,
              config,
              product: resolveSiteProduct(product.site, config.product),
              siteDir: site.siteDir,
              themeDir: site.themeDir,
              generatedDir: site.generatedDir,
              publicDir,
              versions,
              searchIndexFile,
            },
            { port: listen },
          ),
        });
      } catch (error) {
        reportError(ctx, 'E_DEV_START', error);
        return 1;
      }

      // The dev command reports build results itself so its output matches
      // the other Triflare dev commands.
      let inputChanged: string | null = null;
      let settleFirst: (ok: boolean) => void = () => {};
      let firstDone = false;
      const firstBuild = new Promise<boolean>((resolveFirst) => {
        settleFirst = resolveFirst;
      });
      rsbuild.onDevCompileDone(({ stats }) => {
        const errors = stats.hasErrors() ? compileErrors(stats) : [];
        if (errors.length > 0) {
          ctx.log.error("We found a few things to fix. Here's what we noticed:", { details: errors });
        }
        if (!firstDone) {
          firstDone = true;
          settleFirst(errors.length === 0);
          return;
        }
        if (inputChanged !== null) {
          ctx.log.step(`We noticed a change in ${inputChanged} and updated your preview.`);
          inputChanged = null;
        }
      });

      const watchers: FSWatcher[] = [];
      const watched = new Set([...versions.map((entry) => entry.contentDir), resolve(root, 'public')]);
      for (const dir of watched) {
        if (!existsSync(dir)) continue;
        try {
          const watcher = watch(dir, { recursive: true }, (_event, filename) => {
            if (!filename) return;
            inputChanged = relative(process.cwd(), join(dir, filename.toString()));
          });
          watcher.on('error', () => {});
          watchers.push(watcher);
        } catch {
          // Watching is best effort; the dev server still rebuilds without it.
        }
      }
      const stopWatching = () => {
        for (const watcher of watchers) watcher.close();
        watchers.length = 0;
      };

      let port: number;
      let server;
      try {
        ({ port, server } = await rsbuild.startDevServer());
      } catch (error) {
        stopWatching();
        reportError(ctx, 'E_DEV_START', error);
        return 1;
      }

      const built = await firstBuild;
      const base = config.output.basePath === '/' ? '' : config.output.basePath;
      const url = `http://localhost:${port}${base}`;
      ctx.log.ok(`Preview ready at ${url}`, {
        meta: {
          event: 'start',
          url,
          port,
          content: config.paths.content,
          versions: labels,
        },
      });
      if (!built) {
        ctx.diagnostic({
          severity: 'warning',
          code: 'W_DEV',
          message: "Nothing to preview yet — fix the error and we'll pick up the change.",
        });
      }
      ctx.log.step("Watching for changes. Press Ctrl+C when you're done.");

      return await new Promise<number>((resolveExit) => {
        const shutdown = () => {
          stopWatching();
          server
            .close()
            .then(() => resolveExit(0))
            .catch(() => resolveExit(1));
        };
        process.once('SIGINT', shutdown);
        process.on('SIGTERM', shutdown);
      });
    },
  });
}
