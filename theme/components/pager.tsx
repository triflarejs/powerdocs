import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Link } from 'react-router';

import { Button } from '@/components/ui/button';
import type { Manifest } from '@/lib/content';

export function Pager({ neighbors }: { neighbors: Manifest['neighbors'][string] | undefined }) {
  if (!neighbors || (!neighbors.prev && !neighbors.next)) return null;

  return (
    <nav
      aria-label="Previous and next pages"
      className="not-prose mt-12 flex flex-col gap-3 border-t pt-6 sm:flex-row sm:justify-between"
    >
      {neighbors.prev ? (
        <Button
          nativeButton={false}
          variant="outline"
          render={
            <Link to={neighbors.prev.href}>
              <span className="flex items-center gap-1 text-xs font-normal text-muted-foreground">
                <ArrowLeft className="size-3" /> Previous
              </span>
              <span className="font-medium">{neighbors.prev.title}</span>
            </Link>
          }
          className="h-auto flex-col items-start gap-1 px-3 py-3 text-sm whitespace-normal sm:max-w-[48%]"
        />
      ) : (
        <span />
      )}
      {neighbors.next ? (
        <Button
          nativeButton={false}
          variant="outline"
          render={
            <Link to={neighbors.next.href}>
              <span className="flex items-center gap-1 text-xs font-normal text-muted-foreground sm:justify-end">
                Next <ArrowRight className="size-3" />
              </span>
              <span className="font-medium">{neighbors.next.title}</span>
            </Link>
          }
          className="h-auto flex-col items-start gap-1 px-3 py-3 text-sm whitespace-normal sm:ml-auto sm:max-w-[48%] sm:items-end"
        />
      ) : null}
    </nav>
  );
}
