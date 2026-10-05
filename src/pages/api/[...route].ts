// Admin + public API (runs on the Worker). Public: POST /api/contact. Everything else needs login.
import type { APIRoute } from 'astro';
import { env as cfEnv } from 'cloudflare:workers';
import { createSession, clearSession, isAuthed, safeEqual } from '../../lib/server/auth';
import { commitChanges, buildStatus, checkGitHub, type Change } from '../../lib/server/github';
import { runDailyCleanup } from '../../lib/server/cron';
import { notifyGoogle, jobUrl } from '../../lib/server/indexing';
import { queuePush } from '../../lib/server/push';
import { sendTelegram, validChat } from '../../lib/server/telegram';
import { importFetch, importHook,importStatus, rememberGone, runImport, setImportEnabled, setPublishGap, setSourceEnabled, type HookBody } from '../../lib/server/importer';
import { getConfig, getState, runWatch, saveConfig } from '../../lib/server/ai/watch';
import { draftFromUrl } from '../../lib/server/ai/draft';
import { availableProviders, type AiBinding } from '../../lib/server/ai/llm';

export const prerender = false;

const env = cfEnv as unknown as {
  ASSETS: Fetcher;
  MEDIA?: R2Bucket;
  ADMIN_PASSWORD?: string;
  SESSION_SECRET?: string;
  GITHUB_TOKEN?: string;
  GITHUB_REPO?: string;
  GITHUB_BRANCH?: string;
  MEDIA_BASE?: string;
  GOOGLE_SA_KEY?: string;
  SITE_URL?: string;
  ONESIGNAL_API_KEY?: string;
  TELEGRAM_BOT_TOKEN?: string;
  AI?: AiBinding;
  GEMINI_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
};

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });

const ALLOWED_UPLOAD = /^(image\/(png|jpe?g|webp|gif|svg\+xml)|application\/pdf)$/;
const MAX_UPLOAD = 15 * 1024 * 1024;

// naive in-memory login throttle (per isolate)
const tries = new Map<string, { n: number; t: number }>();

export const ALL: APIRoute = async ({ request, params, url }) => {
  const route = params.route || '';
  const method = request.method;

  /* ---------- public ---------- */
  if (route === 'contact' && method === 'POST') {
    const b = (await request.json().catch(() => ({}))) as Record<string, string>;
    if (b.website) return json({ ok: true }); // honeypot
    if (!b.name || !b.email || !b.message || String(b.message).length > 2000) return json({ error: 'Invalid' }, 400);
    if (!env.MEDIA) return json({ error: 'Storage not configured' }, 503);
    const msg = { name: String(b.name).slice(0, 80), email: String(b.email).slice(0, 120), subject: String(b.subject || '').slice(0, 60), message: String(b.message), at: new Date().toISOString(), ip: request.headers.get('cf-connecting-ip') || '' };
    await env.MEDIA.put(`_contact/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.json`, JSON.stringify(msg), { httpMetadata: { contentType: 'application/json' } });
    return json({ ok: true });
  }

  if (route === 'login' && method === 'POST') {
    const ip = request.headers.get('cf-connecting-ip') || 'x';
    const t = tries.get(ip);
    if (t && t.n >= 5 && Date.now() - t.t < 15 * 60_000) return json({ error: 'Too many attempts. Try again in 15 minutes.' }, 429);
    const { password } = (await request.json().catch(() => ({}))) as { password?: string };
    if (!env.ADMIN_PASSWORD || !env.SESSION_SECRET) return json({ error: 'Admin is not configured (ADMIN_PASSWORD / SESSION_SECRET).' }, 503);
    if (!password || !safeEqual(password, env.ADMIN_PASSWORD)) {
      tries.set(ip, { n: (t?.n || 0) + 1, t: Date.now() });
      return json({ error: 'Wrong password' }, 401);
    }
    tries.delete(ip);
    return json({ ok: true }, 200, { 'set-cookie': await createSession(env.SESSION_SECRET) });
  }

  // GitHub Actions sends finished long posts back here (checked with the one-time code of its run, no login)
  if (route === 'import/hook' && method === 'POST') {
    if (Number(request.headers.get('content-length') || 0) > 1_000_000) return json({ error: 'Too big' }, 413);
    const b = (await request.json().catch(() => null)) as HookBody | null;
    const r = await importHook(env, b as HookBody).catch((e) => ({ status: 500, error: (e as Error).message }));
    return json(r, r.status);
  }
  // some sources block GitHub's servers → the run asks the Worker to fetch the page (same one-time code)
  if (route === 'import/fetch' && method === 'POST') {
    const b = (await request.json().catch(() => null)) as { nonce?: string; url?: string } | null;
    return importFetch(env, b?.nonce || '', b?.url || '').catch((e) => json({ error: (e as Error).message }, 502));
  }

  /* ---------- admin only ---------- */
  if (!(await isAuthed(request, env.SESSION_SECRET))) return json({ error: 'Login expired. Please log in again — your unpublished changes are kept.' }, 401);

  // CSRF guard: admin requests must come from our own origin
  if (method !== 'GET') {
    const origin = request.headers.get('origin');
    // compare host only (scheme can differ behind proxies / custom domains)
    if (origin && origin !== 'null' && new URL(origin).host !== url.host) {
      console.error('api bad origin', origin, url.host);
      return json({ error: `Blocked: request came from ${origin}, not ${url.host}. Open the admin on ${url.host}.` }, 403);
    }
  }

  try {
    switch (`${method} ${route}`) {
      case 'GET me':
        return json({ ok: true, repo: env.GITHUB_REPO, mediaBase: env.MEDIA_BASE });
      case 'POST logout':
        return json({ ok: true }, 200, { 'set-cookie': clearSession() });

      case 'POST commit': {
        const { changes, message } = (await request.json()) as { changes: Change[]; message?: string };
        if (!Array.isArray(changes) || !changes.length) return json({ error: 'No changes' }, 400);
        const r = await commitChanges(env, changes, message || `content: update ${changes.length} file(s) via admin`);
        console.log('publish ok', r.sha, changes.length);
        // deleted posts are never brought back by auto import
        await rememberGone(env, changes.filter((c) => c.delete).map((c) => c.path)).catch((e) => console.error('remember deleted', e.message));
        // Google for Jobs: new/edited job → URL_UPDATED, deleted/unpublished → URL_DELETED
        const indexed = await notifyGoogle(env, changes.flatMap((c) => {
          const u = jobUrl(c.path, url.origin);
          if (!u) return [];
          const gone = c.delete || (c.data as { status?: string })?.status === 'draft';
          return [{ url: u, type: gone ? ('URL_DELETED' as const) : ('URL_UPDATED' as const) }];
        }));
        // Phone alerts for brand-new posts (sent by the 5-min cron once the page is live)
        const alerts = await queuePush(env, url.origin, changes).catch(() => 0);
        return json({ ok: true, ...r, indexed, alerts });
      }
      case 'GET share':
        return json({ bot: !!env.TELEGRAM_BOT_TOKEN });
      case 'POST share/telegram': {
        const { chat, html } = (await request.json()) as { chat?: string; html?: string };
        if (!env.TELEGRAM_BOT_TOKEN) return json({ error: 'Telegram bot not connected (secret TELEGRAM_BOT_TOKEN).' }, 503);
        if (!validChat(chat) || !html) return json({ error: 'Add your Telegram channel (@name) in Social Share settings.' }, 400);
        await sendTelegram(env.TELEGRAM_BOT_TOKEN, chat!, html);
        return json({ ok: true });
      }
      case 'GET status':
        return json(await buildStatus(env));
      case 'GET health':
        return json({ github: await checkGitHub(env) });

      case 'POST upload': {
        if (!env.MEDIA) return json({ error: 'R2 not configured' }, 503);
        const type = request.headers.get('content-type') || '';
        if (!ALLOWED_UPLOAD.test(type)) return json({ error: 'Only images and PDF allowed' }, 415);
        const size = Number(request.headers.get('content-length') || 0);
        if (size > MAX_UPLOAD) return json({ error: 'Max 15 MB' }, 413);
        const name = (url.searchParams.get('name') || 'file').replace(/[^a-z0-9._-]/gi, '-').toLowerCase().slice(-80);
        const key = `${new Date().toISOString().slice(0, 7)}/${Date.now().toString(36)}-${name}`;
        await env.MEDIA.put(key, request.body, { httpMetadata: { contentType: type, cacheControl: 'public, max-age=31536000, immutable' } });
        return json({ key, url: `${env.MEDIA_BASE?.replace(/\/$/, '')}/${key}` });
      }
      case 'GET media': {
        if (!env.MEDIA) return json({ files: [] });
        const list = await env.MEDIA.list({ limit: 500, cursor: url.searchParams.get('cursor') || undefined });
        return json({
          files: list.objects.filter((o) => !o.key.startsWith('_')).map((o) => ({ key: o.key, size: o.size, url: `${env.MEDIA_BASE?.replace(/\/$/, '')}/${o.key}`, at: o.uploaded })),
          cursor: list.truncated ? list.cursor : null,
        });
      }
      case 'DELETE media': {
        const key = url.searchParams.get('key');
        if (!key || key.startsWith('_') || !env.MEDIA) return json({ error: 'Bad key' }, 400);
        await env.MEDIA.delete(key);
        return json({ ok: true });
      }

      case 'GET messages': {
        if (!env.MEDIA) return json({ messages: [] });
        const list = await env.MEDIA.list({ prefix: '_contact/', limit: 100 });
        const keys = list.objects.sort((a, b) => b.key.localeCompare(a.key)).slice(0, 40);
        const messages = await Promise.all(keys.map(async (o) => ({ key: o.key, ...((await (await env.MEDIA!.get(o.key))?.json()) as object) })));
        return json({ messages });
      }
      case 'DELETE messages': {
        const key = url.searchParams.get('key');
        if (!key?.startsWith('_contact/') || !env.MEDIA) return json({ error: 'Bad key' }, 400);
        await env.MEDIA.delete(key);
        return json({ ok: true });
      }

      /* ---------- auto import (other job sites' facts → new posts) ---------- */
      case 'GET import':
        return json(await importStatus(env));
      case 'POST import/run':
        return json(await runImport(env, 'manual'));
      case 'POST import/enabled': {
        const { enabled } = (await request.json()) as { enabled?: boolean };
        await setImportEnabled(env, !!enabled);
        return json({ ok: true });
      }
      case 'POST import/gap': {
        const { min } = (await request.json()) as { min?: number };
        await setPublishGap(env, Number(min));
        return json({ ok: true });
      }
      case 'POST import/source': {
        const { id, enabled } = (await request.json()) as { id?: string; enabled?: boolean };
        await setSourceEnabled(env, String(id || ''), !!enabled);
        return json({ ok: true });
      }

      /* ---------- AI automation ---------- */
      case 'GET ai': {
        const [config, state] = await Promise.all([getConfig(env), getState(env)]);
        const { seen, retries, ...rest } = state;
        return json({ config, state: { ...rest, seenCount: seen.length, retrying: Object.keys(retries).length }, providers: availableProviders(env) });
      }
      case 'POST ai/config':
        return json({ config: await saveConfig(env, await request.json()) });
      case 'POST ai/run': {
        const { test } = (await request.json().catch(() => ({}))) as { test?: boolean };
        return json(await runWatch(env, 'manual', { test }));
      }
      case 'POST ai/draft': {
        // Paste any official link → filled draft returned to the editor (nothing is saved until you click Save)
        const b = (await request.json()) as { url?: string; category?: string };
        if (!b.url) return json({ error: 'Paste a link first' }, 400);
        const cfg = await getConfig(env);
        return json(await draftFromUrl(env, cfg.llm, { url: b.url.trim(), category: (b.category || '') as any }));
      }

      case 'POST cleanup':
        return json(await runDailyCleanup(env, url.origin));
    }
    return json({ error: 'Not found' }, 404);
  } catch (e) {
    // Logged so the reason shows in Cloudflare → Workers → rojgarresultjob → Logs
    console.error('api error', method, route, (e as Error).message);
    return json({ error: (e as Error).message }, 500);
  }
};
