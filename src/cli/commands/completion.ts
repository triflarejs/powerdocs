import { defineCommand } from '@triflarejs/libconsole';
import type { Command } from '@triflarejs/libconsole';

import { bashCompletion } from '../completion/bash.ts';
import { fishCompletion } from '../completion/fish.ts';
import { completionCandidates, isShell, SHELLS } from '../completion/index.ts';
import { zshCompletion } from '../completion/zsh.ts';
import type { PowerdocsProduct } from '../../product.ts';

function writeRaw(mode: string, text: string): void {
  if (mode === 'quiet' || mode === 'json') return;
  process.stdout.write(text.endsWith('\n') ? text : `${text}\n`);
}

export function completionCommand(product: PowerdocsProduct): Command {
  const binary = product.command;
  return defineCommand({
    name: 'completion',
    description: 'Print a shell completion script',
    args: {
      shell: { type: 'string', choices: SHELLS, description: 'Shell to generate completion for' },
    },
    run: (ctx) => {
      const shell = ctx.args.shell;
      if (!isShell(shell)) {
        ctx.diagnostic({
          severity: 'error',
          code: 'E_COMPLETION_SHELL',
          message: `completion requires one of: ${SHELLS.join(', ')}`,
        });
        return 2;
      }
      const script =
        shell === 'bash' ? bashCompletion(binary) : shell === 'zsh' ? zshCompletion(binary) : fishCompletion(binary);
      if (ctx.mode === 'json') {
        ctx.log.info('completion', { meta: { shell, script } });
      } else {
        writeRaw(ctx.mode, script.trimEnd());
      }
      return 0;
    },
  });
}

export function completeCommand(getCommands: () => readonly Command[]): Command {
  return defineCommand({
    name: '__complete',
    hidden: true,
    description: 'Internal shell completion protocol',
    args: {
      words: { type: 'string', variadic: true, description: 'Words typed on the command line' },
    },
    run: (ctx) => {
      const list = ctx.args.words ?? [];
      // The generated shell scripts pass their own name first as a marker.
      const input = isShell(list[0]) ? list.slice(1) : list;
      const candidates = completionCandidates(getCommands(), input);
      if (ctx.mode === 'json') {
        ctx.log.info('complete', { meta: { candidates } });
      } else if (candidates.length > 0) {
        writeRaw(ctx.mode, candidates.join('\n'));
      }
      return 0;
    },
  });
}
