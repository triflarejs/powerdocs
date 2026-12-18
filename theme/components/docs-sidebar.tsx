import { X } from 'lucide-react';
import { Link, useLocation } from 'react-router';

import { Button } from '@/components/ui/button';

import { slugFromPath } from '@/lib/powerdocs';
import { product } from '@/lib/product';
import type { NavNode } from '@/lib/content';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  useSidebar,
} from '@/components/ui/sidebar';

function isCurrent(pathname: string, href: string): boolean {
  return slugFromPath(pathname) === href;
}

function PageItem({ node, pathname }: { node: Extract<NavNode, { type: 'page' }>; pathname: string }) {
  return (
    <SidebarMenuItem>
      <SidebarMenuButton render={<Link to={node.href} />} isActive={isCurrent(pathname, node.href)}>
        {node.title}
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

function NestedGroup({ node, pathname }: { node: Extract<NavNode, { type: 'group' }>; pathname: string }) {
  return (
    <SidebarMenuItem>
      <p className="px-2 py-1 text-xs font-medium text-muted-foreground">{node.title}</p>
      <SidebarMenuSub>
        {node.items.map((child) =>
          child.type === 'page' ? (
            <SidebarMenuItem key={child.href}>
              <SidebarMenuButton render={<Link to={child.href} />} isActive={isCurrent(pathname, child.href)}>
                {child.title}
              </SidebarMenuButton>
            </SidebarMenuItem>
          ) : (
            <NestedGroup key={child.title} node={child} pathname={pathname} />
          ),
        )}
      </SidebarMenuSub>
    </SidebarMenuItem>
  );
}

export function DocsSidebar({ nav, homeHref }: { nav: NavNode[]; homeHref: string }) {
  const { pathname } = useLocation();
  const { isMobile, setOpenMobile } = useSidebar();
  const pages = nav.filter((node) => node.type === 'page');
  const groups = nav.filter((node) => node.type === 'group');

  return (
    <Sidebar collapsible="offcanvas" variant="floating">
      <SidebarHeader className="relative">
        {isMobile && (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Close sidebar"
            onClick={() => setOpenMobile(false)}
            className="absolute top-2 right-2 text-muted-foreground"
          >
            <X className="size-4" />
          </Button>
        )}
        <Link to={homeHref} className="flex flex-col gap-0.5 px-2 py-3 pr-8">
          <span className="text-sm font-semibold">{product.name}</span>
          <span className="text-xs text-muted-foreground">{product.tagline}</span>
        </Link>
      </SidebarHeader>
      <SidebarContent>
        {pages.length > 0 && (
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                {pages.map((node) =>
                  node.type === 'page' ? <PageItem key={node.href} node={node} pathname={pathname} /> : null,
                )}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}
        {groups.map((node) =>
          node.type === 'group' ? (
            <SidebarGroup key={node.title}>
              <SidebarGroupLabel>{node.title}</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {node.items.map((child) =>
                    child.type === 'page' ? (
                      <PageItem key={child.href} node={child} pathname={pathname} />
                    ) : (
                      <NestedGroup key={child.title} node={child} pathname={pathname} />
                    ),
                  )}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          ) : null,
        )}
      </SidebarContent>
      <SidebarFooter>
        <p className="px-2 pb-2 text-xs text-muted-foreground">
          {product.name} {product.version}
        </p>
      </SidebarFooter>
    </Sidebar>
  );
}
