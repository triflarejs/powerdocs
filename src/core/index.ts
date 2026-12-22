export {
  DEFAULT_CONFIG,
  loadConfig,
  normalizeSlug,
  parseConfig,
  type BrokenLinksMode,
  type LoadedConfig,
  type NavConfigEntry,
  type PowerdocsConfig,
  type ProductColorsConfig,
  type ProductConfig,
  type ThemeMode,
  type VersionGranularity,
  type VersionsConfig,
} from './config.ts';
export { pageMap, scanContent, type ContentPage, type Frontmatter } from './content.ts';
export { CoreError, describe } from './error.ts';
export { buildNeighbors, buildNav, flattenNav, type NavNeighbors, type NavNode } from './nav.ts';
export { findBrokenLinks, type BrokenLink } from './links.ts';
export { buildSitemap } from './sitemap.ts';
export {
  manifestVersion,
  resolveVersions,
  versionHref,
  type DocsVersion,
  type ManifestVersion,
  type VersionInput,
} from './versions.ts';
export { buildSearchIndex, type SearchRecord } from './search.ts';
export {
  collapse,
  extractHeadings,
  extractLinks,
  parseDoc,
  plainText,
  type DocFormat,
  type MarkdownLink,
  type TocEntry,
} from './markdown.ts';
