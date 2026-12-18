export interface TocEntry {
  depth: number;
  id: string;
  text: string;
}

export type NavNode =
  | { type: 'page'; title: string; href: string; order: number | null }
  | {
      type: 'group';
      title: string;
      order: number | null;
      items: NavNode[];
    };

export interface ManifestPage {
  source: string;
  filePath: string;
  slug: string;
  title: string;
  description: string | null;
  sidebarLabel: string;
  order: number | null;
  group: string | null;
  draft: boolean;
  toc: boolean;
  headings: TocEntry[];
  /** Version id this page belongs to. */
  version: string;
  /** App path to the page, including its version prefix. */
  href: string;
}

export interface ManifestVersion {
  id: string;
  number: string;
  label: string;
  released: string | null;
  current: boolean;
  prefix: string;
}

export interface Manifest {
  pages: ManifestPage[];
  versions: ManifestVersion[];
  nav: Record<string, NavNode[]>;
  neighbors: Record<
    string,
    {
      prev: { title: string; href: string } | null;
      next: { title: string; href: string } | null;
    }
  >;
}

export interface Crumb {
  title: string;
  href: string | null;
}

export function currentVersion(manifest: Manifest): ManifestVersion {
  return (
    manifest.versions.find((version) => version.current) ??
    manifest.versions[0] ?? {
      id: 'current',
      number: '',
      label: '',
      released: null,
      current: true,
      prefix: '',
    }
  );
}

export function versionById(manifest: Manifest, id: string): ManifestVersion | undefined {
  return manifest.versions.find((version) => version.id === id);
}

export function pageBySlug(
  manifest: Manifest,
  slug: string,
  version: string = currentVersion(manifest).id,
): ManifestPage | undefined {
  return manifest.pages.find((page) => page.version === version && page.slug === slug);
}

function firstPageHref(nodes: NavNode[]): string | null {
  for (const node of nodes) {
    if (node.type === 'page') return node.href;
    const nested = firstPageHref(node.items);
    if (nested) return nested;
  }
  return null;
}

/** A stable landing page for a version, used when the requested page is gone. */
export function versionHomeHref(manifest: Manifest, version: ManifestVersion): string {
  const root = pageBySlug(manifest, '/', version.id);
  if (root && !root.draft) return root.href;
  return firstPageHref(manifest.nav[version.id] ?? []) ?? (version.prefix || '/');
}

export function breadcrumbs(manifest: Manifest, page: ManifestPage): Crumb[] {
  const version = versionById(manifest, page.version);
  const trail: Crumb[] = [
    {
      title: 'Docs',
      href: version ? versionHomeHref(manifest, version) : '/',
    },
  ];
  if (page.slug === '/') return trail;

  const segments = page.slug.slice(1).split('/');
  segments.forEach((segment, index) => {
    const slug = `/${segments.slice(0, index + 1).join('/')}`;
    const target = pageBySlug(manifest, slug, page.version);
    trail.push({
      title: target?.title ?? titleFromSegment(segment),
      href: target ? target.href : null,
    });
  });
  return trail;
}

export function titleFromSegment(segment: string): string {
  const text = segment.replace(/[-_]+/g, ' ');
  return text === '' ? text : text.charAt(0).toUpperCase() + text.slice(1);
}

export function editUrl(editLink: string, source: string): string {
  return editLink.replaceAll('{path}', source);
}
