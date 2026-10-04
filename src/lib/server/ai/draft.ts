// One official notice (web page or PDF) → a post filled using the site's own templates.
// Safety: AI can only fill template boxes; links must come from the page itself; result is always a DRAFT.
import { TEMPLATES, type Block, type PostData } from '../../templates';
import { CATEGORY_MAP, type CategoryKey } from '../../categories';
import { askJson, type LlmCfg, type LlmEnv } from './llm';
import { extractLinks, fetchDoc, guessCategory, htmlTitle, htmlToText, type Link } from './web';

const SYSTEM = `You are the editor of an Indian government-jobs website (Sarkari Naukri, admit card, result, answer key, syllabus).
You receive text copied from ONE official notice and a TEMPLATE of boxes to fill. Reply with JSON only.
Rules:
- Use ONLY facts that appear in the source. Never guess. If a fact is missing use "" (empty string).
- Never invent URLs. For any link, copy the exact URL from the LINKS list, otherwise "".
- Dates inside tables: DD/MM/YYYY. "keyDate" and "expiryDate": YYYY-MM-DD.
- Write in simple, clear English in your OWN words (do not copy long sentences). Keep numbers, names, dates exact.
- Keep every table label exactly as given in the template.`;

type Spec = { title: string; type: string; fill?: string[]; columns?: string[]; howMany?: number };
const isHeader = (r: string[]) => r.length > 0 && r[0].startsWith('#') && r.every((c) => c.startsWith('#') || c === '');
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function specOf(blocks: Block[]): Spec[] {
  return blocks.map((b) => {
    if (b.type === 'table') {
      if (b.rows.length && isHeader(b.rows[0])) return { title: b.title, type: 'table-columns', columns: b.rows[0].map((c) => c.replace(/^#/, '')) };
      return { title: b.title, type: 'table-fields', fill: b.rows.map((r) => r[0]) };
    }
    if (b.type === 'links') return { title: b.title, type: 'links', fill: b.items.map((i) => i.label) };
    if (b.type === 'list' || b.type === 'steps') return { title: b.title, type: b.type, howMany: b.items.length };
    return { title: b.title, type: b.type };
  });
}

const str = (v: unknown, max = 600) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/\s+/g, ' ').trim().slice(0, max) : '');
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

/** The notice PDF on a cover page: same site, and its name/text matches the notice (or it is the only PDF). */
function mainPdf(pageUrl: string, links: Link[], title: string): Link | undefined {
  const site = new URL(pageUrl).hostname.replace(/^www\./, '');
  const pdfs = links.filter((l) => /\.pdf(\?|$)/i.test(l.url) && new URL(l.url).hostname.replace(/^www\./, '').endsWith(site));
  if (!pdfs.length) return;
  const words = title.toLowerCase().match(/[a-z]{4,}/g) ?? [];
  const score = (l: Link) => {
    const s = `${l.text} ${decodeURIComponent(l.url)}`.toLowerCase();
    return words.filter((w) => s.includes(w)).length + (/notif|advt|advertis|notice|result|admit|answer|syllabus/.test(s) ? 2 : 0) + (/hindi|hin\b|-hin/.test(s) ? -3 : 0);
  };
  const best = pdfs.map((l) => ({ l, s: score(l) })).sort((x, y) => y.s - x.s)[0];
  return pdfs.length === 1 || best.s >= 2 ? best.l : undefined;
}

export type AiPost = PostData & { aiNote: string };
export interface DraftResult { post: AiPost; provider: string }

export async function draftFromUrl(
  env: LlmEnv,
  cfg: LlmCfg,
  a: { url: string; category?: CategoryKey | ''; titleHint?: string },
): Promise<DraftResult> {
  const dbg: string[] = [];
  let doc = await fetchDoc(a.url);
  let text = '';
  let links: Link[] = [];
  let pageTitle = a.titleHint || '';
  let pdf: ArrayBuffer | undefined;
  if (doc.kind === 'html') {
    text = htmlToText(doc.html);
    links = extractLinks(doc.html, doc.url, 120);
    pageTitle = pageTitle || htmlTitle(doc.html);
    // Many official pages are just a cover with the real notice as a PDF → read the PDF instead.
    const main = mainPdf(doc.url, links, pageTitle);
    dbg.push(`mainPdf=${main?.url} pdfLinks=${links.filter((l) => /pdf/i.test(l.url)).length}`);
    if (main) {
      try {
        const p = await fetchDoc(main.url);
        if (p.kind === 'pdf') { doc = p; pdf = p.bytes; }
      } catch { /* keep the web page */ }
    }
    if (!pdf && text.length < 200) throw new Error('This page has almost no readable text (it may need JavaScript). Try the PDF link instead.');
  } else {
    pdf = doc.bytes;
    pageTitle = pageTitle || decodeURIComponent(doc.url.split('/').pop() || 'Notice').replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ');
  }

  const category: CategoryKey = (a.category as CategoryKey) || guessCategory(`${pageTitle} ${a.url} ${text.slice(0, 1500)}`) || 'latest-jobs';
  const tpl = TEMPLATES[category];
  const spec = specOf(tpl.blocks);
  const useful = links.filter((l) => /\.pdf|apply|official|login|registration|result|admit|answer|syllabus|notice|advert|\.gov|\.nic/i.test(l.text + ' ' + l.url)).slice(0, 50);
  const linkList = [{ text: 'THIS NOTICE', url: doc.url }, ...useful];
  const linkLines = linkList.map((l) => `${l.text.slice(0, 90)} => ${l.url}`).join('\n');

  const user = `CATEGORY: ${CATEGORY_MAP[category].label}
SOURCE PAGE TITLE: ${pageTitle}
SOURCE URL: ${doc.url}

TEMPLATE (fill every box you can):
${JSON.stringify(spec)}

Return JSON exactly like:
{
 "title": "post title with exam/post name + year, max 90 chars",
 "shortDesc": "1-2 line summary, max 160 chars",
 "org": "recruiting body", "vacancy": "total posts e.g. 1200 Posts, or empty",
 "keyDate": "YYYY-MM-DD (last date to apply / exam date / objection last date) or empty",
 "expiryDate": "YYYY-MM-DD (when this post stops being useful, usually the last date) or empty",
 "seoTitle": "max 60 chars with keywords", "seoDesc": "max 155 chars",
 "blocks": [ one object per template box, same order and same "title":
    table-fields  -> {"title":"..","values":{"<label>":"<value>"}}
    table-columns -> {"title":"..","rows":[["col1","col2"]]}   (data rows only, no header)
    list / steps  -> {"title":"..","items":[".."]}
    text / notice -> {"title":"..","body":".."}
    links         -> {"title":"..","urls":{"<label>":"<url from LINKS or empty>"}} ],
 "faqs": [ {"q":"..","a":".."} ]   (3 to 5, answers from the source only)
}

LINKS:
${linkLines}

${pdf ? 'The notice is the attached PDF.' : `SOURCE TEXT:\n${text}`}`;

  const { json: ai, provider } = await askJson(env, cfg, {
    system: SYSTEM,
    user,
    pdf,
    pdfText: async () => {
      if (!pdf || !env.AI?.toMarkdown) return '';
      const r = await env.AI.toMarkdown([{ name: 'notice.pdf', blob: new Blob([pdf], { type: 'application/pdf' }) }]);
      dbg.push(`toMarkdown tokens=${(r[0] as any)?.tokens} len=${(r[0]?.data || '').length} err=${r[0]?.error} sample=${(r[0]?.data || '').slice(400, 900)}`);
      text = (r[0]?.data || '').slice(0, 14_000);
      return text;
    },
  });

  /* ---------- merge the answer into the template (never trust blindly) ---------- */
  const allowed = new Set(linkList.map((l) => l.url));
  const aiBlocks: any[] = Array.isArray(ai.blocks) ? ai.blocks : [];
  const byTitle = new Map(aiBlocks.map((b) => [norm(str(b?.title)), b]));
  const blocks: Block[] = structuredClone(tpl.blocks).map((b, i) => {
    const got = byTitle.get(norm(b.title)) ?? aiBlocks[i];
    if (!got || typeof got !== 'object') return b;
    if (b.type === 'table') {
      if (isHeader(b.rows[0] ?? [])) {
        const cols = b.rows[0].length;
        const data = (Array.isArray(got.rows) ? got.rows : [])
          .filter(Array.isArray)
          .slice(0, 60)
          .map((r: unknown[]) => Array.from({ length: cols }, (_, c) => str(r[c], 300)))
          .filter((r: string[]) => r.some(Boolean));
        if (data.length) b.rows = [b.rows[0], ...data];
      } else {
        const vals = new Map(Object.entries(got.values ?? {}).map(([k, v]) => [norm(k), str(v)]));
        b.rows = b.rows.map((r) => [r[0], vals.get(norm(r[0])) || r[1]]);
      }
    } else if (b.type === 'links') {
      const urls = new Map(Object.entries(got.urls ?? {}).map(([k, v]) => [norm(k), str(v, 500)]));
      b.items = b.items.map((it) => {
        const u = urls.get(norm(it.label)) ?? '';
        return { ...it, url: allowed.has(u) ? u : '' };
      });
    } else if (b.type === 'list' || b.type === 'steps') {
      const items = (Array.isArray(got.items) ? got.items : []).map((x: unknown) => str(x, 400)).filter(Boolean).slice(0, 25);
      if (items.length) b.items = items;
    } else {
      const body = str(got.body, 1500);
      if (body) b.body = body;
    }
    return b;
  });

  // "Official Website" must be an address that really appears in the source
  const host = (u: string) => u.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/.*$/, '').toLowerCase();
  const seenHosts = new Set([...allowed].map(host));
  for (const b of blocks) {
    if (b.type !== 'table') continue;
    for (const r of b.rows) if (/website/i.test(r[0]) && r[1] && !seenHosts.has(host(r[1])) && !text.toLowerCase().includes(host(r[1]))) r[1] = '';
  }

  const today = new Date().toISOString().slice(0, 10);
  const faqs = (Array.isArray(ai.faqs) ? ai.faqs : [])
    .map((f: any) => ({ q: str(f?.q, 200), a: str(f?.a, 500) }))
    .filter((f: { q: string; a: string }) => f.q && f.a)
    .slice(0, 6);
  const keyDate = str(ai.keyDate, 10);
  const expiry = str(ai.expiryDate, 10);

  const post: AiPost = {
    title: str(ai.title, 120) || pageTitle,
    category,
    shortDesc: str(ai.shortDesc, 200),
    org: str(ai.org, 120),
    vacancy: str(ai.vacancy, 60),
    keyDate: isDate(keyDate) ? keyDate : '',
    expiryDate: isDate(expiry) ? expiry : '',
    publishDate: today,
    updateDate: today,
    status: 'draft',
    featured: false,
    ticker: false,
    tags: [],
    banner: '',
    seoTitle: str(ai.seoTitle, 70),
    seoDesc: str(ai.seoDesc, 170),
    hinglish: '',
    blocks,
    faqs,
    aiNote: `AI draft from ${doc.url} (${provider}). Check every date, fee and link against the official notice before publishing.`,
  };
  return { post, provider, dbg } as DraftResult;
}
