import { Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@/components/ui/combobox';
import { InputGroupAddon } from '@/components/ui/input-group';
import { Kbd } from '@/components/ui/kbd';
import { basePath } from '@/lib/powerdocs';

interface SearchRecord {
  slug: string;
  version: string;
  href: string;
  title: string;
  description: string | null;
  headings: { id: string; text: string }[];
  text: string;
}

interface Result {
  key: string;
  href: string;
  anchor: string | null;
  title: string;
  context: string;
}

let cachedIndex: SearchRecord[] | null = null;
let pendingIndex: Promise<SearchRecord[]> | null = null;

/** The index is a static artifact at the output root; it is fetched once. */
function loadIndex(): Promise<SearchRecord[]> {
  if (cachedIndex) return Promise.resolve(cachedIndex);
  pendingIndex ??= fetch(`${basePath}/search-index.json`)
    .then(async (response) => {
      if (!response.ok) {
        throw new Error(`search index returned ${response.status}`);
      }
      cachedIndex = (await response.json()) as SearchRecord[];
      return cachedIndex;
    })
    .finally(() => {
      pendingIndex = null;
    });
  return pendingIndex;
}

function readable(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function snippet(text: string, query: string): string {
  const clean = readable(text);
  const index = clean.toLowerCase().indexOf(query);
  if (index === -1) return clean.slice(0, 120);
  const start = Math.max(0, index - 40);
  const end = Math.min(clean.length, index + query.length + 80);
  const value = clean.slice(start, end).trim();
  return `${start > 0 ? '…' : ''}${value}${end < clean.length ? '…' : ''}`;
}

// Substring matching would make "cli" find "clipboard". Prose matches on
// word boundaries instead; titles and headings stay lenient.
function includesWord(text: string, needle: string): boolean {
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i').test(text);
}

function rank(records: SearchRecord[], query: string): Result[] {
  const needle = query.trim().toLowerCase();
  if (needle === '') {
    return records.map((record) => ({
      key: record.href,
      href: record.href,
      anchor: null,
      title: record.title,
      context: record.description ?? '',
    }));
  }

  const scored: { result: Result; score: number }[] = [];
  for (const record of records) {
    const title = record.title.toLowerCase();
    const description = record.description ?? '';
    const heading = record.headings.find((entry) => entry.text.toLowerCase().includes(needle));

    let score = Number.POSITIVE_INFINITY;
    if (title === needle) score = 0;
    else if (title.includes(needle)) score = 1;
    else if (heading) score = 2;
    else if (includesWord(description, needle)) score = 3;
    else if (includesWord(record.text, needle)) score = 4;

    if (score === Number.POSITIVE_INFINITY) continue;
    scored.push({
      score,
      result: {
        key: `${record.href}#${heading?.id ?? ''}`,
        href: record.href,
        anchor: score > 1 && heading ? heading.id : null,
        title: record.title,
        context:
          score === 2 && heading
            ? heading.text
            : score <= 1
              ? (record.description ?? '')
              : snippet(record.text, needle),
      },
    });
  }

  return scored
    .sort((a, b) => a.score - b.score || a.result.title.localeCompare(b.result.title))
    .slice(0, 8)
    .map((entry) => entry.result);
}

/**
 * Search runs entirely in the browser over search-index.json. The header text
 * box opens a list of matching pages as you type. The input is hidden when the
 * site sets search.enabled to false.
 */
export function DocsSearch({ version }: { version: string }) {
  const [open, setOpen] = useState(false);
  const [started, setStarted] = useState(false);
  const [query, setQuery] = useState('');
  const [records, setRecords] = useState<SearchRecord[] | null>(null);
  const [failed, setFailed] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  const results = useMemo(
    () =>
      records
        ? rank(
            records.filter((record) => record.version === version),
            query,
          )
        : [],
    [records, query, version],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setStarted(true);
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!started || records) return;
    let cancelled = false;
    loadIndex()
      .then((index) => {
        if (!cancelled) setRecords(index);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [started, records]);

  const go = (result: Result) => {
    setOpen(false);
    setQuery('');
    inputRef.current?.blur();
    navigate(result.anchor ? `${result.href}#${result.anchor}` : result.href);
  };

  return (
    <Combobox
      items={results}
      filter={null}
      value={null}
      inputValue={query}
      onInputValueChange={(value, details) => {
        if (details.reason === 'item-press') return;
        setQuery(value);
        setStarted(true);
      }}
      open={open}
      onOpenChange={setOpen}
      onValueChange={(result: Result | null) => {
        if (result) go(result);
      }}
      itemToStringLabel={(item: Result) => item.title}
      itemToStringValue={(item: Result) => item.key}
      isItemEqualToValue={(a: Result, b: Result) => a.key === b.key}
      autoHighlight
      inputRef={inputRef}
    >
      <div ref={anchorRef} className="w-28 sm:w-44 md:w-56">
        <ComboboxInput
          placeholder="Search"
          aria-label="Search"
          showTrigger={false}
          onFocus={() => setStarted(true)}
          className="w-full"
        >
          <InputGroupAddon align="inline-start">
            <Search className="size-4" />
          </InputGroupAddon>
          <Kbd className="mr-1.5 hidden md:inline-flex">Ctrl K</Kbd>
        </ComboboxInput>
      </div>
      <ComboboxContent anchor={anchorRef} align="end" sideOffset={8} className="w-72 p-0 sm:w-80 md:w-96">
        {failed ? (
          <p className="px-3 py-4 text-center text-sm text-muted-foreground">
            Search is unavailable. The search index did not load.
          </p>
        ) : !records ? (
          <p className="px-3 py-4 text-center text-sm text-muted-foreground">Loading the search index…</p>
        ) : (
          <>
            <ComboboxEmpty>No pages match “{query.trim()}”.</ComboboxEmpty>
            <ComboboxList>
              {(result: Result) => (
                <ComboboxItem key={result.key} value={result} className="flex-col items-start gap-0.5 py-1.5 pr-3">
                  <span className="text-sm font-medium">{result.title}</span>
                  {result.context && (
                    <span className="line-clamp-1 text-xs text-muted-foreground">{result.context}</span>
                  )}
                </ComboboxItem>
              )}
            </ComboboxList>
          </>
        )}
      </ComboboxContent>
    </Combobox>
  );
}
