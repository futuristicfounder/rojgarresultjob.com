// Auto import card: new posts from rojgarresult.com facts, every 20 min on Cloudflare (replaces the old .bat file).
import { useEffect, useState } from 'preact/hooks';
import { api } from './api';
import { Btn, Card, Ico, Toggle } from './ui';

type Log = { at: string; type: 'added' | 'published' | 'error' | 'info'; msg: string };
type St = { enabled: boolean; lastRun?: string; lastCommit?: string; queue: unknown[]; pending: string[]; seenCount: number; log: Log[] };
const ICON: Record<Log['type'], string> = { added: '➕', published: '🚀', error: '⚠️', info: 'ℹ️' };
const ago = (iso?: string) => {
  if (!iso) return 'never';
  const m = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

export function AutoImport() {
  const [s, setS] = useState<St | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const load = () => api.importState().then(setS).catch((e) => setMsg(`⚠️ ${e.message}`));
  useEffect(() => { load(); }, []);

  const run = async () => {
    setBusy(true); setMsg('');
    try {
      const r = await api.importRun();
      if (r.skipped) setMsg(`Skipped: ${r.skipped}`);
      else {
        const why = Object.entries((r.reasons || {}) as Record<string, number>).map(([k, n]) => `${n} ${k}`).join(', ');
        setMsg([
          r.published ? `🚀 ${r.published} new post(s) sent live — site updates in ~2 minutes.` : r.added ? `${r.added} new post(s) found.` : 'No new posts in this batch.',
          !r.published && r.pending ? `⚠️ ${r.pending} post(s) still waiting — publishing failed, see the list below.` : '',
          why && `Skipped: ${why}.`,
          r.queued ? `${r.queued} more pages to check — they are checked automatically every 20 min (or click again).` : '',
        ].filter(Boolean).join(' '));
      }
      await load();
    } catch (e) { setMsg(`⚠️ ${(e as Error).message}`); }
    setBusy(false);
  };
  const toggle = async (v: boolean) => { await api.importEnabled(v).catch((e) => alert(e.message)); load(); };

  return (
    <Card title="📥 Auto import — new posts by itself">
      {!s ? <div class="skeleton h-24 rounded-xl" /> : (
        <div class="space-y-3">
          <div class="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
            <Toggle on={s.enabled} onChange={toggle} label={s.enabled ? 'ON — checks every 20 min' : 'OFF'} />
            <span class="text-mute">Last check: <b class="text-ink">{ago(s.lastRun)}</b></span>
            <span class="text-mute">Last published: <b class="text-ink">{ago(s.lastCommit)}</b></span>
            <span class="text-mute">Waiting: <b class="text-ink">{s.pending.length}</b></span>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <Btn kind="primary" disabled={busy} onClick={run}>{busy ? <span class="animate-spin"><Ico n="rotate-ccw" /></span> : <Ico n="download" />} Import & publish now</Btn>
            <span class="text-xs text-mute">Only facts + official links. Posts already on the site (or deleted by you) are never touched. New posts go live together every 2 hours.</span>
          </div>
          {msg && <p class="rounded-lg bg-sunk p-3 text-sm text-ink">{msg}</p>}
          {s.log.length > 0 && (
            <ul class="max-h-56 space-y-1 overflow-auto text-sm">
              {[...s.log].reverse().slice(0, 15).map((l) => (
                <li class="flex gap-2"><span>{ICON[l.type]}</span><span class="min-w-0 flex-1 text-ink">{l.msg}</span><span class="whitespace-nowrap font-mono text-[11px] text-mute">{ago(l.at)}</span></li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}
