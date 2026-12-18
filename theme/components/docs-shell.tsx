import { Link } from 'react-router';
import type { ReactNode } from 'react';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { DocsBreadcrumbs } from './breadcrumbs';
import { DocsSearch } from './docs-search';
import { DocsSidebar } from './docs-sidebar';
import { DocsToc } from './docs-toc';
import { Pager } from './pager';
import { ThemeToggle } from './theme-toggle';
import { VersionSelect } from './version-select';
import { SidebarInset, SidebarProvider, SidebarTrigger } from './ui/sidebar';
import {
  currentVersion,
  editUrl,
  pageBySlug,
  versionById,
  versionHomeHref,
  type Manifest,
  type ManifestPage,
} from '@/lib/content';
import { product } from '@/lib/product';
import { runtime } from '@/lib/powerdocs';
import { VersionProvider } from '@/lib/version';

export function DocsShell({
  manifest,
  page,
  children,
}: {
  manifest: Manifest;
  page: ManifestPage;
  children: ReactNode;
}) {
  const current = currentVersion(manifest);
  const version = versionById(manifest, page.version) ?? current;
  const archived = page.version !== current.id;
  const nav = manifest.nav[page.version] ?? [];
  const currentPage = pageBySlug(manifest, page.slug, current.id);
  const currentHref = currentPage && !currentPage.draft ? currentPage.href : versionHomeHref(manifest, current);

  return (
    <SidebarProvider>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:text-primary-foreground"
      >
        Skip to content
      </a>
      <DocsSidebar nav={nav} homeHref={versionHomeHref(manifest, version)} />
      <SidebarInset className="min-w-0">
        <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b bg-background/80 px-4 backdrop-blur">
          <SidebarTrigger className="-ml-1" />
          <DocsBreadcrumbs manifest={manifest} page={page} />
          <div className="ml-auto flex items-center gap-1">
            <VersionSelect manifest={manifest} page={page} />
            {runtime.search?.enabled !== false && <DocsSearch version={page.version} />}
            <ThemeToggle />
            {product.homepage && (
              <Link
                to={product.homepage}
                className="hidden rounded-md px-2 py-1 text-sm text-muted-foreground hover:text-foreground sm:inline"
              >
                GitHub
              </Link>
            )}
          </div>
        </header>
        <div className="mx-auto flex w-full max-w-6xl flex-1 gap-8 px-4 py-8 sm:px-6">
          <article
            id="main-content"
            tabIndex={-1}
            className="prose max-w-3xl min-w-0 flex-1 prose-neutral outline-none dark:prose-invert prose-headings:scroll-mt-24 prose-headings:font-semibold prose-a:text-primary prose-code:rounded prose-code:bg-muted prose-code:px-1 prose-code:py-0.5 prose-code:before:content-none prose-code:after:content-none prose-pre:bg-transparent prose-pre:p-0"
          >
            {archived && (
              <Alert className="not-prose mb-6 border-amber-500/40 bg-amber-500/5 px-4 py-3">
                <AlertDescription>
                  {`You are viewing docs for version ${version.label}. `}
                  <Link to={currentHref} className="font-medium underline">
                    View the latest version
                  </Link>
                  .
                </AlertDescription>
              </Alert>
            )}
            <h1 className="mb-2">{page.title}</h1>
            {page.description && <p className="lead text-muted-foreground">{page.description}</p>}
            <VersionProvider prefix={version.current ? '' : version.prefix}>
              <div className="mdx">{children}</div>
            </VersionProvider>
            {runtime.site.editLink && !archived && (
              <a
                href={editUrl(runtime.site.editLink, page.source)}
                className="not-prose mt-10 inline-block text-sm text-muted-foreground no-underline hover:text-foreground"
              >
                Edit this page
              </a>
            )}
            <Pager neighbors={manifest.neighbors[page.href]} />
          </article>
          {page.toc && <DocsToc headings={page.headings} />}
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
