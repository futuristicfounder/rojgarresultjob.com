import type { APIRoute } from 'astro';
import { livePosts, urlOf } from '../lib/posts';
import { plain } from '../lib/format';
import settings from '../content/site/settings.json';

const x = (s: string) => s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!);

export const GET: APIRoute = async ({ site }) => {
  const items = (await livePosts()).slice(0, 50).map((p) => {
    const link = new URL(urlOf(p), site).href;
    return `<item><title>${x(p.data.title)}</title><link>${link}</link><guid>${link}</guid><pubDate>${new Date(p.data.updateDate || p.data.publishDate).toUTCString()}</pubDate><description>${x(plain(p.data.shortDesc))}</description></item>`;
  });
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>${x(settings.siteName)}</title><link>${site}</link><description>${x(settings.tagline)}</description>${items.join('')}</channel></rss>`,
    { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } },
  );
};
