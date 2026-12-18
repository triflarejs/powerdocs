import { useEffect } from 'react';

/**
 * The prerendered document carries its title and description. Client-side
 * navigation updates them here, the way the router's meta exports used to.
 */
export function useDocumentMeta(title: string, description: string): void {
  useEffect(() => {
    document.title = title;
    const meta = document.querySelector('meta[name="description"]');
    if (meta) meta.setAttribute('content', description);
  }, [title, description]);
}
