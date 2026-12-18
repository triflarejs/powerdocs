export interface CoreErrorOptions {
  file?: string;
  key?: string;
  cause?: unknown;
}

// Every failure a consumer can fix names the file it came from and, where there
// is one, the key. The CLI prints the message as-is.
export class CoreError extends Error {
  file: string | undefined;
  key: string | undefined;

  constructor(message: string, options: CoreErrorOptions = {}) {
    super(message, { cause: options.cause });
    this.name = 'CoreError';
    this.file = options.file;
    this.key = options.key;
  }
}

export function describe(error: unknown): string {
  const failure = error instanceof Error ? error : new Error(String(error));
  if (!(failure instanceof CoreError)) return failure.message;
  const prefix = [failure.file, failure.key].filter(Boolean).join(': ');
  return prefix ? `${prefix}: ${failure.message}` : failure.message;
}
