import { brandingColors } from './product';

function sanitizeHex(value: string, fallback: string): string {
  const match = /^#([0-9a-f]{6})$/i.exec(value.trim());
  return match ? `#${match[1].toLowerCase()}` : fallback;
}

function hexChannels(value: string): [number, number, number] | null {
  const match = /^#([0-9a-f]{6})$/i.exec(value.trim());
  if (!match) return null;
  const number = Number.parseInt(match[1], 16);
  return [(number >> 16) & 255, (number >> 8) & 255, number & 255];
}

function readableOn(color: string): string {
  const channels = hexChannels(color);
  if (!channels) return '#ffffff';
  const [red, green, blue] = channels.map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  return luminance > 0.45 ? '#0b0b0f' : '#ffffff';
}

/**
 * The preset's palette supplies the neutral scale; the product's colors replace
 * the roles that carry the brand. The style tag is rendered after the
 * stylesheet, so these win over the values in app.css.
 */
export function brandStyle(): string {
  const raw = brandingColors();
  const colors = {
    primary: sanitizeHex(raw.primary, '#4447e2'),
    secondary: sanitizeHex(raw.secondary, '#f08d3c'),
    tertiary: sanitizeHex(raw.tertiary, '#5dbf77'),
  };
  const foreground = readableOn(colors.primary);
  return [
    ':root{',
    `--primary:${colors.primary};`,
    `--primary-foreground:${foreground};`,
    `--ring:${colors.primary};`,
    `--sidebar-primary:${colors.primary};`,
    `--sidebar-primary-foreground:${foreground};`,
    `--sidebar-ring:${colors.primary};`,
    `--brand-secondary:${colors.secondary};`,
    `--brand-tertiary:${colors.tertiary};`,
    '}',
  ].join('');
}
