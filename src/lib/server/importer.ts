// Auto-import (replaces the old "Import New Posts.bat"): reads the newest posts listed on rojgarresult.com
// and builds posts for this site from FACTS ONLY (dates, fees, age, vacancy, official links).
// Their wording, their own links and social links are dropped; text is written fresh here.
//
// Free-plan safe (10 ms CPU per run): every cron run fetches at most PAGES_PER_RUN pages, parsed with the
// native streaming HTMLRewriter. Finished posts wait in R2 and go to GitHub in ONE commit at most every
// COMMIT_EVERY_H hours (each commit = one site rebuild), so build minutes stay low.
// State: R2 _import/state.json (queue, seen list, log) — survives deploys, no database.
import { commitChanges, type Change, type GhEnv } from './github';
import { notifyGoogle, jobUrl, type IndexEnv } from './indexing';
import { queuePush, type PushEnv } from './push';
import SEED from './import-seed.json';

export interface ImportEnv extends GhEnv, IndexEnv, PushEnv { ASSETS: Fetcher; MEDIA?: R2Bucket; SITE_URL?: string }

type Cat = 'latest-jobs' | 'admit-card' | 'result' | 'answer-key' | 'syllabus';
type Item = { cat: Cat; url: string; title: string };
type Post = { path: string; title: string; data: Record<string, unknown> };
type Log = { at: string; type: 'added' | 'published' | 'error' | 'info'; msg: string };
export interface ImportState {
  enabled: boolean;
  seen: string[]; // "<cat> <source url>" — imported or rejected before, never fetched again
  queue: Item[]; // found on a list page, not fetched yet
  pending: Post[]; // built, waiting for the next commit
  catIdx: number;
  lastRun?: string;
  lastCommit?: string;
  lock?: number;
  fails: Record<string, number>;
  log: Log[];
}

const SRC = 'https://rojgarresult.com';
const CATS: Cat[] = ['latest-jobs', 'admit-card', 'result', 'answer-key', 'syllabus'];
const PAGES_PER_RUN = 2; // keeps each run far below the free 10 ms CPU limit
const QUEUE_PER_LIST = 25;
const COMMIT_EVERY_H = 2;
const COMMIT_AT = 10; // …or as soon as this many posts are waiting
const KEY = '_import/state.json';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const todayIso = () => new Date().toISOString().slice(0, 10);

/* ---------------- state ---------------- */
export async function getImportState(env: ImportEnv): Promise<ImportState> {
  let s: Partial<ImportState> | null = null;
  try { s = (await (await env.MEDIA?.get(KEY))?.json()) as Partial<ImportState> | null; } catch {}
  return { enabled: true, seen: SEED as string[], queue: [], pending: [], catIdx: 0, fails: {}, log: [], ...s };
}
const saveState = (env: ImportEnv, s: ImportState) => {
  s.seen = s.seen.slice(-6000);
  s.log = s.log.slice(-40);
  return env.MEDIA!.put(KEY, JSON.stringify(s), { httpMetadata: { contentType: 'application/json' } });
};
const log = (s: ImportState, type: Log['type'], msg: string) => s.log.push({ at: new Date().toISOString(), type, msg });

export async function setImportEnabled(env: ImportEnv, enabled: boolean) {
  const s = await getImportState(env);
  s.enabled = enabled;
  log(s, 'info', enabled ? 'Auto import turned ON' : 'Auto import turned OFF');
  await saveState(env, s);
  return s;
}

/* ---------------- fetch + streaming parse ---------------- */
async function fetchHtml(url: string) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 15_000);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { 'user-agent': UA, accept: 'text/html' } });
    if (!r.ok) throw new Error(`${url} answered ${r.status}`);
    return r;
  } finally { clearTimeout(t); }
}

const ent = (s: string) =>
  s.replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;|&#038;/g, '&').replace(/&#8211;/g, '–').replace(/&#8217;/g, '’')
    .replace(/&#8220;|&#8221;|&#8243;|&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));

/** Links inside the list page's main content. */
async function listLinks(url: string) {
  const out: { url: string; text: string }[] = [];
  let cur: { url: string; text: string } | null = null;
  await new HTMLRewriter()
    .on('.entry-content a', {
      element(a) { cur = { url: a.getAttribute('href') || '', text: '' }; out.push(cur); },
      text(t) { if (cur) cur.text += t.text; },
    })
    .transform(await fetchHtml(url))
    .arrayBuffer();
  return out.map((l) => ({ url: l.url, text: ent(l.text).trim() }));
}

type Cell = { text: string; links: string[] };
type Parsed = { pub: string; tables: { head: string; rows: string[][] }[]; links: { label: string; url: string }[] };

/** Tables (cell text + anchors) from a post page — no DOM, streamed. */
async function parsePost(url: string): Promise<Parsed | null> {
  const raw: Cell[][][] = [];
  let found = false;
  let pub = '';
  const C = '.entry-content';
  const cell = () => raw.at(-1)?.at(-1)?.at(-1);
  const res = await new HTMLRewriter()
    .on(C, { element() { found = true; } })
    .on(`${C} table`, { element() { raw.push([]); } })
    .on(`${C} tr`, { element() { raw.at(-1)?.push([]); } })
    .on(`${C} td, ${C} th`, {
      element() { raw.at(-1)?.at(-1)?.push({ text: '', links: [] }); },
      text(t) { const c = cell(); if (c) c.text += t.text; },
    })
    .on(`${C} td br, ${C} th br`, { element() { const c = cell(); if (c) c.text += '\n'; } })
    .on(`${C} td p, ${C} td li, ${C} td div, ${C} th p`, { element(el) { el.onEndTag(() => { const c = cell(); if (c) c.text += '\n'; }); } })
    .on(`${C} td a, ${C} th a`, { element(a) { const h = (a.getAttribute('href') || '').trim(); const c = cell(); if (h && c) c.links.push(h); } })
    .on('script[type="application/ld+json"]', {
      text(t) { if (!pub) pub = (t.text.match(/"dateModified":"(\d{4}-\d\d-\d\d)/) || t.text.match(/"datePublished":"(\d{4}-\d\d-\d\d)/) || [])[1] || ''; },
    })
    .transform(await fetchHtml(url))
    .arrayBuffer();
  void res;
  if (!found) return null;
  const tables: Parsed['tables'] = [];
  const links: Parsed['links'] = [];
  for (const t of raw) {
    const rows = t.filter((r) => r.length);
    if (!rows.length) continue;
    let head = '';
    let start = 0;
    if (rows[0].length === 1) { head = clean(ent(rows[0][0].text)); start = 1; }
    tables.push({ head, rows: rows.slice(start).map((cells) => cells.map((c) => clean(ent(c.text)))) });
    for (const cells of rows.slice(start)) {
      if (cells.length < 2) continue;
      const label = clean(ent(cells[0].text));
      for (const c of cells.slice(1)) for (const u of c.links) links.push({ label, url: u });
    }
  }
  return { pub: pub || todayIso(), tables, links };
}

/* ---------------- facts → our blocks (same rules as the old import script) ---------------- */
const clean = (s: string) =>
  (s || '')
    .replace(/ /g, ' ')
    .replace(/\bRs\.?\s*(?=\d)/gi, '₹')
    .replace(/(kindly\s+)?read\s+(the\s+)?notification\.?|more details read the notification\.?/gi, 'As per notification')
    .replace(/^[^\n]{0,120}(is|are) (available|given|mentioned) in the (official )?notification\.?$/gim, 'As per notification')
    .replace(/^(\d[\d,]*)\s*posts?$/i, '$1 Posts')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
const bad = (s: string) => /rojgar\s*result|rojgarresult|click here|watch video/i.test(s);
const slugify = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70).replace(/-+$/, '');

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** Last calendar date found in a text → YYYY-MM-DD (or ''). */
function lastDate(s: string) {
  s = (s || '').toLowerCase();
  const found: number[][] = [];
  for (const m of s.matchAll(/(\d{1,2})[\/.-](\d{1,2})[\/.-](20\d\d)/g)) found.push([+m[3], +m[2], +m[1]]);
  for (const m of s.matchAll(/(\d{1,2})(?:\s*(?:-|to|–|&|and)\s*(\d{1,2}))?\s*(?:st|nd|rd|th)?\s+([a-z]{3})[a-z]*,?\s*(20\d\d)/g)) {
    const mo = MONTHS.indexOf(m[3]);
    if (mo >= 0) found.push([+m[4], mo + 1, +(m[2] || m[1])]);
  }
  const ok = found.filter(([, mo, d]) => mo >= 1 && mo <= 12 && d >= 1 && d <= 31);
  if (!ok.length) return '';
  const [y, mo, d] = ok.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]).at(-1)!;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
const dmy = (iso: string) => (iso ? iso.split('-').reverse().join('/') : '');

type T = Parsed['tables'][number];
type Row = [string, string];
const kv = (t: T) => t.rows.filter((r) => r.length === 2 && r[0] && r[1] && !bad(r[0] + r[1])) as Row[];
const findT = (p: Parsed, re: RegExp, notRe?: RegExp) => p.tables.find((t) => re.test(t.head) && !(notRe && notRe.test(t.head)));

const OVERVIEW: [RegExp, string][] = [
  [/^organi[sz]ation|^department|^board/i, 'Organization'],
  [/^post name|^exam name|^name of post/i, 'Post Name'],
  [/advt|advertisement/i, 'Advt. No.'],
  [/total (vacancy|post)/i, 'Total Vacancy'],
  [/salary|pay scale/i, 'Pay Scale'],
  [/application mode|apply mode/i, 'Application Mode'],
  [/location/i, 'Job Location'],
  [/official website/i, 'Official Website'],
];
const DATES: [RegExp, string][] = [
  [/(start|begin)/i, 'Application Begin'],
  [/fee/i, 'Last Date Pay Exam Fee'],
  [/correction/i, 'Correction Window'],
  [/(last|close).*(apply|registration|online|form)|^last date$|apply online last/i, 'Last Date for Apply Online'],
  [/admit/i, 'Admit Card Available'],
  [/city/i, 'Exam City Slip'],
  [/answer key/i, 'Answer Key'],
  [/result/i, 'Result Declared'],
  [/exam date/i, 'Exam Date'],
];
const AGE: [RegExp, string][] = [
  [/as on/i, 'Age as on'],
  [/min/i, 'Minimum Age'],
  [/max/i, 'Maximum Age'],
  [/relax/i, 'Age Relaxation'],
];
function relabel(rows: Row[], map: [RegExp, string][], keepOthers = true) {
  const used = new Set<string>();
  const out: Row[] = [];
  for (const [k, v] of rows) {
    const hit = map.find(([re, lbl]) => re.test(k) && !used.has(lbl));
    if (hit) { used.add(hit[1]); out.push([hit[1], v]); }
    else if (keepOthers) out.push([k.replace(/[:：]\s*$/, ''), v]);
  }
  return out;
}

const SKIP_LINK = /rojgarresult|sarkari|freejobalert|jobalert|testbook|adda247|youtube|youtu\.be|facebook|instagram|t\.me|telegram|whatsapp|twitter|x\.com|play\.google|jobjhalak|generatepress|google\.com\/(?!forms)/i;
const WANT: Record<Cat, RegExp> = {
  'latest-jobs': /apply|registration|notification|notice|syllabus|official|correction|form/i,
  'admit-card': /admit|city|hall|call letter|exam date|notice|notification|official/i,
  result: /result|score|merit|cut|marks|final|notice|official/i,
  'answer-key': /answer|objection|response|key|notice|official/i,
  syllabus: /syllabus|pattern|notification|previous|paper|official/i,
};
function officialLinks(p: Parsed, cat: Cat) {
  const seen = new Set<string>();
  const out: { label: string; url: string; style: string }[] = [];
  for (const l of p.links) {
    if (!/^https?:\/\//i.test(l.url) || SKIP_LINK.test(l.url) || seen.has(l.url)) continue;
    const label = clean(l.label).replace(/\s*[–-]\s*form kaise bhare/i, '').replace(/\n/g, ' ');
    if (!label || bad(label) || !WANT[cat].test(label) || /video/i.test(label)) continue;
    seen.add(l.url);
    const style = /official website/i.test(label) ? 'secondary' : /notification|notice|pdf|syllabus/i.test(label) || /\.pdf(\?|$)/i.test(l.url) ? 'pdf' : 'primary';
    out.push({ label, url: l.url, style });
  }
  return [...out.filter((l) => l.style !== 'secondary'), ...out.filter((l) => l.style === 'secondary')].slice(0, 8);
}
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };

const TITLE_WORD: Record<Cat, string> = { 'latest-jobs': 'Online Form', 'admit-card': 'Admit Card', result: 'Result', 'answer-key': 'Answer Key', syllabus: 'Syllabus' };
const HAS: Record<Cat, RegExp> = { 'latest-jobs': /form|recruitment|vacanc|apply|bharti/i, 'admit-card': /admit|city|hall|exam date/i, result: /result|score|merit|marks/i, 'answer-key': /answer key|response/i, syllabus: /syllabus|pattern/i };
function cleanTitle(t: string, cat: Cat) {
  let s = clean(t).split(/\s*\|\s*/)[0].replace(/\s*[–-]\s*(out|released|start|started|live|link active)\s*$/i, '').replace(/\s+(released|out)$/i, '').trim();
  if (!HAS[cat].test(s)) s = s.replace(/\s*(20\d\d)\b/, ` ${TITLE_WORD[cat]} $1`);
  return s;
}
function tagsOf(title: string) {
  const KNOWN = ['ssc', 'rrb', 'railway', 'ibps', 'sbi', 'upsc', 'uppsc', 'upsssc', 'bpsc', 'rpsc', 'mppsc', 'hpsc', 'dsssb', 'ctet', 'army', 'navy', 'air force', 'police', 'bank', 'teacher', 'aiims', 'isro', 'drdo', 'nta', 'cgl', 'chsl', 'mts', 'gd', 'ntpc', 'je', 'po', 'clerk', 'apprentice', 'bihar', 'up', 'rajasthan', 'mp', 'haryana', 'delhi', 'jharkhand', 'uttarakhand', 'cg'];
  const words = ' ' + title.toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' ';
  return KNOWN.filter((k) => words.includes(` ${k} `)).slice(0, 5);
}

/** Returns the post, or a string = why it was skipped. */
function build(p: Parsed, cat: Cat, listTitle: string): { slug: string; data: Record<string, unknown> } | string {
  const TODAY = todayIso();
  const title = cleanTitle(listTitle, cat);
  const ovT = p.tables.find((t) => /overview|short detail/i.test(t.head)) || p.tables.find((t) => kv(t).some(([k]) => /organi[sz]ation/i.test(k)));
  const ov = ovT ? relabel(kv(ovT).filter(([k]) => !/^last date/i.test(k)), OVERVIEW, false) : [];
  const get = (rows: Row[], l: string) => (rows.find(([k]) => k === l) || [])[1] || '';
  const dateT = findT(p, /important date/i);
  const dates = dateT ? relabel(kv(dateT), DATES) : [];
  const feeT = findT(p, /fee/i, /exam fee date/i);
  const fees = feeT ? kv(feeT).map(([k, v]) => [k.replace(/[:：]\s*$/, ''), v] as Row) : [];
  const ageT = findT(p, /age limit/i);
  const ages = ageT ? relabel(kv(ageT), AGE) : [];
  const org = get(ov, 'Organization');
  const links = officialLinks(p, cat);
  const site = get(ov, 'Official Website') || links.find((l) => /official website/i.test(l.label))?.url || '';
  const siteHost = host(site.startsWith('http') ? site : 'https://' + site);
  let vacancy = get(ov, 'Total Vacancy').replace(/\bpost\b/i, 'Posts');
  if (!vacancy) { const m = title.match(/(\d[\d,]*)\s*post/i); if (m) vacancy = `${m[1]} Posts`; }
  if (!links.length && siteHost && cat !== 'latest-jobs') links.push({ label: 'Official Website', url: `https://${siteHost}`, style: 'secondary' });
  if (!links.length) return 'no official link';

  const ovLast = ovT ? (kv(ovT).find(([k]) => /^last date/i.test(k)) || [])[1] || '' : '';
  const lastApply = lastDate(get(dates, 'Last Date for Apply Online') || ovLast);
  const examDate = lastDate(get(dates, 'Exam Date'));
  const blocks: Record<string, unknown>[] = [];
  const orgB = org ? `**${org}**` : 'The board';
  const name = title.replace(/\s+(online form|admit card|result|answer key|syllabus|recruitment).*$/i, '').trim() || title;

  let keyDate = '';
  let expiryDate = '';
  let short = '';
  if (cat === 'latest-jobs') {
    if (!lastApply || lastApply < TODAY) return 'form closed / no last date';
    keyDate = expiryDate = lastApply;
    short = `${orgB} has invited online applications for **${name}**${vacancy ? ` — **${vacancy}** in total` : ''}. Interested candidates can apply till ==${dmy(lastApply)}==. Check eligibility, fee and age limit below before filling the form.`;
  } else if (cat === 'admit-card') {
    if (examDate && examDate < TODAY) return 'exam over';
    keyDate = expiryDate = examDate;
    short = `${orgB} has issued the admit card / exam details for **${name}**.${examDate ? ` Exam date: ==${dmy(examDate)}==.` : ''} Download it from the official link below and carry a valid photo ID to the centre.`;
  } else if (cat === 'result') {
    short = `${orgB} has declared the **${name}** result. Candidates can check it with their roll number / registration details using the official link below.`;
  } else if (cat === 'answer-key') {
    const obj = lastDate((dates.find(([k]) => /objection|challenge/i.test(k)) || [])[1] || '');
    if (obj && obj >= TODAY) keyDate = expiryDate = obj;
    short = `${orgB} has published the **${name}** answer key. Match your responses and calculate your expected score.${obj && obj >= TODAY ? ` Objections can be raised till ==${dmy(obj)}==.` : ''}`;
  } else {
    short = `Latest **${name}** syllabus and exam pattern as per the official notification. Prepare subject-wise using the details below.`;
  }
  blocks.push({ type: 'notice', title: { 'latest-jobs': 'Short Information', 'admit-card': 'Admit Card Status', result: 'Result Status', 'answer-key': 'Answer Key Status', syllabus: 'About This Syllabus' }[cat], body: short });

  if (ov.length) {
    const rows = ov.filter(([k]) => k !== 'Official Website');
    if (siteHost) rows.push(['Official Website', siteHost]);
    blocks.push({ type: 'table', title: 'Overview', rows });
  }
  if (dates.length) blocks.push({ type: 'table', title: 'Important Dates', rows: dates.map(([k, v]) => [k, k === 'Last Date for Apply Online' && cat === 'latest-jobs' ? `!!${v}!!` : v]) });
  if (cat === 'latest-jobs') {
    if (fees.length) blocks.push({ type: 'table', title: 'Application Fee', rows: fees });
    if (ages.length) blocks.push({ type: 'table', title: 'Age Limit', rows: ages });
  }
  // multi-column fact tables (vacancy/eligibility, cut-off, exam pattern …)
  for (const t of p.tables) {
    const multi = t.rows.filter((r) => r.length >= 3 || (r.length === 2 && /eligib|qualif/i.test(t.head)));
    if (multi.length < 2 && !/vacanc|eligib/i.test(t.head)) continue;
    if (t.rows.some((r) => r.some(bad)) || t === ovT || t === dateT || t === feeT || t === ageT) continue;
    const h = t.head;
    let title2 = '';
    if (cat === 'latest-jobs' && /vacanc|eligib|post detail/i.test(h)) title2 = 'Vacancy Details & Eligibility';
    else if (cat === 'latest-jobs' && /category|wise|state|zone|bank|district/i.test(h)) title2 = 'Category-wise Vacancy';
    else if ((cat === 'result' || cat === 'answer-key') && /cut\s*-?\s*off/i.test(h)) title2 = 'Cut-off Marks';
    else if (cat === 'syllabus' && /pattern|scheme/i.test(h)) title2 = 'Exam Pattern';
    else if (cat === 'syllabus' && /syllabus/i.test(h)) title2 = 'Subject-wise Syllabus';
    if (!title2 || blocks.some((b) => b.title === title2)) continue;
    const rows = t.rows.filter((r) => r.some((c) => c));
    const width = Math.max(...rows.map((r) => r.length));
    if (width < 2) continue;
    const norm = rows.map((r, i) => {
      const cells = [...r, ...Array(width - r.length).fill('')];
      if (i > 0) return cells;
      if (title2 === 'Vacancy Details & Eligibility' && width === 3) return ['#Post Name', '#Total Post', '#Eligibility'];
      if (title2 === 'Vacancy Details & Eligibility' && width === 2) return ['#Post Name', '#Eligibility'];
      return cells.map((c) => '#' + c.replace(/^#/, ''));
    });
    blocks.push({ type: 'table', title: title2, rows: norm });
  }

  const where = siteHost ? `the official website (${siteHost})` : 'the official website';
  const steps = {
    'latest-jobs': [`Read the full notification and confirm you meet the age and qualification rules.`, `Open ${where} or use the Apply Online button below.`, `Register with your mobile number and email, then fill in the application form.`, `Upload photo, signature and documents in the required size.`, `Pay the application fee (if any) and submit the form.`, `Download and keep a printout of the final submitted form.`],
    'admit-card': [`Open ${where} or the Download Admit Card button below.`, `Enter your Registration / Roll Number and Date of Birth or password.`, `Check your name, photo, exam centre and timing carefully.`, `Download and take a clear colour printout.`],
    result: [`Open ${where} or the Check Result button below.`, `Enter your Roll Number / Registration Number and Date of Birth.`, `Submit and check your status, marks and qualifying details.`, `Download the result / score card and keep it for document verification.`],
    'answer-key': [`Open ${where} or the Download Answer Key button below.`, `Log in with your registration details to view your response sheet.`, `Match each answer with the official key and count correct and wrong answers.`, `Raise an objection online within the given time if you find a mistake.`],
    syllabus: [`Download the official syllabus PDF from the link below.`, `Note down the exam pattern: number of questions, marks and time.`, `Make a subject-wise study plan and practise previous year papers.`],
  }[cat];
  blocks.push({ type: 'steps', title: { 'latest-jobs': 'How to Apply', 'admit-card': 'How to Download Admit Card', result: 'How to Check Result', 'answer-key': 'How to Check Answer Key', syllabus: 'How to Prepare' }[cat], items: steps });
  if (cat === 'admit-card') blocks.push({ type: 'list', title: 'Documents to Carry', items: ['Printed admit card (colour print preferred)', 'Original photo ID — Aadhaar, PAN, Voter ID or Driving Licence', 'Two recent passport-size photographs (same as uploaded)'] });
  blocks.push({ type: 'links', title: 'Important Links', items: links });

  const faqs: { q: string; a: string }[] = [];
  if (cat === 'latest-jobs') {
    faqs.push({ q: `What is the last date to apply for ${name}?`, a: `The last date to apply online is **${dmy(lastApply)}**.` });
    if (vacancy) faqs.push({ q: `How many vacancies are there in ${name}?`, a: `There are **${vacancy}** in total.` });
    const gen = fees.find(([k]) => /gen|ur|obc/i.test(k));
    if (gen) faqs.push({ q: `What is the application fee?`, a: `${gen[0]}: **${gen[1]}**. See the fee table above for other categories.` });
    const mn = get(ages, 'Minimum Age'), mx = get(ages, 'Maximum Age');
    if (mn || mx) faqs.push({ q: `What is the age limit?`, a: `${mn ? `Minimum **${mn}**` : ''}${mn && mx ? ', ' : ''}${mx ? `maximum **${mx}**` : ''}${get(ages, 'Age as on') ? ` as on ${get(ages, 'Age as on')}` : ''}. Age relaxation applies as per rules.` });
  } else if (cat === 'admit-card') {
    if (examDate) faqs.push({ q: `When is the ${name} exam?`, a: `The exam is scheduled on **${dmy(examDate)}**.` });
    faqs.push({ q: `How can I download the ${name} admit card?`, a: `Use the Download Admit Card link on this page and log in with your registration number and date of birth.` });
  } else if (cat === 'result') {
    faqs.push({ q: `How can I check the ${name} result?`, a: `Use the Check Result link on this page and enter your roll number / registration details.` });
  } else if (cat === 'answer-key') {
    faqs.push({ q: `How do I calculate my score from the ${name} answer key?`, a: `Match your responses with the official key, add marks for correct answers and subtract the negative marking for wrong ones.` });
  } else {
    faqs.push({ q: `Where can I download the ${name} syllabus PDF?`, a: `Use the official link in the Important Links section on this page.` });
  }
  if (siteHost) faqs.push({ q: `What is the official website?`, a: `The official website is [${siteHost}](https://${siteHost}).` });

  const plain = short.replace(/\*\*|==/g, '');
  return {
    slug: slugify(title.replace(/\s+for\s+[\d,]+\s+posts?/i, '')),
    data: {
      title, category: cat, shortDesc: short, org: org.replace(/\n/g, ' '), vacancy, keyDate, expiryDate,
      publishDate: p.pub, updateDate: p.pub, status: 'published', featured: false, ticker: true,
      tags: tagsOf(title), banner: '', seoTitle: '',
      seoDesc: plain.length > 160 ? plain.slice(0, 157).replace(/\s+\S*$/, '') + '…' : plain,
      ...(cat === 'latest-jobs' && siteHost ? { job: { orgUrl: `https://${siteHost}` } } : {}),
      hinglish: '', blocks, faqs,
    },
  };
}

/* ---------------- list page ---------------- */
// their category lists mix stages (a result shows up under Latest Jobs too) → keep only fitting titles
const FITS: Record<Cat, (x: string) => boolean> = {
  'latest-jobs': (x) => !/result|admit|answer key|exam date|exam city|syllabus|score ?card|merit|counsel|omr/i.test(x),
  'admit-card': (x) => /admit|exam date|exam city|hall ticket|call letter/i.test(x),
  result: (x) => /result|score|merit|marks|cut ?off/i.test(x),
  'answer-key': (x) => /answer key|response sheet|omr/i.test(x),
  syllabus: (x) => /syllabus|pattern/i.test(x),
};
async function listOf(cat: Cat, seen: Set<string>) {
  const out: Item[] = [];
  const dup = new Set<string>();
  const year = +todayIso().slice(0, 4);
  for (const a of await listLinks(`${SRC}/${cat}/`)) {
    const u = a.url.replace(/\/?$/, '/');
    const t = a.text;
    if (!/^https:\/\/rojgarresult\.com\/[a-z0-9-]+\/$/.test(u) || /click here/i.test(t) || t.length < 12 || dup.has(u)) continue;
    if (CATS.some((c) => u.endsWith(`/${c}/`)) || /about-us|contact|privacy|disclaimer|admission/.test(u)) continue;
    dup.add(u);
    const main = t.split('|')[0];
    const years = (main.match(/20\d\d/g) || []).map(Number);
    if (years.length && Math.max(...years) < year) continue; // old exam cycle
    if (FITS[cat](main) && !seen.has(`${cat} ${u}`)) out.push({ cat, url: u, title: t });
  }
  return out.slice(0, QUEUE_PER_LIST);
}

/* ---------------- one run ---------------- */
/** Cron: small step. Manual ("Run now" in admin): same step + publish whatever is waiting. */
export async function runImport(env: ImportEnv, mode: 'cron' | 'manual') {
  if (!env.MEDIA) return { ok: false, error: 'R2 (MEDIA) is not configured' };
  const s = await getImportState(env);
  if (mode === 'cron' && !s.enabled) return { ok: true, skipped: 'off' };
  if (s.lock && Date.now() - s.lock < 4 * 60_000) return { ok: true, skipped: 'already running' };
  s.lock = Date.now();
  await saveState(env, s);

  const seen = new Set(s.seen);
  const origin = (env.SITE_URL || 'https://rojgarresultjob.com').replace(/\/$/, '');
  let added = 0;
  let published = 0;
  const reasons: Record<string, number> = {}; // why checked pages did not become posts
  const why = (r: string) => (reasons[r] = (reasons[r] || 0) + 1);
  try {
    // 1) nothing queued → read the next category list (one request)
    if (!s.queue.length) {
      const cat = CATS[s.catIdx % CATS.length];
      s.catIdx = (s.catIdx + 1) % CATS.length;
      try { s.queue = await listOf(cat, seen); }
      catch (e) { log(s, 'error', `List ${cat}: ${(e as Error).message}`); }
    }

    // 2) build a few posts
    const pendingPaths = new Set(s.pending.map((p) => p.path));
    for (const item of s.queue.splice(0, mode === 'manual' ? PAGES_PER_RUN * 2 : PAGES_PER_RUN)) {
      const key = `${item.cat} ${item.url}`;
      let parsed: Parsed | null;
      try { parsed = await parsePost(item.url); }
      catch (e) {
        s.fails[key] = (s.fails[key] || 0) + 1; // site hiccup → try again later, give up after 3
        if (s.fails[key] < 3) s.queue.push(item); else { seen.add(key); delete s.fails[key]; }
        why('site did not answer (will retry)');
        continue;
      }
      delete s.fails[key];
      seen.add(key); // never fetched again, even if you later delete or rename the post
      const post = parsed ? build(parsed, item.cat, item.title) : 'page layout not recognised';
      if (typeof post === 'string') { why(post); continue; }
      const path = `posts/${item.cat}/${post.slug}.json`;
      if (pendingPaths.has(path)) { why('already waiting'); continue; }
      // already on the site (maybe edited by you) → never touched
      const live = await env.ASSETS.fetch(new Request(`${origin}/${item.cat}/${post.slug}/`));
      if (live.status === 200) { why('already on your site'); continue; }
      s.pending.push({ path, title: post.data.title as string, data: post.data });
      pendingPaths.add(path);
      added++;
      log(s, 'added', post.data.title as string);
    }

    // 3) publish the waiting posts together (one commit = one rebuild)
    const due = !s.lastCommit || Date.now() - Date.parse(s.lastCommit) >= COMMIT_EVERY_H * 3600_000;
    if (s.pending.length && (mode === 'manual' || due || s.pending.length >= COMMIT_AT)) {
      const batch = s.pending;
      const changes: Change[] = batch.map((p) => ({ path: p.path, data: p.data }));
      const titles = batch.slice(0, 3).map((p) => p.title).join(', ');
      try {
        await commitChanges(env, changes, `content: auto-import ${batch.length} new post(s) — ${titles}`);
        published = batch.length;
        s.pending = [];
        s.lastCommit = new Date().toISOString();
        log(s, 'published', `${batch.length} post(s) sent live: ${titles}${batch.length > 3 ? '…' : ''}`);
        // same follow-ups as an admin publish
        await notifyGoogle(env, changes.flatMap((c) => { const u = jobUrl(c.path, origin); return u ? [{ url: u, type: 'URL_UPDATED' as const }] : []; }));
        await queuePush(env, origin, changes).catch(() => 0);
      } catch (e) {
        log(s, 'error', `Publish failed (will retry next run): ${(e as Error).message}`);
      }
    }
  } finally {
    s.seen = [...seen];
    s.lastRun = new Date().toISOString();
    s.lock = undefined;
    await saveState(env, s);
  }
  return { ok: true, added, published, reasons, pending: s.pending.length, queued: s.queue.length };
}
