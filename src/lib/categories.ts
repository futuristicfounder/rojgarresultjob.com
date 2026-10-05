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
  h1: string; // category page visible heading — the main search phrase people type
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
    h1: 'Latest Govt Jobs 2026 – Sarkari Naukri',
    seoTitle: 'Sarkari Naukri 2026: Latest Govt Jobs Online Form Live',
    seoDesc: 'New Sarkari jobs daily — SSC, Railway, Bank, Police & State forms with vacancy, age limit, fee, last date and direct apply link. Apply before it closes!',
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
    h1: 'Sarkari Admit Card 2026',
    seoTitle: 'Admit Card 2026 Out: SSC, Railway, Bank Hall Ticket Link',
    seoDesc: 'Download your admit card the minute it releases — SSC, RRB, IBPS, UPSC & Police hall tickets, exam city slip and exam date with the direct official link.',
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
    h1: 'Sarkari Result 2026',
    seoTitle: 'Sarkari Result 2026 Declared: Check Result & Merit List',
    seoDesc: 'Is your name on the merit list? Check SSC, Railway, Bank, UPSC & State exam results, cut-off marks and scorecards instantly with direct official links.',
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
    h1: 'Sarkari Answer Key 2026',
    seoTitle: 'Answer Key 2026 Out: SSC, RRB, Bank & TET Answer Key PDF',
    seoDesc: 'Check your score first. Get SSC, RRB, IBPS, TET & Police answer keys, response sheet and objection link — raise objections before the last date.',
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
    h1: 'Syllabus & Exam Pattern 2026',
    seoTitle: 'Syllabus 2026 PDF: SSC, Railway, Bank & Police Exam Pattern',
    seoDesc: 'Download the official syllabus and exam pattern PDF for SSC, RRB, IBPS, UPSC, TET & Police exams — subject-wise topics and marks, free. Start smart today!',
    hook: 'Exam Pattern',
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
