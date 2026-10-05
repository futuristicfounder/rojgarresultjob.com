import { useEffect, useState } from 'preact/hooks';
import { api, DEV, type FileRec } from './api';
import { AutoImport } from './AutoImport';
import { Btn, Card, Field, Ico, IconBtn, Input, Toggle, inputCls } from './ui';
import { CATEGORIES, CATEGORY_MAP, type CategoryKey } from '../lib/categories';
import type { PostData } from '../lib/templates';

type Source = { id: string; name: string; url: string; enabled: boolean; categories: CategoryKey[] };
type Cfg = {
  enabled: boolean; maxDraftsPerRun: number; maxDraftsPerDay: number;
  llm: { provider: string; geminiModel: string; openrouterModel: string; workersModel: string };
  sources: Source[];
};
type Log = { at: string; type: 'draft' | 'error' | 'skip' | 'scan' | 'info'; msg: string; url?: string; path?: string };
type State = { lastRun?: string; day: { date: string; drafts: number }; sources: Record<string, { lastRun?: string; ok?: boolean; error?: string; found?: number; newFound?: number; baselined?: boolean; fails?: number }>; log: Log[]; seenCount: number; retrying: number };

const PROVIDERS: Record<string, string> = {
  auto: '🤖 Auto (best free one available)',
  'workers-ai': '☁️ Cloudflare Workers AI (free, no key)',
  gemini: '✨ Google Gemini (free key, reads PDFs best)',
  openrouter: '🔀 OpenRouter free models (free key)',
};
const LOG_ICON = { draft: '📝', error: '⚠️', skip: '⏭️', scan: '🔎', info: 'ℹ️' };
const ago = (iso?: string) => {
  if (!iso) return 'never';
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};

export function AiPanel({ posts, onOpenDraft, onEdit }: { posts: FileRec[]; onOpenDraft: (d: PostData) => void; onEdit: (f: FileRec) => void }) {
  const [data, setData] = useState<{ config: Cfg; state: State; providers: Record<string, boolean> } | null>(null);
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [dirty, setDirty] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [link, setLink] = useState('');
  const [linkCat, setLinkCat] = useState<CategoryKey | ''>('');
  const [result, setResult] = useState('');

  const load = () => api.ai().then((r) => { setData(r); setCfg(r.config); setDirty(false); setErr(''); }).catch((e) => setErr(e.message));
  useEffect(() => { if (!DEV) load(); }, []);

  if (DEV) return <p class="card p-6 text-sm">🤖 AI Automation runs on the live site only (it uses Cloudflare AI and storage). Open the live admin to use it.</p>;
  if (err && !data) return <p class="card p-6 text-sm text-danger">⚠️ {err} <Btn class="ml-2" onClick={load}>Retry</Btn></p>;
  if (!data || !cfg) return <div class="skeleton h-64 rounded-xl" />;

  const up = (p: Partial<Cfg>) => { setCfg({ ...cfg, ...p }); setDirty(true); };
  const upSrc = (i: number, p: Partial<Source>) => up({ sources: cfg.sources.map((s, j) => (j === i ? { ...s, ...p } : s)) });
  const { state, providers } = data;
  const aiDrafts = posts.filter((f) => f.data.status === 'draft' && f.data.aiNote);
  const hasAny = Object.values(providers).some(Boolean);

  const save = async () => {
    setBusy('save');
    try { await api.aiConfig(cfg); await load(); } catch (e) { alert((e as Error).message); }
    setBusy('');
  };
  const run = async (test: boolean) => {
    if (dirty && !confirm('You have unsaved changes. Run with the last saved settings?')) return;
    setBusy(test ? 'test' : 'run'); setResult('');
    try {
      const r = await api.aiRun(test);
      setResult(r.skipped ? `Skipped: ${r.skipped}` : `Checked ${r.scanned} site(s) · ${r.found} new notice(s) · ${r.drafted} draft(s) created${r.waiting ? ` · ${r.waiting} waiting for next run` : ''}${r.drafted ? '. Drafts appear in Posts in ~2 minutes (after the site rebuilds).' : ''}`);
      await load();
    } catch (e) { setResult(`⚠️ ${(e as Error).message}`); }
    setBusy('');
  };
  const fromLink = async () => {
    setBusy('link'); setResult('');
    try {
      const r = await api.aiDraft(link, linkCat);
      onOpenDraft(r.post);
    } catch (e) { setResult(`⚠️ ${(e as Error).message}`); }
    setBusy('');
  };

  return (
    <div class="space-y-4">
      <div class="flex flex-wrap items-center gap-2">
        <h1 class="mr-auto text-2xl tracking-[-.04em]">🤖 AI Automation</h1>
        {dirty && <span class="chip bg-accent text-on-accent">● unsaved</span>}
        <Btn kind="primary" disabled={!dirty || !!busy} onClick={save}><Ico n="check" /> Save settings</Btn>
      </div>

      {!hasAny && <p class="rounded-lg bg-danger/10 p-3 text-sm text-danger">⚠️ No AI is connected yet. The free Cloudflare AI turns on automatically after the next deploy. If you still see this message, tell Claude.</p>}

      {/* status */}
      <div class="grid gap-3 sm:grid-cols-3">
        <div class="card p-4">
          <p class="text-xs text-mute">Daily robot</p>
          <div class="mt-1"><Toggle on={cfg.enabled} onChange={(v) => up({ enabled: v })} label={cfg.enabled ? 'ON — checks every 3 hours' : 'OFF'} /></div>
        </div>
        <div class="card p-4">
          <p class="text-xs text-mute">Drafts made today</p>
          <p class="text-2xl font-semibold text-ink">{state.day?.date === new Date().toISOString().slice(0, 10) ? state.day.drafts : 0} <span class="text-sm font-normal text-mute">/ {cfg.maxDraftsPerDay}</span></p>
        </div>
        <div class="card p-4">
          <p class="text-xs text-mute">Last check</p>
          <p class="text-lg font-semibold text-ink">{ago(state.lastRun)}</p>
        </div>
      </div>

      <AutoImport />

      {/* paste a link */}
      <Card title="✨ Make a post from any official link">
        <p class="mb-3 text-sm text-body">Paste the link of an official notice (web page or PDF). AI reads it and fills the right template. You check it, then save.</p>
        <div class="flex flex-wrap gap-2">
          <input class={`${inputCls} min-w-[240px] flex-1`} placeholder="https://… official notice or PDF link" value={link} onInput={(e) => setLink((e.target as HTMLInputElement).value)} />
          <select class={`${inputCls} w-auto`} value={linkCat} onChange={(e) => setLinkCat((e.target as HTMLSelectElement).value as CategoryKey | '')}>
            <option value="">Auto category</option>
            {CATEGORIES.map((c) => <option value={c.key}>{c.emoji} {c.label}</option>)}
          </select>
          <Btn kind="primary" disabled={!/^https?:\/\//.test(link.trim()) || !!busy} onClick={fromLink}>
            {busy === 'link' ? <><span class="animate-spin"><Ico n="rotate-ccw" /></span> Reading… (up to 1 min)</> : <><Ico n="sparkles" /> Make draft</>}
          </Btn>
        </div>
      </Card>

      {/* drafts waiting */}
      <Card title={`📝 AI drafts waiting for your check (${aiDrafts.length})`}>
        {aiDrafts.length === 0 ? <p class="text-sm text-mute">No AI drafts right now. New ones appear here automatically.</p> : (
          <ul class="divide-y divide-hairline-soft">
            {aiDrafts.map((f) => (
              <li class="flex items-center gap-2 py-2 text-sm">
                <span>{CATEGORY_MAP[f.data.category as CategoryKey]?.emoji}</span>
                <button type="button" class="mr-auto text-left font-medium text-ink hover:text-primary" onClick={() => onEdit(f)}>{f.data.title}</button>
                <Btn onClick={() => onEdit(f)}><Ico n="pencil" /> Check & publish</Btn>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* run now */}
      <Card title="▶️ Run now">
        <div class="flex flex-wrap gap-2">
          <Btn kind="primary" disabled={!!busy} onClick={() => run(false)}>{busy === 'run' ? <span class="animate-spin"><Ico n="rotate-ccw" /></span> : <Ico n="search" />} Check all sites now</Btn>
          <Btn disabled={!!busy} onClick={() => run(true)}>{busy === 'test' ? <span class="animate-spin"><Ico n="rotate-ccw" /></span> : <Ico n="zap" />} Test run (make 1 sample draft per new site)</Btn>
        </div>
        <p class="mt-2 text-xs text-mute">The first check of a site only remembers what is already there. After that, only <b>new</b> notices become drafts. Drafts are never published without you.</p>
        {result && <p class="mt-3 rounded-lg bg-sunk p-3 text-sm text-ink">{result}</p>}
      </Card>

      {/* sources */}
      <Card title="🌐 Official sites to watch" actions={<Btn onClick={() => up({ sources: [...cfg.sources, { id: '', name: '', url: '', enabled: true, categories: [] }] })}><Ico n="plus" /> Add site</Btn>}>
        <div class="space-y-3">
          {cfg.sources.map((s, i) => {
            const h = state.sources[s.id];
            return (
              <div class="rounded-lg border border-hairline p-3">
                <div class="grid gap-2 sm:grid-cols-[1fr_2fr_auto]">
                  <Input value={s.name} onValue={(v) => upSrc(i, { name: v })} placeholder="Name, e.g. SSC" />
                  <Input value={s.url} onValue={(v) => upSrc(i, { url: v.trim() })} placeholder="https://… page that lists new notices" />
                  <span class="flex items-center gap-1">
                    <Toggle on={s.enabled} onChange={(v) => upSrc(i, { enabled: v })} label="" />
                    <IconBtn n="trash" title="Remove" danger onClick={() => confirm(`Stop watching ${s.name || s.url}?`) && up({ sources: cfg.sources.filter((_, j) => j !== i) })} />
                  </span>
                </div>
                <div class="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                  <span class="text-mute">Only:</span>
                  {CATEGORIES.map((c) => {
                    const on = s.categories.includes(c.key);
                    return (
                      <button type="button" onClick={() => upSrc(i, { categories: on ? s.categories.filter((k) => k !== c.key) : [...s.categories, c.key] })}
                        class={`chip !px-2 !py-0.5 ${on ? 'bg-primary text-on-primary' : 'border border-hairline bg-elevated text-ink'}`}>{c.emoji} {c.short}</button>
                    );
                  })}
                  <span class="text-mute">{s.categories.length ? '' : '(none selected = all)'}</span>
                </div>
                {h && (
                  <p class={`mt-2 text-xs ${h.ok ? 'text-success' : 'text-danger'}`}>
                    {h.ok ? `✓ Working · ${h.found ?? 0} notices on page · checked ${ago(h.lastRun)}` : `✗ ${h.error || 'Not reachable'} · ${ago(h.lastRun)}${(h.fails ?? 0) >= 3 ? ' · now checked once a day' : ''}`}
                  </p>
                )}
                {h?.ok && !h.found && (
                  <p class="mt-1 text-xs text-mute">0 notices found: this page probably builds its list with JavaScript (the robot only sees plain HTML). Try the site’s “What’s New”, “Notices” or RSS page instead.</p>
                )}
              </div>
            );
          })}
        </div>
        <p class="mt-3 text-xs text-mute">Tip: use the page of an official site that lists latest notices (e.g. “What’s New”). Sites that need JavaScript (like ssc.gov.in) cannot be read — use “Make a post from any official link” for those.</p>
      </Card>

      {/* settings */}
      <Card title="⚙️ AI settings">
        <div class="grid gap-3 sm:grid-cols-3">
          <Field label="AI to use">
            <select class={inputCls} value={cfg.llm.provider} onChange={(e) => up({ llm: { ...cfg.llm, provider: (e.target as HTMLSelectElement).value } })}>
              {Object.entries(PROVIDERS).map(([k, v]) => <option value={k}>{v}{k !== 'auto' && !providers[k] ? ' — not connected' : ''}</option>)}
            </select>
          </Field>
          <Field label="Drafts per run (max 5)"><Input type="number" value={String(cfg.maxDraftsPerRun)} onValue={(v) => up({ maxDraftsPerRun: Number(v) })} /></Field>
          <Field label="Drafts per day (max 40)"><Input type="number" value={String(cfg.maxDraftsPerDay)} onValue={(v) => up({ maxDraftsPerDay: Number(v) })} /></Field>
        </div>
        <div class="mt-3 flex flex-wrap gap-2 text-xs">
          {Object.entries({ 'workers-ai': 'Cloudflare AI', gemini: 'Gemini', openrouter: 'OpenRouter' }).map(([k, v]) => (
            <span class={`chip ${providers[k] ? 'bg-success/15 text-success' : 'bg-sunk text-mute'}`}>{providers[k] ? '✓' : '○'} {v}</span>
          ))}
        </div>
        <details class="mt-3 text-sm">
          <summary class="cursor-pointer font-medium text-ink">➕ Add a free Gemini key (better quality, reads PDFs) — optional</summary>
          <ol class="mt-2 list-decimal space-y-1 pl-5 text-body">
            <li>Open <a class="text-primary underline" href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a> and sign in with Gmail.</li>
            <li>Click <b>Create API key</b> and copy it.</li>
            <li>On your PC Terminal run <code class="rounded bg-sunk px-1">npx wrangler secret put GEMINI_API_KEY</code> and paste the key.</li>
            <li>Come back here and refresh — “Gemini ✓” will show.</li>
          </ol>
        </details>
        <details class="mt-2 text-sm">
          <summary class="cursor-pointer font-medium text-ink">Advanced: model names</summary>
          <div class="mt-2 grid gap-2 sm:grid-cols-3">
            <Field label="Cloudflare model"><Input value={cfg.llm.workersModel} onValue={(v) => up({ llm: { ...cfg.llm, workersModel: v.trim() } })} /></Field>
            <Field label="Gemini model"><Input value={cfg.llm.geminiModel} onValue={(v) => up({ llm: { ...cfg.llm, geminiModel: v.trim() } })} /></Field>
            <Field label="OpenRouter model"><Input value={cfg.llm.openrouterModel} onValue={(v) => up({ llm: { ...cfg.llm, openrouterModel: v.trim() } })} /></Field>
          </div>
        </details>
      </Card>

      {/* activity */}
      <Card title="🕑 Recent activity">
        {state.log.length === 0 ? <p class="text-sm text-mute">Nothing yet. Click “Check all sites now” to start.</p> : (
          <ul class="space-y-1.5 text-sm">
            {state.log.slice(0, 40).map((l) => (
              <li class="flex gap-2">
                <span>{LOG_ICON[l.type]}</span>
                <span class="min-w-0 flex-1 text-ink">{l.msg} {l.url && <a class="text-xs text-primary underline" href={l.url} target="_blank" rel="noopener">source</a>}</span>
                <span class="whitespace-nowrap font-mono text-[11px] text-mute">{ago(l.at)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
