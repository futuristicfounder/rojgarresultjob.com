// Google Indexing API (allowed for JobPosting pages). Pure WebCrypto — no npm deps.
// Secret: GOOGLE_SA_KEY = the full service-account JSON (npx wrangler secret put GOOGLE_SA_KEY).
// Setup: enable "Web Search Indexing API" in Google Cloud, then add the service-account email
// as an OWNER of the site in Search Console.

export interface IndexEnv { GOOGLE_SA_KEY?: string }
export type IndexType = 'URL_UPDATED' | 'URL_DELETED';

const b64url = (b: ArrayBuffer | string) =>
  btoa(typeof b === 'string' ? b : String.fromCharCode(...new Uint8Array(b))).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

let cached: { token: string; exp: number } | null = null;

async function accessToken(env: IndexEnv) {
  if (cached && cached.exp > Date.now() + 60_000) return cached.token;
  // a key saved from a Windows editor starts with an invisible BOM (U+FEFF) → JSON.parse fails on it
  const sa = JSON.parse(env.GOOGLE_SA_KEY!.replace(/^﻿/, '').trim()) as { client_email: string; private_key: string };
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64url(JSON.stringify({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/indexing',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  }))}`;
  const der = Uint8Array.from(atob(sa.private_key.replace(/-----[^-]+-----|\s/g, '')), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned));
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${unsigned}.${b64url(sig)}`,
  });
  const j = (await res.json()) as { access_token?: string; expires_in?: number; error_description?: string };
  if (!j.access_token) throw new Error(`Google auth failed: ${j.error_description ?? res.status}`);
  cached = { token: j.access_token, exp: Date.now() + (j.expires_in ?? 3600) * 1000 };
  return cached.token;
}

/**
 * Notify Google about job URLs. Never throws — indexing must not break publishing.
 * A failure comes back as status 0 + `error` on every item, so callers can show WHY (it used to vanish in a console line).
 */
export type Told = { url: string; type: IndexType; status: number; error?: string };
export async function notifyGoogle(env: IndexEnv, items: { url: string; type: IndexType }[]): Promise<Told[]> {
  if (!items.length) return [];
  if (!env.GOOGLE_SA_KEY) return items.map((i) => ({ ...i, status: 0, error: 'GOOGLE_SA_KEY is not set' }));
  try {
    const token = await accessToken(env);
    const out: Told[] = [];
    // ONE batch request per 100 URLs (the free Worker plan allows only 50 outside calls per run)
    for (let i = 0; i < items.length; i += 100) out.push(...(await batch(token, items.slice(i, i + 100))));
    return out;
  } catch (e) {
    const error = (e as Error).message.slice(0, 160);
    console.log('indexing error', error);
    return items.map((i) => ({ ...i, status: 0, error }));
  }
}

/** Google batch endpoint: many publish calls in one multipart request; each part answers with its own HTTP status. */
async function batch(token: string, items: { url: string; type: IndexType }[]): Promise<Told[]> {
  const b = `b${crypto.randomUUID().replace(/-/g, '')}`;
  const body =
    items
      .map((it, n) => `--${b}\r\nContent-Type: application/http\r\nContent-ID: <i${n}>\r\n\r\nPOST /v3/urlNotifications:publish\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(it)}\r\n`)
      .join('') + `--${b}--`;
  const r = await fetch('https://indexing.googleapis.com/batch', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': `multipart/mixed; boundary=${b}` },
    body,
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`batch HTTP ${r.status}: ${text.slice(0, 120)}`);
  const parts = new Map<number, { status: number; error?: string }>();
  for (const part of text.split(/\r?\n--[^\r\n]+/)) {
    const id = part.match(/Content-ID:\s*<response-i(\d+)>/i);
    const st = part.match(/HTTP\/1\.1 (\d{3})/);
    if (!id || !st) continue;
    const error = st[1] === '200' ? undefined : part.match(/"message":\s*"([^"]{0,160})/)?.[1];
    parts.set(+id[1], { status: +st[1], ...(error && { error }) });
  }
  return items.map((it, n) => ({ ...it, ...(parts.get(n) ?? { status: 0, error: 'no answer in batch' }) }));
}

const TOLD_KEY = '_indexing/told.json';
const CATCH_UP_MAX = 120; // per day; Google's default quota is 200 publish calls/day, new posts need the rest

/** Remember job URLs Google accepted, so the daily catch-up does not send them again. */
export async function rememberTold(env: IndexEnv & { MEDIA?: R2Bucket }, told: Told[]) {
  const ok = told.filter((t) => t.status === 200 && t.type === 'URL_UPDATED').map((t) => t.url);
  if (!env.MEDIA || !ok.length) return;
  const map = ((await (await env.MEDIA.get(TOLD_KEY))?.json().catch(() => null)) ?? {}) as Record<string, string>;
  const day = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  for (const u of ok) map[u] = day;
  await env.MEDIA.put(TOLD_KEY, JSON.stringify(map), { httpMetadata: { contentType: 'application/json' } });
}

/**
 * Daily: every open job page Google was never told about (older posts, failed pings, a key set up late)
 * gets one URL_UPDATED. Reads the small public search index, not the full content dump.
 */
export async function googleCatchUp(env: IndexEnv & { ASSETS: Fetcher; MEDIA?: R2Bucket }, origin: string) {
  if (!env.MEDIA || !env.GOOGLE_SA_KEY) return { sent: 0 };
  const list = (await (await env.ASSETS.fetch(new Request(`${origin}/search.json`))).json()) as { u: string; c: string; e?: string }[];
  const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  const open = list.filter((p) => p.c === 'latest-jobs' && (!p.e || p.e >= today)).map((p) => origin + p.u);
  const map = ((await (await env.MEDIA.get(TOLD_KEY))?.json().catch(() => null)) ?? {}) as Record<string, string>;
  const todo = open.filter((u) => !map[u]).slice(0, CATCH_UP_MAX);
  // forget pages that are gone (keeps the file small)
  const live = new Set(open);
  const kept = Object.fromEntries(Object.entries(map).filter(([u]) => live.has(u)));
  const told = await notifyGoogle(env, todo.map((url) => ({ url, type: 'URL_UPDATED' as const })));
  for (const t of told) if (t.status === 200) kept[t.url] = today;
  await env.MEDIA.put(TOLD_KEY, JSON.stringify(kept), { httpMetadata: { contentType: 'application/json' } });
  const bad = told.filter((t) => t.status !== 200);
  return { open: open.length, sent: told.length - bad.length, failed: bad.length, ...(bad[0] && { error: `${bad[0].status} ${bad[0].error ?? ''}`.trim() }) };
}

/** Content path "posts/latest-jobs/foo.json" → public job URL (null for non-job posts). */
export function jobUrl(path: string, origin: string) {
  const m = path.match(/^posts\/latest-jobs\/(.+)\.json$/);
  return m ? `${origin}/latest-jobs/${m[1]}/` : null; // the page's real address (no redirect for Google)
}
