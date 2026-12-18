import { Fragment } from 'react';
import { Link } from 'react-router';

import { breadcrumbs, type Manifest, type ManifestPage } from '@/lib/content';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';

export function DocsBreadcrumbs({ manifest, page }: { manifest: Manifest; page: ManifestPage }) {
  const trail = breadcrumbs(manifest, page);

  return (
    <Breadcrumb className="hidden min-w-0 sm:block">
      <BreadcrumbList className="flex-nowrap">
        {trail.map((crumb, index) => {
          const last = index === trail.length - 1;
          return (
            <Fragment key={`${crumb.href ?? crumb.title}-${index}`}>
              <BreadcrumbItem className={last ? 'min-w-0' : undefined}>
                {last ? (
                  <BreadcrumbPage className="truncate">{crumb.title}</BreadcrumbPage>
                ) : crumb.href ? (
                  <BreadcrumbLink render={<Link to={crumb.href} />}>{crumb.title}</BreadcrumbLink>
                ) : (
                  <span>{crumb.title}</span>
                )}
              </BreadcrumbItem>
              {!last && <BreadcrumbSeparator />}
            </Fragment>
          );
        })}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
