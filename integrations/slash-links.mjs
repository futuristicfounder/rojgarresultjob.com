// Every page lives at "/path/" — a link to "/path" costs visitors and Google an extra 307 redirect.
// After the build, internal links in the HTML get their trailing slash (one place instead of ~40 links
// spread over components, settings and post content).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SKIP = /^\/(admin|api|card|_astro|_server-islands)(\/|$)/;

export const fixHref = (href) =>
  href.replace(/^(\/[^"'?#\s]*?)([?#][^"'\s]*)?$/, (all, p, rest = '') =>
    p === '/' || p.endsWith('/') || SKIP.test(p) || /\.[a-z0-9]{1,12}$/i.test(p) ? all : `${p}/${rest}`);

export default function slashLinks() {
  return {
    name: 'slash-links',
    hooks: {
      'astro:build:done': ({ dir, logger }) => {
        const root = fileURLToPath(dir);
        let files = 0;
        let links = 0;
        const walk = (d) => {
          for (const e of fs.readdirSync(d, { withFileTypes: true })) {
            const f = path.join(d, e.name);
            if (e.isDirectory()) { if (e.name !== '_astro' && e.name !== 'admin') walk(f); continue; }
            if (!e.name.endsWith('.html')) continue;
            const src = fs.readFileSync(f, 'utf8');
            const out = src.replace(/href=(["'])(\/[^"']*)\1/g, (all, q, h) => {
              const n = fixHref(h);
              if (n === h) return all;
              links++;
              return `href=${q}${n}${q}`;
            });
            if (out !== src) { fs.writeFileSync(f, out); files++; }
          }
        };
        walk(root);
        logger.info(`added trailing slash to ${links} internal link(s) in ${files} page(s)`);

        // Outside links to "/path" (no slash) get Cloudflare's built-in 307 (temporary) hop, which
        // can't be changed. Add 301 (permanent) rules to _redirects so Google passes full ranking credit.
        // Categories get one wildcard rule each, so new posts are covered without a rebuild of this list.
        const rules = [];
        const wild = []; // placeholder rules go last (Cloudflare checks exact rules faster)
        for (const e of fs.readdirSync(root, { withFileTypes: true })) {
          const d = path.join(root, e.name);
          if (!e.isDirectory() || SKIP.test(`/${e.name}`) || e.name === 'admin-data' || e.name === 'offline') continue;
          if (!fs.existsSync(path.join(d, 'index.html'))) continue;
          rules.push(`/${e.name} /${e.name}/ 301`);
          const posts = fs.readdirSync(d, { withFileTypes: true })
            .some((s) => s.isDirectory() && fs.existsSync(path.join(d, s.name, 'index.html')));
          if (posts) wild.push(`/${e.name}/:slug /${e.name}/:slug/ 301`);
        }
        rules.push(...wild);
        const file = path.join(root, '_redirects');
        const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trimEnd() + '\n\n' : '';
        fs.writeFileSync(file, `${old}# Auto-added by slash-links: "/path" → "/path/" as a permanent redirect\n${rules.join('\n')}\n`);
        logger.info(`added ${rules.length} trailing-slash 301 rule(s) to _redirects`);
      },
    },
  };
}
