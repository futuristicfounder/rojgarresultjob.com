// ONE cron (every 5 min) drives every background job.
// Cloudflare does not reliably fire several cron triggers that fall on the same minute (seen in logs:
// at 05:00 only "*/5" ran, "*/20" was dropped), so jobs are not tied to exact minutes. Instead each job
// runs when it is DUE, using last-run times kept in R2 — a late or skipped tick only delays a job.
// At most one heavy job per tick keeps each run inside the free 10 ms CPU limit.
import { runDailyCleanup } from './cron';
import { flushPush } from './push';
import { flushIndexNow } from './indexnow';
import { googleCatchUp } from './indexing';
import { runImport, type ImportEnv } from './importer';

type Env = ImportEnv;
type Last = { import?: number; cleanup?: string; google?: string; googleRetry?: number };

const KEY = '_cron/last.json';
const MIN = 60_000;
const IMPORT_EVERY = 5 * MIN; // every tick: small steps, sources take turns (long posts go to GitHub)
// First tick after 00:00 IST: the rebuild it triggers is the first one that sees the new India date,
// so yesterday's closed forms leave the lists right at midnight (the build decides "expired" by IST date).
const IST = 330 * MIN;

export async function runScheduled(now: number, env: Env) {
  // light: phone alerts (does nothing when the queue is empty)
  await flushPush(env).then((r) => r.sent && console.log('push', JSON.stringify(r))).catch((e) => console.error('push failed', e.message));
  if (!env.MEDIA) return;
  // light: Bing / IndexNow pings for posts that went live since the last tick
  await flushIndexNow(env, now).then((r) => r.sent && console.log('indexnow', JSON.stringify(r))).catch((e) => console.error('indexnow failed', e.message));

  let last: Last = {};
  try { last = ((await (await env.MEDIA.get(KEY))?.json()) as Last) ?? {}; } catch {}
  const today = new Date(now + IST).toISOString().slice(0, 10); // India date
  const slack = MIN; // tick times wobble by up to a minute

  const job =
    last.cleanup !== today ? 'cleanup'
    // daily, after cleanup: open job pages Google was never told about
    : last.google !== today && now >= (last.googleRetry ?? 0) ? 'google'
    : now - (last.import ?? 0) >= IMPORT_EVERY - slack ? 'import'
    : null;
  if (!job) return;

  // record BEFORE running: a crash or CPU kill then waits for the next due time instead of retrying every 5 min
  const next: Last = { ...last, ...(job === 'import' ? { import: now } : { [job]: today }) };
  await env.MEDIA.put(KEY, JSON.stringify(next), { httpMetadata: { contentType: 'application/json' } });

  try {
    const r =
      job === 'cleanup' ? await runDailyCleanup(env, env.SITE_URL || undefined)
      : job === 'google' ? await googleCatchUp(env, (env.SITE_URL || 'https://rojgarresultjob.com').replace(/\/$/, ''))
      : await runImport(env, 'cron');
    console.log(`cron ${job}`, JSON.stringify(r).slice(0, 500));
    // Google refused everything (key / quota problem): try again in an hour instead of tomorrow
    const g = r as { sent?: number; failed?: number };
    if (job === 'google' && g.failed && !g.sent) {
      await env.MEDIA.put(KEY, JSON.stringify({ ...next, google: last.google, googleRetry: now + 60 * MIN }), { httpMetadata: { contentType: 'application/json' } });
    }
  } catch (e) {
    console.error(`cron ${job} failed`, (e as Error).message);
  }
}
