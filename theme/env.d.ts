declare module '*.css' {}
declare module '*.txt?raw' {
  const content: string;
  export default content;
}

declare const __PRODUCT__: import('./lib/product').ProductData;
declare const __POWERDOCS__: import('./lib/powerdocs').RuntimeConfig;

declare module '@powerdocs/manifest' {
  const manifest: import('./lib/content').Manifest;
  export default manifest;
}

declare module '@powerdocs/pages' {
  const modules: Record<
    string,
    {
      default: import('react').ComponentType<import('mdx/types').MDXProps>;
    }
  >;
  export default modules;
}
