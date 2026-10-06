// Homepage banner / ticker / hot boxes that can never show a dead link.
// Manual picks from Admin → Homepage come first, but only while their post is live (expired or deleted
// posts are dropped). Empty slots fill themselves with the newest posts, so every publish or auto-import
// (= a rebuild) refreshes the homepage with no admin work.
import { CATEGORY_MAP, type CategoryKey } from './categories';
import { daysLeft, urlOf, type Post } from './posts';

type Link = { label: string; url: string };
const POST_URL = /^\/(latest-jobs|admit-card|result|answer-key|syllabus)\/[^/?#]+/;
const norm = (u: string) => u.trim().replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase();

/** "SSC GD Constable Online Form 2026 for 25487 Post" → "SSC GD Constable Online Form 2026" */
export const shortTitle = (t: string, max = 48) => {
  const s = t.replace(/\s+for\s+[\d,]+\s+posts?\b.*$/i, '').replace(/\s*[|–-]?\s*(apply now|out now|released|link active)\s*$/i, '').trim();
  return s.length > max ? s.slice(0, max - 1).replace(/\s+\S*$/, '') + '…' : s;
};
const newest = (a: Post, b: Post) =>
  (b.data.publishDate || '').localeCompare(a.data.publishDate || '') || (b.data.liveAt || '').localeCompare(a.data.liveAt || '');
const dayMon = (iso: string) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export function homeFeed(live: Post[], settings: { alertBanner: { show: boolean; text: string; url: string }; ticker: { text: string; url: string }[]; hotLinks: Link[] }) {
  const liveUrls = new Set(live.map((p) => norm(urlOf(p))));
  // internal post links must point to a live post; everything else (tools, pages, official sites) is kept
  const ok = (u: string) => !!u && (!POST_URL.test(norm(u)) || liveUrls.has(norm(u)));
  const byNew = [...live].sort(newest);
  const openJobs = byNew.filter((p) => p.data.category === 'latest-jobs' && (daysLeft(p.data.keyDate) ?? -1) >= 0);

  /* banner: manual if its link works, else the newest open form (featured first) */
  const pick = openJobs.find((p) => p.data.featured) || openJobs[0];
  const banner = !settings.alertBanner.show ? null
    : settings.alertBanner.text && ok(settings.alertBanner.url) ? { text: settings.alertBanner.text, url: settings.alertBanner.url }
    : pick ? { text: `📢 ${shortTitle(pick.data.title, 70)} — Apply Before ${dayMon(pick.data.keyDate)}`, url: urlOf(pick) }
    : null;

  /* ticker: manual + "ticker" posts + newest updates, no duplicates */
  const seen = new Set<string>();
  const add = (text: string, url: string) => { const k = norm(url); if (seen.has(k) || !ok(url)) return null; seen.add(k); return { text, url }; };
  const ticker = [
    ...settings.ticker.map((t) => add(t.text, t.url)),
    ...byNew.filter((p) => p.data.ticker).slice(0, 8).map((p) => add(`${CATEGORY_MAP[p.data.category as CategoryKey]?.emoji ?? ''} ${shortTitle(p.data.title, 80)}`.trim(), urlOf(p))),
    ...byNew.slice(0, 12).map((p) => add(`${CATEGORY_MAP[p.data.category as CategoryKey]?.emoji ?? ''} ${shortTitle(p.data.title, 80)}`.trim(), urlOf(p))),
  ].filter((x): x is { text: string; url: string } => !!x).slice(0, 14);

  /* hot boxes: manual (if live) → featured → newest, mixing categories so every type gets a box */
  const used = new Set<string>();
  const hot: Link[] = [];
  const push = (label: string, url: string) => { const k = norm(url); if (hot.length >= 8 || used.has(k) || !ok(url)) return; used.add(k); hot.push({ label, url }); };
  settings.hotLinks.forEach((l) => push(l.label, l.url));
  byNew.filter((p) => p.data.featured).slice(0, 3).forEach((p) => push(shortTitle(p.data.title), urlOf(p)));
  const MIX: CategoryKey[] = ['latest-jobs', 'admit-card', 'result', 'latest-jobs', 'answer-key', 'admit-card', 'result', 'latest-jobs', 'syllabus'];
  const pools = new Map<string, Post[]>();
  for (const p of [...openJobs, ...byNew.filter((p) => p.data.category !== 'latest-jobs')]) {
    const c = p.data.category;
    if (!pools.has(c)) pools.set(c, []);
    pools.get(c)!.push(p);
  }
  for (let round = 0; hot.length < 8 && round < 4; round++) {
    for (const c of MIX) {
      const p = pools.get(c)?.find((x) => !used.has(norm(urlOf(x))));
      if (p) push(shortTitle(p.data.title), urlOf(p));
    }
  }
  byNew.forEach((p) => push(shortTitle(p.data.title), urlOf(p)));

  return { banner, ticker, hot };
}
