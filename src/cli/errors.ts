import type { DiagnosticInput } from '@triflarejs/libconsole';

import { CoreError, describe } from '../core/error.ts';

export function errorMessage(error: unknown): string {
  if (error instanceof CoreError) return describe(error);
  return error instanceof Error ? error.message : String(error);
}

/** Report a thrown error as a LibConsole diagnostic. */
export function reportError(ctx: { diagnostic: (input: DiagnosticInput) => void }, code: string, error: unknown): void {
  ctx.diagnostic({ severity: 'error', code, message: errorMessage(error) });
}
