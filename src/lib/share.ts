// Ready-to-share social posts made from a post's own data (no typing needed).
// Used by the admin "Social Share" screen (copy / open app) and the Telegram auto-poster.
import { CATEGORY_MAP, type CategoryKey } from './categories';
import type { PostData } from './templates';

export type Platform = 'whatsapp' | 'telegram' | 'x' | 'facebook' | 'instagram';
export interface ShareCfg { hashtags?: string; footer?: string; utm?: boolean; telegramAuto?: boolean }

export const PLATFORMS: { key: Platform; label: string; emoji: string }[] = [
  { key: 'whatsapp', label: 'WhatsApp', emoji: '🟢' },
  { key: 'telegram', label: 'Telegram', emoji: '✈️' },
  { key: 'x', label: 'X (Twitter)', emoji: '✖️' },
  { key: 'facebook', label: 'Facebook', emoji: '📘' },
  { key: 'instagram', label: 'Instagram', emoji: '📸' },
];

const clean = (s = '') =>
  s.replace(/\*\*|==|!!|^#/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\s+/g, ' ').trim();
const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).replace(/[\s,;/|–-]+\S*$/, '') + '…' : s);

type Table = Extract<PostData['blocks'][number], { type: 'table' }>;
const tables = (d: PostData) => d.blocks.filter((b): b is Table => b.type === 'table');
const row = (d: PostData, key: RegExp, title?: RegExp) => {
  for (const t of tables(d)) {
    if (title && !title.test(t.title)) continue;
    const r = t.rows.find(([k = '', v = '']) => key.test(k) && clean(v) && !/^(na|n\/a|-|as per (schedule|notification))$/i.test(clean(v)));
    if (r) return clean(r[1]);
  }
  return '';
};

export function niceDate(s: string) {
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/)?.slice(1).reverse().map((x) => x.padStart(2, '0')).join('-');
  if (!iso) return s;
  return new Date(iso + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}
const daysTo = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? Math.round((Date.parse(iso) - Date.parse(new Date().toISOString().slice(0, 10))) / 864e5) : NaN);

/** Facts pulled from the post (empty string = not found → line is skipped). */
export function shareFacts(d: PostData) {
  const org = d.org.trim() || row(d, /organi[sz]ation|board|department/i);
  const vacN = parseInt((d.vacancy || row(d, /total (vacancy|post)/i)).replace(/[^\d]/g, ''));
  // Eligibility: "Qualification" row, else first cell of an Eligibility column
  let elig = row(d, /qualif|eligib|education/i);
  if (!elig) for (const t of tables(d)) {
    const col = (t.rows[0] ?? []).findIndex((c) => /eligib|qualif/i.test(c));
    if (col > 0 && t.rows[1]?.[col]) { elig = clean(t.rows[1][col].split('\n')[0]); break; }
  }
  const fee = (() => {
    const gen = row(d, /gen|ur\b|obc/i, /fee/i);
    const sc = row(d, /sc|st|female|pwd/i, /fee/i);
    return gen ? (sc && sc !== gen ? `${gen} (SC/ST: ${sc})` : gen) : '';
  })();
  return {
    org,
    // "Staff Selection Commission (SSC)" → SSC; a one-word org is its own short name
    orgShort: org.match(/\(([^)]+)\)/)?.[1] || (/^\S+$/.test(org) ? org : ''),
    vacancy: vacN ? `${vacN.toLocaleString('en-IN')} Posts` : '',
    elig: cut(elig, 90),
    salary: cut(row(d, /pay (scale|level|matrix|band)|salary|stipend|remuneration/i), 70),
    fee: cut(fee, 70),
    age: (() => { const a = row(d, /min/i, /age/i).match(/\d+/)?.[0]; const b = row(d, /max|upper/i, /age/i).match(/\d+/)?.[0]; return a && b ? `${a}–${b} Years` : b ? `Max ${b} Years` : ''; })(),
    examDate: row(d, /exam date|date of exam/i),
    date: d.keyDate ? niceDate(d.keyDate) : '',
    days: daysTo(d.keyDate),
  };
}

const DATE_LINE: Record<CategoryKey, [string, string]> = {
  'latest-jobs': ['🗓️', 'Last Date'],
  'admit-card': ['🗓️', 'Exam Date'],
  result: ['🗓️', 'Result Date'],
  'answer-key': ['⏳', 'Objection Till'],
  syllabus: ['🗓️', 'Updated'],
};
const CTA: Record<CategoryKey, string> = {
  'latest-jobs': 'Apply / Full Details',
  'admit-card': 'Download Admit Card',
  result: 'Check Result',
  'answer-key': 'Check Answer Key',
  syllabus: 'Download Syllabus',
};
const OPENER: Record<CategoryKey, string> = {
  'latest-jobs': '📢',
  'admit-card': '🎫',
  result: '🏆',
  'answer-key': '🔑',
  syllabus: '📚',
};
const CAT_TAG: Record<CategoryKey, string> = {
  'latest-jobs': '#SarkariNaukri #GovtJobs',
  'admit-card': '#AdmitCard #SarkariResult',
  result: '#Result #SarkariResult',
  'answer-key': '#AnswerKey #SarkariResult',
  syllabus: '#Syllabus #ExamPattern',
};

export function hashtags(d: PostData, cfg: ShareCfg = {}) {
  const f = shareFacts(d);
  // #SSC / #JSSC: org abbreviation, else the first ALL-CAPS word of the title
  const short = f.orgShort || clean(d.title).match(/\b[A-Z]{2,8}\b/)?.[0] || '';
  const own = short && short.length <= 12 ? `#${short.replace(/[^\w]/g, '')}` : '';
  const tags = [own, CAT_TAG[d.category], cfg.hashtags || '#RojgarResultJob'].join(' ').split(/\s+/).filter((t) => /^#\w+/.test(t));
  return [...new Set(tags)].join(' ');
}

/** Post URL, optionally tagged so analytics shows which channel the visitor came from. */
export function shareUrl(site: string, path: string, platform?: Platform, cfg: ShareCfg = {}) {
  const u = `${site.replace(/\/$/, '')}/${path.replace(/^posts\//, '').replace(/\.json$/, '')}/`;
  return cfg.utm !== false && platform ? `${u}?utm_source=${platform}&utm_medium=social` : u;
}

/**
 * Message text for one platform.
 * whatsapp = *bold*, telegram = plain (bot version uses HTML via `html`), x = short ≤ 280.
 */
export function shareText(d: PostData, url: string, platform: Platform, cfg: ShareCfg = {}, html = false) {
  const f = shareFacts(d);
  const cat = d.category;
  const b = (s: string) => (html ? `<b>${esc(s)}</b>` : platform === 'whatsapp' ? `*${s}*` : s);
  const t = (s: string) => (html ? esc(s) : s);
  const title = clean(d.title);
  const [dIco, dLabel] = DATE_LINE[cat];
  const urgent = cat === 'latest-jobs' || cat === 'answer-key' ? (f.days === 0 ? '🚨 Last day TODAY!' : f.days > 0 && f.days <= 3 ? `⚠️ Only ${f.days} day${f.days > 1 ? 's' : ''} left!` : '') : '';
  const tags = hashtags(d, cfg);

  if (platform === 'x') {
    const tail = `\n\n🔗 ${url}\n${tags.split(' ').slice(0, 3).join(' ')}`;
    const lines = [`${OPENER[cat]} ${title}`, cat === 'latest-jobs' && f.vacancy && `📌 ${f.vacancy}`, f.date && `${dIco} ${dLabel}: ${f.date}`, urgent].filter(Boolean).join('\n');
    return cut(lines, 280 - 23 - tail.length + url.length) + tail; // X counts every link as 23 chars
  }

  const lines = [
    `${OPENER[cat]} ${b(title)}`,
    GAP,
    f.org && `🏢 ${t(cat === 'latest-jobs' ? 'Organisation' : 'Board')}: ${t(f.org)}`,
    cat === 'latest-jobs' && f.vacancy && `📌 Vacancies: ${t(f.vacancy)}`,
    cat === 'latest-jobs' && f.elig && `🎓 Eligibility: ${t(f.elig)}`,
    cat === 'latest-jobs' && f.age && `🎂 Age Limit: ${t(f.age)}`,
    cat === 'latest-jobs' && f.salary && `✅ Salary: ${t(f.salary)}`,
    cat === 'latest-jobs' && f.fee && `💳 Fee: ${t(f.fee)}`,
    cat === 'admit-card' && f.examDate && !d.keyDate && `🗓️ Exam Date: ${t(f.examDate)}`,
    f.date && `${dIco} ${dLabel}: ${b(f.date)}`,
    urgent && b(urgent),
    GAP,
    platform === 'instagram' ? `🔗 ${t(CTA[cat])}: link in bio` : `🔗 ${t(CTA[cat])}:\n${url}`,
    cfg.footer && `\n${t(cfg.footer)}`,
    GAP,
    tags,
  ];
  return lines.filter((l): l is string => !!l && typeof l === 'string').join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

const GAP = '\n'; // blank line (missing facts are falsy and get dropped)
const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);

/** Auto image card made at build time (src/pages/card) */
export const cardUrl = (path: string) => `/card/${path.replace(/^posts\//, '').replace(/\.json$/, '')}.png`;

/** Link that opens the app with the text filled in (null = app has no share link → copy & paste). */
export function openLink(platform: Platform, text: string, url: string) {
  const e = encodeURIComponent;
  switch (platform) {
    case 'whatsapp': return `https://wa.me/?text=${e(text)}`;
    case 'telegram': return `https://t.me/share/url?url=${e(url)}&text=${e(text.replace(url, '').trim())}`;
    case 'x': return `https://x.com/intent/post?text=${e(text)}`;
    case 'facebook': return `https://www.facebook.com/sharer/sharer.php?u=${e(url)}`;
    default: return null;
  }
}

export const catLabel = (c: CategoryKey) => `${CATEGORY_MAP[c]?.emoji ?? ''} ${CATEGORY_MAP[c]?.label ?? c}`;
