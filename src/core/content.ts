import { readFile, readdir } from 'node:fs/promises';
import { basename, extname, join, relative, sep } from 'node:path';

import { parse as parseYaml } from 'yaml';

import { normalizeSlug } from './config.ts';
import { CoreError } from './error.ts';
import { extractHeadings, parseDoc, collapse, type DocFormat, type TocEntry } from './markdown.ts';

export interface Frontmatter {
  title?: string;
  description?: string;
  sidebar_label?: string;
  order?: number;
  group?: string;
  slug?: string;
  draft?: boolean;
  toc?: boolean;
}

export interface ContentPage {
  /** Path inside the content directory, with forward slashes. */
  source: string;
  filePath: string;
  format: DocFormat;
  slug: string;
  title: string;
  description: string | null;
  sidebarLabel: string;
  order: number | null;
  group: string | null;
  draft: boolean;
  toc: boolean;
  frontmatter: Frontmatter;
  headings: TocEntry[];
  body: string;
  /** Lines the frontmatter block occupies, used to report file line numbers. */
  lineOffset: number;
}

const FRONTMATTER_KEYS = ['title', 'description', 'sidebar_label', 'order', 'group', 'slug', 'draft', 'toc'];

const ORDER_PREFIX = /^(\d+)[-_. ]+/;
const PREFIX = /^\d+[-_. ]+/;

function fail(file: string, message: string): never {
  throw new CoreError(message, { file });
}

function stringField(data: Record<string, unknown>, key: string, file: string): string | undefined {
  const value = data[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string' || value.trim() === '') {
    fail(file, `frontmatter.${key} must be a non-empty string`);
  }
  return value.trim();
}

function booleanField(data: Record<string, unknown>, key: string, file: string): boolean | undefined {
  const value = data[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'boolean') {
    fail(file, `frontmatter.${key} must be true or false`);
  }
  return value;
}

function readFrontmatter(source: string, file: string): { data: Frontmatter; body: string; lineOffset: number } {
  const clean = source.startsWith('\uFEFF') ? source.slice(1) : source;
  const lines = clean.split(/\r?\n/);

  if (lines[0]?.trim() !== '---') {
    return { data: {}, body: clean, lineOffset: 0 };
  }

  let end = -1;
  for (let index = 1; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (line === '---' || line === '...') {
      end = index;
      break;
    }
  }
  if (end === -1) fail(file, 'frontmatter block is not closed');

  let parsed: unknown;
  try {
    parsed = parseYaml(lines.slice(1, end).join('\n'));
  } catch (error) {
    throw new CoreError('frontmatter is not valid YAML', {
      file,
      cause: error,
    });
  }
  if (parsed === null || parsed === undefined) {
    parsed = {};
  }
  if (typeof parsed !== 'object' || Array.isArray(parsed)) {
    fail(file, 'frontmatter must be a map');
  }

  const raw = parsed as Record<string, unknown>;
  for (const key of Object.keys(raw)) {
    if (!FRONTMATTER_KEYS.includes(key)) {
      fail(file, `frontmatter.${key} is not a recognized setting`);
    }
  }

  const order = raw.order;
  if (order !== undefined && order !== null && (typeof order !== 'number' || !Number.isFinite(order))) {
    fail(file, 'frontmatter.order must be a number');
  }

  return {
    data: {
      title: stringField(raw, 'title', file),
      description: stringField(raw, 'description', file),
      sidebar_label: stringField(raw, 'sidebar_label', file),
      order: typeof order === 'number' ? order : undefined,
      group: stringField(raw, 'group', file),
      slug: stringField(raw, 'slug', file),
      draft: booleanField(raw, 'draft', file),
      toc: booleanField(raw, 'toc', file),
    },
    body: lines.slice(end + 1).join('\n'),
    lineOffset: end + 1,
  };
}

function titleFromFilename(source: string): string {
  const name = basename(source, extname(source)).replace(PREFIX, '');
  const text = name.replace(/[-_]+/g, ' ').trim();
  return text === '' ? 'Untitled' : text.charAt(0).toUpperCase() + text.slice(1);
}

function slugFromSource(source: string): string {
  const parts = source.split('/');
  const name = parts.pop() ?? 'index';
  const withoutExtension = name.slice(0, -extname(name).length) || name;
  const stem = withoutExtension.replace(PREFIX, '');
  const segments = parts.map((part) => part.replace(PREFIX, '')).filter(Boolean);
  if (stem !== '' && stem !== 'index') segments.push(stem);
  return normalizeSlug(`/${segments.join('/')}`);
}

function orderFromFilename(source: string): number | null {
  const match = ORDER_PREFIX.exec(basename(source));
  return match ? Number(match[1]) : null;
}

async function listMarkdownFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listMarkdownFiles(full)));
    } else if (entry.isFile()) {
      const format = extname(entry.name).toLowerCase();
      if (format === '.md' || format === '.mdx') files.push(full);
    }
  }
  return files;
}

async function readPage(filePath: string, contentDir: string): Promise<ContentPage> {
  const source = relative(contentDir, filePath).split(sep).join('/');
  const file = filePath;
  const format: DocFormat = filePath.toLowerCase().endsWith('.mdx') ? 'mdx' : 'md';

  let contents: string;
  try {
    contents = await readFile(filePath, 'utf8');
  } catch (error) {
    throw new CoreError('could not be read', { file, cause: error });
  }

  const { data, body, lineOffset } = readFrontmatter(contents, file);

  let headings: TocEntry[];
  try {
    headings = extractHeadings(parseDoc(body, format));
  } catch (error) {
    if (error instanceof CoreError) throw error;
    throw new CoreError('could not be parsed as markdown', {
      file,
      cause: error,
    });
  }

  const headingTitle = collapse(headings.find((heading) => heading.depth === 1)?.text ?? '');
  const title = data.title ?? (headingTitle || titleFromFilename(source));

  return {
    source,
    filePath,
    format,
    slug: data.slug === undefined ? slugFromSource(source) : normalizeSlug(data.slug),
    title,
    description: data.description ?? null,
    sidebarLabel: data.sidebar_label ?? title,
    order: data.order ?? orderFromFilename(source),
    group: data.group ?? null,
    draft: data.draft ?? false,
    toc: data.toc ?? true,
    frontmatter: data,
    headings,
    body,
    lineOffset,
  };
}

/** Scans a content directory and fails on a duplicate slug. */
export async function scanContent(contentDir: string): Promise<ContentPage[]> {
  let files: string[];
  try {
    files = await listMarkdownFiles(contentDir);
  } catch (error) {
    const missing = error instanceof Error && 'code' in error && (error as NodeJS.ErrnoException).code === 'ENOENT';
    throw new CoreError(missing ? 'content directory does not exist' : 'content directory could not be read', {
      file: contentDir,
      cause: error,
    });
  }

  const pages = await Promise.all(files.map((file) => readPage(file, contentDir)));
  const bySlug = new Map<string, ContentPage>();
  for (const page of pages) {
    const existing = bySlug.get(page.slug);
    if (existing) {
      throw new CoreError(`duplicate slug "${page.slug}" already used by ${existing.source}`, { file: page.filePath });
    }
    bySlug.set(page.slug, page);
  }

  return pages.sort((a, b) => a.slug.localeCompare(b.slug));
}

export function pageMap(pages: ContentPage[]): Map<string, ContentPage> {
  return new Map(pages.map((page) => [page.slug, page]));
}
