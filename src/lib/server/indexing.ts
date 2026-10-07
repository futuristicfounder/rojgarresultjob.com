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
  const sa = JSON.parse(env.GOOGLE_SA_KEY!) as { client_email: string; private_key: string };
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

/** Notify Google about job URLs. Never throws — indexing must not break publishing. */
export async function notifyGoogle(env: IndexEnv, items: { url: string; type: IndexType }[]) {
  if (!env.GOOGLE_SA_KEY || !items.length) return [];
  try {
    const token = await accessToken(env);
    return await Promise.all(items.map(async ({ url, type }) => {
      const r = await fetch('https://indexing.googleapis.com/v3/urlNotifications:publish', {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ url, type }),
      });
      return { url, type, status: r.status };
    }));
  } catch (e) {
    console.log('indexing error', (e as Error).message);
    return [];
  }
}

/** Content path "posts/latest-jobs/foo.json" → public job URL (null for non-job posts). */
export function jobUrl(path: string, origin: string) {
  const m = path.match(/^posts\/latest-jobs\/(.+)\.json$/);
  return m ? `${origin}/latest-jobs/${m[1]}/` : null; // the page's real address (no redirect for Google)
}
