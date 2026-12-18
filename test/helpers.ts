import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

export async function makeSite(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'powerdocs-test-'));
  for (const [path, contents] of Object.entries(files)) {
    const target = join(root, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, contents);
  }
  return root;
}

export function dispose(root: string): Promise<void> {
  return rm(root, { recursive: true, force: true });
}

export const FIXTURE_LINKS = [
  '---',
  'title: Install',
  '---',
  '[ok](./setup.md)',
  '[missing](./missing.md)',
  '[bad-anchor](./setup.md#missing-heading)',
  '[good-anchor](./setup.md#prerequisites)',
  '[external](https://example.com)',
  '[asset](./diagram.png)',
  '[absolute](/reference/api#routes)',
  '',
].join('\n');
