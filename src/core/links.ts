import type { ContentPage } from './content.ts';
import { normalizeSlug } from './config.ts';
import { extractLinks, parseDoc } from './markdown.ts';

export interface BrokenLink {
  source: string;
  filePath: string;
  line: number;
  href: string;
  reason: string;
}

export interface LinkOptions {
  basePath?: string;
}

const EXTERNAL = /^[a-z][a-z0-9+.-]*:/i;
const DOC_EXTENSION = /\.(md|mdx)$/i;
const ASSET = /\.[a-z0-9]{1,8}$/i;

function resolvePath(path: string, fromSlug: string): string {
  if (path.startsWith('/')) return normalizeSlug(path);
  const segments = fromSlug === '/' ? [] : fromSlug.slice(1).split('/');
  segments.pop();
  for (const part of path.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') {
      segments.pop();
      continue;
    }
    segments.push(part);
  }
  return normalizeSlug(`/${segments.join('/')}`);
}

function stripBasePath(path: string, basePath: string): string {
  if (basePath === '/') return path;
  if (path === basePath) return '/';
  return path.startsWith(`${basePath}/`) ? path.slice(basePath.length) : path;
}

/**
 * Checks every markdown link that points inside the site: page targets, .md
 * links, and heading anchors. External links and assets are not fetched.
 */
export function findBrokenLinks(pages: ContentPage[], { basePath = '/' }: LinkOptions = {}): BrokenLink[] {
  const bySlug = new Map(pages.filter((page) => !page.draft).map((page) => [page.slug, page]));
  const findings: BrokenLink[] = [];

  for (const page of pages) {
    if (page.draft) continue;
    let links;
    try {
      links = extractLinks(parseDoc(page.body, page.format));
    } catch {
      continue;
    }

    for (const link of links) {
      const href = link.href.trim();
      if (href === '' || href.startsWith('#')) {
        if (href.startsWith('#') && href.length > 1) {
          const id = href.slice(1);
          if (!page.headings.some((heading) => heading.id === id)) {
            findings.push({
              source: page.source,
              filePath: page.filePath,
              line: link.line + page.lineOffset,
              href,
              reason: `this page has no heading with id "${id}"`,
            });
          }
        }
        continue;
      }
      if (href.startsWith('//') || EXTERNAL.test(href)) continue;

      const [withoutQuery] = href.split('?');
      const [rawPath, fragment] = withoutQuery.split('#');
      if (rawPath === '') continue;

      const path = stripBasePath(rawPath, basePath);
      const lastSegment = path.split('/').pop() ?? '';
      let targetPath = path;
      if (DOC_EXTENSION.test(path)) {
        targetPath = path.replace(DOC_EXTENSION, '');
      } else if (ASSET.test(lastSegment)) {
        continue;
      }

      const targetSlug = resolvePath(targetPath, page.slug);
      const target = bySlug.get(targetSlug);
      if (!target) {
        findings.push({
          source: page.source,
          filePath: page.filePath,
          line: link.line + page.lineOffset,
          href,
          reason: `no page is built at "${targetSlug}"`,
        });
        continue;
      }

      if (fragment && !target.headings.some((heading) => heading.id === fragment)) {
        findings.push({
          source: page.source,
          filePath: page.filePath,
          line: link.line + page.lineOffset,
          href,
          reason: `"${targetSlug}" has no heading with id "${fragment}"`,
        });
      }
    }
  }

  return findings.sort((a, b) => (a.source === b.source ? a.line - b.line : a.source.localeCompare(b.source)));
}
