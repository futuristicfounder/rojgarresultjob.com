// Auto-import: new posts from other job sites (facts only, own wording) → this site, by itself.
//
// Two lanes, so the free Cloudflare plan's 10 ms CPU limit is never a problem:
//  • Cloudflare Worker (every 5 min, tiny steps): reads each site's newest-post list (small JSON) and builds
//    SHORT posts itself — result / admit card / answer key whose body the site's API sends (a few KB).
//  • GitHub Actions (no CPU limit): LONG posts — job forms with big vacancy/eligibility tables, syllabus, sites
//    that only have full web pages, and anything the Worker could not finish. The Worker starts a run with a
//    list of items (scripts/gh-import.ts runs the SAME parser), and the run sends finished posts back to
//    /api/import/hook, checked with a one-time code. GitHub never commits.
//  • Only the Worker publishes: everything waiting goes live in ONE commit (= one site rebuild), at most once
//    per `gapMin` minutes, so the free build minutes last the month.
//
// Built to keep running when the source sites change:
//  • Lists come from each site's WordPress data feed (RSS as backup / for non-WordPress sites).
//  • The category is decided from the post title (Online Form → job, Admit Card → admit card …).
//  • The same exam on several sites becomes ONE post (title match), and nothing already on this site —
//    or deleted by you — is ever written again (checked again right before publishing).
//  • A site that fails is retried later with growing pauses; the other sites keep importing.
//  • Their page redesigned? A backup reader that ignores page structure fills the gaps (GitHub lane), and the
//    admin log warns early. A list feed gone? RSS, then the links on their home page.
//  • Rules changed (RULES below) or "Re-check missed posts" pressed → GitHub reads the last few days of every
//    site once more, so posts missed by an old rule still come in.
//
// R2 (no database): _import/state.json (small), _import/pending/<cat>/<slug>.json (finished posts waiting to go
// live), _import/inbox/* (reports from GitHub runs), _import/gone.json (posts you deleted).
import { buildStatus, commitChanges, dispatchWorkflow, emptyCommit, type Change, type GhEnv } from './github';
import { notifyGoogle, rememberTold, jobUrl, type IndexEnv } from './indexing';
import { queueIndexNow } from './indexnow';
import { queuePush, type PushEnv } from './push';
import { SOURCES, fetchSource, listNewest, slugWords, srcOf, type Listed, type SourceDef } from './import/sources';
import { classify, cleanTitle, slugOf, tidyTitle, todayIst, type Cat } from './import/build';
import { isDup, keyOf, pathOf, processShort, validPost, type Built, type Item } from './import/process';

export interface ImportEnv extends GhEnv, IndexEnv, PushEnv { ASSETS: Fetcher; MEDIA?: R2Bucket; SITE_URL?: string }

type Log = { at: string; type: 'added' | 'published' | 'error' | 'info'; msg: string; n?: number };
// unread = posts in a row whose page gave no facts/links (their layout changed?) → admin alarm
// fb = posts in a row read only by the backup reader (their layout changed, still importing) → early warning
// lastNew / quiet = last time the list had a new post / "no new posts for a day" already logged
// downSince = first failed read of an outage (back after a long one → automatic catch-up re-check)
// gap = last list was all newer than the cursor (site posted more than one list holds) → next read takes 100
type Health = { ok?: boolean; at?: string; error?: string; fails?: number; next?: number; via?: string; found?: number; unread?: number; fb?: number; lastNew?: string; quiet?: boolean; downSince?: number; gap?: boolean; focusAt?: string; focusMsg?: string; unknown?: number; host?: string };
// unknown = reads in a row where none of many new titles fit a category (their title style changed?) → alarm,
//   and from then on the post address is used as a second hint; host = the site moved to this domain
type GhRun = { nonce: string; at: number; items: Item[]; lists?: string[]; rc?: boolean }; // lists = sources the Worker could not read → GitHub reads them; rc = re-check run
export interface ImportState {
  v: 3;
  enabled: boolean;
  off: string[]; // sources you switched off
  gapMin: number; // minutes between auto publishes (each publish = one site rebuild)
  seen: string[]; // hashes of keyOf(): done for good (imported, duplicate, already on your site)
  cursor: Record<string, string>; // "<src>:<api|rss>" → newest `modified` already looked at
  made: string[]; // post files auto import created (never written twice)
  recent: { c: Cat; t: string; at: number }[]; // titles published lately (site build may not have them yet)
  queue: Item[]; // short posts for the Worker
  ghQueue: Item[]; // long posts waiting for the next GitHub run
  gh?: GhRun; // GitHub run in progress
  ghLast?: { at: string; ok: boolean; msg: string; next?: number };
  inflight: Item[];
  srcIdx: number;
  sources: Record<string, Health>;
  lastRun?: string;
  lastCommit?: string;
  pubFails?: number; // publishes failed in a row (GitHub down, token expired …)
  pubNext?: number; // no publish try before this time, so a failing publish never blocks reading new posts
  built?: { sha: string; at: number; retried?: boolean }; // last publish commit, until its site build is seen to succeed
  lock?: number;
  rules?: number; // RULES this state last ran with
  bodies?: boolean; // saved API bodies are waiting in BODY (cleared once GitHub has nothing left to read)
  recheck?: number; // asked: GitHub re-reads the last RECHECK_DAYS of every site (once)
  ghFails?: number; // GitHub runs in a row that failed / never reported → at GH_DOWN Cloudflare takes over what it can
  cfTried?: string[]; // keys Cloudflare already tried while GitHub was down (too big for it → they wait for GitHub)
  focus?: { id: string; back: number; runs: number }; // focus check in progress (see focusStep)
  focusIdx?: number; // next site in turn for a focus check
  focusAt?: number; // last focus check started
  tried?: string[]; // hashes of key + source edit date: finished with nothing to publish (form closed …)
  fails: Record<string, number>;
  log: Log[];
}

const KEY = '_import/state.json';
const GONE = '_import/gone.json';
const PENDING = '_import/pending/';
const INBOX = '_import/inbox/';
// API bodies the Worker read for a long post → GitHub gets them through the relay (the source may block GitHub)
const BODY = '_import/body/';
const bodyKey = (src: string, id: string) => `${BODY}${src}-${id}.json`;
const SHORT = new Set<Cat>(['result', 'admit-card', 'answer-key']);
const POLL = { cron: 2, manual: SOURCES.length }; // lists read per run
const CF_BUILD = { cron: 4, manual: 8 }; // short posts claimed per run …
const CF_BYTES = { cron: 30_000, manual: 60_000 }; // … but only this much HTML is parsed per run
const CF_MAX_BYTES = 40_000; // one bigger body → GitHub
const GH_GAP = 45 * 60_000; // ≥ 45 min between GitHub runs (free 2000 min/month) …
const GH_GAP_BUSY = 25 * 60_000; // … 25 min while a big backlog waits (still < 1800 runs-min/month worst case)
const GH_BUSY = 80; // backlog size that counts as big
const GH_KEEP = 300; // backlog cap (was 150 and cut the NEWEST items)
const GH_BATCH = 40; // ~1 min of GitHub time
const GH_TIMEOUT = 40 * 60_000; // a run that never reported back
const GH_GAP_RETRY = 15 * 60_000; // next try after such a run (× runs failed in a row, max 1 h; a run GitHub never starts costs no minutes)
const ghRetry = (s: { ghFails?: number }) => GH_GAP_RETRY * Math.min(4, Math.max(1, s.ghFails || 1));
// GitHub outage: posts are KEPT. Retries slow down (15, 30, 45, 60 min) and a post is only let go after ~3 days
// of misses — by then the automatic catch-up re-check (after GitHub is back) brings in anything still open.
const GH_MAX_MISS = 72;
const GH_DOWN = 2; // failed GitHub runs in a row = "GitHub is down" → Cloudflare builds the posts it can itself
const CF_TAKEOVER = 2; // … at most this many waiting long posts per 5-min run (10 ms CPU)
const CATCH_UP_AFTER = 30 * 60_000; // a site / GitHub / the cron itself out this long → catch-up re-check once it is back
const MAX_PER_COMMIT = 10;
// focus check: one site in turn gets a deep look every 40 min (7 sites → each about every 4-5 h)
const FOCUS_EVERY = 40 * 60_000;
const FOCUS_MAX_RUNS = 6; // a deep look spread over at most this many 5-min runs (CPU budget)
// fast posting: a big backlog (after an outage) goes out in bigger batches and shorter gaps — the number of
// site builds (Cloudflare build minutes) stays the same or drops, posts just wait less
const FAST_BACKLOG = 20;
const FAST_PER_COMMIT = 20;
const FAST_GAP_MIN = 20;
const BUILD_WAIT = 8 * 60_000; // a site build takes ~2 min → look at it after 8
const BUILD_GIVE_UP = 90 * 60_000; // status still unknown / running after this → stop watching
// skip reasons that mean "their page could not be read" (not "nothing to publish") — even by the backup reader
const UNREAD = new Set(['no official link', 'page layout not recognised', 'no last date']);
const UNREAD_ALARM = 6; // posts in a row
const FB_ALARM = 3; // posts in a row that only the backup reader could read
const UNKNOWN_ALARM = 3; // reads in a row with ≥ UNKNOWN_MIN new titles and none recognised
const UNKNOWN_MIN = 8;
const QUIET_MS = 24 * 3600_000; // a reachable site with no new post for this long → its list may have changed
const MAX_CHECKS = 25; // new list items checked per site per run (title match vs all posts ≈ 0.2 ms each, CPU limit)
// … and for ALL sites of one run together: with 7 sites, two brand-new lists in one run must not pass the 10 ms
// CPU limit (a killed run saves nothing and would be killed again every 5 min). What is left waits for the next run.
const RUN_CHECKS = { cron: 12, manual: 25 }; // ~0.4 ms each when the Worker starts cold → ~5 ms; 144 checks an hour is plenty
// Bump when the reader / same-exam rules change: the last RECHECK_DAYS of every site are then read once more,
// so posts an old rule missed still come in (posts already on the site are skipped before any page is opened).
// 2 = backup reader for redesigned pages; "UPCAR 2026" no longer matches every "UP …" title; 3 = long posts GitHub could not open (source blocks it) read again;
// 4 = walk-in jobs + "last date for receipt of applications" (skipped before as "no last date"), "Categories" = "Category"
const RULES = 4;
const RECHECK_DAYS = 4;
// moving to a RULES version: posts an old rule wrongly marked "done" (hashes of keyOf) get another chance
const UNSEE: Record<number, string[]> = {
  // sarkariresult.com UP Mathura / Ayodhya / Rampur ECCE Educator forms, taken for "UPCAR Recruitment 2026"
  2: ['22ys0q16zck', 'fdb0s58tva', 'n8ybygg14q'],
};

/**
 * Every finished post counts for its site: a run of unreadable posts = their page layout changed.
 * `fb`: true = only the backup reader could read it, false = the normal reader did (undefined = unknown).
 */
function noteRead(s: ImportState, srcId: string, ok: boolean, fb?: boolean) {
  const h = s.sources[srcId];
  const src = srcOf(srcId);
  if (!h || !src) return;
  if (ok && fb) {
    h.fb = (h.fb || 0) + 1;
    if (h.fb === FB_ALARM) log(s, 'error', `${src.name}: their page layout changed — posts still come in through the backup reader (fewer details, e.g. no vacancy table). Tell Claude to update the main reader for this site.`);
  } else if (ok && fb === false) {
    if ((h.fb || 0) >= FB_ALARM) log(s, 'info', `${src.name}: the main reader works again`);
    h.fb = 0;
  }
  if (ok) {
    if ((h.unread || 0) >= UNREAD_ALARM) log(s, 'info', `${src.name}: posts are read fine again`);
    h.unread = 0;
    return;
  }
  h.unread = (h.unread || 0) + 1;
  if (h.unread === UNREAD_ALARM) log(s, 'error', `${src.name}: the last ${UNREAD_ALARM} posts had no readable facts/official links — their page layout may have changed. Other sites keep importing.`);
}
const readOk = (reason: string) => (UNREAD.has(reason) ? false : reason === 'already on your site' || reason === 'exam over' ? true : null);
export const GAP_CHOICES = [20, 40, 60, 120];
const JSON_META = { httpMetadata: { contentType: 'application/json' } };

/** 53-bit string hash → short base36 id (keeps the "seen" list small and fast to load). */
function hash(str: string) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
/**
 * Next GitHub batch: mostly the newest notices (they matter most), plus the longest-waiting ones so items
 * without a date (home-page sources) are never starved. Takes them out of the queue.
 */
function takeBatch(s: ImportState) {
  const old = s.ghQueue.slice(0, Math.min(10, GH_BATCH));
  const rest = s.ghQueue.slice(old.length).sort((a, b) => (b.modified || '').localeCompare(a.modified || ''));
  const batch = [...old, ...rest.slice(0, GH_BATCH - old.length)];
  const picked = new Set(batch);
  s.ghQueue = s.ghQueue.filter((x) => !picked.has(x));
  return batch;
}
const laneOf = (it: Item) => (SHORT.has(it.cat) && srcOf(it.src)?.body === 'api' && !it.tries ? 'cf' : 'gh');

/* ---------------- state ---------------- */
const fresh = (): ImportState => ({ v: 3, enabled: true, off: [], gapMin: 40, seen: [], cursor: {}, made: [], recent: [], queue: [], ghQueue: [], inflight: [], srcIdx: 0, sources: {}, fails: {}, log: [] });

export async function getImportState(env: ImportEnv): Promise<ImportState> {
  let raw: Record<string, any> | null = null;
  try { raw = (await (await env.MEDIA?.get(KEY))?.json()) as Record<string, any> | null; } catch {}
  if (!raw) return fresh();
  if (raw.v === 3) {
    const s = { ...fresh(), ...raw } as ImportState;
    // sites removed from SOURCES: their waiting items go (finished posts in the pending folder still publish)
    const known = (q: Item[]) => q.filter((i) => srcOf(i.src));
    s.queue = known(s.queue);
    s.ghQueue = known(s.ghQueue);
    s.inflight = known(s.inflight);
    for (const id of Object.keys(s.sources)) if (!srcOf(id)) delete s.sources[id];
    for (const k of Object.keys(s.cursor)) if (!srcOf(k.split(':')[0])) delete s.cursor[k];
    s.off = s.off.filter((id) => srcOf(id));
    return s;
  }
  // older version: keep the switch, log, last publish time; finished posts move to the pending folder
  const s = fresh();
  s.enabled = raw.enabled !== false;
  s.lastCommit = raw.lastCommit;
  s.lastRun = raw.lastRun;
  s.log = Array.isArray(raw.log) ? raw.log.slice(-30) : [];
  if (Array.isArray(raw.made)) s.made = raw.made.slice(-500);
  for (const p of Array.isArray(raw.pending) ? raw.pending : []) {
    if (p?.path && p?.data) await putPending(env, p.path, p.title, p.src || 'rr', '', p.data).catch(() => undefined);
  }
  log(s, 'info', `Upgraded: ${SOURCES.length} sources; short posts on Cloudflare, long posts on GitHub.`);
  return s;
}
function trim(s: ImportState) {
  s.seen = [...new Set(s.seen)].slice(-5000);
  s.made = [...new Set(s.made)].slice(-500);
  if (s.tried) s.tried = [...new Set(s.tried)].slice(-3000);
  const old = Date.now() - 3 * 86_400_000;
  s.recent = s.recent.filter((r) => r.at > old).slice(-200);
  if (s.queue.length > 40) s.ghQueue.push(...s.queue.splice(40)); // too many for Cloudflare → GitHub does the rest
  s.ghQueue = s.ghQueue.slice(-GH_KEEP); // queue order: the longest-waiting are dropped first
  s.log = s.log.slice(-60);
  for (const k of Object.keys(s.fails).slice(0, -200)) delete s.fails[k];
}
const saveState = (env: ImportEnv, s: ImportState) => { trim(s); return env.MEDIA!.put(KEY, JSON.stringify(s), JSON_META); };
/** Same message again → counted on the last line instead of filling the log. */
function log(s: ImportState, type: Log['type'], msg: string) {
  const last = s.log.at(-1);
  if (last && last.type === type && last.msg === msg) { last.n = (last.n || 1) + 1; last.at = new Date().toISOString(); return; }
  s.log.push({ at: new Date().toISOString(), type, msg });
}

export async function setImportEnabled(env: ImportEnv, enabled: boolean) {
  const s = await getImportState(env);
  s.enabled = enabled;
  log(s, 'info', enabled ? 'Auto import turned ON' : 'Auto import turned OFF');
  await saveState(env, s);
  return s;
}
export async function setSourceEnabled(env: ImportEnv, id: string, on: boolean) {
  const src = srcOf(id);
  if (!src) throw new Error('Unknown source');
  const s = await getImportState(env);
  s.off = on ? s.off.filter((x) => x !== id) : [...new Set([...s.off, id])];
  if (!on) { s.queue = s.queue.filter((q) => q.src !== id); s.ghQueue = s.ghQueue.filter((q) => q.src !== id); }
  if (on && s.sources[id]) s.sources[id] = { ...s.sources[id], next: 0, fails: 0 };
  log(s, 'info', `${src.name} turned ${on ? 'ON' : 'OFF'}`);
  await saveState(env, s);
}
/** Admin "Re-check missed posts": GitHub reads the last few days of every site once more, now. */
export async function requestRecheck(env: ImportEnv) {
  const s = await getImportState(env);
  s.recheck = Date.now();
  log(s, 'info', `Re-check of the last ${RECHECK_DAYS} days asked from the admin`);
  await saveState(env, s);
  return runImport(env, 'manual');
}
export async function setPublishGap(env: ImportEnv, min: number) {
  if (!GAP_CHOICES.includes(min)) throw new Error('Pick one of: ' + GAP_CHOICES.join(', '));
  const s = await getImportState(env);
  s.gapMin = min;
  log(s, 'info', `New posts now go live at most every ${min} min`);
  await saveState(env, s);
}

/* ---------------- finished posts waiting to go live ---------------- */
// d = launch day (the post's publishDate) → today's launches go live first
type Pending = { key: string; path: string; title: string; cat: Cat; src: string; at: number; d: string };
async function putPending(env: ImportEnv, path: string, title: string, src: string, k: string, data: unknown) {
  const d = String((data as { publishDate?: unknown })?.publishDate || '');
  await env.MEDIA!.put(PENDING + path.replace(/^posts\//, ''), JSON.stringify(data), {
    ...JSON_META,
    customMetadata: { t: encodeURIComponent(title), s: src, k: encodeURIComponent(k), d },
  });
}
async function listPending(env: ImportEnv): Promise<Pending[]> {
  const out: Pending[] = [];
  const r = await env.MEDIA!.list({ prefix: PENDING, limit: 200, include: ['customMetadata'] });
  for (const o of r.objects) {
    const path = 'posts/' + o.key.slice(PENDING.length);
    const m = o.customMetadata || {};
    out.push({ key: o.key, path, cat: path.split('/')[1] as Cat, title: decodeURIComponent(m.t || ''), src: m.s || '', at: +o.uploaded, d: m.d || '' });
  }
  // oldest-found first → the newest-found post gets the latest liveAt and lists on top
  return out.sort((a, b) => a.at - b.at);
}

/** What the admin card shows. */
export async function importStatus(env: ImportEnv) {
  const s = await getImportState(env);
  const pending = env.MEDIA ? await listPending(env).catch(() => []) : [];
  return {
    enabled: s.enabled,
    lastRun: s.lastRun,
    lastCommit: s.lastCommit,
    gapMin: s.gapMin,
    gapChoices: GAP_CHOICES,
    pending: pending.map((p) => p.title),
    queued: s.queue.length,
    ghQueued: s.ghQueue.length,
    gh: s.gh ? { at: new Date(s.gh.at).toISOString(), items: s.gh.items.length } : null,
    ghLast: s.ghLast,
    recheck: !!s.recheck,
    log: s.log,
    // full lists for the admin "See full list" window
    lists: {
      pending: pending.map((p) => ({ t: p.title, c: p.cat, s: srcOf(p.src)?.name || '' })),
      queue: [...s.queue, ...s.inflight].map((i) => ({ t: i.title2 || i.title, c: i.cat, s: srcOf(i.src)?.name || '', u: i.url })),
      gh: [...(s.gh?.items || []), ...s.ghQueue].map((i) => ({ t: i.title2 || i.title, c: i.cat, s: srcOf(i.src)?.name || '', u: i.url })),
      published: [...s.recent].reverse().map((r) => ({ t: r.t, c: r.c, at: new Date(r.at).toISOString() })),
    },
    sources: SOURCES.map((x) => ({ id: x.id, name: x.name, on: !s.off.includes(x.id), lane: x.body === 'api' ? 'both' : 'github', ...s.sources[x.id], focusNow: s.focus?.id === x.id })),
  };
}

/** Posts you deleted (admin or daily cleanup) — auto import never brings them back. */
export async function rememberGone(env: { MEDIA?: R2Bucket }, paths: string[]) {
  const list = paths.filter((p) => p.startsWith('posts/'));
  if (!env.MEDIA || !list.length) return;
  let gone: string[] = [];
  try { gone = ((await (await env.MEDIA.get(GONE))?.json()) as string[]) || []; } catch {}
  await env.MEDIA.put(GONE, JSON.stringify([...new Set([...gone, ...list])].slice(-4000)), JSON_META);
  // a waiting auto-import post with that name is dropped too
  await Promise.all(list.map((p) => env.MEDIA!.delete(PENDING + p.replace(/^posts\//, '')).catch(() => undefined)));
}

/* ---------------- what is already on the site ---------------- */
type Known = { paths: Set<string>; titles: { c: string; t: string }[] };
async function siteIndex(env: ImportEnv, origin: string, s: ImportState, pending: Pending[]): Promise<Known> {
  const paths = new Set<string>([...s.made, ...pending.map((p) => p.path)]);
  const titles: Known['titles'] = [...s.recent, ...pending.map((p) => ({ c: p.cat, t: p.title }))];
  try {
    const r = await env.ASSETS.fetch(new Request(`${origin}/admin-data/titles.json`));
    if (r.ok) for (const [p, t] of ((await r.json()) as { posts: [string, string][] }).posts) { paths.add(p); titles.push({ c: p.split('/')[1], t }); }
  } catch {}
  try { for (const p of ((await (await env.MEDIA!.get(GONE))?.json()) as string[]) || []) paths.add(p); } catch {}
  return { paths, titles };
}

/* ---------------- reading source lists ---------------- */
function dueSources(s: ImportState, n: number): SourceDef[] {
  const out: SourceDef[] = [];
  for (let i = 0; i < SOURCES.length && out.length < n; i++) {
    const src = SOURCES[(s.srcIdx + i) % SOURCES.length];
    const h = s.sources[src.id];
    if (s.off.includes(src.id) || (h?.next && h.next > Date.now())) continue;
    out.push(src);
  }
  if (out.length) s.srcIdx = (SOURCES.indexOf(out.at(-1)!) + 1) % SOURCES.length;
  return out;
}

/**
 * Read one source's newest list and queue what is new for this site (no post page is opened here).
 * `deep` (focus check): its 100 newest are looked at again, not only what changed since the last look, so a
 * post lost on the way (failed reads, a run cut off, an outage) comes back. Returns null if the list failed;
 * `done` = every listed post was looked at (false = the CPU budget ran out, the next run goes on).
 */
async function refill(s: ImportState, src: SourceDef, known: Known, budget: { left: number }, deep = false): Promise<{ done: boolean; back: number } | null> {
  const h: Health = (s.sources[src.id] ??= {});
  let list: Awaited<ReturnType<typeof listNewest>>;
  if (deep) {
    try { list = await listNewest(src, 100); }
    catch { return null; } // the normal reads keep track of a site that is down
    return lookAt(s, src, list.items.slice().reverse(), known, budget, true);
  }
  h.at = new Date().toISOString();
  const size = h.gap ? 100 : 30;
  try { list = await listNewest(src, size); }
  catch (e) {
    h.ok = false;
    h.downSince ??= Date.now();
    h.fails = (h.fails || 0) + 1;
    h.error = (e as Error).message.slice(0, 200);
    h.next = Date.now() + Math.min(6 * 60, 10 * 2 ** (h.fails - 1)) * 60_000; // 10 min, 20, 40 … max 6 h
    log(s, 'error', `${src.name} could not be read — will try again later (${h.error})`);
    return null;
  }
  if (h.ok === false) {
    // out for a while: GitHub reads its lists meanwhile, but a catch-up re-check makes sure nothing slipped through
    const long = h.downSince && Date.now() - h.downSince >= CATCH_UP_AFTER;
    if (long) s.recheck ??= Date.now();
    log(s, 'info', `${src.name} is reachable again${long ? ` — catching up: its last ${RECHECK_DAYS} days are checked once more` : ''}`);
  }
  Object.assign(h, { ok: true, fails: 0, error: '', next: 0, via: list.via, downSince: undefined });
  const ck = `${src.id}:${list.via}`;
  const cur = s.cursor[ck] || '';
  // anything not changed since the last look was handled then; the rest oldest first, so a run that stops
  // early (MAX_CHECKS) leaves the cursor right before what is left
  const fresh = list.items.filter((it) => !(cur && it.modified && it.modified <= cur)).reverse();
  // every listed post is newer than what we saw last → more came out than one list holds: read 100 next time
  // (the WordPress data feed only; news feeds have a fixed size → the catch-up re-check covers those)
  const wasGap = h.gap;
  const allNew = list.via === 'api' && !!cur && list.items.length >= size && list.items.every((it) => it.modified && it.modified > cur);
  h.gap = allNew && size < 100;
  if (h.gap && !wasGap) log(s, 'info', `${src.name} posted a lot since the last look — reading its 100 newest next time`);
  if (allNew && size >= 100) s.recheck ??= Date.now(); // even 100 is not enough → GitHub reads its last days
  const r = lookAt(s, src, fresh, known, budget, false);
  if (r.newest > cur) s.cursor[ck] = r.newest;
  // many new titles and not one fits a category, again and again → they changed how they word titles
  if (fresh.length >= UNKNOWN_MIN && !r.found && r.done) {
    h.unknown = (h.unknown || 0) + 1;
    if (h.unknown === UNKNOWN_ALARM) log(s, 'error', `${src.name}: its new post titles are no longer recognised (job / admit card / result …) — their title style may have changed. Using the post addresses as a backup hint; tell Claude to check this site.`);
  } else if (r.found) {
    if ((h.unknown || 0) >= UNKNOWN_ALARM) log(s, 'info', `${src.name}: post titles are recognised again`);
    h.unknown = 0;
  }
  // most post links on another domain → the site moved: follow it (also allowed for the GitHub page relay)
  const hostOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
  const base = hostOf(src.base);
  const hosts = list.items.map((i) => hostOf(i.url)).filter(Boolean);
  const moved = hosts.filter((x) => x !== base);
  const to = moved.length * 2 > hosts.length ? moved.sort((a, b) => moved.filter((x) => x === b).length - moved.filter((x) => x === a).length)[0] : undefined;
  if (to !== h.host) { log(s, 'info', to ? `${src.name} moved to ${to} — following it automatically` : `${src.name} is back on its own domain`); h.host = to; }
  const found = r.found;
  h.found = found;
  // a reachable site that lists nothing new for a whole day: maybe it changed how it lists posts
  const now = new Date().toISOString();
  if (found) {
    if (h.quiet) log(s, 'info', `${src.name}: new posts are coming again`);
    h.lastNew = now;
    h.quiet = false;
  } else {
    h.lastNew ??= now;
    if (!h.quiet && Date.now() - Date.parse(h.lastNew) > QUIET_MS) {
      h.quiet = true;
      log(s, 'error', `${src.name}: no new job posts for 24 h — the site may be quiet, or it changed how it lists posts. Other sites keep importing.`);
    }
  }
  return { done: r.done, back: r.back };
}

/** Listed posts (oldest first) → the ones this site needs go to a queue. `deep`: also posts looked at before. */
function lookAt(s: ImportState, src: SourceDef, items: Listed[], known: Known, budget: { left: number }, deep: boolean) {
  const year = +todayIst().slice(0, 4);
  const seen = new Set(s.seen);
  const tried = new Set(s.tried || []);
  const queued = new Set([...s.queue, ...s.ghQueue, ...s.inflight, ...(s.gh?.items || [])].map(keyOf));
  let newest = '';
  let found = 0;
  let checks = 0;
  let back = 0;
  let done = true;
  const byUrl = (s.sources[src.id]?.unknown || 0) >= UNKNOWN_ALARM;
  for (const it of items) {
    if ((!deep && checks >= MAX_CHECKS) || budget.left <= 0) { done = false; break; }
    if (it.modified > newest) newest = it.modified;
    let title = src.messy || it.guess ? tidyTitle(it.title) : it.title;
    let cat = classify(title);
    // their title style changed (alarm on) → the post address often still says what it is ("…-admit-card-2026")
    if (!cat && byUrl) { const t = slugWords(it.url); cat = classify(t); if (cat) title = /\b20\d\d\b/.test(title) ? title : t; }
    if (!cat) continue; // schemes, admissions, news … not for this site
    found++;
    const k = keyOf({ ...it, cat });
    // tried = finished before with "nothing to publish" (form closed, exam over …) and not edited since
    if (seen.has(hash(k)) || queued.has(k) || tried.has(triedKey(k, it.modified))) continue;
    const title2 = cleanTitle(title, cat);
    const years = (title2.match(/\b20\d\d\b/g) || []).map(Number);
    if (years.length && Math.max(...years) < year) continue; // old exam cycle
    checks++;
    budget.left--;
    if (known.paths.has(pathOf(cat, slugOf(title2))) || isDup(known.titles, cat, title2)) { s.seen.push(hash(k)); continue; }
    const item: Item = { ...it, title, cat, title2 };
    (laneOf(item) === 'cf' ? s.queue : s.ghQueue).push(item);
    queued.add(k);
    if (deep) back++;
  }
  return { newest, found, back, done };
}
const triedKey = (k: string, modified: string) => hash(`${k} ${modified || ''}`);
/** A post finished with "nothing to publish" → a focus check skips it until the source edits it. */
function noteTried(s: ImportState, it: { src: string; id: string; cat: Cat; modified: string } | undefined, reason: string) {
  if (!it || UNREAD.has(reason) || /needs github|did not open|moved|unknown source/i.test(reason)) return; // unread / failed reads get another chance
  (s.tried ??= []).push(triedKey(keyOf(it), it.modified));
}

/**
 * Focus check: every FOCUS_EVERY one site (in turn) gets a deep look — its 100 newest posts checked again
 * against this site. The normal 5-min reads stay as they are (every site every ~15-20 min); this only
 * catches posts lost on the way. Spread over a few runs when the CPU budget runs out.
 */
async function focusStep(s: ImportState, known: Known, budget: { left: number }) {
  const usable = (id: string) => !s.off.includes(id) && s.sources[id]?.ok !== false;
  if (!s.focus) {
    if (s.focusAt && Date.now() - s.focusAt < FOCUS_EVERY) return;
    for (let i = 0; i < SOURCES.length; i++) {
      const idx = ((s.focusIdx || 0) + i) % SOURCES.length;
      if (!usable(SOURCES[idx].id)) continue;
      s.focus = { id: SOURCES[idx].id, back: 0, runs: 0 };
      s.focusIdx = idx + 1;
      break;
    }
    s.focusAt = Date.now();
    if (!s.focus) return;
  }
  if (budget.left <= 0) return;
  const f = s.focus;
  const src = srcOf(f.id);
  if (!src || !usable(f.id)) { s.focus = undefined; return; }
  const r = await refill(s, src, known, budget, true);
  f.runs++;
  if (r) f.back += r.back;
  if (r && !r.done && f.runs < FOCUS_MAX_RUNS) return; // goes on next run
  const h = (s.sources[src.id] ??= {});
  h.focusAt = new Date().toISOString();
  h.focusMsg = !r ? 'list could not be read' : f.back ? `${f.back} missed post(s) brought back` : 'nothing missed';
  if (f.back) log(s, 'info', `Focus check ${src.name}: ${f.back} post(s) missed earlier are being imported now`);
  s.focus = undefined;
}

/* ---------------- GitHub lane ---------------- */
const GH_PREFETCH = 8; // posts per GitHub run whose data the Worker fetches first (one small request each)
/** One post's API body through the list feed (?include=id) — some sites block the single-post address. */
async function bodyViaList(src: SourceDef, id: string) {
  if (src.feed !== 'api' || src.body !== 'api' || !/^\d+$/.test(id)) return null;
  const r = await fetchSource(`${src.base}/wp-json/wp/v2/posts?include=${id}&_fields=link,content`, 'application/json', AbortSignal.timeout(10_000));
  if (!r.ok) return null;
  const p = ((await r.json().catch(() => null)) as { link?: string; content?: { rendered?: string } }[] | null)?.[0];
  return p?.content?.rendered ? { link: p.link || '', content: { rendered: p.content.rendered } } : null;
}
async function keepBody(env: ImportEnv, it: Item) {
  // best effort: a failure here only means GitHub reads the site itself, as before
  try {
    const src = srcOf(it.src);
    if (!src || (await env.MEDIA!.get(bodyKey(src.id, it.id)))) return false;
    const b = await bodyViaList(src, it.id);
    if (!b) return false;
    await env.MEDIA!.put(bodyKey(src.id, it.id), JSON.stringify({ ...b, link: b.link || it.url }), JSON_META);
    return true;
  } catch { return false; }
}

const slim = ({ src, id, url, title, modified, created, cat, title2, tries, miss }: Item): Item => ({ src, id, url, title, modified, ...(created ? { created } : {}), cat, title2, ...(tries ? { tries } : {}), ...(miss ? { miss } : {}) });

async function startGitHub(env: ImportEnv, s: ImportState, origin: string, pending: Pending[], force: boolean) {
  // sources whose list the Worker could not read (blocked / down for Cloudflare) → GitHub tries them itself
  // re-check asked: GitHub reads every site's last RECHECK_DAYS itself
  const rc = !!s.recheck;
  const lists = SOURCES.filter((x) => !s.off.includes(x.id) && (rc || s.sources[x.id]?.ok === false)).map((x) => x.id);
  if (s.gh || (!s.ghQueue.length && !lists.length)) return;
  if (!force && s.ghLast?.next && s.ghLast.next > Date.now()) return;
  let items = takeBatch(s).map(slim);
  // a post GitHub could not open last time (the site blocks GitHub's servers): the Worker reads its data
  // from the site's list feed (which answers Cloudflare) and keeps it → the retry reads our copy (relay)
  const retry = items.filter((i) => i.tries);
  for (const it of retry.slice(0, GH_PREFETCH)) if (await keepBody(env, it)) s.bodies = true;
  // more retries than one run can fetch (CPU limit): the rest wait for the next run instead of failing again
  // without our copy (a second failure would drop them)
  const later = new Set(retry.slice(GH_PREFETCH));
  if (later.size) {
    s.ghQueue.unshift(...items.filter((i) => later.has(i)));
    items = items.filter((i) => !later.has(i));
  }
  const nonce = crypto.randomUUID();
  s.gh = { nonce, at: Date.now(), items, ...(lists.length ? { lists } : {}), ...(rc ? { rc } : {}) };
  await saveState(env, s); // the code must be saved before GitHub can answer
  try {
    await dispatchWorkflow(env, 'import', {
      nonce,
      hook: `${origin}/api/import/hook`,
      items,
      lists,
      ...(rc ? { recheck: RECHECK_DAYS } : {}),
      // titles not in the repo yet (so the run can skip duplicates itself)
      known: [...s.recent.map((r) => ({ c: r.c, t: r.t })), ...pending.map((p) => ({ c: p.cat, t: p.title }))].slice(-150),
    });
    s.ghLast = { at: new Date().toISOString(), ok: true, msg: `GitHub started on ${items.length} long post(s)`, next: Date.now() + (s.ghQueue.length >= GH_BUSY ? GH_GAP_BUSY : GH_GAP) };
    s.recheck = undefined;
    log(s, 'info', rc
      ? `GitHub is re-checking the last ${RECHECK_DAYS} days of every site (posts missed earlier come in; posts already here are skipped)${items.length ? ` + ${items.length} long post(s)` : ''}…`
      : `GitHub is reading ${items.length} long post(s)…${lists.length ? ` + the lists of ${lists.join(', ')} (Cloudflare could not read them)` : ''}`);
  } catch (e) {
    s.ghQueue.unshift(...items);
    s.gh = undefined;
    s.ghFails = (s.ghFails || 0) + 1;
    const msg = (e as Error).message.slice(0, 200);
    const wait = Math.max(30 * 60_000, ghRetry(s));
    s.ghLast = { at: new Date().toISOString(), ok: false, msg, next: Date.now() + wait };
    log(s, 'error', `Could not start GitHub (will retry in ${Math.round(wait / 60_000)} min${s.ghFails >= GH_DOWN ? '; Cloudflare builds what it can meanwhile' : ''}): ${msg}`);
  }
}

/** Reports the GitHub run left in the inbox (written by the hook) → seen / retries / log. */
async function readInbox(env: ImportEnv, s: ImportState) {
  const r = await env.MEDIA!.list({ prefix: INBOX, limit: 50 });
  for (const o of r.objects) {
    const rep = (await (await env.MEDIA!.get(o.key))?.json().catch(() => null)) as InboxReport | null;
    await env.MEDIA!.delete(o.key);
    if (!rep) continue;
    const mine = s.gh?.nonce === rep.nonce;
    for (const x of rep.results) {
      if (mine && x.reason && !x.retry) noteTried(s, s.gh!.items.find((i) => keyOf(i) === x.key), x.reason);
      if (mine) s.gh!.items = s.gh!.items.filter((i) => keyOf(i) !== x.key);
      const ok = x.added || x.dup ? true : x.reason ? readOk(x.reason) : null;
      if (ok !== null) noteRead(s, x.key.split(' ')[0], ok, x.added || x.dup ? !!x.fb : undefined);
      if (x.added || x.dup) s.seen.push(hash(x.key));
      if (x.added) log(s, 'added', `${x.title} (long post, via GitHub${x.fb ? ', backup reader' : ''})`);
      else if (x.retry && mine) {
        const it = rep.items?.find((i) => keyOf(i) === x.key);
        if (it && !it.tries) s.ghQueue.push({ ...it, tries: 1 });
      }
    }
    if (mine && rep.done) {
      const why = Object.entries(rep.reasons || {}).map(([k, n]) => `${n} ${k}`).join(', ');
      const added = rep.added || 0;
      s.ghLast = { ...s.ghLast!, at: new Date().toISOString(), ok: !rep.error, msg: rep.error ? `GitHub run failed: ${rep.error}` : `GitHub finished: ${added} new post(s)${why ? ` · skipped: ${why}` : ''}` };
      // many posts that never opened = posts are being missed → red, not a grey info line
      const shut = Number(rep.reasons?.['source page did not open'] || 0);
      log(s, rep.error || shut >= 5 ? 'error' : 'info', s.ghLast.msg + (shut >= 5 && !rep.error ? ` — ${shut} posts could not be opened (site blocking GitHub?); they are tried once more with Cloudflare's copy` : ''));
      for (const it of s.gh!.items) if (!it.tries) s.ghQueue.push({ ...it, tries: 1 }); // never reported → once more
      if (rep.error) ghFailed(s);
      else ghWorks(s);
      s.gh = undefined;
    }
  }
  // a run that never came back (GitHub down, workflow off)
  // Nothing was read, so this is not a failed try: keep the items (GitHub outages can last hours) and retry sooner.
  if (s.gh && Date.now() - s.gh.at > GH_TIMEOUT) {
    for (const it of s.gh.items) if ((it.miss || 0) < GH_MAX_MISS) s.ghQueue.unshift({ ...it, miss: (it.miss || 0) + 1 });
    ghFailed(s);
    s.ghLast = { at: new Date().toISOString(), ok: false, msg: `GitHub run did not report back (GitHub busy/down) — posts kept, retrying in ${Math.round(ghRetry(s) / 60_000)} min${(s.ghFails || 0) >= GH_DOWN ? '; Cloudflare builds what it can meanwhile' : ''}`, next: Date.now() + ghRetry(s) };
    log(s, 'error', s.ghLast.msg);
    s.gh = undefined;
  }
}

/** A GitHub run failed / never came back. A re-check it was doing is asked again (never lost). */
function ghFailed(s: ImportState) {
  s.ghFails = (s.ghFails || 0) + 1;
  if (s.gh?.rc) s.recheck ??= Date.now();
  if (s.ghFails === GH_DOWN) log(s, 'error', 'GitHub is down / failing — Cloudflare now builds the waiting long posts it can by itself; the rest are kept safely until GitHub is back.');
}
/** A GitHub run finished. After an outage: catch-up re-check, so posts that came out meanwhile are not missed. */
function ghWorks(s: ImportState) {
  if ((s.ghFails || 0) >= GH_DOWN) {
    s.recheck ??= Date.now();
    log(s, 'info', `GitHub works again — catching up: the last ${RECHECK_DAYS} days of every site are checked once more.`);
  }
  s.ghFails = 0;
  s.cfTried = undefined;
}

type InboxReport = {
  nonce: string;
  items?: Item[];
  results: { key: string; title?: string; added?: boolean; dup?: boolean; fb?: boolean; retry?: boolean; reason?: string }[];
  done?: boolean;
  added?: number;
  reasons?: Record<string, number>;
  error?: string;
};
export type HookBody = {
  nonce: string;
  posts?: { key: string; post: Built; fb?: boolean }[];
  results?: { key: string; reason: string; retry?: boolean }[];
  done?: boolean;
  added?: number;
  reasons?: Record<string, number>;
  error?: string;
};

const CATS = new Set<string>(['latest-jobs', 'admit-card', 'result', 'answer-key', 'syllabus']);
/** A post GitHub found itself in a list the Worker could not read: key = "<src> <id> <cat>". */
function fromList(run: GhRun, key: string): { src: string; cat: Cat } | undefined {
  const [src, , cat] = key.split(' ');
  return run.lists?.includes(src) && CATS.has(cat) && key.split(' ').length === 3 ? { src, cat: cat as Cat } : undefined;
}

/**
 * POST /api/import/hook — a GitHub run sends finished posts (a few per call) and its final report.
 * Never writes state.json (a 5-min run may be writing it at the same moment): posts go to the pending folder,
 * the report to the inbox, and the next run reads them.
 */
export async function importHook(env: ImportEnv, body: HookBody) {
  if (!env.MEDIA) return { status: 503, error: 'R2 not configured' };
  const s = await getImportState(env);
  if (!body?.nonce || !s.gh || s.gh.nonce !== body.nonce || Date.now() - s.gh.at > GH_TIMEOUT + 10 * 60_000) return { status: 403, error: 'Unknown or expired run' };
  const byKey = new Map(s.gh.items.map((i) => [keyOf(i), i]));
  const pending = await listPending(env);
  const titles: { c: string; t: string }[] = [...s.recent, ...pending.map((p) => ({ c: p.cat, t: p.title }))];
  const paths = new Set([...s.made, ...pending.map((p) => p.path)]);
  // posts you deleted never come back (a re-check reads days-old posts again)
  try { for (const p of ((await (await env.MEDIA.get(GONE))?.json()) as string[]) || []) paths.add(p); } catch {}
  const seen = new Set(s.seen);
  const results: InboxReport['results'] = [];
  let added = 0;
  for (const { key, post, fb } of (body.posts || []).slice(0, 10)) {
    const it = byKey.get(key) || fromList(s.gh, key);
    const cat = it?.cat;
    if (!it || !cat || post?.data?.category !== cat || !/^[a-z0-9-]{8,80}$/.test(post.slug || '')) continue;
    const title = String(post.data.title || '');
    const path = pathOf(cat, post.slug);
    // done before (imported, or the same exam under another title) — a re-check reads old posts again
    if (seen.has(hash(key)) || paths.has(path) || isDup(titles, cat, title)) { results.push({ key, dup: true, fb: !!fb }); continue; }
    await putPending(env, path, title, it.src, key, post.data);
    paths.add(path);
    titles.push({ c: cat, t: title });
    results.push({ key, title, added: true, fb: !!fb });
    added++;
  }
  for (const r of (body.results || []).slice(0, 60)) if (byKey.has(r.key) || fromList(s.gh, r.key)) results.push({ key: r.key, retry: !!r.retry, reason: String(r.reason || '').slice(0, 40) });
  const rep: InboxReport = { nonce: body.nonce, results, done: !!body.done, ...(body.done ? { items: s.gh.items, added: body.added, reasons: body.reasons, error: body.error?.slice(0, 200) } : {}) };
  await env.MEDIA.put(`${INBOX}${Date.now()}-${crypto.randomUUID().slice(0, 6)}.json`, JSON.stringify(rep), JSON_META);
  return { status: 200, ok: true, added };
}

/**
 * POST /api/import/fetch — some sources answer 403 to GitHub's servers. The run asks here instead; the Worker
 * only passes the bytes through (no parsing → almost no CPU). Only for the run in progress and only for
 * pages on a known source site.
 */
export async function importFetch(env: ImportEnv, nonce: string, url: string) {
  const deny = (status: number, error: string) => new Response(JSON.stringify({ error }), { status, headers: { 'content-type': 'application/json' } });
  if (!env.MEDIA) return deny(503, 'R2 not configured');
  let u: URL;
  try { u = new URL(url); } catch { return deny(400, 'Bad URL'); }
  const host = u.hostname.replace(/^www\./, '');
  const s = await getImportState(env);
  const moved = Object.values(s.sources).map((h) => h.host).filter(Boolean);
  if (u.protocol !== 'https:' || !(SOURCES.some((x) => new URL(x.base).hostname.replace(/^www\./, '') === host) || moved.includes(host))) return deny(400, 'Not a source page');
  if (!nonce || !s.gh || s.gh.nonce !== nonce || Date.now() - s.gh.at > GH_TIMEOUT) return deny(403, 'Unknown or expired run');
  // the post's API body, kept when the Worker read it → GitHub never needs the source site itself
  const id = u.pathname.match(/^\/wp-json\/wp\/v2\/posts\/(\d+)$/)?.[1];
  const src = id && SOURCES.find((x) => new URL(x.base).hostname.replace(/^www\./, '') === host);
  const kept = src && id ? await env.MEDIA.get(bodyKey(src.id, id)) : null;
  if (kept) return new Response(kept.body, { headers: { 'content-type': 'application/json', 'x-final-url': u.href } });
  // not kept: the list feed form first (some sites answer it but block the single-post address)
  const viaList = src && id ? await bodyViaList(src, id).catch(() => null) : null;
  if (viaList) return new Response(JSON.stringify(viaList), { headers: { 'content-type': 'application/json', 'x-final-url': u.href } });
  const r = await fetchSource(u.href);
  return new Response(r.body, { status: r.status, headers: { 'content-type': r.headers.get('content-type') || 'text/html', 'x-final-url': r.url || u.href } });
}

/* ---------------- site build after a publish ---------------- */
/**
 * Posts only go live when Cloudflare builds the publish commit. A build that fails on Cloudflare's side
 * (seen 2026-10-05: "failed" in 0 s, nothing ran) would hide them until the next commit — at night maybe
 * hours later. So: look at the build once, and if it failed, build again once (empty commit).
 */
async function checkBuild(env: ImportEnv, s: ImportState) {
  const b = s.built;
  if (!b || Date.now() - b.at < BUILD_WAIT) return;
  const st = await buildStatus(env).catch(() => ({ state: 'unknown' }) as Awaited<ReturnType<typeof buildStatus>>);
  // a newer commit is on top: its build contains these posts too
  if (st.state === 'success' || (st.sha && st.sha !== b.sha)) { s.built = undefined; return; }
  if (['failure', 'cancelled', 'timed_out'].includes(st.state)) {
    if (b.retried) {
      s.built = undefined;
      log(s, 'error', 'Site build failed again after a retry — new posts are saved but not live yet. See Cloudflare → Workers → rojgarresultjob → Builds.');
      return;
    }
    try {
      s.built = { sha: await emptyCommit(env, 'chore: rebuild site (last build failed on Cloudflare)'), at: Date.now(), retried: true };
      log(s, 'info', 'Site build failed on Cloudflare — started it once more');
    } catch (e) {
      log(s, 'error', `Site build failed and could not be restarted (will try again): ${(e as Error).message.slice(0, 200)}`);
    }
    return;
  }
  if (Date.now() - b.at > BUILD_GIVE_UP) s.built = undefined;
}

/* ---------------- one run ---------------- */
/** Cron: small step. Manual ("Import & publish now"): read every site, start GitHub, publish what is waiting. */
export async function runImport(env: ImportEnv, mode: 'cron' | 'manual') {
  if (!env.MEDIA) return { ok: false, error: 'R2 (MEDIA) is not configured' };
  const s = await getImportState(env);
  if (mode === 'cron' && !s.enabled) return { ok: true, skipped: 'off' };
  if (s.lock && Date.now() - s.lock < 4 * 60_000) return { ok: true, skipped: 'already running' };
  // a run that was cut off (CPU limit) left its items here → GitHub does them (no CPU limit there)
  if (s.inflight.length) { s.ghQueue.push(...s.inflight.map((i) => ({ ...i, tries: 0 }))); s.inflight = []; }
  s.lock = Date.now();
  // the 5-min timer itself was out (Cloudflare incident, import switched off …) → catch up once
  if (s.lastRun && Date.now() - Date.parse(s.lastRun) >= CATCH_UP_AFTER && !s.recheck) {
    s.recheck = Date.now();
    log(s, 'info', `Auto import did not run for ${Math.round((Date.now() - Date.parse(s.lastRun)) / 60_000)} min — catching up: the last ${RECHECK_DAYS} days of every site are checked once more.`);
  }
  if (s.rules !== RULES) {
    const drop = new Set(Object.entries(UNSEE).filter(([v]) => +v > (s.rules || 1) && +v <= RULES).flatMap(([, h]) => h));
    if (drop.size) s.seen = s.seen.filter((h) => !drop.has(h));
    s.rules = RULES;
    s.recheck = Date.now();
    log(s, 'info', `Import rules updated — the last ${RECHECK_DAYS} days of every site will be checked once more (posts missed before come in).`);
  }

  const origin = (env.SITE_URL || 'https://rojgarresultjob.com').replace(/\/$/, '');
  let added = 0;
  let published = 0;
  const reasons: Record<string, number> = {}; // why checked items did not become posts
  const why = (r: string) => (reasons[r] = (reasons[r] || 0) + 1);
  try {
    await readInbox(env, s);
    // GitHub has nothing left to read → the kept API bodies go
    if (s.bodies && !s.gh && !s.ghQueue.length) {
      const old = await env.MEDIA!.list({ prefix: BODY, limit: 500 });
      if (old.objects.length) await env.MEDIA!.delete(old.objects.map((o) => o.key));
      if (!old.truncated) s.bodies = undefined;
    }
    let pending = await listPending(env);
    const known = await siteIndex(env, origin, s, pending);
    const gap = pending.length >= FAST_BACKLOG ? Math.min(s.gapMin, FAST_GAP_MIN) : s.gapMin; // backlog → fast posting
    const due = (!s.lastCommit || Date.now() - Date.parse(s.lastCommit) >= gap * 60_000 - 60_000) && !(s.pubNext && s.pubNext > Date.now());

    // publishing is the heaviest step → a cron run that publishes does nothing else
    if (mode === 'cron' && pending.length && due) {
      published = await publish(env, s, origin, pending, known);
    } else {
      // 0) did the last publish's site build work? (one small GitHub call, only while one is being watched)
      await checkBuild(env, s);

      // 1) read the next sites' newest lists (small JSON each)
      const budget = { left: RUN_CHECKS[mode] };
      for (const src of dueSources(s, POLL[mode])) await refill(s, src, known, budget);
      // 1b) focus check: one site in turn gets a deep look (whatever CPU budget the normal reads left)
      await focusStep(s, known, budget);

      // 2) short posts: built here from the small API body; anything bigger goes to GitHub
      // (~1 ms CPU per 10 KB of HTML → stop after CF_BYTES; what is left stays queued for the next run)
      const batch = s.queue.splice(0, CF_BUILD[mode]);
      // GitHub down: Cloudflare also takes a few waiting long posts whose site shares the post body in its data
      // feed (newest first). Too big for the Worker → back to the GitHub queue, not tried again until GitHub is back.
      if ((s.ghFails || 0) >= GH_DOWN) {
        const tried = new Set(s.cfTried || []);
        const take = s.ghQueue
          .filter((it) => srcOf(it.src)?.body === 'api' && !tried.has(keyOf(it)) && !s.off.includes(it.src))
          .sort((a, b) => (b.modified || '').localeCompare(a.modified || ''))
          .slice(0, CF_TAKEOVER);
        if (take.length) { s.ghQueue = s.ghQueue.filter((x) => !take.includes(x)); batch.push(...take); }
      }
      s.inflight = [...batch];
      if (batch.length) await saveState(env, s); // saved first: a cut-off run is noticed next time
      let bytes = 0;
      for (const item of batch) {
        if (bytes >= CF_BYTES[mode]) break; // the rest goes back to the queue (finally below)
        const k = keyOf(item);
        if (s.off.includes(item.src)) { s.inflight = s.inflight.filter((x) => x !== item); continue; }
        const r = await processShort(item, CF_MAX_BYTES);
        bytes += r.bytes || 0;
        s.inflight = s.inflight.filter((x) => x !== item);
        if ('big' in r && r.big) {
          if (r.body) { await env.MEDIA!.put(bodyKey(item.src, item.id), JSON.stringify({ link: item.url, content: { rendered: r.body } }), JSON_META); s.bodies = true; }
          if ((s.ghFails || 0) >= GH_DOWN) s.cfTried = [...(s.cfTried || []), k].slice(-500);
          s.ghQueue.push(item);
          continue;
        }
        if ('reason' in r) { why(r.reason); const ok = readOk(r.reason); if (ok !== null) noteRead(s, item.src, ok); noteTried(s, item, r.reason); continue; } // looked at again only if the source edits it
        noteRead(s, item.src, true, false);
        const { slug, data } = r.post;
        const title = data.title as string;
        const path = pathOf(item.cat, slug);
        if (known.paths.has(path) || isDup(known.titles, item.cat, title)) { s.seen.push(hash(k)); why('already on your site'); continue; }
        await putPending(env, path, title, item.src, k, data);
        known.paths.add(path);
        known.titles.push({ c: item.cat, t: title });
        s.seen.push(hash(k));
        added++;
        log(s, 'added', `${title} (from ${srcOf(item.src)?.name})`);
      }

      // 3) long posts → GitHub (at most every 45 min; "Import now" starts it at once if none is running)
      if (s.ghQueue.length || s.recheck || SOURCES.some((x) => !s.off.includes(x.id) && s.sources[x.id]?.ok === false)) {
        pending = await listPending(env);
        await startGitHub(env, s, origin, pending, mode === 'manual');
      }

      // 4) "Import & publish now": publish what is waiting
      if (mode === 'manual') { pending = await listPending(env); if (pending.length) published = await publish(env, s, origin, pending, known); }
    }
  } finally {
    if (s.inflight.length) { s.queue.unshift(...s.inflight); s.inflight = []; }
    s.lastRun = new Date().toISOString();
    s.lock = undefined;
    await saveState(env, s);
  }
  const pendingNow = (await listPending(env).catch(() => [])).length;
  return { ok: true, added, published, reasons, pending: pendingNow, queued: s.queue.length, ghQueued: s.ghQueue.length, gh: !!s.gh };
}

async function publish(env: ImportEnv, s: ImportState, origin: string, pending: Pending[], known: Known) {
  const today = todayIst();
  const picked: { p: Pending; data: Record<string, unknown> }[] = [];
  const builtTitles = known.titles.filter((x) => !pending.some((p) => p.cat === x.c && p.title === x.t)); // site + recent only
  const perCommit = pending.length >= FAST_BACKLOG ? FAST_PER_COMMIT : MAX_PER_COMMIT; // one site build either way
  if (perCommit > MAX_PER_COMMIT) log(s, 'info', `${pending.length} posts waiting — fast posting: ${FAST_PER_COMMIT} per publish, every ${Math.min(s.gapMin, FAST_GAP_MIN)} min`);
  // more waiting than one publish takes → the newest launches go first (today's news never waits behind old notices)
  const order = [...pending].sort((a, b) => b.d.localeCompare(a.d) || a.at - b.at);
  for (const p of order) {
    if (picked.length >= perCommit) break;
    const data = (await (await env.MEDIA!.get(p.key))?.json().catch(() => null)) as Record<string, unknown> | null;
    // re-check with today's rules: drops posts whose form closed meanwhile, or that the site got another way
    const drop =
      !data ? 'unreadable'
      : !validPost(data, p.cat) ? 'post data broken'
      : classify(String(data.title)) !== p.cat ? 'no longer fits'
      : p.cat === 'latest-jobs' && String(data.expiryDate || '') < today ? 'form closed meanwhile'
      : s.made.includes(p.path) || isDup([...builtTitles, ...picked.map((x) => ({ c: x.p.cat, t: x.p.title }))], p.cat, p.title) ? 'already on your site'
      : '';
    if (drop) { await env.MEDIA!.delete(p.key); log(s, 'info', `Not published (${drop}): ${p.title}`); continue; }
    picked.push({ p, data: data! });
  }
  if (!picked.length) return 0;
  const changes: Change[] = picked.map(({ p, data }) => ({ path: p.path, data }));
  const titles = picked.slice(0, 3).map((x) => x.p.title).join(', ');
  try {
    const r = await commitChanges(env, changes, `content: auto-import ${picked.length} new post(s) — ${titles}`, { onlyNew: true });
    const skipped = new Set(r.skipped);
    const done = picked.filter((x) => !skipped.has(x.p.path));
    s.made.push(...picked.map((x) => x.p.path));
    s.recent.push(...done.map((x) => ({ c: x.p.cat, t: x.p.title, at: Date.now() })));
    s.lastCommit = new Date().toISOString();
    if (!r.nothingToDo) s.built = { sha: r.sha, at: Date.now() };
    if (s.pubFails) log(s, 'info', 'Publishing works again');
    s.pubFails = 0;
    s.pubNext = undefined;
    await Promise.all(picked.map((x) => env.MEDIA!.delete(x.p.key)));
    if (done.length) log(s, 'published', `${done.length} post(s) sent live: ${done.slice(0, 3).map((x) => x.p.title).join(', ')}${done.length > 3 ? '…' : ''}`);
    if (skipped.size) log(s, 'info', `${skipped.size} post(s) skipped — a file with the same name is already on your site`);
    const live = changes.filter((c) => !skipped.has(c.path));
    // same follow-ups as an admin publish (never fail the import)
    const told = await notifyGoogle(env, live.flatMap((c) => { const u = jobUrl(c.path, origin); return u ? [{ url: u, type: 'URL_UPDATED' as const }] : []; })).catch(() => []);
    const refused = told.filter((t) => t.status !== 200);
    if (refused.length) log(s, 'error', `Google Indexing API refused ${refused.length} job page(s) (${refused[0].status ? `HTTP ${refused[0].status}` : 'no answer'}${refused[0].error ? `: ${refused[0].error}` : ''}) — check GOOGLE_SA_KEY and that the service account is an Owner in Search Console`);
    else if (told.length) log(s, 'info', `Google told about ${told.length} new job page(s) (Indexing API)`);
    await rememberTold(env, told).catch(() => undefined);
    await queueIndexNow(env, live.map((c) => c.path));
    await queuePush(env, origin, live).catch(() => 0);
    return done.length;
  } catch (e) {
    // posts stay in the pending folder; retry after 5, 10, 20 … max 60 min (reading new posts goes on meanwhile)
    s.pubFails = (s.pubFails || 0) + 1;
    const wait = Math.min(60, 5 * 2 ** (s.pubFails - 1));
    s.pubNext = Date.now() + wait * 60_000;
    log(s, 'error', `Publish failed (will retry in ${wait} min): ${(e as Error).message.slice(0, 220)}`);
    return 0;
  }
}
