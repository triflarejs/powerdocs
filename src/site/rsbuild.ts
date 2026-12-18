import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { delimiter, join } from 'node:path';

import type { RsbuildConfig, RsbuildInstance } from '@rsbuild/core';
import { createRsbuild } from '@rsbuild/core';
import { pluginReact } from '@rsbuild/plugin-react';
import { pluginTailwindcss } from '@rsbuild/plugin-tailwindcss';
import rehypePrettyCode from 'rehype-pretty-code';
import rehypeSlug from 'rehype-slug';
import remarkFrontmatter from 'remark-frontmatter';
import remarkGfm from 'remark-gfm';

import type { LoadedConfig } from '../core/config.ts';
import type { SiteProduct } from '../product.ts';
import { MANIFEST_ID, PAGES_ID, contentDirectories, contentPaths, powerdocsContent } from '../rsbuild/content.ts';
import type { VersionInput } from '../core/versions.ts';
import { PACKAGE_ROOT } from '../product.ts';

const require = createRequire(import.meta.url);

// Tailwind resolves CSS imports from the stylesheet directory using
// node_modules lookup, then NODE_PATH. The project's node_modules comes first
// through the normal lookup; the PowerDocs package is the fallback for a
// global install, where the theme is copied into a project with no deps.
function addFallbackModulePath(): void {
  const fallback = join(PACKAGE_ROOT, 'node_modules');
  const current = (process.env.NODE_PATH ?? '').split(delimiter).filter(Boolean);
  if (current.includes(fallback)) return;
  process.env.NODE_PATH = [...current, fallback].join(delimiter);
}
addFallbackModulePath();

export interface SiteContext {
  projectRoot: string;
  config: LoadedConfig;
  product: SiteProduct;
  siteDir: string;
  themeDir: string;
  generatedDir: string;
  publicDir: string | null;
  versions: VersionInput[];
  /** Dev only: write the search index where the dev server serves it. */
  searchIndexFile?: string;
}

function defineValues({ config, product }: SiteContext) {
  return {
    __PRODUCT__: JSON.stringify(product),
    __POWERDOCS__: JSON.stringify({
      site: config.site,
      output: config.output,
      theme: config.theme,
      search: config.search,
      markdown: config.markdown,
    }),
  };
}

function aliases({ themeDir, generatedDir }: SiteContext) {
  const paths = contentPaths(generatedDir);
  return {
    // Content imports the theme's components by package path, so those
    // imports land on the materialized copy (with overrides) rather than a
    // second copy in node_modules.
    '@triflarejs/powerdocs/theme': themeDir,
    '@': themeDir,
    [MANIFEST_ID]: paths.manifest,
    [PAGES_ID]: paths.pages,
  };
}

/**
 * The theme is copied into the project, so its bare imports resolve from the
 * project first. The explicit project path keeps packages resolved from the
 * PowerDocs package (for example in a global install) on the same copy of
 * React as the theme. PowerDocs's own node_modules is the final fallback.
 */
function rspackResolve({ projectRoot }: SiteContext) {
  return {
    modules: [join(projectRoot, 'node_modules'), 'node_modules', join(PACKAGE_ROOT, 'node_modules')],
  };
}

async function rsdoctorPlugins() {
  if (process.env.RSDOCTOR !== 'true') return [];
  const { RsdoctorRspackPlugin } = await import('@rsdoctor/core');
  return [
    new RsdoctorRspackPlugin({
      disableClientServer: true,
      output: {
        mode: 'brief',
        options: { type: ['json', 'html'] },
      },
    }),
  ];
}

function mdxRule(config: LoadedConfig) {
  return {
    test: /\.mdx?$/i,
    use: [
      {
        // MDX emits JSX, so it needs the same transform as the theme's TSX.
        loader: 'builtin:swc-loader',
        options: {
          jsc: {
            parser: { syntax: 'ecmascript', jsx: true },
            transform: { react: { runtime: 'automatic' } },
          },
        },
      },
      {
        loader: require.resolve('@mdx-js/loader'),
        options: {
          jsx: true,
          remarkPlugins: [remarkGfm, remarkFrontmatter],
          rehypePlugins: [
            rehypeSlug,
            [
              rehypePrettyCode,
              {
                theme: {
                  light: config.markdown.codeTheme,
                  dark: 'github-dark',
                },
                keepBackground: false,
              },
            ],
          ],
        },
      },
    ],
  };
}

/** Shared setup for the two bundles: aliases, defines, MDX, and content. */
function commonConfig(context: SiteContext): RsbuildConfig {
  return {
    mode: 'production',
    // Callers report build status themselves; keep Rsbuild quiet.
    logLevel: 'silent',
    source: {
      define: defineValues(context),
    },
    resolve: {
      alias: aliases(context),
    },
    plugins: [
      pluginReact(),
      powerdocsContent({
        config: context.config,
        versions: context.versions,
        generatedDir: context.generatedDir,
        searchIndexFile: context.searchIndexFile,
      }),
    ],
  };
}

/**
 * The browser bundle. Asset URLs carry the configured base path so a subpath
 * deployment can serve the output directory from that prefix.
 */
export async function clientConfig(context: SiteContext): Promise<RsbuildConfig> {
  const base = commonConfig(context);
  const basePath = context.config.output.basePath;
  const assetPrefix = basePath === '/' ? '/' : `${basePath}/`;
  const plugins = await rsdoctorPlugins();
  return {
    ...base,
    source: {
      ...base.source,
      entry: { index: join(context.themeDir, 'entry.client.tsx') },
    },
    server: {
      // The build copies the project's public directory into the output itself.
      publicDir: false,
    },
    output: {
      target: 'web',
      assetPrefix,
      distPath: {
        root: join(context.siteDir, 'build', 'client'),
        js: 'assets',
        jsAsync: 'assets',
        css: 'assets',
        cssAsync: 'assets',
        font: 'assets',
        image: 'assets',
        svg: 'assets',
        media: 'assets',
        assets: 'assets',
        html: './',
      },
      manifest: { filename: 'asset-manifest.json' },
      cleanDistPath: true,
    },
    plugins: [...(base.plugins ?? []), pluginTailwindcss()],
    tools: {
      htmlPlugin: false,
      rspack: {
        module: { rules: [mdxRule(context.config)] },
        resolve: rspackResolve(context),
        plugins,
      },
    },
  };
}

/** The Node bundle that prerenders each page during a build. */
export async function serverConfig(context: SiteContext): Promise<RsbuildConfig> {
  const base = commonConfig(context);
  const plugins = await rsdoctorPlugins();
  return {
    ...base,
    source: {
      ...base.source,
      entry: { server: join(context.themeDir, 'entry.server.tsx') },
    },
    server: {
      publicDir: false,
    },
    output: {
      target: 'node',
      module: true,
      distPath: { root: join(context.siteDir, 'build', 'server') },
      filename: { js: '[name].js' },
      filenameHash: false,
      emitAssets: false,
      emitCss: false,
      cleanDistPath: true,
    },
    tools: {
      htmlPlugin: false,
      rspack: {
        module: { rules: [mdxRule(context.config)] },
        resolve: rspackResolve(context),
        plugins,
      },
    },
  };
}

/** The hot-reloading development server. */
export function devConfig(context: SiteContext, { port }: { port: number }): RsbuildConfig {
  const base = commonConfig(context);
  const themeScript = readFileSync(join(context.themeDir, 'lib', 'theme-script.txt'), 'utf8').trim();
  return {
    ...base,
    mode: 'development',
    // The dev command prints its own status lines; keep Rsbuild quiet.
    logLevel: 'silent',
    source: {
      ...base.source,
      entry: { index: join(context.themeDir, 'entry.client.tsx') },
    },
    html: {
      title: context.product.name || 'PowerDocs',
      tags: [{ tag: 'script', head: true, children: themeScript }],
    },
    dev: {
      watchFiles: {
        paths: contentDirectories(context.config, context.versions),
        type: 'restart',
      },
    },
    server: {
      base: context.config.output.basePath,
      port,
      open: false,
      printUrls: false,
      publicDir: context.publicDir ? [{ name: context.publicDir, watch: true }] : false,
    },
    plugins: [...(base.plugins ?? []), pluginTailwindcss()],
    tools: {
      rspack: {
        module: { rules: [mdxRule(context.config)] },
        resolve: rspackResolve(context),
      },
    },
  };
}

export async function createSiteRsbuild(context: SiteContext, target: 'web' | 'node'): Promise<RsbuildInstance> {
  const rsbuildConfig = target === 'web' ? await clientConfig(context) : await serverConfig(context);

  return createRsbuild({
    cwd: context.siteDir,
    callerName: 'powerdocs',
    rsbuildConfig,
  });
}
