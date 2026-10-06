import { useEffect, useState } from 'preact/hooks';
import { api, DEV, type Change, type FileRec } from './api';
import { CATEGORIES, CATEGORY_MAP, type CategoryKey } from '../lib/categories';
import { Card, Ico, today } from './ui';
import type { View } from './App';

const DAY = 864e5;

export function Dashboard({ posts, settings, pending, onCreate, onOpen, onGo, onFilter }: {
  posts: FileRec[]; settings: any; pending: Record<string, Change>; onCreate: (c: CategoryKey) => void; onOpen: (f: FileRec) => void; onGo: (v: View) => void;
  onFilter: (status: string) => void; // open Posts list filtered by status
}) {
  const t = today();
  const live = posts.filter((p) => p.data.status === 'published' && (!p.data.expiryDate || p.data.expiryDate >= t));
  const drafts = posts.filter((p) => p.data.status === 'draft');
  const expired = posts.filter((p) => p.data.expiryDate && p.data.expiryDate < t);
  const soon = live
    .filter((p) => p.data.expiryDate && p.data.expiryDate >= t && (new Date(p.data.expiryDate).getTime() - new Date(t).getTime()) / DAY <= 5)
    .sort((a, b) => a.data.expiryDate.localeCompare(b.data.expiryDate));
  const [status, setStatus] = useState<any>(null);
  useEffect(() => { api.status().then(setStatus).catch(() => setStatus({ state: 'unknown' })); }, []);

  const retention = settings.retention || {};
  const purgeSoon = expired.filter((p) => {
    const r = retention[p.data.category] ?? 7;
    return r >= 0;
  });
  const recent = [...posts].sort((a, b) => (b.data.updateDate || b.data.publishDate || '').localeCompare(a.data.updateDate || a.data.publishDate || '') || (b.data.liveAt || '').localeCompare(a.data.liveAt || '')).slice(0, 8);

  return (
    <div class="space-y-6">
      <div class="relative overflow-hidden rounded-2xl border border-hairline bg-elevated p-6">
        <div class="mesh opacity-50" />
        <div class="relative">
          <p class="eyebrow">Namaste 🙏</p>
          <h1 class="mt-1 text-2xl tracking-[-.04em] sm:text-3xl">What do you want to post today?</h1>
          <div class="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
            {CATEGORIES.map((c, i) => (
              <button type="button" onClick={() => onCreate(c.key)}
                class={`shine lift flex flex-col items-start gap-1 rounded-xl p-3 text-left ${i % 2 ? 'bg-accent text-on-accent' : 'bg-primary text-on-primary'}`}>
                <span class="text-2xl">{c.emoji}</span>
                <span class="text-sm font-semibold">+ New {c.short}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div class="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[
          ['Live posts', live.length, '🟢', 'live'],
          ['Drafts', drafts.length, '✏️', 'draft'],
          ['Expired (hidden)', expired.length, '⏳', 'expired'],
          ['Unpublished changes', Object.keys(pending).length, '📦', 'pending'],
          ['Build', DEV ? 'dev' : status?.state ?? '…', status?.state === 'success' || DEV ? '✅' : status?.state === 'failure' ? '❌' : '🔄', ''],
        ].map(([l, v, e, f]) => f ? (
          <button type="button" class="card lift p-4 text-left hover:border-primary" title={`Show ${String(l).toLowerCase()}`} onClick={() => onFilter(String(f))}>
            <p class="text-xl">{e}</p>
            <p class="text-2xl font-semibold tracking-[-.04em] text-ink">{v}</p>
            <p class="font-mono text-[10px] uppercase tracking-wider text-mute">{l} →</p>
          </button>
        ) : (
          <div class="card p-4">
            <p class="text-xl">{e}</p>
            <p class="text-2xl font-semibold tracking-[-.04em] text-ink">{v}</p>
            <p class="font-mono text-[10px] uppercase tracking-wider text-mute">{l}</p>
          </div>
        ))}
      </div>

      <div class="grid gap-4 lg:grid-cols-2">
        <Card title={<>⏰ Expiring in next 5 days ({soon.length})</>}>
          {soon.length ? (
            <ul class="divide-y divide-hairline-soft text-sm">
              {soon.map((p) => (
                <li class="flex items-center justify-between gap-2 py-2">
                  <button type="button" class="text-left text-ink hover:text-primary" onClick={() => onOpen(p)}>{p.data.title}</button>
                  <span class="chip shrink-0 bg-danger/10 text-danger">{p.data.expiryDate}</span>
                </li>
              ))}
            </ul>
          ) : <p class="text-sm text-mute">Nothing expiring soon.</p>}
          <p class="mt-3 text-[11px] text-mute">Tip: open a post and press <b>+7d</b> next to Expiry date to extend it.</p>
        </Card>

        <Card title="🕒 Recently updated" actions={<button type="button" class="text-xs text-primary" onClick={() => onGo('posts')}>All posts →</button>}>
          <ul class="divide-y divide-hairline-soft text-sm">
            {recent.map((p) => (
              <li class="flex items-center justify-between gap-2 py-2">
                <button type="button" class="truncate text-left text-ink hover:text-primary" onClick={() => onOpen(p)}>{CATEGORY_MAP[p.data.category as CategoryKey]?.emoji} {p.data.title}</button>
                <span class={`chip shrink-0 ${p.data.status === 'draft' ? 'bg-accent text-on-accent' : 'bg-success/15 text-success'}`}>{p.data.status}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="📊 Posts per category">
          <div class="space-y-2.5">
            {CATEGORIES.map((c) => {
              const n = live.filter((p) => p.data.category === c.key).length;
              const max = Math.max(1, ...CATEGORIES.map((x) => live.filter((p) => p.data.category === x.key).length));
              return (
                <div class="flex items-center gap-3 text-sm">
                  <span class="w-32 shrink-0 text-ink">{c.emoji} {c.label}</span>
                  <span class="h-2.5 flex-1 overflow-hidden rounded-full bg-sunk"><span class="block h-full rounded-full bg-gradient-to-r from-primary to-accent-deep transition-all duration-700" style={{ width: `${(n / max) * 100}%` }} /></span>
                  <span class="w-8 text-right font-mono text-xs">{n}</span>
                </div>
              );
            })}
          </div>
        </Card>

        <Card title="🧹 Auto-cleanup">
          <p class="text-sm">Every night the site hides expired posts and <b>permanently deletes</b> them after the retention period (plus their uploaded PDFs/images).</p>
          <ul class="mt-2 grid grid-cols-2 gap-1 text-xs">
            {CATEGORIES.map((c) => <li class="rounded bg-sunk px-2 py-1">{c.emoji} {c.short}: <b>{(retention[c.key] ?? 7) < 0 ? 'never' : `+${retention[c.key] ?? 7} days`}</b></li>)}
          </ul>
          <p class="mt-2 text-xs text-mute">{purgeSoon.length} expired post(s) waiting for deletion. Change days in Settings.</p>
          {!DEV && <button type="button" class="btn-ghost mt-3 !h-8 text-xs" onClick={() => confirm('Run cleanup now? Expired posts past retention will be deleted.') && api.cleanup().then((r: any) => alert(`Deleted ${r.purged.length} post(s), ${r.mediaDeleted} file(s).`)).catch((e) => alert(e.message))}><Ico n="rotate-ccw" /> Run cleanup now</button>}
        </Card>
      </div>

      <Card title="📈 Visitors & analytics">
        <p class="text-sm">Traffic stats come from <b>Cloudflare Web Analytics</b> (free, no cookies, no slowdown). Add your token in <button type="button" class="text-primary underline" onClick={() => onGo('settings')}>Settings</button>, then view stats here:</p>
        <a href="https://dash.cloudflare.com/?to=/:account/web-analytics" target="_blank" rel="noopener" class="btn-ghost mt-3 !h-9 text-sm"><Ico n="chart-column" /> Open analytics dashboard</a>
      </Card>
    </div>
  );
}
