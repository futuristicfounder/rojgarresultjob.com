// Homepage manager (banner, ticker, hot boxes, category boxes), static pages, and site settings.
import { useState } from 'preact/hooks';
import type { Change, FileRec } from './api';
import { CATEGORIES } from '../lib/categories';
import { Area, Btn, Card, Field, Ico, IconBtn, Input, Toggle, inputCls, slugify, today } from './ui';

const move = <T,>(a: T[], i: number, d: number) => { const j = i + d; if (j < 0 || j >= a.length) return a; const n = [...a]; [n[i], n[j]] = [n[j], n[i]]; return n; };

function SaveBar({ dirty, onSave }: { dirty: boolean; onSave: () => void }) {
  return (
    <div class="sticky bottom-3 z-10 flex justify-end">
      <Btn kind="primary" disabled={!dirty} onClick={onSave} class="shadow-soft"><Ico n="check" /> Save changes</Btn>
    </div>
  );
}

const LinkList = ({ items, onChange, max, labelKey, postOptions }: { items: any[]; onChange: (v: any[]) => void; max?: number; labelKey: 'text' | 'label'; postOptions: { label: string; url: string }[] }) => (
  <div class="space-y-2">
    {items.map((it, i) => (
      <div class="grid gap-1.5 rounded-lg border border-hairline p-2 sm:grid-cols-[1fr_1fr_auto]" key={i}>
        <Input value={it[labelKey]} onValue={(v) => onChange(items.map((x, j) => (j === i ? { ...x, [labelKey]: v } : x)))} placeholder="Text shown" />
        <div class="flex gap-1">
          <Input value={it.url} onValue={(v) => onChange(items.map((x, j) => (j === i ? { ...x, url: v } : x)))} placeholder="/latest-jobs/… or https://…" />
          <select class={`${inputCls} h-10 w-10 !px-1`} title="Pick a post" value="" onChange={(e) => {
            const p = postOptions.find((o) => o.url === (e.target as HTMLSelectElement).value);
            if (p) onChange(items.map((x, j) => (j === i ? { ...x, url: p.url, [labelKey]: x[labelKey] || p.label } : x)));
          }}>
            <option value="">📄</option>
            {postOptions.map((o) => <option value={o.url}>{o.label}</option>)}
          </select>
        </div>
        <div class="flex">
          <IconBtn n="arrow-up" title="Up" onClick={() => onChange(move(items, i, -1))} />
          <IconBtn n="chevron-down" title="Down" onClick={() => onChange(move(items, i, 1))} />
          <IconBtn n="x" title="Remove" danger onClick={() => onChange(items.filter((_, j) => j !== i))} />
        </div>
      </div>
    ))}
    {(!max || items.length < max) && <Btn onClick={() => onChange([...items, { [labelKey]: '', url: '' }])}><Ico n="plus" /> Add</Btn>}
  </div>
);;

export function HomeEditor({ settings, posts, onSave }: { settings: any; posts: FileRec[]; onSave: (s: any) => void }) {
  const [s, setS] = useState(() => structuredClone(settings));
  const [dirty, setDirty] = useState(false);
  const up = (p: any) => { setS((x: any) => ({ ...x, ...p })); setDirty(true); };
  const postOptions = posts.filter((p) => p.data.status === 'published').map((p) => ({ label: p.data.title, url: `/${p.path.replace(/^posts\//, '').replace(/\.json$/, '')}` }));

  return (
    <div class="space-y-5">
      <h1 class="text-2xl tracking-[-.04em]">🏠 Homepage manager</h1>

      <Card title="📢 Top alert banner">
        <div class="space-y-3">
          <Toggle on={s.alertBanner.show} onChange={(v) => up({ alertBanner: { ...s.alertBanner, show: v } })} label="Show banner" />
          <div class="grid gap-3 sm:grid-cols-2">
            <Field label="Text" hint="Leave text + link empty = automatic (newest open job form)"><Input value={s.alertBanner.text} onValue={(v) => up({ alertBanner: { ...s.alertBanner, text: v } })} /></Field>
            <Field label="Link"><Input value={s.alertBanner.url} onValue={(v) => up({ alertBanner: { ...s.alertBanner, url: v } })} /></Field>
          </div>
        </div>
      </Card>

      <Card title="📰 Breaking news ticker">
        <p class="mb-2 text-xs text-mute">Automatic: newest posts + posts with “Show in Breaking ticker” on. Add items below only to pin something extra. Links to deleted/expired posts are hidden by themselves.</p>
        <LinkList items={s.ticker} labelKey="text" postOptions={postOptions} onChange={(v) => up({ ticker: v })} />
      </Card>

      <Card title="🔥 Hot link boxes (max 8)">
        <p class="mb-2 text-xs text-mute">The big coloured boxes. Your picks below come first; empty slots fill with ⭐ featured, then the newest posts (mixed categories). Links to deleted/expired posts are hidden by themselves.</p>
        <LinkList items={s.hotLinks} labelKey="label" max={8} postOptions={postOptions} onChange={(v) => up({ hotLinks: v })} />
      </Card>

      <Card title="🗂️ Category boxes (order, title, number of rows)">
        <div class="space-y-2">
          {s.homeBoxes.map((b: any, i: number) => (
            <div class="grid items-center gap-2 rounded-lg border border-hairline p-2 sm:grid-cols-[auto_1fr_1fr_90px_auto]" key={i}>
              <span class="font-mono text-xs text-mute">#{i + 1}</span>
              <select class={`${inputCls} h-10`} value={b.category} onChange={(e) => up({ homeBoxes: s.homeBoxes.map((x: any, j: number) => (j === i ? { ...x, category: (e.target as HTMLSelectElement).value } : x)) })}>
                {CATEGORIES.map((c) => <option value={c.key}>{c.emoji} {c.label}</option>)}
              </select>
              <Input value={b.title} onValue={(v) => up({ homeBoxes: s.homeBoxes.map((x: any, j: number) => (j === i ? { ...x, title: v } : x)) })} placeholder="Box title" />
              <Input type="number" value={String(b.limit)} onValue={(v) => up({ homeBoxes: s.homeBoxes.map((x: any, j: number) => (j === i ? { ...x, limit: Math.max(1, Number(v) || 10) } : x)) })} />
              <div class="flex items-center">
                <Toggle on={b.show} onChange={(v) => up({ homeBoxes: s.homeBoxes.map((x: any, j: number) => (j === i ? { ...x, show: v } : x)) })} label="" />
                <IconBtn n="arrow-up" title="Up" onClick={() => up({ homeBoxes: move(s.homeBoxes, i, -1) })} />
                <IconBtn n="chevron-down" title="Down" onClick={() => up({ homeBoxes: move(s.homeBoxes, i, 1) })} />
                <IconBtn n="x" title="Remove" danger onClick={() => up({ homeBoxes: s.homeBoxes.filter((_: any, j: number) => j !== i) })} />
              </div>
            </div>
          ))}
          <Btn onClick={() => up({ homeBoxes: [...s.homeBoxes, { category: 'latest-jobs', title: 'New Box', limit: 10, show: true }] })}><Ico n="plus" /> Add box</Btn>
          <p class="text-xs text-mute">First 4 boxes form the top row; the rest go in the second row next to “Closing Soon” and “Saved Jobs”.</p>
        </div>
      </Card>
      <SaveBar dirty={dirty} onSave={() => { onSave(s); setDirty(false); }} />
    </div>
  );
}

export function PagesEditor({ files, onSave }: { files: FileRec[]; onSave: (ch: Change[]) => void }) {
  const [cur, setCur] = useState<FileRec | null>(null);
  const [d, setD] = useState<any>(null);
  const open = (f: FileRec) => { setCur(f); setD(structuredClone(f.data)); };
  if (!cur || !d)
    return (
      <div class="space-y-4">
        <div class="flex items-center justify-between"><h1 class="text-2xl tracking-[-.04em]">📄 Pages</h1>
          <Btn kind="primary" onClick={() => { const title = prompt('Page title?'); if (title) open({ path: `pages/${slugify(title)}.json`, data: { title, description: '', emoji: '📄', updated: today(), sections: [{ heading: '', body: '' }] } }); }}><Ico n="plus" /> New page</Btn>
        </div>
        <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {files.map((f) => (
            <button type="button" class="card lift p-4 text-left" onClick={() => open(f)}>
              <span class="text-2xl">{f.data.emoji}</span>
              <p class="mt-1 font-semibold text-ink">{f.data.title}</p>
              <p class="font-mono text-[11px] text-mute">/{f.path.replace(/^pages\//, '').replace(/\.json$/, '')}</p>
            </button>
          ))}
        </div>
        <p class="text-xs text-mute">Contact Us page has its own form; text pages here: About, Privacy, Terms, Disclaimer… Use <code>{'{domain}'}</code> and <code>{'{email}'}</code> as placeholders.</p>
      </div>
    );
  const up = (p: any) => setD((x: any) => ({ ...x, ...p }));
  return (
    <div class="space-y-4">
      <div class="flex flex-wrap items-center gap-2">
        <IconBtn n="arrow-right" title="Back" onClick={() => setCur(null)} />
        <h1 class="mr-auto text-xl tracking-[-.03em]">Edit page: {d.title}</h1>
        <Btn kind="danger" onClick={() => { if (confirm('Delete this page?')) { onSave([{ path: cur.path, delete: true }]); setCur(null); } }}><Ico n="trash" /> Delete</Btn>
        <Btn kind="primary" onClick={() => { onSave([{ path: cur.path, data: { ...d, updated: today() } }]); setCur(null); }}><Ico n="check" /> Save</Btn>
      </div>
      <Card>
        <div class="grid gap-3 sm:grid-cols-[80px_1fr]">
          <Field label="Emoji"><Input value={d.emoji} onValue={(v) => up({ emoji: v })} /></Field>
          <Field label="Title"><Input value={d.title} onValue={(v) => up({ title: v })} /></Field>
          <Field label="Meta description" class="sm:col-span-2"><Input value={d.description} onValue={(v) => up({ description: v })} /></Field>
        </div>
      </Card>
      {d.sections.map((s: any, i: number) => (
        <Card title={`Section ${i + 1}`} actions={<><IconBtn n="arrow-up" title="Up" onClick={() => up({ sections: move(d.sections, i, -1) })} /><IconBtn n="trash" title="Remove" danger onClick={() => up({ sections: d.sections.filter((_: any, j: number) => j !== i) })} /></>}>
          <div class="space-y-2">
            <Input value={s.heading} onValue={(v) => up({ sections: d.sections.map((x: any, j: number) => (j === i ? { ...x, heading: v } : x)) })} placeholder="Heading" />
            <Area rows={5} value={s.body} onValue={(v) => up({ sections: d.sections.map((x: any, j: number) => (j === i ? { ...x, body: v } : x)) })} placeholder="Text (supports **bold**, [links](/url), • bullets on new lines)" />
          </div>
        </Card>
      ))}
      <Btn onClick={() => up({ sections: [...d.sections, { heading: '', body: '' }] })}><Ico n="plus" /> Add section</Btn>
    </div>
  );
}

export function SettingsEditor({ settings, onSave }: { settings: any; onSave: (s: any) => void }) {
  const [s, setS] = useState(() => structuredClone(settings));
  const [dirty, setDirty] = useState(false);
  const up = (p: any) => { setS((x: any) => ({ ...x, ...p })); setDirty(true); };
  return (
    <div class="space-y-5">
      <h1 class="text-2xl tracking-[-.04em]">⚙️ Settings</h1>
      <Card title="Site">
        <div class="grid gap-3 sm:grid-cols-2">
          <Field label="Site name"><Input value={s.siteName} onValue={(v) => up({ siteName: v })} /></Field>
          <Field label="Contact email"><Input value={s.contactEmail} onValue={(v) => up({ contactEmail: v })} /></Field>
          <Field label="Tagline" class="sm:col-span-2" hint="Used in hero, footer and Google description"><Input value={s.tagline} onValue={(v) => up({ tagline: v })} /></Field>
          <Field label="Cloudflare Web Analytics token" class="sm:col-span-2" hint="Cloudflare dashboard → Web Analytics → Add site → copy the token. Free & cookie-less.">
            <Input value={s.analyticsToken} onValue={(v) => up({ analyticsToken: v })} placeholder="e.g. 3f2a…" />
          </Field>
          <Field label="Google Analytics Measurement ID" class="sm:col-span-2" hint="Google Analytics → Admin → Data streams → your site → copy the ID that starts with G-. Empty = off.">
            <Input value={s.gaId ?? ''} onValue={(v) => up({ gaId: v.trim().toUpperCase() })} placeholder="e.g. G-C73H8PRD0L" />
          </Field>
        </div>
      </Card>
      <Card title="📱 Social links">
        <div class="grid gap-3 sm:grid-cols-2">
          {['telegram', 'whatsapp', 'youtube', 'instagram', 'facebook', 'x'].map((k) => (
            <Field label={k[0].toUpperCase() + k.slice(1)} hint={k === 'telegram' || k === 'whatsapp' ? 'Shown as the big Join buttons' : 'Leave empty to hide'}>
              <Input value={s.social[k] || ''} onValue={(v) => up({ social: { ...s.social, [k]: v } })} placeholder="https://…" />
            </Field>
          ))}
        </div>
      </Card>
      <Card title="🧹 Auto-delete after expiry (days)">
        <p class="mb-3 text-xs text-mute">After a post’s expiry date it is hidden at once. It is permanently deleted after these extra days. Use <b>-1</b> for “never delete”.</p>
        <div class="grid gap-3 sm:grid-cols-5">
          {CATEGORIES.map((c) => (
            <Field label={`${c.emoji} ${c.short}`}>
              <Input type="number" value={String(s.retention[c.key] ?? 7)} onValue={(v) => up({ retention: { ...s.retention, [c.key]: Number(v) } })} />
            </Field>
          ))}
        </div>
      </Card>
      <SaveBar dirty={dirty} onSave={() => { onSave(s); setDirty(false); }} />
    </div>
  );
}
