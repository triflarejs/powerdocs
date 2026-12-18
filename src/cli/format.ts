/** Small formatting helpers shared by CLI commands. */

/** Render a duration in milliseconds. */
export function formatDuration(milliseconds: number): string {
  if (milliseconds < 1000) return `${Math.round(milliseconds)}ms`;
  return `${(milliseconds / 1000).toFixed(2)}s`;
}

/** Pluralize a simple English noun. */
export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

/**
 * Replace terminal control characters with visible `\xNN` escapes. Paths and
 * page titles can come from a repository the user did not write, so the
 * terminal never interprets them.
 */
export function sanitizeTerminalText(value: unknown): string {
  let clean = '';
  for (const char of String(value)) {
    const code = char.codePointAt(0) ?? 0;
    const printable = code === 0x09 || code === 0x0a || (code >= 0x20 && code <= 0x7e) || code >= 0xa0;
    clean += printable ? char : `\\x${code.toString(16).padStart(2, '0')}`;
  }
  return clean;
}
