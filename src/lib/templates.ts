// Pre-built page templates for each category.
// Values are empty; `hints` / `hint` are the guide text the admin sees ("what to write here").
import type { CategoryKey } from './categories';

export type Link = { label: string; url: string; style: 'primary' | 'secondary' | 'pdf' | 'video' };
export type Block =
  | { type: 'table'; title: string; rows: string[][]; hints?: string[] }
  | { type: 'text'; title: string; body: string; hint?: string }
  | { type: 'list'; title: string; items: string[]; hint?: string }
  | { type: 'steps'; title: string; items: string[]; hint?: string }
  | { type: 'links'; title: string; items: Link[]; hint?: string }
  | { type: 'notice'; title: string; body: string; hint?: string };

export interface PostData {
  title: string;
  category: CategoryKey;
  shortDesc: string;
  org: string;
  vacancy: string;
  job?: { orgUrl?: string; orgLogo?: string; state?: string; city?: string; street?: string; pin?: string; salaryMin?: number; salaryMax?: number; salaryUnit?: string; employmentType?: string };
  keyDate: string;
  expiryDate: string;
  publishDate: string;
  updateDate: string;
  liveAt?: string; // ISO time it went live; set by the server on first publish
  status: 'published' | 'draft';
  featured: boolean;
  ticker: boolean;
  tags: string[];
  banner: string;
  seoTitle: string;
  seoDesc: string;
  hinglish?: string; // optional custom Hinglish note; empty = auto-generated (lib/hinglish.ts)
  blocks: Block[];
  faqs: { q: string; a: string }[];
}

const table = (title: string, pairs: [string, string][]): Block => ({
  type: 'table',
  title,
  rows: pairs.map(([k]) => [k, '']),
  hints: pairs.map(([, h]) => h),
});

const overview = (extra: [string, string][] = []) =>
  table('Overview', [
    ['Organization', 'Full name of the recruiting body, e.g. Railway Recruitment Board (RRB)'],
    ['Post Name', 'Exact post names from the notification'],
    ['Advt. No.', 'Advertisement number, e.g. CEN 02/2026'],
    ...extra,
    ['Official Website', 'e.g. https://indianrailways.gov.in'],
  ]);

const importantLinks = (rows: [string, Link['style']][]): Block => ({
  type: 'links',
  title: 'Important Links',
  hint: 'Paste the official URLs. Upload PDFs from the Media tab and paste their link here.',
  items: rows.map(([label, style]) => ({ label, url: '', style })),
});

const faqHint = (cat: string): { q: string; a: string }[] => [
  { q: `What is the ${cat} date?`, a: 'Answer in one short sentence with the exact date.' },
  { q: 'Where can I check it officially?', a: 'Mention the official website.' },
  { q: 'What documents / details are needed?', a: 'Registration no., DOB, etc.' },
];

export const TEMPLATES: Record<CategoryKey, { label: string; guide: string; blocks: Block[]; faqs: { q: string; a: string }[] }> = {
  'latest-jobs': {
    label: 'Latest Job (Recruitment)',
    guide: 'Use for every new recruitment / online form. Fill dates in DD/MM/YYYY. Set Expiry Date = last date to apply.',
    blocks: [
      {
        type: 'notice',
        title: 'Short Information',
        body: '',
        hint: '2–3 lines: who released it, how many posts, last date. e.g. "RRB has released 32,438 Group D posts. Apply online till 15/11/2026."',
      },
      overview([
        ['Total Vacancy', 'e.g. 32438 Posts'],
        ['Pay Scale', 'e.g. Level 1 (₹18,000/-)'],
        ['Application Mode', 'Online / Offline'],
        ['Job Location', 'All India / State name'],
      ]),
      table('Important Dates', [
        ['Application Begin', 'DD/MM/YYYY'],
        ['Last Date for Apply Online', 'DD/MM/YYYY'],
        ['Last Date Pay Exam Fee', 'DD/MM/YYYY'],
        ['Correction Window', 'DD/MM/YYYY to DD/MM/YYYY'],
        ['Exam Date', 'DD/MM/YYYY or "As per schedule"'],
        ['Admit Card Available', 'Before exam / As per schedule'],
      ]),
      table('Application Fee', [
        ['General / OBC / EWS', '₹ amount'],
        ['SC / ST / PH', '₹ amount'],
        ['All Category Female', '₹ amount'],
        ['Payment Mode', 'Debit card / Credit card / UPI / Net banking'],
      ]),
      table('Age Limit', [
        ['Age as on', 'DD/MM/YYYY'],
        ['Minimum Age', 'e.g. 18 Years'],
        ['Maximum Age', 'e.g. 33 Years'],
        ['Age Relaxation', 'As per rules / mention category-wise'],
      ]),
      {
        type: 'table',
        title: 'Vacancy Details & Eligibility',
        rows: [['#Post Name', '#Total Post', '#Eligibility'], ['', '', '']],
        hints: ['', 'One row per post. Add rows with ＋'],
      },
      { type: 'steps', title: 'How to Apply', items: ['', '', ''], hint: 'Write each step as one short line. e.g. "Visit the official website and click Apply Online".' },
      { type: 'list', title: 'Selection Process', items: ['', ''], hint: 'e.g. Written Exam (CBT), PET, Document Verification, Medical' },
      importantLinks([
        ['Apply Online', 'primary'],
        ['Download Notification', 'pdf'],
        ['Download Syllabus', 'pdf'],
        ['Official Website', 'secondary'],
      ]),
    ],
    faqs: [
      { q: 'What is the last date to apply?', a: 'Write the exact last date.' },
      { q: 'How many vacancies are there?', a: 'Total posts + main post names.' },
      { q: 'What is the eligibility?', a: 'Qualification + age in one line.' },
      { q: 'What is the selection process?', a: 'List the stages.' },
    ],
  },

  'admit-card': {
    label: 'Admit Card',
    guide: 'Use when hall ticket / city slip is out. Set Key Date = exam date and Expiry Date = last exam day.',
    blocks: [
      { type: 'notice', title: 'Admit Card Status', body: '', hint: 'e.g. "Admit card released on 04/10/2026. Exam on 06–09 Oct 2026."' },
      overview([['Exam Name', 'e.g. CBT Stage 1'], ['Total Vacancy', 'e.g. 6557 Posts']]),
      table('Important Dates', [
        ['Exam City Slip', 'DD/MM/YYYY'],
        ['Admit Card Release', 'DD/MM/YYYY'],
        ['Exam Date', 'DD/MM/YYYY'],
        ['Answer Key', 'As per schedule'],
      ]),
      { type: 'steps', title: 'How to Download Admit Card', items: ['', '', '', ''], hint: 'e.g. 1) Open official site 2) Click Admit Card link 3) Enter Reg. No. & DOB 4) Download & print' },
      { type: 'list', title: 'Documents to Carry', items: ['', ''], hint: 'e.g. Printed admit card, original photo ID, 2 passport photos' },
      importantLinks([
        ['Download Admit Card', 'primary'],
        ['Exam City Slip', 'secondary'],
        ['Official Notice', 'pdf'],
        ['Official Website', 'secondary'],
      ]),
    ],
    faqs: faqHint('exam'),
  },

  result: {
    label: 'Result',
    guide: 'Use for results / merit lists. Set Expiry Date ~ 60 days later, or leave empty to keep forever.',
    blocks: [
      { type: 'notice', title: 'Result Status', body: '', hint: 'e.g. "Result declared on 03/10/2026. Candidates can check merit list below."' },
      overview([['Exam Name', 'Which stage result'], ['Total Vacancy', 'e.g. 60244 Posts']]),
      table('Important Dates', [
        ['Exam Date', 'DD/MM/YYYY'],
        ['Answer Key', 'DD/MM/YYYY'],
        ['Result Declared', 'DD/MM/YYYY'],
        ['Next Stage (PET / DV)', 'DD/MM/YYYY or "Notify soon"'],
      ]),
      {
        type: 'table',
        title: 'Cut-off Marks',
        rows: [['#Category', '#Cut-off'], ['General', ''], ['OBC', ''], ['EWS', ''], ['SC', ''], ['ST', '']],
        hints: ['', 'Marks or percentile'],
      },
      { type: 'steps', title: 'How to Check Result', items: ['', '', ''], hint: 'Short steps to check the result online.' },
      importantLinks([
        ['Check Result', 'primary'],
        ['Merit List PDF', 'pdf'],
        ['Cut-off PDF', 'pdf'],
        ['Official Website', 'secondary'],
      ]),
    ],
    faqs: faqHint('result'),
  },

  'answer-key': {
    label: 'Answer Key',
    guide: 'Use for provisional / final keys. Set Key Date & Expiry Date = last date to raise objection.',
    blocks: [
      { type: 'notice', title: 'Answer Key Status', body: '', hint: 'e.g. "Provisional answer key out. Raise objections till 12/10/2026."' },
      overview([['Exam Name', 'Exam + stage'], ['Exam Date', 'DD/MM/YYYY']]),
      table('Important Dates', [
        ['Answer Key Release', 'DD/MM/YYYY'],
        ['Objection Start', 'DD/MM/YYYY'],
        ['Objection Last Date', 'DD/MM/YYYY'],
        ['Final Answer Key', 'As per schedule'],
      ]),
      table('Objection Fee', [
        ['Per Question', '₹ amount'],
        ['Refund', 'Refunded if objection accepted / Not refundable'],
      ]),
      { type: 'steps', title: 'How to Check Answer Key', items: ['', '', ''], hint: 'Short steps + how to calculate score (marking scheme).' },
      importantLinks([
        ['Download Answer Key', 'primary'],
        ['Raise Objection', 'secondary'],
        ['Official Notice', 'pdf'],
        ['Official Website', 'secondary'],
      ]),
    ],
    faqs: faqHint('answer key'),
  },

  syllabus: {
    label: 'Syllabus',
    guide: 'Evergreen page — never expires by default. Update the same page every year instead of creating a new one.',
    blocks: [
      { type: 'notice', title: 'About This Syllabus', body: '', hint: 'e.g. "Latest SSC CGL 2026 syllabus & exam pattern as per official notification."' },
      overview([['Exam Name', 'e.g. SSC CGL Tier 1 & 2'], ['Exam Mode', 'Online CBT / OMR']]),
      {
        type: 'table',
        title: 'Exam Pattern',
        rows: [['#Subject', '#Questions', '#Marks', '#Time'], ['', '', '', ''], ['', '', '', ''], ['#Total', '', '', '']],
        hints: ['', 'One row per subject'],
      },
      { type: 'list', title: 'Subject-wise Syllabus', items: ['', '', ''], hint: 'One line per subject: "Reasoning — Analogy, Coding-Decoding, Series …"' },
      { type: 'list', title: 'Marking Scheme', items: ['', ''], hint: 'e.g. +2 per correct answer, −0.50 per wrong answer' },
      importantLinks([
        ['Download Syllabus PDF', 'pdf'],
        ['Previous Year Papers', 'secondary'],
        ['Official Website', 'secondary'],
      ]),
    ],
    faqs: faqHint('exam'),
  },
};

/** True when a block has something worth rendering (empty template boxes are hidden). */
export function hasContent(b: Block) {
  switch (b.type) {
    case 'table': return b.rows.some((r) => r.slice(1).some((c) => c.trim()));
    case 'text': case 'notice': return !!b.body.trim();
    case 'links': return b.items.some((i) => i.url.trim());
    default: return b.items.some((i) => i.trim());
  }
}

/** Extra blocks the admin can add to any page. */
export const EXTRA_BLOCKS: { label: string; make: () => Block }[] = [
  { label: '📋 Table (2 columns)', make: () => ({ type: 'table', title: 'New Table', rows: [['', '']] }) },
  { label: '📊 Table (multi column)', make: () => ({ type: 'table', title: 'New Table', rows: [['#Column 1', '#Column 2', '#Column 3'], ['', '', '']] }) },
  { label: '📝 Text paragraph', make: () => ({ type: 'text', title: '', body: '' }) },
  { label: '📌 Notice box', make: () => ({ type: 'notice', title: 'Notice', body: '' }) },
  { label: '• Bullet list', make: () => ({ type: 'list', title: 'New List', items: [''] }) },
  { label: '① Steps', make: () => ({ type: 'steps', title: 'Steps', items: [''] }) },
  { label: '🔗 Buttons / Links', make: () => ({ type: 'links', title: 'Links', items: [{ label: '', url: '', style: 'primary' }] }) },
];

export function newPost(category: CategoryKey): PostData {
  const t = TEMPLATES[category];
  const today = new Date().toISOString().slice(0, 10);
  return {
    title: '',
    category,
    shortDesc: '',
    org: '',
    vacancy: '',
    keyDate: '',
    expiryDate: '',
    publishDate: today,
    updateDate: today,
    status: 'draft',
    featured: false,
    ticker: false,
    tags: [],
    banner: '',
    seoTitle: '',
    seoDesc: '',
    hinglish: '',
    blocks: structuredClone(t.blocks),
    faqs: t.faqs.map((f) => ({ q: '', a: '', hintQ: f.q, hintA: f.a }) as any),
  };
}
