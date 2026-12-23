#!/usr/bin/env node
// 로컬 미리보기 정적 서버 — 의존성 없음(Node 20 http만).
// 기본 주소: http://localhost:4173/han-kkeut/ (config/scope.json의 base_path)
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promises as fs } from 'node:fs';
import { readJson } from './lib/fsutil.mjs';

const REPO_ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8'
};

export async function startServer({ repoRoot = REPO_ROOT, port = Number(process.env.PORT ?? 4173), distDir = null } = {}) {
  const scope = await readJson(path.join(repoRoot, 'config/scope.json'));
  const basePath = (scope.site.base_path || '/').replace(/\/+$/, '');
  const dist = distDir ? path.resolve(distDir) : path.join(repoRoot, 'dist');

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      let pathname = decodeURIComponent(url.pathname);
      if (basePath && pathname === '/') {
        res.writeHead(302, { Location: `${basePath}/` });
        res.end();
        return;
      }
      if (basePath && pathname.startsWith(`${basePath}/`)) pathname = pathname.slice(basePath.length);
      else if (basePath && pathname !== basePath) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('not found');
        return;
      }
      if (pathname === basePath) pathname = '/';

      let rel = pathname.replace(/^\/+/, '');
      if (rel === '') rel = 'index.html';
      let filePath = path.resolve(dist, rel);
      if (!filePath.startsWith(dist)) {
        res.writeHead(403); res.end('forbidden'); return;
      }
      let stat = null;
      try { stat = await fs.stat(filePath); } catch { stat = null; }
      if (stat && stat.isDirectory()) {
        if (!url.pathname.endsWith('/')) {
          res.writeHead(302, { Location: `${url.pathname}/` });
          res.end();
          return;
        }
        filePath = path.join(filePath, 'index.html');
        try { stat = await fs.stat(filePath); } catch { stat = null; }
      }
      if (!stat) {
        const notFound = path.join(dist, '404.html');
        const body = await fs.readFile(notFound).catch(() => Buffer.from('not found'));
        res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(body);
        return;
      }
      const data = await fs.readFile(filePath);
      const type = MIME[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': type });
      res.end(data);
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(`server error: ${err.message}`);
    }
  });

  await new Promise((resolve) => server.listen(port, resolve));
  const address = server.address();
  console.log(`[serve] http://localhost:${address.port}${basePath}/`);
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startServer().catch((err) => {
    console.error('[serve] 실패:', err.message);
    process.exit(1);
  });
}
