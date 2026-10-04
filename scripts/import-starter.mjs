// One-time starter content: reads the newest posts listed on rojgarresult.com and builds
// posts for this site from FACTS ONLY (dates, fees, age, vacancy, official links).
// Their wording, their own links and social links are dropped; text is written fresh here.
//   npm run import            → adds NEW posts only (never overwrites a post already on the site)
//   npm run import -- --dry   → only prints what it would add
//   npm run import -- --why   → also prints why posts were skipped
import { parse } from 'node-html-parser';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const SRC = 'https://rojgarresult.com';
const PER_CAT = 50;
const DRY = process.argv.includes('--dry');
const WHY = process.argv.includes('--why'); // print why a post was skipped
const skip = (...a) => { if (WHY) console.log('  skip:', ...a); return null; };
const OUT = path.resolve('src/content/posts');
const CACHE = path.join(os.tmpdir(), 'rrj-import-cache');
fs.mkdirSync(CACHE, { recursive: true });
const TODAY = new Date().toISOString().slice(0, 10);
const CATS = ['latest-jobs', 'admit-card', 'result', 'answer-key', 'syllabus'];

// ---------- fetch (cached, polite) ----------
async function get(url) {
  const f = path.join(CACHE, url.replace(/[^a-z0-9]+/gi, '_') + '.html');
  if (fs.existsSync(f) && Date.now() - fs.statSync(f).mtimeMs < 6 * 3600e3) return fs.readFileSync(f, 'utf8'); // cache 6 h
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (starter-import)' } });
      if (!r.ok) throw new Error(`${r.status}`);
      const t = await r.text();
      fs.writeFileSync(f, t);
      await new Promise((ok) => setTimeout(ok, 400));
      return t;
    } catch (e) {
      if (i === 2) throw e;
      await new Promise((ok) => setTimeout(ok, 1500));
    }
  }
}

// ---------- text helpers ----------
const clean = (s) =>
  (s || '')
    .replace(/ /g, ' ')
    .replace(/\bRs\.?\s*(?=\d)/gi, '₹')
    .replace(/(kindly\s+)?read\s+(the\s+)?notification\.?|more details read the notification\.?/gi, 'As per notification')
    .replace(/^[^\n]{0,120}(is|are) (available|given|mentioned) in the (official )?notification\.?$/gim, 'As per notification')
    .replace(/^(\d[\d,]*)\s*posts?$/i, '$1 Posts')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
const bad = (s) => /rojgar\s*result|rojgarresult|click here|watch video/i.test(s);
const cellText = (el) => clean(el.innerHTML.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|li|div)>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#8211;/g, '–').replace(/&#8217;/g, '’').replace(/&#8220;|&#8221;|&#8243;/g, '"').replace(/&#038;/g, '&'));
const slugify = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70).replace(/-+$/, '');

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** Last calendar date found in a text → YYYY-MM-DD (or ''). */
function lastDate(s) {
  s = (s || '').toLowerCase();
  const found = [];
  for (const m of s.matchAll(/(\d{1,2})[\/.-](\d{1,2})[\/.-](20\d\d)/g)) found.push([+m[3], +m[2], +m[1]]);
  for (const m of s.matchAll(/(\d{1,2})(?:\s*(?:-|to|–|&|and)\s*(\d{1,2}))?\s*(?:st|nd|rd|th)?\s+([a-z]{3})[a-z]*,?\s*(20\d\d)/g)) {
    const mo = MONTHS.indexOf(m[3]);
    if (mo >= 0) found.push([+m[4], mo + 1, +(m[2] || m[1])]);
  }
  const ok = found.filter(([y, mo, d]) => mo >= 1 && mo <= 12 && d >= 1 && d <= 31);
  if (!ok.length) return '';
  const [y, mo, d] = ok.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]).at(-1);
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
const dmy = (iso) => (iso ? iso.split('-').reverse().join('/') : '');

// ---------- page parsing ----------
function parsePost(html, url) {
  const root = parse(html);
  const body = root.querySelector('.entry-content');
  if (!body) return null;
  const pub = (html.match(/"dateModified":"(\d{4}-\d\d-\d\d)/) || html.match(/"datePublished":"(\d{4}-\d\d-\d\d)/) || [])[1] || TODAY;
  const tables = [];
  const links = [];
  for (const t of body.querySelectorAll('table')) {
    const rows = t.querySelectorAll('tr').map((tr) => tr.querySelectorAll('td,th'));
    if (!rows.length) continue;
    let head = '';
    let start = 0;
    if (rows[0].length === 1) { head = cellText(rows[0][0]); start = 1; }
    const data = rows.slice(start).map((cells) => cells.map(cellText));
    tables.push({ head, rows: data });
    // links: label cell + anchors in the other cells
    for (const cells of rows.slice(start)) {
      if (cells.length < 2) continue;
      const label = cellText(cells[0]);
      for (const a of cells.slice(1).flatMap((c) => c.querySelectorAll('a'))) {
        const href = (a.getAttribute('href') || '').trim();
        if (href) links.push({ label, url: href });
      }
    }
  }
  return { url, pub, tables, links };
}

// ---------- mapping facts → our blocks ----------
const kv = (t) => t.rows.filter((r) => r.length === 2 && r[0] && r[1] && !bad(r[0] + r[1]));
const findT = (p, re, notRe) => p.tables.find((t) => re.test(t.head) && !(notRe && notRe.test(t.head)));

const OVERVIEW = [
  [/^organi[sz]ation|^department|^board/i, 'Organization'],
  [/^post name|^exam name|^name of post/i, 'Post Name'],
  [/advt|advertisement/i, 'Advt. No.'],
  [/total (vacancy|post)/i, 'Total Vacancy'],
  [/salary|pay scale/i, 'Pay Scale'],
  [/application mode|apply mode/i, 'Application Mode'],
  [/location/i, 'Job Location'],
  [/official website/i, 'Official Website'],
];
const DATES = [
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
const AGE = [
  [/as on/i, 'Age as on'],
  [/min/i, 'Minimum Age'],
  [/max/i, 'Maximum Age'],
  [/relax/i, 'Age Relaxation'],
];
function relabel(rows, map, keepOthers = true) {
  const used = new Set();
  const out = [];
  for (const [k, v] of rows) {
    const hit = map.find(([re, lbl]) => re.test(k) && !used.has(lbl));
    if (hit) { used.add(hit[1]); out.push([hit[1], v]); }
    else if (keepOthers) out.push([k.replace(/[:：]\s*$/, ''), v]);
  }
  return out;
}

const SKIP_LINK = /rojgarresult|sarkari|freejobalert|jobalert|testbook|adda247|youtube|youtu\.be|facebook|instagram|t\.me|telegram|whatsapp|twitter|x\.com|play\.google|jobjhalak|generatepress|google\.com\/(?!forms)/i;
function officialLinks(p, cat) {
  const want = {
    'latest-jobs': /apply|registration|notification|notice|syllabus|official|correction|form/i,
    'admit-card': /admit|city|hall|call letter|exam date|notice|notification|official/i,
    result: /result|score|merit|cut|marks|final|notice|official/i,
    'answer-key': /answer|objection|response|key|notice|official/i,
    syllabus: /syllabus|pattern|notification|previous|paper|official/i,
  }[cat];
  const seen = new Set();
  const out = [];
  for (const l of p.links) {
    if (!/^https?:\/\//i.test(l.url) || SKIP_LINK.test(l.url) || seen.has(l.url)) continue;
    let label = clean(l.label).replace(/\s*[–-]\s*form kaise bhare/i, '').replace(/\n/g, ' ');
    if (!label || bad(label) || !want.test(label) || /video/i.test(label)) continue;
    seen.add(l.url);
    const style = /official website/i.test(label) ? 'secondary' : /notification|notice|pdf|syllabus/i.test(label) || /\.pdf(\?|$)/i.test(l.url) ? 'pdf' : 'primary';
    out.push({ label, url: l.url, style });
  }
  // official website last, max 8 buttons
  return [...out.filter((l) => l.style !== 'secondary'), ...out.filter((l) => l.style === 'secondary')].slice(0, 8);
}

function host(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } }

const TITLE_WORD = { 'latest-jobs': 'Online Form', 'admit-card': 'Admit Card', result: 'Result', 'answer-key': 'Answer Key', syllabus: 'Syllabus' };
function cleanTitle(t, cat) {
  let s = clean(t).split(/\s*\|\s*/)[0].replace(/\s*[–-]\s*(out|released|start|started|live|link active)\s*$/i, '').replace(/\s+(released|out)$/i, '').trim();
  const has = { 'latest-jobs': /form|recruitment|vacanc|apply|bharti/i, 'admit-card': /admit|city|hall|exam date/i, result: /result|score|merit|marks/i, 'answer-key': /answer key|response/i, syllabus: /syllabus|pattern/i }[cat];
  if (!has.test(s)) s = s.replace(/\s*(20\d\d)\b/, ` ${TITLE_WORD[cat]} $1`);
  return s;
}

function tagsOf(title) {
  const KNOWN = ['ssc', 'rrb', 'railway', 'ibps', 'sbi', 'upsc', 'uppsc', 'upsssc', 'bpsc', 'rpsc', 'mppsc', 'hpsc', 'dsssb', 'ctet', 'army', 'navy', 'air force', 'police', 'bank', 'teacher', 'aiims', 'isro', 'drdo', 'nta', 'cgl', 'chsl', 'mts', 'gd', 'ntpc', 'je', 'po', 'clerk', 'apprentice', 'bihar', 'up', 'rajasthan', 'mp', 'haryana', 'delhi', 'jharkhand', 'uttarakhand', 'cg'];
  const words = ' ' + title.toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' ';
  return KNOWN.filter((k) => words.includes(` ${k} `)).slice(0, 5);
}

function build(p, cat, listTitle) {
  const title = cleanTitle(listTitle, cat);
  const ovT = p.tables.find((t) => /overview|short detail/i.test(t.head)) || p.tables.find((t) => kv(t).some(([k]) => /organi[sz]ation/i.test(k)));
  const ov = ovT ? relabel(kv(ovT).filter(([k]) => !/^last date/i.test(k)), OVERVIEW, false) : [];
  const get = (rows, l) => (rows.find(([k]) => k === l) || [])[1] || '';
  const dateT = findT(p, /important date/i);
  const dates = dateT ? relabel(kv(dateT), DATES) : [];
  const feeT = findT(p, /fee/i, /exam fee date/i);
  const fees = feeT ? kv(feeT).map(([k, v]) => [k.replace(/[:：]\s*$/, ''), v]) : [];
  const ageT = findT(p, /age limit/i);
  const ages = ageT ? relabel(kv(ageT), AGE) : [];
  const org = get(ov, 'Organization');
  const site = get(ov, 'Official Website') || (officialLinks(p, cat).find((l) => /official website/i.test(l.label)) || {}).url || '';
  const siteHost = host(site.startsWith('http') ? site : 'https://' + site);
  let vacancy = get(ov, 'Total Vacancy').replace(/\bpost\b/i, 'Posts');
  if (!vacancy) { const m = title.match(/(\d[\d,]*)\s*post/i); if (m) vacancy = `${m[1]} Posts`; }
  const links = officialLinks(p, cat);
  if (!links.length && siteHost && cat !== 'latest-jobs') links.push({ label: 'Official Website', url: `https://${siteHost}`, style: 'secondary' });
  if (!links.length) return skip('no official link', title);

  const ovLast = ovT ? (kv(ovT).find(([k]) => /^last date/i.test(k)) || [])[1] || '' : '';
  const lastApply = lastDate(get(dates, 'Last Date for Apply Online') || ovLast);
  const examDate = lastDate(get(dates, 'Exam Date'));
  const blocks = [];
  const orgB = org ? `**${org}**` : 'The board';
  const name = title.replace(/\s+(online form|admit card|result|answer key|syllabus|recruitment).*$/i, '').trim() || title;

  // ---- category-specific blocks + key dates ----
  let keyDate = '';
  let expiryDate = '';
  let short = '';
  if (cat === 'latest-jobs') {
    if (!lastApply || lastApply < TODAY) return skip('form closed / no last date', JSON.stringify(get(dates, 'Last Date for Apply Online')), title); // closed forms are not shown
    keyDate = expiryDate = lastApply;
    short = `${orgB} has invited online applications for **${name}**${vacancy ? ` — **${vacancy}** in total` : ''}. Interested candidates can apply till ==${dmy(lastApply)}==. Check eligibility, fee and age limit below before filling the form.`;
  } else if (cat === 'admit-card') {
    if (examDate && examDate < TODAY) return skip('exam over', examDate, title); // exam already over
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
  if (dates.length) {
    const rows = dates.map(([k, v]) => [k, k === 'Last Date for Apply Online' && cat === 'latest-jobs' ? `!!${v}!!` : v]);
    blocks.push({ type: 'table', title: 'Important Dates', rows });
  }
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

  // ---- FAQs (fresh text from facts) ----
  const faqs = [];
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
      title,
      category: cat,
      shortDesc: short,
      org: org.replace(/\n/g, ' '),
      vacancy,
      keyDate,
      expiryDate,
      publishDate: p.pub,
      updateDate: p.pub,
      status: 'published',
      featured: false,
      ticker: false,
      tags: tagsOf(title),
      banner: '',
      seoTitle: '',
      seoDesc: plain.length > 160 ? plain.slice(0, 157).replace(/\s+\S*$/, '') + '…' : plain,
      ...(cat === 'latest-jobs' && siteHost ? { job: { orgUrl: `https://${siteHost}` } } : {}),
      hinglish: '',
      blocks,
      faqs,
    },
  };
}

// ---------- main ----------
// their category lists mix stages (a result shows up under Latest Jobs too) → keep only fitting titles
const FITS = {
  'latest-jobs': (x) => !/result|admit|answer key|exam date|exam city|syllabus|score ?card|merit|counsel|omr/i.test(x),
  'admit-card': (x) => /admit|exam date|exam city|hall ticket|call letter/i.test(x),
  result: (x) => /result|score|merit|marks|cut ?off/i.test(x),
  'answer-key': (x) => /answer key|response sheet|omr/i.test(x),
  syllabus: (x) => /syllabus|pattern/i.test(x),
};
async function listOf(cat) {
  const html = await get(`${SRC}/${cat}/`);
  const body = parse(html).querySelector('.entry-content') || parse(html);
  const out = [];
  const seen = new Set();
  for (const a of body.querySelectorAll('a')) {
    const u = (a.getAttribute('href') || '').replace(/\/?$/, '/');
    const t = a.text.trim();
    if (!/^https:\/\/rojgarresult\.com\/[a-z0-9-]+\/$/.test(u) || /click here/i.test(t) || t.length < 12 || seen.has(u)) continue;
    if (CATS.some((c) => u.endsWith(`/${c}/`)) || /about-us|contact|privacy|disclaimer|admission/.test(u)) continue;
    seen.add(u);
    const main = t.split('|')[0];
    const years = (main.match(/20\d\d/g) || []).map(Number);
    if (years.length && Math.max(...years) < +TODAY.slice(0, 4)) continue; // old exam cycle
    if (FITS[cat](main)) out.push({ url: u, title: t });
  }
  return out;
}

// source pages already imported, so renamed / deleted posts never come back
const SEEN_FILE = path.resolve('scripts/import-seen.json');
const seen = new Set(fs.existsSync(SEEN_FILE) ? JSON.parse(fs.readFileSync(SEEN_FILE, 'utf8')) : []);
let total = 0;
for (const cat of CATS) {
  const list = await listOf(cat);
  const made = [];
  const slugs = new Set();
  for (const item of list) {
    if (made.length >= PER_CAT) break;
    if (seen.has(`${cat} ${item.url}`)) continue; // imported before (maybe renamed or deleted by you since)
    let html;
    try { html = await get(item.url); } catch (e) { console.warn('  fetch fail', item.url, e.message); continue; }
    const p = parsePost(html, item.url);
    const post = p && build(p, cat, item.title);
    if (!post || slugs.has(post.slug)) continue;
    slugs.add(post.slug);
    post.key = `${cat} ${item.url}`;
    made.push(post);
  }
  // only NEW posts are written: a post already on the site (maybe edited by you) is never touched
  const dir = path.join(OUT, cat);
  const fresh = made.filter((p) => !fs.existsSync(path.join(dir, `${p.slug}.json`)));
  fresh.slice(0, 2).forEach((p) => { p.data.featured = cat === 'latest-jobs'; p.data.ticker = true; });
  if (!DRY) {
    fs.mkdirSync(dir, { recursive: true });
    for (const p of fresh) fs.writeFileSync(path.join(dir, `${p.slug}.json`), JSON.stringify(p.data, null, 2) + '\n');
    for (const p of made) seen.add(p.key);
  }
  total += fresh.length;
  console.log(`${cat.padEnd(12)} ${fresh.length} new${fresh.length ? ': ' + fresh.map((p) => p.data.title).join(' · ') : ''}`);
}
if (!DRY) fs.writeFileSync(SEEN_FILE, JSON.stringify([...seen].sort(), null, 1) + '\n');
console.log(DRY ? `\n${total} new posts found (dry run, nothing written)` : `\nDone: ${total} new posts added.`);
