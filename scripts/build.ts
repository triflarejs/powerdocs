#!/usr/bin/env node
import { resolve } from 'node:path';
import process from 'node:process';

import { describe } from '../src/core/error.ts';
import { buildSite } from '../src/site/build.ts';

function option(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  if (index === -1) return undefined;
  return process.argv[index + 1];
}

const projectRoot = resolve(option('--cwd') ?? process.cwd());
const outDir = option('--out');

try {
  const result = await buildSite({ projectRoot, outDir });
  process.stdout.write(`✓ built ${result.pageCount} pages in ${result.durationMs}ms\n  ${result.outDir}\n`);
} catch (error) {
  process.stderr.write(`✗ ${describe(error)}\n`);
  process.exitCode = 1;
}
