import GithubSlugger from 'github-slugger';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { gfmFromMarkdown } from 'mdast-util-gfm';
import { mdxFromMarkdown } from 'mdast-util-mdx';
import { toString as toText } from 'mdast-util-to-string';
import { gfm } from 'micromark-extension-gfm';
import { mdxjs } from 'micromark-extension-mdxjs';
import { SKIP, visit } from 'unist-util-visit';

import type { Root } from 'mdast';

export type DocFormat = 'md' | 'mdx';

export interface TocEntry {
  depth: number;
  id: string;
  text: string;
}

export interface MarkdownLink {
  href: string;
  line: number;
}

// Tables, task lists, and the rest of GFM are rendered through remark-gfm, so
// the reader used for headings, links, and the search index parses them too.
// Otherwise a table's pipes would be indexed as prose.
export function parseDoc(body: string, format: DocFormat): Root {
  if (format === 'mdx') {
    return fromMarkdown(body, {
      extensions: [gfm(), mdxjs()],
      mdastExtensions: [gfmFromMarkdown(), mdxFromMarkdown()],
    });
  }
  return fromMarkdown(body, {
    extensions: [gfm()],
    mdastExtensions: [gfmFromMarkdown()],
  });
}

export function collapse(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

/**
 * Heading ids are produced for every heading, including the first h1, so the
 * ids in the TOC match the ids rehype-slug writes into the page.
 */
export function extractHeadings(root: Root): TocEntry[] {
  const slugger = new GithubSlugger();
  const headings: TocEntry[] = [];
  visit(root, 'heading', (node) => {
    const text = collapse(toText(node));
    if (text === '') return;
    headings.push({
      depth: node.depth,
      id: slugger.slug(text),
      text,
    });
  });
  return headings;
}

export function extractLinks(root: Root): MarkdownLink[] {
  const links: MarkdownLink[] = [];
  visit(root, (node) => {
    if (node.type !== 'link' && node.type !== 'definition') return;
    const line = node.position?.start.line;
    if (line === undefined) return;
    links.push({ href: node.url, line });
  });
  return links;
}

/**
 * Text for the search index: prose and inline code, but not fenced code, which
 * would otherwise dominate every match on a page with an example.
 */
export function plainText(root: Root): string {
  const parts: string[] = [];
  visit(root, (node) => {
    if (node.type === 'code') return SKIP;
    if (node.type === 'text' || node.type === 'inlineCode') {
      parts.push(node.value);
    }
  });
  return collapse(parts.join(' '));
}
