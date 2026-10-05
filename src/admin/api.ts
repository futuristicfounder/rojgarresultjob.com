// Admin data layer. DEV: reads/writes local files via /__dev. PROD: Worker API → GitHub commit + R2.
export const DEV = import.meta.env.DEV;

export type FileRec = { path: string; data: any };
export type Change = { path: string; data?: any; delete?: boolean };

async function req<T = any>(url: string, init: RequestInit = {}): Promise<T> {
  let r: Response;
  try { r = await fetch(url, { credentials: 'same-origin', ...init }); }
  catch { throw Object.assign(new Error('No internet connection (or the site is unreachable). Your changes are kept — try again.'), { status: 0 }); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || `Server error (HTTP ${r.status}). Your changes are kept — try again in a minute.`), { status: r.status });
  return data as T;
}
const post = (url: string, body: unknown) => req(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

// Commits made after the last build are cached locally so the admin shows them immediately.
const OVERLAY = 'rrj-admin-overlay';
type Overlay = { at: string; changes: Change[] };
const readOverlay = (): Overlay[] => { try { return JSON.parse(localStorage.getItem(OVERLAY) || '[]'); } catch { return []; } };
const writeOverlay = (o: Overlay[]) => { try { localStorage.setItem(OVERLAY, JSON.stringify(o.slice(-50))); } catch {} };

export function applyChanges(files: FileRec[], changes: Change[]) {
  const map = new Map(files.map((f) => [f.path, f]));
  for (const c of changes) c.delete ? map.delete(c.path) : map.set(c.path, { path: c.path, data: c.data });
  return [...map.values()];
}

export const api = {
  async me() {
    if (DEV) return { ok: true, dev: true };
    return req('/api/me');
  },
  login: (password: string) => post('/api/login', { password }),
  logout: () => post('/api/logout', {}),

  async files(): Promise<{ files: FileRec[]; builtAt?: string }> {
    if (DEV) return req('/__dev/files');
    const snap = await req<{ files: FileRec[]; builtAt: string }>('/admin-data/content.json');
    // re-apply commits newer than this build
    const pending = readOverlay().filter((o) => o.at > snap.builtAt);
    writeOverlay(pending);
    return { files: pending.reduce((f, o) => applyChanges(f, o.changes), snap.files), builtAt: snap.builtAt };
  },

  async commit(changes: Change[], message: string) {
    if (DEV) return post('/__dev/commit', { changes });
    const r = await post('/api/commit', { changes, message });
    writeOverlay([...readOverlay(), { at: new Date().toISOString(), changes }]);
    return r;
  },

  health: (): Promise<{ github: { ok: boolean; error?: string; daysLeft?: number } }> => (DEV ? Promise.resolve({ github: { ok: true } }) : req('/api/health')),
  status: () => (DEV ? Promise.resolve({ state: 'dev' }) : req('/api/status')),

  async upload(file: File): Promise<{ url: string; key: string }> {
    const url = `${DEV ? '/__dev/upload' : '/api/upload'}?name=${encodeURIComponent(file.name)}`;
    return req(url, { method: 'POST', headers: { 'content-type': file.type || 'application/octet-stream' }, body: file });
  },
  media: (): Promise<{ files: { key: string; url: string; size: number }[] }> => req(DEV ? '/__dev/media' : '/api/media'),
  deleteMedia: (key: string) => req(`${DEV ? '/__dev/media' : '/api/media'}?key=${encodeURIComponent(key)}`, { method: 'DELETE' }),

  messages: (): Promise<{ messages: any[] }> => (DEV ? Promise.resolve({ messages: [] }) : req('/api/messages')),
  deleteMessage: (key: string) => req(`/api/messages?key=${encodeURIComponent(key)}`, { method: 'DELETE' }),
  importState: () => req('/api/import'),
  importRun: () => post('/api/import/run', {}),
  importEnabled: (enabled: boolean) => post('/api/import/enabled', { enabled }),
  importSource: (id: string, enabled: boolean) => post('/api/import/source', { id, enabled }),
  importGap: (min: number) => post('/api/import/gap', { min }),
  ai: () => req('/api/ai'),
  aiConfig: (cfg: unknown) => post('/api/ai/config', cfg),
  aiRun: (test: boolean) => post('/api/ai/run', { test }),
  aiDraft: (url: string, category: string) => post('/api/ai/draft', { url, category }),
  share: (): Promise<{ bot: boolean }> => (DEV ? Promise.resolve({ bot: false }) : req('/api/share')),
  shareTelegram: (chat: string, html: string) => post('/api/share/telegram', { chat, html }),
  cleanup: () => (DEV ? Promise.reject(new Error('Cleanup runs only on the live site (daily cron).')) : post('/api/cleanup', {})),
};
