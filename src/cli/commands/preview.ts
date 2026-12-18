import { createReadStream, existsSync, realpathSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import process from 'node:process';

import { defineCommand } from '@triflarejs/libconsole';
import type { Command } from '@triflarejs/libconsole';

import type { PowerdocsProduct } from '../../product.ts';
import { loadProjectConfig } from '../config.ts';
import { reportError } from '../errors.ts';
import { configFlag, portFlag } from '../flags.ts';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.data': 'text/plain; charset=utf-8',
};

function sendFile(
  path: string,
  status: number,
  request: import('node:http').IncomingMessage,
  response: import('node:http').ServerResponse,
) {
  response.writeHead(status, {
    'content-type': MIME[extname(path)] ?? 'application/octet-stream',
  });
  if (request.method === 'HEAD') {
    response.end();
    return;
  }
  createReadStream(path).pipe(response);
}

export function previewCommand(product: PowerdocsProduct): Command {
  return defineCommand({
    name: 'preview',
    aliases: ['p'],
    description: 'Preview the built docs site',
    flags: {
      config: configFlag(product),
      port: portFlag(product.defaults.devPort),
    },
    run: async (ctx) => {
      let project;
      try {
        project = loadProjectConfig(ctx.flags.config);
      } catch (error) {
        reportError(ctx, 'E_PREVIEW_CONFIG', error);
        return 1;
      }

      const root = project.config.paths.output;
      const index = join(root, 'index.html');
      if (!existsSync(index)) {
        ctx.diagnostic({
          severity: 'error',
          code: 'E_PREVIEW_MISSING',
          message: `We couldn't find a build at ${root}. Run powerdocs build before preview.`,
        });
        return 1;
      }

      const listen = ctx.flags.port;
      const notFound = join(root, '404.html');
      const rootReal = realpathSync(root);
      const basePath = project.config.output.basePath === '/' ? '' : project.config.output.basePath;

      const server = createServer((request, response) => {
        let pathname: string;
        try {
          pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
        } catch {
          response.writeHead(400).end('Bad request');
          return;
        }

        if (basePath !== '') {
          if (pathname === '/' || pathname === basePath) {
            response.writeHead(302, { location: `${basePath}/` }).end();
            return;
          }
          if (!pathname.startsWith(`${basePath}/`)) {
            if (existsSync(notFound)) {
              sendFile(notFound, 404, request, response);
              return;
            }
            response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
            response.end('Not found');
            return;
          }
          pathname = pathname.slice(basePath.length);
        }

        let target = resolve(rootReal, `.${pathname}`);
        if (target !== rootReal && !target.startsWith(rootReal + sep)) {
          response.writeHead(403).end('Forbidden');
          return;
        }
        try {
          target = realpathSync(target);
        } catch {
          // Fall through to the 404 handler below.
        }
        if (target !== rootReal && !target.startsWith(rootReal + sep)) {
          response.writeHead(403).end('Forbidden');
          return;
        }
        if (existsSync(target) && statSync(target).isDirectory()) {
          target = join(target, 'index.html');
          try {
            target = realpathSync(target);
          } catch {
            // Missing targets fall through to the 404 handler below.
          }
        }
        if (target !== rootReal && !target.startsWith(rootReal + sep)) {
          response.writeHead(403).end('Forbidden');
          return;
        }
        if (existsSync(target) && statSync(target).isFile()) {
          sendFile(target, 200, request, response);
          return;
        }
        if (existsSync(notFound)) {
          sendFile(notFound, 404, request, response);
          return;
        }
        response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        response.end('Not found');
      });

      try {
        await new Promise<void>((done, fail) => {
          server.once('error', fail);
          server.listen(listen, '127.0.0.1', () => {
            const url = `http://127.0.0.1:${listen}${basePath}`;
            ctx.log.ok(`Preview ready at ${url}`, {
              meta: { event: 'start', url, port: listen, root },
            });
            done();
          });
        });
      } catch (error) {
        reportError(ctx, 'E_PREVIEW_START', error);
        return 1;
      }

      ctx.log.step("Press Ctrl+C when you're done.");

      return await new Promise<number>((done) => {
        const shutdown = () => {
          server.close(() => done(0));
        };
        process.once('SIGINT', shutdown);
        process.once('SIGTERM', shutdown);
      });
    },
  });
}
