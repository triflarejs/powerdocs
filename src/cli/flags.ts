import type { PowerdocsProduct } from '../product.ts';

export function configFlag(product: PowerdocsProduct) {
  return {
    type: 'string',
    alias: 'c',
    description: 'Path to your config file',
    default: product.defaults.configFilename,
  } as const;
}

export function portFlag(defaultPort: number) {
  return {
    type: 'number',
    alias: 'p',
    description: 'Choose a port for the server',
    default: defaultPort,
    min: 1,
    max: 65535,
  } as const;
}

export const outFlag = {
  type: 'string',
  alias: 'o',
  description: 'Write the site to a specific directory',
} as const;
