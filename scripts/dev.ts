#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import process from 'node:process';

// A checkout runs from the repository root, and POWERDOCS_ROOT points the same
// dev server at another project without changing directories.
const projectRoot = resolve(process.env.POWERDOCS_ROOT ?? process.cwd());
const cli = resolve(import.meta.dirname, '..', 'src', 'cli', 'index.ts');

const child = spawn(process.execPath, [cli, 'dev'], {
  cwd: projectRoot,
  stdio: 'inherit',
});

child.on('error', (error) => {
  process.stderr.write(`could not start the dev server: ${error.message}\n`);
  process.exitCode = 1;
});
child.on('exit', (code, signal) => {
  process.exitCode = code ?? (signal ? 1 : 0);
});
