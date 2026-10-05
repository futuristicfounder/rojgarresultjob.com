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
      },
    },
  };
}
