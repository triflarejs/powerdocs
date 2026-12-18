import type { LoadedConfig } from '../core/config.ts';
import { scanContent, type ContentPage } from '../core/content.ts';
import { CoreError } from '../core/error.ts';
import { buildNav, buildNeighbors, type NavNeighbors, type NavNode } from '../core/nav.ts';
import { currentDocsVersion, resolveVersions, type DocsVersion } from '../core/versions.ts';
import { materializeVersionSource } from './sources.ts';

export interface PreparedVersion {
  version: DocsVersion;
  contentDir: string;
  pages: ContentPage[];
  nav: NavNode[];
  neighbors: Map<string, NavNeighbors>;
}

export interface PreparedSite {
  versions: PreparedVersion[];
  current: PreparedVersion;
}

/**
 * Resolves the configured versions, extracts their content, and scans it.
 * `site.nav` only shapes the current version; archived versions use the folder
 * structure of their own tag so a config change cannot break old content.
 */
export async function prepareSiteVersions({
  projectRoot,
  config,
}: {
  projectRoot: string;
  config: LoadedConfig;
}): Promise<PreparedSite> {
  const versions = config.versions.enabled ? resolveVersions(projectRoot, config.versions) : [currentDocsVersion()];

  const prepared: PreparedVersion[] = [];
  for (const version of versions) {
    const contentDir = await materializeVersionSource({
      projectRoot,
      config,
      version,
    });
    const pages = await scanContent(contentDir);
    const nav = buildNav(pages, version.current ? config.site.nav : []);
    prepared.push({
      version,
      contentDir,
      pages,
      nav,
      neighbors: buildNeighbors(nav),
    });
  }

  const current = prepared.find((entry) => entry.version.current);
  if (!current) {
    throw new CoreError('no current version was resolved', { key: 'versions' });
  }

  return { versions: prepared, current };
}
