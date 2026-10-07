import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { CATEGORY_KEYS } from './lib/categories';

const link = z.object({
  label: z.string(),
  url: z.string(),
  style: z.enum(['primary', 'secondary', 'pdf', 'video']).default('primary'),
});

// `hint` / `hints` hold the admin guide text ("what to write here"); never rendered publicly.
// Table rows: a row whose first cell starts with "#" is a header row.
const block = z.discriminatedUnion('type', [
  z.object({ type: z.literal('table'), title: z.string(), rows: z.array(z.array(z.string())), hints: z.array(z.string()).optional() }),
  z.object({ type: z.literal('text'), title: z.string().default(''), body: z.string(), hint: z.string().optional() }),
  z.object({ type: z.literal('list'), title: z.string(), items: z.array(z.string()), hint: z.string().optional() }),
  z.object({ type: z.literal('steps'), title: z.string(), items: z.array(z.string()), hint: z.string().optional() }),
  z.object({ type: z.literal('links'), title: z.string(), items: z.array(link), hint: z.string().optional() }),
  z.object({ type: z.literal('notice'), title: z.string().default(''), body: z.string(), hint: z.string().optional() }),
]);

const posts = defineCollection({
  loader: glob({ pattern: '**/*.json', base: './src/content/posts' }),
  schema: z.object({
    title: z.string(),
    category: z.enum(CATEGORY_KEYS),
    shortDesc: z.string().default(''),
    org: z.string().default(''),
    vacancy: z.string().default(''),
    keyDate: z.string().default(''), // shown in lists (Last Date / Exam Date …), YYYY-MM-DD or text
    expiryDate: z.string().default(''), // YYYY-MM-DD, empty = never expires
    publishDate: z.string(),
    updateDate: z.string().default(''),
    liveAt: z.string().default(''), // exact moment it went live (ISO, UTC) — stamped by the Worker on first publish
    status: z.enum(['published', 'draft']).default('published'),
    featured: z.boolean().default(false),
    ticker: z.boolean().default(false),
    tags: z.array(z.string()).default([]),
    banner: z.string().default(''),
    seoTitle: z.string().default(''),
    seoDesc: z.string().default(''),
    // Google for Jobs extras (only used on Latest Jobs posts)
    job: z.object({
      orgUrl: z.string().default(''), // official website → hiringOrganization.sameAs
      orgLogo: z.string().default(''), // absolute logo URL
      state: z.string().default(''), // e.g. Uttar Pradesh; empty = All India
      city: z.string().default(''),
      street: z.string().default(''), // office / workplace address line (only when the notice gives it)
      pin: z.string().default(''), // PIN code of that address
      salaryMin: z.number().optional(),
      salaryMax: z.number().optional(),
      salaryUnit: z.enum(['MONTH', 'YEAR', 'HOUR', 'DAY', 'WEEK']).default('MONTH'),
      employmentType: z.enum(['FULL_TIME', 'PART_TIME', 'CONTRACTOR', 'TEMPORARY', 'INTERN']).default('FULL_TIME'),
    }).prefault({}),
    hinglish: z.string().default(''), // custom "Bhaiya-Didi ki Baat" note; empty = auto
    blocks: z.array(block).default([]),
    faqs: z.array(z.object({ q: z.string(), a: z.string() })).default([]),
  }),
});

const pages = defineCollection({
  loader: glob({ pattern: '*.json', base: './src/content/pages' }),
  schema: z.object({
    title: z.string(),
    description: z.string().default(''),
    emoji: z.string().default('📄'),
    updated: z.string().default(''),
    sections: z.array(z.object({ heading: z.string(), body: z.string() })),
  }),
});

export const collections = { posts, pages };
