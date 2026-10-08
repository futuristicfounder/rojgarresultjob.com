// Facts → a post for this site. Only facts are kept (dates, fees, age, vacancy, official links); every
// sentence is written here, source wording / branding / links are dropped.
// Also decides which category a source title belongs to, and whether two titles are the same exam.
import { backupFacts, pair, type Parsed } from './parse';

export type Cat = 'latest-jobs' | 'admit-card' | 'result' | 'answer-key' | 'syllabus';

/** Today in India (the site's audience) as YYYY-MM-DD. */
export const todayIst = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

/* ---------------- titles ---------------- */
// "(Date Extended)", "[Update]", "(Reopen)" … a status, not part of the name (else the same form becomes a 2nd post)
const STATUS_TAG = /\s*[([]\s*((last\s+)?date\s+extended|extended|update[ds]?|re-?\s?open(ed)?|revised|corrected|new|out|live|released|started|reminder|active)\s*[)\]]/gi;
const STATUS_TAIL =/\s*[–—-]+\s*(out|released|start(ed)?|live|link active|declared|new|update[ds]?|available|active|soon|today|last date( (today|extended|tomorrow))?|date extended|re-?open(ed)?|reminder|revised|corrected)\s*$/i;
export const mainTitle = (t: string) => t.split(/\s+\|\s+|\s+\|\|\s+/)[0].trim();

// Not jobs: welfare schemes, scholarships, admissions, private/fair listings, census …
const NOT_JOB = /\byoj[a]?na\b|\byojna\b|\bscheme\b|scholarship|rojgar\s*mela|job\s*fair|private\s*job|janganana|census|ration\s*card|pension|ayushman|e-?shram|kisan|\bloan\b|voter\s*(id|list)|aadha+r|pan\s*card|current\s*affairs/i;
// fine as results/admit cards (NEET, CUET …) but not "Latest Jobs"
const NOT_RECRUIT = /admission|entrance|counsel+ing|\bb\.?\s?ed\b|d\.?\s?el\.?\s?ed|polytechnic|olympiad|certificate/i;

const RULES: [Cat, RegExp][] = [
  ['syllabus', /syllabus|exam\s*pattern/i],
  ['answer-key', /answer\s*key|response\s*sheet/i],
  ['admit-card', /admit\s*card|hall\s*ticket|call\s*letter|exam\s*city|city\s*(slip|intimation|details)|exam\s*date|exam\s*schedule/i],
  ['result', /\bresults?\b|score\s*card|scorecard|merit\s*list|\bmarks\b|cut\s*-?\s*off|final\s*selection|selection\s*list/i],
  ['latest-jobs', /online\s*form|offline\s*form|recruitment|vacanc|apply\s*online|\bbharti\b|apprentice|notification|registration|\bposts?\b/i],
];

// "High Court Jobs 2026 Check Today …", "Bank Jobs in UP" = their round-up pages, not one recruitment
const ROUNDUP = /\bjobs\b/i;

/**
 * SEO-heavy source titles → the plain item name, e.g.
 *   "SSC CHSL 10+2 Recruitment 2026 Out – Apply Online 2536 Posts" → "SSC CHSL 10+2 Recruitment 2026 for 2536 Posts"
 *   "CGSSB Assistant Teacher Admit Card 2026 [Out] Exam Date, Hall Ticket Download" → "CGSSB Assistant Teacher Admit Card 2026 Exam Date"
 *   "Kendrapara UCB Recruitment 2026 - Apply Online for 14 Manager and Assistant Manager Posts" → "… Recruitment 2026 for 14 Posts"
 */
// never category words (admit / card / result / key / date / syllabus …): those decide the category
const JUNK = new Set('out download check now link links direct schedule detail details merit list pdf apply online offline notification released today new here soon live eligibility process salary full info started start exam and with at'.split(' '));
export function tidyTitle(raw: string) {
  let t = raw.replace(/\[\s*(\d[\d,]*)\+?\s*posts?\s*\]/i, ' for $1 Posts').replace(/\[[^\]]*\]|\((out|new|live|active|released)\)/gi, ' ').replace(/\s+/g, ' ').trim();
  // cut the SEO tail at the first " – " / ": " / ", " … that comes AFTER the year, so names with commas
  // ("Group A, B & C Answer Key 2026 – Out", "Stenographer C, D Answer Key 2026") stay whole
  let cut = -1;
  for (const m of t.matchAll(/\s+[–—-]\s+|\s*[:|,]\s+|\s+@\s*/g)) {
    if (m.index! > 10 && /\b20\d\d\b/.test(t.slice(0, m.index))) { cut = m.index!; break; }
  }
  if (cut < 0) { const m = t.match(/\s+[–—-]\s+|\s*\|\s+/); if (m && m.index! > 10) cut = m.index!; }
  const head = cut > 10 ? t.slice(0, cut) : t;
  const tail = cut > 10 ? t.slice(cut) : '';
  t = head;
  const NOISE = /\s+(out|now|check|download|apply|online|offline|link|direct|today|new|released|notification|here|soon|live)$/i;
  for (let i = 0; i < 6 && NOISE.test(t); i++) t = t.replace(NOISE, '').trim();
  // "… Result 2026 Download Merit List PDF" → "… Result 2026": words after the last year that only add SEO noise
  const y = t.match(/^(.*\b20\d\d\b)(.*)$/);
  if (y && y[2].trim()) {
    const posts = (y[2].match(/\bfor\s+[\d,]+\s+posts?\b/i) || [''])[0];
    const words = y[2].replace(posts, ' ').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    if (words.every((w) => JUNK.has(w))) t = `${y[1]}${posts ? ' ' + posts : ''}`;
  }
  const n = (tail.match(/(\d[\d,]*)\+?\s+(?:[a-z.&,]+\s+){0,10}?(?:posts?|vacanc\w*)\b/i) || [])[1];
  if (n && !/\bfor\s+[\d,]+\s+posts?/i.test(t)) t += ` for ${n} Posts`;
  // a cut right after "…/2026" must not eat the closing bracket: "(CEN 03/2026)" stays whole
  t = t.replace(/\s*\($/, '');
  if ((t.match(/\(/g) || []).length > (t.match(/\)/g) || []).length) t += ')';
  return t;
}

/** Category of a source title, or null when it is not something this site publishes. */
export function classify(title: string): Cat | null {
  const t = mainTitle(title);
  if (t.length < 12 || NOT_JOB.test(t)) return null;
  for (const [cat, re] of RULES) {
    if (!re.test(t)) continue;
    if (cat === 'latest-jobs' && (NOT_RECRUIT.test(t) || ROUNDUP.test(t))) return null;
    return cat;
  }
  return null;
}

const TITLE_WORD: Record<Cat, string> = { 'latest-jobs': 'Online Form', 'admit-card': 'Admit Card', result: 'Result', 'answer-key': 'Answer Key', syllabus: 'Syllabus' };
const HAS: Record<Cat, RegExp> = { 'latest-jobs': /form|recruitment|vacanc|apply|bharti/i, 'admit-card': /admit|city|hall|exam date|schedule/i, result: /result|score|merit|marks/i, 'answer-key': /answer key|response/i, syllabus: /syllabus|pattern/i };
export function cleanTitle(t: string, cat: Cat) {
  let s = clean(mainTitle(t)).replace(STATUS_TAG, ' ').replace(/\s{2,}/g, ' ').trim();
  for (let i = 0; i < 3 && STATUS_TAIL.test(s); i++) s = s.replace(STATUS_TAIL, '').trim();
  s = s.replace(/\s+(released|out)$/i, '').replace(/\(\s*([\d,]+)\s*posts?\s*\)/i, 'for $1 Posts').replace(/\s{2,}/g, ' ').trim();
  if (!HAS[cat].test(s)) s = /\b20\d\d\b/.test(s) ? s.replace(/\s*\b(20\d\d)\b/, ` ${TITLE_WORD[cat]} $1`) : `${s} ${TITLE_WORD[cat]}`;
  return s;
}
// ≤70 chars, cut at a whole word (no "...hall-ticke" endings)
export const slugify = (s: string) => {
  const full = s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (full.length <= 70) return full;
  const cut = full.slice(0, 71).replace(/-[^-]*$/, '');
  return (cut.length >= 30 ? cut : full.slice(0, 70)).replace(/-+$/, '');
};
export const slugOf = (title: string) => slugify(title.replace(/\s+for\s+[\d,]+\s+posts?/i, ''));

/* ---------------- same exam? (so three sources never make three posts) ---------------- */
const ROMAN: Record<string, string> = { i: '1', ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10', xi: '11', xii: '12', xiii: '13', xiv: '14', xv: '15', xvi: '16', xvii: '17', xviii: '18', xix: '19', xx: '20' };
// one stage, spelled differently by different sites: "Pre" = "Prelims" = "Preliminary", "Main" = "Mains"
// short forms too: "Jr" = "Junior", "Gr" = "Grade", "Asst" = "Assistant"
const SAME_WORD: Record<string, string> = { prelims: 'pre', preliminary: 'pre', main: 'mains', jr: 'junior', sr: 'senior', gr: 'grade', asst: 'assistant' };
const FILLER = new Set('online form forms apply recruitment notification notice out released download check link active declared available for the of and in to on post posts various vacancy vacancies new latest update updated level details railway cen advt no exam india'.split(' '));
// words that make it a DIFFERENT update of the same exam (Tier 1 vs Tier 2, Final vs Pre, Exam City vs Admit Card …)
// joining words a short form skips: "Institute of Banking Personnel Selection" = IBPS
const CONNECT = new Set('of and the for in to on at by'.split(' '));
const STAGE = new Set('final mains main pre prelims preliminary tier phase typing skill pet pst pmt dv dme medical interview revised re cbt stage part paper round waiting second third provisional city admit date schedule supplementary compartment improvement 1 2 3 4 5'.split(' '));
// stage words that say WHICH round (not what kind of update) …
const LEVEL = new Set('final mains main pre prelims preliminary tier phase typing skill pet pst pmt dv dme medical interview cbt stage part paper round waiting second third supplementary compartment improvement 1 2 3 4 5'.split(' '));
// … and the ones a title without any round means: "IBPS Clerk Admit Card" = the Pre / Tier 1 / CBT 1 one
const FIRST = new Set('pre prelims preliminary tier phase cbt stage paper 1'.split(' '));
// one title is compared with hundreds of others → its words are worked out once (Worker CPU limit)
// adv = advertisement numbers ("04/2026"): when both titles give one, they must share it
type Tok = { set: Set<string>; list: string[]; runs: Map<string, [number, number]>; adv: string[]; count: number };
const TOK = new Map<string, Tok>();
const ACRO = /^[a-z]{2,6}$/;
/** initials of every 2–6 word run → where it is ("junior court assistant" → jca) */
function runsOf(list: string[]) {
  const runs = new Map<string, [number, number]>();
  for (let i = 0; i < list.length; i++) {
    let ini = '';
    for (let n = 1; n <= 6 && i + n <= list.length; n++) {
      if (!/^[a-z]/.test(list[i + n - 1])) break;
      ini += list[i + n - 1][0];
      if (n >= 2 && !runs.has(ini)) runs.set(ini, [i, n]);
    }
  }
  // "Exam" is a filler word, so "ESE" / "CSE" carry an E the title words lack:
  // "Engineering Services" also answers to "ese" (only runs of 2+ words, so 3+ letters)
  // (never a stage word like "pre" / "dme": those keep their own meaning)
  for (const [ini, r] of [...runs]) if (ini.length < 6 && !runs.has(ini + 'e') && !STAGE.has(ini + 'e')) runs.set(ini + 'e', r);
  return runs;
}
function tokens(title: string): Tok {
  const hit = TOK.get(title);
  if (hit) return hit;
  if (TOK.size > 3000) TOK.clear();
  const low = mainTitle(title).toLowerCase();
  const count = +((low.match(/\b(\d[\d,]*)\s*(?:posts?|vacanc(?:y|ies)|seats?)\b/) || [])[1] || '').replace(/,/g, '');
  const adv = [...low.matchAll(/(?<![\d/])\b(\d{1,3})\s*\/\s*(20\d\d)\b/g)].map((m) => `${+m[1]}/${m[2]}`);
  const t = low
    .replace(/\b\d[\d,]*\s*(?:posts?|vacanc(?:y|ies)|seats?)\b/g, ' ') // "for 2008 Posts" / "1,270 Posts": a count, never a year or round
    .replace(/(?<![\d/])\b\d{1,3}\s*\/\s*20\d\d\b/g, ' ') // advt. no. "CEN 01/2025" — one site writes it, another not
    .replace(/\b10\s*\+\s*2\b/g, ' ') // "SSC CHSL 10+2" = "SSC CHSL" (a qualification, not a round number)
    .replace(/\b(20\d\d)\s*[-–]\s*\d{2}\b/g, '$1') // session "2027-28" = 2027
    .replace(/\bre-?\s?open(ed)?\b/g, ' ') // a re-opened form is the same post
    .replace(/\b(\d{1,2})\.0\b/g, '$1'); // "TRE 4.0" = "TRE 4"
  let list: string[] = [];
  // every name word, fillers too ("Railway Recruitment Board" = RRB, "Combined Graduate Level" = CGL);
  // at[k] = where raw word k sits in list (-1 = a filler, not in list)
  const raw: string[] = [], at: number[] = [];
  for (let w of t.replace(/[^a-z0-9]+/g, ' ').split(' ')) {
    if (!w) continue;
    w = ROMAN[w] ?? SAME_WORD[w] ?? w.replace(/^(\d+)(st|nd|rd|th)$/, '$1');
    // plural = singular: "Apprentices" = "Apprentice", "Officers" = "Officer" (short words / acronyms left alone)
    if (w.length >= 7 && /[^aeiou]ies$/.test(w)) w = w.slice(0, -3) + 'y'; // "Categories" = "Category", "Deputies" = "Deputy"
    else if (w.length >= 6 && /[a-z]s$/.test(w) && !/(ss|us|is)$/.test(w)) w = w.slice(0, -1);
    if (/^\d{3,}$/.test(w) && !/^20\d\d$/.test(w)) continue; // post counts differ between sites
    if (CONNECT.has(w)) continue;
    raw.push(w);
    at.push(FILLER.has(w) ? -1 : list.push(w) - 1);
  }
  // "Junior Engineer JE" / "Junior Court Assistant (JCA)": the long name and its short form are one word
  const runs = runsOf(list);
  const drop = new Set<number>();
  let rawRuns: Map<string, [number, number]> | undefined;
  for (const w of new Set(list)) {
    if (!ACRO.test(w)) continue;
    const r = runs.get(w);
    if (r && !list.slice(r[0], r[0] + r[1]).includes(w)) for (let k = r[0]; k < r[0] + r[1]; k++) drop.add(k);
    else if (!r) {
      rawRuns ??= runsOf(raw);
      // the long name holds a filler word: drop its real words (at least 2 letters of the short form)
      const q = rawRuns.get(w);
      if (!q || raw.slice(q[0], q[0] + q[1]).includes(w)) continue;
      const ks = at.slice(q[0], q[0] + q[1]).filter((k) => k >= 0);
      if (ks.length >= 2) for (const k of ks) drop.add(k);
    }
  }
  // "Exam City / Admit Card" is the admit card post
  if (list.includes('city') && list.includes('admit')) drop.add(list.indexOf('city'));
  if (drop.size) list = list.filter((_, k) => !drop.has(k));
  const out: Tok = { set: new Set(list), list, runs: drop.size ? runsOf(list) : runs, adv, count };
  TOK.set(title, out);
  return out;
}
/** x's words, with long names written as a short form the other title uses ("Junior Engineer" → "je"). */
function foldTo(x: Tok, y: Tok) {
  let used: Set<number> | null = null;
  const add: string[] = [];
  for (const a of y.set) {
    if (x.set.has(a) || !ACRO.test(a)) continue;
    const r = x.runs.get(a);
    if (!r) continue;
    const run = x.list.slice(r[0], r[0] + r[1]);
    used ??= new Set();
    // the other title already spells most of the long name out → not its short form
    // ("Supreme Court Junior Court Assistant" still folds to JCA: only 1 of 3 words is elsewhere;
    //  "UPESSC Principal" is not "UP": half of it is in the other title)
    if (run.filter((w) => y.set.has(w)).length * 2 >= run.length || run.some((_, k) => used!.has(r[0] + k))) continue;
    for (let k = 0; k < r[1]; k++) used.add(r[0] + k);
    add.push(a);
  }
  return used ? new Set([...x.list.filter((_, k) => !used!.has(k)), ...add]) : x.set;
}
/** a and b differ by one added, removed or changed letter */
function oneEdit(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1 || b.length < 6) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}
/** True when two titles (same category) are the same item, written differently by different sites. */
export function sameItem(a: string, b: string) {
  const ta = tokens(a), tb = tokens(b);
  let x = foldTo(ta, tb), y = foldTo(tb, ta);
  // both give an advertisement number: different numbers = different notices; the same number = strong match
  const advBoth = ta.adv.length > 0 && tb.adv.length > 0;
  const advSame = advBoth && ta.adv.some((a) => tb.adv.includes(a));
  if (advBoth && !advSame) return false;
  // both give a post count: sites round a little (32388 vs 33,320), a different notice differs a lot (16 vs 37)
  if (ta.count && tb.count && Math.abs(ta.count - tb.count) > 0.1 * Math.max(ta.count, tb.count)) return false;
  if (!advSame && (x.size < 2 || y.size < 2)) return false;
  // board short/long name as first word: "CG" vs "CGSSB", "MP" vs "MPESB" → same board
  const fx = x.values().next().value!, fy = y.values().next().value!;
  if (fx !== fy && /^[a-z]{2,8}$/.test(fx + fy) && (fx.startsWith(fy) || fy.startsWith(fx))) {
    x = new Set([...x].map((w) => (w === fx ? fy : w)));
  }
  // "Admit Card 2026 Exam Date" is the admit card post (the date is part of it)
  const fold = (s: Set<string>) => (s.has('admit') && (s.has('date') || s.has('schedule')) ? new Set([...s].filter((w) => w !== 'date' && w !== 'schedule')) : s);
  x = fold(x); y = fold(y);
  // one letter spelled differently: "Karmchari" = "Karamchari", "Kerala" = "Kerela" (long words only)
  for (const w of x) {
    if (y.has(w) || w.length < 6 || !/^[a-z]+$/.test(w)) continue;
    for (const v of y) if (!x.has(v) && v[0] === w[0] && oneEdit(w, v)) { y = new Set([...y].map((q) => (q === v ? w : q))); break; }
  }
  let common = 0;
  for (const w of x) if (y.has(w)) common++;
  let contained = common === Math.min(x.size, y.size); // one title holds every word of the other
  // … but "UPCAR 2026" (one name + year) is not inside "UP Ayodhya ECCE Educator 2026": the small side needs 2 real words
  if (contained && x.size !== y.size && [...(x.size < y.size ? x : y)].filter((w) => !/^20\d\d$/.test(w)).length < 2) contained = false;
  // same advt no. + a shared name word: "DSSSB 04/2026 …" = "Delhi DSSSB … Advt. No. 04/2026"
  if (advSame && [...x].some((w) => y.has(w) && !/^20\d\d$/.test(w))) contained = true;
  if (!contained && common / (x.size + y.size - common) < 0.7) return false; // most pairs end here (cheap)
  const onlyX = [...x].filter((w) => !y.has(w)), onlyY = [...y].filter((w) => !x.has(w));
  // each names a different exam / board: "UPSC CDS II" vs "UPSC NDA II"
  const code = (w: string) => /^[a-z]{2,5}$/.test(w) && !STAGE.has(w);
  if (!contained && onlyX.some(code) && onlyY.some(code)) return false;
  // different class / round number: "10th" vs "12th", "Tier 1" vs "Tier 2" (no number on one side = fine)
  const nums = (s: Set<string>) => [...s].filter((w) => /^\d{1,2}$/.test(w)).sort().join();
  const nx = nums(x), ny = nums(y);
  if (nx && ny && nx !== ny) return false;
  // a title with no round at all is the first round
  const noLevel = (s: Set<string>) => ![...s].some((w) => LEVEL.has(w));
  const firstOnly = (ws: string[]) => ws.filter((w) => STAGE.has(w)).every((w) => FIRST.has(w));
  const stageX = onlyX.filter((w) => STAGE.has(w)), stageY = onlyY.filter((w) => STAGE.has(w));
  if (stageX.length && !(firstOnly(stageX) && noLevel(y))) return false;
  if (stageY.length && !(firstOnly(stageY) && noLevel(x))) return false;
  const yearsX = [...x].filter((w) => /^20\d\d$/.test(w)), yearsY = [...y].filter((w) => /^20\d\d$/.test(w));
  if (yearsX.length && yearsY.length && !yearsX.some((w) => yearsY.includes(w))) return false; // different exam cycle
  return true;
}

/* ---------------- facts → our blocks ---------------- */
export const clean = (s: string) =>
  (s || '')
    .replace(/ /g, ' ')
    .replace(/\bRs\.?\s*(?=\d)/gi, '₹')
    .replace(/₹\s+/g, '₹')
    .replace(/(kindly\s+)?read\s+(the\s+)?(full\s+)?notification(\s+before\s+apply)?\.?|more details read the notification\.?/gi, 'As per notification')
    .replace(/^[^\n]{0,120}(is|are) (available|given|mentioned) in the (official )?notification\.?$/gim, 'As per notification')
    .replace(/^(\d[\d,]*)\s*posts?\.?$/i, '$1 Posts')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .replace(/\.$/, '')
    .trim();
// anything that names a source site, or is a call-to-action of theirs
const BRAND = /rojgar\s*result|rojgarresult|sarkari\s*result|sarkariresult|sarkari\s*exam|sarkariexam|sarkari\s*disha|sarkaridisha|sarkari\s*job\s*find|sarkarijobfind|free\s*job\s*alert|freejobalert|\.com\.cm|click here|watch video|join (our|us)|telegram|whatsapp|youtube|android app/i;
const bad = (s: string) => BRAND.test(s);

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** Every calendar date found in a text → YYYY-MM-DD, earliest first. */
function datesIn(s: string) {
  s = (s || '').toLowerCase();
  const found: number[][] = [];
  for (const m of s.matchAll(/\b(\d{1,2})[\/.-](\d{1,2})[\/.-](20\d\d)/g)) found.push([+m[3], +m[2], +m[1]]);
  // "25 Oct 2026", "21 to 26 October 2026", "27, 28 October 2026" → every day named (\b: never the "26" of a year)
  for (const m of s.matchAll(/\b(\d{1,2})(?:\s*(?:st|nd|rd|th)?\s*(?:-|to|–|&|and|,)\s*(\d{1,2}))?\s*(?:st|nd|rd|th)?\s+([a-z]{3})[a-z]*,?\s*(20\d\d)/g)) {
    const mo = MONTHS.indexOf(m[3]);
    if (mo < 0) continue;
    found.push([+m[4], mo + 1, +m[1]]);
    if (m[2]) found.push([+m[4], mo + 1, +m[2]]);
  }
  // "30 Nov to 2 Dec 2026": the first day borrows the year of the second
  for (const m of s.matchAll(/\b(\d{1,2})\s*(?:st|nd|rd|th)?\s+([a-z]{3})[a-z]*\s*(?:-|to|–)\s*\d{1,2}\s*(?:st|nd|rd|th)?\s+([a-z]{3})[a-z]*,?\s*(20\d\d)/g)) {
    const mo = MONTHS.indexOf(m[2]), mo2 = MONTHS.indexOf(m[3]);
    if (mo >= 0 && mo2 >= 0) found.push([+m[4] - (mo > mo2 ? 1 : 0), mo + 1, +m[1]]);
  }
  return found
    .filter(([, mo, d]) => mo >= 1 && mo <= 12 && d >= 1 && d <= 31)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2])
    .map(([y, mo, d]) => `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
}
/** Last calendar date found in a text → YYYY-MM-DD (or ''). */
export const lastDate = (s: string) => datesIn(s).at(-1) || '';
/** First calendar date found in a text → YYYY-MM-DD (or ''). "16/01/2026 to 25/01/2026" → the 16th. */
export const firstDate = (s: string) => datesIn(s)[0] || '';

const isoDay = (s: string) => (/^\d{4}-\d\d-\d\d/.test(s || '') ? s.slice(0, 10) : '');
const addDays = (iso: string, n: number) => new Date(Date.parse(iso) + n * 86_400_000).toISOString().slice(0, 10);
// rows that say when a recruitment came out (never exam / admit / result / fee / last-date rows)
const LAUNCH_ROW = /begin|start|notif|advt|advertisement|publish|release/i;
const NOT_LAUNCH_ROW = /exam|admit|result|answer|correction|fee|last|clos|end|slot|interview|document|merit|city/i;
/**
 * The day a notice really came out. Lists sort on it, so only TODAY's launches sit on top and the rest
 * follow by launch day. (Source sites edit old posts all the time: their "modified" date made weeks-old
 * notices look new.)
 *  • Job form: the notification / application start date from its Important Dates once that day has come,
 *    or the day the source posted it if that was earlier (notice out first, form opens later).
 *  • Admit card / result / answer key: the day the source first posted it — their date tables list every
 *    stage of the exam, so a "Result" row can be an older round.
 *  • A source post written long ago and edited lately = news added to an old post → the day of that edit.
 * `created` / `modified` = the source's own post dates; never later than today.
 */
export function launchDay(cat: Cat, dates: [string, string][], created: string, modified: string, today = todayIst()) {
  const c = isoDay(created);
  const m = isoDay(modified);
  let day = (c && (!m || c >= addDays(m, -7)) ? c : m) || today;
  if (cat === 'latest-jobs') {
    // a start date more than ~6 months back is a misread or an older cycle's row, not this form's launch
    const floor = addDays(today, -180);
    const official = dates
      .filter(([k]) => LAUNCH_ROW.test(k) && !NOT_LAUNCH_ROW.test(k))
      .map(([, v]) => firstDate(v))
      .filter((d) => d && d >= floor && d <= today)
      .sort()[0];
    if (official && official < day) day = official;
  }
  return day > today ? today : day;
}
const dmy = (iso: string) => (iso ? iso.split('-').reverse().join('/') : '');

type T = Parsed['tables'][number];
type Row = [string, string];
const kv = (t: T) => t.rows.filter((r) => r.length === 2 && r[0] && r[1] && !bad(r[0] + r[1])).map(([k, v]) => [clean(k), clean(v)] as Row).filter(([k, v]) => k && v);
const findT = (p: Parsed, re: RegExp, notRe?: RegExp) => p.tables.find((t) => re.test(t.head) && !(notRe && notRe.test(t.head)) && kv(t).length);

const OVERVIEW: [RegExp, string][] = [
  [/^organi[sz]ation|^department|^board|^recruitment board|^conducting body|^authority/i, 'Organization'],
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
  [/^(?!.*(start|begin|commence)).*fee/i, 'Last Date Pay Exam Fee'],
  [/correction/i, 'Correction Window'],
  [/(last|close).*(apply|registration|online|form|receipt|submission|applications?\b)|(registration|application|apply)\b.*\b(end|closing|close)\b|^last date$|apply online last|online apply last|^(online\s+)?(application|apply|registration|form)( form)?\s+last\b/i, 'Last Date for Apply Online'],
  [/admit/i, 'Admit Card Available'],
  [/city/i, 'Exam City Slip'],
  [/answer key/i, 'Answer Key'],
  [/result/i, 'Result Declared'],
  // walk-in jobs have no online form: the interview day is their last date
  [/walk[\s-]?in|interview/i, 'Interview Date'],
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

const SKIP_LINK = /rojgarresult|sarkari|freejobalert|jobalert|testbook|adda247|youtube|youtu\.be|facebook|instagram|t\.me|telegram|whatsapp|twitter|x\.com|play\.google|apps\.apple|itunes|jobjhalak|generatepress|vdo\.ai|google\.com\/(?!forms)|\.com\.cm/i;
const WANT: Record<Cat, RegExp> = {
  'latest-jobs': /apply|registration|notification|notice|syllabus|official|correction|form|advertisement|advt/i,
  'admit-card': /admit|city|hall|call letter|exam date|schedule|notice|notification|official/i,
  result: /result|score|merit|cut|marks|final|notice|official/i,
  'answer-key': /answer|objection|response|key|notice|official/i,
  syllabus: /syllabus|pattern|notification|previous|paper|official/i,
};
function officialLinks(p: Parsed, cat: Cat) {
  const seen = new Set<string>();
  const out: { label: string; url: string; style: string }[] = [];
  for (const l of p.links) {
    if (!/^https?:\/\//i.test(l.url) || SKIP_LINK.test(l.url) || seen.has(l.url)) continue;
    const label = clean(l.label).replace(/\s*[–-]\s*form kaise bhare/i, '').replace(/\n/g, ' ').replace(/\s*[:：]\s*$/, '').slice(0, 80);
    if (!label || bad(label) || !WANT[cat].test(label) || /video/i.test(label)) continue;
    seen.add(l.url);
    const style = /official website/i.test(label) ? 'secondary' : /notification|notice|pdf|syllabus/i.test(label) || /\.pdf(\?|$)/i.test(l.url) ? 'pdf' : 'primary';
    out.push({ label, url: l.url, style });
  }
  return [...out.filter((l) => l.style !== 'secondary'), ...out.filter((l) => l.style === 'secondary')].slice(0, 8);
}
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const ORG = /board|commission|department|bank|railway|university|council|authority|corporation|ministry|service|police|army|navy|air force|institute|agency|committee|limited|\bltd\b|directorate|court|society|organi[sz]ation|vidyalaya|sangathan|\boffices?\b|nigam|mandal|parishad|aayog|bureau/i;

/**
 * No "Organization" row on the source → the board named at the start of the title
 * ("HPSC FSO Recruitment" → "HPSC", "Gujarat High Court Librarian …" → "Gujarat High Court"). '' when unsure.
 * Entrance / eligibility exams (GATE, AIBE, JAM, TET …) get '' — they are not jobs of one employer.
 */
const ORG_WORD = /^(board|commission|department|bank|railways?|university|council|authority|corporation|ministry|police|army|navy|institute|agency|committee|limited|ltd|directorate|court|society|organi[sz]ation|vidyalaya|sangathan|nigam|mandal|parishad|aayog|bureau|rifles|dockyard)$/i;
export function orgFromTitle(title: string) {
  if (/\b(GATE|AIBE|JAM|CTET|TET|NET|SET|CUET|NEET|JEE|entrance|aptitude test|bar exam|eligibility test)\b/i.test(title)) return '';
  const w = title.split(/\b(?:recruitment|online form|notification|apprentice|vacancy|exam|admit|result|answer key|syllabus)\b|\b\d{4}\b|[–—|:(]/i)[0].trim().split(/\s+/).filter(Boolean);
  if (!w.length) return '';
  if (/^[A-Z][A-Z&]{2,9}$/.test(w[0])) return w[0];
  // up to the FIRST board word or short form: "MP Police ASI and Head Constable" → "MP Police",
  // "Bank of Baroda BOB" → "Bank of Baroda", "Jharkhand SSC JSSC ANM" → "Jharkhand SSC"
  const acro = (x: string) => /^[A-Z]{2,6}$/.test(x);
  for (let i = 0; i < Math.min(w.length, 5); i++) {
    if (ORG_WORD.test(w[i])) {
      if (/^of$/i.test(w[i + 1] || '') && w[i + 2]) return w.slice(0, i + 3).join(' ');
      // a lone "Railway" before its board's short form: "Railway RRB ALP" → "RRB"
      if (i === 0) return w[1] && acro(w[1]) ? w[1] : '';
      return w.slice(0, i + 1).join(' ');
    }
    if (i > 0 && acro(w[i])) return w.slice(0, i + 1).join(' ');
  }
  return '';
}

/**
 * Source "Organization" rows → a plain board name:
 * "Conducted By : IIT Madras" → "IIT Madras", "Exim Bank Recruitment 2026: Post-Wise …" → "Exim Bank",
 * "CHHATTISGARH STAFF SELECTION BOARD (CGSSB)" → "Chhattisgarh Staff Selection Board (CGSSB)",
 * "C-DAC, a Scientific Society of …" → "C-DAC", "Staff Selection Commission SSC" → "… (SSC)".
 */
export function tidyOrg(s: string) {
  let o = (s || '').replace(/\s+/g, ' ').replace(/^(conducted|organi[sz]ed|issued)\s+by\s*:?\s*/i, '').trim();
  const heading = /\s(recruitment|online form|notification|vacancy)\s*(20\d\d|:)/i.test(o);
  o = o.replace(/\s+(recruitment|online form|notification|vacancy)\s*(20\d\d|:).*$/i, '').replace(/\s*:.*$/, '');
  // a page heading ("Delhi High Court SPA & PA Recruitment 2026") still names the posts → keep the board part
  if (heading) o = orgFromTitle(o) || o;
  o = o.replace(/,\s+(an?|under)\s.*$/i, '').replace(/,\s+(ministry of|government of india|govt\.? of india).*$/i, '');
  o = o.replace(/\bPersonal Selection\b/i, 'Personnel Selection');
  // ALL CAPS → Title Case; short forms (CSIR, MPHC) and one-word brackets stay as they are
  if (o === o.toUpperCase() && /[A-Z]{4,} [A-Z]{4,}/.test(o)) {
    const tc = (w: string, first: boolean) =>
      w.replace(/[A-Z][A-Z.]*/g, (p) => {
        const k = p.replace(/\./g, '');
        if (k.length <= 4 && !CAPS_WORD.test(k)) return p;
        return SMALL_WORD.test(k) && !first ? p.toLowerCase() : p[0] + p.slice(1).toLowerCase();
      });
    o = o.replace(/\(([^()]*)\)|[^\s()]+/g, (m, inner: string | undefined, at: number) =>
      inner === undefined ? tc(m, at === 0) : /\s/.test(inner.trim()) ? `(${inner.split(' ').map((w) => tc(w, false)).join(' ')})` : m,
    );
  }
  // "Staff Selection Commission SSC" → "Staff Selection Commission (SSC)" (only after a board word: "Kerala PSC" stays)
  const m = /^(.*\b(?:board|commission|council|force|organi[sz]ation|parishad|bureau|institute|university|bank|corporation|limited|department)) (\S+)$/i.exec(o);
  return (m && /^[A-Z]{2,7}$/.test(m[2]) ? `${m[1]} (${m[2]})` : o).trim();
}
const SMALL_WORD = /^(OF|AND|FOR|THE|IN|AT|ON|TO|BY)$/;
// short words that are plain words, not short forms
const CAPS_WORD = /^(OF|AND|FOR|THE|IN|AT|ON|TO|BY|NEW|HIGH|WEST|EAST|CITY|POST|BANK|LAND|ROAD|GOVT|JOIN|ARMY|AIR|NAVY|OIL|GAS|COAL|FOOD|ZONE|WING|UNIT|CELL|HOME|LAW|SEA|PORT|DOCK|GRID|MINE|RAIL|INDO|GOA|JI|PUNE|AGRA|GAYA|UNA|MAU)$/;

function tagsOf(title: string) {
  const KNOWN = ['ssc', 'rrb', 'railway', 'ibps', 'sbi', 'upsc', 'uppsc', 'upsssc', 'bpsc', 'rpsc', 'mppsc', 'hpsc', 'dsssb', 'ctet', 'army', 'navy', 'air force', 'police', 'bank', 'teacher', 'aiims', 'isro', 'drdo', 'nta', 'cgl', 'chsl', 'mts', 'gd', 'ntpc', 'je', 'po', 'clerk', 'apprentice', 'bihar', 'up', 'rajasthan', 'mp', 'haryana', 'delhi', 'jharkhand', 'uttarakhand', 'cg'];
  const words = ' ' + title.toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' ';
  return KNOWN.filter((k) => words.includes(` ${k} `)).slice(0, 5);
}

/* ---------------- backup reader → the same fact tables ---------------- */
const D_LABEL = /date|start|begin|commence|last|closing|close|deadline|till|exam|admit|result|answer|objection|correction|schedule|upto|re-?\s?open|extend/i;
const F_LABEL = /\b(gen(eral)?|ur|obc|ews|sc|st|female|wom[ae]n|pwd|ph|pwbd|divyang|all\s+(candidates|categor(y|ies))|other\s+states?|reserved|unreserved|fees?)\b/i;
const F_VAL = /₹|\brs\.?\s*\d|\d+\s*\/-|^\s*\d{1,5}(\.\d+)?\s*$|\bnil\b|\bfree\b|exempt|no\s+fee/i;
const A_LABEL = /\bage\b|minimum|maximum|upper|lower/i;
const O_LABEL = /^(organi[sz]ation|department|recruitment board|conducting body|board|post name|name of (the )?posts?|advt|advertisement|total\s+(posts?|vacanc\w*)|no\.?\s*of\s*(posts?|vacanc\w*)|salary|pay scale|official website|application mode|job location)/i;
const GOVISH = /\.(gov|nic|ac|edu|res|org|co)\.in$|\.gov$|\.nic\.in$|^(www\.)?[a-z0-9-]+\.(gov|nic)\.in$/i;
// a sentence that says the last date: "The last date to apply online is 08 October 2026" / "Apply till 25/10/2026"
const LAST_SAY = /\b(last|closing|end(ing)?|final)\s+date\b|\bapply\s+(online\s+)?(till|before|by|upto|up\s+to)\b|\blast\s+day\b/i;
const NOT_APPLY = /fee|payment|correction|admit|exam|result|answer|objection|edit|modif|hard\s*copy|receipt/i;

/** Label/value pairs in plain text lines, whatever the page structure was. */
function linePairs(lines: string[]): Row[] {
  const out: Row[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.length > 220) continue;
    const cells = l.split(/\s+\|\s+/).map((s) => s.trim()).filter(Boolean);
    if (cells.length === 2) { out.push([cells[0].replace(/[:：]\s*$/, ''), cells[1]]); continue; }
    if (cells.length > 2) continue;
    const p = pair(l);
    if (p && p[0].length <= 70) { out.push(p); continue; }
    // label on its own line, value on the next one ("Last Date" / "25/10/2026") — <div> grids
    const nx = lines[i + 1];
    if (nx && l.length <= 60 && /\p{L}{3}/u.test(l) && !lastDate(l) && !/₹|\d{2,}/.test(l) && nx.length <= 120 && !pair(nx)
      && (lastDate(nx) || /₹|\brs\.?\s*\d|\d+\s*\/-|\byears?\b|\bnil\b|\bposts?\b|^\d[\d,]*$/i.test(nx))) {
      out.push([l.replace(/[:：]\s*$/, ''), nx]);
      i++;
    }
  }
  return out;
}

/**
 * The page's own reader found too little (their layout changed) → fill the gaps from the backup reader.
 * Only missing parts are added: whatever the normal reader found stays as it was.
 */
export function withFallback(p: Parsed, html: string, cat: Cat): { parsed: Parsed; used: boolean } {
  const b = backupFacts(html);
  // a label is short words, never a question (FAQ lines) or a list number ("6. What is …")
  const pairs = linePairs(b.lines).map(([k, v]) => [clean(k), clean(v)] as Row)
    .filter(([k, v]) => k && v && k.length <= 60 && v.length <= 300 && !/\?|^\d+[.)]\s/.test(k) && !bad(k + v));
  const firstOf = (rows: Row[]) => { const seen = new Set<string>(); return rows.filter(([k]) => (seen.has(k.toLowerCase()) ? false : (seen.add(k.toLowerCase()), true))); };
  const dates = firstOf(pairs.filter(([k, v]) => D_LABEL.test(k) && lastDate(v)));
  const fees = firstOf(pairs.filter(([k, v]) => F_LABEL.test(k) && F_VAL.test(v) && !lastDate(v) && !D_LABEL.test(k) && v.length <= 80));
  const ages = firstOf(pairs.filter(([k, v]) => A_LABEL.test(k) && /\byears?\b|\byrs\b/i.test(v) && !lastDate(k)));
  // (a table's column titles "Post Name | Total Post" are not a fact)
  const ov = firstOf(pairs.filter(([k, v]) => O_LABEL.test(k) && !O_LABEL.test(v) && v.length <= 150));

  const tables = [...p.tables];
  let used = false;
  const add = (head: string, rows: Row[], first = false) => {
    if (!rows.length) return;
    if (first) tables.unshift({ head, rows }); else tables.push({ head, rows });
    used = true;
  };

  // dates: what their page says in words, the JSON-LD job data, then sentences ("last date to apply is …")
  const dateT = findT(p, /important date/i);
  const have = dateT ? relabel(kv(dateT), DATES) : [];
  const hasLast = have.some(([k]) => k === 'Last Date for Apply Online');
  const need = cat === 'latest-jobs' ? !hasLast : cat === 'admit-card' ? !have.some(([k]) => k === 'Exam Date') : !dateT;
  if (need) {
    const extra: Row[] = [...dates];
    const relabeled = relabel(extra, DATES);
    if (cat === 'latest-jobs' && !hasLast && !relabeled.some(([k]) => k === 'Last Date for Apply Online')) {
      const say = b.lines.find((l) => l.length <= 300 && LAST_SAY.test(l) && !NOT_APPLY.test(l) && lastDate(l));
      const d = (say && lastDate(say)) || (/^\d{4}-\d\d-\d\d$/.test(b.ld.lastApply || '') ? b.ld.lastApply! : '');
      if (d) extra.push(['Last Date for Apply Online', dmy(d)]);
    }
    const old = dateT ? dateT.rows.filter((r) => r.length === 2) : [];
    const known = new Set(old.map(([k]) => clean(k).toLowerCase()));
    const rows = [...old, ...extra.filter(([k]) => !known.has(k.toLowerCase()))] as Row[];
    if (rows.length > old.length) {
      if (dateT) tables.splice(tables.indexOf(dateT), 1);
      add('Important Dates', rows, true);
    }
  }
  if (cat === 'latest-jobs') {
    if (!findT(p, /fee/i, /exam fee date/i)) add('Application Fee', fees);
    if (!findT(p, /age limit|age limits/i)) add('Age Limit', ages);
  }
  const hasOv = p.tables.some((t) => (/overview|short detail|summary/i.test(t.head) && kv(t).length) || kv(t).some(([k]) => /organi[sz]ation/i.test(k)));
  if (!hasOv) {
    const rows = [...ov];
    if (b.ld.org && !rows.some(([k]) => /organi[sz]ation/i.test(k))) rows.push(['Organization', clean(b.ld.org)]);
    if (b.ld.vacancy && !rows.some(([k]) => /total|no\.? of/i.test(k))) rows.push(['Total Vacancy', `${b.ld.vacancy} Posts`]);
    add('Overview', rows);
  }

  // links: only when the normal reader found no usable official link
  let links = p.links;
  if (!officialLinks(p, cat).length) {
    let more = [...b.links];
    if (b.ld.site && /^https?:\/\//.test(b.ld.site)) more.push({ label: 'Official Website', url: b.ld.site });
    // still nothing with a clear label → an official (gov / nic / university) address is the official link anyway
    // (the first PDF = notification, the first page = website; never a pile of unnamed links)
    if (!officialLinks({ tables, links: [...p.links, ...more] }, cat).length) {
      const gov = b.links.filter((l) => GOVISH.test(host(l.url)));
      const pdf = gov.find((l) => /\.pdf(\?|$)/i.test(l.url));
      const page = gov.find((l) => !/\.pdf(\?|$)/i.test(l.url));
      more = [...(pdf ? [{ label: 'Official Notification', url: pdf.url }] : []), ...(page ? [{ label: 'Official Website', url: `https://${host(page.url)}/` }] : [])];
    }
    links = [...p.links, ...more];
    used ||= more.length > 0;
  }
  return { parsed: { tables, links }, used };
}

/** Returns the post, or a string = why it was skipped. */
export function buildPost(p: Parsed, cat: Cat, sourceTitle: string, sourceDate: string, sourceCreated = ''): { slug: string; data: Record<string, unknown> } | string {
  const TODAY = todayIst();
  const title = cleanTitle(sourceTitle, cat);
  const ovT = p.tables.find((t) => /overview|short detail|summary/i.test(t.head) && kv(t).length) || p.tables.find((t) => kv(t).some(([k]) => /organi[sz]ation/i.test(k)));
  const ov = ovT ? relabel(kv(ovT).filter(([k]) => !/^last date/i.test(k)), OVERVIEW, false) : [];
  const get = (rows: Row[], l: string) => (rows.find(([k]) => k === l) || [])[1] || '';
  const dateT = findT(p, /important date/i);
  const dates = dateT ? relabel(kv(dateT), DATES) : [];
  const feeT = findT(p, /fee/i, /exam fee date/i);
  const fees = feeT ? kv(feeT).filter(([k]) => !/payment mode|pay the|through/i.test(k)) : [];
  const ageT = findT(p, /age limit|age limits/i);
  const ages = ageT ? relabel(kv(ageT), AGE) : [];
  const asOn = ageT?.head.match(/as\s+on\s*:?\s*([0-9][^|]{5,30}?\d{4})/i)?.[1];
  if (asOn && !ages.some(([k]) => k === 'Age as on')) ages.unshift(['Age as on', asOn.trim()]);
  const org = tidyOrg(clean(get(ov, 'Organization') || p.tables.map((t) => t.head).find((h) => h.length < 90 && ORG.test(h) && !bad(h) && !/date|fee|age|vacanc|link|how to|eligib|overview|summary|notification|result|admit|answer key|syllabus|mode of selection|selection process|faculty|:|\b20\d\d\b/i.test(h)) || '').replace(/\n/g, ' ')) || orgFromTitle(title);
  const links = officialLinks(p, cat);
  const site = get(ov, 'Official Website') || links.find((l) => /official website/i.test(l.label))?.url || '';
  const siteHost = host(site.startsWith('http') ? site : 'https://' + site);
  let vacancy = get(ov, 'Total Vacancy').replace(/\bpost\b/i, 'Posts');
  // "NA" / "Notify Soon" is no count; "844 across all centres combined (see …)" → "844 Posts"
  if (!/\d/.test(vacancy)) vacancy = '';
  else if (vacancy.length > 30) vacancy = `${vacancy.match(/\d[\d,]*/)![0]} Posts`;
  if (!vacancy) { const m = title.match(/(\d[\d,]*)\s*posts?/i); if (m) vacancy = `${m[1]} Posts`; }
  if (!links.length && siteHost && !SKIP_LINK.test(siteHost) && cat !== 'latest-jobs') links.push({ label: 'Official Website', url: `https://${siteHost}`, style: 'secondary' });
  if (!links.length) return 'no official link';

  const ovLast = ovT ? (kv(ovT).find(([k]) => /^last date/i.test(k)) || [])[1] || '' : '';
  // re-opened / extended forms: the newest of those dates counts
  const reopen = dates.filter(([k]) => /re-?\s?open|extend/i.test(k)).map(([, v]) => lastDate(v)).filter(Boolean);
  // a date over a year away is a misread (a year typo on their page, a phone number …), not a deadline
  const far = new Date(Date.parse(TODAY) + 400 * 86_400_000).toISOString().slice(0, 10);
  const sane = (d: string) => (d && d <= far ? d : '');
  const walkIn = cat === 'latest-jobs' && !get(dates, 'Last Date for Apply Online') && !ovLast && !reopen.length && !!lastDate(get(dates, 'Interview Date'));
  const lastApply = sane([lastDate(get(dates, 'Last Date for Apply Online') || ovLast || (walkIn ? get(dates, 'Interview Date') : '')), ...reopen].sort().at(-1) || '');
  // exam held over many days ("30/11/2026 to 31/12/2026"): lists show the first day while it is ahead,
  // the page stays up till the last day, and the text shows the whole range
  const examRow = get(dates, 'Exam Date');
  const examEnd = sane(lastDate(examRow));
  const examStart = sane(firstDate(examRow)) || examEnd;
  const examDate = examStart >= TODAY ? examStart : examEnd;
  const examText = examStart && examStart !== examEnd ? `${dmy(examStart)} to ${dmy(examEnd)}` : dmy(examEnd);
  // "Admit Card Available: Notified Later" = only the exam date is out
  const admitRow = (dates.find(([k]) => /admit|hall ticket|call letter/i.test(k)) || [])[1] || '';
  const admitLater = /later|soon|shortly|notif|await|update|will be|coming|tba|tbd/i.test(admitRow) && !datesIn(admitRow).some((d) => d <= TODAY);
  const blocks: Record<string, unknown>[] = [];
  const orgB = org ? `**${org}**` : 'The board';
  const name = title.replace(/\s+(online form|offline form|admit card|exam city|exam date|result|answer key|syllabus|recruitment).*$/i, '').trim() || title;

  let keyDate = '';
  let expiryDate = '';
  let short = '';
  if (cat === 'latest-jobs') {
    if (!lastApply) return 'no last date';
    if (lastApply < TODAY) return 'form closed';
    keyDate = expiryDate = lastApply;
    // "Kerala PSC has invited online applications for Kerala PSC" → no repeat;
    // "JSAC (JSAC) … for JSAC" → the post names from the overview instead
    const lo = org.toLowerCase(), nl = name.toLowerCase();
    const posts = get(ov, 'Post Name').replace(/\s+/g, ' ').trim();
    const what = org && (lo === nl || lo.startsWith(nl) || lo.includes(`(${nl})`)) ? (posts.length <= 90 ? posts : '') : name;
    short = walkIn
      ? `${orgB} will hold a walk-in interview on ==${dmy(lastApply)}==${what ? ` for **${what}**` : ''}${vacancy ? ` (**${vacancy}**)` : ''}. No online form: eligible candidates go to the venue with their documents. Check eligibility and details below.`
      : `${orgB} has invited online applications${what ? ` for **${what}**` : ''}${vacancy ? ` — **${vacancy}** in total` : ''}. Interested candidates can apply till ==${dmy(lastApply)}==. Check eligibility, fee and age limit below before filling the form.`;
  } else if (cat === 'admit-card') {
    if (examEnd && examEnd < TODAY) return 'exam over';
    keyDate = examDate;
    expiryDate = examEnd;
    short = admitLater
      ? `${orgB} has announced the exam date for **${name}**.${examText ? ` Exam date: ==${examText}==.` : ''} The admit card will be released soon — use the official link below to download it once it is out.`
      : `${orgB} has issued the admit card / exam details for **${name}**.${examText ? ` Exam date: ==${examText}==.` : ''} Download it from the official link below and carry a valid photo ID to the centre.`;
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
    if (siteHost && !SKIP_LINK.test(siteHost)) rows.push(['Official Website', siteHost]);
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
    if (cat === 'latest-jobs' && /vacanc|eligib|post detail/i.test(h) && !/category|wise/i.test(h)) title2 = 'Vacancy Details & Eligibility';
    else if (cat === 'latest-jobs' && /category|wise|state|zone|bank|district/i.test(h)) title2 = 'Category-wise Vacancy';
    else if ((cat === 'result' || cat === 'answer-key') && /cut\s*-?\s*off/i.test(h)) title2 = 'Cut-off Marks';
    else if (cat === 'syllabus' && /pattern|scheme/i.test(h)) title2 = 'Exam Pattern';
    else if (cat === 'syllabus' && /syllabus/i.test(h)) title2 = 'Subject-wise Syllabus';
    if (!title2 || blocks.some((b) => b.title === title2)) continue;
    const rows = t.rows.filter((r) => r.some((c) => c)).map((r) => r.map(clean)).slice(0, 60);
    if (rows.length < 2) continue;
    const width = Math.max(...rows.map((r) => r.length));
    if (width < 2 || width > 12) continue;
    const pad = (r: string[]) => [...r, ...Array(width - r.length).fill('')];
    const isNum = (c: string) => /^\d[\d,]*$/.test(c || '');
    // first row = column titles only when it reads like titles (short, no plain numbers)
    const titled = rows[0].every((c) => c.length < 40 && !isNum(c));
    const body = titled ? rows.slice(1) : rows;
    const counts = width === 2 && body.filter((r) => isNum(r[1])).length * 2 >= body.length; // "Post | 8"
    const fixed = title2 !== 'Vacancy Details & Eligibility' ? null
      : width === 3 ? ['#Post Name', '#Total Post', '#Eligibility']
      : width === 2 ? (counts ? ['#Post Name', '#Total Post'] : ['#Post Name', '#Eligibility'])
      : null;
    const head = fixed || pad(rows[0]).map((c) => '#' + c.replace(/^#/, ''));
    blocks.push({ type: 'table', title: title2, rows: [head, ...(fixed || titled ? body : rows.slice(1)).map(pad)] });
  }

  const where = siteHost && !SKIP_LINK.test(siteHost) ? `the official website (${siteHost})` : 'the official website';
  const steps = {
    'latest-jobs': walkIn ? [`Read the full notification and confirm you meet the age and qualification rules.`, `Fill in the application form given in the notification (if any) and attach self-attested copies of your certificates.`, `Reach the interview venue on ${dmy(lastApply)} before the reporting time.`, `Carry original documents, a photo ID and recent passport-size photographs for verification.`] : [`Read the full notification and confirm you meet the age and qualification rules.`, `Open ${where} or use the Apply Online button below.`, `Register with your mobile number and email, then fill in the application form.`, `Upload photo, signature and documents in the required size.`, `Pay the application fee (if any) and submit the form.`, `Download and keep a printout of the final submitted form.`],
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
    faqs.push(walkIn
      ? { q: `When is the ${name} walk-in interview?`, a: `The walk-in interview is on **${dmy(lastApply)}**. There is no online form — reach the venue with your documents.` }
      : { q: `What is the last date to apply for ${name}?`, a: `The last date to apply online is **${dmy(lastApply)}**.` });
    if (vacancy) faqs.push({ q: `How many vacancies are there in ${name}?`, a: `There are **${vacancy}** in total.` });
    const gen = fees.find(([k]) => /gen|ur|obc/i.test(k));
    if (gen) faqs.push({ q: `What is the application fee?`, a: `${gen[0]}: **${gen[1]}**. See the fee table above for other categories.` });
    const mn = get(ages, 'Minimum Age'), mx = get(ages, 'Maximum Age');
    if (mn || mx) faqs.push({ q: `What is the age limit?`, a: `${mn ? `Minimum **${mn}**` : ''}${mn && mx ? ', ' : ''}${mx ? `maximum **${mx}**` : ''}${get(ages, 'Age as on') ? ` as on ${get(ages, 'Age as on')}` : ''}. Age relaxation applies as per rules.` });
  } else if (cat === 'admit-card') {
    if (examDate) faqs.push({ q: `When is the ${name} exam?`, a: examStart !== examEnd ? `The exam is scheduled from **${dmy(examStart)}** to **${dmy(examEnd)}**.` : `The exam is scheduled on **${dmy(examDate)}**.` });
    faqs.push({ q: `How can I download the ${name} admit card?`, a: `Use the Download Admit Card link on this page and log in with your registration number and date of birth.` });
  } else if (cat === 'result') {
    faqs.push({ q: `How can I check the ${name} result?`, a: `Use the Check Result link on this page and enter your roll number / registration details.` });
  } else if (cat === 'answer-key') {
    faqs.push({ q: `How do I calculate my score from the ${name} answer key?`, a: `Match your responses with the official key, add marks for correct answers and subtract the negative marking for wrong ones.` });
  } else {
    faqs.push({ q: `Where can I download the ${name} syllabus PDF?`, a: `Use the official link in the Important Links section on this page.` });
  }
  if (siteHost && !SKIP_LINK.test(siteHost)) faqs.push({ q: `What is the official website?`, a: `The official website is [${siteHost}](https://${siteHost}).` });

  const pub = launchDay(cat, dates, sourceCreated, sourceDate, TODAY);
  const slug = slugOf(title);
  if (slug.length < 8) return 'title too short';
  return {
    slug,
    data: {
      title, category: cat, shortDesc: short, org, vacancy, keyDate, expiryDate,
      publishDate: pub, updateDate: pub, status: 'published', featured: false, ticker: true,
      tags: tagsOf(title), banner: '', seoTitle: '',
      // empty: the page builds its snippet from the facts (seo.ts); a copy of the intro here went stale
      // whenever the intro was edited and then counted as a hand-written description
      seoDesc: '',
      ...(cat === 'latest-jobs' && siteHost && !SKIP_LINK.test(siteHost) ? { job: { orgUrl: `https://${siteHost}` } } : {}),
      hinglish: '', blocks, faqs,
    },
  };
}
