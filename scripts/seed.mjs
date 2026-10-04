// Creates SAMPLE posts (demo data) so the site has content. Delete from admin anytime.
// Run: node scripts/seed.mjs
import fs from 'node:fs';
const base = new Date(new Date().toISOString().slice(0, 10));
const day = (n) => new Date(base.getTime() + n * 864e5).toISOString().slice(0, 10);
const dmy = (s) => s.split('-').reverse().join('/');
const T = (title, rows) => ({ type: 'table', title, rows });
const L = (items) => ({ type: 'links', title: 'Important Links', items });
const RED = (s) => '!!' + s + '!!';

function job(slug, title, org, vac, last, x = {}) {
  const ago = x.ago ?? -2;
  const name = title.replace(/ Online Form.*/, '');
  const site = x.site || 'https://example.gov.in';
  return [slug, {
    title, category: 'latest-jobs', org, vacancy: vac, keyDate: last, expiryDate: last,
    publishDate: day(ago), updateDate: day(ago), status: 'published',
    featured: !!x.featured, ticker: !!x.ticker, tags: x.tags || [], banner: '', seoTitle: '', seoDesc: '',
    shortDesc: `**${org}** has released the notification for **${name}**. A total of **${vac}** vacancies are available. Eligible candidates can apply online till ==${dmy(last)}==.`,
    blocks: [
      T('Overview', [['Organization', org], ['Post Name', x.post || 'Various Posts'], ['Total Vacancy', vac], ['Application Mode', 'Online'], ['Job Location', x.loc || 'All India'], ['Official Website', site]]),
      T('Important Dates', [['Application Begin', dmy(day(ago - 3))], ['Last Date for Apply Online', RED(dmy(last))], ['Last Date Pay Exam Fee', dmy(last)], ['Exam Date', 'As per schedule'], ['Admit Card Available', 'Before exam']]),
      T('Application Fee', [['General / OBC / EWS', '₹500/-'], ['SC / ST / PH', '₹250/-'], ['All Category Female', '₹250/-'], ['Payment Mode', 'Debit Card / Credit Card / UPI / Net Banking']]),
      T('Age Limit', [['Age as on', '01/01/2027'], ['Minimum Age', '18 Years'], ['Maximum Age', x.age || '33 Years'], ['Age Relaxation', 'As per rules']]),
      T('Vacancy Details & Eligibility', [['#Post Name', '#Total Post', '#Eligibility'], [x.post || 'Various Posts', vac, x.edu || '10th / 12th / Graduate from a recognised board or university']]),
      { type: 'steps', title: 'How to Apply', items: ['Read the full notification carefully before applying.', 'Click on **Apply Online** below and complete registration.', 'Fill the form, upload photo & signature, and pay the fee.', 'Take a printout of the final submitted form.'] },
      { type: 'list', title: 'Selection Process', items: ['Written Exam (CBT)', 'Document Verification', 'Medical Examination'] },
      L([{ label: 'Apply Online', url: site, style: 'primary' }, { label: 'Download Notification', url: site, style: 'pdf' }, { label: 'Official Website', url: site, style: 'secondary' }]),
    ],
    faqs: [
      { q: `What is the last date for ${name}?`, a: `The last date to apply online is **${dmy(last)}**.` },
      { q: 'How many vacancies are there?', a: `There are **${vac}** vacancies in total.` },
      { q: 'What is the selection process?', a: 'Written exam (CBT), document verification and medical examination.' },
    ],
  }];
}

function simple(cat, slug, title, org, keyDate, expiry, kind, x = {}) {
  const ago = x.ago ?? -1;
  const linkLabel = { 'admit-card': 'Download Admit Card', result: 'Check Result', 'answer-key': 'Download Answer Key', syllabus: 'Download Syllabus PDF' }[cat];
  const blocks = [
    { type: 'notice', title: kind, body: `${title} is now available. Check full details and the direct link below.` },
    T('Overview', [['Organization', org], ['Exam Name', title.replace(/ (Admit Card|Result|Answer Key|Syllabus).*/, '')], ['Official Website', 'https://example.gov.in']]),
  ];
  if (cat === 'result') blocks.push(T('Cut-off Marks', [['#Category', '#Cut-off'], ['General', '68.42'], ['OBC', '64.10'], ['EWS', '62.75'], ['SC', '55.30'], ['ST', '49.80']]));
  if (cat === 'syllabus')
    blocks.push(
      T('Exam Pattern', [['#Subject', '#Questions', '#Marks', '#Time'], ['General Intelligence & Reasoning', '25', '50', '60 Min'], ['General Awareness', '25', '50', ''], ['Quantitative Aptitude', '25', '50', ''], ['English Comprehension', '25', '50', ''], ['#Total', '100', '200', '60 Min']]),
      { type: 'list', title: 'Subject-wise Syllabus', items: ['**Reasoning** — Analogy, Classification, Coding-Decoding, Series, Blood Relations', '**General Awareness** — History, Geography, Polity, Economy, Current Affairs', '**Quantitative Aptitude** — Percentage, Ratio, Profit & Loss, Algebra, Geometry', '**English** — Reading Comprehension, Error Spotting, Synonyms, Idioms'] },
      { type: 'list', title: 'Marking Scheme', items: ['+2 marks for each correct answer', '−0.50 marks for each wrong answer'] },
    );
  if (cat === 'answer-key') blocks.push(T('Objection Fee', [['Per Question', '₹100/-'], ['Refund', 'Refunded if objection accepted']]));
  blocks.push({ type: 'steps', title: cat === 'syllabus' ? 'How to Download' : 'How to Check', items: ['Visit the official website.', `Click on the **${linkLabel}** link.`, 'Enter your registration number and date of birth.', 'Download and save a copy.'] });
  blocks.push(L([{ label: linkLabel, url: 'https://example.gov.in', style: 'primary' }, { label: 'Official Notice', url: 'https://example.gov.in', style: 'pdf' }, { label: 'Official Website', url: 'https://example.gov.in', style: 'secondary' }]));
  return [slug, {
    title, category: cat, org, vacancy: x.vac || '', keyDate, expiryDate: expiry, publishDate: day(ago), updateDate: day(ago),
    status: 'published', featured: false, ticker: false, tags: x.tags || [], banner: '', seoTitle: '', seoDesc: '',
    shortDesc: `**${org}** — ${title}. Read the details, important dates and the direct link below.`,
    blocks,
    faqs: [{ q: `When was ${title} released?`, a: `It was released on **${dmy(day(ago))}**.` }, { q: 'Where can I check it?', a: 'On the official website. The direct link is given in the Important Links section.' }],
  }];
}

const posts = {
  'latest-jobs': [
    job('rrb-group-d-online-form-2026', 'RRB Group D Online Form 2026 for 32438 Post', 'Railway Recruitment Board (RRB)', '32438 Posts', day(42), { featured: true, ticker: true, tags: ['rrb', 'railway', 'group-d'], post: 'Group D (Level 1)', edu: '10th Pass / ITI', site: 'https://indianrailways.gov.in', ago: 0 }),
    job('ssc-cgl-online-form-2026', 'SSC CGL Online Form 2026 for 14582 Post', 'Staff Selection Commission (SSC)', '14582 Posts', day(5), { featured: true, tags: ['ssc', 'cgl'], post: 'Group B & C Posts', edu: 'Graduate', age: '32 Years', site: 'https://ssc.gov.in', ago: -1 }),
    job('bihar-police-constable-online-form-2026', 'Bihar Police Constable Online Form 2026 for 19838 Post', 'Central Selection Board of Constable (CSBC)', '19838 Posts', day(9), { tags: ['bihar', 'police'], loc: 'Bihar', edu: '12th Pass', age: '25 Years', ago: -3 }),
    job('ctet-december-2026-online-form', 'CTET December 2026 Online Form', 'Central Board of Secondary Education (CBSE)', 'Eligibility Test', day(20), { tags: ['ctet', 'teacher'], edu: 'D.El.Ed / B.Ed', ago: -2 }),
    job('ibps-clerk-online-form-2026', 'IBPS Clerk XVI Online Form 2026 for 6128 Post', 'Institute of Banking Personnel Selection', '6128 Posts', day(2), { tags: ['ibps', 'bank'], edu: 'Graduate', age: '28 Years', ago: -6 }),
    job('up-lekhpal-online-form-2026', 'UPSSSC Lekhpal Online Form 2026 for 7994 Post', 'UP Subordinate Services Selection Commission', '7994 Posts', day(28), { tags: ['upsssc', 'up'], loc: 'Uttar Pradesh', ago: -4 }),
    job('indian-army-agniveer-online-form-2026', 'Indian Army Agniveer Online Form 2026', 'Indian Army', '25000 Posts', day(15), { tags: ['army', 'defence'], edu: '10th / 12th Pass', age: '21 Years', ago: -5 }),
    job('dsssb-tgt-online-form-2026', 'DSSSB TGT Online Form 2026 for 5118 Post', 'Delhi Subordinate Services Selection Board', '5118 Posts', day(33), { tags: ['dsssb', 'teacher', 'delhi'], loc: 'Delhi', ago: -7 }),
    job('sbi-po-online-form-2026', 'SBI PO Online Form 2026 for 2600 Post', 'State Bank of India', '2600 Posts', day(-3), { tags: ['sbi', 'bank'], ago: -20 }),
  ],
  'admit-card': [
    simple('admit-card', 'ssc-gd-constable-admit-card-2026', 'SSC GD Constable Admit Card 2026', 'Staff Selection Commission', day(8), day(12), 'Admit Card Status', { tags: ['ssc', 'gd'], ago: 0 }),
    simple('admit-card', 'rrb-ntpc-admit-card-2026', 'RRB NTPC Graduate Level Admit Card 2026', 'Railway Recruitment Board', day(4), day(6), 'Admit Card Status', { tags: ['rrb', 'railway'] }),
    simple('admit-card', 'upsc-cds-2-admit-card-2026', 'UPSC CDS II Admit Card 2026', 'Union Public Service Commission', day(14), day(15), 'Admit Card Status', { tags: ['upsc', 'defence'], ago: -2 }),
    simple('admit-card', 'ibps-po-mains-admit-card-2026', 'IBPS PO Mains Admit Card 2026', 'IBPS', day(10), day(10), 'Admit Card Status', { tags: ['ibps', 'bank'], ago: -3 }),
    simple('admit-card', 'ctet-july-admit-card-2026', 'CTET July Admit Card 2026', 'CBSE', day(-5), day(-5), 'Admit Card Status', { tags: ['ctet'], ago: -40 }),
  ],
  result: [
    simple('result', 'up-police-constable-result-2026', 'UP Police Constable Result 2026 (Merit List)', 'UP Police Recruitment Board', day(-1), day(60), 'Result Status', { tags: ['up', 'police'], vac: '60244 Posts' }),
    simple('result', 'ssc-chsl-tier-1-result-2026', 'SSC CHSL Tier 1 Result 2026', 'Staff Selection Commission', day(-2), day(58), 'Result Status', { tags: ['ssc', 'chsl'], ago: -2 }),
    simple('result', 'rrb-alp-cbt-2-result-2026', 'RRB ALP CBT 2 Result 2026', 'Railway Recruitment Board', day(-3), day(57), 'Result Status', { tags: ['rrb', 'railway'], ago: -3 }),
    simple('result', 'bpsc-70th-final-result-2026', 'BPSC 70th Final Result 2026', 'Bihar Public Service Commission', day(-4), day(56), 'Result Status', { tags: ['bpsc', 'bihar'], ago: -4 }),
    simple('result', 'neet-pg-result-2026', 'NEET PG Result 2026', 'NBEMS', day(-6), day(54), 'Result Status', { tags: ['neet'], ago: -6 }),
  ],
  'answer-key': [
    simple('answer-key', 'ibps-po-prelims-answer-key-2026', 'IBPS PO Prelims Answer Key 2026', 'IBPS', day(6), day(6), 'Answer Key Status', { tags: ['ibps', 'bank'], ago: 0 }),
    simple('answer-key', 'ssc-cgl-tier-1-answer-key-2026', 'SSC CGL Tier 1 Answer Key 2026', 'Staff Selection Commission', day(3), day(3), 'Answer Key Status', { tags: ['ssc', 'cgl'] }),
    simple('answer-key', 'rrb-je-cbt-1-answer-key-2026', 'RRB JE CBT 1 Answer Key 2026', 'Railway Recruitment Board', day(7), day(7), 'Answer Key Status', { tags: ['rrb', 'railway'], ago: -2 }),
    simple('answer-key', 'uptet-answer-key-2026', 'UPTET Answer Key 2026', 'UPESSC', day(9), day(9), 'Answer Key Status', { tags: ['up', 'teacher'], ago: -3 }),
  ],
  syllabus: [
    simple('syllabus', 'ssc-cgl-syllabus-2026', 'SSC CGL Syllabus 2026 & Exam Pattern', 'Staff Selection Commission', day(0), '', 'About This Syllabus', { tags: ['ssc', 'cgl'], ago: -10 }),
    simple('syllabus', 'rrb-group-d-syllabus-2026', 'RRB Group D Syllabus 2026 & Exam Pattern', 'Railway Recruitment Board', day(0), '', 'About This Syllabus', { tags: ['rrb', 'railway', 'group-d'], ago: -8 }),
    simple('syllabus', 'up-police-constable-syllabus-2026', 'UP Police Constable Syllabus 2026', 'UP Police Recruitment Board', day(-2), '', 'About This Syllabus', { tags: ['up', 'police'], ago: -12 }),
    simple('syllabus', 'ctet-syllabus-2026', 'CTET Syllabus 2026 (Paper 1 & 2)', 'CBSE', day(-4), '', 'About This Syllabus', { tags: ['ctet', 'teacher'], ago: -14 }),
  ],
};

for (const [cat, list] of Object.entries(posts)) {
  fs.mkdirSync(`src/content/posts/${cat}`, { recursive: true });
  for (const [slug, data] of list) fs.writeFileSync(`src/content/posts/${cat}/${slug}.json`, JSON.stringify(data, null, 2) + '\n');
}
console.log('seeded', Object.values(posts).flat().length, 'posts');
