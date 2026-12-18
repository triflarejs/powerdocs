import { Link } from 'react-router';

import { Button } from '@/components/ui/button';
import { useDocumentMeta } from '@/lib/meta';
import { product } from '@/lib/product';

export function NotFound() {
  useDocumentMeta(`Page not found · ${product.name}`, 'The page you were looking for does not exist.');

  return (
    <main className="mx-auto flex min-h-svh max-w-xl flex-col items-start justify-center gap-3 px-6">
      <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{product.name}</p>
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="text-muted-foreground">The page you were looking for does not exist.</p>
      <Button nativeButton={false} render={<Link to="/">Back to the docs</Link>} className="mt-2" />
    </main>
  );
}

export default NotFound;
