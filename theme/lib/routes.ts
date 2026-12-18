import { currentVersion, pageBySlug, type Manifest, type ManifestPage } from './content';
import { slugFromPath } from './powerdocs';

export interface ResolvedRoute {
  /** The page for the current URL, or null when it should render the 404. */
  page: ManifestPage | null;
  archived: boolean;
}

/**
 * Maps a URL to the page the manifest describes. The longest archived prefix
 * wins in case a path template nests prefixes. Shared by the server prerender
 * and the hydrated app so both render the same document.
 */
export function resolveRoute(manifest: Manifest, pathname: string): ResolvedRoute {
  const path = slugFromPath(pathname);
  const current = currentVersion(manifest);
  const archived = manifest.versions
    .filter((version) => !version.current && (path === version.prefix || path.startsWith(`${version.prefix}/`)))
    .sort((a, b) => b.prefix.length - a.prefix.length)[0];
  const slug = archived ? path.slice(archived.prefix.length) || '/' : path;
  const page = pageBySlug(manifest, slug, archived?.id ?? current.id);
  return { page: page && !page.draft ? page : null, archived: Boolean(archived) };
}
