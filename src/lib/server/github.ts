// Commits content changes to GitHub in ONE commit (5 API calls, regardless of file count).
// Cloudflare Workers Builds watches the repo and rebuilds the static site on every push.
export interface Change { path: string; data?: unknown; delete?: boolean } // path relative to src/content
export interface GhEnv { GITHUB_TOKEN?: string; GITHUB_REPO?: string; GITHUB_BRANCH?: string }

async function gh(env: GhEnv, path: string, init: RequestInit = {}) {
  const r = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${env.GITHUB_TOKEN}`,
      accept: 'application/vnd.github+json',
      'user-agent': 'rojgarresultjob-admin',
      'content-type': 'application/json',
      ...(init.headers || {}),
    },
  });
  if (!r.ok) throw new Error(`GitHub ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r.json() as Promise<any>;
}

export async function commitChanges(env: GhEnv, changes: Change[], message: string) {
  if (!env.GITHUB_TOKEN || !env.GITHUB_REPO) throw new Error('GitHub is not configured (GITHUB_TOKEN / GITHUB_REPO).');
  const branch = env.GITHUB_BRANCH || 'main';
  const ref = await gh(env, `/git/ref/heads/${branch}`);
  const base = await gh(env, `/git/commits/${ref.object.sha}`);
  const tree = await gh(env, '/git/trees', {
    method: 'POST',
    body: JSON.stringify({
      base_tree: base.tree.sha,
      tree: changes.map((c) => {
        const path = `src/content/${c.path.replace(/^\/+/, '')}`;
        if (!/^src\/content\/[a-z0-9/_-]+\.json$/i.test(path) || path.includes('..')) throw new Error(`Invalid path ${c.path}`);
        return c.delete
          ? { path, mode: '100644', type: 'blob', sha: null }
          : { path, mode: '100644', type: 'blob', content: JSON.stringify(c.data, null, 2) + '\n' };
      }),
    }),
  });
  const commit = await gh(env, '/git/commits', {
    method: 'POST',
    body: JSON.stringify({ message, tree: tree.sha, parents: [ref.object.sha] }),
  });
  await gh(env, `/git/refs/heads/${branch}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha }) });
  return { sha: commit.sha as string };
}

/** Latest build status of the branch head (from Cloudflare Workers Builds check runs). */
export async function buildStatus(env: GhEnv) {
  if (!env.GITHUB_TOKEN || !env.GITHUB_REPO) return { state: 'unknown' };
  const runs = await gh(env, `/commits/${env.GITHUB_BRANCH || 'main'}/check-runs?per_page=5`);
  const r = runs.check_runs?.[0];
  if (!r) return { state: 'unknown' };
  return { state: r.status === 'completed' ? r.conclusion : r.status, sha: r.head_sha, at: r.completed_at || r.started_at };
}
