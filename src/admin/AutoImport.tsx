// Auto import card: new posts from other job sites (facts only). Short posts are made on Cloudflare every
// 5 min, long posts on GitHub; everything goes live together (see src/lib/server/importer.ts).
import { useEffect, useRef, useState } from 'preact/hooks';
import { api, DEV } from './api';
import { Btn, Card, Ico, Toggle, inputCls, useLockScroll } from './ui';

type Log = { at: string; type: 'added' | 'published' | 'error' | 'info'; msg: string; n?: number };
type Src = { id: string; name: string; on: boolean; lane: 'both' | 'github'; ok?: boolean; at?: string; error?: string; fails?: number; next?: number; via?: string; found?: number; unread?: number; fb?: number; quiet?: boolean; focusAt?: string; focusMsg?: string; focusNow?: boolean; unknown?: number; host?: string };
type St = {
  enabled: boolean; lastRun?: string; lastCommit?: string; gapMin: number; gapChoices: number[];
  queued: number; ghQueued: number; gh: { at: string; items: number } | null; ghLast?: { at: string; ok: boolean; msg: string; next?: number }; recheck?: boolean;
  pending: string[]; log: Log[]; sources: Src[];
  lists?: { pending: Row[]; queue: Row[]; gh: Row[]; published: Row[] };
};
type Row = { t: string; c: string; s?: string; u?: string; at?: string };
const CAT: Record<string, string> = { 'latest-jobs': 'Job', 'admit-card': 'Admit card', result: 'Result', 'answer-key': 'Answer key', syllabus: 'Syllabus' };
const ICON: Record<Log['type'], string> = { added: '➕', published: '🚀', error: '⚠️', info: 'ℹ️' };
const ago = (iso?: string) => {
  if (!iso) return 'never';
  const m = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};
const inMin = (t?: number) => (t && t > Date.now() ? Math.max(1, Math.round((t - Date.now()) / 60_000)) : 0);

export function AutoImport() {
  const [s, setS] = useState<St | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [loadErr, setLoadErr] = useState('');
  const [saving, setSaving] = useState(false); // a switch / setting is being saved
  const [full, setFull] = useState<string | null>(null); // open tab of the full-list window
  // One request at a time; a failed refresh keeps the last good numbers on screen
  const inflight = useRef<Promise<void> | null>(null);
  const load = () => (inflight.current ??= api.importState()
    .then((r) => { setS(r); setLoadErr(''); })
    .catch((e) => setLoadErr((e as Error).message))
    .finally(() => { inflight.current = null; }));
  useEffect(() => { if (!DEV) load(); }, []);
  // Keep the numbers fresh while this screen is open (every minute, and when you come back to the tab)
  useEffect(() => {
    if (DEV) return;
    const t = setInterval(() => document.visibilityState === 'visible' && load(), 60_000);
    const vis = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', vis); };
  }, []);

  if (DEV) return <Card title="📥 Auto import — new posts by itself"><p class="text-sm text-mute">Runs only on the live site (Cloudflare every 5 min + GitHub for long posts). Open the live admin to see it.</p></Card>;

  const run = async (recheck = false) => {
    setBusy(true); setMsg('');
    try {
      const r = await (recheck ? api.importRecheck() : api.importRun());
      if (r.skipped) setMsg(r.skipped === 'already running' ? 'An import is running right now — try again in a minute.' : `Skipped: ${r.skipped}`);
      else if (r.error) setMsg(`⚠️ ${r.error}`);
      else {
        const why = Object.entries((r.reasons || {}) as Record<string, number>).map(([k, n]) => `${n} ${k}`).join(', ');
        setMsg([
          r.published ? `🚀 ${r.published} new post(s) sent live — site updates in ~2 minutes.` : r.added ? `${r.added} new post(s) found.` : 'No new short posts in this batch.',
          !r.published && r.pending ? `⏳ ${r.pending} post(s) waiting — they go live with the next publish.` : '',
          why && `Skipped: ${why}.`,
          r.gh ? (recheck ? '🔁 GitHub is re-checking the last 4 days of every site now — missed posts arrive in 2–5 minutes and go live with the next publish.' : '🐙 GitHub is reading the long posts now — they arrive in 1–3 minutes (click again after that to publish them).') : recheck ? '🔁 Re-check is queued — it starts as soon as the GitHub run in progress has finished.' : '',
        ].filter(Boolean).join(' '));
      }
      await load();
    } catch (e) { setMsg(`⚠️ ${(e as Error).message}`); }
    setBusy(false);
  };
  // Switches flip on screen at once; if saving fails they flip back and say why
  const save = async (patch: (x: St) => St, call: () => Promise<unknown>) => {
    if (saving || !s) return;
    const before = s;
    setS(patch(s)); setSaving(true); setMsg('');
    try { await call(); } catch (e) { setS(before); setMsg(`⚠️ Not saved: ${(e as Error).message}`); }
    setSaving(false);
    load();
  };
  const toggle = (v: boolean) => save((x) => ({ ...x, enabled: v }), () => api.importEnabled(v));
  const toggleSrc = (id: string, v: boolean) => save((x) => ({ ...x, sources: x.sources.map((y) => (y.id === id ? { ...y, on: v } : y)) }), () => api.importSource(id, v));
  const setGap = (min: number) => save((x) => ({ ...x, gapMin: min }), () => api.importGap(min));
  const allDown = s?.sources.filter((x) => x.on).every((x) => x.ok === false);

  return (
    <Card title="📥 Auto import — new posts by itself">
      {!s ? (loadErr ? (
        <div class="space-y-3 text-sm">
          <p class="rounded-lg bg-red-500/10 p-3 text-ink">⚠️ Could not load auto import: {loadErr}</p>
          <Btn onClick={() => load()}><Ico n="rotate-ccw" /> Try again</Btn>
        </div>
      ) : (
        <div class="space-y-3" aria-busy="true"><div class="skeleton h-6 w-2/3 rounded-lg" /><div class="skeleton h-20 rounded-xl" /><div class="skeleton h-40 rounded-xl" /></div>
      )) : (
        <div class="space-y-3">
          <div class="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
            <Toggle on={s.enabled} onChange={toggle} disabled={saving} label={s.enabled ? 'ON — checks every 5 min' : 'OFF'} />
            <span class="text-mute">Last check: <b class="text-ink">{ago(s.lastRun)}</b></span>
            <span class="text-mute">Last published: <b class="text-ink">{ago(s.lastCommit)}</b></span>
            <span class="text-mute">Waiting to go live: <b class="text-ink">{s.pending.length}</b></span>
          </div>
          {loadErr && <p class="rounded-lg bg-amber-500/10 p-2 text-xs text-ink">⚠️ Could not refresh ({loadErr}). Showing the last numbers.</p>}
          {s.enabled && allDown && <p class="rounded-lg bg-red-500/10 p-3 text-sm text-ink">⚠️ No source site can be reached right now. Import continues by itself when they answer again.</p>}

          <div class="grid gap-2 text-sm sm:grid-cols-2">
            <div class="rounded-xl border border-hairline p-3">
              <b class="text-ink">⚡ Short posts — Cloudflare</b>
              <p class="mt-1 text-xs text-mute">Result, admit card, answer key. Made here every 5 min.{s.queued ? ` ${s.queued} to check.` : ''}</p>
            </div>
            <div class="rounded-xl border border-hairline p-3">
              <b class="text-ink">🐙 Long posts — GitHub</b>
              <p class="mt-1 text-xs text-mute">
                Job forms, syllabus, big pages.{' '}
                {s.gh ? `Reading ${s.gh.items} post(s) now (started ${ago(s.gh.at)}).`
                  : s.ghQueued ? `${s.ghQueued} waiting — next run ${inMin(s.ghLast?.next) ? `in ${inMin(s.ghLast?.next)} min` : 'within 5 min'}.`
                  : 'Nothing waiting.'}
              </p>
              {s.ghLast && <p class={`mt-1 text-xs ${s.ghLast.ok ? 'text-mute' : 'text-red-600'}`}>{s.ghLast.ok ? '✅' : '⚠️'} {s.ghLast.msg} · {ago(s.ghLast.at)}</p>}
            </div>
          </div>

          <ul class="divide-y divide-hairline rounded-xl border border-hairline text-sm">
            {s.sources.map((x) => (
              <li class="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                <Toggle on={x.on} onChange={(v) => toggleSrc(x.id, v)} disabled={saving} label="" title={`${x.name} on/off`} />
                <b class="text-ink">{x.name}</b>
                <span class="rounded bg-sunk px-1.5 py-0.5 text-[11px] text-mute">{x.lane === 'both' ? '⚡ + 🐙' : '🐙 only'}</span>
                <span class="text-xs text-mute">
                  {!x.on ? 'off' : x.ok === undefined ? 'not checked yet' : x.ok
                    ? `✅ working · checked ${ago(x.at)}${x.via === 'rss' ? ' (news feed)' : x.via === 'home' ? ' (home page)' : x.via === 'sitemap' ? ' (sitemap)' : ''}`
                    : `⚠️ not answering · next try in ${inMin(x.next)} min`}
                </span>
                {x.on && (x.focusNow || x.focusAt) && <span class="w-full text-xs text-mute">🔍 {x.focusNow ? 'Deep check running now (100 newest posts checked again)…' : `Deep check ${ago(x.focusAt)}: ${x.focusMsg}`}</span>}
                {x.on && x.ok === false && x.error && <span class="w-full text-xs text-mute">{x.error}</span>}
                {x.on && (x.unread || 0) >= 6 && <span class="w-full text-xs text-red-600">⚠️ Last {x.unread} posts from this site had no readable facts/official links — their page layout may have changed. Other sites keep importing.</span>}
                {x.on && (x.fb || 0) >= 3 && <span class="w-full text-xs text-amber-700">⚠️ Their page layout changed — posts still come in through the backup reader (a few details like vacancy tables may be missing). Tell Claude to update the reader for this site.</span>}
                {x.on && (x.unknown || 0) >= 3 && <span class="w-full text-xs text-amber-700">⚠️ Their new post titles are no longer recognised — their title style may have changed. Posts are sorted by their web address meanwhile. Tell Claude to check this site.</span>}
                {x.on && x.host && <span class="w-full text-xs text-mute">↪️ Site moved to {x.host} — followed automatically.</span>}
                {x.on && x.ok && x.quiet && <span class="w-full text-xs text-amber-700">⚠️ No new job posts from this site for over a day — it may be quiet, or it changed how it lists posts.</span>}
              </li>
            ))}
          </ul>

          <div class="flex flex-wrap items-center gap-2 text-sm">
            <span class="text-mute">Send new posts live at most every</span>
            <select class={`${inputCls} h-9 w-auto`} disabled={saving} value={s.gapMin} onChange={(e) => setGap(Number((e.target as HTMLSelectElement).value))}>
              {s.gapChoices.map((m) => <option value={m}>{m < 60 ? `${m} min` : `${m / 60} hour${m > 60 ? 's' : ''}`}</option>)}
            </select>
            <span class="w-full text-xs text-mute sm:w-auto">Each publish rebuilds the site (~2 min of the free 3,000 build minutes a month). 40 min is a safe choice.</span>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <Btn kind="primary" disabled={busy || !s.enabled} onClick={() => run()}>{busy ? <span class="animate-spin"><Ico n="rotate-ccw" /></span> : <Ico n="download" />} Import & publish now</Btn>
            <span class="text-xs text-mute">Only facts + official links, own wording. Schemes / admissions skipped. Same exam on two sites = one post. Posts already on the site (or deleted by you) are never touched.</span>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <Btn disabled={busy || !s.enabled || s.recheck} onClick={() => run(true)}><Ico n="rotate-ccw" /> {s.recheck ? 'Re-check queued…' : 'Re-check missed posts'}</Btn>
            <span class="text-xs text-mute">Reads the last 4 days of every site again (after a site was down or changed its layout). Posts already on the site are skipped.</span>
          </div>
          {msg && <p class="rounded-lg bg-sunk p-3 text-sm text-ink">{msg}</p>}
          <Btn class="!h-auto min-h-9 py-1.5 text-left" onClick={() => { load(); setFull('pending'); }}><Ico n="list" class="shrink-0" /> <span>See full list ({(s.lists?.pending.length || 0) + (s.lists?.queue.length || 0) + (s.lists?.gh.length || 0)} waiting · {s.lists?.published.length || 0} published)</span></Btn>
          {full && <FullList s={s} tab={full} onTab={setFull} onClose={() => setFull(null)} />}
          {s.pending.length > 0 && <p class="text-xs text-mute">Waiting to go live: {s.pending.slice(0, 5).join(' · ')}{s.pending.length > 5 ? ' …' : ''}</p>}
          {s.log.length > 0 && (
            <div>
              <ul class="space-y-1.5 text-sm">
                {/* phones: whole log right here; wider screens: 8 newest + "See all" */}
                {[...s.log].reverse().map((l, i) => <LogRow l={l} wide={i >= 8} />)}
              </ul>
              {s.log.length > 8 && <button type="button" class="mt-2 hidden text-xs sm:inline font-medium text-mute underline hover:text-ink" onClick={() => setFull('log')}>See all activity ({s.log.length})</button>}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

/** Big window with every list: going live next, still to check (Cloudflare / GitHub), published, full log. */
const LogRow = ({ l, wide }: { l: Log; wide?: boolean }) => (
  <li class={`flex gap-2 ${wide ? 'sm:hidden' : ''}`}><span class="shrink-0">{ICON[l.type]}</span><span class="min-w-0 flex-1 break-words text-ink">{l.msg}{l.n && l.n > 1 ? <span class="text-mute"> (×{l.n})</span> : null}</span><span class="shrink-0 whitespace-nowrap font-mono text-[11px] text-mute">{ago(l.at)}</span></li>
);

function FullList({ s, tab, onTab, onClose }: { s: St; tab: string; onTab: (t: string) => void; onClose: () => void }) {
  const L = s.lists || { pending: [], queue: [], gh: [], published: [] };
  const tabs = [
    { k: 'pending', label: '⏳ Going live next', rows: L.pending, note: 'Ready posts. They go live together with the next publish.' },
    { k: 'queue', label: '⚡ Checking (short)', rows: L.queue, note: 'Results, admit cards, answer keys — Cloudflare checks a few every 5 min.' },
    { k: 'gh', label: '🐙 Checking (long)', rows: L.gh, note: 'Job forms and syllabus — GitHub reads up to 40 per run. Closed forms / old exams are skipped by themselves.' },
    { k: 'published', label: '🚀 Published (3 days)', rows: L.published, note: 'Posts auto import sent live lately.' },
    { k: 'log', label: '📜 Activity', rows: [] as Row[], note: 'Everything auto import did (newest first).' },
  ];
  const [q, setQ] = useState('');
  const cur = tabs.find((t) => t.k === tab) || tabs[0];
  const match = (t: string) => !q || t.toLowerCase().includes(q.toLowerCase());
  const rows = cur.rows.filter((r) => match(r.t));
  const body = useRef<HTMLDivElement>(null);
  useLockScroll(true);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, [onClose]);
  useEffect(() => { body.current?.scrollTo({ top: 0 }); }, [tab]); // a new tab starts at its top
  return (
    <div class="fixed inset-0 z-50 flex items-stretch justify-center bg-black/50 sm:items-start sm:p-6" onClick={onClose} role="dialog" aria-modal="true" aria-label="Auto import — full list">
      <div class="card flex h-dvh w-full max-w-3xl flex-col overflow-hidden !rounded-none sm:h-auto sm:max-h-[calc(100dvh-3rem)] sm:!rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div class="flex flex-wrap items-center gap-2 border-b border-hairline p-3">
          <b class="flex-1 text-ink">📋 Auto import — full list</b>
          <Btn onClick={onClose} aria-label="Close" class="order-2 sm:order-3"><Ico n="x" /></Btn>
          <input type="search" class={`${inputCls} order-3 h-9 w-full sm:order-2 sm:w-48`} placeholder="Search…" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
        </div>
        <div class="flex shrink-0 gap-1 overflow-x-auto overscroll-x-contain border-b border-hairline p-2 [scrollbar-width:none] sm:flex-wrap">
          {tabs.map((t) => (
            <button type="button" onClick={() => onTab(t.k)} class={`chip shrink-0 whitespace-nowrap !px-2.5 !py-1 ${cur.k === t.k ? 'bg-primary text-on-primary' : 'border border-hairline bg-elevated text-ink'}`}>
              {t.label} <span class="opacity-70">{t.k === 'log' ? s.log.length : t.rows.length}</span>
            </button>
          ))}
        </div>
        <p class="shrink-0 px-3 pt-2 text-xs text-mute">{cur.note}</p>
        <div ref={body} class="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 pb-[max(.75rem,env(safe-area-inset-bottom))]">
          {cur.k === 'log' ? (
            <ul class="space-y-1.5 text-sm">
              {[...s.log].reverse().filter((l) => match(l.msg)).map((l) => <LogRow l={l} />)}
            </ul>
          ) : rows.length === 0 ? (
            <p class="py-8 text-center text-sm text-mute">{q ? 'No match for this search.' : 'Nothing here right now.'}</p>
          ) : (
            <ol class="divide-y divide-hairline text-sm">
              {rows.map((r, i) => (
                <li class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 py-1.5">
                  <span class="w-7 text-right font-mono text-[11px] text-mute">{i + 1}.</span>
                  <span class="min-w-0 flex-[1_1_16rem] break-words text-ink">{r.u ? <a href={r.u} target="_blank" rel="noopener" class="hover:underline">{r.t}</a> : r.t}</span>
                  <span class="rounded bg-sunk px-1.5 py-0.5 text-[11px] text-mute">{CAT[r.c] || r.c}</span>
                  {r.s && <span class="text-[11px] text-mute">{r.s}</span>}
                  {r.at && <span class="font-mono text-[11px] text-mute">{ago(r.at)}</span>}
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </div>
  );
}
