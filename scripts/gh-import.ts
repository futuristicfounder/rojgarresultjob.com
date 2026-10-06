// Auto import — the GitHub Actions half ("long posts": job forms, syllabus, sites with only full web pages).
// Started by the Cloudflare Worker (src/lib/server/importer.ts) through .github/workflows/import.yml.
// Runs the SAME parser as the Worker, with no CPU limit, and sends finished posts back to the Worker's
// /api/import/hook. It never commits: the Worker publishes everything together.
//
// Run with Bun (has HTMLRewriter built in, like Cloudflare):
//   On GitHub:  bun scripts/gh-import.ts                 (reads the run's payload)
//   Test here:  bun scripts/gh-import.ts --src fja --limit 5 [--cat latest-jobs] [--out folder] [--fresh]
//               → reads that site's newest posts, prints what would be published, sends nothing.
//               (--fresh = ignore posts already on this site, to test the parser)
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SOURCES, listNewest, setRelay, srcOf } from '../src/lib/server/import/sources';
import { classify, cleanTitle, slugOf, tidyTitle } from '../src/lib/server/import/build';
import { isDup, keyOf, pathOf, processFull, type Built, type Item } from '../src/lib/server/import/process';

// recheck = days: read the lists of `lists` that far back (rules changed / admin asked) — not only blocked sites
type Payload = { nonce: string; hook: string; items: Item[]; lists?: string[]; known?: { c: string; t: string }[]; recheck?: number };

const arg = (n: string) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : undefined; };

/** Every post already in the repo (drafts and expired too). */
function repoPosts() {
  const root = fileURLToPath(new URL('../src/content/posts', import.meta.url));
  const paths = new Set<string>();
  const titles: { c: string; t: string }[] = [];
  for (const cat of readdirSync(root)) {
    let files: string[] = [];
    try { files = readdirSync(join(root, cat)).filter((f) => f.endsWith('.json')); } catch { continue; }
    for (const f of files) {
      paths.add(`posts/${cat}/${f}`);
      try { titles.push({ c: cat, t: String(JSON.parse(readFileSync(join(root, cat, f), 'utf8')).title || '') }); } catch {}
    }
  }
  return { paths, titles };
}

/** Build every item (3 at a time) and drop what this site already has. */
async function buildAll(items: Item[], known: { paths: Set<string>; titles: { c: string; t: string }[] }) {
  const posts: { key: string; post: Built; fb?: boolean }[] = [];
  const results: { key: string; reason: string; retry?: boolean }[] = [];
  const reasons: Record<string, number> = {};
  const skip = (key: string, reason: string, retry?: boolean) => { results.push({ key, reason, retry }); reasons[reason] = (reasons[reason] || 0) + 1; };
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const it = items[next++];
      const key = keyOf(it);
      // already here under the same name → no need to open their page at all
      if (known.paths.has(pathOf(it.cat, slugOf(it.title2))) || isDup(known.titles, it.cat, it.title2)) { skip(key, 'already on your site'); continue; }
      const r = await processFull(it);
      if ('reason' in r) { skip(key, r.reason, r.retry); continue; }
      const title = String(r.post.data.title);
      if (known.paths.has(pathOf(it.cat, r.post.slug)) || isDup(known.titles, it.cat, title)) { skip(key, 'already on your site'); continue; }
      known.paths.add(pathOf(it.cat, r.post.slug));
      known.titles.push({ c: it.cat, t: title });
      posts.push({ key, post: r.post, ...(r.fb ? { fb: true } : {}) });
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return { posts, results, reasons };
}

async function send(hook: string, body: unknown) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(hook, { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': 'rojgarresultjob-gh-import' }, body: JSON.stringify(body) });
      const j = (await r.json().catch(() => ({}))) as { error?: string; added?: number };
      if (r.ok) return j;
      const err = new Error(`hook answered ${r.status}: ${j.error || ''}`);
      if (r.status === 403 || r.status === 400) (err as Error & { fatal?: boolean }).fatal = true; // retrying cannot help
      throw err;
    } catch (e) { if (i >= 3 || (e as Error & { fatal?: boolean }).fatal) throw e; }
    await new Promise((r) => setTimeout(r, 2000 * i));
  }
}

async function onGitHub(p: Payload) {
  if (!p?.nonce || !/^https:\/\//.test(p.hook || '') || !Array.isArray(p.items)) throw new Error('Bad payload');
  const relayUrl = p.hook.replace(/\/hook$/, '/fetch');
  setRelay((url, signal) => fetch(relayUrl, { method: 'POST', signal, headers: { 'content-type': 'application/json', 'user-agent': 'rojgarresultjob-gh-import' }, body: JSON.stringify({ nonce: p.nonce, url }) }));
  const known = repoPosts();
  known.titles.push(...(p.known || []));
  console.log(`${p.items.length} item(s) to read`);
  const items = p.items.filter((i) => srcOf(i.src)).slice(0, 40);
  // lists the Worker could not read (that site blocks Cloudflare) → read them here
  for (const id of p.lists || []) {
    const src = srcOf(id);
    if (!src) continue;
    try {
      const { items: list } = await listNewest(src, p.recheck ? 100 : undefined);
      const got = pickNew(src, list, p.recheck).slice(0, p.recheck ? 80 : 12);
      items.push(...got);
      console.log(`${src.name}: list read on GitHub, ${got.length} candidate(s)`);
    } catch (e) { console.log(`${src.name}: list not readable on GitHub either (${(e as Error).message})`); }
  }
  let out: Awaited<ReturnType<typeof buildAll>>;
  try { out = await buildAll(items, known); }
  catch (e) { await report(p, { done: true, error: (e as Error).message }); return; }
  let added = 0;
  for (let i = 0; i < out.posts.length; i += 3) {
    const chunk = out.posts.slice(i, i + 3);
    try { added += (await send(p.hook, { nonce: p.nonce, posts: chunk })).added || 0; }
    catch (e) {
      // the site did not take these → it queues them once more
      warn(`could not hand over ${chunk.length} post(s): ${(e as Error).message}`);
      out.results.push(...chunk.map((c) => ({ key: c.key, reason: 'could not hand over', retry: true })));
    }
  }
  await report(p, { results: out.results, done: true, added, reasons: out.reasons });
  console.log(`built ${out.posts.length}, accepted by the site ${added}; skipped:`, out.reasons);
}

/** GitHub annotation (yellow, not a failed run). */
const warn = (msg: string) => console.log(`::warning::${msg.replace(/\s+/g, ' ')}`);

/** Final report — if even that fails, the site notices on its own after 40 min and queues the items again. */
async function report(p: Payload, body: Record<string, unknown>) {
  try { await send(p.hook, { nonce: p.nonce, ...body }); }
  catch (e) { warn(`could not send the final report: ${(e as Error).message}`); }
}

/** Newest list → items this site publishes (right category, current exam cycle). */
function pickNew(src: NonNullable<ReturnType<typeof srcOf>>, list: Awaited<ReturnType<typeof listNewest>>['items'], days?: number) {
  const year = new Date().getFullYear();
  const since = days ? new Date(Date.now() - (days + 1) * 86_400_000).toISOString().slice(0, 10) : ''; // +1: their clock is IST
  const out: Item[] = [];
  for (const it of list) {
    if (since && it.modified && it.modified.slice(0, 10) < since) continue;
    const title = src.messy ? tidyTitle(it.title) : it.title;
    const cat = classify(title);
    if (!cat) continue;
    const title2 = cleanTitle(title, cat);
    const years = (title2.match(/\b20\d\d\b/g) || []).map(Number);
    if (years.length && Math.max(...years) < year) continue;
    out.push({ ...it, title, cat, title2 });
  }
  return out;
}

/** Local test: read a site's newest list, build, print (nothing is sent). */
async function test() {
  const src = srcOf(arg('src') || '') || SOURCES[0];
  const limit = Number(arg('limit') || 5);
  const onlyCat = arg('cat');
  const outDir = arg('out');
  const year = new Date().getFullYear();
  let got: Awaited<ReturnType<typeof listNewest>>;
  try { got = await listNewest(src); }
  catch (e) {
    // e.g. a site that blocks GitHub's servers: real runs read it through the Worker relay, a test run cannot
    warn(`${src.name}: list not readable from here (${(e as Error).message}). Real runs use the site's relay for this.`);
    return;
  }
  const { items: list, via } = got;
  console.log(`${src.name}: ${list.length} newest (via ${via})`);
  const items: Item[] = [];
  for (const it of list) {
    const title = src.messy ? tidyTitle(it.title) : it.title;
    const cat = classify(title);
    const title2 = cat ? cleanTitle(title, cat) : '';
    const old = (title2.match(/\b20\d\d\b/g) || []).map(Number).some((y) => y >= year) === false && /\b20\d\d\b/.test(title2);
    console.log(`  ${cat ? cat.padEnd(11) : '—'.padEnd(11)} ${old ? '(old) ' : ''}${it.title}${title !== it.title ? `\n              → ${title2}` : ''}`);
    if (cat && !old && (!onlyCat || cat === onlyCat) && items.length < limit) items.push({ ...it, title, cat, title2 });
  }
  const t0 = performance.now();
  const out = await buildAll(items, process.argv.includes('--fresh') ? { paths: new Set(), titles: [] } : repoPosts());
  console.log(`\nbuilt ${out.posts.length}/${items.length} in ${Math.round(performance.now() - t0)} ms; skipped:`, out.reasons);
  for (const r of out.results) console.log(`  ✗ ${r.reason.padEnd(26)} ${items.find((i) => keyOf(i) === r.key)?.title2}`);
  for (const { post } of out.posts) {
    const blocks = (post.data.blocks as { type: string; title?: string; rows?: unknown[]; items?: unknown[] }[]).map((b) => `${b.title}(${(b.rows || b.items || []).length})`).join(', ');
    console.log(`  ✓ ${post.data.category}/${post.slug}\n      ${blocks}`);
    if (outDir) { mkdirSync(join(outDir, String(post.data.category)), { recursive: true }); writeFileSync(join(outDir, String(post.data.category), post.slug + '.json'), JSON.stringify(post.data, null, 2)); }
  }
}

// Never ends as a failed (red) run: every problem is reported to the site's admin log or shown as a warning.
try {
  if (process.env.GITHUB_EVENT_PATH && !arg('src')) {
    const ev = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
    const p = ev.client_payload as Payload;
    try { await onGitHub(p); }
    catch (e) { warn((e as Error).message); if (p?.nonce && p?.hook) await report(p, { done: true, error: (e as Error).message }); }
  } else {
    await test();
  }
} catch (e) { warn(`stopped: ${(e as Error).message}`); }
