export type CategoryKey = 'latest-jobs' | 'admit-card' | 'result' | 'answer-key' | 'syllabus';

export interface Category {
  key: CategoryKey;
  label: string;
  short: string;
  emoji: string;
  icon: string; // lucide icon name
  intro: string;
  dateLabel: string; // label for the key date shown in lists
}

export const CATEGORIES: Category[] = [
  {
    key: 'latest-jobs',
    label: 'Latest Jobs',
    short: 'Jobs',
    emoji: '💼',
    icon: 'briefcase',
    dateLabel: 'Last Date',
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
    intro:
      'Exam pattern and subject-wise syllabus for every major recruitment exam, with official PDF downloads. Plan your preparation the smart way.',
  },
];

export const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.key, c])) as Record<
  CategoryKey,
  Category
>;

export const CATEGORY_KEYS = CATEGORIES.map((c) => c.key) as [CategoryKey, ...CategoryKey[]];
