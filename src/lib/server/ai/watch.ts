// AI automation: watch official sites → find NEW notices → AI drafts → one GitHub commit (drafts only).
// State lives in R2 (_ai/config.json, _ai/state.json) so it survives deploys and needs no database.
import { commitChanges, type Change, type GhEnv } from '../github';
import type { CategoryKey } from '../../categories';
import { DEFAULT_LLM, type LlmCfg, type LlmEnv } from './llm';
import { draftFromUrl } from './draft';
import { extractLinks, fetchDoc, findNotices, similar, type Candidate } from './web';

export interface AiEnv extends LlmEnv, GhEnv { ASSETS: Fetcher; MEDIA?: R2Bucket }

export type Source = { id: string; name: string; url: string; enabled: boolean; categories: CategoryKey[] };
export interface AiConfig {
  enabled: boolean;
  maxDraftsPerRun: number; // per run (runs every 3 hours)
  maxDraftsPerDay: number; // protects the free AI quota
  llm: LlmCfg;
  sources: Source[];
}
// fails/next: a site that keeps failing (many govt sites block Cloudflare's servers) is tried less often
type SourceState = { baselined?: boolean; lastRun?: string; ok?: boolean; error?: string; found?: number; newFound?: number; fails?: number; next?: number };
export type LogItem = { at: string; type: 'draft' | 'error' | 'skip' | 'scan' | 'info'; msg: string; url?: string; path?: string };
export interface AiState {
  seen: string[];
  retries: Record<string, number>;
  sources: Record<string, SourceState>;
  cursor: number;
  lastRun?: string;
  day: { date: string; drafts: number };
  lock?: number;
  log: LogItem[];
}

export const DEFAULT_SOURCES: Source[] = [
  { id: 'upsc', name: 'UPSC – What’s New', url: 'https://upsc.gov.in/whats-new', enabled: true, categories: [] },
  { id: 'ibps', name: 'IBPS – Banking', url: 'https://www.ibps.in/', enabled: true, categories: [] },
  { id: 'rpsc', name: 'RPSC – Rajasthan PSC', url: 'https://rpsc.rajasthan.gov.in/', enabled: true, categories: [] },
];
export const DEFAULT_CONFIG: AiConfig = { enabled: true, maxDraftsPerRun: 3, maxDraftsPerDay: 12, llm: DEFAULT_LLM, sources: DEFAULT_SOURCES };

const CFG = '_ai/config.json';
const STATE = '_ai/state.json';
const today = () => new Date().toISOString().slice(0, 10);

async function readJson<T>(env: AiEnv, key: string): Promise<T | null> {
  try { return ((await (await env.MEDIA?.get(key))?.json()) as T) ?? null; } catch { return null; }
}
const writeJson = (env: AiEnv, key: string, v: unknown) => env.MEDIA?.put(key, JSON.stringify(v), { httpMetadata: { contentType: 'application/json' } });

export async function getConfig(env: AiEnv): Promise<AiConfig> {
  const c = await readJson<Partial<AiConfig>>(env, CFG);
  return { ...DEFAULT_CONFIG, ...c, llm: { ...DEFAULT_LLM, ...(c?.llm ?? {}) }, sources: c?.sources ?? DEFAULT_SOURCES };
}

export async function saveConfig(env: AiEnv, input: Partial<AiConfig>) {
  const cur = await getConfig(env);
  const clampN = (v: unknown, lo: number, hi: number, d: number) => Math.min(hi, Math.max(lo, Math.round(Number(v)) || d));
  const sources = (Array.isArray(input.sources) ? input.sources : cur.sources)
    .filter((s) => s && /^https?:\/\//i.test(String(s.url)))
    .slice(0, 15)
    .map((s, i) => ({
      id: String(s.id || `src${Date.now().toString(36)}${i}`).replace(/[^a-z0-9_-]/gi, '').slice(0, 40),
      name: String(s.name || s.url).slice(0, 80),
      url: String(s.url).trim().slice(0, 300),
      enabled: s.enabled !== false,
      categories: Array.isArray(s.categories) ? (s.categories as CategoryKey[]) : [],
    }));
  const next: AiConfig = {
    enabled: input.enabled ?? cur.enabled,
    maxDraftsPerRun: clampN(input.maxDraftsPerRun ?? cur.maxDraftsPerRun, 1, 5, 3),
    maxDraftsPerDay: clampN(input.maxDraftsPerDay ?? cur.maxDraftsPerDay, 1, 40, 12),
    llm: { ...cur.llm, ...(input.llm ?? {}) },
    sources,
  };
  await writeJson(env, CFG, next);
  return next;
}

export async function getState(env: AiEnv): Promise<AiState> {
  const s = await readJson<Partial<AiState>>(env, STATE);
  return { seen: [], retries: {}, sources: {}, cursor: 0, day: { date: today(), drafts: 0 }, log: [], ...s } as AiState;
}

function log(st: AiState, item: Omit<LogItem, 'at'>) {
  st.log.unshift({ at: new Date().toISOString(), ...item });
  st.log = st.log.slice(0, 80);
}

const slugify = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'notice';

/** Titles + URLs already on the site (tiny static index) — to avoid drafting duplicates. */
async function siteIndex(env: AiEnv): Promise<{ t: string; u: string; c: string }[]> {
  try { return (await (await env.ASSETS.fetch(new Request('https://site.local/search.json'))).json()) as any; } catch { return []; }
}

/**
 * One run. `cron`: scans the next 3 sources (rotating, keeps each run light).
 * `manual`: scans every enabled source. `test`: also drafts 1 existing notice from a source seen for the first time.
 */
export async function runWatch(env: AiEnv, mode: 'cron' | 'manual', opts: { test?: boolean } = {}) {
  try {
    return await runInner(env, mode, opts);
  } catch (e) {
    // never leave the lock on after a crash
    const st = await getState(env);
    st.lock = 0;
    log(st, { type: 'error', msg: `Run failed: ${(e as Error).message.slice(0, 200)}` });
    await writeJson(env, STATE, st);
    throw e;
  }
}

async function runInner(env: AiEnv, mode: 'cron' | 'manual', opts: { test?: boolean }) {
  if (!env.MEDIA) throw new Error('R2 storage (MEDIA) is not configured.');
  const cfg = await getConfig(env);
  const st = await getState(env);
  if (mode === 'cron' && !cfg.enabled) return { skipped: 'disabled' };
  if (st.lock && Date.now() - st.lock < 4 * 60_000) return { skipped: 'already running' };
  st.lock = Date.now();
  await writeJson(env, STATE, st);

  const seen = new Set(st.seen);
  if (st.day.date !== today()) st.day = { date: today(), drafts: 0 };
  const enabled = cfg.sources.filter((s) => s.enabled);
  const picked = mode === 'cron' ? Array.from({ length: Math.min(3, enabled.length) }, (_, i) => enabled[(st.cursor + i) % enabled.length]) : enabled.slice(0, 12);
  if (mode === 'cron' && enabled.length) st.cursor = (st.cursor + picked.length) % enabled.length;

  const todo: Candidate[] = [];
  let scanned = 0;
  for (const s of picked) {
    const ss = (st.sources[s.id] ??= {});
    if (mode === 'cron' && ss.next && ss.next > Date.now()) continue; // resting after repeated failures
    ss.lastRun = new Date().toISOString();
    try {
      const doc = await fetchDoc(s.url, 25_000);
      if (ss.fails) log(st, { type: 'info', msg: `${s.name}: reachable again` });
      ss.fails = 0;
      ss.next = 0;
      if (doc.kind !== 'html') throw new Error('Source must be a web page (not a PDF)');
      const cands = findNotices(extractLinks(doc.html, doc.url), doc.url, s.categories);
      const fresh = cands.filter((c) => !seen.has(c.url));
      ss.ok = true;
      ss.error = '';
      ss.found = cands.length;
      scanned++;
      if (!ss.baselined) {
        // First visit: remember what is already there; only notices published AFTER today become drafts.
        if (opts.test && fresh[0]) todo.push(fresh[0]);
        for (const c of fresh.slice(opts.test ? 1 : 0)) seen.add(c.url);
        ss.baselined = true;
        ss.newFound = 0;
        log(st, { type: 'scan', msg: `${s.name}: first scan, remembered ${cands.length} existing notices` });
      } else {
        ss.newFound = fresh.length;
        todo.push(...fresh);
        if (fresh.length) log(st, { type: 'scan', msg: `${s.name}: ${fresh.length} new notice(s)` });
      }
    } catch (e) {
      ss.ok = false;
      ss.error = (e as Error).message.slice(0, 160);
      ss.fails = (ss.fails || 0) + 1;
      // next try in 6 h, 12 h, then once a day — and only the first failure is logged as an error
      ss.next = Date.now() + Math.min(24, 6 * 2 ** (ss.fails - 1)) * 3_600_000;
      if (ss.fails === 1) log(st, { type: 'error', msg: `${s.name}: could not read (${ss.error}) — will keep trying, less often`, url: s.url });
      else if (ss.fails === 3) log(st, { type: 'info', msg: `${s.name}: still not reachable from Cloudflare — now checked once a day. Many govt sites block foreign servers; use “Check all sites now” or pick another page of that site.`, url: s.url });
    }
  }

  // Skip what the site already covers
  const index = todo.length ? await siteIndex(env) : [];
  const paths = new Set(index.map((p) => `posts${p.u.replace(/\/$/, '')}.json`));
  const queue: Candidate[] = [];
  for (const c of todo) {
    const dup = index.find((p) => p.c === c.category && similar(p.t, c.title) >= 0.8);
    if (dup) { seen.add(c.url); log(st, { type: 'skip', msg: `Already on site: “${dup.t}”`, url: c.url }); continue; }
    if (!queue.some((q) => q.url === c.url)) queue.push(c);
  }

  const room = Math.max(0, Math.min(cfg.maxDraftsPerRun, cfg.maxDraftsPerDay - st.day.drafts));
  const changes: Change[] = [];
  for (const c of queue.slice(0, room)) {
    try {
      const { post, provider } = await draftFromUrl(env, cfg.llm, { url: c.url, category: c.category, titleHint: c.title });
      let slug = slugify(post.title);
      for (let n = 2; paths.has(`posts/${post.category}/${slug}.json`); n++) slug = `${slugify(post.title)}-${n}`;
      const path = `posts/${post.category}/${slug}.json`;
      paths.add(path);
      changes.push({ path, data: post });
      seen.add(c.url);
      delete st.retries[c.url];
      st.day.drafts++;
      log(st, { type: 'draft', msg: `Draft ready: ${post.title} (${provider})`, url: c.url, path });
    } catch (e) {
      const n = (st.retries[c.url] = (st.retries[c.url] || 0) + 1);
      const msg = (e as Error).message.slice(0, 200);
      if (n >= 3) { seen.add(c.url); delete st.retries[c.url]; }
      log(st, { type: 'error', msg: `${n >= 3 ? 'Gave up' : `Try ${n}/3`}: ${c.title.slice(0, 80)} — ${msg}`, url: c.url });
    }
  }
  if (queue.length > room && room === 0 && st.day.drafts >= cfg.maxDraftsPerDay) log(st, { type: 'info', msg: `Daily limit reached (${cfg.maxDraftsPerDay}). Remaining notices wait for tomorrow.` });

  let sha: string | undefined;
  if (changes.length) {
    try {
      sha = (await commitChanges(env, changes, `ai: ${changes.length} draft post(s) from official notices`)).sha;
    } catch (e) {
      // Commit failed → forget these so they are retried next run
      for (const ch of changes) {
        const u = (ch.data as { aiNote?: string }).aiNote?.match(/from (\S+)/)?.[1];
        if (u) seen.delete(u);
      }
      st.day.drafts -= changes.length;
      log(st, { type: 'error', msg: `Saving drafts to GitHub failed: ${(e as Error).message.slice(0, 160)}` });
      changes.length = 0;
    }
  }

  st.seen = [...seen].slice(-4000);
  st.lastRun = new Date().toISOString();
  st.lock = 0;
  await writeJson(env, STATE, st);
  return { scanned, found: todo.length, drafted: changes.length, waiting: Math.max(0, queue.length - changes.length), sha };
}
