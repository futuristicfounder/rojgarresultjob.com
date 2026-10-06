// Commits content changes to GitHub in ONE commit (5 API calls, regardless of file count).
// Cloudflare Workers Builds watches the repo and rebuilds the static site on every push.
export interface Change { path: string; data?: unknown; delete?: boolean } // path relative to src/content
export interface GhEnv { GITHUB_TOKEN?: string; GITHUB_REPO?: string; GITHUB_BRANCH?: string }

const FIX_TOKEN = 'Make a new GitHub token (repo rojgarresultjob.com, Contents: Read and write) and save it with: npx wrangler secret put GITHUB_TOKEN';

/** Plain-language reason for a GitHub error, so the admin knows what to fix. */
function explain(status: number, body: string, path: string) {
  if (status === 401) return `GitHub rejected the token (expired or wrong). ${FIX_TOKEN}`;
  if (status === 403 && /rate limit/i.test(body)) return 'GitHub rate limit hit. Wait a few minutes and publish again.';
  if (status === 403) return `GitHub token has no write permission. ${FIX_TOKEN}`;
  if (status === 404) return `GitHub cannot see the repo (token not allowed for it, or GITHUB_REPO wrong). ${FIX_TOKEN}`;
  return `GitHub ${status} on ${path}: ${body.slice(0, 200)}`;
}

class GhError extends Error { constructor(msg: string, public status: number) { super(msg); } }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function gh(env: GhEnv, path: string, init: RequestInit = {}) {
  for (let attempt = 1; ; attempt++) {
    let r: Response;
    try {
      r = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}${path}`, {
        ...init,
        headers: {
          authorization: `Bearer ${env.GITHUB_TOKEN?.trim()}`,
          accept: 'application/vnd.github+json',
          'x-github-api-version': '2022-11-28',
          'user-agent': 'rojgarresultjob-admin',
          'content-type': 'application/json',
          ...(init.headers || {}),
        },
      });
    } catch (e) {
      // network hiccup → retry
      if (attempt < 3) { await sleep(500 * attempt); continue; }
      throw new GhError(`Could not reach GitHub: ${(e as Error).message}`, 0);
    }
    if (r.ok) return r.json() as Promise<any>;
    const body = await r.text();
    // GitHub busy / secondary rate limit → retry
    if ((r.status >= 500 || r.status === 429) && attempt < 3) { await sleep(800 * attempt); continue; }
    throw new GhError(explain(r.status, body, path), r.status);
  }
}

type TreeEntry = { path: string; mode: '100644'; type: 'blob'; sha?: null; content?: string };
function buildTree(changes: Change[]): TreeEntry[] {
  const now = Date.now();
  return changes.map((c, i) => {
    const path = `src/content/${c.path.replace(/^\/+/, '')}`;
    if (!/^src\/content\/[a-z0-9/_.-]+\.json$/i.test(path) || path.includes('..')) throw new Error(`Invalid path ${c.path}`);
    // first publish of a post → remember the exact moment it went live (shown as a small time stamp).
    // +i ms: posts in one batch get distinct times, so lists keep the batch order (later in list = newer)
    const d = c.data as { liveAt?: string } | undefined;
    if (!c.delete && d && typeof d === 'object' && path.startsWith('src/content/posts/') && !d.liveAt) d.liveAt = new Date(now + i).toISOString();
    return c.delete
      ? { path, mode: '100644' as const, type: 'blob' as const, sha: null }
      : { path, mode: '100644' as const, type: 'blob' as const, content: JSON.stringify(c.data, null, 2) + '\n' };
  });
}

/** Which of these repo paths exist in the given tree (one call for the whole repo). */
async function existingPaths(env: GhEnv, treeSha: string, paths: string[]) {
  const t = await gh(env, `/git/trees/${treeSha}?recursive=1`);
  if (!t.truncated) {
    const all = new Set<string>((t.tree as { path: string; type: string }[]).filter((e) => e.type === 'blob').map((e) => e.path));
    return new Set(paths.filter((p) => all.has(p)));
  }
  // very large repo → ask per file
  const found = new Set<string>();
  for (const p of paths) {
    const ok = await gh(env, `/contents/${p}?ref=${treeSha}`).then(() => true, (e) => (e instanceof GhError && e.status === 404 ? false : Promise.reject(e)));
    if (ok) found.add(p);
  }
  return found;
}

/**
 * `onlyNew`: never overwrite a file that already exists in the repo (auto import must not touch posts you
 * created or edited — drafts and not-yet-built posts included). Those paths come back in `skipped`.
 */
export async function commitChanges(env: GhEnv, changes: Change[], message: string, opts: { onlyNew?: boolean } = {}) {
  if (!env.GITHUB_TOKEN || !env.GITHUB_REPO) throw new Error(`GitHub is not configured (GITHUB_TOKEN / GITHUB_REPO). ${FIX_TOKEN}`);
  const branch = env.GITHUB_BRANCH || 'main';
  const fullTree = buildTree(changes);
  // Another commit (cron, auto import, second tab) can land between reading and moving the branch →
  // GitHub answers 422 "not a fast forward". Rebuild on the new head and try again.
  for (let attempt = 1; ; attempt++) {
    const ref = await gh(env, `/git/ref/heads/${branch}`);
    const base = await gh(env, `/git/commits/${ref.object.sha}`);
    // Deleting a file that is not in the repo (already deleted, or a post that was never published)
    // makes GitHub reject the WHOLE commit with 422 "GitRPC::BadObjectState". It's already gone → drop it.
    let tree = fullTree;
    let skipped: string[] = [];
    const dels = tree.filter((e) => e.sha === null).map((e) => e.path);
    const adds = opts.onlyNew ? tree.filter((e) => e.sha !== null).map((e) => e.path) : [];
    if (dels.length || adds.length) {
      const have = await existingPaths(env, base.tree.sha, [...dels, ...adds]);
      skipped = adds.filter((p) => have.has(p)).map((p) => p.replace(/^src\/content\//, ''));
      tree = tree.filter((e) => (e.sha === null ? have.has(e.path) : !(opts.onlyNew && have.has(e.path))));
    }
    if (!tree.length) return { sha: ref.object.sha as string, nothingToDo: true, skipped }; // every change was already live
    const t = await gh(env, '/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: base.tree.sha, tree }) });
    const commit = await gh(env, '/git/commits', {
      method: 'POST',
      body: JSON.stringify({ message, tree: t.sha, parents: [ref.object.sha] }),
    });
    try {
      await gh(env, `/git/refs/heads/${branch}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha }) });
      return { sha: commit.sha as string, nothingToDo: false, skipped };
    } catch (e) {
      if (e instanceof GhError && e.status === 422 && attempt < 4) { await sleep(400 * attempt); continue; }
      throw e;
    }
  }
}

/** Can the token write to the repo, and when does it expire? Used by the admin to warn BEFORE a publish fails. */
export async function checkGitHub(env: GhEnv): Promise<{ ok: boolean; error?: string; daysLeft?: number }> {
  if (!env.GITHUB_TOKEN || !env.GITHUB_REPO) return { ok: false, error: `GitHub is not configured. ${FIX_TOKEN}` };
  try {
    const r = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}`, {
      headers: { authorization: `Bearer ${env.GITHUB_TOKEN.trim()}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'rojgarresultjob-admin' },
    });
    const body = await r.text();
    if (!r.ok) return { ok: false, error: explain(r.status, body, '') };
    const repo = JSON.parse(body) as { permissions?: { push?: boolean } };
    if (repo.permissions && !repo.permissions.push) return { ok: false, error: `GitHub token can read but not write. ${FIX_TOKEN}` };
    // e.g. "2026-12-01 10:00:00 UTC" — tokens with an end date stop working silently that day
    const exp = Date.parse((r.headers.get('github-authentication-token-expiration') || '').replace(' UTC', 'Z').replace(' ', 'T'));
    return { ok: true, ...(Number.isFinite(exp) ? { daysLeft: Math.floor((exp - Date.now()) / 86_400_000) } : {}) };
  } catch (e) {
    return { ok: false, error: `Could not reach GitHub: ${(e as Error).message}` };
  }
}

/** Latest build status of the branch head (from Cloudflare Workers Builds check runs). */
export async function buildStatus(env: GhEnv): Promise<{ state: string; sha?: string; at?: string }> {
  if (!env.GITHUB_TOKEN || !env.GITHUB_REPO) return { state: 'unknown' };
  const runs = await gh(env, `/commits/${env.GITHUB_BRANCH || 'main'}/check-runs?per_page=10`).catch(() => null);
  // the auto-import GitHub Action also reports on the head commit → pick Cloudflare's build, not the first run
  const r = (runs?.check_runs as { name: string; status: string; conclusion: string; head_sha: string; completed_at: string; started_at: string }[] | undefined)
    ?.find((x) => x.name.startsWith('Workers Builds'));
  if (!r) return { state: 'unknown' };
  return { state: r.status === 'completed' ? r.conclusion : r.status, sha: r.head_sha, at: r.completed_at || r.started_at };
}

/** Commit with no file changes — Cloudflare Workers Builds still builds it (used to re-run a failed build). */
export async function emptyCommit(env: GhEnv, message: string) {
  if (!env.GITHUB_TOKEN || !env.GITHUB_REPO) throw new Error(`GitHub is not configured (GITHUB_TOKEN / GITHUB_REPO). ${FIX_TOKEN}`);
  const branch = env.GITHUB_BRANCH || 'main';
  const ref = await gh(env, `/git/ref/heads/${branch}`);
  const base = await gh(env, `/git/commits/${ref.object.sha}`);
  const commit = await gh(env, '/git/commits', { method: 'POST', body: JSON.stringify({ message, tree: base.tree.sha, parents: [ref.object.sha] }) });
  await gh(env, `/git/refs/heads/${branch}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha }) });
  return commit.sha as string;
}

/**
 * Starts a GitHub Actions workflow listening for `repository_dispatch` (see .github/workflows/import.yml).
 * Needs only the token's "Contents: Read and write" permission. GitHub answers 204 (no body).
 */
export async function dispatchWorkflow(env: GhEnv, eventType: string, payload: Record<string, unknown>) {
  if (!env.GITHUB_TOKEN || !env.GITHUB_REPO) throw new Error(`GitHub is not configured (GITHUB_TOKEN / GITHUB_REPO). ${FIX_TOKEN}`);
  const r = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/dispatches`, {
    method: 'POST',
    headers: { authorization: `Bearer ${env.GITHUB_TOKEN.trim()}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'rojgarresultjob-admin', 'content-type': 'application/json' },
    body: JSON.stringify({ event_type: eventType, client_payload: payload }),
  });
  if (!r.ok) throw new Error(explain(r.status, await r.text(), '/dispatches'));
}
