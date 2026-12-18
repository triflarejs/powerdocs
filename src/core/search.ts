import type { ContentPage } from './content.ts';
import { parseDoc, plainText, type TocEntry } from './markdown.ts';

export interface SearchRecord {
  slug: string;
  /** Manifest version id the record belongs to. */
  version: string;
  /** App path to the page, including any version prefix. */
  href: string;
  title: string;
  description: string | null;
  headings: TocEntry[];
  text: string;
}

/**
 * The index is generated at build time and filtered in the browser by version.
 * Headings below h2 and above h4 are left out of the result anchors, matching
 * the TOC.
 */
export interface SearchIndexOptions {
  version?: string;
  href?: (page: ContentPage) => string;
}

export function buildSearchIndex(
  pages: ContentPage[],
  { version = 'current', href }: SearchIndexOptions = {},
): SearchRecord[] {
  return pages
    .filter((page) => !page.draft)
    .sort((a, b) => a.slug.localeCompare(b.slug))
    .map((page) => ({
      slug: page.slug,
      version,
      href: href?.(page) ?? page.slug,
      title: page.title,
      description: page.description,
      headings: page.headings.filter((heading) => heading.depth >= 2 && heading.depth <= 4),
      text: plainText(parseDoc(page.body, page.format)),
    }));
}
