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
  return changes.map((c) => {
    const path = `src/content/${c.path.replace(/^\/+/, '')}`;
    if (!/^src\/content\/[a-z0-9/_.-]+\.json$/i.test(path) || path.includes('..')) throw new Error(`Invalid path ${c.path}`);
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

export async function commitChanges(env: GhEnv, changes: Change[], message: string) {
  if (!env.GITHUB_TOKEN || !env.GITHUB_REPO) throw new Error(`GitHub is not configured (GITHUB_TOKEN / GITHUB_REPO). ${FIX_TOKEN}`);
  const branch = env.GITHUB_BRANCH || 'main';
  const fullTree = buildTree(changes);
  // Another commit (cron, AI drafts, second tab) can land between reading and moving the branch →
  // GitHub answers 422 "not a fast forward". Rebuild on the new head and try again.
  for (let attempt = 1; ; attempt++) {
    const ref = await gh(env, `/git/ref/heads/${branch}`);
    const base = await gh(env, `/git/commits/${ref.object.sha}`);
    // Deleting a file that is not in the repo (already deleted, or a post that was never published)
    // makes GitHub reject the WHOLE commit with 422 "GitRPC::BadObjectState". It's already gone → drop it.
    let tree = fullTree;
    const dels = tree.filter((e) => e.sha === null).map((e) => e.path);
    if (dels.length) {
      const have = await existingPaths(env, base.tree.sha, dels);
      tree = tree.filter((e) => e.sha !== null || have.has(e.path));
    }
    if (!tree.length) return { sha: ref.object.sha as string, nothingToDo: true }; // every change was already live
    const t = await gh(env, '/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: base.tree.sha, tree }) });
    const commit = await gh(env, '/git/commits', {
      method: 'POST',
      body: JSON.stringify({ message, tree: t.sha, parents: [ref.object.sha] }),
    });
    try {
      await gh(env, `/git/refs/heads/${branch}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha }) });
      return { sha: commit.sha as string, nothingToDo: false };
    } catch (e) {
      if (e instanceof GhError && e.status === 422 && attempt < 4) { await sleep(400 * attempt); continue; }
      throw e;
    }
  }
}

/** Can the token write to the repo? Used by the admin to warn BEFORE a publish fails. */
export async function checkGitHub(env: GhEnv): Promise<{ ok: boolean; error?: string }> {
  if (!env.GITHUB_TOKEN || !env.GITHUB_REPO) return { ok: false, error: `GitHub is not configured. ${FIX_TOKEN}` };
  try {
    const repo = await gh(env, '');
    if (repo.permissions && !repo.permissions.push) return { ok: false, error: `GitHub token can read but not write. ${FIX_TOKEN}` };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** Latest build status of the branch head (from Cloudflare Workers Builds check runs). */
export async function buildStatus(env: GhEnv) {
  if (!env.GITHUB_TOKEN || !env.GITHUB_REPO) return { state: 'unknown' };
  const runs = await gh(env, `/commits/${env.GITHUB_BRANCH || 'main'}/check-runs?per_page=5`).catch(() => null);
  const r = runs?.check_runs?.[0];
  if (!r) return { state: 'unknown' };
  return { state: r.status === 'completed' ? r.conclusion : r.status, sha: r.head_sha, at: r.completed_at || r.started_at };
}
