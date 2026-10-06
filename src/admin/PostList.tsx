import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Change, FileRec } from './api';
import { CATEGORIES, CATEGORY_MAP, type CategoryKey } from '../lib/categories';
import { Btn, Ico, IconBtn, inputCls, today } from './ui';
import { liveStamp } from '../lib/format';

const PAGE = 60;

export function PostList({ posts, pending, onCreate, onEdit, onDuplicate, onStage, initialStatus = '' }: {
  posts: FileRec[]; pending: Record<string, Change>; onCreate: (c: CategoryKey) => void;
  onEdit: (f: FileRec) => void; onDuplicate: (f: FileRec, c: CategoryKey) => void; onStage: (ch: Change[]) => void;
  initialStatus?: string;
}) {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<string>('');
  const [st, setSt] = useState<string>(initialStatus);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [newCat, setNewCat] = useState<CategoryKey>('latest-jobs');
  const t = today();
  // Long lists draw in pages of 60 (fast to open and scroll on phones)
  const [limit, setLimit] = useState(PAGE);
  useEffect(() => setLimit(PAGE), [q, cat, st]);

  const statusOf = (f: FileRec) => (f.data.status === 'draft' ? 'draft' : f.data.expiryDate && f.data.expiryDate < t ? 'expired' : 'live');
  const list = useMemo(
    () =>
      posts
        .filter((f) => (!cat || f.data.category === cat) && (!st || (st === 'pending' ? !!pending[f.path] : statusOf(f) === st)) && (!q || f.data.title.toLowerCase().includes(q.toLowerCase())))
        .sort((a, b) => (b.data.updateDate || b.data.publishDate || '').localeCompare(a.data.updateDate || a.data.publishDate || '') || (b.data.liveAt || '').localeCompare(a.data.liveAt || '')),
    [posts, pending, q, cat, st],
  );
  const toggle = (p: string) => setSel((s) => { const n = new Set(s); n.has(p) ? n.delete(p) : n.add(p); return n; });
  const bulk = (fn: (f: FileRec) => Change) => { onStage(list.filter((f) => sel.has(f.path)).map(fn)); setSel(new Set()); };
  const actions = (f: FileRec, s: string) => (
    <span class="inline-flex items-center">
      <IconBtn n="pencil" title="Edit" onClick={() => onEdit(f)} />
      <select title="Copy this post into a category" aria-label="Copy to category"
        class="mx-1 h-8 cursor-pointer rounded-md border border-hairline bg-elevated px-1.5 text-xs font-medium text-ink hover:border-primary"
        value="" onChange={(e) => { const v = (e.target as HTMLSelectElement).value as CategoryKey; (e.target as HTMLSelectElement).value = ''; if (v) onDuplicate(f, v); }}>
        <option value="">📋 Copy to…</option>
        {CATEGORIES.map((c) => <option value={c.key}>{c.emoji} {c.label}</option>)}
      </select>
      {s !== 'draft' && <a class="grid h-8 w-8 place-items-center rounded-md text-mute hover:bg-sunk hover:text-primary" title="View" target="_blank" href={`/${f.path.replace(/^posts\//, '').replace(/\.json$/, '')}`}><Ico n="external-link" /></a>}
      <IconBtn n="trash" title="Delete" danger onClick={() => confirm(`Delete “${f.data.title}”?`) && onStage([{ path: f.path, delete: true }])} />
    </span>
  );
  const chipCls = (s: string) => `chip ${s === 'live' ? 'bg-success/15 text-success' : s === 'draft' ? 'bg-accent text-on-accent' : 'bg-danger/10 text-danger'}`;

  return (
    <div class="space-y-4">
      <div class="flex flex-wrap items-end gap-2">
        <h1 class="w-full text-2xl tracking-[-.04em] sm:mr-auto sm:w-auto">Posts <span class="font-mono text-sm text-mute">({list.length})</span></h1>
        <select class={`${inputCls} h-9 min-w-0 flex-1 sm:w-auto sm:flex-none`} value={newCat} onChange={(e) => setNewCat((e.target as HTMLSelectElement).value as CategoryKey)}>
          {CATEGORIES.map((c) => <option value={c.key}>{c.emoji} {c.label}</option>)}
        </select>
        <Btn kind="primary" onClick={() => onCreate(newCat)}><Ico n="plus" /> New post</Btn>
      </div>

      <div class="card flex flex-wrap gap-2 p-2">
        <input type="search" class={`${inputCls} h-9 w-full sm:w-auto sm:min-w-[200px] sm:flex-1`} placeholder="🔍 Search title…" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
        <select class={`${inputCls} h-9 min-w-0 flex-1 sm:w-auto sm:flex-none`} value={cat} onChange={(e) => setCat((e.target as HTMLSelectElement).value)}>
          <option value="">All categories</option>
          {CATEGORIES.map((c) => <option value={c.key}>{c.emoji} {c.label}</option>)}
        </select>
        <select class={`${inputCls} h-9 min-w-0 flex-1 sm:w-auto sm:flex-none`} value={st} onChange={(e) => setSt((e.target as HTMLSelectElement).value)}>
          <option value="">Any status</option><option value="live">🟢 Live</option><option value="draft">✏️ Draft</option><option value="expired">⏳ Expired</option><option value="pending">📦 Unpublished</option>
        </select>
      </div>

      {sel.size > 0 && (
        <div class="card flex flex-wrap items-center gap-2 border-primary/40 bg-primary-soft p-2 text-sm">
          <b class="px-2 text-primary-deep">{sel.size} selected</b>
          <Btn onClick={() => bulk((f) => ({ path: f.path, data: { ...f.data, status: 'published' } }))}>Publish</Btn>
          <Btn onClick={() => bulk((f) => ({ path: f.path, data: { ...f.data, status: 'draft' } }))}>Make draft</Btn>
          <Btn onClick={() => bulk((f) => ({ path: f.path, data: { ...f.data, expiryDate: new Date(new Date(f.data.expiryDate || t).getTime() + 7 * 864e5).toISOString().slice(0, 10) } }))}>Extend +7 days</Btn>
          <Btn kind="danger" onClick={() => confirm(`Delete ${sel.size} post(s)?`) && bulk((f) => ({ path: f.path, delete: true }))}>Delete</Btn>
        </div>
      )}

      <div class="card overflow-x-auto">
        {/* phones: title + one small line (category · status · dates) + buttons; wide screens: full table */}
        <table class="w-full text-sm">
          <thead class="bg-sunk text-left font-mono text-[10px] uppercase tracking-wider text-mute">
            <tr>
              <th class="w-8 p-3"><input type="checkbox" checked={sel.size > 0 && sel.size === list.length} onChange={(e) => setSel((e.target as HTMLInputElement).checked ? new Set(list.map((f) => f.path)) : new Set())} /></th>
              <th class="p-3">Title</th><th class="hidden p-3 md:table-cell">Category</th><th class="hidden p-3 md:table-cell">Status</th><th class="hidden p-3 lg:table-cell">Expiry</th><th class="hidden p-3 lg:table-cell">Updated</th><th class="hidden p-3 xl:table-cell">Went live</th><th class="hidden p-3 md:table-cell"></th>
            </tr>
          </thead>
          <tbody>
            {list.slice(0, limit).map((f) => {
              const s = statusOf(f);
              const c = CATEGORY_MAP[f.data.category as CategoryKey];
              return (
                <tr class="border-t border-hairline-soft align-top hover:bg-hairline-soft md:align-middle">
                  <td class="p-3"><input type="checkbox" aria-label="Select" checked={sel.has(f.path)} onChange={() => toggle(f.path)} /></td>
                  <td class="p-3 pl-0 md:max-w-[420px] md:pl-3">
                    <button type="button" class="text-left font-medium text-ink hover:text-primary" onClick={() => onEdit(f)}>{f.data.title}</button>
                    <div class="flex gap-1">
                      {pending[f.path] && <span class="chip bg-accent text-on-accent !text-[9px]">● unpublished</span>}
                      {f.data.featured && <span class="chip bg-primary-soft text-primary-deep !text-[9px]">⭐ featured</span>}
                      {f.data.ticker && <span class="chip bg-primary-soft text-primary-deep !text-[9px]">📢 ticker</span>}
                    </div>
                    <div class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-mute md:hidden">
                      <span>{c?.emoji} {c?.short}</span><span class={chipCls(s)}>{s}</span>
                      <span class="font-mono">exp {f.data.expiryDate || '∞'}</span>
                      {f.data.liveAt && <span class="font-mono">live {liveStamp(f.data.liveAt)}</span>}
                    </div>
                    <div class="-ml-2 mt-1 md:hidden">{actions(f, s)}</div>
                  </td>
                  <td class="hidden whitespace-nowrap p-3 md:table-cell">{c?.emoji} {c?.short}</td>
                  <td class="hidden p-3 md:table-cell"><span class={chipCls(s)}>{s}</span></td>
                  <td class="hidden whitespace-nowrap p-3 font-mono text-xs lg:table-cell">{f.data.expiryDate || '∞'}</td>
                  <td class="hidden whitespace-nowrap p-3 font-mono text-xs lg:table-cell">{f.data.updateDate}</td>
                  <td class="hidden whitespace-nowrap p-3 font-mono text-xs xl:table-cell">{liveStamp(f.data.liveAt) || <span class="text-mute">—</span>}</td>
                  <td class="hidden whitespace-nowrap p-3 text-right md:table-cell">{actions(f, s)}</td>
                </tr>
              );
            })}
            {list.length === 0 && <tr><td colSpan={8} class="p-10 text-center text-mute">No posts found.</td></tr>}
          </tbody>
        </table>
      </div>
      {list.length > limit && (
        <div class="flex justify-center">
          <Btn onClick={() => setLimit((n) => n + PAGE)}>Show more ({list.length - limit} left)</Btn>
        </div>
      )}
    </div>
  );
}
