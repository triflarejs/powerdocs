import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { x } from 'tar';

import type { LoadedConfig } from '../core/config.ts';
import { CoreError } from '../core/error.ts';
import type { DocsVersion } from '../core/versions.ts';

/** Extracted tags live outside `.powerdocs/site`, which every build replaces. */
export const VERSIONS_PATH = '.powerdocs/versions';
const MARKER = '.powerdocs-source.json';

interface Marker {
  tag: string;
  commit: string;
  dir: string;
}

function assertSafeGitRef(ref: string): string {
  if (ref.startsWith('-') || /[\0\n\r\\]/.test(ref)) {
    throw new CoreError(`unsafe git ref: ${ref}`, { key: 'versions' });
  }
  return ref;
}
function gitSync(projectRoot: string, args: string[]): string | null {
  const result = spawnSync('git', ['-C', projectRoot, ...args], {
    encoding: 'utf8',
  });
  if (result.status !== 0) return null;
  return result.stdout.trim();
}

async function readMarker(dir: string): Promise<Marker | null> {
  try {
    const parsed: unknown = JSON.parse(await readFile(join(dir, MARKER), 'utf8'));
    if (typeof parsed !== 'object' || parsed === null) return null;
    const marker = parsed as Partial<Marker>;
    if (typeof marker.tag !== 'string' || typeof marker.commit !== 'string' || typeof marker.dir !== 'string') {
      return null;
    }
    return marker as Marker;
  } catch {
    return null;
  }
}

function archive(projectRoot: string, tag: string, contentDir: string, destination: string): Promise<void> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(
      'git',
      ['-C', projectRoot, 'archive', '--format=tar', assertSafeGitRef(tag), '--', contentDir],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    );

    let stderr = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      stderr += chunk;
    });

    const exited = new Promise<number | null>((resolveExit, rejectExit) => {
      child.on('error', rejectExit);
      child.on('close', resolveExit);
    });

    const extraction = x({ cwd: destination, input: child.stdout });

    Promise.all([extraction, exited]).then(
      ([, status]) => {
        if (status === 0) {
          resolvePromise();
          return;
        }
        reject(
          new CoreError(
            `git could not archive tag "${tag}"${stderr.trim() ? `: ${stderr.trim()}` : ` (exit ${String(status)})`}`,
            { key: 'versions' },
          ),
        );
      },
      (error: unknown) => {
        child.kill();
        reject(
          error instanceof CoreError
            ? error
            : new CoreError(`git could not archive tag "${tag}"${stderr.trim() ? `: ${stderr.trim()}` : ''}`, {
                key: 'versions',
                cause: error,
              }),
        );
      },
    );
  });
}

/**
 * Returns the content directory for a version. The current version reads the
 * working tree; archived versions are extracted from their tag into a cache
 * keyed by the tag's commit.
 */
export async function materializeVersionSource({
  projectRoot,
  config,
  version,
}: {
  projectRoot: string;
  config: LoadedConfig;
  version: DocsVersion;
}): Promise<string> {
  if (version.current) return config.paths.content;

  let contentDir = relative(projectRoot, config.paths.content);
  if (isAbsolute(contentDir) || contentDir.startsWith('..')) {
    throw new CoreError('content.dir must be a directory inside the project to read archived versions', {
      file: config.configPath ?? 'powerdocs.yml',
      key: 'content.dir',
    });
  }
  contentDir = contentDir.split('\\').join('/');

  const commit = gitSync(projectRoot, ['rev-parse', `${version.tag}^{commit}`]);
  if (!commit) {
    throw new CoreError(`git tag "${version.tag}" could not be resolved; it may have been deleted`, {
      key: 'versions',
    });
  }

  const cacheDir = resolve(projectRoot, VERSIONS_PATH, encodeURIComponent(version.id));
  const target = join(cacheDir, ...contentDir.split('/'));
  const marker = await readMarker(cacheDir);
  if (existsSync(target) && marker?.tag === version.tag && marker.commit === commit && marker.dir === contentDir) {
    return target;
  }

  await rm(cacheDir, { recursive: true, force: true });
  await mkdir(cacheDir, { recursive: true });
  await archive(projectRoot, version.tag, contentDir, cacheDir);

  if (!existsSync(target)) {
    throw new CoreError(`git tag "${version.tag}" does not contain the content directory "${contentDir}"`, {
      key: 'versions',
    });
  }

  await writeFile(
    join(cacheDir, MARKER),
    `${JSON.stringify({ tag: version.tag, commit, dir: contentDir }, null, 2)}\n`,
  );
  return target;
}
