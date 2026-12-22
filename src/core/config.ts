import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { parse } from 'yaml';

import { CoreError } from './error.ts';

export type ThemeMode = 'light' | 'dark' | 'system';
export type BrokenLinksMode = 'error' | 'warn' | 'off';
export type VersionGranularity = 'major' | 'minor';

export type NavConfigEntry = string | { slug: string; title?: string } | { title: string; items: NavConfigEntry[] };

export interface VersionsConfig {
  enabled: boolean;
  granularity: VersionGranularity;
  include: string[];
  exclude: string[];
  limit: number;
  tagPattern: string;
  path: string;
  current: string | null;
}

export interface ProductColorsConfig {
  primary: string | null;
  secondary: string | null;
  tertiary: string | null;
}

export interface ProductConfig {
  name: string | null;
  version: string | null;
  tagline: string | null;
  author: string | null;
  homepage: string | null;
  colors: ProductColorsConfig;
}

export interface PowerdocsConfig {
  content: { dir: string };
  output: { dir: string; basePath: string };
  site: {
    url: string | null;
    nav: NavConfigEntry[];
    editLink: string | null;
  };
  product: ProductConfig;
  theme: { mode: ThemeMode };
  search: { enabled: boolean };
  markdown: { codeTheme: string };
  check: { brokenLinks: BrokenLinksMode };
  versions: VersionsConfig;
}

export interface LoadedConfig extends PowerdocsConfig {
  projectRoot: string;
  configPath: string | null;
  paths: { content: string; output: string };
}

export const DEFAULT_CONFIG: PowerdocsConfig = {
  content: { dir: 'docs' },
  output: { dir: 'dist', basePath: '/' },
  site: { url: null, nav: [], editLink: null },
  product: {
    name: null,
    version: null,
    tagline: null,
    author: null,
    homepage: null,
    colors: { primary: null, secondary: null, tertiary: null },
  },
  theme: { mode: 'system' },
  search: { enabled: true },
  markdown: { codeTheme: 'github-light' },
  check: { brokenLinks: 'error' },
  versions: {
    enabled: false,
    granularity: 'major',
    include: [],
    exclude: [],
    limit: 3,
    tagPattern: 'v{version}',
    path: '/v{version}',
    current: null,
  },
};

const CONFIG_FILENAME = 'powerdocs.yml';

// The one list of settings. schema.json is checked against it in the tests, so
// an editor cannot complete a key the loader rejects.
export const CONFIG_SECTIONS = {
  content: ['dir'],
  output: ['dir', 'basePath'],
  site: ['url', 'nav', 'editLink'],
  product: ['name', 'version', 'tagline', 'author', 'homepage', 'colors'],
  theme: ['mode'],
  search: ['enabled'],
  markdown: ['codeTheme'],
  check: ['brokenLinks'],
  versions: ['enabled', 'granularity', 'include', 'exclude', 'limit', 'tagPattern', 'path', 'current'],
} as const;

export const PRODUCT_COLOR_KEYS = ['primary', 'secondary', 'tertiary'] as const;
export const THEME_MODES: ThemeMode[] = ['light', 'dark', 'system'];
export const BROKEN_LINK_MODES: BrokenLinksMode[] = ['error', 'warn', 'off'];
export const VERSION_GRANULARITIES: VersionGranularity[] = ['major', 'minor'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fail(file: string, key: string | undefined, message: string): never {
  throw new CoreError(message, { file, key });
}

function assertKeys(value: Record<string, unknown>, allowed: string[], file: string, key: string) {
  for (const name of Object.keys(value)) {
    if (!allowed.includes(name)) {
      fail(file, key ? `${key}.${name}` : name, 'is not a recognized setting');
    }
  }
}

function section(raw: Record<string, unknown>, name: string, allowed: string[], file: string): Record<string, unknown> {
  const value = raw[name];
  if (value === undefined || value === null) return {};
  if (!isRecord(value)) fail(file, name, 'must be a map of settings');
  assertKeys(value, allowed, file, name);
  return value;
}

function stringSetting(sectionValue: Record<string, unknown>, name: string, file: string, key: string): string | null {
  const value = sectionValue[name];
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') {
    fail(file, `${key}.${name}`, 'must be a string');
  }
  const text = value.trim();
  if (text === '') fail(file, `${key}.${name}`, 'must not be empty');
  return text;
}

function booleanSetting(
  sectionValue: Record<string, unknown>,
  name: string,
  file: string,
  key: string,
  fallback: boolean,
): boolean {
  const value = sectionValue[name];
  if (value === undefined || value === null) return fallback;
  if (typeof value !== 'boolean') {
    fail(file, `${key}.${name}`, 'must be true or false');
  }
  return value;
}

function hexColor(sectionValue: Record<string, unknown>, name: string, file: string, key: string): string | null {
  const value = stringSetting(sectionValue, name, file, key);
  if (value === null) return null;
  if (!/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value)) {
    fail(file, `${key}.${name}`, 'must be a hex color such as "#28AAED"');
  }
  return value;
}

function stringList(sectionValue: Record<string, unknown>, name: string, file: string, key: string): string[] {
  const value = sectionValue[name];
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    fail(file, `${key}.${name}`, 'must be a list of strings');
  }
  return value.map((entry, index) => {
    if (typeof entry !== 'string' || entry.trim() === '') {
      fail(file, `${key}.${name}[${index}]`, 'must be a non-empty string');
    }
    return entry.trim();
  });
}

function integerSetting(
  sectionValue: Record<string, unknown>,
  name: string,
  file: string,
  key: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const value = sectionValue[name];
  if (value === undefined || value === null) return fallback;
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    fail(file, `${key}.${name}`, 'must be a whole number');
  }
  if (value < min || value > max) {
    fail(file, `${key}.${name}`, `must be between ${min} and ${max}`);
  }
  return value;
}

/** A template such as "/v{version}" or "v{version}". */
function versionTemplate(
  value: string,
  file: string,
  key: string,
  { mustStartWithSlash }: { mustStartWithSlash: boolean },
): string {
  if (!value.includes('{version}')) {
    fail(file, key, 'must contain "{version}"');
  }
  const unknown = value.replaceAll('{version}', '').match(/\{[^}]*\}/);
  if (unknown) {
    fail(file, key, `does not support the placeholder ${unknown[0]}`);
  }
  if (mustStartWithSlash && !value.startsWith('/')) {
    fail(file, key, 'must start with "/"');
  }
  const sample = value.replaceAll('{version}', '1');
  if (sample === '/' || sample.endsWith('/')) {
    fail(file, key, 'must produce a path below the root, without a trailing slash');
  }
  return value;
}

function stripTrailingSlashes(value: string): string {
  let end = value.length;
  while (end > 0 && value[end - 1] === '/') end -= 1;
  return value.slice(0, end);
}

function absoluteUrl(value: string, file: string, key: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    fail(file, key, 'must be an absolute URL');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    fail(file, key, 'must be an http or https URL');
  }
  return stripTrailingSlashes(value);
}

function normalizeBasePath(value: string, file: string): string {
  if (!value.startsWith('/')) fail(file, 'output.basePath', 'must start with "/"');
  const trimmed = stripTrailingSlashes(value);
  return trimmed === '' ? '/' : trimmed;
}

export function normalizeSlug(value: string): string {
  const trimmed = value.trim();
  if (trimmed === '' || trimmed === '/') return '/';
  const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  const cleaned = stripTrailingSlashes(withLeading);
  const segments = cleaned.slice(1).split('/');
  if (segments.some((seg) => seg === '' || seg === '.' || seg === '..' || !/^[A-Za-z0-9._~-]+$/.test(seg))) {
    throw new CoreError(`invalid slug: ${value}`);
  }
  return cleaned;
}

function navEntry(value: unknown, file: string, key: string): NavConfigEntry {
  if (typeof value === 'string') {
    const slug = normalizeSlug(value);
    if (slug === '/' && value.trim() !== '/') {
      fail(file, key, 'must be a page slug or a map with a title and items');
    }
    return slug;
  }
  if (!isRecord(value)) {
    fail(file, key, 'must be a page slug or a map with a title and items');
  }
  const hasSlug = Object.hasOwn(value, 'slug');
  const hasItems = Object.hasOwn(value, 'items');
  if (hasSlug === hasItems) {
    fail(file, key, 'must have exactly one of slug or items');
  }
  if (hasItems) {
    assertKeys(value, ['title', 'items'], file, key);
    const title = stringSetting(value, 'title', file, key);
    if (title === null) fail(file, `${key}.title`, 'is required for a group');
    if (!Array.isArray(value.items) || value.items.length === 0) {
      fail(file, `${key}.items`, 'must be a non-empty list');
    }
    return {
      title,
      items: value.items.map((item, index) => navEntry(item, file, `${key}.items[${index}]`)),
    };
  }
  assertKeys(value, ['slug', 'title'], file, key);
  const slug = stringSetting(value, 'slug', file, key);
  if (slug === null) fail(file, `${key}.slug`, 'is required');
  const title = stringSetting(value, 'title', file, key);
  return title === null ? { slug: normalizeSlug(slug) } : { slug: normalizeSlug(slug), title };
}

function navList(value: unknown, file: string): NavConfigEntry[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) fail(file, 'site.nav', 'must be a list');
  return value.map((entry, index) => navEntry(entry, file, `site.nav[${index}]`));
}

/**
 * Validates a powerdocs.yml source and merges it over the defaults. Every
 * provided setting is checked at the level it lives, so an unknown key is an
 * error rather than a silently ignored typo.
 */
export function parseConfig(source: string, { file = CONFIG_FILENAME }: { file?: string } = {}): PowerdocsConfig {
  let raw: unknown;
  try {
    raw = parse(source);
  } catch (error) {
    throw new CoreError('could not be parsed as YAML', {
      file,
      cause: error,
    });
  }
  if (raw === null || raw === undefined) return structuredClone(DEFAULT_CONFIG);
  if (!isRecord(raw)) fail(file, undefined, 'must be a map of settings');

  assertKeys(raw, ['$schema', ...Object.keys(CONFIG_SECTIONS)], file, '');

  const content = section(raw, 'content', [...CONFIG_SECTIONS.content], file);
  const output = section(raw, 'output', [...CONFIG_SECTIONS.output], file);
  const site = section(raw, 'site', [...CONFIG_SECTIONS.site], file);
  const product = section(raw, 'product', [...CONFIG_SECTIONS.product], file);
  const productColorsValue = product.colors;
  let productColors: Record<string, unknown> = {};
  if (productColorsValue !== undefined && productColorsValue !== null) {
    if (!isRecord(productColorsValue)) fail(file, 'product.colors', 'must be a map of settings');
    assertKeys(productColorsValue, [...PRODUCT_COLOR_KEYS], file, 'product.colors');
    productColors = productColorsValue;
  }
  const theme = section(raw, 'theme', [...CONFIG_SECTIONS.theme], file);
  const search = section(raw, 'search', [...CONFIG_SECTIONS.search], file);
  const markdown = section(raw, 'markdown', [...CONFIG_SECTIONS.markdown], file);
  const check = section(raw, 'check', [...CONFIG_SECTIONS.check], file);
  const versions = section(raw, 'versions', [...CONFIG_SECTIONS.versions], file);

  const contentDir = stringSetting(content, 'dir', file, 'content') ?? DEFAULT_CONFIG.content.dir;
  const outputDir = stringSetting(output, 'dir', file, 'output') ?? DEFAULT_CONFIG.output.dir;
  const basePathValue = stringSetting(output, 'basePath', file, 'output') ?? DEFAULT_CONFIG.output.basePath;
  const siteUrlValue = stringSetting(site, 'url', file, 'site');
  const editLink = stringSetting(site, 'editLink', file, 'site');
  const productName = stringSetting(product, 'name', file, 'product');
  const productVersion = stringSetting(product, 'version', file, 'product');
  const productTagline = stringSetting(product, 'tagline', file, 'product');
  const productAuthor = stringSetting(product, 'author', file, 'product');
  const productHomepageValue = stringSetting(product, 'homepage', file, 'product');
  const mode = stringSetting(theme, 'mode', file, 'theme') ?? DEFAULT_CONFIG.theme.mode;
  if (!THEME_MODES.includes(mode as ThemeMode)) {
    fail(file, 'theme.mode', `must be one of ${THEME_MODES.join(', ')}`);
  }
  const codeTheme = stringSetting(markdown, 'codeTheme', file, 'markdown') ?? DEFAULT_CONFIG.markdown.codeTheme;
  const brokenLinks = stringSetting(check, 'brokenLinks', file, 'check') ?? DEFAULT_CONFIG.check.brokenLinks;
  const granularity = stringSetting(versions, 'granularity', file, 'versions') ?? DEFAULT_CONFIG.versions.granularity;
  if (!VERSION_GRANULARITIES.includes(granularity as VersionGranularity)) {
    fail(file, 'versions.granularity', `must be one of ${VERSION_GRANULARITIES.join(', ')}`);
  }
  const tagPattern = versionTemplate(
    stringSetting(versions, 'tagPattern', file, 'versions') ?? DEFAULT_CONFIG.versions.tagPattern,
    file,
    'versions.tagPattern',
    { mustStartWithSlash: false },
  );
  const versionPath = versionTemplate(
    stringSetting(versions, 'path', file, 'versions') ?? DEFAULT_CONFIG.versions.path,
    file,
    'versions.path',
    { mustStartWithSlash: true },
  );
  if (!BROKEN_LINK_MODES.includes(brokenLinks as BrokenLinksMode)) {
    fail(file, 'check.brokenLinks', `must be one of ${BROKEN_LINK_MODES.join(', ')}`);
  }

  return {
    content: { dir: contentDir },
    output: {
      dir: outputDir,
      basePath: normalizeBasePath(basePathValue, file),
    },
    site: {
      url: siteUrlValue === null ? null : absoluteUrl(siteUrlValue, file, 'site.url'),
      nav: navList(site.nav, file),
      editLink,
    },
    product: {
      name: productName,
      version: productVersion,
      tagline: productTagline,
      author: productAuthor,
      homepage: productHomepageValue === null ? null : absoluteUrl(productHomepageValue, file, 'product.homepage'),
      colors: {
        primary: hexColor(productColors, 'primary', file, 'product.colors'),
        secondary: hexColor(productColors, 'secondary', file, 'product.colors'),
        tertiary: hexColor(productColors, 'tertiary', file, 'product.colors'),
      },
    },
    theme: { mode: mode as ThemeMode },
    search: {
      enabled: booleanSetting(search, 'enabled', file, 'search', true),
    },
    markdown: { codeTheme },
    check: { brokenLinks: brokenLinks as BrokenLinksMode },
    versions: {
      enabled: booleanSetting(versions, 'enabled', file, 'versions', false),
      granularity: granularity as VersionGranularity,
      include: stringList(versions, 'include', file, 'versions'),
      exclude: stringList(versions, 'exclude', file, 'versions'),
      limit: integerSetting(versions, 'limit', file, 'versions', 3, 1, 20),
      tagPattern,
      path: versionPath,
      current: stringSetting(versions, 'current', file, 'versions'),
    },
  };
}

/**
 * A project without powerdocs.yml runs on the defaults. There are no
 * environment variables: the file is the configuration.
 */
export function loadConfig(projectRoot = process.cwd(), filename = CONFIG_FILENAME): LoadedConfig {
  const configPath = resolve(projectRoot, filename);
  const exists = existsSync(configPath);
  const config = exists
    ? parseConfig(readFileSync(configPath, 'utf8'), {
        file: configPath,
      })
    : structuredClone(DEFAULT_CONFIG);

  return {
    ...config,
    projectRoot: resolve(projectRoot),
    configPath: exists ? configPath : null,
    paths: {
      content: resolve(projectRoot, config.content.dir),
      output: resolve(projectRoot, config.output.dir),
    },
  };
}
