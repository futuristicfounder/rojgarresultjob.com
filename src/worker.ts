// Cloudflare Worker entry: Astro handler + admin-data guard + daily cron.
import { handle } from '@astrojs/cloudflare/handler';
import { isAuthed } from './lib/server/auth';
import { runDailyCleanup } from './lib/server/cron';
import { flushPush } from './lib/server/push';
import { runWatch } from './lib/server/ai/watch';
import { runImport } from './lib/server/importer';
import type { AiBinding } from './lib/server/ai/llm';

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
  SITE_URL?: string;
  AI?: AiBinding;
  GEMINI_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // Full content snapshot (incl. drafts) is admin-only
    if (url.pathname.startsWith('/admin-data/')) {
      if (!(await isAuthed(request, env.SESSION_SECRET))) return new Response('Unauthorized', { status: 401 });
      const r = await env.ASSETS.fetch(request);
      return new Response(r.body, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
    }
    return handle(request, env as any, ctx);
  },
  async scheduled(event, env, ctx) {
    if (event.cron === '*/20 * * * *') ctx.waitUntil(runImport(env, 'cron').then((r) => console.log('import', JSON.stringify(r))).catch((e) => console.error('import failed', e.message)));
    else if (event.cron === '20 */3 * * *') ctx.waitUntil(runWatch(env, 'cron').then((r) => console.log('ai-watch', JSON.stringify(r))).catch((e) => console.log('ai-watch failed', e.message)));
    else if (event.cron === '*/5 * * * *') ctx.waitUntil(flushPush(env).then((r) => r.sent && console.log('push', JSON.stringify(r))));
    else ctx.waitUntil(runDailyCleanup(env).then((r) => console.log('cleanup', JSON.stringify(r))));
  },
} satisfies ExportedHandler<Env>;
