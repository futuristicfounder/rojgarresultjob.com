// Tiny static search index (title, url, category, date, expiry). Fetched lazily by the search modal.
import type { APIRoute } from 'astro';
import { allPosts, urlOf, isPurgeable } from '../lib/posts';

export const GET: APIRoute = async () => {
  const posts = (await allPosts()).filter((p) => !isPurgeable(p));
  const data = posts.map((p) => ({ t: p.data.title, u: urlOf(p), c: p.data.category, d: p.data.keyDate, e: p.data.expiryDate }));
  return new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });
};
