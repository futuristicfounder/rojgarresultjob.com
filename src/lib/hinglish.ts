// Hinglish (Roman Hindi) copy — the third language option next to English and हिंदी.
// Tone: a friendly bade bhaiya / didi guiding juniors. Slang lives in hooks and tips only;
// facts (dates, fees, eligibility, links) always stay plain and exact.
// UI text is rendered twice (see components/T.astro) and CSS shows the active language.
import type { CategoryKey } from './categories';
import type { PostData } from './templates';

/* ---------------- Category copy ---------------- */
export const CAT_HG: Record<CategoryKey, { dateLabel: string; intro: string }> = {
  'latest-jobs': {
    dateLabel: 'Last date',
    intro:
      'Roz nayi sarkari vacancy aati hai aur jaldi band bhi ho jaati hai. Yahan har form ki poori jaankari hai — kitni post, kaun bhar sakta hai, fees kitni, last date kab — aur seedha apply link. Padho, samjho, daboch lo! 💪',
  },
  'admit-card': {
    dateLabel: 'Exam kab hai',
    intro:
      'Admit card aate hi yahan mil jayega — exam date, download karne ka tareeka aur direct link. Bina admit card exam hall me entry nahi milti boss, toh time pe nikal lo 🎫',
  },
  result: {
    dateLabel: 'Result aaya',
    intro:
      'Result aaya? Naam aaya? Sab yahan check karo — merit list, cut-off aur scorecard, direct official link ke saath. Dil thaam ke click karo 🏆',
  },
  'answer-key': {
    dateLabel: 'Objection kab tak',
    intro:
      'Paper ke baad sabse bada sawaal — kitne number aa rahe hain? Answer key se milao, score nikalo, aur galat answer pe objection time pe daalo 🔑',
  },
  syllabus: {
    dateLabel: 'Update',
    intro:
      'Bina syllabus padhai matlab bina map ke safar. Har bade exam ka syllabus aur exam pattern yahan hai, PDF ke saath. Smart taiyari shuru karo 📚',
  },
};

/* ---------------- Site-wide strings ---------------- */
export const HG = {
  heroEyebrow: '🇮🇳 Fast aur Free Sarkari Result portal',
  heroTitle: 'Ek bhi <span class="grad-text">Sarkari Job</span>, Admit Card ya Result ab miss nahi hoga.',
  tagline:
    'Last date kisi ka wait nahi karti dost! Har nayi vacancy, admit card, result aur answer key — aate hi sabse pehle yahin, direct official link ke saath. Bilkul free 😎',
  breaking: 'Taaza Khabar',
  joinChannel: (label: string) => `${label} pe judo`,
  viewAll: 'Sab dekho',
  seeAll: (label: string) => `Saare ${label} dekho →`,
  boxEmpty: 'Abhi kuch naya nahi aaya, thodi der me aana 🙏',
  closingSoon: 'Jaldi karo! Form band hone wale',
  next10: 'agle 10 din',
  closingEmpty: '🎉 Agle 10 din koi deadline nahi — chill karo',
  savedTitle: 'Meri Saved Jobs',
  savedHint: 'Kisi bhi post pe <b>Save</b> dabao, yahan aa jayegi. Sirf tumhare phone me rehti hai.',
  alertsEyebrow: 'Koi update miss nahi hoga',
  alertsTitle: 'Alerts seedha phone pe 📲',
  alertsText: 'Nayi job, admit card, result — sab Telegram aur WhatsApp pe. Free hai, free hi rahega.',
  latestEyebrow: 'Taaza updates',
  latestTitle: 'Aaj ki nayi posts',
  isNew: 'Naya',
  search: 'Dhundo',
  searchAll: 'Saari posts me dhundo…',
  searchPlaceholder: 'Job, admit card, result dhundo…',
  highlights: 'Aaj ki khaas khabar',
  importantLinks: 'Kaam ke links',
  followUs: 'Humse judo',
  filterPlaceholder: 'Dhundo… (jaise SSC, Railway, UP)',
  sortNew: 'Naye pehle',
  sortDeadline: 'Jaldi band hone wale pehle',
  listEmpty: (label: string) => `Abhi koi active ${label} nahi hai 🙏 Thodi der me check karo.`,
  filterEmpty: '😕 Kuch nahi mila, kuch aur likh ke dekho.',
  footConnect: 'Humse judo',
  footAlerts: 'Free alerts pao',
  footAlertsText: 'Har nayi job, admit card aur result aate hi pane ke liye hamare channel join karo.',
  footAlertsBtn: 'Turant alert pao',
  footDisclaimer: 'Dhyan do: ye sarkari website nahi hai. Apply karne se pehle official notification zaroor check karo.',
  save: 'Save karo',
  share: 'Share karo',
  faq: 'Sawaal-Jawab',
  expired: '⏳ <b>Ye update expire ho gaya.</b> Last date nikal gayi, ye page jaldi hat jayega.',
  nextUpdate: '<b class="text-ink">📲 Agla update sabse pehle chahiye?</b> Free alerts join karo.',
  org: 'Kaun bharti kar raha',
  vacancy: 'Kitni post',
  related: 'Ye bhi dekh lo',
  verify:
    '⚠️ Jaankari official notification se li gayi hai. Apply karne se pehle official website pe ek baar zaroor check karo. Kuch galat dikha? <a href="/contact-us" class="underline">Humein batao</a>.',
  bhaiyaTitle: 'Bhaiya-Didi ki Baat',
};

/* ---------------- "Bhaiya-Didi ki Baat" generator ----------------
   Builds a short friendly note from the post's own data. No AI: phrase pools are picked
   deterministically from the slug, so each post gets its own mix but the build is stable.
   Placeholders: {org} {vac} {date} {fee} {low} {lowWho} {min} {max} {elig} {cut} {exam}
   A line is skipped when any placeholder it uses has no data. */
type Pools = { open: string[]; lines: string[]; close: string[] };

const SHARED_CLOSE = [
  'Dost ko bhi share kar do — kya pata uski naukri isi se lag jaye 🤝',
  'Kal kare so aaj kar, aaj kare so abhi! ⏰',
  'Mehnat karo, baaki sab set ho jayega 💪',
];

const POOLS: Record<CategoryKey, Pools> = {
  'latest-jobs': {
    open: [
      'Oye guru, apply nahi kiye abhi tak? 😮',
      'Bhaukaal vacancy aayi hai dosto! 🔥',
      'Garda uda diya {org} ne! 💥',
      'Chai baad me, pehle ye padh lo ☕',
      'Suno suno, kaam ki khabar hai 👂',
      'Ruko zara, sabar karo… nahi nahi, sabar mat karo — form bhar do! 😄',
      'Yaar, ye wala mauka haath se mat jaane dena 🙏',
    ],
    lines: [
      '**{org}** ne **{vac}** ki vacancy nikali hai — itni seats roz roz nahi aati.',
      'Qualification? Bas **{elig}** — matlab tum bhi eligible ho sakte ho 😉',
      'Age **{min}–{max} saal** ke beech honi chahiye (relaxation alag se milega).',
      'Paisa kitna lagega? Form fees **{fee}** hai, aur **{lowWho}** ke liye sirf **{low}**. Ek pizza se bhi sasta! 🍕',
      'Last date **{date}** hai — aakhri din site ka garda udta hai, isliye pehle hi bhar do.',
    ],
    close: [
      'Jaldi daboch lo, baad me mat bolna bataya nahi! 😄',
      'Hawa tight hone se pehle apply kar lo 😅',
      'Setting-wetting kuch nahi, bas sahi time pe form aur dabake padhai 💪',
      'Form bharo, screenshot lo, aur taiyari me lag jao — bindaas! 😎',
    ],
  },
  'admit-card': {
    open: [
      'Admit card aa gaya re baba! 🎫',
      'Oye, taiyari kaisi chal rahi hai? Pehle admit card nikal lo 😄',
      'Bina admit card entry nahi milegi boss — abhi download karo!',
      'Exam ka bulawa aa gaya dosto! 📩',
    ],
    lines: [
      '**{exam}** ka exam **{date}** ko hai — centre ek din pehle dekh aana, last moment ka kaand mat karna.',
      'Photo wala ID proof saath le jaana, warna waat lag jayegi 😬',
      '2-3 printout nikal lo — ek bag me, ek jeb me 😉',
    ],
    close: [
      'All the best! Phod ke aana 💪',
      'Tension mat lo, jo padha hai wahi aayega 🙌',
      'Neend poori lena, exam me dimaag fresh chahiye 😴➡️💯',
    ],
  },
  result: {
    open: [
      'Result aa gaya dosto! 🏆 Dil thaam ke check karo',
      'Dhak-dhak ho rahi hai? Result out hai 😅',
      'Bhaukaal result aaya hai — naam check karo!',
    ],
    lines: [
      '**{org}** ne **{exam}** ka result jaari kar diya hai.',
      'General ka cut-off **{cut}** gaya hai — apne number se mila lo.',
      'Roll number aur DOB ready rakho, 2 minute ka kaam hai.',
    ],
    close: [
      'Select ho gaye toh party pakki 🎉, nahi hue toh agla form tumhara wait kar raha hai — haar mat maanna 💪',
      'Jo select hue unko badhai, baaki log — picture abhi baaki hai mere dost! 🎬',
    ],
  },
  'answer-key': {
    open: [
      'Answer key out ho gayi! 🔑 Ab score ka hisaab lagao',
      'Paper kaisa gaya tha? Ab answer key se mila lo 😄',
      'Number ginne ka time aa gaya dosto 🧮',
    ],
    lines: [
      '**{exam}** ki answer key **{org}** ne jaari ki hai.',
      'Koi answer galat laga? Objection **{date}** tak hi daal sakte ho — chup mat baithna!',
      'Response sheet nikal ke ek-ek sawaal milao, jaldbaazi mat karna.',
    ],
    close: [
      'Score achha aaya toh mithai pakki 🍬',
      'Ek-ek number keemti hai boss, dhyan se milao 🎯',
    ],
  },
  syllabus: {
    open: [
      'Topper banne ka pehla step — syllabus! 📚',
      'Bina syllabus padhai = bina map ke safar 🗺️',
      'Smart taiyari ka shortcut yahi hai dosto 😎',
    ],
    lines: [
      '**{exam}** ka poora syllabus aur exam pattern neeche hai — PDF bhi download kar lo.',
      'Pehle pattern samjho, phir weak topics pakdo — aadhi jung wahi jeet loge.',
    ],
    close: [
      'Roz thoda-thoda, aur selection pakka 💪',
      'Smart work + hard work = sarkari naukri 😎',
    ],
  },
};

// Small stable hash so each post picks its own phrases
function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
const pick = <T,>(arr: T[], seed: string) => arr[hash(seed) % arr.length];

type Row = string[];
const tables = (d: PostData) => d.blocks.filter((b): b is Extract<typeof b, { type: 'table' }> => b.type === 'table');
const clean = (s: string) => (s || '').replace(/!!|==|\*\*/g, '').replace(/\/-$/, '').trim();
const findTable = (d: PostData, re: RegExp) => tables(d).find((t) => re.test(t.title));
const findRow = (rows: Row[], re: RegExp) => rows.find((r) => re.test(r[0] || ''));

function facts(d: PostData) {
  const f: Record<string, string> = {};
  // Short org name: prefer the abbreviation in brackets, e.g. "Railway Recruitment Board (RRB)" → RRB
  const org = d.org.trim();
  f.org = org.match(/\(([^)]+)\)/)?.[1] || org;
  const n = parseInt(d.vacancy.replace(/\D/g, ''));
  if (n) f.vac = `${n.toLocaleString('en-IN')} posts`;
  if (/^\d{4}-\d{2}-\d{2}$/.test(d.keyDate)) {
    f.date = new Date(d.keyDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  } else if (d.keyDate) f.date = d.keyDate;

  const overview = findTable(d, /overview/i)?.rows || [];
  f.exam = clean(findRow(overview, /exam name|post name/i)?.[1] || '') || d.title.replace(/\b(online form|admit card|result|answer key|syllabus)\b.*$/i, '').trim();

  const fee = findTable(d, /fee/i)?.rows.filter((r) => /₹|rs\.?\s?\d|\d/i.test(r[1] || '') && !/mode/i.test(r[0])) || [];
  if (fee.length) {
    f.fee = clean(fee[0][1]);
    const amt = (s: string) => parseInt(s.replace(/[^\d]/g, '')) || 0;
    const low = fee.slice(1).filter((r) => amt(r[1]) < amt(fee[0][1]));
    if (low.length) {
      f.low = clean(low[0][1]);
      f.lowWho = low.filter((r) => r[1] === low[0][1]).map((r) => r[0].replace(/all category /i, '')).join(' aur ').replace(/female/i, 'ladkiyon');
    }
  }
  const age = findTable(d, /age/i)?.rows || [];
  const yrs = (r?: Row) => r?.[1]?.match(/\d+/)?.[0] || '';
  f.min = yrs(findRow(age, /min/i));
  f.max = yrs(findRow(age, /max/i));

  const vt = tables(d).find((t) => t.rows[0]?.some((c) => /#\s*eligib|#\s*qualif/i.test(c)));
  if (vt) {
    const col = vt.rows[0].findIndex((c) => /eligib|qualif/i.test(c));
    f.elig = clean(vt.rows[1]?.[col] || '');
  } else f.elig = clean(findRow(overview, /eligib|qualif/i)?.[1] || '');

  const cut = findTable(d, /cut-?off/i)?.rows || [];
  f.cut = clean(findRow(cut, /^general|^ur\b/i)?.[1] || '');
  return f;
}

const fill = (tpl: string, f: Record<string, string>) => {
  const keys = [...tpl.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
  if (keys.some((k) => !f[k])) return null;
  return tpl.replace(/\{(\w+)\}/g, (_, k) => f[k]);
};

/** Paragraphs (with **bold** markup for fmt()) for the Bhaiya-Didi box. */
export function bhaiyaLines(d: PostData, seed: string): string[] {
  if (d.hinglish?.trim()) return d.hinglish.split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);
  const p = POOLS[d.category];
  const f = facts(d);
  // Picked opener may need data this post lacks (e.g. {org}); fall back to the first one that fits
  const open = fill(pick(p.open, seed + 'o'), f) || p.open.map((o) => fill(o, f)).find(Boolean) || '';
  const body = p.lines.map((l) => fill(l, f)).filter((l): l is string => !!l);
  const close = pick([...p.close, ...SHARED_CLOSE], seed + 'c');
  return [open, ...body, close].filter(Boolean);
}
