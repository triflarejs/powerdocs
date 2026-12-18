import { existsSync } from 'node:fs';
import { cp, mkdir, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';

import { loadConfig, type LoadedConfig } from '../core/config.ts';
import { CoreError } from '../core/error.ts';
import { findBrokenLinks, type BrokenLink } from '../core/links.ts';
import { buildSearchIndex } from '../core/search.ts';
import { buildSitemap } from '../core/sitemap.ts';
import { manifestVersion, versionHref } from '../core/versions.ts';
import { loadPowerdocsProduct, type SiteProduct } from '../product.ts';
import { writeContentFiles } from '../rsbuild/content.ts';
import { materializeSite, SITE_PATH } from './materialize.ts';
import { prepareSiteVersions } from './prepare.ts';
import { createSiteRsbuild, type SiteContext } from './rsbuild.ts';

export interface BuildOptions {
  projectRoot?: string;
  /** Absolute or project-relative. Overrides output.dir. */
  outDir?: string;
  config?: LoadedConfig;
  product?: SiteProduct;
  /** Turn warnings into a failed build. */
  strict?: boolean;
}

export interface BuildResult {
  projectRoot: string;
  siteDir: string;
  outDir: string;
  pageCount: number;
  versionCount: number;
  durationMs: number;
  warnings: string[];
}

interface SiteAssets {
  js: string[];
  css: string[];
}

interface ServerRenderer {
  render(url: string, assets: SiteAssets): string;
  renderNotFound(assets: SiteAssets): string;
}

interface ManifestEntry {
  js?: string[];
  css?: string[];
  initial?: { js?: string[]; css?: string[] };
}

interface AssetManifest {
  entries?: Record<string, ManifestEntry>;
}

async function bundleSite(context: SiteContext): Promise<{
  clientDir: string;
  assets: SiteAssets;
  renderer: ServerRenderer;
}> {
  // The generated modules must exist before either bundle resolves them.
  await writeContentFiles({
    config: context.config,
    versions: context.versions,
    generatedDir: context.generatedDir,
  });

  const client = await createSiteRsbuild(context, 'web');
  const clientBuild = await client.build();
  await clientBuild.close();

  const clientDir = join(context.siteDir, 'build', 'client');
  const manifestPath = join(clientDir, 'asset-manifest.json');
  if (!existsSync(manifestPath)) {
    throw new Error(`the client build did not write ${manifestPath}`);
  }
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as AssetManifest;
  const entry = manifest.entries?.index ?? manifest.entries?.main ?? {};
  const initial = entry.initial ?? entry;
  const assets: SiteAssets = {
    js: initial.js ?? [],
    css: initial.css ?? [],
  };

  const server = await createSiteRsbuild(context, 'node');
  const serverBuild = await server.build();
  await serverBuild.close();

  const serverEntry = join(context.siteDir, 'build', 'server', 'server.js');
  if (!existsSync(serverEntry)) {
    throw new Error(`the server build did not write ${serverEntry}`);
  }
  const renderer = (await import(`${pathToFileURL(serverEntry).href}?t=${String(Date.now())}`)) as ServerRenderer;

  return { clientDir, assets, renderer };
}

function stripTrailingSlashes(value: string): string {
  let end = value.length;
  while (end > 0 && value[end - 1] === '/') end -= 1;
  return value.slice(0, end);
}

function robotsTxt(siteUrl: string | null, basePath: string): string {
  const lines = ['User-agent: *', 'Allow: /'];
  if (siteUrl) {
    const root = stripTrailingSlashes(siteUrl);
    const base = basePath === '/' ? '' : basePath;
    lines.push('', `Sitemap: ${root}${base}/sitemap.xml`);
  }
  return `${lines.join('\n')}\n`;
}

async function staleOutputCleanup(outDir: string) {
  const entries = await readdir(outDir).catch(() => []);
  for (const entry of entries) {
    if (entry.endsWith('.html') && entry !== 'index.html' && entry !== '404.html') {
      await rm(join(outDir, entry), { force: true });
    }
  }
}

function findingText(finding: BrokenLink, label?: string): string {
  const prefix = label ? `[${label}] ` : '';
  return `${prefix}${finding.source}:${finding.line} ${finding.href} - ${finding.reason}`;
}

function pageFile(pageRoot: string, href: string): string {
  return href === '/' ? join(pageRoot, 'index.html') : join(pageRoot, href.slice(1), 'index.html');
}

function pageUrl(basePath: string, href: string): string {
  if (basePath === '/') return href;
  const base = basePath.endsWith('/') ? basePath : `${basePath}/`;
  return href === '/' ? base : `${base}${href.slice(1)}`;
}

/**
 * Builds every selected docs version into static HTML. The current version
 * keeps the root URLs; archived versions live under their prefix. Rsbuild
 * compiles a client bundle and a Node renderer; each page is then prerendered
 * from the same app the browser hydrates.
 */
export async function buildSite(options: BuildOptions = {}): Promise<BuildResult> {
  const started = performance.now();
  const projectRoot = resolve(options.projectRoot ?? process.cwd());
  const config = options.config ?? loadConfig(projectRoot);
  const product = options.product ?? (await loadPowerdocsProduct()).site;

  const prepared = await prepareSiteVersions({ projectRoot, config });
  const visible = prepared.versions.flatMap((entry) =>
    entry.pages
      .filter((page) => !page.draft)
      .map((page) => ({
        page,
        href: versionHref(entry.version, page.slug),
        label: entry.version.current ? null : entry.version.label,
      })),
  );

  const warnings: string[] = [];
  if (config.check.brokenLinks !== 'off') {
    for (const entry of prepared.versions) {
      const findings = findBrokenLinks(entry.pages, {
        basePath: config.output.basePath,
      });
      if (findings.length === 0) continue;

      // Archived content is frozen in its tag, so a failure there would need a
      // new release to fix; report those findings as warnings instead.
      if (entry.version.current && config.check.brokenLinks === 'error') {
        const text = findings.map((finding) => findingText(finding));
        throw new CoreError(
          `${findings.length} broken link${findings.length === 1 ? '' : 's'}\n${text.slice(0, 10).join('\n')}`,
          { file: findings[0].filePath },
        );
      }
      warnings.push(
        ...findings.map((finding) => findingText(finding, entry.version.current ? undefined : entry.version.label)),
      );
    }
  }

  if (config.site.url === null) {
    warnings.push('site.url is not set, so no sitemap was written');
  }
  if (options.strict && warnings.length > 0) {
    throw new CoreError(
      `strict mode failed on ${warnings.length} warning${warnings.length === 1 ? '' : 's'}:\n${warnings.join('\n')}`,
      { file: config.configPath ?? 'powerdocs.yml' },
    );
  }

  const site = await materializeSite({
    projectRoot,
    config,
  });

  const versions = prepared.versions.map((entry) => ({
    ...manifestVersion(entry.version),
    contentDir: entry.contentDir,
  }));

  const context: SiteContext = {
    projectRoot,
    config,
    product,
    siteDir: site.siteDir,
    themeDir: site.themeDir,
    generatedDir: site.generatedDir,
    publicDir: site.publicDir,
    versions,
  };

  const { clientDir, assets, renderer } = await bundleSite(context);

  const outDir = resolve(projectRoot, options.outDir ?? config.output.dir);
  const projectReal = await realpath(projectRoot);
  const outParent = dirname(outDir);
  await mkdir(outParent, { recursive: true });
  const outParentReal = await realpath(outParent);
  const outResolved = resolve(outParentReal, basename(outDir));
  const relOut = relative(projectReal, outResolved);
  if (relOut.startsWith('..') || isAbsolute(relOut)) {
    throw new CoreError(`output.dir must resolve inside the project root: ${outDir}`, {
      file: config.configPath ?? 'powerdocs.yml',
      key: 'output.dir',
    });
  }
  if (existsSync(outResolved)) {
    const outReal = await realpath(outResolved);
    const relReal = relative(projectReal, outReal);
    if (relReal.startsWith('..') || isAbsolute(relReal)) {
      throw new CoreError(`output.dir resolves outside the project root: ${outDir}`, {
        file: config.configPath ?? 'powerdocs.yml',
        key: 'output.dir',
      });
    }
  }
  await rm(outResolved, { recursive: true, force: true });
  await cp(clientDir, outResolved, { recursive: true });
  await rm(join(outResolved, 'asset-manifest.json'), { force: true });
  if (site.publicDir) {
    await cp(site.publicDir, outResolved, { recursive: true });
  }

  // A subpath build keeps the base-path layout: the pages live under
  // dist/<base>/, while artifacts that hosts look for at the root stay there.
  const basePrefix = config.output.basePath === '/' ? '' : config.output.basePath.slice(1);
  const pageRoot = join(outResolved, basePrefix);

  for (const entry of visible) {
    const target = pageFile(pageRoot, entry.href);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, renderer.render(pageUrl(config.output.basePath, entry.href), assets), 'utf8');
  }

  await writeFile(join(outResolved, '404.html'), renderer.renderNotFound(assets), 'utf8');
  await staleOutputCleanup(outResolved);

  const searchRecords = prepared.versions.flatMap((entry) =>
    buildSearchIndex(entry.pages, {
      version: entry.version.id,
      href: (page) => versionHref(entry.version, page.slug),
    }),
  );
  await writeFile(join(outResolved, 'search-index.json'), `${JSON.stringify(searchRecords, null, 2)}\n`);
  await writeFile(join(outResolved, 'robots.txt'), robotsTxt(config.site.url, config.output.basePath));

  if (config.site.url) {
    await writeFile(
      join(outResolved, 'sitemap.xml'),
      buildSitemap(
        visible.map((entry) => ({
          slug: entry.page.slug,
          draft: entry.page.draft,
          href: entry.href,
        })),
        {
          siteUrl: config.site.url,
          basePath: config.output.basePath,
        },
      ),
    );
  }

  return {
    projectRoot,
    siteDir: join(projectRoot, SITE_PATH),
    outDir,
    pageCount: visible.length,
    versionCount: prepared.versions.length,
    durationMs: Math.round(performance.now() - started),
    warnings,
  };
}
