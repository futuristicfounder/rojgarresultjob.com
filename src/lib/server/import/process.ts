// One source post → one post for this site (or the reason it was skipped).
// Shared by the Cloudflare Worker (short posts) and GitHub Actions (long posts, scripts/gh-import.ts),
// so both follow exactly the same rules.
import { apiBody, decode, postHtml, srcOf, type Listed } from './sources';
import { articleOnly, parseFacts, type Parsed } from './parse';
import { buildPost, classify, sameItem, tidyTitle, withFallback, type Cat } from './build';

export type Item = Listed & { cat: Cat; title2: string; tries?: number; miss?: number }; // miss = GitHub runs that never reported (outage)
export type Built = { slug: string; data: Record<string, unknown> };
export type Outcome = { post: Built; fb?: boolean } | { reason: string; retry?: boolean; big?: boolean };

/** Skips that can mean "their page layout changed" (not "nothing to publish") → the backup reader tries. */
export const RECOVER = new Set(['no official link', 'no last date', 'page layout not recognised']);
/** Built, but an admit card without exam date (their dates box may have been renamed) → the backup reader looks too. */
const thin = (post: Built) => post.data.category === 'admit-card' && !post.data.keyDate;

/** "<source> <post id> <category>" — one source post can become one post per category (job → admit card → result). */
export const keyOf = (i: { src: string; id: string; cat: Cat }) => `${i.src} ${i.id} ${i.cat}`;
export const pathOf = (cat: Cat, slug: string) => `posts/${cat}/${slug}.json`;

/** Same exam already in this list of titles (same category)? */
export const isDup = (titles: { c: string; t: string }[], cat: Cat, title: string) => titles.some((x) => x.c === cat && sameItem(x.t, title));

const str = (v: unknown) => typeof v === 'string';
const strOpt = (v: unknown) => v === undefined || typeof v === 'string';
const strs = (v: unknown) => Array.isArray(v) && v.every(str);
const BLOCK: Record<string, (b: Record<string, any>) => boolean> = {
  table: (b) => str(b.title) && Array.isArray(b.rows) && b.rows.every(strs),
  text: (b) => strOpt(b.title) && str(b.body),
  notice: (b) => strOpt(b.title) && str(b.body),
  list: (b) => str(b.title) && strs(b.items),
  steps: (b) => str(b.title) && strs(b.items),
  links: (b) => str(b.title) && Array.isArray(b.items) && b.items.every((l: any) => l && str(l.label) && str(l.url) && (l.style === undefined || ['primary', 'secondary', 'pdf', 'video'].includes(l.style))),
};
/**
 * Same shape the site build expects (src/content.config.ts). One malformed post file would fail EVERY
 * site build after it, so a post that does not match is never published.
 */
export function validPost(d: Record<string, any> | null, cat: Cat) {
  if (!d || typeof d !== 'object' || d.category !== cat || !str(d.title) || !d.title.trim() || !str(d.publishDate)) return false;
  for (const k of ['shortDesc', 'org', 'vacancy', 'keyDate', 'expiryDate', 'updateDate', 'liveAt', 'banner', 'seoTitle', 'seoDesc', 'hinglish']) if (!strOpt(d[k])) return false;
  if (d.status !== undefined && d.status !== 'published' && d.status !== 'draft') return false;
  for (const k of ['featured', 'ticker']) if (d[k] !== undefined && typeof d[k] !== 'boolean') return false;
  if (d.tags !== undefined && !strs(d.tags)) return false;
  if (d.job !== undefined && (typeof d.job !== 'object' || !d.job || !['orgUrl', 'orgLogo', 'state', 'city'].every((k) => strOpt(d.job[k])))) return false;
  if (d.blocks !== undefined && !(Array.isArray(d.blocks) && d.blocks.every((b: any) => b && BLOCK[b.type]?.(b)))) return false;
  if (d.faqs !== undefined && !(Array.isArray(d.faqs) && d.faqs.every((f: any) => f && str(f.q) && str(f.a)))) return false;
  return true;
}

function build(facts: Parsed, item: Item): Outcome {
  try {
    const post = buildPost(facts, item.cat, item.title, item.modified, item.created);
    return typeof post === 'string' ? { reason: post } : { post };
  } catch (e) {
    console.error('import build', item.url, (e as Error).message);
    return { reason: 'page layout not recognised' };
  }
}

/**
 * Page → post. `full` (GitHub, no CPU limit): when the normal reader finds too little, the backup reader
 * (any layout, see parse.ts backupFacts) fills the gaps — `fb` marks such posts.
 */
export async function fromHtml(html: string, item: Item, full = false): Promise<Outcome> {
  let facts: Parsed | null = null;
  try { facts = await parseFacts(html); }
  catch (e) { console.error('import parse', item.url, (e as Error).message); }
  const first: Outcome = facts ? build(facts, item) : { reason: 'page layout not recognised' };
  if (!full || !('reason' in first ? RECOVER.has(first.reason) : thin(first.post))) return first;
  try {
    const { parsed, used } = withFallback(facts || { tables: [], links: [] }, html, item.cat);
    if (!used) return first;
    const second = build(parsed, item);
    if ('post' in second) return 'post' in first && thin(second.post) ? first : { ...second, fb: true };
    // the backup reader found the exam date and it is over → that is the right answer
    return 'post' in first && second.reason === 'exam over' ? second : first;
  } catch (e) {
    console.error('import backup', item.url, (e as Error).message);
    return first;
  }
}

/**
 * Worker version: only the small API body is used. Anything else (site hides the body, body too big,
 * site hiccup) comes back as `big` → handed to GitHub, which has no CPU limit.
 */
export async function processShort(item: Item, maxBytes: number): Promise<Outcome & { bytes?: number; body?: string }> {
  const src = srcOf(item.src);
  if (!src) return { reason: 'unknown source' };
  let html: string | null = null;
  try { html = await apiBody(src, item); } catch { /* → GitHub reads the page */ }
  // `body`: the API body the Worker already has → kept for GitHub (some sites block GitHub's servers)
  if (!html || html.length > maxBytes) return { reason: 'needs GitHub', big: true, bytes: html?.length || 0, ...(html ? { body: html } : {}) };
  const r = await fromHtml(html, item);
  // too little in the API body → GitHub reads the full page, with the backup reader too (no CPU limit there)
  if ('reason' in r ? RECOVER.has(r.reason) : thin(r.post)) return { reason: 'needs GitHub', big: true, bytes: html.length, body: html };
  return { ...r, bytes: html.length };
}

/** GitHub version: API body or the full web page, no size limit. */
export async function processFull(item: Item): Promise<Outcome> {
  const src = srcOf(item.src);
  if (!src) return { reason: 'unknown source' };
  let got: Awaited<ReturnType<typeof postHtml>>;
  try { got = await postHtml(src, item); }
  catch (e) {
    const moved = /moved/.test((e as Error).message);
    console.error('import page', item.url, (e as Error).message);
    return { reason: moved ? 'source page moved' : 'source page did not open', retry: !moved };
  }
  // found through the sitemap: the list only had the address → the page's own title (same category only)
  if (item.guess) {
    const t = tidyTitle(decode(
      got.html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)/i)?.[1]
      || got.html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]
      || got.html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || ''));
    if (t.length >= 12 && classify(t) === item.cat) item = { ...item, title: t };
  }
  return fromHtml(got.page ? articleOnly(got.html) : got.html, item, true);
}
