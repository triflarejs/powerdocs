import { Link } from 'react-router';
import type { MDXComponents } from 'mdx/types';
import { isValidElement, type ComponentPropsWithoutRef, type ReactNode } from 'react';
import { cn } from 'cn';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Card as UiCard, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { CodeBlock, CodeBlockActions, CodeBlockContent, CodeBlockCopyButton } from '@/components/ui/code-block';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useVersionPrefix, versionedHref } from '@/lib/version';

const CALLOUTS = {
  note: 'bg-muted/40',
  tip: 'border-emerald-500/30 bg-emerald-500/5',
  warning: 'border-amber-500/40 bg-amber-500/5',
  danger: 'border-destructive/40 bg-destructive/5',
} as const;

export type CalloutType = keyof typeof CALLOUTS;

export function Callout({
  type = 'note',
  title,
  children,
}: {
  type?: CalloutType;
  title?: string;
  children?: ReactNode;
}) {
  return (
    <Alert className={cn('not-prose my-5 px-4 py-3', CALLOUTS[type])}>
      {title && <AlertTitle>{title}</AlertTitle>}
      <AlertDescription className="[&>p:first-child]:mt-0 [&>p:last-child]:mb-0">{children}</AlertDescription>
    </Alert>
  );
}

export function Cards({ children }: { children?: ReactNode }) {
  return <div className="not-prose my-6 grid gap-4 sm:grid-cols-2">{children}</div>;
}

export function Card({ title, href, children }: { title: string; href: string; children?: ReactNode }) {
  return (
    <Link
      to={href}
      className="group/card block rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <UiCard className="h-full transition-colors group-hover/card:bg-muted/40 group-hover/card:ring-primary/40">
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          {children && (
            // MDX wraps a card's text in a paragraph, so the body removes the
            // paragraph margins instead of adding a paragraph itself.
            <CardDescription className="[&>p]:m-0">{children}</CardDescription>
          )}
        </CardHeader>
      </UiCard>
    </Link>
  );
}

export function Steps({ children }: { children?: ReactNode }) {
  return <ol className="steps not-prose my-6 space-y-5 border-l pl-8">{children}</ol>;
}

export function Step({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <li className="relative">
      <p className="font-medium">{title}</p>
      <div className="mt-1 text-sm text-muted-foreground">{children}</div>
    </li>
  );
}

function nodeText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(nodeText).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return nodeText(node.props.children);
  return '';
}

function MdxCodeBlock({ children, className, ...props }: ComponentPropsWithoutRef<'pre'>) {
  const code = isValidElement<{ children?: ReactNode }>(children) ? children.props.children : children;

  return (
    <CodeBlock className="not-prose my-5 bg-muted/40">
      <CodeBlockActions>
        <CodeBlockCopyButton value={nodeText(code)} />
      </CodeBlockActions>
      <CodeBlockContent {...props} className={className}>
        {code}
      </CodeBlockContent>
    </CodeBlock>
  );
}

function AnchorLink({ href = '', children, ...props }: ComponentPropsWithoutRef<'a'>) {
  const prefix = useVersionPrefix();
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(href)) {
    return (
      <a href={href} rel="noreferrer" target="_blank" {...props}>
        {children}
      </a>
    );
  }
  return (
    <Link to={versionedHref(prefix, href)} {...props}>
      {children}
    </Link>
  );
}

export const mdxComponents: MDXComponents = {
  a: AnchorLink,
  pre: MdxCodeBlock,
};

export { Tabs, TabsContent, TabsList, TabsTrigger };
