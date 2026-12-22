import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { Branding } from '@triflarejs/libconsole';
import { getProductSection, getProductValue } from '@triflarejs/libproduct';
import type { ProductManifest } from '@triflarejs/libproduct';
import { loadOwnProductManifest } from '@triflarejs/libproduct/node';

import type { ProductConfig } from './core/config.ts';

// The package root, which holds product.yaml, theme, schema.json and package.json
// in a published install and in this checkout.
export const PACKAGE_ROOT = resolve(import.meta.dirname, '..');

export interface ProductColors {
  primary: string;
  secondary: string;
  tertiary: string;
}

export type ProductDefaults = {
  configFilename: string;
  contentDirectory: string;
  outputDirectory: string;
  devPort: number;
};

export interface SiteProduct {
  name: string;
  version: string;
  tagline: string;
  author?: string;
  homepage?: string;
  colors: ProductColors;
}

/** Merge the product settings from powerdocs.yml over the packaged defaults. */
export function resolveSiteProduct(base: SiteProduct, details: ProductConfig): SiteProduct {
  const author = details.author ?? base.author;
  const homepage = details.homepage ?? base.homepage;
  return {
    name: details.name ?? base.name,
    version: details.version ?? base.version,
    tagline: details.tagline ?? base.tagline,
    ...(author !== undefined && { author }),
    ...(homepage !== undefined && { homepage }),
    colors: {
      primary: details.colors.primary ?? base.colors.primary,
      secondary: details.colors.secondary ?? base.colors.secondary,
      tertiary: details.colors.tertiary ?? base.colors.tertiary,
    },
  };
}

export interface PowerdocsProduct {
  manifest: ProductManifest;
  name: string;
  command: string;
  version: string;
  tagline: string;
  defaults: ProductDefaults;
  colors: ProductColors;
  branding: Branding;
  site: SiteProduct;
}

interface PackageManifest {
  name?: unknown;
  version?: unknown;
}

const FALLBACK_TAGLINE = 'Generate documentation websites with Markdown.';

const FALLBACK_COLORS: ProductColors = {
  primary: '#756CFF',
  secondary: '#4F46E5',
  tertiary: '#2920BF',
};

const DEFAULT_DEFAULTS: ProductDefaults = {
  configFilename: 'powerdocs.yml',
  contentDirectory: 'docs',
  outputDirectory: 'dist',
  devPort: 4321,
};

function readPackageManifest(): { name: string; version: string } {
  const path = fileURLToPath(new URL('../package.json', import.meta.url));
  const raw = JSON.parse(readFileSync(path, 'utf8')) as PackageManifest;
  return {
    name: typeof raw.name === 'string' && raw.name.trim() !== '' ? raw.name : '@triflarejs/powerdocs',
    version: typeof raw.version === 'string' && raw.version.trim() !== '' ? raw.version : '0.0.0',
  };
}

function color(value: unknown, fallback: string): string {
  const text = typeof value === 'string' ? value.trim() : '';
  return /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(text) ? text : fallback;
}

function productColors(manifest: ProductManifest): ProductColors {
  return {
    primary: color(manifest.theme.accent, FALLBACK_COLORS.primary),
    secondary: color(manifest.theme.accentSecondary, FALLBACK_COLORS.secondary),
    tertiary: color(
      getProductValue(manifest, 'branding.colors.tertiary', FALLBACK_COLORS.tertiary),
      FALLBACK_COLORS.tertiary,
    ),
  };
}

function buildBranding(
  manifest: ProductManifest,
  pkg: { name: string; version: string },
  colors: ProductColors,
): Branding {
  return {
    name: manifest.name,
    binary: manifest.command ?? 'powerdocs',
    version: pkg.version,
    tagline: manifest.tagline ?? FALLBACK_TAGLINE,
    colors: {
      primary: colors.primary,
      secondary: colors.secondary,
    },
  };
}

function buildSiteProduct(manifest: ProductManifest, version: string, colors: ProductColors): SiteProduct {
  return {
    name: manifest.name,
    version,
    tagline: manifest.tagline ?? FALLBACK_TAGLINE,
    ...(manifest.author !== undefined && { author: manifest.author }),
    ...(manifest.homepage !== undefined && { homepage: manifest.homepage }),
    colors,
  };
}

/** Load the manifest that ships with PowerDocs and derive its CLI and site views. */
export async function loadPowerdocsProduct(): Promise<PowerdocsProduct> {
  const { manifest } = await loadOwnProductManifest(import.meta.url);
  const pkg = readPackageManifest();
  const colors = productColors(manifest);
  const tagline = manifest.tagline ?? FALLBACK_TAGLINE;
  const command = manifest.command ?? manifest.name.toLowerCase().replace(/\s+/g, '-');
  return {
    manifest,
    name: manifest.name,
    command,
    version: pkg.version,
    tagline,
    defaults: getProductSection(manifest, 'defaults', DEFAULT_DEFAULTS),
    colors,
    branding: buildBranding(manifest, pkg, colors),
    site: buildSiteProduct(manifest, pkg.version, colors),
  };
}
