// DEV ONLY: lets the admin panel save content straight to local files while running `astro dev`.
// In production the admin saves through the Worker → GitHub commit → auto rebuild.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve('src/content');
const UPLOADS = path.resolve('public/uploads');
const safe = (p) => {
  const full = path.resolve(ROOT, p);
  if (!full.startsWith(ROOT + path.sep) || !full.endsWith('.json')) throw new Error('bad path');
  return full;
};
const walk = (dir) =>
  fs.existsSync(dir)
    ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]))
    : [];
const body = (req) => new Promise((ok) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => ok(Buffer.concat(c))); });
const send = (res, code, data) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(data)); };

export default function devContent() {
  return {
    name: 'dev-content',
    hooks: {
      'astro:server:setup': ({ server }) => {
        server.middlewares.use('/__dev', async (req, res) => {
          try {
            const url = new URL(req.url, 'http://x');
            if (url.pathname === '/files' && req.method === 'GET') {
              const files = walk(ROOT).filter((f) => f.endsWith('.json')).map((f) => path.relative(ROOT, f).replaceAll('\\', '/'));
              return send(res, 200, { files: files.map((f) => ({ path: f, data: JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')) })) });
            }
            if (url.pathname === '/commit' && req.method === 'POST') {
              const { changes } = JSON.parse((await body(req)).toString());
              for (const c of changes) {
                const full = safe(c.path);
                if (c.delete) fs.rmSync(full, { force: true });
                else { fs.mkdirSync(path.dirname(full), { recursive: true }); fs.writeFileSync(full, JSON.stringify(c.data, null, 2) + '\n'); }
              }
              return send(res, 200, { ok: true, count: changes.length });
            }
            if (url.pathname === '/upload' && req.method === 'POST') {
              const name = (url.searchParams.get('name') || 'file').replace(/[^a-z0-9._-]/gi, '-').toLowerCase();
              const key = `${new Date().toISOString().slice(0, 7)}/${Date.now().toString(36)}-${name}`;
              const full = path.join(UPLOADS, key);
              fs.mkdirSync(path.dirname(full), { recursive: true });
              fs.writeFileSync(full, await body(req));
              return send(res, 200, { url: `/uploads/${key}`, key });
            }
            if (url.pathname === '/media' && req.method === 'GET') {
              const files = walk(UPLOADS).map((f) => { const k = path.relative(UPLOADS, f).replaceAll('\\', '/'); return { key: k, url: `/uploads/${k}`, size: fs.statSync(f).size }; });
              return send(res, 200, { files });
            }
            if (url.pathname === '/media' && req.method === 'DELETE') {
              const key = url.searchParams.get('key') || '';
              const full = path.resolve(UPLOADS, key);
              if (full.startsWith(UPLOADS + path.sep)) fs.rmSync(full, { force: true });
              return send(res, 200, { ok: true });
            }
            send(res, 404, { error: 'not found' });
          } catch (e) {
            send(res, 500, { error: String(e) });
          }
        });
      },
    },
  };
}
