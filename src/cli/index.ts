#!/usr/bin/env node
import process from 'node:process';

import { createCli } from '@triflarejs/libconsole';
import type { Command } from '@triflarejs/libconsole';

import { loadPowerdocsProduct } from '../product.ts';
import { buildCommand } from './commands/build.ts';
import { checkCommand } from './commands/check.ts';
import { completeCommand, completionCommand } from './commands/completion.ts';
import { devCommand } from './commands/dev.ts';
import { initCommand } from './commands/init.ts';
import { previewCommand } from './commands/preview.ts';

const product = await loadPowerdocsProduct();

let commands: readonly Command[] = [];
const completion = completionCommand(product);
const complete = completeCommand(() => commands);
commands = [
  initCommand(product),
  devCommand(product),
  buildCommand(product),
  previewCommand(product),
  checkCommand(product),
  completion,
  complete,
];

const cli = createCli({
  name: product.command,
  version: product.version,
  description: product.tagline,
  branding: product.branding,
  commands,
});

process.exitCode = await cli.run(process.argv.slice(2));
