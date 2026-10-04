// New post → queued in R2 → every 5 min the cron sends one OneSignal push
// once the page is actually live (build takes ~2 min), so the tap never 404s.
import { ONESIGNAL_APP_ID } from '../push';
import { CATEGORY_MAP, type CategoryKey } from '../categories';

export interface PushEnv { ASSETS: Fetcher; MEDIA?: R2Bucket; ONESIGNAL_API_KEY?: string; SITE_URL?: string }
type Item = { path: string; title: string; category: CategoryKey; at: number };

const Q = '_push/queue/';
const keyOf = (p: string) => Q + p.replace(/^posts\//, '').replace(/\.json$/, '').replace(/\//g, '__') + '.json';
const urlOf = (base: string, p: string) => `${base.replace(/\/$/, '')}/${p.replace(/^posts\//, '').replace(/\.json$/, '')}/`;

/** Called on admin publish: queue brand-new published posts (not edits). */
export async function queuePush(env: PushEnv, origin: string, changes: { path: string; data?: any; delete?: boolean }[]) {
  if (!ONESIGNAL_APP_ID || !env.MEDIA) return 0;
  let n = 0;
  for (const c of changes) {
    if (c.delete || !c.path.startsWith('posts/') || c.data?.status !== 'published') continue;
    const live = await env.ASSETS.fetch(new Request(urlOf(origin, c.path)));
    if (live.status === 200) continue; // already live → it's an edit, no alert
    const item: Item = { path: c.path, title: c.data.title, category: c.data.category, at: Date.now() };
    await env.MEDIA.put(keyOf(c.path), JSON.stringify(item));
    n++;
  }
  return n;
}

/** Cron (every 5 min): send queued alerts whose page is live; drop items older than 3 h. */
export async function flushPush(env: PushEnv) {
  if (!ONESIGNAL_APP_ID || !env.MEDIA) return { sent: 0 };
  const site = env.SITE_URL || 'https://rojgarresultjob.com';
  const list = await env.MEDIA.list({ prefix: Q, limit: 20 });
  let sent = 0;
  for (const o of list.objects) {
    const item = (await (await env.MEDIA.get(o.key))?.json()) as Item | undefined;
    if (!item) { await env.MEDIA.delete(o.key); continue; }
    const url = urlOf(site, item.path);
    const live = await env.ASSETS.fetch(new Request(url));
    if (live.status !== 200) {
      if (Date.now() - item.at > 3 * 3600_000) await env.MEDIA.delete(o.key);
      continue;
    }
    if (env.ONESIGNAL_API_KEY) {
      const cat = CATEGORY_MAP[item.category];
      const r = await fetch('https://api.onesignal.com/notifications?c=push', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Key ${env.ONESIGNAL_API_KEY}` },
        body: JSON.stringify({
          app_id: ONESIGNAL_APP_ID,
          target_channel: 'push',
          included_segments: ['Total Subscriptions'],
          headings: { en: `${cat?.emoji ?? '🔔'} New ${cat?.label ?? 'Update'}` },
          contents: { en: item.title },
          url,
          web_push_topic: item.category, // newer alert of same type replaces older one on screen
        }),
      });
      if (!r.ok) { console.log('push failed', r.status, await r.text()); continue; } // retry next run
      sent++;
    }
    await env.MEDIA.delete(o.key);
  }
  return { sent };
}
