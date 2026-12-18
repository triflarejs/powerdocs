import { createContext, useContext, type ReactNode } from 'react';

const VersionPrefixContext = createContext('');

/** Makes relative MDX links point at the version being read. */
export function VersionProvider({ prefix, children }: { prefix: string; children: ReactNode }) {
  return <VersionPrefixContext.Provider value={prefix}>{children}</VersionPrefixContext.Provider>;
}

export function useVersionPrefix(): string {
  return useContext(VersionPrefixContext);
}

/** Prefixes a site-absolute path once, leaving external and hash links alone. */
export function versionedHref(prefix: string, href: string): string {
  if (prefix === '' || href === '' || href.startsWith('#')) return href;
  if (href === prefix || href.startsWith(`${prefix}/`)) return href;
  if (href === '/') return prefix;
  return `${prefix}${href}`;
}
