// Build-time list of every post file + title (drafts and expired too) — auto import reads it to skip
// posts this site already has. Tiny next to content.json; protected like it (see src/worker.ts).
import type { APIRoute } from 'astro';

const files = import.meta.glob<{ title?: string }>('../../content/posts/**/*.json', { eager: true, import: 'default' });

export const GET: APIRoute = () => {
  const posts = Object.entries(files).map(([p, d]) => [p.replace('../../content/', ''), String(d?.title || '')]);
  return new Response(JSON.stringify({ posts }), { headers: { 'Content-Type': 'application/json' } });
};
