// Where auto-import reads from. Most sources are WordPress sites: their newest posts come from the public
// REST API (tiny JSON, keeps working when they redesign pages, rename URLs or move category pages), with the
// RSS feed as backup. Sites without that API are read from RSS only.
// `body` says where a post's facts are: 'api' = the API sends the post body (small, the Worker can handle it),
// 'page' = only the post's own web page has it (big HTML → done on GitHub, see scripts/gh-import.ts).
// The category (job / admit card / result / …) is decided later from the TITLE — never from their menus.

export type SourceDef = {
  id: string;
  name: string;
  base: string;
  /** 'home' = no feed at all: newest posts are the links on their home page whose path matches `post` */
  feed: 'api' | 'rss' | 'home';
  body: 'api' | 'page';
  post?: RegExp;
  /** titles carry SEO junk ("… 2026 Out – Apply Online 2536 Posts", "[Out]") → trimmed by tidyTitle */
  messy?: boolean;
};
// Sites that import cleanly (first 3 tested 2026-10-05: 6-8 of 8 newest posts built, the rest correctly
// skipped as closed / over). Mirror sites and page-only sites were dropped: few usable posts, big queues.
export const SOURCES: SourceDef[] = [
  { id: 'rr', name: 'rojgarresult.com', base: 'https://rojgarresult.com', feed: 'api', body: 'api' },
  { id: 'sr', name: 'sarkariresult.com', base: 'https://www.sarkariresult.com', feed: 'api', body: 'page' },
  // data feed blocks some servers (not Cloudflare) → falls back to RSS + the post page on GitHub by itself
  { id: 'se', name: 'sarkariexam.com', base: 'https://www.sarkariexam.com', feed: 'api', body: 'api', messy: true },
  // added 2026-10-07 (user request). Same post on several sites → published once (sameItem vs every live post).
  // data feed lists posts but sends no post body → facts read from the post page on GitHub
  { id: 'srcm', name: 'sarkariresult.com.cm', base: 'https://sarkariresult.com.cm', feed: 'api', body: 'page' },
  { id: 'sd', name: 'sarkaridisha.com', base: 'https://www.sarkaridisha.com', feed: 'api', body: 'api', messy: true },
  { id: 'sjf', name: 'sarkarijobfind.com', base: 'https://sarkarijobfind.com', feed: 'api', body: 'api', messy: true },
  // not WordPress-API: news feed only, facts from the post page on GitHub
  { id: 'fja', name: 'freejobalert.com', base: 'https://www.freejobalert.com', feed: 'rss', body: 'page', messy: true },
];
export const srcOf = (id: string) => SOURCES.find((s) => s.id === id);

/**
 * A post seen in a source's newest list. `id` = WordPress post id: stays the same even if they rename the URL.
 * `modified` = their last edit (any edit), `created` = when they first posted it (→ the launch day, build.ts).
 */
export type Listed = { src: string; id: string; url: string; title: string; modified: string; created?: string; guess?: boolean };
// guess = title made from the post address (sitemap) → the real title is taken from the post page (process.ts)

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const LIST_SIZE = 30;

export class SourceError extends Error {}

/** Plain fetch of a source page, as a browser would (also used by the Worker's /api/import/fetch relay). */
export function fetchSource(url: string, accept = 'text/html,application/json,*/*', signal?: AbortSignal) {
  return fetch(url, { signal, redirect: 'follow', headers: { 'user-agent': UA, accept, 'accept-language': 'en-IN,en;q=0.9' } });
}

/**
 * GitHub only: some sources answer 403 to GitHub's servers. Then the page is asked for through the Worker
 * (scripts/gh-import.ts sets this to its /api/import/fetch relay).
 */
let relay: ((url: string, signal: AbortSignal) => Promise<Response>) | null = null;
export const setRelay = (fn: typeof relay) => { relay = fn; };

async function get(url: string, accept: string, ms = 15_000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    let r = await fetchSource(url, accept, ctl.signal).catch((e) => { if (!relay || (e as Error).name === 'AbortError') throw e; return null; });
    if (relay && (!r || r.status === 403 || r.status === 429 || r.status === 503)) {
      const via = await relay(url, ctl.signal);
      if (via.ok) {
        const final = via.headers.get('x-final-url') || url;
        r = new Response(via.body, { status: 200, headers: { 'content-type': via.headers.get('content-type') || '' } });
        Object.defineProperty(r, 'url', { value: final });
      } else {
        // our relay refused (run expired / not a source page) vs. the site refused the Worker too
        const why = via.headers.get('content-type')?.includes('json') ? ((await via.clone().json().catch(() => null)) as { error?: string } | null)?.error : '';
        throw new SourceError(`answered ${r?.status ?? 'nothing'}, relay ${via.status}${why ? ` (${why})` : ''}`);
      }
    }
    if (!r!.ok) throw new SourceError(`answered ${r!.status}`);
    return r!;
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw new SourceError('took too long to answer');
    if (e instanceof SourceError) throw e;
    throw new SourceError(`could not be reached (${(e as Error).message})`);
  } finally { clearTimeout(t); }
}

/** Body text, but stop reading after `max` bytes (keeps Worker CPU + memory low on huge pages/feeds). */
async function capped(r: Response, max: number) {
  if (!r.body) return '';
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let out = '';
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.byteLength;
    out += dec.decode(value, { stream: true });
    if (n >= max) { reader.cancel().catch(() => {}); break; }
  }
  return out;
}

export const decode = (s: string) =>
  s.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, '').replace(/&amp;|&#038;/g, '&').replace(/&#8211;|&ndash;/g, '–').replace(/&#8217;/g, '’')
    .replace(/&#8220;|&#8221;|&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/\s+/g, ' ').trim();

/**
 * Last resort when a site's data feed AND news feed both stop working: the post links on its home page.
 * No per-site setup: a post link = same site, a long hyphenated last path part ("ssc-cgl-recruitment-2026"),
 * not a category / tag / page / author address. The link text is the title.
 */
async function homeLinks(src: SourceDef, size: number): Promise<Listed[]> {
  const r = await get(`${src.base}/`, 'text/html');
  const html = await capped(r, 600_000);
  // their home page may redirect to a new domain (site moved) → post links live there now
  const host = new URL(r.url || src.base).hostname;
  const items: Listed[] = [];
  const ids = new Set<string>();
  for (const m of html.matchAll(/<a\s[^>]*?href=["']([^"'#?]+)["'][^>]*>([\s\S]{10,300}?)<\/a>/gi)) {
    let u: URL;
    try { u = new URL(m[1], src.base); } catch { continue; }
    if (u.hostname !== host || ids.has(u.pathname)) continue;
    if (src.post ? !src.post.test(u.pathname) : !/\/[a-z0-9]+(?:-[a-z0-9]+){2,}\/?$/i.test(u.pathname) || /\/(category|tag|page|author|feed|wp-|search|about|contact|privacy|disclaimer|terms)/i.test(u.pathname)) continue;
    const title = decode(m[2]);
    if (title.length < 12) continue;
    ids.add(u.pathname);
    items.push({ src: src.id, id: u.pathname, url: u.href, title, modified: '' });
    if (items.length >= size * 2) break;
  }
  return items;
}

const xmlTag = (x: string, n: string) => decode((x.match(new RegExp(`<${n}[^>]*>([\\s\\S]*?)</${n}>`, 'i')) || [])[1] || '');
/** "ssc-cgl-recruitment-2026" → "Ssc Cgl Recruitment 2026" (good enough to sort it into a category; the page gives the real title) */
export const slugWords = (url: string) => {
  let path = '';
  try { path = new URL(url).pathname; } catch { return ''; }
  const last = path.split('/').filter(Boolean).filter((p) => !/^\d+$/.test(p)).at(-1) || '';
  return last.replace(/\.html?$/i, '').replace(/[-_]+/g, ' ').replace(/\s\d{5,}$/, '').replace(/\b\w/g, (c) => c.toUpperCase()).trim();
};

/**
 * Newest posts from a site's sitemap (robots.txt "Sitemap:" lines, else the usual WordPress / Yoast / Rank Math
 * names). Post sitemaps only — never pages, categories, tags or authors.
 */
export async function sitemapItems(src: SourceDef, size: number): Promise<Listed[]> {
  const cands: string[] = [];
  try { cands.push(...[...(await capped(await get(`${src.base}/robots.txt`, 'text/plain'), 50_000)).matchAll(/^\s*sitemap:\s*(\S+)/gim)].map((m) => m[1])); } catch {}
  cands.push(`${src.base}/wp-sitemap.xml`, `${src.base}/sitemap_index.xml`, `${src.base}/post-sitemap.xml`, `${src.base}/sitemap.xml`);
  const NOT_POST = /page|categor|tag|author|user|taxonom|attachment|image|video|news-sitemap/i;
  const urls = async (u: string, depth = 0): Promise<{ loc: string; mod: string }[]> => {
    const xml = await capped(await get(u, 'application/xml,text/xml'), 1_500_000);
    if (/<sitemapindex/i.test(xml) && depth === 0) {
      const kids = [...xml.matchAll(/<sitemap>([\s\S]*?)<\/sitemap>/gi)]
        .map((m, i) => ({ loc: xmlTag(m[1], 'loc'), mod: xmlTag(m[1], 'lastmod'), i }))
        .filter((k) => /post/i.test(k.loc) && !NOT_POST.test(k.loc.replace(/posts?/gi, '')));
      // newest file first: latest lastmod, else the highest number (WordPress puts new posts in the last file)
      kids.sort((a, b) => b.mod.localeCompare(a.mod) || b.i - a.i);
      const out: { loc: string; mod: string }[] = [];
      for (const k of kids.slice(0, 2)) out.push(...(await urls(k.loc, 1).catch(() => [])));
      return out;
    }
    return [...xml.matchAll(/<url>([\s\S]*?)<\/url>/gi)].map((m) => ({ loc: xmlTag(m[1], 'loc'), mod: xmlTag(m[1], 'lastmod') }));
  };
  for (const u of [...new Set(cands)].slice(0, 6)) {
    let list: { loc: string; mod: string }[];
    try { list = await urls(u); } catch { continue; }
    list = list.filter((x) => /^https?:\/\//.test(x.loc) && slugWords(x.loc).split(' ').length >= 3);
    if (list.length < 5) continue;
    // newest first (no dates → the end of the file is the newest)
    const ordered = list.some((x) => x.mod) ? list.sort((a, b) => b.mod.localeCompare(a.mod)) : list.reverse();
    return ordered.slice(0, size).map((x) => {
      let id = x.loc;
      try { id = new URL(x.loc).pathname; } catch {}
      return { src: src.id, id, url: x.loc, title: slugWords(x.loc), modified: x.mod.slice(0, 19), guess: true };
    });
  }
  return [];
}

/** Newest posts of a source (recently changed first, so a job that moves on to "Admit Card" shows up again). */
export async function listNewest(src: SourceDef, size = LIST_SIZE): Promise<{ items: Listed[]; via: 'api' | 'rss' | 'sitemap' | 'home' }> {
  let apiErr = '';
  if (src.feed === 'api') {
    try {
      const r = await get(`${src.base}/wp-json/wp/v2/posts?per_page=${Math.min(100, size)}&orderby=modified&order=desc&_fields=id,link,title,modified,date`, 'application/json');
      const data = (await r.json().catch(() => null)) as { id: number; link: string; title?: { rendered?: string }; modified?: string; date?: string }[] | null;
      if (!Array.isArray(data)) throw new SourceError('data feed did not send a post list');
      const items = data
        .filter((p) => p && p.id && p.link)
        .map((p) => ({ src: src.id, id: String(p.id), url: p.link, title: decode(p.title?.rendered || ''), modified: p.modified || '', created: p.date || '' }));
      if (items.length) return { items, via: 'api' };
      apiErr = 'data feed was empty';
    } catch (e) { apiErr = (e as Error).message; }
  }

  if (src.feed === 'home') {
    try {
      const items = await homeLinks(src, size);
      if (!items.length) throw new SourceError('had no post links (layout changed?)');
      return { items, via: 'home' };
    } catch (e) {
      throw new SourceError(`${src.name}: home page ${(e as Error).message}`);
    }
  }

  // RSS (newest first). guid "?p=123" carries the same post id as the API; else the URL is the id.
  let feedErr = '';
  try {
    const r = await get(`${src.base}/feed/`, 'application/rss+xml,application/xml,text/xml');
    const xml = await capped(r, 400_000); // some feeds carry full posts (sarkariexam ≈ 1 MB) — the first items are enough
    const items: Listed[] = [];
    // only the small tags are read — descriptions / full content are skipped (keeps CPU low)
    for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
      const x = m[1];
      const tag = (n: string) => decode((x.match(new RegExp(`<${n}[^>]*>([\\s\\S]*?)</${n}>`)) || [])[1] || '');
      const url = tag('link');
      const id = (tag('guid').match(/[?&]p=(\d+)/) || [])[1] || (url.match(/-(\d{5,})\/?$/) || [])[1] || url;
      // pubDate = when they first posted it (news feeds have no edit date); `created` in India time like WordPress dates
      const when = Date.parse(tag('pubDate'));
      const ok = Number.isFinite(when);
      if (url) items.push({ src: src.id, id, url, title: tag('title'), modified: ok ? new Date(when).toISOString().slice(0, 19) : '', created: ok ? new Date(when + 330 * 60_000).toISOString().slice(0, 19) : '' });
      if (items.length >= size) break;
    }
    if (!items.length) throw new SourceError('feed had no posts');
    return { items, via: 'rss' };
  } catch (e) { feedErr = (e as Error).message; }

  // both feeds gone → their sitemap (search engines need it, so it survives redesigns and plugin changes)
  let mapErr = '';
  try {
    const items = await sitemapItems(src, size);
    if (items.length >= 5) return { items, via: 'sitemap' };
    throw new SourceError('had no post addresses');
  } catch (e) { mapErr = (e as Error).message; }

  // nothing else left (site moved off WordPress, feeds switched off …) → the links on their home page
  try {
    const items = await homeLinks(src, size);
    if (items.length >= 5) return { items, via: 'home' };
    throw new SourceError('had no post links');
  } catch (e) {
    throw new SourceError(`${src.name}: ${apiErr ? `${apiErr}; ` : ''}feed ${feedErr}; sitemap ${mapErr}; home page ${(e as Error).message}`);
  }
}

/** API post body (null when the site does not share it there). */
export async function apiBody(src: SourceDef, item: Listed): Promise<string | null> {
  if (!/^\d+$/.test(item.id) || src.feed !== 'api') return null;
  const url = `${src.base}/wp-json/wp/v2/posts/${item.id}?_fields=link,content`;
  type Body = { link?: string; content?: { rendered?: string } } | null;
  let j = (await (await get(url, 'application/json')).json().catch(() => null)) as Body;
  // GitHub: a site may answer its servers with a block/challenge page instead of the post → ask the Worker,
  // which keeps the body it already read (and can reach the site itself)
  if (!j?.content?.rendered && relay) {
    const via = await relay(url, AbortSignal.timeout(20_000)).catch(() => null);
    if (via?.ok) j = (await via.json().catch(() => null)) as Body;
  }
  if (j?.link) item.url = j.link; // newest URL
  const html = j?.content?.rendered || '';
  return html.length > 800 ? html : null;
}

/** HTML that holds the post's facts: the API body if the site shares it, else the post's own page. */
export async function postHtml(src: SourceDef, item: Listed): Promise<{ html: string; page: boolean; url: string }> {
  if (src.body === 'api') {
    try { const html = await apiBody(src, item); if (html) return { html, page: false, url: item.url }; }
    catch { /* fall through to the page */ }
  }
  const r = await get(item.url, 'text/html', 25_000);
  const final = new URL(r.url || item.url);
  // a dead post URL often redirects to their home page — that is not the post
  if (final.pathname === '/' && new URL(item.url).pathname !== '/') throw new SourceError('post page moved (redirects to home)');
  return { html: await r.text(), page: true, url: final.href };
}
