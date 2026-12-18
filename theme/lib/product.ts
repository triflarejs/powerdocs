export interface ProductData {
  name: string;
  version: string;
  tagline: string;
  author?: string;
  homepage?: string;
  colors: {
    primary: string;
    secondary: string;
    tertiary: string;
  };
}

// Replaced at build time with the packaged product.yaml; see src/site/rsbuild.ts.
// Components can read it directly instead of threading it through a loader.
declare const __PRODUCT__: ProductData;

export const product: ProductData = __PRODUCT__;

export function productName(): string {
  return product.name;
}

const FALLBACK_COLORS = {
  primary: '#756CFF',
  secondary: '#4F46E5',
  tertiary: '#2920BF',
};

export function brandingColors() {
  const colors = product.colors ?? {};
  return {
    primary: colors.primary ?? FALLBACK_COLORS.primary,
    secondary: colors.secondary ?? FALLBACK_COLORS.secondary,
    tertiary: colors.tertiary ?? FALLBACK_COLORS.tertiary,
  };
}
