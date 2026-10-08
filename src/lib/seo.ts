// Search-result text for post pages: the <title> and meta description people see on Google.
// Built from the post's own facts (last date, exam date, posts) so the snippet answers the search before the click.
import type { Post } from './posts';
import type { Category } from './categories';
import { fitTitle, plain } from './format';

type Data = Post['data'];
const MAX_TITLE = 62;
const MAX_DESC = 158;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-10-28" → { short: "28 Oct", long: "28 Oct 2026" }; null for empty / free-text dates */
function day(s: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  if (!m) return null;
  const short = `${+m[3]} ${MONTHS[+m[2] - 1]}`;
  return { short, long: `${short} ${m[1]}` };
}

/** Title cleanup: "for 389 Post" → "for 389 Posts", "Result – Declared" → "Result Declared", no "Download PDF" promise */
function clean(t: string) {
  return t
    .replace(/\s+/g, ' ')
    .replace(/\bfor ([\d,]+) Post\b/i, 'for $1 Posts')
    .replace(/\s+[-–]\s+(Declared|Out|Released)\b/i, ' $1')
    .replace(/\s+[-–]?\s*Download PDF\b/i, '')
    .replace(/\s+(?:[-–]\s*)?Check\b.*$/i, (m, i: number) => (i >= 25 ? '' : m)) // "…2026 OUT Check AP Special TET Admit Card"
    .replace(/\bOUT\b/, 'Out')
    .trim();
}

const noPosts = (t: string) => t.replace(/\s+for\s+[\d,]+\s+posts?\b/i, '');

/** Google cuts titles at ~60 chars: use the first variant that fits, most useful first */
function firstFit(list: string[]) {
  return list.find((s) => s.length <= MAX_TITLE) ?? fitTitle(list[list.length - 1]);
}

export function postTitle(d: Data, cat: Category) {
  if (d.seoTitle) return fitTitle(d.seoTitle);
  const t = clean(d.title);
  const short = noPosts(t);
  const k = day(d.keyDate)?.short;
  switch (d.category) {
    case 'latest-jobs':
      return firstFit([...(k ? [`${t} – Last Date ${k}`, `${short} – Last Date ${k}`] : []), `${t} – Apply Online`, t, short]);
    case 'admit-card':
      return firstFit([...(k ? [`${t} – Exam ${k}`, `${short} – Exam ${k}`] : []), `${t} – Download Now`, t, short]);
    case 'answer-key':
      return firstFit([...(k ? [`${t} – Objection till ${k}`, `${short} – Objection till ${k}`] : []), `${t} – Check Now`, t, short]);
    case 'result':
      return firstFit([`${t} – Check Result Now`, `${t} – Direct Link`, t, short]);
    case 'syllabus':
      return firstFit([`${t} & Exam Pattern`, t, short]);
    default:
      return firstFit([`${t} – ${cat.hook}`, t]);
  }
}

/** Cut at a whole word inside Google's ~158-char snippet */
function fitDesc(s: string) {
  if (s.length <= MAX_DESC) return s;
  return s.slice(0, MAX_DESC - 1).replace(/[\s,;:–—-]+\S*$/, '') + '…';
}

export function postDescription(d: Data) {
  // Older imports copied the short intro into seoDesc; only a hand-written one (different text) is kept as-is
  const intro = plain(d.shortDesc).replace(/\s+/g, ' ').trim();
  const own = (d.seoDesc || '').replace(/…$/, '').trim();
  if (own && !intro.startsWith(own.slice(0, 60))) return fitDesc(own);

  const t = noPosts(clean(d.title));
  const k = day(d.keyDate)?.long;
  const posts = /\d/.test(d.vacancy) ? `${d.vacancy}. ` : '';
  switch (d.category) {
    case 'latest-jobs':
      return fitDesc(`${t}: ${posts}${k ? `Apply online till ${k}. ` : 'Apply online now. '}Check eligibility, age limit, fee, selection process & the direct apply link.`);
    case 'admit-card':
      return fitDesc(`${t}: ${k ? `exam on ${k}. ` : ''}Download your hall ticket with the direct official link — exam city, timing & documents to carry.`);
    case 'answer-key':
      return fitDesc(`${t}: download the answer key & response sheet, calculate your score${k ? ` and raise objections till ${k}` : ''} — direct official link.`);
    case 'result':
      return fitDesc(`${t}: check your result with the direct official link — login steps, merit list, cut-off marks and what to do next.`);
    case 'syllabus':
      return fitDesc(`${t}: subject-wise syllabus, exam pattern, marks, time & marking scheme from the official notification, with prep tips.`);
    default:
      return fitDesc(intro);
  }
}
