// ONE cron (every 5 min) drives every background job.
// Cloudflare does not reliably fire several cron triggers that fall on the same minute (seen in logs:
// at 05:00 only "*/5" ran, "*/20" was dropped), so jobs are not tied to exact minutes. Instead each job
// runs when it is DUE, using last-run times kept in R2 — a late or skipped tick only delays a job.
// At most one heavy job per tick keeps each run inside the free 10 ms CPU limit.
import { runDailyCleanup } from './cron';
import { flushPush } from './push';
import { runImport, type ImportEnv } from './importer';
import { runWatch, type AiEnv } from './ai/watch';

type Env = ImportEnv & AiEnv;
type Last = { import?: number; ai?: number; cleanup?: string };

const KEY = '_cron/last.json';
const MIN = 60_000;
const IMPORT_EVERY = 5 * MIN; // every tick: small steps, sources take turns (long posts go to GitHub)
const AI_EVERY = 3 * 60 * MIN;
// First tick after 00:00 UTC (05:30 IST): the rebuild it triggers is the first one that sees the new date,
// so yesterday's closed forms leave the lists before people wake up (the build decides "expired" by UTC date).
const CLEANUP_UTC_HOUR = 0;

export async function runScheduled(now: number, env: Env) {
  // light: phone alerts (does nothing when the queue is empty)
  await flushPush(env).then((r) => r.sent && console.log('push', JSON.stringify(r))).catch((e) => console.error('push failed', e.message));
  if (!env.MEDIA) return;

  let last: Last = {};
  try { last = ((await (await env.MEDIA.get(KEY))?.json()) as Last) ?? {}; } catch {}
  const d = new Date(now);
  const today = d.toISOString().slice(0, 10);
  const slack = MIN; // tick times wobble by up to a minute

  const job =
    d.getUTCHours() >= CLEANUP_UTC_HOUR && last.cleanup !== today ? 'cleanup'
    : now - (last.ai ?? 0) >= AI_EVERY - slack ? 'ai'
    : now - (last.import ?? 0) >= IMPORT_EVERY - slack ? 'import'
    : null;
  if (!job) return;

  // record BEFORE running: a crash or CPU kill then waits for the next due time instead of retrying every 5 min
  const next: Last = { ...last, ...(job === 'cleanup' ? { cleanup: today } : { [job]: now }) };
  await env.MEDIA.put(KEY, JSON.stringify(next), { httpMetadata: { contentType: 'application/json' } });

  try {
    const r = job === 'cleanup' ? await runDailyCleanup(env, env.SITE_URL || undefined) : job === 'ai' ? await runWatch(env, 'cron') : await runImport(env, 'cron');
    console.log(`cron ${job}`, JSON.stringify(r).slice(0, 500));
  } catch (e) {
    console.error(`cron ${job} failed`, (e as Error).message);
  }
}
