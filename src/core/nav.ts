import type { NavConfigEntry } from './config.ts';
import type { ContentPage } from './content.ts';
import { CoreError } from './error.ts';

export type NavNode =
  | { type: 'page'; title: string; slug: string; order: number | null }
  | {
      type: 'group';
      title: string;
      order: number | null;
      items: NavNode[];
    };

export interface NavNeighbors {
  prev: { title: string; slug: string } | null;
  next: { title: string; slug: string } | null;
}

const PREFIX = /^\d+[-_. ]+/;

function pageNode(page: ContentPage, title = page.sidebarLabel): NavNode {
  return { type: 'page', title, slug: page.slug, order: page.order };
}

function folderTitle(name: string): string {
  const text = name.replace(PREFIX, '').replace(/[-_]+/g, ' ').trim();
  const title = text === '' ? 'Untitled' : text;
  return title.charAt(0).toUpperCase() + title.slice(1);
}

function compare(orderA: number | null, titleA: string, orderB: number | null, titleB: string) {
  const a = orderA ?? Number.POSITIVE_INFINITY;
  const b = orderB ?? Number.POSITIVE_INFINITY;
  if (a !== b) return a - b;
  return titleA.localeCompare(titleB);
}

function sortNodes(nodes: NavNode[]): NavNode[] {
  return nodes.sort((a, b) => compare(a.order, a.title, b.order, b.title));
}

function minOrder(nodes: NavNode[]): number | null {
  const orders = nodes.map((node) => node.order).filter((order): order is number => order !== null);
  return orders.length === 0 ? null : Math.min(...orders);
}

// Pages come before groups at every level: "Introduction" should not sort
// below "Guide" just because neither carries an order.
function orderLevel(nodes: NavNode[]): NavNode[] {
  const pages = sortNodes(nodes.filter((node) => node.type === 'page'));
  const groups = sortNodes(nodes.filter((node) => node.type === 'group'));
  return [...pages, ...groups];
}

function folderNode(title: string, items: NavNode[]): NavNode {
  const sorted = orderLevel(items);
  return { type: 'group', title, order: minOrder(sorted), items: sorted };
}

function autoNav(pages: ContentPage[]): NavNode[] {
  const root: NavNode[] = [];
  const grouped = new Map<string, ContentPage[]>();
  const folders = new Map<string, ContentPage[]>();

  for (const page of pages) {
    if (page.group) {
      const bucket = grouped.get(page.group) ?? [];
      bucket.push(page);
      grouped.set(page.group, bucket);
      continue;
    }
    const directory = page.source.split('/')[0];
    if (page.source.includes('/')) {
      const bucket = folders.get(directory) ?? [];
      bucket.push(page);
      folders.set(directory, bucket);
    } else {
      root.push(pageNode(page));
    }
  }

  for (const [directory, folderPages] of folders) {
    const items = nestedNav(folderPages, 1);
    root.push(folderNode(folderTitle(directory), items));
  }

  for (const [title, groupPages] of grouped) {
    root.push(
      folderNode(
        title,
        groupPages.map((page) => pageNode(page)),
      ),
    );
  }

  return orderLevel(root);
}

// Pages inside a directory are grouped again by their next path segment, so
// docs/guide/advanced/ is a group inside "Guide" rather than a flat list.
function nestedNav(pages: ContentPage[], depth: number): NavNode[] {
  const nodes: NavNode[] = [];
  const folders = new Map<string, ContentPage[]>();

  for (const page of pages) {
    const segments = page.source.split('/');
    if (segments.length > depth + 1) {
      const folder = segments[depth];
      const bucket = folders.get(folder) ?? [];
      bucket.push(page);
      folders.set(folder, bucket);
    } else {
      nodes.push(pageNode(page));
    }
  }

  for (const [directory, folderPages] of folders) {
    nodes.push(folderNode(folderTitle(directory), nestedNav(folderPages, depth + 1)));
  }

  return nodes;
}

function manualNav(pages: ContentPage[], entries: NavConfigEntry[]): NavNode[] {
  const bySlug = new Map(pages.filter((page) => !page.draft).map((page) => [page.slug, page]));

  const resolve = (entry: NavConfigEntry, path: string): NavNode => {
    if (typeof entry === 'string' || 'slug' in entry) {
      const slug = typeof entry === 'string' ? entry : entry.slug;
      const page = bySlug.get(slug);
      if (!page) {
        throw new CoreError(`site.nav refers to "${slug}", which is not a page that will be built`, {
          file: 'powerdocs.yml',
          key: path,
        });
      }
      const title = typeof entry === 'string' ? undefined : entry.title;
      return pageNode(page, title ?? page.sidebarLabel);
    }
    return {
      type: 'group',
      title: entry.title,
      order: null,
      items: entry.items.map((item, index) => resolve(item, `${path}.items[${index}]`)),
    };
  };

  return entries.map((entry, index) => {
    const node = resolve(entry, `site.nav[${index}]`);
    return node.type === 'page' ? { ...node, order: index } : node;
  });
}

/** Builds the sidebar. A manual nav list replaces the directory structure. */
export function buildNav(pages: ContentPage[], nav: NavConfigEntry[] = []): NavNode[] {
  const visible = pages.filter((page) => !page.draft);
  return nav.length > 0 ? manualNav(visible, nav) : autoNav(visible);
}

export function flattenNav(nodes: NavNode[]): NavNode[] {
  const flat: NavNode[] = [];
  for (const node of nodes) {
    if (node.type === 'page') {
      flat.push(node);
    } else {
      flat.push(...flattenNav(node.items));
    }
  }
  return flat;
}

export function buildNeighbors(nodes: NavNode[]): Map<string, NavNeighbors> {
  const flat = flattenNav(nodes);
  const neighbors = new Map<string, NavNeighbors>();
  const at = (node: NavNode | undefined) =>
    node && node.type === 'page' ? { title: node.title, slug: node.slug } : null;

  flat.forEach((node, index) => {
    if (node.type !== 'page') return;
    neighbors.set(node.slug, {
      prev: at(flat[index - 1]),
      next: at(flat[index + 1]),
    });
  });
  return neighbors;
}
