// New post → queued in R2 → every 5 min the cron sends the OneSignal push and the Telegram channel post
// once the page is actually live (build takes ~2 min), so the tap never 404s.
import { ONESIGNAL_APP_ID } from '../push';
import { CATEGORY_MAP, type CategoryKey } from '../categories';
import { shareText, shareUrl, type ShareCfg } from '../share';
import { sendTelegram, validChat } from './telegram';
import settings from '../../content/site/settings.json';

export interface PushEnv { ASSETS: Fetcher; MEDIA?: R2Bucket; ONESIGNAL_API_KEY?: string; TELEGRAM_BOT_TOKEN?: string; SITE_URL?: string }
// os / tg = already sent, so a failure of one never re-sends the other
type Item = { path: string; title: string; category: CategoryKey; at: number; data?: any; os?: boolean; tg?: boolean };

const share = ((settings as any).share || {}) as ShareCfg & { telegramChat?: string };
const tgOn = (env: PushEnv) => !!(env.TELEGRAM_BOT_TOKEN && share.telegramAuto && validChat(share.telegramChat));

const Q = '_push/queue/';
const keyOf = (p: string) => Q + p.replace(/^posts\//, '').replace(/\.json$/, '').replace(/\//g, '__') + '.json';
const urlOf = (base: string, p: string) => `${base.replace(/\/$/, '')}/${p.replace(/^posts\//, '').replace(/\.json$/, '')}/`;

/** Called on admin publish: queue brand-new published posts (not edits). */
export async function queuePush(env: PushEnv, origin: string, changes: { path: string; data?: any; delete?: boolean }[]) {
  if (!(ONESIGNAL_APP_ID || tgOn(env)) || !env.MEDIA) return 0;
  let n = 0;
  for (const c of changes) {
    if (c.delete || !c.path.startsWith('posts/') || c.data?.status !== 'published') continue;
    const live = await env.ASSETS.fetch(new Request(urlOf(origin, c.path)));
    if (live.status === 200) continue; // already live → it's an edit, no alert
    const item: Item = { path: c.path, title: c.data.title, category: c.data.category, at: Date.now(), data: c.data };
    await env.MEDIA.put(keyOf(c.path), JSON.stringify(item));
    n++;
  }
  return n;
}

/** Cron (every 5 min): send queued alerts whose page is live; drop items older than 3 h. */
export async function flushPush(env: PushEnv) {
  if (!env.MEDIA) return { sent: 0 };
  const site = env.SITE_URL || 'https://rojgarresultjob.com';
  const list = await env.MEDIA.list({ prefix: Q, limit: 6 }); // few per tick: stays inside the free per-run request limit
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
    if (ONESIGNAL_APP_ID && env.ONESIGNAL_API_KEY && !item.os) {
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
      item.os = true;
      sent++;
    }
    if (tgOn(env) && item.data && !item.tg) {
      try {
        await sendTelegram(env.TELEGRAM_BOT_TOKEN!, share.telegramChat!, shareText(item.data, shareUrl(site, item.path, 'telegram', share), 'telegram', share, true));
        item.tg = true;
      } catch (e: any) {
        console.log('telegram failed', e.message);
        await env.MEDIA.put(o.key, JSON.stringify(item)); // keep the push flag, retry Telegram next run
        continue;
      }
    }
    await env.MEDIA.delete(o.key);
  }
  return { sent };
}
