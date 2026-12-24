import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { openStore, TYPES } from './store.mjs';
import * as reading from './reading.mjs';

const STATIC = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
// The page may only talk to this server, so nothing in the archive can leave through the browser.
const CSP = "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";

export function createApp({ dataDir, distDir }) {
  const store = openStore(dataDir);
  const body = async (req, limit) => {
    const parts = []; let size = 0;
    for await (const c of req) { size += c.length; if (size > limit) throw Object.assign(new Error('That file is too large.'), { status: 413 }); parts.push(c); }
    return Buffer.concat(parts);
  };
  return http.createServer(async (req, res) => {
    const send = (status, data) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
    res.setHeader('content-security-policy', CSP);
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('referrer-policy', 'no-referrer');
    res.setHeader('cache-control', 'no-store');
    try {
      // Refuse other websites that try to reach this server through your browser.
      const host = (req.headers.host || '').replace(/:\d+$/, '');
      if (!['localhost', '127.0.0.1'].includes(host)) return send(403, { error: 'Local access only.' });
      const url = new URL(req.url, 'http://localhost');
      const route = `${req.method} ${url.pathname}`;
      if (req.method !== 'GET') {
        const origin = req.headers.origin;
        if (req.headers['x-family-archive'] !== '1' || (origin && origin !== `http://${req.headers.host}`)) return send(403, { error: 'Local access only.' });
      }
      const json = async () => JSON.parse(await body(req, 50e6));

      if (route === 'GET /api/archive') return send(200, { ...(await store.read()), files: await store.files() });
      if (route === 'PUT /api/archive') {
        const { archive, rev } = await json();
        const r = await store.write(archive, rev);
        return send(r.status, r);
      }
      if (route === 'GET /api/models') return send(200, { models: await reading.localModels() });
      if (route === 'POST /api/documents') {
        const file = await store.addDocument(url.searchParams.get('name') || '', await body(req, 200e6));
        return file ? send(200, { file }) : send(415, { error: `Use one of: ${Object.keys(TYPES).join(' ')}` });
      }
      if (route === 'POST /api/read') {
        const { mode, file, text, lang, model } = await json();
        if (mode === 'translate') return send(200, await reading.translate(String(text || ''), lang, model));
        const full = store.docPath(String(file || ''));
        if (!full) return send(400, { error: 'Unknown document.' });
        return send(200, mode === 'handwriting' ? await reading.transcribe(full, lang, model) : await reading.ocr(full, lang));
      }
      if (req.method === 'GET' && url.pathname.startsWith('/files/')) {
        const full = store.docPath(decodeURIComponent(url.pathname.slice(7)));
        if (!full) return send(404, { error: 'Not found.' });
        const data = await fs.readFile(full);
        res.writeHead(200, { 'content-type': TYPES[path.extname(full).toLowerCase()] });
        return res.end(data);
      }
      if (req.method === 'GET' && !url.pathname.startsWith('/api/')) {
        const full = path.join(distDir, url.pathname === '/' ? 'index.html' : path.normalize(decodeURIComponent(url.pathname)));
        if (!full.startsWith(distDir + path.sep)) return send(404, { error: 'Not found.' });
        const data = await fs.readFile(full);
        res.writeHead(200, { 'content-type': STATIC[path.extname(full)] || 'application/octet-stream' });
        return res.end(data);
      }
      send(404, { error: 'Not found.' });
    } catch (e) {
      const status = e.code === 'ENOENT' ? 404 : e.status || (e instanceof SyntaxError || e instanceof URIError ? 400 : 500);
      if (res.headersSent) res.destroy(); else send(status, { error: status === 404 ? 'Not found.' : e.message });
    }
  });
}
