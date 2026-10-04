export type CategoryKey = 'latest-jobs' | 'admit-card' | 'result' | 'answer-key' | 'syllabus';

export interface Category {
  key: CategoryKey;
  label: string;
  short: string;
  emoji: string;
  icon: string; // lucide icon name
  intro: string;
  dateLabel: string; // label for the key date shown in lists
  showDate: boolean; // false = key date only used for sorting/expiry, hidden from readers
  seoTitle: string; // category page <title>
  seoDesc: string; // category page meta description
  tint: string; // pale header color class for list boxes (see .tint-* in global.css)
  hook: string; // appended to post titles in <title> when no custom SEO title is set
}

export const CATEGORIES: Category[] = [
  {
    key: 'latest-jobs',
    label: 'Latest Jobs',
    short: 'Jobs',
    emoji: '💼',
    icon: 'briefcase',
    dateLabel: 'Last Date',
    showDate: true,
    seoTitle: 'Latest Sarkari Jobs 2026 – Apply Before the Last Date Closes',
    seoDesc: 'New government job forms open every day — and close fast. See today’s Sarkari Naukri with vacancy, eligibility, fee and the direct apply link before your last date slips away.',
    hook: 'Apply Online Now',
    tint: 'tint-teal',
    intro:
      'Fresh government and public-sector job notifications from across India — vacancy details, eligibility, fees, important dates and direct apply links, verified and updated daily.',
  },
  {
    key: 'admit-card',
    label: 'Admit Card',
    short: 'Admit Card',
    emoji: '🎫',
    icon: 'ticket',
    dateLabel: 'Exam Date',
    showDate: true,
    seoTitle: 'Admit Card 2026 Out – Download Your Hall Ticket Before the Exam',
    seoDesc: 'No admit card, no entry. Download the latest admit cards, exam city slips and hall tickets the moment they release — with exam date, steps and the direct official link.',
    hook: 'Download Now',
    tint: 'tint-sky',
    intro:
      'Download admit cards, exam city slips and hall tickets as soon as they are released. Each update lists the exam date, download steps and the official link.',
  },
  {
    key: 'result',
    label: 'Result',
    short: 'Result',
    emoji: '🏆',
    icon: 'trophy',
    dateLabel: 'Declared',
    showDate: false,
    seoTitle: 'Sarkari Result 2026 Declared – Check Your Result & Merit List Now',
    seoDesc: 'Results are out — is your name on the merit list? Check the latest Sarkari exam results, cut-off marks and scorecards in seconds with direct official links.',
    hook: 'Check Result Now',
    tint: 'tint-violet',
    intro:
      'Latest exam results, merit lists, cut-off marks and score cards — with simple steps to check your result on the official portal.',
  },
  {
    key: 'answer-key',
    label: 'Answer Key',
    short: 'Answer Key',
    emoji: '🔑',
    icon: 'key-round',
    dateLabel: 'Objection Till',
    showDate: true,
    seoTitle: 'Answer Key 2026 Out – Check Your Score & Object Before the Deadline',
    seoDesc: 'The objection window closes fast. Get provisional and final answer keys, estimate your score and challenge wrong answers before the last date — direct official links.',
    hook: 'Check & Raise Objection',
    tint: 'tint-orange',
    intro:
      'Provisional and final answer keys with objection windows, fees and how to raise a challenge — so you can estimate your score early.',
  },
  {
    key: 'syllabus',
    label: 'Syllabus',
    short: 'Syllabus',
    emoji: '📚',
    icon: 'book-open',
    dateLabel: 'Updated',
    showDate: false,
    seoTitle: 'Syllabus 2026 & Exam Pattern – Prepare Right, Download Official PDF',
    seoDesc: 'Toppers start with the syllabus. Get the subject-wise syllabus and exam pattern for every major government exam, with official PDF downloads — don’t prepare blind.',
    hook: 'Download PDF',
    tint: 'tint-pink',
    intro:
      'Exam pattern and subject-wise syllabus for every major recruitment exam, with official PDF downloads. Plan your preparation the smart way.',
  },
];

export const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.key, c])) as Record<
  CategoryKey,
  Category
>;

export const CATEGORY_KEYS = CATEGORIES.map((c) => c.key) as [CategoryKey, ...CategoryKey[]];
