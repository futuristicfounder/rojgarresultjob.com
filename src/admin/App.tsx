import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { api, applyChanges, DEV, type Change, type FileRec } from './api';
import { Btn, Ico, useLockScroll } from './ui';
import { Editor } from './Editor';
import { AutoImport } from './AutoImport';
import { Dashboard } from './Dashboard';
import { PostList } from './PostList';
import { HomeEditor, PagesEditor, SettingsEditor } from './SiteEditors';
import { MediaLibrary, MediaPicker } from './Media';
import { Messages } from './Messages';
import { SharePanel } from './Share';
import { newPost, type PostData } from '../lib/templates';

const CAT_WORDS: Record<CategoryKey, string[]> = {
  'latest-jobs': ['Online Form', 'Recruitment', 'Notification', 'Vacancy'],
  'admit-card': ['Admit Card', 'Hall Ticket', 'Call Letter'],
  result: ['Result', 'Merit List', 'Scorecard', 'Score Card'],
  'answer-key': ['Answer Key', 'Response Sheet'],
  syllabus: ['Syllabus', 'Exam Pattern'],
};
import type { CategoryKey } from '../lib/categories';

export type View = 'dashboard' | 'posts' | 'import' | 'home' | 'pages' | 'media' | 'share' | 'messages' | 'settings';
const NAV: { v: View; label: string; icon: string }[] = [
  { v: 'dashboard', label: 'Dashboard', icon: 'gauge' },
  { v: 'posts', label: 'Posts', icon: 'list' },
  { v: 'import', label: 'Auto Import', icon: 'download' },
  { v: 'home', label: 'Homepage', icon: 'layout-grid' },
  { v: 'pages', label: 'Pages', icon: 'file-text' },
  { v: 'media', label: 'Media / PDFs', icon: 'image' },
  { v: 'share', label: 'Social Share', icon: 'megaphone' },
  { v: 'messages', label: 'Messages', icon: 'mail' },
  { v: 'settings', label: 'Settings', icon: 'settings' },
];
const PENDING = 'rrj-admin-pending';
const RAIL = 'rrj-admin-rail'; // sidebar was left as an icon rail → open it that way next time (no jump 3s after load)

export default function App() {
  const [auth, setAuth] = useState<'loading' | 'in' | 'out'>('loading');
  useEffect(() => { api.me().then(() => setAuth('in')).catch(() => setAuth('out')); }, []);
  if (auth === 'loading') return <Splash />;
  if (auth === 'out') return <Login onIn={() => setAuth('in')} />;
  return <Shell onLogout={() => api.logout().finally(() => setAuth('out'))} />;
}

function Shell({ onLogout }: { onLogout: () => void }) {
  const [base, setBase] = useState<FileRec[] | null>(null);
  const [builtAt, setBuiltAt] = useState<string>();
  const [pending, setPending] = useState<Record<string, Change>>(() => { try { return JSON.parse(localStorage.getItem(PENDING) || '{}'); } catch { return {}; } });
  const [view, setView] = useState<View>('dashboard');
  const [postFilter, setPostFilter] = useState(''); // status filter when Posts is opened from a dashboard card
  const [editing, setEditing] = useState<{ path: string | null; data: PostData; copiedFrom?: string } | null>(null);
  const [picker, setPicker] = useState<((url: string) => void) | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  // Desktop sidebar: shrinks to an icon rail by itself after 3s without the mouse on it, or with the toggle button
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem(RAIL) === '1'; } catch { return false; } });
  const [hover, setHover] = useState(false);
  const [held, setHeld] = useState(false); // just collapsed by button while mouse still on it → stay a rail until mouse leaves
  const rail = collapsed && !(hover && !held); // icon-only (a hovered rail "peeks" open on top of the page without moving it)
  useEffect(() => {
    if (collapsed || hover) return;
    const t = setTimeout(() => setCollapsed(true), 3000);
    return () => clearTimeout(t);
  }, [collapsed, hover]);
  useEffect(() => { try { localStorage.setItem(RAIL, collapsed ? '1' : '0'); } catch {} }, [collapsed]);
  useLockScroll(menu);
  const [err, setErr] = useState<string | null>(null);
  const [pubErr, setPubErr] = useState<string | null>(null); // why publishing can't / didn't work

  const load = () => api.files().then((r) => { setBase(r.files); setBuiltAt(r.builtAt); }).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  const [tokWarn, setTokWarn] = useState<string | null>(null); // GitHub token about to expire
  // Check the GitHub connection up front so a broken token is visible before you click Publish
  const checkHealth = () => api.health().then((h) => {
    setPubErr(h.github.ok ? null : h.github.error || 'GitHub connection failed');
    const d = h.github.daysLeft;
    setTokWarn(h.github.ok && d !== undefined && d <= 14 ? `GitHub token expires in ${Math.max(0, d)} day(s). Make a new one (repo rojgarresultjob.com, Contents: Read and write) and save it with: npx wrangler secret put GITHUB_TOKEN — otherwise Publish and auto import stop on that day.` : null);
  });
  useEffect(() => { checkHealth().catch(() => {}); }, []);
  useEffect(() => { try { localStorage.setItem(PENDING, JSON.stringify(pending)); } catch {} }, [pending]);

  const files = useMemo(() => (base ? applyChanges(base, Object.values(pending)) : []), [base, pending]);
  const settings = files.find((f) => f.path === 'site/settings.json')?.data ?? {};
  const posts = files.filter((f) => f.path.startsWith('posts/'));
  const pendingCount = Object.keys(pending).length;

  const toastT = useRef<ReturnType<typeof setTimeout>>();
  const flash = (m: string) => { setToast(m); clearTimeout(toastT.current); toastT.current = setTimeout(() => setToast(null), 2600); };

  // Scroll: a new screen or an opened post starts at the top; closing the editor goes back to where you were in the list
  const listY = useRef(0);
  const editKey = editing ? editing.path || 'new' : '';
  const prevEdit = useRef('');
  useLayoutEffect(() => {
    const was = prevEdit.current;
    prevEdit.current = editKey;
    if (editKey && editKey !== was) { if (!was) listY.current = scrollY; scrollTo({ top: 0, behavior: 'instant' }); }
    else if (!editKey && was) scrollTo({ top: listY.current, behavior: 'instant' });
  }, [editKey]);
  useLayoutEffect(() => { scrollTo({ top: 0, behavior: 'instant' }); }, [view]);
  const live = useMemo(() => new Set((base ?? []).map((f) => f.path)), [base]);
  // Deleting something that was never published just drops it from the queue (no delete is sent to GitHub)
  const stage = (...ch: Change[]) => setPending((p) => { const n = { ...p }; ch.forEach((c) => { if (c.delete && !live.has(c.path)) delete n[c.path]; else n[c.path] = c; }); return n; });

  const savePost = (path: string, data: PostData, oldPath: string | null) => {
    const ch: Change[] = [{ path, data }];
    if (oldPath && oldPath !== path) ch.push({ path: oldPath, delete: true });
    stage(...ch);
    setEditing({ path, data });
    flash(data.status === 'draft' ? '✏️ Draft saved to queue' : '✅ Saved — click “Publish” to make it live');
  };

  async function publish() {
    if (!pendingCount) return;
    setBusy(true);
    try {
      const changes = Object.values(pending);
      const titles = changes.filter((c) => c.data?.title).map((c) => c.data.title).slice(0, 3).join(', ');
      const r = await api.commit(changes, `content: ${changes.length} change(s)${titles ? ` — ${titles}` : ''}`);
      setBase(files);
      setPending({});
      setPubErr(null);
      flash(DEV ? '🚀 Saved to files (dev). Page reloads automatically.' : r?.nothingToDo ? '✓ Already live — nothing new to publish.' : '🚀 Published! Site rebuilds in ~1 minute.');
    } catch (e: any) {
      setPubErr(e.message);
      alert('Publish failed: ' + e.message);
      if (e.status === 401) onLogout(); // changes stay saved in this browser → log in and publish again
    } finally {
      setBusy(false);
    }
  }

  // Copy a post into any category: keeps every box, swaps the category word in the title (e.g. "Answer Key" → "Result").
  const duplicate = (f: { data: PostData }, c: CategoryKey) => {
    const from = f.data.category as CategoryKey;
    let title = f.data.title;
    if (from !== c) {
      const hit = CAT_WORDS[from].find((w) => new RegExp(w, 'i').test(title));
      title = hit ? title.replace(new RegExp(hit, 'i'), CAT_WORDS[c][0]) : `${title} ${CAT_WORDS[c][0]}`;
    } else title += ' (copy)';
    setEditing({ path: null, data: { ...structuredClone(f.data), category: c, title, status: 'draft', liveAt: '' }, copiedFrom: f.data.title });
    setView('posts');
  };
  const create = (c: CategoryKey) => { setEditing({ path: null, data: newPost(c) }); setView('posts'); };

  if (err) return <div class="grid min-h-dvh place-items-center p-6 text-center"><div><p class="text-4xl">⚠️</p><p class="mt-2 text-ink">{err}</p><Btn class="mt-4" onClick={() => location.reload()}>Retry</Btn></div></div>;
  if (!base) return <Splash />;

  return (
    <div class={`min-h-dvh lg:grid ${collapsed ? 'lg:grid-cols-[64px_1fr]' : 'lg:grid-cols-[230px_1fr]'}`}>
      {/* sidebar */}
      <aside onMouseEnter={() => setHover(true)} onMouseLeave={() => { setHover(false); setHeld(false); }}
        class={`fixed inset-y-0 left-0 z-40 w-[230px] overflow-hidden border-r border-hairline bg-elevated transition-[transform,width] duration-200 lg:sticky lg:top-0 lg:h-dvh lg:translate-x-0 ${rail ? 'lg:w-[64px]' : 'lg:w-[230px]'} ${collapsed && !rail ? 'lg:shadow-soft' : ''} ${menu ? 'translate-x-0' : '-translate-x-full'}`}>
        <div class="flex h-full w-[230px] flex-col lg:w-full">
          <div class={`flex items-center gap-2 border-b border-hairline py-4 ${rail ? 'lg:justify-center lg:px-0' : 'px-4'}`}>
            <span class="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary text-sm font-bold text-on-primary">RRJ</span>
            <div class={rail ? 'lg:hidden' : ''}><p class="text-sm font-semibold text-ink">Admin Panel</p><p class="font-mono text-[10px] text-mute">{DEV ? 'DEV · local files' : 'LIVE'}</p></div>
          </div>
          <nav class="flex-1 space-y-0.5 p-2">
            {NAV.map((n) => (
              <button type="button" title={rail ? n.label : undefined} aria-label={n.label} onClick={() => { setView(n.v); setPostFilter(''); setEditing(null); setMenu(false); }}
                class={`flex w-full items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition ${rail ? 'lg:justify-center' : ''} ${view === n.v && !editing ? 'bg-primary text-on-primary' : 'text-body hover:bg-sunk'}`}>
                <Ico n={n.icon} class="shrink-0" /> <span class={rail ? 'lg:hidden' : ''}>{n.label}</span>
              </button>
            ))}
          </nav>
          <div class="space-y-1 border-t border-hairline p-2">
            <a href="/" target="_blank" title={rail ? 'View website' : undefined} aria-label="View website" class={`flex items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm text-body hover:bg-sunk ${rail ? 'lg:justify-center' : ''}`}><Ico n="external-link" class="shrink-0" /> <span class={rail ? 'lg:hidden' : ''}>View website</span></a>
            <button type="button" title={rail ? 'Dark / Light' : undefined} aria-label="Dark / Light" onClick={() => { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; try { localStorage.setItem('theme', t); } catch {} }}
              class={`flex w-full items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm text-body hover:bg-sunk ${rail ? 'lg:justify-center' : ''}`}><Ico n="moon" class="shrink-0" /> <span class={rail ? 'lg:hidden' : ''}>Dark / Light</span></button>
            {!DEV && <button type="button" title={rail ? 'Logout' : undefined} aria-label="Logout" onClick={onLogout} class={`flex w-full items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm text-body hover:bg-sunk ${rail ? 'lg:justify-center' : ''}`}><Ico n="log-out" class="shrink-0" /> <span class={rail ? 'lg:hidden' : ''}>Logout</span></button>}
            <button type="button" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              onClick={() => { if (collapsed) { setCollapsed(false); setHeld(false); } else { setCollapsed(true); setHeld(true); } }}
              class={`hidden w-full items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm text-mute hover:bg-sunk hover:text-ink lg:flex ${rail ? 'lg:justify-center' : ''}`}>
              <Ico n={collapsed ? 'panel-left-open' : 'panel-left-close'} class="shrink-0" /> <span class={rail ? 'lg:hidden' : ''}>{collapsed ? 'Expand' : 'Collapse'}</span>
            </button>
          </div>
        </div>
      </aside>
      {menu && <div class="fixed inset-0 z-30 bg-black/30 lg:hidden" onClick={() => setMenu(false)} />}

      <div class="min-w-0">
        {/* publish bar */}
        {/* fixed height (h-14): the editor's own sticky bar sits right under it */}
        <div class="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-hairline bg-elevated/95 px-3 backdrop-blur sm:px-4">
          <button type="button" class="grid h-10 w-10 shrink-0 place-items-center rounded-lg hover:bg-sunk lg:hidden" onClick={() => setMenu(true)} aria-label="Menu"><Ico n="menu" /></button>
          <div class="mr-auto flex min-w-0 items-center gap-2 text-sm">
            {pendingCount > 0 ? (
              <><span class="pulse-dot shrink-0 !bg-accent-deep" /><span class="truncate"><b class="text-ink">{pendingCount}</b> <span class="hidden sm:inline">change{pendingCount > 1 ? 's' : ''} </span>waiting<span class="hidden sm:inline"> to publish</span></span>
                <button type="button" class="shrink-0 text-xs text-mute underline" onClick={() => confirm('Discard all unpublished changes?') && setPending({})}>discard</button></>
            ) : <span class="truncate text-mute">✓ <span class="hidden min-[400px]:inline">Everything is </span>published{builtAt && <span class="hidden md:inline"> · last build {new Date(builtAt).toLocaleString()}</span>}</span>}
          </div>
          <Btn kind="primary" disabled={!pendingCount || busy} onClick={publish} class="shine shrink-0">
            {busy ? <span class="animate-spin"><Ico n="rotate-ccw" /></span> : <Ico n="send" />} Publish{pendingCount ? ` (${pendingCount})` : ''}
          </Btn>
        </div>

        {pubErr && (
          <div role="alert" class="flex items-start gap-2 border-b border-red-500/40 bg-red-500/10 px-4 py-2.5 text-sm text-ink">
            <span>⚠️</span><span class="mr-auto"><b>Publishing problem:</b> {pubErr}</span>
            <button type="button" class="text-xs text-mute underline" onClick={() => checkHealth().catch((e) => setPubErr(e.message))}>check again</button>
          </div>
        )}
        {!pubErr && tokWarn && (
          <div role="status" class="flex items-start gap-2 border-b border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-sm text-ink">
            <span>⏳</span><span><b>Heads-up:</b> {tokWarn}</span>
          </div>
        )}

        <div class="p-3 pb-[60vh] sm:p-6">{/* phones: lots of empty room below so the last items can be scrolled up to the middle */}
          {editing ? (
            <Editor
              key={editing.path || 'new'}
              initial={editing.data}
              path={editing.path}
              copiedFrom={editing.copiedFrom}
              existingPaths={new Set(posts.map((p) => p.path))}
              retention={settings.retention || {}}
              onSave={savePost}
              onClose={() => setEditing(null)}
              onPickMedia={(cb) => setPicker(() => cb)}
            />
          ) : view === 'dashboard' ? (
            <Dashboard posts={posts} settings={settings} pending={pending} onCreate={create} onOpen={(f) => setEditing({ path: f.path, data: f.data })} onGo={setView} onFilter={(s) => { setPostFilter(s); setView('posts'); }} />
          ) : view === 'posts' ? (
            <PostList key={postFilter} initialStatus={postFilter} posts={posts} pending={pending} onCreate={create}
              onEdit={(f) => setEditing({ path: f.path, data: f.data })}
              onDuplicate={duplicate}
              onStage={(ch) => { stage(...ch); flash(`Queued ${ch.length} change(s)`); }} />
          ) : view === 'import' ? (
            <AutoImport />
          ) : view === 'home' ? (
            <HomeEditor settings={settings} posts={posts} onSave={(s) => { stage({ path: 'site/settings.json', data: s }); flash('✅ Homepage saved to queue'); }} />
          ) : view === 'pages' ? (
            <PagesEditor files={files.filter((f) => f.path.startsWith('pages/'))} onSave={(ch) => { stage(...ch); flash('✅ Page saved to queue'); }} />
          ) : view === 'media' ? (
            <MediaLibrary />
          ) : view === 'share' ? (
            // only posts already published (a queued post has no live page yet)
            <SharePanel posts={posts.filter((f) => live.has(f.path) && !pending[f.path]?.delete)} settings={settings} onSave={(s) => { stage({ path: 'site/settings.json', data: s }); flash('✅ Share settings saved to queue — click Publish'); }} />
          ) : view === 'messages' ? (
            <Messages />
          ) : (
            <SettingsEditor settings={settings} onSave={(s) => { stage({ path: 'site/settings.json', data: s }); flash('✅ Settings saved to queue'); }} />
          )}
        </div>
      </div>

      {picker && <MediaPicker onPick={(u) => { picker(u); setPicker(null); }} onClose={() => setPicker(null)} />}
      {toast && <div role="status" class="fixed bottom-5 left-1/2 z-[60] w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 animate-[vt-in_.3s_ease] rounded-2xl text-center bg-ink px-5 py-2.5 text-sm font-medium text-canvas shadow-soft">{toast}</div>}
    </div>
  );
}

function Splash() {
  return <div class="grid min-h-dvh place-items-center"><div class="h-10 w-10 animate-spin rounded-full border-4 border-primary-soft border-t-primary" /></div>;
}

function Login({ onIn }: { onIn: () => void }) {
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <div class="relative grid min-h-dvh place-items-center overflow-hidden p-4">
      <div class="mesh" />
      <form class="card relative w-full max-w-sm space-y-4 p-6 shadow-soft" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setMsg('');
        try { await api.login(pw); onIn(); } catch (er: any) { setMsg(er.message); } finally { setBusy(false); }
      }}>
        <div class="text-center">
          <span class="mx-auto grid h-12 w-12 place-items-center rounded-xl bg-primary font-bold text-on-primary">RRJ</span>
          <h1 class="mt-3 text-xl tracking-[-.03em]">Admin Login</h1>
          <p class="text-xs text-mute">Rojgar Result Job</p>
        </div>
        <input type="password" autoFocus required placeholder="Admin password" value={pw} onInput={(e) => setPw((e.target as HTMLInputElement).value)}
          class="h-11 w-full rounded-lg border border-hairline bg-canvas px-3 text-ink outline-none focus:border-primary" />
        {msg && <p class="text-sm text-danger">{msg}</p>}
        <button class="btn-primary w-full" disabled={busy}><Ico n="lock" /> {busy ? 'Checking…' : 'Login'}</button>
      </form>
    </div>
  );
}
