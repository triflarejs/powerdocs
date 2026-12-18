import { useEffect, useMemo, useState } from 'react';

import type { TocEntry } from '@/lib/content';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from 'cn';

function useActiveHeading(ids: string[]): string | null {
  const [active, setActive] = useState<string | null>(ids[0] ?? null);

  useEffect(() => {
    if (ids.length === 0) return;
    const elements = ids
      .map((id) => document.getElementById(id))
      .filter((element): element is HTMLElement => element !== null);
    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: '-80px 0px -65% 0px', threshold: [0, 1] },
    );
    for (const element of elements) observer.observe(element);
    return () => observer.disconnect();
  }, [ids]);

  return active;
}

export function DocsToc({ headings }: { headings: TocEntry[] }) {
  const items = useMemo(() => headings.filter((heading) => heading.depth >= 2 && heading.depth <= 3), [headings]);
  const active = useActiveHeading(useMemo(() => items.map((i) => i.id), [items]));

  if (items.length === 0) return null;

  return (
    <aside className="sticky top-20 hidden h-[calc(100svh-6rem)] w-56 shrink-0 xl:block">
      <p className="mb-3 text-xs font-medium tracking-wide text-muted-foreground uppercase">On this page</p>
      <ScrollArea className="h-[calc(100%-1.75rem)]">
        <nav aria-label="Table of contents" className="pr-3">
          <ul className="space-y-1 text-sm">
            {items.map((heading) => (
              <li key={heading.id}>
                <Button
                  nativeButton={false}
                  variant="ghost"
                  size="sm"
                  render={
                    <a href={`#${heading.id}`} aria-current={active === heading.id ? 'location' : undefined}>
                      {heading.text}
                    </a>
                  }
                  className={cn(
                    'h-auto w-full justify-start px-2 py-1.5 text-left font-normal whitespace-normal text-muted-foreground hover:text-foreground',
                    heading.depth === 3 && 'pl-5',
                    active === heading.id && 'bg-muted font-medium text-foreground',
                  )}
                />
              </li>
            ))}
          </ul>
        </nav>
      </ScrollArea>
    </aside>
  );
}
