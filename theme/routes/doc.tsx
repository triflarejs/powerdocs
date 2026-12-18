import pageModules from '@powerdocs/pages';

import { DocsShell } from '@/components/docs-shell';
import { mdxComponents } from '@/components/mdx';
import type { Manifest, ManifestPage } from '@/lib/content';
import { useDocumentMeta } from '@/lib/meta';
import { product } from '@/lib/product';

/**
 * A content page. The manifest is baked into both bundles, so the URL decides
 * the page and no loader or data request is needed.
 */
export function DocPage({ manifest, page }: { manifest: Manifest; page: ManifestPage }) {
  useDocumentMeta(`${page.title} · ${product.name}`, page.description ?? product.tagline);
  const Content = pageModules[page.filePath]?.default;

  return (
    <DocsShell manifest={manifest} page={page}>
      {Content ? <Content components={mdxComponents} /> : null}
    </DocsShell>
  );
}

// Kept for theme overrides that imported the old route module directly.
export default DocPage;
