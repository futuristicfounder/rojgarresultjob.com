// Build-time snapshot of ALL content files (incl. drafts) for the admin panel.
// Protected: the Worker only serves it to a logged-in admin (see src/worker.ts).
import type { APIRoute } from 'astro';

const files = import.meta.glob('../../content/**/*.json', { eager: true, import: 'default' });

export const GET: APIRoute = () => {
  const out = Object.entries(files).map(([p, data]) => ({ path: p.replace('../../content/', ''), data }));
  return new Response(JSON.stringify({ builtAt: new Date().toISOString(), files: out }), {
    headers: { 'Content-Type': 'application/json' },
  });
};
