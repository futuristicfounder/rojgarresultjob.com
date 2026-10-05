// @ts-check
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import preact from '@astrojs/preact';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import devContent from './integrations/dev-content.mjs';
import slashLinks from './integrations/slash-links.mjs';
import fs from 'node:fs';

// Expired / draft posts are kept out of the sitemap.
const today = new Date().toISOString().slice(0, 10);
// Post last-changed dates → sitemap <lastmod> (helps Google recrawl updated posts first).
const lastmod = new Map();
const hidden = new Set(
  fs
    .readdirSync('./src/content/posts', { recursive: true })
    .filter((f) => String(f).endsWith('.json'))
    .flatMap((f) => {
      const d = JSON.parse(fs.readFileSync(`./src/content/posts/${f}`, 'utf8'));
      const slug = String(f).replaceAll('\\', '/').split('/').pop()?.replace(/\.json$/, '') ?? '';
      const changed = d.updateDate || d.publishDate;
      const off = d.status === 'draft' || (d.expiryDate && d.expiryDate < today);
      if (changed) {
        lastmod.set(`/${d.category}/${slug}`, changed);
        // Home, category and HTML-sitemap pages change whenever a live post in them does.
        if (!off) for (const p of [`/${d.category}`, '', '/sitemap']) if (changed > (lastmod.get(p) ?? '')) lastmod.set(p, changed);
      }
      return off ? [`/${d.category}/${slug}`] : [];
    }),
);

// Public site is fully static (free, unlimited CDN traffic).
// Only /api/* and /admin preview run on the Worker.
export default defineConfig({
  site: 'https://rojgarresultjob.com',
  output: 'static',
  trailingSlash: 'ignore',
  // Dev toolbar pulls deps late → Vite re-bundles → two Preact copies → admin crash in dev.
  devToolbar: { enabled: false },
  adapter: cloudflare({ prerenderEnvironment: 'node', imageService: 'passthrough' }),
  integrations: [
    preact(),
    sitemap({
      filter: (page) => {
        const p = new URL(page).pathname.replace(/\/$/, '');
        return !p.startsWith('/admin') && p !== '/500' && p !== '/404' && p !== '/offline' && !hidden.has(p);
      },
      serialize: (item) => {
        const d = lastmod.get(new URL(item.url).pathname.replace(/\/$/, ''));
        return d ? { ...item, lastmod: d } : item;
      },
    }),
    devContent(),
    slashLinks(),
  ],
  vite: {
    plugins: [tailwindcss()],
    // Pre-bundle Preact together so dev never loads two copies (hooks crash).
    optimizeDeps: {
      include: ['preact', 'preact/hooks', 'preact/jsx-runtime', 'preact/jsx-dev-runtime', 'preact/compat', 'preact/debug', 'preact/devtools'],
    },
  },
});
