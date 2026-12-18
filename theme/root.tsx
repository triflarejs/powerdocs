import { useLayoutEffect } from 'react';
import { useLocation } from 'react-router';

import { TooltipProvider } from '@/components/ui/tooltip';
import type { Manifest } from '@/lib/content';
import { resolveRoute } from '@/lib/routes';
import { DocPage } from '@/routes/doc';
import { NotFound } from '@/routes/not-found';

/**
 * A client-side navigation keeps the window scroll position, so the next page
 * would open partway down. Reset it before paint, or jump to the hash target
 * when the URL names one.
 */
function useScrollReset() {
  const { pathname, hash } = useLocation();

  useLayoutEffect(() => {
    const target = hash ? document.getElementById(decodeURIComponent(hash.slice(1))) : null;
    if (target) {
      target.scrollIntoView();
    } else {
      window.scrollTo(0, 0);
    }
  }, [pathname, hash]);
}

/**
 * The app shell. Both the server prerenderer and the browser hydrate this same
 * tree, so a URL resolves to the same document on both sides.
 */
export function App({ manifest }: { manifest: Manifest }) {
  const { pathname } = useLocation();
  useScrollReset();
  const { page } = resolveRoute(manifest, pathname);

  return <TooltipProvider>{page ? <DocPage manifest={manifest} page={page} /> : <NotFound />}</TooltipProvider>;
}
