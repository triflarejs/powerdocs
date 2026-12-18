import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import type { RsbuildPlugin } from '@rsbuild/core';
import type { Compiler } from '@rspack/core';

import type { LoadedConfig } from '../core/config.ts';
import { scanContent, type ContentPage } from '../core/content.ts';
import { buildNav, buildNeighbors, type NavNeighbors, type NavNode } from '../core/nav.ts';
import { buildSearchIndex, type SearchRecord } from '../core/search.ts';
import type { VersionInput } from '../core/versions.ts';

export const MANIFEST_ID = '@powerdocs/manifest';
export const PAGES_ID = '@powerdocs/pages';

export interface PowerdocsContentOptions {
  config: LoadedConfig;
  /** Resolved versions; defaults to the single current content directory. */
  versions?: VersionInput[];
  /** Directory that receives the generated manifest and page modules. */
  generatedDir: string;
  /** Write the dev search index here so the dev server can serve it. */
  searchIndexFile?: string;
}

interface VersionState {
  input: VersionInput;
  pages: ContentPage[];
  nav: NavNode[];
  neighbors: Map<string, NavNeighbors>;
}

export interface ContentState {
  versions: VersionState[];
}

export interface HrefNavNode {
  type: 'page';
  title: string;
  href: string;
  order: number | null;
}

interface HrefNavGroup {
  type: 'group';
  title: string;
  order: number | null;
  items: HrefNav[];
}

type HrefNav = HrefNavNode | HrefNavGroup;

function fallbackVersions(config: LoadedConfig): VersionInput[] {
  return [
    {
      id: 'current',
      number: '',
      label: '',
      released: null,
      current: true,
      prefix: '',
      contentDir: config.paths.content,
    },
  ];
}

function hrefFor(input: VersionInput, slug: string): string {
  if (input.current) return slug;
  return slug === '/' ? input.prefix : `${input.prefix}${slug}`;
}

function navWithHrefs(nodes: NavNode[], input: VersionInput): HrefNav[] {
  return nodes.map((node): HrefNav => {
    if (node.type === 'page') {
      return {
        type: 'page',
        title: node.title,
        href: hrefFor(input, node.slug),
        order: node.order,
      };
    }
    return {
      type: 'group',
      title: node.title,
      order: node.order,
      items: navWithHrefs(node.items, input),
    };
  });
}

async function readState(config: LoadedConfig, inputs: VersionInput[]): Promise<ContentState> {
  const versions = await Promise.all(
    inputs.map(async (input) => {
      const pages = await scanContent(input.contentDir);
      const nav = buildNav(pages, input.current ? config.site.nav : []);
      return {
        input,
        pages,
        nav,
        neighbors: buildNeighbors(nav),
      };
    }),
  );
  return { versions };
}

function manifestSource(state: ContentState): string {
  const pages = state.versions.flatMap((version) =>
    version.pages.map((page) => ({
      source: page.source,
      filePath: page.filePath,
      slug: page.slug,
      title: page.title,
      description: page.description,
      sidebarLabel: page.sidebarLabel,
      order: page.order,
      group: page.group,
      draft: page.draft,
      toc: page.toc,
      headings: page.headings,
      lineOffset: page.lineOffset,
      version: version.input.id,
      href: hrefFor(version.input, page.slug),
    })),
  );

  const versions = state.versions.map((version) => ({
    id: version.input.id,
    number: version.input.number,
    label: version.input.label,
    released: version.input.released,
    current: version.input.current,
    prefix: version.input.prefix,
  }));

  const nav = Object.fromEntries(
    state.versions.map((version) => [version.input.id, navWithHrefs(version.nav, version.input)]),
  );

  const neighbors: Record<
    string,
    {
      prev: { title: string; href: string } | null;
      next: { title: string; href: string } | null;
    }
  > = {};
  for (const version of state.versions) {
    for (const [slug, pair] of version.neighbors) {
      const href = hrefFor(version.input, slug);
      const convert = (entry: { title: string; slug: string } | null) =>
        entry ? { title: entry.title, href: hrefFor(version.input, entry.slug) } : null;
      neighbors[href] = { prev: convert(pair.prev), next: convert(pair.next) };
    }
  }

  return [
    `const manifest = ${JSON.stringify({ pages, versions, nav, neighbors })}`,
    'export default manifest',
    '',
  ].join('\n');
}

function pagesSource(state: ContentState): string {
  const pages = state.versions.flatMap((version) => version.pages);
  const imports = pages
    .map((page, index) => `import * as page${index} from ${JSON.stringify(page.filePath)}`)
    .join('\n');
  const entries = pages.map((page, index) => `  ${JSON.stringify(page.filePath)}: page${index},`).join('\n');

  return [imports, '', 'const modules = {', entries, '}', '', 'export default modules', ''].join('\n');
}

/**
 * Content is scanned in Node and handed to the app as two generated modules:
 * the manifest (pages, versions, nav, headings) and one module per page. Pages
 * from every selected version are compiled together so one build serves them.
 */
export async function writeContentFiles({
  config,
  versions,
  generatedDir,
  searchIndexFile,
}: Required<Pick<PowerdocsContentOptions, 'config' | 'generatedDir'>> &
  Pick<PowerdocsContentOptions, 'versions' | 'searchIndexFile'>): Promise<ContentState> {
  const inputs = versions ?? fallbackVersions(config);
  const state = await readState(config, inputs);

  await mkdir(generatedDir, { recursive: true });
  await writeIfChanged(join(generatedDir, 'manifest.js'), manifestSource(state));
  await writeIfChanged(join(generatedDir, 'pages.js'), pagesSource(state));

  if (searchIndexFile) {
    await writeIfChanged(searchIndexFile, `${JSON.stringify(searchIndex(state), null, 2)}\n`);
  }

  return state;
}

/**
 * The generated modules are inputs to the same compilation that regenerates
 * them. Rewriting unchanged files would update their mtime and make the dev
 * server rebuild forever, so compare first.
 */
async function writeIfChanged(path: string, contents: string): Promise<void> {
  try {
    if ((await readFile(path, 'utf8')) === contents) return;
  } catch {
    // The file does not exist yet.
  }
  await writeFile(path, contents, 'utf8');
}

export function searchIndex(state: ContentState): SearchRecord[] {
  return state.versions.flatMap((version) =>
    buildSearchIndex(version.pages, {
      version: version.input.id,
      href: (page) => hrefFor(version.input, page.slug),
    }),
  );
}

/**
 * Regenerates the generated modules before every compilation, so an edited
 * frontmatter title or a new page reaches both the manifest and the page map
 * while the dev server runs.
 */
export function powerdocsContent({
  config,
  versions,
  generatedDir,
  searchIndexFile,
}: PowerdocsContentOptions): RsbuildPlugin {
  const refresh = async (): Promise<void> => {
    await writeContentFiles({ config, versions, generatedDir, searchIndexFile });
  };

  return {
    name: 'powerdocs:content',
    setup(api) {
      api.modifyRspackConfig((rspackConfig) => {
        rspackConfig.plugins ??= [];
        rspackConfig.plugins.push({
          apply(compiler: Compiler) {
            compiler.hooks.beforeCompile.tapPromise('powerdocs:content', refresh);
            compiler.hooks.watchRun.tapPromise('powerdocs:content', refresh);
          },
        });
      });
    },
  };
}

/** Absolute paths the Rsbuild config aliases the virtual module ids to. */
export function contentPaths(generatedDir: string) {
  return {
    manifest: join(generatedDir, 'manifest.js'),
    pages: join(generatedDir, 'pages.js'),
  };
}

/** Directories that the dev server should watch for content changes. */
export function contentDirectories(config: LoadedConfig, versions?: VersionInput[]): string[] {
  return (versions ?? fallbackVersions(config)).map((version) => resolve(version.contentDir));
}
