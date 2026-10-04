// Fetch pages / PDFs politely and turn them into text + link lists for the AI.
import type { CategoryKey } from '../../categories';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
export const MAX_BYTES = 6 * 1024 * 1024;

export type Fetched =
  | { kind: 'html'; url: string; html: string }
  | { kind: 'pdf'; url: string; bytes: ArrayBuffer };

export async function fetchDoc(url: string, ms = 15_000): Promise<Fetched> {
  if (!/^https?:\/\//i.test(url)) throw new Error('Link must start with http:// or https://');
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal, redirect: 'follow', headers: { 'user-agent': UA, accept: 'text/html,application/pdf,*/*', 'accept-language': 'en-IN,en;q=0.9' } });
    if (!r.ok) throw new Error(`Site answered ${r.status}`);
    const type = r.headers.get('content-type') || '';
    const len = Number(r.headers.get('content-length') || 0);
    if (len > MAX_BYTES) throw new Error('File is too big (over 6 MB)');
    if (/pdf/i.test(type) || /\.pdf(\?|$)/i.test(url)) {
      const bytes = await r.arrayBuffer();
      if (bytes.byteLength > MAX_BYTES) throw new Error('PDF is too big (over 6 MB)');
      return { kind: 'pdf', url: r.url || url, bytes };
    }
    const buf = await r.arrayBuffer();
    return { kind: 'html', url: r.url || url, html: new TextDecoder().decode(buf.slice(0, 700_000)) };
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw new Error('Site took too long to answer');
    throw e;
  } finally { clearTimeout(t); }
}

const ent = (s: string) =>
  s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));

export const clean = (s: string) => ent(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

export function htmlTitle(html: string) {
  return clean(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '');
}

/** Readable text with table structure kept (cells joined by " | "). */
export function htmlToText(html: string, max = 14_000) {
  const body = html
    .replace(/<(script|style|noscript|svg|nav|footer|header|form|iframe)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/(td|th)>/gi, ' | ')
    .replace(/<\/(tr|p|div|li|h[1-6]|br|section|table|ul|ol)>|<br\s*\/?>/gi, '\n');
  const text = ent(body.replace(/<[^>]+>/g, ' '))
    .split('\n')
    .map((l) => l.replace(/[ \t]+/g, ' ').replace(/(\| )+\|/g, '|').trim())
    .filter((l) => l.length > 1)
    .join('\n');
  return text.length > max ? text.slice(0, max) + '\n…' : text;
}

export type Link = { text: string; url: string };

export function extractLinks(html: string, base: string, cap = 400): Link[] {
  // Same URL can appear several times (menu + news list) → keep its most descriptive text.
  const byUrl = new Map<string, Link>();
  for (const m of html.matchAll(/<a\s[^>]*?href\s*=\s*["']([^"'#][^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let url: string;
    try { url = new URL(ent(m[1]).trim(), base).href; } catch { continue; }
    if (!/^https?:/i.test(url)) continue;
    const text = (clean(m[2]) || decodeURIComponent(url.split('/').pop() || '')).slice(0, 200);
    const prev = byUrl.get(url);
    if (!prev) {
      if (byUrl.size >= cap) break;
      byUrl.set(url, { text, url });
    } else if (text.length > prev.text.length && text.length <= 160) prev.text = text;
  }
  return [...byUrl.values()];
}

/* ---------- which category is this notice? ---------- */
const RULES: [CategoryKey, RegExp][] = [
  ['admit-card', /admit\s*card|hall\s*ticket|call\s*letter|e-?admit|city\s*intimation|exam\s*city/i],
  ['answer-key', /answer\s*key|response\s*sheet|objection|provisional\s*key/i],
  ['result', /\bresults?\b|merit\s*list|score\s*card|scorecard|cut[\s-]*off|final\s*selection|selected\s*candidates/i],
  ['syllabus', /syllabus|exam\s*pattern|scheme\s*of\s*exam/i],
  ['latest-jobs', /recruitment|vacanc|advertisement|advt|notification|online\s*form|apply\s*online|registration|\bposts?\b|notice\s*for\s*(the\s*)?(post|exam)/i],
];
export function guessCategory(text: string): CategoryKey | null {
  for (const [k, re] of RULES) if (re.test(text)) return k;
  return null;
}

/** A real notice mentions a year, a date, an advt number or a stage — generic menu links don't. */
const SPECIFIC = /20\d\d|\b\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\b|advt|adv\.|no\.\s*\d|phase|stage|tier|\bbatch\b|\bCRP\b|\bCEN\b|\bSRD\b|\bXVI?I?\b|\bpost\b/i;
const MENU = /^(home|about|contact|login|sign in|register now|faq|help|sitemap|rti|archive|more|view all|click here)$/i;

export type Candidate = { title: string; url: string; category: CategoryKey };

export function findNotices(links: Link[], pageUrl: string, onlyCategories?: CategoryKey[]): Candidate[] {
  const host = new URL(pageUrl).hostname.replace(/^www\./, '');
  const out: Candidate[] = [];
  for (const l of links) {
    const t = l.text.trim();
    if (t.length < 15 || MENU.test(t) || l.url === pageUrl) continue;
    if (t.length > 120 && !/\.pdf|\d/i.test(l.url)) continue; // long menu blobs
    const isPdf = /\.pdf(\?|$)/i.test(l.url);
    const cat = guessCategory(t) ?? (isPdf ? guessCategory(l.url) : null);
    if (!cat || (onlyCategories?.length && !onlyCategories.includes(cat))) continue;
    if (!SPECIFIC.test(t) && !(isPdf && SPECIFIC.test(l.url))) continue;
    let h = '';
    try { h = new URL(l.url).hostname.replace(/^www\./, ''); } catch { continue; }
    // stay on the official site or its government/organisation sub-domains
    if (!(h === host || h.endsWith('.' + host) || host.endsWith('.' + h.split('.').slice(-2).join('.')) || /\.(gov|nic)\.in$/.test(h))) continue;
    out.push({ title: t, url: l.url, category: cat });
  }
  return out;
}

export const normTitle = (s: string) => s.toLowerCase().replace(/[^a-z0-9\u0900-\u097f ]+/g, ' ').replace(/\b(the|of|for|and|2026|2025|2027|online|form|recruitment|notice|notification)\b/g, ' ').replace(/\s+/g, ' ').trim();

/** Rough similarity between two titles (0–1) so we don't draft what is already on the site. */
export function similar(a: string, b: string) {
  const x = new Set(normTitle(a).split(' ').filter((w) => w.length > 1));
  const y = new Set(normTitle(b).split(' ').filter((w) => w.length > 1));
  if (!x.size || !y.size) return 0;
  let n = 0;
  for (const w of x) if (y.has(w)) n++;
  return n / Math.min(x.size, y.size);
}
