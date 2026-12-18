import { spawnSync } from 'node:child_process';

import semver from 'semver';

import type { VersionsConfig } from './config.ts';
import { CoreError } from './error.ts';

/** A docs version served by the site. */
export interface DocsVersion {
  /** Manifest key: "current" for the version at the root, otherwise the prefix without its slash. */
  id: string;
  /** Grouped semantic number, e.g. "1" or "1.4". */
  number: string;
  /** Display label, e.g. "1.x" or "1.4.x". */
  label: string;
  /** Tag the content was read from. Empty for the unversioned site. */
  tag: string;
  /** Committer date of the tag as an ISO string, when known. */
  released: string | null;
  current: boolean;
  /** URL prefix for archived versions; empty for the current version. */
  prefix: string;
}

/** The subset of a DocsVersion the generated site needs. */
export interface ManifestVersion {
  id: string;
  number: string;
  label: string;
  released: string | null;
  current: boolean;
  prefix: string;
}

/** A version plus the directory its pages were scanned from. */
export interface VersionInput extends ManifestVersion {
  contentDir: string;
}

interface TagInfo {
  tag: string;
  version: semver.SemVer;
}

interface Group {
  key: string;
  number: string;
  label: string;
  info: TagInfo;
  tags: string[];
  prefix: string;
  id: string;
}

interface GitResult {
  status: number | null;
  stdout: string;
  stderr: string;
  error: Error | undefined;
}

function assertSafeGitRef(ref: string, key = 'versions'): string {
  if (ref.startsWith('-') || /[\0\n\r\\]/.test(ref)) {
    throw new CoreError(`unsafe git ref: ${ref}`, { key });
  }
  return ref;
}

function runGit(projectRoot: string, args: string[]): GitResult {
  const result = spawnSync('git', ['-C', projectRoot, ...args], {
    encoding: 'utf8',
  });
  return {
    status: result.status,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
    error: result.error ?? undefined,
  };
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function tagMatcher(pattern: string): RegExp {
  const [before, after] = pattern.split('{version}');
  return new RegExp(`^${escapeRegExp(before)}(?<version>.+?)${escapeRegExp(after ?? '')}$`);
}

function groupNumber(version: semver.SemVer, granularity: string): string {
  return granularity === 'minor' ? `${version.major}.${version.minor}` : `${version.major}`;
}

function matchesEntry(entry: string, version: semver.SemVer, extra: string[]): boolean {
  const values = [
    version.raw,
    version.version,
    `${version.major}`,
    `${version.major}.${version.minor}`,
    `${version.major}.x`,
    `${version.major}.${version.minor}.x`,
    ...extra,
  ];
  return values.includes(entry);
}

function readTagDate(projectRoot: string, tag: string): string | null {
  const safeTag = assertSafeGitRef(tag, 'versions.tagPattern');
  const result = runGit(projectRoot, ['log', '-1', '--format=%cI', '--end-of-options', safeTag]);
  if (result.status !== 0 || result.error) return null;
  const date = result.stdout.trim();
  return date === '' ? null : date;
}

/**
 * Reads git tags in `projectRoot` and groups them into docs versions.
 * The newest selected version is current unless `current` pins another one.
 */
export function resolveVersions(projectRoot: string, config: VersionsConfig): DocsVersion[] {
  const listed = runGit(projectRoot, ['tag', '--list']);
  if (listed.error) {
    throw new CoreError('version discovery requires git on PATH', {
      key: 'versions',
      cause: listed.error,
    });
  }
  if (listed.status !== 0) {
    throw new CoreError(
      'version discovery needs a git repository; run PowerDocs inside one or set versions.enabled to false',
      { file: projectRoot, key: 'versions' },
    );
  }

  const tags = listed.stdout
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  if (tags.length === 0) {
    throw new CoreError('no git tags found; tag a release or set versions.enabled to false', {
      file: projectRoot,
      key: 'versions',
    });
  }

  const matcher = tagMatcher(config.tagPattern);
  const infos: TagInfo[] = [];
  for (const tag of tags) {
    const match = matcher.exec(tag);
    const raw = match?.groups?.version;
    if (!raw) continue;
    const version = semver.parse(raw);
    if (!version) continue;
    infos.push({ tag, version });
  }
  if (infos.length === 0) {
    throw new CoreError(`no git tags match versions.tagPattern "${config.tagPattern}"`, { key: 'versions' });
  }

  infos.sort((a, b) => semver.rcompare(a.version, b.version));

  const explicitlyIncluded = (info: TagInfo): boolean =>
    config.include.some((entry) => entry === info.tag || entry === info.version.version);

  const groups = new Map<string, Group>();
  for (const info of infos) {
    if (info.version.prerelease.length > 0 && !explicitlyIncluded(info)) {
      continue;
    }
    const number = groupNumber(info.version, config.granularity);
    const existing = groups.get(number);
    if (existing) {
      existing.tags.push(info.tag);
      continue;
    }
    const prefix = config.path.replaceAll('{version}', number);
    groups.set(number, {
      key: number,
      number,
      label: `${number}.x`,
      info,
      tags: [info.tag],
      prefix,
      id: prefix.replace(/^\/+/, ''),
    });
  }

  const groupMatches = (group: Group, entry: string): boolean =>
    matchesEntry(entry, group.info.version, [...group.tags, group.number, group.label, group.prefix, group.id]);

  let selected = [...groups.values()];
  if (config.include.length > 0) {
    selected = selected.filter((group) => config.include.some((entry) => groupMatches(group, entry)));
    if (selected.length === 0) {
      throw new CoreError('versions.include does not match any git tag', {
        key: 'versions.include',
      });
    }
  }
  if (config.exclude.length > 0) {
    selected = selected.filter((group) => !config.exclude.some((entry) => groupMatches(group, entry)));
    if (selected.length === 0) {
      throw new CoreError('versions.exclude removed every version', {
        key: 'versions.exclude',
      });
    }
  }

  if (selected.length === 0) {
    throw new CoreError('no stable versions were selected; include a prerelease by tag or tag a stable release', {
      key: 'versions',
    });
  }

  selected = selected.slice(0, config.limit);

  let currentKey = selected[0].key;
  if (config.current !== null) {
    const pinned = selected.find((group) => groupMatches(group, config.current as string));
    if (!pinned) {
      throw new CoreError(`versions.current "${config.current}" does not match a selected version`, {
        key: 'versions.current',
      });
    }
    currentKey = pinned.key;
  }

  const prefixes = new Set<string>();
  for (const group of selected) {
    if (group.key === currentKey) continue;
    if (prefixes.has(group.prefix)) {
      throw new CoreError(`versions.path produces the same prefix "${group.prefix}" for more than one version`, {
        key: 'versions.path',
      });
    }
    prefixes.add(group.prefix);
  }

  return selected.map((group) => {
    const current = group.key === currentKey;
    return {
      id: current ? 'current' : group.id,
      number: group.number,
      label: group.label,
      tag: group.info.tag,
      released: readTagDate(projectRoot, group.info.tag),
      current,
      prefix: current ? '' : group.prefix,
    };
  });
}

export function manifestVersion(version: DocsVersion): ManifestVersion {
  return {
    id: version.id,
    number: version.number,
    label: version.label,
    released: version.released,
    current: version.current,
    prefix: version.prefix,
  };
}

/** The placeholder version used when `versions.enabled` is false. */
export function currentDocsVersion(): DocsVersion {
  return {
    id: 'current',
    number: '',
    label: '',
    tag: '',
    released: null,
    current: true,
    prefix: '',
  };
}

/** Absolute app path for a version-local slug. */
export function versionHref(version: DocsVersion, slug: string): string {
  if (version.current) return slug;
  return slug === '/' ? version.prefix : `${version.prefix}${slug}`;
}
