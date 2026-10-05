// Social Share: every live post gets ready-made WhatsApp / Telegram / X / Facebook / Instagram text.
// Copy it or open the app with the text filled in. "Shared" ticks are kept in this browser.
import { useEffect, useMemo, useState } from 'preact/hooks';
import { api, type FileRec } from './api';
import { CATEGORIES } from '../lib/categories';
import { PLATFORMS, cardUrl, catLabel, openLink, shareText, shareUrl, type Platform, type ShareCfg } from '../lib/share';
import type { PostData } from '../lib/templates';
import { Area, Btn, Card, Field, Ico, Input, Toggle, inputCls, today } from './ui';

const KEY = 'rrj-shared';
type Shared = Record<string, Partial<Record<Platform, number>>>;
const readShared = (): Shared => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };

// Channel link from Settings → Social links counts only when it points at a real channel (not "https://t.me/")
const realLink = (u?: string) => !!u && /^https?:\/\/[^/]+\/(?!channel\/?$).{2,}/.test(u);
const CHANNEL: Partial<Record<Platform, string>> = { whatsapp: 'whatsapp', telegram: 'telegram', x: 'x', facebook: 'facebook', instagram: 'instagram' };

export function SharePanel({ posts, settings, onSave }: { posts: FileRec[]; settings: any; onSave: (s: any) => void }) {
  const [cfg, setCfg] = useState<ShareCfg & { telegramChat?: string }>(() => ({ utm: true, ...(settings.share || {}) }));
  const [dirty, setDirty] = useState(false);
  const [shared, setShared] = useState<Shared>(readShared);
  const [show, setShow] = useState<'todo' | 'all'>('todo');
  const [cat, setCat] = useState('');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(20);
  const [tg, setTg] = useState<{ bot: boolean } | null>(null);
  useEffect(() => { api.share().then(setTg).catch(() => setTg({ bot: false })); }, []);

  const up = (p: Partial<typeof cfg>) => { setCfg((c) => ({ ...c, ...p })); setDirty(true); };
  const [keep] = useState(() => new Set<string>()); // shared on this visit: stays in the list so you can post to more apps
  const mark = (path: string, p: Platform) => setShared((s) => {
    keep.add(path);
    const n = { ...s, [path]: { ...s[path], [p]: Date.now() } };
    try { localStorage.setItem(KEY, JSON.stringify(n)); } catch {}
    return n;
  });

  const t = today();
  const live = useMemo(
    () => posts
      .filter((f) => f.data.status === 'published' && !(f.data.expiryDate && f.data.expiryDate < t))
      .sort((a, b) => (b.data.publishDate || '').localeCompare(a.data.publishDate || '')),
    [posts],
  );
  const todo = live.filter((f) => !shared[f.path]);
  const list = (show === 'todo' ? live.filter((f) => !shared[f.path] || keep.has(f.path)) : live).filter((f) => (!cat || f.data.category === cat) && (!q || f.data.title.toLowerCase().includes(q.toLowerCase())));
  const channels = PLATFORMS.filter((p) => realLink(settings.social?.[CHANNEL[p.key]!]));

  return (
    <div class="space-y-5">
      <div>
        <h1 class="text-2xl tracking-[-.04em]">📣 Social Share</h1>
        <p class="mt-1 text-sm text-mute">Every new post gets a ready message for each app. Tap <b>Copy</b> or <b>Open app</b> → choose your channel → send.</p>
      </div>

      <div class="grid gap-3 sm:grid-cols-3">
        <div class="card p-4"><p class="text-3xl font-bold text-ink">{todo.length}</p><p class="text-xs text-mute">live posts not shared yet</p></div>
        <div class="card p-4 sm:col-span-2">
          <p class="mb-2 text-xs font-semibold text-ink">Your channels</p>
          {channels.length ? (
            <div class="flex flex-wrap gap-2">
              {channels.map((p) => <a href={settings.social[CHANNEL[p.key]!]} target="_blank" rel="noopener" class="chip border border-hairline text-ink">{p.emoji} {p.label} <Ico n="external-link" /></a>)}
            </div>
          ) : <p class="text-xs text-mute">No channel added yet. Add your channel links in <b>Settings → Social links</b> later — messages work without them.</p>}
        </div>
      </div>

      <Card title="⚙️ Message settings">
        <div class="grid gap-3 sm:grid-cols-2">
          <Field label="Extra hashtags" hint="Added to every message. #SSC, #AdmitCard etc. are added automatically.">
            <Input value={cfg.hashtags || ''} onValue={(v) => up({ hashtags: v })} placeholder="#RojgarResultJob #Naukri" />
          </Field>
          <Field label="Footer line (optional)" hint="e.g. 👉 Join our channel for daily updates">
            <Input value={cfg.footer || ''} onValue={(v) => up({ footer: v })} placeholder="👉 Share with friends who need a job" />
          </Field>
          <div class="sm:col-span-2"><Toggle on={cfg.utm !== false} onChange={(v) => up({ utm: v })} label="Track clicks per app (adds ?utm_source=whatsapp to links, shows in analytics)" /></div>
        </div>
        <div class="mt-4 rounded-lg border border-hairline bg-sunk/60 p-3 text-sm">
          <p class="font-semibold text-ink">🤖 Auto-post to Telegram channel {tg?.bot ? <span class="text-success">· bot connected</span> : <span class="text-mute">· not connected yet</span>}</p>
          <p class="mt-1 text-xs text-mute">When on, every brand-new post is posted to your Telegram channel by itself, a few minutes after it goes live. (WhatsApp, Instagram and Facebook channels don’t allow free auto-posting — use Copy / Open app for those.)</p>
          <div class="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="Telegram channel" hint="Your channel’s @username. Add the bot to the channel as admin first.">
              <Input value={cfg.telegramChat || ''} onValue={(v) => up({ telegramChat: v.trim() })} placeholder="@rojgarresultjob" />
            </Field>
            <div class="flex items-end pb-6"><Toggle on={!!cfg.telegramAuto} onChange={(v) => up({ telegramAuto: v })} label="Auto-post new posts" /></div>
          </div>
          {!tg?.bot && <p class="text-xs text-mute">Setup later: create a bot with <b>@BotFather</b> on Telegram → copy its token → run <code class="rounded bg-canvas px-1">npx wrangler secret put TELEGRAM_BOT_TOKEN</code> and paste it.</p>}
        </div>
        {dirty && <div class="mt-4 flex justify-end"><Btn kind="primary" onClick={() => { onSave({ ...settings, share: cfg }); setDirty(false); }}><Ico n="check" /> Save settings</Btn></div>}
      </Card>

      <div class="flex flex-wrap items-center gap-2">
        <div class="flex overflow-hidden rounded-lg border border-hairline text-sm">
          {(['todo', 'all'] as const).map((k) => (
            <button type="button" onClick={() => setShow(k)} class={`px-3 py-1.5 ${show === k ? 'bg-primary text-on-primary' : 'text-body hover:bg-sunk'}`}>{k === 'todo' ? `Not shared (${todo.length})` : `All live (${live.length})`}</button>
          ))}
        </div>
        <select class={`${inputCls} h-9 !w-auto`} value={cat} onChange={(e) => setCat((e.target as HTMLSelectElement).value)}>
          <option value="">All categories</option>
          {CATEGORIES.map((c) => <option value={c.key}>{c.emoji} {c.label}</option>)}
        </select>
        <input class={`${inputCls} h-9 !w-auto flex-1`} placeholder="Search post…" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
      </div>

      {list.length === 0 ? (
        <p class="card p-8 text-center text-mute">{show === 'todo' ? '🎉 All live posts are shared.' : 'No live posts.'}</p>
      ) : (
        <div class="space-y-3">
          {list.slice(0, limit).map((f) => <ShareCard key={f.path} f={f} cfg={cfg} done={shared[f.path] || {}} tgReady={!!tg?.bot && !!cfg.telegramChat} onShared={(p) => mark(f.path, p)} />)}
          {list.length > limit && <Btn class="w-full" onClick={() => setLimit((l) => l + 20)}>Show more ({list.length - limit})</Btn>}
        </div>
      )}
    </div>
  );
}

function ShareCard({ f, cfg, done, tgReady, onShared }: { f: FileRec; cfg: ShareCfg & { telegramChat?: string }; done: Partial<Record<Platform, number>>; tgReady: boolean; onShared: (p: Platform) => void }) {
  const d = f.data as PostData;
  const [open, setOpen] = useState(false);
  const [p, setP] = useState<Platform>('whatsapp');
  const url = shareUrl(location.origin, f.path, p, cfg);
  const auto = useMemo(() => shareText(d, url, p, cfg), [d, url, p, cfg]);
  const [edits, setEdits] = useState<Partial<Record<Platform, string>>>({});
  const text = edits[p] ?? auto;
  const [msg, setMsg] = useState('');
  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(''), 2200); };

  const copy = async () => {
    try { await navigator.clipboard.writeText(text); } catch {
      const ta = document.createElement('textarea'); ta.value = text; document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove();
    }
    onShared(p); flash('✅ Copied — paste it in your channel');
  };
  const link = openLink(p, text, url);
  const canNative = typeof navigator !== 'undefined' && 'share' in navigator;

  return (
    <section class="card overflow-hidden">
      <button type="button" onClick={() => setOpen(!open)} class="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-sunk/60">
        <span class="min-w-0 flex-1">
          <span class="block truncate text-sm font-semibold text-ink">{d.title}</span>
          <span class="text-[11px] text-mute">{catLabel(d.category)}</span>
        </span>
        <span class="flex gap-1 text-sm" title="Shared on">{PLATFORMS.filter((x) => done[x.key]).map((x) => <span>{x.emoji}</span>)}</span>
        {!Object.keys(done).length && <span class="rounded-full bg-accent px-2 py-0.5 text-[10px] font-bold text-ink">NEW</span>}
        <Ico n="chevron-down" class={`transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div class="border-t border-hairline p-4">
          <div class="mb-3 flex flex-wrap gap-1.5">
            {PLATFORMS.map((x) => (
              <button type="button" onClick={() => setP(x.key)} class={`chip border ${p === x.key ? 'border-primary bg-primary text-on-primary' : 'border-hairline text-body'}`}>
                {x.emoji} {x.label}{done[x.key] ? ' ✓' : ''}
              </button>
            ))}
          </div>
          <CardImage path={f.path} title={d.title} text={text} onShared={() => onShared(p)} />
          <Area rows={12} value={text} onValue={(v) => setEdits((e) => ({ ...e, [p]: v }))} class="font-mono !text-[13px]" />
          <div class="mt-3 flex flex-wrap items-center gap-2">
            <Btn kind="primary" onClick={copy}><Ico n="copy" /> Copy</Btn>
            {link && <a href={link} target="_blank" rel="noopener" onClick={() => onShared(p)} class="btn-ghost !h-9 !px-3"><Ico n="external-link" /> Open {PLATFORMS.find((x) => x.key === p)!.label}</a>}
            {canNative && <Btn onClick={() => navigator.share({ text }).then(() => onShared(p)).catch(() => {})}><Ico n="share-2" /> Share…</Btn>}
            {p === 'telegram' && tgReady && (
              <Btn onClick={() => api.shareTelegram(cfg.telegramChat!, shareText(d, url, 'telegram', cfg, true)).then(() => { onShared('telegram'); flash('✈️ Posted to Telegram channel'); }).catch((e) => flash('⚠️ ' + e.message))}>
                <Ico n="send" /> Post to channel now
              </Btn>
            )}
            {edits[p] !== undefined && <button type="button" class="text-xs text-mute underline" onClick={() => setEdits((e) => { const n = { ...e }; delete n[p]; return n; })}>reset text</button>}
            {msg && <span class="text-sm text-ink">{msg}</span>}
          </div>
          {p === 'instagram' && <p class="mt-2 text-xs text-mute">Instagram doesn’t allow links in posts: copy this caption, post it with an image, and keep your site link in bio.</p>}
          {p === 'whatsapp' && <p class="mt-2 text-xs text-mute">WhatsApp Channel: tap Copy → open your channel → paste. (“Open WhatsApp” sends to a chat or group.)</p>}
        </div>
      )}
    </section>
  );
}

// Auto image card: preview, download, or share image + text together (phones → WhatsApp channel etc.)
function CardImage({ path, title, text, onShared }: { path: string; title: string; text: string; onShared: () => void }) {
  const src = cardUrl(path);
  const name = src.split('/').pop()!;
  const [ok, setOk] = useState(true);
  const shareImg = async () => {
    try {
      const blob = await fetch(src).then((r) => (r.ok ? r.blob() : Promise.reject()));
      const file = new File([blob], name, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], text }); onShared(); }
      else alert('This browser can’t share images directly. Use Download, then attach it in the app.');
    } catch {}
  };
  if (!ok) return <p class="mb-3 rounded-lg bg-sunk p-3 text-xs text-mute">🖼️ Image card appears here after the site rebuilds (about 2 minutes after publishing).</p>;
  return (
    <div class="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center">
      <a href={src} target="_blank" rel="noopener" class="block overflow-hidden rounded-lg border border-hairline sm:w-72"><img src={src} alt={title} loading="lazy" width={1200} height={630} class="block h-auto w-full" onError={() => setOk(false)} /></a>
      <div class="flex flex-wrap gap-2 sm:flex-col">
        <a href={src} download={name} class="btn-ghost !h-9 !px-3"><Ico n="download" /> Download image</a>
        {'canShare' in navigator && <Btn onClick={shareImg}><Ico n="share-2" /> Share image + text</Btn>}
        <p class="text-[11px] text-mute sm:max-w-48">Also shows by itself as the link preview when the post link is shared.</p>
      </div>
    </div>
  );
}
