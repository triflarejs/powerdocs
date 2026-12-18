import { existsSync } from 'node:fs';
import { cp, mkdir, readdir, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import type { LoadedConfig } from '../core/config.ts';
import type { VersionInput } from '../core/versions.ts';
import { PACKAGE_ROOT } from '../product.ts';

export const SITE_PATH = '.powerdocs/site';
export const NOT_FOUND_PATH = '/__404';

export interface MaterializeOptions {
  projectRoot: string;
  config: LoadedConfig;
  /** Retained for callers that prepared a route list; Rsbuild renders on demand. */
  prerender?: string[];
  versions?: VersionInput[];
  packageRoot?: string;
}

export interface MaterializedSite {
  siteDir: string;
  themeDir: string;
  generatedDir: string;
  publicDir: string | null;
}

async function hasEntries(dir: string): Promise<boolean> {
  try {
    return (await readdir(dir)).length > 0;
  } catch {
    return false;
  }
}

/**
 * Builds a self-contained app inside the project: the packaged theme, the
 * project's overrides on top, the generated content modules, and a copy of the
 * public directory. The Rsbuild bundles run from this directory so a consumer's
 * content is compiled with its own installed toolchain.
 */
export async function materializeSite({
  projectRoot,
  prerender: _prerender,
  versions: _versions,
  packageRoot = PACKAGE_ROOT,
}: MaterializeOptions): Promise<MaterializedSite> {
  const siteDir = resolve(projectRoot, SITE_PATH);
  const themeDir = join(siteDir, 'theme');
  const generatedDir = join(siteDir, 'generated');
  const publicSource = resolve(projectRoot, 'public');
  const publicDir = existsSync(publicSource) ? join(siteDir, 'public') : null;

  await rm(siteDir, { recursive: true, force: true });
  await mkdir(siteDir, { recursive: true });

  await cp(join(packageRoot, 'theme'), themeDir, { recursive: true });

  // A project can replace theme files by mirroring their paths under
  // powerdocs/theme. Everything else comes from the packaged theme.
  const overrides = resolve(projectRoot, 'powerdocs', 'theme');
  if (await hasEntries(overrides)) {
    await cp(overrides, themeDir, { recursive: true, force: true });
  }

  if (publicDir) {
    await cp(publicSource, publicDir, { recursive: true });
  }

  await mkdir(generatedDir, { recursive: true });

  return { siteDir, themeDir, generatedDir, publicDir };
}
