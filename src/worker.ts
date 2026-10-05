// Cloudflare Worker entry: Astro handler + admin-data guard + one 5-min cron (scheduler picks the due job).
import { handle } from '@astrojs/cloudflare/handler';
import { isAuthed } from './lib/server/auth';
import { runScheduled } from './lib/server/scheduler';

interface Env {
  ASSETS: Fetcher;
  MEDIA?: R2Bucket;
  SESSION_SECRET?: string;
  GITHUB_TOKEN?: string;
  GITHUB_REPO?: string;
  GITHUB_BRANCH?: string;
  GOOGLE_SA_KEY?: string;
  MEDIA_BASE?: string;
  ONESIGNAL_API_KEY?: string;
  TELEGRAM_BOT_TOKEN?: string;
  SITE_URL?: string;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // R2 private files (_import, _cron, _push, _contact) must never be served on the public media domain.
    if (url.hostname.startsWith('media.') && url.pathname.startsWith('/_')) return new Response('Not found', { status: 404 });
    // Full content snapshot (incl. drafts) is admin-only
    if (url.pathname.startsWith('/admin-data/')) {
      if (!(await isAuthed(request, env.SESSION_SECRET))) return new Response('Unauthorized', { status: 401 });
      const r = await env.ASSETS.fetch(request);
      return new Response(r.body, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
    }
    return handle(request, env as any, ctx);
  },
  // one 5-min cron; the scheduler decides which job is due (see lib/server/scheduler.ts)
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runScheduled(event.scheduledTime, env));
  },
} satisfies ExportedHandler<Env>;
