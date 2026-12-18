export interface SiteConfig {
  url: string | null;
  nav: unknown[];
  editLink: string | null;
}

export interface RuntimeConfig {
  site: SiteConfig;
  output: { dir: string; basePath: string };
  theme: { mode: 'light' | 'dark' | 'system' };
  search: { enabled: boolean };
  markdown: { codeTheme: string };
}

// Replaced at build time through src/site/rsbuild.ts.
declare const __POWERDOCS__: RuntimeConfig;

export const runtime: RuntimeConfig = __POWERDOCS__;

/** The base path without a trailing slash, or an empty string for a root deploy. */
export const basePath = runtime.output.basePath === '/' ? '' : runtime.output.basePath;

/** Turns the splat route param into a content slug. */
export function slugFromParam(value: string | undefined): string {
  if (!value) return '/';
  const withoutEdges = value.replace(/^\/+|\/+$/g, '');
  return withoutEdges === '' ? '/' : `/${withoutEdges}`;
}

/** Turns a request path into a content slug. */
export function slugFromPath(pathname: string): string {
  let path = pathname;
  if (basePath !== '' && path.startsWith(basePath)) {
    path = path.slice(basePath.length);
  }
  try {
    path = decodeURIComponent(path);
  } catch {
    // A malformed escape is left as-is so it fails as a missing page.
  }
  let end = path.length;
  while (end > 0 && path[end - 1] === '/') end -= 1;
  const withoutTrailing = path.slice(0, end);
  return withoutTrailing === '' ? '/' : withoutTrailing;
}
