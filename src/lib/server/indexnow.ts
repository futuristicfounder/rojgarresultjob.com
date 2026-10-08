// IndexNow: tells Bing, Yandex, Seznam, Naver … (and Copilot / ChatGPT search, which read Bing's index) the
// moment a post is added, edited or removed, instead of waiting for their next crawl. Google does not use
// IndexNow — it gets the Indexing API (indexing.ts) + the sitemap.
// Publishing only drops the changed paths in R2; the 5-min cron sends them once the new build is live
// (~1-2 min), so the bots never fetch a page before it exists. Never throws — must not break publishing.

/** Public by design: the same key is served at /<key>.txt (public/) so the engines can check we own the site. */
export const INDEXNOW_KEY = '0f5a57b352793e4b59bea03d9d260ce6';

export interface IndexNowEnv { MEDIA?: R2Bucket; SITE_URL?: string }

const Q = '_indexnow/';
const MIN = 60_000;
const WAIT = 4 * MIN; // let Workers Builds finish + deploy first
const GIVE_UP = 24 * 60 * MIN; // engine down a whole day → drop (they still find it via sitemap)
const ENDPOINTS = ['https://api.indexnow.org/indexnow', 'https://www.bing.com/indexnow', 'https://yandex.com/indexnow'];

/** Called after a publish / cleanup commit: remember the changed post paths ("posts/<cat>/<slug>.json"). */
export async function queueIndexNow(env: IndexNowEnv, paths: string[]) {
  const posts = [...new Set(paths.filter((p) => /^posts\/[^/]+\/[^/]+\.json$/.test(p)))];
  if (!env.MEDIA || !posts.length) return 0;
  try {
    await env.MEDIA.put(`${Q}${Date.now()}-${crypto.randomUUID().slice(0, 8)}.json`, JSON.stringify(posts), { httpMetadata: { contentType: 'application/json' } });
    return posts.length;
  } catch (e) {
    console.error('indexnow queue', (e as Error).message);
    return 0;
  }
}

/** Cron (every 5 min): send every batch older than WAIT in ONE request. Post page + its category list + home. */
export async function flushIndexNow(env: IndexNowEnv, now = Date.now()) {
  if (!env.MEDIA) return { sent: 0 };
  const site = (env.SITE_URL || 'https://rojgarresultjob.com').replace(/\/$/, '');
  const list = await env.MEDIA.list({ prefix: Q, limit: 50 });
  const due = list.objects.filter((o) => now - Number(o.key.slice(Q.length).split('-')[0]) >= WAIT);
  if (!due.length) return { sent: 0 };

  const urls = new Set<string>([`${site}/`]);
  for (const o of due) {
    const paths = ((await (await env.MEDIA.get(o.key))?.json().catch(() => [])) ?? []) as string[];
    for (const p of paths) {
      const [, cat, slug] = p.match(/^posts\/([^/]+)\/([^/]+)\.json$/) ?? [];
      if (cat) urls.add(`${site}/${cat}/`).add(`${site}/${cat}/${slug}/`);
    }
  }

  let status = 0;
  // api.indexnow.org often answers 429 to Cloudflare's shared IPs → the engines' own endpoints take the same
  // request (one engine shares it with all the others)
  for (const ep of ENDPOINTS) {
    try {
      const r = await fetch(ep, {
        method: 'POST',
        headers: { 'content-type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ host: new URL(site).host, key: INDEXNOW_KEY, keyLocation: `${site}/${INDEXNOW_KEY}.txt`, urlList: [...urls] }),
      });
      status = r.status;
    } catch (e) {
      status = 0;
      console.error('indexnow send', ep, (e as Error).message);
    }
    if (status >= 200 && status < 300) break;
  }
  // 200/202 = accepted; other 4xx = our request is wrong, retrying won't help; 429/5xx/network = try next tick
  const done = (status >= 200 && status < 300) || (status >= 400 && status < 500 && status !== 429);
  const drop = due.filter((o) => done || now - Number(o.key.slice(Q.length).split('-')[0]) > GIVE_UP).map((o) => o.key);
  if (drop.length) await env.MEDIA.delete(drop);
  if (!done || status >= 300) console.error('indexnow answer', status, urls.size);
  return { sent: done && status < 300 ? urls.size : 0, status };
}
