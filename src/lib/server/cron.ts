// Daily housekeeping: hard-delete posts past (expiry + retention days), remove their R2 files,
// and touch a heartbeat file so the static site rebuilds (expired posts drop out of lists/sitemap).
import { commitChanges, type Change, type GhEnv } from './github';
import { notifyGoogle, jobUrl, type IndexEnv } from './indexing';
import { queueIndexNow } from './indexnow';
import { rememberGone } from './importer';

interface Env extends GhEnv, IndexEnv { ASSETS: Fetcher; MEDIA?: R2Bucket; MEDIA_BASE?: string }
type File = { path: string; data: any };

const DAY = 86_400_000;

export async function runDailyCleanup(env: Env, origin = 'https://rojgarresultjob.com') {
  const res = await env.ASSETS.fetch(new Request(`${origin}/admin-data/content.json`));
  const { files } = (await res.json()) as { files: File[] };
  const settings = files.find((f) => f.path === 'site/settings.json')?.data ?? {};
  const retention: Record<string, number> = settings.retention ?? {};
  const today = new Date(new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10)).getTime(); // IST date

  const purge = files.filter((f) => {
    if (!f.path.startsWith('posts/')) return false;
    const d = f.data;
    const days = retention[d.category] ?? 7;
    return days >= 0 && d.expiryDate && new Date(d.expiryDate).getTime() + days * DAY < today;
  });

  // Delete media that belongs to purged posts (only files hosted on our own R2 bucket)
  let mediaDeleted = 0;
  if (env.MEDIA && env.MEDIA_BASE) {
    const base = env.MEDIA_BASE.replace(/\/$/, '') + '/';
    const keys = new Set<string>();
    for (const f of purge) {
      JSON.stringify(f.data).replace(new RegExp(base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^"\\s)]+)', 'g'), (_, k) => (keys.add(k), ''));
    }
    // Keep files still referenced by surviving content
    const alive = JSON.stringify(files.filter((f) => !purge.includes(f)).map((f) => f.data));
    const dead = [...keys].filter((k) => !alive.includes(k));
    if (dead.length) { await env.MEDIA.delete(dead); mediaDeleted = dead.length; }
  }

  const changes: Change[] = [
    ...purge.map((f) => ({ path: f.path, delete: true })),
    { path: 'site/heartbeat.json', data: { lastRun: new Date().toISOString(), purged: purge.length, mediaDeleted } },
  ];
  await commitChanges(env, changes, `chore: daily cleanup — removed ${purge.length} expired post(s)`);
  // auto import must not re-create what cleanup removed
  await rememberGone(env, purge.map((f) => f.path)).catch(() => undefined);

  // Google for Jobs: jobs that closed yesterday → recrawl (page is now "closed" + noindex, schema removed);
  // purged jobs → URL_DELETED (page now 404s)
  const yesterday = new Date(today - DAY).toISOString().slice(0, 10);
  const closed = files.filter((f) => f.data?.expiryDate === yesterday && !purge.includes(f));
  await notifyGoogle(env, [
    ...closed.flatMap((f) => (jobUrl(f.path, origin) ? [{ url: jobUrl(f.path, origin)!, type: 'URL_UPDATED' as const }] : [])),
    ...purge.flatMap((f) => (jobUrl(f.path, origin) ? [{ url: jobUrl(f.path, origin)!, type: 'URL_DELETED' as const }] : [])),
  ]);
  await queueIndexNow(env, [...closed, ...purge].map((f) => f.path));
  return { purged: purge.map((f) => f.path), mediaDeleted };
}
